"use client";

import { usePathname } from "next/navigation";
import SiteHeader from "../home/SiteHeader";
import SiteFooter from "../home/SiteFooter";
import { isPublicPath } from "@/lib/publicNav";

// Every public page shows the same header and footer, rendered once from the
// root layout; lib/publicNav.ts lists which pages count as public.

export function PublicHeader() {
  const pathname = usePathname() ?? "/";
  return isPublicPath(pathname) ? <SiteHeader /> : null;
}

export function PublicFooter() {
  const pathname = usePathname() ?? "/";
  return isPublicPath(pathname) ? <SiteFooter /> : null;
}
