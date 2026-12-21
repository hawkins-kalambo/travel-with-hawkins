"use client";

import { useEffect, useState, type ReactNode } from "react";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { MALAWI_TOWNS } from "@/lib/tripSearchData";
import { AIRPORTS, SERVICE_LABEL, type ServiceKind } from "@/lib/serviceRequests";
import { IconCheck, IconWhatsApp } from "../Icon";

// One form for a taxi, an airport pickup or drop-off, car hire or a tour.
// It saves the request and the team is alerted at once by SMS and email, so
// the customer gets a call back instead of being sent to WhatsApp.

const PROFILE_KEY = "twh_profile";

function malawiToday() {
  return new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
}

function Field({ label, children, wide = false, hint }: { label: string; children: ReactNode; wide?: boolean; hint?: string }) {
  return (
    <label className={`block text-sm font-semibold text-slate-800 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

const SHORT: Record<ServiceKind, string> = {
  airport_pickup: "Airport pickup",
  airport_dropoff: "To the airport",
  taxi: "Taxi",
  car_hire: "Car hire",
  tour: "Tour",
};

const BUTTON: Record<ServiceKind, string> = {
  airport_pickup: "Request a pickup",
  airport_dropoff: "Request a ride to the airport",
  taxi: "Request a taxi",
  car_hire: "Request a car",
  tour: "Request a tour",
};

const WHATSAPP_START: Record<ServiceKind, string> = {
  airport_pickup: "Hello Travel With Hawkins, I need an airport pickup. My flight number is ",
  airport_dropoff: "Hello Travel With Hawkins, I need a ride to the airport from ",
  taxi: "Hello Travel With Hawkins, I need a taxi from ",
  car_hire: "Hello Travel With Hawkins, I would like to hire a car in ",
  tour: "Hello Travel With Hawkins, I would like a tour to ",
};

export default function ServiceRequestForm({ services, initial }: { services: ServiceKind[]; initial?: ServiceKind }) {
  const [service, setService] = useState<ServiceKind>(initial && services.includes(initial) ? initial : services[0]);
  const today = malawiToday();
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [airport, setAirport] = useState<string>(AIRPORTS[0]);
  const [town, setTown] = useState("Lilongwe");
  const [travelDate, setTravelDate] = useState(today);
  const [travelTime, setTravelTime] = useState("");
  const [asap, setAsap] = useState(false);
  const [passengers, setPassengers] = useState(1);
  const [bags, setBags] = useState(1);
  const [flightNumber, setFlightNumber] = useState("");
  const [days, setDays] = useState(1);
  const [withDriver, setWithDriver] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ reference: string; phone: string } | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") as { name?: string; phone?: string };
        if (saved.name) setName((v) => v || saved.name!);
        if (saved.phone) setPhone((v) => v || saved.phone!);
      } catch {}
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const isAirport = service === "airport_pickup" || service === "airport_dropoff";

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setError("");
    const body = {
      service,
      name,
      phone,
      email,
      pickup: service === "airport_pickup" ? airport : service === "car_hire" ? town : pickup,
      destination: service === "airport_dropoff" ? airport : destination,
      travelDate,
      travelTime: travelTime || null,
      asSoonAsPossible: service === "taxi" && asap,
      passengers: service === "car_hire" ? null : passengers,
      bags: isAirport ? bags : null,
      flightNumber: isAirport ? flightNumber : null,
      days: service === "car_hire" ? days : null,
      withDriver: service === "car_hire" ? withDriver : null,
      details,
    };
    try {
      const res = await fetch("/api/service-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await res.json();
      if (!result?.success) {
        setError(String(result?.error || "Couldn't send your request."));
        return;
      }
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}"), name: name.trim(), phone: phone.trim() }));
      } catch {}
      setSent({ reference: result.reference, phone: phone.trim() });
    } catch {
      setError("Couldn't reach us. Check your connection and try again, or message us on WhatsApp.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="rounded-2xl border border-green-200 bg-green-50 p-5 sm:p-6" role="status">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-green-700 text-white">
          <IconCheck className="h-5 w-5" />
        </span>
        <h3 className="mt-3 text-lg font-bold text-slate-900">Request sent: {sent.reference}</h3>
        <p className="mt-1 text-sm leading-6 text-slate-700">
          Our team has your {SERVICE_LABEL[service].toLowerCase()} request and will call you on <b>{sent.phone}</b> shortly to confirm the driver and the price. Keep your phone near you.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a
            href={buildWhatsAppLink(`Hello Travel With Hawkins, about my request ${sent.reference}: `)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-navy"
          >
            <IconWhatsApp className="h-4 w-4" />
            Add something on WhatsApp
          </a>
          <button type="button" onClick={() => setSent(null)} className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold text-navy underline-offset-2 hover:underline">
            Send another request
          </button>
        </div>
      </div>
    );
  }

  const peopleSelect = (
    <Field label="People">
      <select className="template-input" value={passengers} onChange={(e) => setPassengers(Number(e.target.value))}>
        {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </Field>
  );

  return (
    <form
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {services.length > 1 && (
        <div className="mb-5 grid gap-2 sm:flex" role="radiogroup" aria-label="What do you need?">
          {services.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={service === s}
              onClick={() => setService(s)}
              className={`min-h-11 rounded-lg border px-4 text-sm font-semibold transition ${service === s ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy"}`}
            >
              {SHORT[s]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {service === "taxi" && (
          <>
            <Field label="Pick me up at"><input className="template-input" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="e.g. Area 47, Sector 3, near the market" required /></Field>
            <Field label="Going to"><input className="template-input" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="e.g. Old Town Mall" required /></Field>
          </>
        )}
        {service === "airport_pickup" && (
          <>
            <Field label="Airport">
              <select className="template-input" value={airport} onChange={(e) => setAirport(e.target.value)}>
                {AIRPORTS.map((a) => <option key={a}>{a}</option>)}
              </select>
            </Field>
            <Field label="Flight number" hint="Optional, helps the driver track delays"><input className="template-input" value={flightNumber} onChange={(e) => setFlightNumber(e.target.value)} placeholder="e.g. ET 877" /></Field>
            <Field label="Take me to" wide><input className="template-input" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Hotel or address, e.g. Sunbird Capital, Lilongwe" required /></Field>
          </>
        )}
        {service === "airport_dropoff" && (
          <>
            <Field label="Pick me up at"><input className="template-input" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Hotel or address" required /></Field>
            <Field label="Airport">
              <select className="template-input" value={airport} onChange={(e) => setAirport(e.target.value)}>
                {AIRPORTS.map((a) => <option key={a}>{a}</option>)}
              </select>
            </Field>
            <Field label="Flight number" hint="Optional"><input className="template-input" value={flightNumber} onChange={(e) => setFlightNumber(e.target.value)} placeholder="e.g. KQ 425" /></Field>
          </>
        )}
        {service === "car_hire" && (
          <>
            <Field label="Collect the car in">
              <select className="template-input" value={town} onChange={(e) => setTown(e.target.value)}>
                {MALAWI_TOWNS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Number of days">
              <select className="template-input" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-sm font-semibold text-slate-800">Driver</legend>
              <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
                {[true, false].map((option) => (
                  <button
                    key={String(option)}
                    type="button"
                    aria-pressed={withDriver === option}
                    onClick={() => setWithDriver(option)}
                    className={`min-h-11 rounded-lg border text-sm font-semibold ${withDriver === option ? "border-navy bg-sky-50 text-navy" : "border-slate-300 text-slate-700"}`}
                  >
                    {option ? "With a driver" : "Self-drive"}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {service === "tour" && (
          <>
            <Field label="Where would you like to go?" wide><input className="template-input" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="e.g. Liwonde National Park, Cape Maclear, Mulanje" required /></Field>
            <Field label="Pick us up at"><input className="template-input" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Hotel or town" /></Field>
          </>
        )}

        {/* When */}
        {service === "taxi" && (
          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" className="h-4 w-4 accent-[#0D2655]" checked={asap} onChange={(e) => setAsap(e.target.checked)} />
              As soon as possible
            </label>
          </div>
        )}
        {!(service === "taxi" && asap) && (
          <>
            <Field label={service === "airport_pickup" ? "Landing date" : service === "airport_dropoff" ? "Flight date" : service === "car_hire" ? "First day" : "Date"}>
              <input className="template-input" type="date" min={today} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} required />
            </Field>
            {service !== "car_hire" && (
              <Field label={service === "airport_pickup" ? "Landing time" : service === "airport_dropoff" ? "Flight departs at" : service === "taxi" ? "Pickup time" : "Start time (optional)"}>
                <input className="template-input" type="time" value={travelTime} onChange={(e) => setTravelTime(e.target.value)} required={service !== "tour"} />
              </Field>
            )}
          </>
        )}
        {service !== "car_hire" && peopleSelect}
        {isAirport && (
          <Field label="Bags">
            <select className="template-input" value={bags} onChange={(e) => setBags(Number(e.target.value))}>
              {Array.from({ length: 21 }, (_, i) => i).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        )}

        {/* Who */}
        <div className="border-t border-slate-100 pt-4 sm:col-span-2">
          <p className="text-sm font-bold text-slate-900">Your details</p>
          <p className="text-xs text-slate-500">We call you on this number to confirm the driver and price.</p>
        </div>
        <Field label="Full name"><input className="template-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Phone number" hint="Malawi number, or with country code if you're abroad (+44…)">
          <input className="template-input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0991 234 567" required />
        </Field>
        <Field label="Email (optional)"><input className="template-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Anything else? (optional)">
          <input className="template-input" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 600))} placeholder={service === "car_hire" ? "e.g. 4x4, for a trip to Nyika" : "e.g. child seat, extra stop"} />
        </Field>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={sending} className="inline-flex min-h-12 items-center justify-center rounded-lg bg-orange px-6 text-sm font-bold text-navy transition hover:bg-orange-bright disabled:opacity-60">
          {sending ? "Sending…" : BUTTON[service]}
        </button>
        <a href={buildWhatsAppLink(WHATSAPP_START[service])} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy underline-offset-2 hover:underline">
          <IconWhatsApp className="h-4 w-4" />
          Or chat on WhatsApp
        </a>
      </div>
      <p className="mt-3 text-xs text-slate-500">No payment now. We confirm the price with you first.</p>
    </form>
  );
}
