import type {ReactNode} from "react";
export function MobileNavigationDrawer({open,onClose,children}:{open:boolean;onClose:()=>void;children:ReactNode}) {
  return <>{open&&<button type="button" tabIndex={-1} aria-label="Dismiss navigation overlay" onClick={onClose} className="admin-nav-backdrop"/>}{children}</>;
}
