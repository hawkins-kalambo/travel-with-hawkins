import type { ReactNode } from "react";
import AdminProvider from "../_components/AdminProvider";
import AdminShell from "../_components/AdminShell";

/** Every signed-in admin page. The route group adds nothing to the address. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminProvider><AdminShell>{children}</AdminShell></AdminProvider>;
}
