import type { ReactNode } from "react";
import BoardProvider from "../_components/BoardProvider";

export default function MemberLayout({ children }: { children: ReactNode }) {
  return <BoardProvider>{children}</BoardProvider>;
}
