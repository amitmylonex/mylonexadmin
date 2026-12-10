import React, { useEffect, useId, useRef } from "react";
export function Dialog({
  open,
  title,
  onClose,
  children,
  busy = false,
  variant = "dialog",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  busy?: boolean;
  variant?: "dialog" | "drawer";
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      style={variant === "drawer" ? {margin:0} : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className={variant === "drawer" ? "admin-dialog fixed inset-y-0 right-0 left-auto m-0 w-[min(640px,100vw)] max-w-none h-[100dvh] max-h-none overflow-auto border-l border-border bg-white p-4 sm:p-6 backdrop:bg-slate-900/40" : "admin-dialog m-auto w-[min(740px,94vw)] max-h-[90dvh] overflow-auto rounded-2xl border border-border bg-white p-4 sm:p-6 backdrop:bg-slate-900/40"}
    >
      <header className="flex gap-3 justify-between items-start border-b border-border pb-4 mb-5">
        <h2 id={id} className="min-w-0 break-words text-lg font-semibold">
          {title}
        </h2>
        <button type="button" className="btn-ghost shrink-0 text-xs" disabled={busy} onClick={onClose}>
          Close
        </button>
      </header>
      {children}
    </dialog>
  );
}
