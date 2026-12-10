import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { PortalFooter } from "./PortalFooter";
export function AdminLayout({children,...navigation}:{children:ReactNode;currentView:string;userEmail:string;onNavigate:(view:string)=>void;onSignOut:()=>Promise<void>}) {
  return <div className="admin-shell min-h-screen bg-canvas text-ink font-sans antialiased"><Sidebar {...navigation}/><div id="admin-content" className="admin-content">{children}<PortalFooter/></div></div>;
}
