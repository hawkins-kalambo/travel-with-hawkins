"use client";

import { useState } from "react";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { MALAWI_TOWNS } from "@/lib/tripSearchData";
import { IconWhatsApp } from "../Icon";

// Car hire request for when no car is listed for what the traveller needs:
// opens WhatsApp with the town, number of days and driver choice filled in.
// Used in the home page Car hire tab and on /car-hire.
export default function CarRequestForm() {
  const [town, setTown] = useState("Lilongwe");
  const [days, setDays] = useState(1);
  const [driver, setDriver] = useState<"with" | "without">("with");

  const message = `Hello Travel With Hawkins, I would like to hire a car ${driver === "with" ? "with a driver" : "without a driver"} in ${town} for ${days} day${days === 1 ? "" : "s"}.`;

  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_0.6fr_1fr_auto] sm:items-end">
      <label className="block text-xs font-bold text-navy">
        <span className="mb-1.5 block">Pickup town</span>
        <select className="template-input" value={town} onChange={(event) => setTown(event.target.value)}>
          {MALAWI_TOWNS.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-bold text-navy">
        <span className="mb-1.5 block">Days</span>
        <select className="template-input" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {Array.from({ length: 14 }, (_, index) => index + 1).map((count) => (
            <option key={count} value={count}>{count}</option>
          ))}
        </select>
      </label>
      <fieldset className="text-xs font-bold text-navy">
        <legend className="mb-1.5">Driver</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["with", "without"] as const).map((option) => (
            <label
              key={option}
              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border px-2 text-sm font-semibold ${
                driver === option ? "border-navy bg-sky-50 text-navy" : "border-slate-300 text-slate-700"
              }`}
            >
              <input type="radio" name="car-driver" className="sr-only" checked={driver === option} onChange={() => setDriver(option)} />
              {option === "with" ? "With driver" : "Self-drive"}
            </label>
          ))}
        </div>
      </fieldset>
      <a
        href={buildWhatsAppLink(message)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright"
      >
        <IconWhatsApp className="h-4 w-4" />
        Request a car
      </a>
    </div>
  );
}
