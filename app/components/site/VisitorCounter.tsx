"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { countablePage } from "@/lib/visitorCounter";

/** Counts page visits without cookies. Private pages and personal details never leave the browser. */
export default function VisitorCounter() {
  return (
    <Analytics
      beforeSend={(event: BeforeSendEvent) => {
        const url = countablePage(event.url);
        return url ? { ...event, url } : null;
      }}
    />
  );
}
