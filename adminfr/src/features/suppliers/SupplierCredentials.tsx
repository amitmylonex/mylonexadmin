import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog } from "../../components/ui/Dialog";
import { apiRequest } from "../../lib/api";
import { supplierAccountSchema } from "./supplier-validation";

export function SupplierCredentials({ supplierId, disabled }: { supplierId: string; disabled: boolean }) {
  const url = `/api/v1/admin/suppliers/${supplierId}/credentials`;
  const query = useQuery({ queryKey: ["admin", url], queryFn: () => apiRequest<{ users: { id: string; email: string }[]; resetLinkSupported: boolean }>(url) });
  const [selected, setSelected] = useState<{ id: string; email: string; action: "password" | "reset-link" } | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const close = () => { setSelected(null); setPassword(""); setConfirm(""); setShow(false); setShowConfirm(false); setConfirmed(false); setError(""); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || lock.current) return;
    if (selected.action === "password") {
      const valid = supplierAccountSchema.shape.password.safeParse(password);
      if (!valid.success) { setError(valid.error.issues[0].message); return; }
      if (password !== confirm) { setError("Passwords must match."); return; }
    }
    if (!confirmed) { setError("Confirm the selected account and action."); return; }
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest<{ message: string }>(url, { method: "POST", body: JSON.stringify({
        userId: selected.id, action: selected.action, confirmed: true,
        ...(selected.action === "password" ? { newPassword: password, confirmPassword: confirm } : {}),
      }) });
      setMessage(result.message); close();
    } catch (err) { setError(err instanceof Error ? err.message : "Credential request failed."); setPassword(""); setConfirm(""); setConfirmed(false); }
    finally { lock.current = false; setBusy(false); }
  };
  return <div className="space-y-3">
    {query.isPending && <p>Loading login accounts…</p>}
    {query.error && <p role="alert">{query.error.message}<button type="button" onClick={() => void query.refetch()}>Retry</button></p>}
    {query.data?.users.map(user => <div key={user.id} className="space-y-2 border-t border-border pt-3">
      <p className="font-mono">Login email: {user.email}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-outline text-xs" disabled={disabled || busy} onClick={() => { close(); setMessage(""); setSelected({ ...user, action: "password" }); }}>Set new password</button>
        {query.data.resetLinkSupported && <button type="button" className="btn-outline text-xs" disabled={disabled || busy} onClick={() => { close(); setMessage(""); setSelected({ ...user, action: "reset-link" }); }}>Send password reset link</button>}
      </div>
    </div>)}
    {message && <p role="status">{message}</p>}
    {selected && <Dialog open title={selected.action === "password" ? "Set new password" : "Send password reset link"} onClose={close} busy={busy}>
      <form onSubmit={save} className="space-y-4">
        <p>Selected supplier login: <strong>{selected.email}</strong></p>
        {selected.action === "password" && <>
          <p className="text-sm">Use 8–128 characters. Supplier sessions will require sign-in again after their access tokens expire.</p>
          <label className="block">New password<input className="input w-full" type={show ? "text" : "password"} autoComplete="new-password" value={password} minLength={8} maxLength={128} required disabled={busy} onChange={e => setPassword(e.target.value)} /></label>
          <button type="button" className="btn-ghost" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"} new password</button>
          <label className="block">Confirm password<input className="input w-full" type={showConfirm ? "text" : "password"} autoComplete="new-password" value={confirm} minLength={8} maxLength={128} required disabled={busy} onChange={e => setConfirm(e.target.value)} /></label>
          <button type="button" className="btn-ghost" aria-pressed={showConfirm} onClick={() => setShowConfirm(!showConfirm)}>{showConfirm ? "Hide" : "Show"} confirmation password</button>
        </>}
        <label className="flex gap-2"><input type="checkbox" checked={confirmed} required disabled={busy} onChange={e => setConfirmed(e.target.checked)} />I confirm this {selected.action === "password" ? "password change" : "reset email"} for {selected.email}.</label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn-primary" disabled={busy || !confirmed}>{busy ? "Processing…" : selected.action === "password" ? "Save new password" : "Send reset link"}</button>
      </form>
    </Dialog>}
  </div>;
}
