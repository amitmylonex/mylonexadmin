import { useState } from "react";
import { Dialog } from "../ui/Dialog";
import { FabricLoader } from "../FabricLoader";
export function ConfirmSignOutModal({isOpen,onClose,onConfirm}:{isOpen:boolean;onClose:()=>void;onConfirm:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false), [error,setError]=useState<string|null>(null);
  async function signOut() {
    setBusy(true); setError(null);
    try { await onConfirm(); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not sign out. Please try again."); }
    finally { setBusy(false); }
  }
  return <Dialog open={isOpen} title="Sign out of MyloNex?" onClose={onClose} busy={busy}>
    <p className="text-sm text-muted">Are you sure you want to end your active administrator session? You will need to sign back in to access operations.</p>
    {busy&&<FabricLoader label="Signing out…"/>}
    {error&&<p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
    <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
      <button type="button" className="btn-outline" disabled={busy} onClick={onClose}>Stay signed in</button>
      <button type="button" className="btn bg-destructive text-white" disabled={busy} onClick={signOut}>{busy?"Signing out…":"Sign out"}</button>
    </div>
  </Dialog>;
}
