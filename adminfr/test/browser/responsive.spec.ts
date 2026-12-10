import { test, expect, type Page } from '@playwright/test';
import { seedAdminSession } from './admin-session';
const id = '11111111-1111-4111-8111-111111111111';
const long = 'VeryLongUnbrokenTextileSpecification'.repeat(5);
const supplier = { id, companyName: 'Responsive Test Mill', city: 'Surat', status: 'APPROVED', fulfillmentRegions: [], phone: '919876543210', whatsappConsent: true,
  user: { id: 'supplier', email: long + '@example.invalid', fullName: 'Supplier Contact', createdAt: '2026-12-01' },
  _count: { supplierCatalogEntries: 0, fabricCollections: 0, wovenProducts: 0, capabilities: 0, communicationRequestMatches: 0 } };
const rfq = { id, rfqNumber: 'RFQ-20261209-0001', fabricName: long, quantity: 2500, requesterRole: 'BUYER', status: 'approved', createdAt: '2026-12-01',
  buyer: { fullName: 'Test Buyer', email: long + '@example.invalid' }, buyerMessage: long, productionCycle: 'running_production', deliveryPincode: '400001',
  specPayload: { composition: '98% Cotton 2% Spandex', data: { gsm: 240, width: '56 inches' } }, matches: [], _count: { matches: 0 }, displayStatus: { label: 'Awaiting quotes' } };
async function setup(page: Page) {
  await seedAdminSession(page);
  await page.route('http://127.0.0.1:4184/**', r => r.fulfill({ json: {} }));
  await page.route('http://127.0.0.1:4183/**', r => {
    const url = new URL(r.request().url()), path = url.pathname;
    const data: any = { success: true, items: [], rfqs: [], quotes: [], rows: [], suppliers: [], buyers: [], samples: [], orders: [], events: [], recentPending: [], totalCount: 0, totalPages: 1,
      fabricCollections: [], catalogEntries: [], wovenProducts: [], capabilities: [], activity: [], users: [], resetLinkSupported: false };
    if (path.endsWith('/auth/me')) data.user = { id: 'synthetic-admin', email: 'admin@example.invalid', role: 'ADMIN' };
    if (path.endsWith('/dashboard/platform')) data.platformMetrics = { totalInquiries: 100, totalResponses: 60, avgResponseTimeHours: 12, rfqInquiries: 80, rfqResponses: 40, legacyInquiries: 20, legacyResponses: 20 };
    if (path.endsWith('/dashboard/buyers')) data.buyerMetrics = { totalBuyers: 12, signups30d: 3, acceptedOrdersTotal: 5 };
    if (path === '/api/v1/admin/suppliers') { data.suppliers = [supplier]; data.totalCount = 1; }
    if (path === `/api/v1/admin/suppliers/${id}`) data.supplier = supplier;
    if (path === '/api/v1/admin/rfqs') { data.rfqs = [rfq]; data.totalCount = 1; data.summary = { totalRfqs: 1, zeroMatches: 1, withMatches: 0 }; }
    if (path === `/api/v1/admin/rfqs/${id}`) data.rfq = rfq;
    if (path === `/api/v1/admin/rfq-tracking/${id}`) { data.inquiry = { ...rfq, recordedStatus: 'approved' }; data.lifecycle = []; }
    if (path === `/api/v1/admin/buyers/${id}`) { data.buyer = { id, fullName: 'Responsive Buyer', email: long + '@example.invalid', createdAt: '2026-12-01', buyerProfile: { company: long, billingAddress: long }, _count: { inquiries: 0, communicationRequests: 0, samples: 0, orders: 0 } }; data.tab = url.searchParams.get('tab') || 'rfqs'; }
    if (path === '/api/v1/admin/quote-approvals') { data.quotes = [{ id, price: '100', leadTimeDays: 14, moq: 1000, supplier: { companyName: 'Responsive Test Mill' }, requestMatch: { communicationRequest: { rfqNumber: rfq.rfqNumber, fabricName: long, quantity: 1000 } } }]; data.totalCount = 1; }
    return r.fulfill({ json: data });
  });
}
const paths = ['dashboard','suppliers','buyers','rfq-approvals','quote-approvals','rfqs','rfq-tracking','suppliers/catalog','samples','accepted-orders',`suppliers/${id}`,`suppliers/${id}/catalog`,`buyers/${id}`,`rfqs/${id}`,`rfq-tracking/${id}`];
for (const width of [320,375,390,768,1024,1440]) test(`every Admin route fits ${width}px`, async ({ page }) => {
  test.setTimeout(120000);
  await setup(page); await page.setViewportSize({ width, height: 900 });
  const pageErrors: string[] = []; page.on('pageerror', error => pageErrors.push(error.message));
  for (const path of paths) {
    await page.goto('/admin/' + path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#admin-main')).toBeVisible();
    await expect(page.getByRole('heading',{name:'The admin page could not be displayed.',exact:true})).toHaveCount(0);
    await expect(page.locator('#admin-main [role="status"]').filter({hasText:/Loading/})).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { message: path + ' page overflow at ' + width }).toBeLessThanOrEqual(1);
    const clipped = await page.locator('#admin-main').evaluate(root => [...root.querySelectorAll<HTMLElement>('button,input,select,textarea,h1,h2')].flatMap(node => {
      const box=node.getBoundingClientRect();
      if (!node.getClientRects().length || box.width<=2 || box.height<=2 || node.closest('.overflow-x-auto,.admin-table-scroll')) return [];
      return box.left < -1 || box.right > innerWidth+1 ? [node.tagName+': '+(node.getAttribute('aria-label')||node.textContent||'').slice(0,60)] : [];
    }));
    expect(clipped, path+' clipped controls/headings at '+width).toEqual([]);
    const content = await page.locator('#admin-main').boundingBox();
    expect(content!.x + content!.width, path).toBeLessThanOrEqual(width + 1);
    if (width < 1024) { await expect(page.getByRole('button', { name: 'Toggle navigation menu' })).toBeVisible(); await expect(page.locator('#admin-sidebar')).toHaveAttribute('inert',''); }
    if (path === 'rfqs' && [390,1440].includes(width)) {
      await page.screenshot({ path: `docs/screenshots/responsive-${width}.png`, fullPage: true, animations: 'disabled' });
      await page.screenshot({ path: `docs/screenshots/responsive-viewport-${width}.png`, animations: 'disabled' });
    }
    if (path === `suppliers/${id}/catalog` && [320,1024].includes(width)) await page.screenshot({path:`docs/screenshots/responsive-catalog-${width}.png`,fullPage:true,animations:'disabled'});
  }
  expect(pageErrors).toEqual([]);
});
test('mobile drawer supports focus trap, backdrop, Escape, navigation and compact-state recovery', async ({page}) => {
  await setup(page); await page.setViewportSize({width:1440,height:900}); await page.goto('/admin/rfqs');
  await page.getByRole('button',{name:'Collapse sidebar',exact:true}).click();
  await page.setViewportSize({width:320,height:700});
  const toggle=page.getByRole('button',{name:'Toggle navigation menu'}), sidebar=page.locator('#admin-sidebar');
  await toggle.click(); await expect(page.getByRole('button',{name:'Close navigation',exact:true})).toBeFocused();
  await expect(sidebar.getByRole('link',{name:'RFQ Approval Queue',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.body.style.overflow)).toBe('hidden');
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await sidebar.getByRole('link',{name:'All RFQs',exact:true}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const backgroundScroll = await page.evaluate(()=>scrollY);
  await page.mouse.move(310,600); await page.mouse.wheel(0,400);
  expect(await page.evaluate(()=>scrollY)).toBe(backgroundScroll);
  await page.keyboard.press('Shift+Tab'); await expect(sidebar.getByRole('button',{name:'Sign out',exact:true})).toBeFocused();
  await page.keyboard.press('Tab'); await expect(page.getByRole('button',{name:'Close navigation',exact:true})).toBeFocused();
  await page.screenshot({path:'docs/screenshots/responsive-drawer-320.png',animations:'disabled'});
  await page.keyboard.press('Escape'); await expect(toggle).toBeFocused(); await expect(toggle).toHaveAttribute('aria-expanded','false');
  expect(await page.evaluate(()=>document.body.style.overflow)).toBe('');
  await toggle.click(); await page.getByRole('button',{name:'Dismiss navigation overlay'}).click({position:{x:310,y:300}});
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await toggle.click(); await sidebar.getByRole('link',{name:'Buyers',exact:true}).click(); await expect(page).toHaveURL(/\/admin\/buyers$/);
  await expect(toggle).toHaveAttribute('aria-expanded','false');
});
test('320px controls, supplier form, scrollable table, dialogs and sign-out stay reachable', async ({page}) => {
  await setup(page); await page.setViewportSize({width:320,height:650}); await page.goto('/admin/rfqs');
  await page.getByLabel('Search', {exact:true}).fill('cotton');
  await expect.poll(()=>page.url()).toContain('/admin/rfqs');
  await page.getByLabel('Submitted from (IST)').fill('2026-12-01');
  await page.getByRole('button',{name:'quoted',exact:true}).click();
  await page.goto('/admin/suppliers');
  const scroll=page.getByRole('region',{name:/Suppliers table, scroll horizontally/});
  await expect(scroll).toBeVisible();
  expect(await scroll.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(true);
  await scroll.focus(); await page.keyboard.press('ArrowRight');
  await expect.poll(()=>scroll.evaluate(node=>node.scrollLeft)).toBeGreaterThan(0);
  await page.getByRole('button',{name:/Create Supplier Account/}).click();
  await page.getByLabel('Full Name', {exact:false}).fill('Test Supplier');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByLabel('Actions for Responsive Test Mill').selectOption('status');
  const status=page.getByRole('dialog',{name:'Update Supplier Status',exact:true});
  await expect(status).toBeVisible(); expect(await status.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
  await status.getByLabel('New target status').selectOption('SUSPENDED');
  await page.keyboard.press('Escape'); await expect(status).not.toBeVisible();
  await page.goto('/admin/quote-approvals'); await page.getByRole('button',{name:'Review Quote',exact:true}).click();
  const quote=page.getByRole('dialog',{name:'Review Quote',exact:true}); await expect(quote).toBeVisible();
  await quote.getByLabel('Final buyer price (INR/m)').fill('125');
  await quote.getByRole('button',{name:'Release Quote to Buyer',exact:true}).scrollIntoViewIfNeeded();
  expect(await quote.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
  await page.screenshot({path:'docs/screenshots/responsive-dialog-320.png',animations:'disabled'});
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Toggle navigation menu'}).click(); await page.locator('#admin-sidebar').getByRole('button',{name:'Sign out',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Sign out of MyloNex?',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Stay signed in'}).click();
});

test('320px loading, empty and failed responses fit without clipping', async ({page}) => {
  await setup(page); await page.setViewportSize({width:320,height:650});
  let release: () => void = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('http://127.0.0.1:4183/api/v1/admin/rfqs?*', async route => {
    await hold; await route.fulfill({json:{success:true,rfqs:[],totalCount:0,totalPages:1}});
  });
  await page.goto('/admin/rfqs'); await expect(page.getByRole('status',{name:'Loading records',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  release(); await expect(page.getByText('No records found.',{exact:true})).toBeVisible();
  await page.route('http://127.0.0.1:4183/api/v1/admin/rfqs?*', route => route.fulfill({status:503,json:{success:false,error:{message:'Could not load '+long,code:'UNAVAILABLE'}}}));
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('emulated touch opens the drawer, follows full labels and dismisses the overlay', async ({browser}) => {
  const context=await browser.newContext({baseURL:'http://127.0.0.1:5183',viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage(); await setup(page); await page.goto('/admin/rfqs');
    const toggle=page.getByRole('button',{name:'Toggle navigation menu'});
    await toggle.tap(); await expect(toggle).toHaveAttribute('aria-expanded','true');
    await page.locator('#admin-sidebar').getByRole('link',{name:'Buyers',exact:true}).tap();
    await expect(page).toHaveURL(/\/admin\/buyers$/); await expect(toggle).toHaveAttribute('aria-expanded','false');
    await toggle.tap(); await page.getByRole('button',{name:'Dismiss navigation overlay'}).tap({position:{x:360,y:300}});
    await expect(toggle).toHaveAttribute('aria-expanded','false');
  } finally { await context.close(); }
});
