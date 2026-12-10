import { useState } from "react";
import { useAdminList } from "../hooks/useAdminList";
import { apiRequest } from "../lib/api";
import { SupplierStatusBadge } from "./Badge";

interface HistoryEvent {
  id: string; supplierId: string; companyName: string; supplierEmail: string;
  actorEmail: string; previousStatus: string | null; nextStatus: string; action: string;
  reason: string; createdAt: string; authSyncPending: boolean;
}
export function SupplierHistory({ supplierId }: { supplierId?: string }) {
  const path = `/api/v1/admin/suppliers/${supplierId ? `${supplierId}/` : ""}history`;
  const list = useAdminList<HistoryEvent>(path, "events");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const retry = async (id: string) => {
    setBusy(id); setFeedback("");
    try {
      const result = await apiRequest<{ authSyncPending: boolean }>(`/api/v1/admin/suppliers/${id}/retry-login-disable`, { method: "POST" });
      setFeedback(result.authSyncPending ? "Login disablement is still pending. Automatic retries continue every 30 seconds." : "Supplier login has been disabled.");
      list.reload();
    } catch (error) { setFeedback(error instanceof Error ? error.message : "Retry failed"); }
    finally { setBusy(null); }
  };
  return <section className="card p-5 space-y-4" aria-label="Supplier account history">
    <div><h2 className="text-lg font-semibold">Supplier account history</h2><p className="text-xs text-muted mt-1">Registration, credential actions, status changes and account deletion, with the admin and reason. Earlier actions are not reconstructed.</p></div>
    <div className="flex flex-wrap gap-3">
      <label className="text-xs">Search history<input className="input mt-1 block" type="search" maxLength={200} placeholder="Supplier, admin or reason" value={list.search} onChange={e => list.setSearch(e.target.value)} /></label>
      <label className="text-xs">Resulting status<select className="input mt-1 block" value={list.status || "ALL"} onChange={e => list.setStatus(e.target.value === "ALL" ? "" : e.target.value)}>
        {["ALL", "PENDING", "APPROVED", "PAUSED", "SUSPENDED", "REMOVED", "DELETED"].map(status => <option key={status}>{status}</option>)}
      </select></label>
    </div>
    {feedback && <p role="status" className="text-sm">{feedback}</p>}
    {(list.error || list.refreshError) && <p role="alert">{list.error || list.refreshError} <button className="underline" onClick={list.reload}>Retry</button></p>}
    {list.loading ? <p role="status">Loading account history…</p> : <div className="overflow-x-auto" role="region" aria-label="Supplier account history, scroll horizontally for more columns" tabIndex={0}><table className="min-w-[850px] w-full text-left text-xs"><thead><tr>{["When", "Supplier", "Change", "Admin", "Reason"].map(label => <th className="p-3 border-b" key={label}>{label}</th>)}</tr></thead>
      <tbody>{list.items.map(event => <tr key={event.id} className="border-b">
        <td className="p-3 whitespace-nowrap">{new Date(event.createdAt).toLocaleString()}</td>
        <td className="p-3"><a className="text-primary underline" href={`/admin/suppliers/${event.supplierId}`}>{event.companyName}</a><p className="text-muted">{event.supplierEmail}</p></td>
        <td className="p-3"><p className="mb-1">{event.action === "CREDENTIAL_PENDING" ? "Credential action pending — check with support before retrying" : event.action === "CREDENTIAL_SUCCEEDED" ? "Credential action succeeded" : event.action === "CREDENTIAL_FAILED" ? "Credential action failed or unconfirmed" : event.action === "BASELINE" ? "Initial snapshot" : event.action === "ACCOUNT_CREATED" ? "Account created" : event.action === "ACCOUNT_DELETED" ? "Account deleted" : "Status changed"}</p>
          {event.previousStatus && <><SupplierStatusBadge status={event.previousStatus} /> → </>}<SupplierStatusBadge status={event.nextStatus} />
          {event.authSyncPending && <div className="mt-2 text-amber-800"><p>Login disablement pending</p><button className="underline" disabled={busy !== null} onClick={() => void retry(event.supplierId)}>{busy === event.supplierId ? "Retrying…" : "Retry login disablement"}</button></div>}
        </td><td className="p-3">{event.actorEmail}</td><td className="p-3 max-w-sm break-words">{event.reason}</td>
      </tr>)}</tbody></table>{!list.items.length && <p className="p-5 text-muted">No account history found.</p>}</div>}
    <div className="flex items-center justify-between text-xs"><span>{list.totalCount} events · Page {list.page} of {list.totalPages}</span><div className="flex gap-2"><button className="btn-outline" disabled={list.loading || list.page <= 1} onClick={() => list.setPage(list.page - 1)}>Previous</button><button className="btn-outline" disabled={list.loading || list.page >= list.totalPages} onClick={() => list.setPage(list.page + 1)}>Next</button></div></div>
  </section>;
}
