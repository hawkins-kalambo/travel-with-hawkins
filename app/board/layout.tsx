import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Board of Advisors",
  robots: { index: false, follow: false },
};

export default function BoardLayout({ children }: { children: ReactNode }) {
  return children;
}
