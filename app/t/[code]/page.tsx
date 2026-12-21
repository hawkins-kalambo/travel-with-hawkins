import type { Metadata } from "next";
import TicketClient from "./TicketClient";

export const metadata: Metadata = {
  title: "Your bus ticket | Travel With Hawkins",
  robots: { index: false, follow: false },
};

export default async function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TicketClient code={code} />;
}
