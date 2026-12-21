import type { Metadata } from "next";
import RateClient from "./RateClient";

export const metadata: Metadata = {
  title: "Rate your trip | Travel With Hawkins",
  robots: { index: false, follow: false },
};

export default async function RatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RateClient token={token} />;
}
