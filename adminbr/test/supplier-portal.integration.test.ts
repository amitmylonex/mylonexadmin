import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { manualRoute } from '../src/modules/rfqs/tracking/actions.js';
import { decideMatch } from '../src/modules/rfqs/matching/match-decision.service.js';
import { decide as reviewQuote, list as pendingQuotes } from '../src/modules/quotes/quote.service.js';

const url = process.env.SUPPLIER_TEST_DATABASE_URL;
test('real disposable database: buyer RFQ -> Admin forward -> supplier quote/decline -> Admin release -> buyer', { skip: !url }, async () => {
  const target = new URL(url!);
  if (target.hostname !== '127.0.0.1' || target.port !== '55439' || !target.pathname.endsWith('_test')) throw new Error('Use the isolated supplier test database only');
  const db = new PrismaClient({ datasourceUrl: url });
  // The separate backend uses its own generated client. Both target only the disposable DB.
  const { PrismaClient: PortalClient } = await import('../../../Mylonex/mylonex_br/node_modules/@prisma/client/default.js');
  const portalDb = new PortalClient({ datasourceUrl: url });
  const { registerRfqRoutes } = await import('../../../Mylonex/mylonex_br/src/modules/rfqs/routes.js');
  const { registerSupplierAccountRoutes } = await import('../../../Mylonex/mylonex_br/src/modules/suppliers/account.routes.js');
  const { registerSupplierWorkspace } = await import('../../../Mylonex/mylonex_br/src/modules/suppliers/workspace.routes.js');
  const { createSessionVerifier } = await import('../../../Mylonex/mylonex_br/src/modules/auth/verify-session.js');
  const { seedRfqFixture } = await import('../../../Mylonex/mylonex_br/test/rfq-fixture.js');
  const app = Fastify();
  let ids: Record<string, string> = {};
  try {
    const fixture = await seedRfqFixture(portalDb); ids = fixture.ids;
    const session = createSessionVerifier({ db: portalDb, publicClient: () => ({ auth: { getUser: async (token: string) => ({ data: { user: ids[token] ? { id: ids[token], email: token + '@rfq.example', email_confirmed_at: 'confirmed' } : null }, error: null }) } }) } as any);
    await registerRfqRoutes(app, session);
    await registerSupplierAccountRoutes(app, session, 'http://localhost:5173');
    await registerSupplierWorkspace(app, session);
    const call = (actor: string, path: string, payload?: object, method?: 'PATCH') => app.inject({ method: method || (payload ? 'POST' : 'GET'), url: '/api/v1' + path, headers: actor ? { authorization: 'Bearer ' + actor } : {}, ...(payload ? { payload } : {}) });
    const created = await call('buyer', '/buyer/inquiries/from-fabric', { idempotencyKey: randomUUID(), selectedPath: 'production', fabricId: fixture.fabricId,
      quantity: 100, deliveryPincode: '395001', contactPhone: '+12025550123', buyerMessage: 'Private contact secret-buyer@example.invalid +12025550999' });
    assert.equal(created.statusCode, 201, created.body);
    const requestId = created.json().id;
    const match = await db.communicationRequestMatch.findFirstOrThrow({ where: { communicationRequestId: requestId } });
    const path = '/supplier/inquiries/' + match.id;
    assert.equal((await call('', path)).statusCode, 401);
    assert.equal((await call('buyer', path)).statusCode, 403);
    assert.equal((await call('supplier', path)).statusCode, 404);
    assert.equal((await call('supplier', '/supplier/inquiries')).json().totals.total, 0);
    await decideMatch(match.id, 'forward', ids.admin, 'Explicit test forwarding', db);
    // No origin filter: forwarded legacy requests remain visible as well.
    await db.communicationRequest.update({ where: { id: requestId }, data: { specPayload: { origin: 'legacy_production' } } });
    const detail = await call('supplier', path);
    assert.equal(detail.statusCode, 200, detail.body);
    for (const secret of ['secret-buyer@example.invalid', '+12025550999', '+12025550123', 'contactPhone', 'buyerId']) assert.ok(!detail.body.includes(secret), secret);
    const quote = { price: 65.5, moq: 100, leadTimeDays: 7, dispatchLocation: 'Surat', notes: 'Supplier-only internal note' };
    assert.equal((await call('other', path)).statusCode, 404);
    assert.equal((await call('other', path + '/quote', quote)).statusCode, 404);
    assert.equal((await call('other', path + '/decline', { reason: 'Cannot supply', confirmed: true })).statusCode, 404);
    assert.equal((await call('supplier', path + '/quote', { ...quote, price: -1 })).statusCode, 400);
    const submitted = await Promise.all([call('supplier', path + '/quote', quote), call('supplier', path + '/quote', quote)]);
    assert.deepEqual(submitted.map(result => result.statusCode).sort(), [201, 409]);
    const quoteId = submitted.find(result => result.statusCode === 201)!.json().id;
    assert.equal((await call('supplier', path)).json().response.status, 'PENDING_ADMIN_REVIEW');
    assert.deepEqual((await call('buyer', '/buyer/inquiries/' + requestId)).json().quotes, []);
    assert.ok((await pendingQuotes({ search: created.json().rfqNumber }, db)).quotes.some(row => row.id === quoteId));
    await reviewQuote(quoteId, 'reject', { rejectionReason: 'Please confirm the lead time' }, ids.admin, db);
    assert.equal((await call('supplier', path)).json().response.status, 'REJECTED_BY_ADMIN');
    const revised = await call('supplier', path + '/quote', { ...quote, price: 64 });
    assert.equal(revised.statusCode, 201, revised.body); assert.equal(revised.json().submissionRevision, 2);
    let notifications = 0;
    await reviewQuote(quoteId, 'approve', {}, ids.admin, db, async () => { notifications++; return { state: 'DISABLED_FOR_TEST' } as any; });
    assert.equal(notifications, 1); // Stub only: no network delivery or worker runs.
    const buyer = await call('buyer', '/buyer/inquiries/' + requestId);
    assert.equal(buyer.json().quotes[0].price, '64');
    assert.ok(!buyer.body.includes('Supplier-only internal note'));
    const otherSupplier = await db.supplierProfile.findUniqueOrThrow({ where: { userId: ids.other } });
    const pending = await manualRoute(requestId, { supplierId: otherSupplier.id, note: 'Disposable decline scenario' }, ids.admin, db);
    const declinePath = '/supplier/inquiries/' + pending.match.id;
    assert.equal((await call('other', declinePath)).statusCode, 404);
    await decideMatch(pending.match.id, 'forward', ids.admin, undefined, db);
    const declines = await Promise.all([call('other', declinePath + '/decline', { reason: 'Capacity is unavailable', confirmed: true }), call('other', declinePath + '/quote', quote)]);
    assert.equal(declines.filter(result => result.statusCode < 300).length, 1, declines.map(result => result.body).join('\n'));
    const state = (await call('other', declinePath)).json();
    assert.ok(state.status === 'REJECTED_BY_SUPPLIER' || state.response);
    const list = (await call('other', '/supplier/inquiries')).json();
    assert.equal(list.totals.total, list.totals.pending + list.totals.responded + list.totals.declined);
    assert.equal(list.items.length, list.totals.total);
    assert.equal((await call('supplier', '/supplier/inquiries?page=2')).json().items.length, 0);
    assert.equal((await call('supplier', '/supplier/inquiries?q=no-such-fabric')).json().filteredTotal, 0);
    const catalog = (await call('supplier', '/supplier/catalog')).json();
    assert.equal(catalog.items.length, 1);
    assert.equal((await call('other', '/supplier/catalog/' + fixture.fabricId, { pricePerMeter: 77 }, 'PATCH')).statusCode, 404);
    assert.equal((await call('supplier', '/supplier/catalog/' + fixture.fabricId, { pricePerMeter: 77 }, 'PATCH')).statusCode, 200);
    assert.equal((await call('supplier', '/supplier/catalog')).json().items[0].pricePerMeter, '77');
    assert.equal((await call('supplier', '/supplier/profile', { fullName: 'Disposable Supplier', city: 'Surat' }, 'PATCH')).statusCode, 200);
    assert.equal((await call('supplier', '/supplier/profile')).json().fullName, 'Disposable Supplier');
    const order = await db.order.create({ data: { orderNumber: 'TEST-' + randomUUID(), orderType: 'production', buyerId: ids.buyer, supplierId: match.supplierId, responseId: quoteId, status: 'PAYMENT_RECEIVED' } });
    assert.equal((await call('other', '/supplier/orders')).json().total, 0);
    assert.equal((await call('other', '/supplier/orders/' + order.id + '/status', { expectedStatus: 'PAYMENT_RECEIVED', status: 'PRODUCTION' })).statusCode, 409);
    assert.equal((await call('supplier', '/supplier/orders/' + order.id + '/status', { expectedStatus: 'PAYMENT_RECEIVED', status: 'PRODUCTION' })).statusCode, 200);
    assert.equal((await call('supplier', '/supplier/orders')).json().items[0].status, 'PRODUCTION');
    for (const status of ['PENDING', 'SUSPENDED', 'PAUSED', 'REMOVED'] as const) {
      await db.supplierProfile.update({ where: { id: match.supplierId }, data: { status } });
      assert.equal((await call('supplier', path)).statusCode, 403);
      assert.equal((await call('supplier', '/supplier/catalog')).statusCode, 403);
      assert.equal((await call('supplier', '/supplier/profile')).statusCode, 200);
    }
    assert.equal(await db.communicationRequestMatch.count({ where: { communicationRequestId: requestId, whatsappStatus: 'QUEUED' } }), 0);
  } finally {
    await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await app.close(); await portalDb.$disconnect(); await db.$disconnect();
  }
});
