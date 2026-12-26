"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { fieldInput, fieldLabel, panel, primaryButton } from "../booking/styles";
import { IconCar, IconCheck, IconPlane, IconRoute, IconWhatsApp } from "../Icon";
import TripCard, { AIRPORT_CHOICES, lastDay, type TripDraft } from "./TripCard";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { MALAWI_TOWNS } from "@/lib/tripSearchData";
import { AIRPORTS, SERVICE_LABEL, type ServiceKind } from "@/lib/serviceRequests";
import { TOUR_PLACES, tourPlaceFor } from "@/lib/tourPlaces";
import styles from "./services.module.css";

// One form for a taxi, an airport pickup or drop-off, car hire or a tour, in
// two short steps: the trip, then who is travelling. It saves the request and
// the team is alerted at once by SMS and email, so the customer gets a call
// back instead of being sent to WhatsApp.

const PROFILE_KEY = "twh_profile";

function malawiToday() {
  return new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
}

const TABS: Record<ServiceKind, { label: string; Icon: typeof IconCar }> = {
  airport_pickup: { label: "From the airport", Icon: IconPlane },
  airport_dropoff: { label: "To the airport", Icon: IconPlane },
  taxi: { label: "Taxi in town", Icon: IconRoute },
  car_hire: { label: "Car hire", Icon: IconCar },
  tour: { label: "Tour", Icon: IconRoute },
};

const FIRST_STEP: Record<ServiceKind, string> = {
  airport_pickup: "Your flight",
  airport_dropoff: "Your flight",
  taxi: "Your ride",
  car_hire: "The car you need",
  tour: "Where would you like to go?",
};

const BUTTON: Record<ServiceKind, string> = {
  airport_pickup: "Ask for my pickup",
  airport_dropoff: "Ask for my ride",
  taxi: "Ask for a taxi",
  car_hire: "Ask for this car",
  tour: "Ask for this trip",
};

const WHATSAPP_START: Record<ServiceKind, string> = {
  airport_pickup: "Hello Travel With Hawkins, I need an airport pickup. My flight number is ",
  airport_dropoff: "Hello Travel With Hawkins, I need a ride to the airport from ",
  taxi: "Hello Travel With Hawkins, I need a taxi from ",
  car_hire: "Hello Travel With Hawkins, I would like to hire a car in ",
  tour: "Hello Travel With Hawkins, I would like a tour to ",
};

const choice = (on: boolean) => `min-h-[52px] rounded-xl border-[1.5px] px-3 text-[15px] font-bold leading-tight transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${on ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`;

function Field({ label, children, wide = false, hint }: { label: string; children: ReactNode; wide?: boolean; hint?: string }) {
  return (
    <label className={`block min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <span className={fieldLabel}>{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm leading-snug text-slate-text">{hint}</span>}
    </label>
  );
}

/** A number set with two big buttons: easier with a thumb than a long list. */
function Counter({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const button = "grid h-12 w-12 flex-none place-items-center rounded-[10px] text-2xl font-bold leading-none text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 disabled:text-[#b9c5d8]";
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <span className={fieldLabel}>{label}</span>
      <div className="flex min-h-[50px] items-center justify-between rounded-xl border-[1.5px] border-[#b9c5d8] bg-white">
        <button type="button" aria-label={`Fewer: ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}>−</button>
        <output aria-live="polite" className="text-lg font-extrabold text-navy-midnight">{value}</output>
        <button type="button" aria-label={`More: ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}>+</button>
      </div>
    </div>
  );
}

export default function ServiceRequestForm({ services, initial, onService }: { services: ServiceKind[]; initial?: ServiceKind; onService?: (service: ServiceKind) => void }) {
  const [service, setService] = useState<ServiceKind>(initial && services.includes(initial) ? initial : services[0]);
  const today = malawiToday();
  const [step, setStep] = useState<1 | 2>(1);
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
  const topRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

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

  /** Bring the top of the form into view, and tell a screen reader where we are. */
  const show = () =>
    window.setTimeout(() => {
      topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      headingRef.current?.focus({ preventScroll: true });
    }, 0);

  const pickService = (next: ServiceKind) => {
    setService(next);
    onService?.(next);
  };
  const isAirport = service === "airport_pickup" || service === "airport_dropoff";
  const trip: TripDraft = { service, pickup, destination, airport, town, travelDate, travelTime, asap: service === "taxi" && asap, passengers, bags, days, withDriver, flightNumber, name };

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
      show();
    } catch {
      setError("Couldn't reach us. Check your connection and try again, or message us on WhatsApp.");
    } finally {
      setSending(false);
    }
  };

  const whatsApp = (label: string, text: string) => (
    <a href={buildWhatsAppLink(text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg text-[15px] font-bold text-navy underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
      <IconWhatsApp className="h-5 w-5 text-[#168c4b]" />
      {label}
    </a>
  );
  const heading = "text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy outline-none lg:text-[26px]";

  return (
    <div ref={topRef} className="grid scroll-mt-20 items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-10">
      {/* On a phone the card shows from the second step on, where there is something to check. */}
      <div className={`${step === 1 && !sent ? "hidden" : ""} lg:order-2 lg:sticky lg:top-24 lg:block`}>
        <TripCard trip={trip} reference={sent?.reference} />
        <p className="mt-4 hidden text-center text-sm text-slate-text lg:block">{sent ? "Keep this number until we call you." : "Your trip writes itself here."}</p>
      </div>

      {sent ? (
        <div className={`${panel} lg:order-1`} role="status">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[#0f6b38] text-white"><IconCheck className="h-6 w-6" /></span>
          <h2 ref={headingRef} tabIndex={-1} className={`mt-4 ${heading}`}>We have your request</h2>
          <p className="mt-2 text-base leading-relaxed">
            Our team will call you on <b>{sent.phone}</b> to confirm {service === "car_hire" ? "the car" : "the driver"} and the price. Keep your phone near you.
          </p>
          <p className="mt-3 text-base leading-relaxed">Your {SERVICE_LABEL[service].toLowerCase()} request is <b>{sent.reference}</b>. You have paid nothing yet.</p>
          <div className="mt-5 flex flex-col items-start gap-1.5">
            {whatsApp("Add something on WhatsApp", `Hello Travel With Hawkins, about my request ${sent.reference}: `)}
            <button type="button" onClick={() => { setSent(null); setStep(1); }} className="min-h-11 text-[15px] font-bold text-navy underline underline-offset-4">Send another request</button>
          </div>
        </div>
      ) : (
        <form
          className={`${panel} lg:order-1`}
          onSubmit={(e) => {
            e.preventDefault();
            if (step === 2) return void submit();
            setError("");
            setStep(2);
            show();
          }}
        >
          <p className="text-sm font-semibold text-slate-text">Step {step} of 2</p>
          <h2 ref={headingRef} tabIndex={-1} className={`mt-0.5 ${heading}`}>{step === 1 ? FIRST_STEP[service] : "Who should we call?"}</h2>

          {step === 1 ? (
            <>
              {services.length > 1 && (
                <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="What do you need?">
                  {services.map((s) => {
                    const { label, Icon } = TABS[s];
                    return (
                      <button key={s} type="button" role="radio" aria-checked={service === s} onClick={() => pickService(s)} className={`${choice(service === s)} flex flex-col items-center justify-center gap-1.5 py-3 text-center text-sm sm:text-[15px]`}>
                        <Icon className={`h-6 w-6 ${service === s ? "text-orange-bright" : "text-navy"} ${s === "airport_pickup" ? "rotate-90" : ""}`} />
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
                {service === "tour" && (
                  <>
                    <div className="sm:col-span-2">
                      <div className={`${styles.swipe} -mx-5 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 sm:-mx-7 sm:px-7 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0`} role="group" aria-label="Places people love">
                        {TOUR_PLACES.map((place) => {
                          const on = tourPlaceFor(destination)?.code === place.code;
                          return (
                            <button key={place.code} type="button" aria-pressed={on} onClick={() => setDestination(place.name)} className={`relative flex w-[148px] flex-none snap-start flex-col scroll-ml-5 overflow-hidden rounded-xl border-[3px] text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50 lg:w-auto ${on ? "border-orange" : "border-transparent"}`}>
                              {/* eslint-disable-next-line @next/next/no-img-element -- our own small drawing */}
                              <img src={place.picture} alt="" width={320} height={220} loading="lazy" className="aspect-[320/220] w-full rounded-lg object-cover" />
                              <span className="block px-1 pb-1 pt-1.5">
                                <span className="block text-[15px] font-extrabold leading-tight text-navy">{place.short}</span>
                                <span className="mt-0.5 block text-[13px] leading-snug text-slate-text">{place.about}</span>
                              </span>
                              {on && <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-orange text-navy-midnight"><IconCheck className="h-4 w-4" /></span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <Field label="Your place, or somewhere else"><input className={fieldInput} value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Type any place in Malawi" required /></Field>
                    <Field label="Pick us up at (optional)"><input className={fieldInput} value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Hotel or town" /></Field>
                  </>
                )}
                {isAirport && (
                  <fieldset className="sm:col-span-2">
                    <legend className={fieldLabel}>Airport</legend>
                    <div className="grid grid-cols-3 gap-2">
                      {AIRPORT_CHOICES.map((a) => (
                        <button key={a.value} type="button" aria-pressed={airport === a.value} aria-label={a.value} onClick={() => setAirport(a.value)} className={choice(airport === a.value)}>
                          {a.town}
                          <span className={`block text-xs font-semibold ${airport === a.value ? "text-white/80" : "text-slate-text"}`}>{a.code}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {(service === "taxi" || service === "airport_dropoff") && (
                  <Field label="Pick me up at" wide={service === "airport_dropoff"}><input className={fieldInput} value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder={service === "taxi" ? "Area 47, near the market" : "Hotel or address"} required /></Field>
                )}
                {service === "taxi" && <Field label="Going to"><input className={fieldInput} value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Old Town Mall" required /></Field>}
                {service === "airport_pickup" && <Field label="Take me to" wide><input className={fieldInput} value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Hotel or address" required /></Field>}
                {service === "car_hire" && (
                  <>
                    <Field label="Collect the car in">
                      <select className={fieldInput} value={town} onChange={(e) => setTown(e.target.value)}>
                        {MALAWI_TOWNS.map((t) => <option key={t} value={t}>{t.replace(/ City$/, "")}</option>)}
                      </select>
                    </Field>
                    <fieldset className="min-w-0">
                      <legend className={fieldLabel}>Who drives?</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {[true, false].map((option) => (
                          <button key={String(option)} type="button" aria-pressed={withDriver === option} onClick={() => setWithDriver(option)} className={choice(withDriver === option)}>{option ? "A driver" : "I drive"}</button>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}

                {service === "taxi" && (
                  <fieldset className="sm:col-span-2">
                    <legend className={fieldLabel}>When?</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {[true, false].map((option) => (
                        <button key={String(option)} type="button" aria-pressed={asap === option} onClick={() => setAsap(option)} className={choice(asap === option)}>{option ? "Now" : "Choose a time"}</button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {!(service === "taxi" && asap) && (
                  <div className={`grid gap-3 sm:col-span-2 sm:gap-5 ${service === "car_hire" ? "sm:grid-cols-2" : "grid-cols-[1.25fr_1fr] sm:grid-cols-2"}`}>
                    <Field label={service === "airport_pickup" ? "You land on" : service === "airport_dropoff" ? "You fly on" : service === "car_hire" ? "First day" : "Date"}>
                      <input className={fieldInput} type="date" min={today} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} required />
                    </Field>
                    {service === "car_hire" ? (
                      <div>
                        <Counter label="Number of days" value={days} min={1} max={30} onChange={setDays} />
                        {days > 1 && lastDay(travelDate, days) && <p className="mt-1.5 text-sm text-slate-text">Until {lastDay(travelDate, days)}</p>}
                      </div>
                    ) : (
                      <Field label={service === "airport_pickup" ? "At" : service === "airport_dropoff" ? "Flight leaves at" : service === "taxi" ? "Pickup time" : "Time (optional)"}>
                        <input className={fieldInput} type="time" value={travelTime} onChange={(e) => setTravelTime(e.target.value)} required={service !== "tour"} />
                      </Field>
                    )}
                  </div>
                )}
                {service !== "car_hire" && (
                  <div className={`grid gap-3 sm:gap-5 ${isAirport ? "grid-cols-2 sm:col-span-2" : ""}`}>
                    <Counter label="People" value={passengers} min={1} max={30} onChange={setPassengers} />
                    {isAirport && <Counter label="Bags" value={bags} min={0} max={20} onChange={setBags} />}
                  </div>
                )}
                {isAirport && <Field label="Flight number (optional)" wide hint={service === "airport_pickup" ? "It helps the driver follow a late flight." : undefined}><input className={fieldInput} value={flightNumber} onChange={(e) => setFlightNumber(e.target.value.slice(0, 12))} placeholder="ET 877" autoCapitalize="characters" /></Field>}
              </div>
              <button type="submit" className={`${primaryButton} mt-6 w-full sm:w-auto sm:min-w-52`}>Next</button>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-base leading-relaxed text-[#43566a]">We call you with {service === "car_hire" ? "a car" : "a driver"} and the price. You pay nothing now.</p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
                <Field label="Full name"><input className={fieldInput} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
                <Field label="Phone number" hint="From abroad? Start with your country code, like +44."><input className={fieldInput} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0991 234 567" required /></Field>
                <Field label="Email (optional)"><input className={fieldInput} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                <Field label="Anything else? (optional)"><input className={fieldInput} value={details} onChange={(e) => setDetails(e.target.value.slice(0, 600))} placeholder={service === "car_hire" ? "A 4x4, for a trip to Nyika" : "A child seat, an extra stop"} /></Field>
              </div>
              {error && <p role="alert" className="mt-4 rounded-xl bg-red-100 px-4 py-3 text-[15px] font-semibold text-red-800">{error}</p>}
              <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse sm:justify-end sm:gap-4">
                <button type="submit" disabled={sending} className={`${primaryButton} w-full sm:w-auto`}>{sending ? "Sending" : BUTTON[service]}</button>
                <button type="button" onClick={() => { setStep(1); show(); }} className="min-h-12 rounded-xl px-4 text-base font-bold text-navy hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">Change my trip</button>
              </div>
            </>
          )}
          <div className="mt-4 border-t border-[#e6ebf3] pt-2.5">{whatsApp("Or ask us on WhatsApp", WHATSAPP_START[service])}</div>
        </form>
      )}
    </div>
  );
}
