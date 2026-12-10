import { useEffect, useRef, useState } from "react";
import { Menu, X, LayoutDashboard, Users, Contact, ClipboardCheck, BadgeCheck, Files, Activity, SwatchBook, FlaskConical, PackageCheck, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navigationForRole } from "../../routes/admin-navigation";
import { useAdminViewState } from "../../hooks/useAdminViewState";
import { routePath } from "../../routes/useAdminRoute";
import { MobileNavigationDrawer } from "./MobileNavigationDrawer";
import { Logo } from "./Logo";
import { ConfirmSignOutModal } from "./ConfirmSignOutModal";

const icons = [LayoutDashboard, Users, Contact, ClipboardCheck, BadgeCheck, Files, Activity, SwatchBook, FlaskConical, PackageCheck];
interface SidebarProps { currentView: string; userEmail: string; onNavigate: (view: string) => void; onSignOut: () => Promise<void> }
export function Sidebar({ currentView, userEmail, onNavigate, onSignOut }: SidebarProps) {
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  const [confirm, setConfirm] = useState(false);
  const [collapsed, setCollapsed] = useAdminViewState("sidebar:collapsed", false);
  const drawerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const resize = () => { setDesktop(media.matches); setOpen(false); };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useEffect(() => { setOpen(false); }, [currentView]);
  useEffect(() => {
    if (!desktop && !open) drawerRef.current?.setAttribute("inert", "");
    else drawerRef.current?.removeAttribute("inert");
    if (!open || desktop) return;
    const bodyOverflow = document.body.style.overflow;
    const background = document.getElementById("admin-content");
    document.body.style.overflow = "hidden";
    background?.setAttribute("inert", "");
    const focusable = () => [...(drawerRef.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') || [])]
      .filter(node => node.getClientRects().length > 0);
    // Wait until the drawer's visible style is committed before moving focus.
    const focusFrame = requestAnimationFrame(() => focusable()[0]?.focus());
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
      if (event.key !== "Tab") return;
      const nodes = focusable(), first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || !drawerRef.current?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = bodyOverflow;
      cancelAnimationFrame(focusFrame);
      background?.removeAttribute("inert");
      document.removeEventListener("keydown", keyboard);
      if (toggleRef.current?.getClientRects().length) toggleRef.current.focus();
    };
  }, [open, desktop]);
  return <>
    <header className="admin-mobile-header">
      <div className="flex min-w-0 items-center gap-2"><Logo compact /><span className="text-sm font-semibold">Admin Console</span></div>
      <button ref={toggleRef} type="button" className="admin-nav-control" aria-label="Toggle navigation menu" aria-controls="admin-sidebar" aria-expanded={open} onClick={() => setOpen(value => !value)}><Menu size={22} /></button>
    </header>
    <MobileNavigationDrawer open={open && !desktop} onClose={() => setOpen(false)}>
      <aside ref={drawerRef} id="admin-sidebar" className={`admin-sidebar${collapsed ? " is-compact" : ""}${open ? " is-open" : ""}`}
        role={!desktop && open ? "dialog" : undefined} aria-modal={!desktop && open ? true : undefined} aria-label="Admin navigation">
        <div className="admin-sidebar-heading">
          <div className="admin-sidebar-identity min-w-0"><p className="label text-white/60">MyloNex</p><h2 className="text-xl font-semibold">Admin Console</h2><p className="mt-1 text-sm text-white/60 break-all">{userEmail}</p></div>
          <button type="button" className="admin-nav-control admin-close-nav" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={22} /></button>
          <button type="button" className="admin-nav-control admin-collapse-nav" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? <PanelLeftOpen size={22} /> : <PanelLeftClose size={22} />}</button>
        </div>
        <nav className="admin-sidebar-links" aria-label="Primary">
          {navigationForRole("ADMIN").map((item, index) => {
            const Icon = icons[index];
            return <a key={item.id} href={routePath({ view: item.id })} title={collapsed && desktop ? item.label : undefined}
              aria-label={item.label} aria-current={currentView === item.id ? "page" : undefined}
              onClick={event => { if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); onNavigate(item.id); setOpen(false); }}>
              <Icon size={20} aria-hidden="true" /><span className="admin-nav-label">{item.label}</span>
            </a>;
          })}
        </nav>
        <div className="admin-sidebar-footer"><button type="button" title={collapsed && desktop ? "Sign out" : undefined} aria-label="Sign out" onClick={() => { setOpen(false); setConfirm(true); }}><LogOut size={20} aria-hidden="true" /><span className="admin-nav-label">Sign out</span></button></div>
      </aside>
    </MobileNavigationDrawer>
    <ConfirmSignOutModal isOpen={confirm} onClose={() => setConfirm(false)} onConfirm={onSignOut} />
  </>;
}
