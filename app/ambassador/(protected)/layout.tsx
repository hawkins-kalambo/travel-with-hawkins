import type { Metadata } from "next";
import type { ReactNode } from "react";
import AmbassadorProvider from "../_components/AmbassadorProvider";

export const metadata: Metadata = { title: "Ambassador portal", robots: { index: false } };

export default function AmbassadorPortalLayout({ children }: { children: ReactNode }) {
  return <AmbassadorProvider>{children}</AmbassadorProvider>;
}
