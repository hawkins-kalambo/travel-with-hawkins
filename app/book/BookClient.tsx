"use client";

import { FormEvent, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCheck, IconClipboard, IconClock, IconWhatsApp } from "../components/Icon";
import JourneyBand from "../components/booking/JourneyBand";
import PlacesPair from "../components/booking/PlacesPair";
import PaymentMethods from "../components/booking/PaymentMethods";
import TripTicket, { TicketField, TripLine } from "../components/booking/TripTicket";
import styles from "../components/booking/booking.module.css";
import { panel, panelTitle, primaryButton } from "../components/booking/styles";
import SeatPicker from "../components/SeatPicker";
import { bookingFeeTotal, FREE_CANCEL_HOURS } from "@/lib/bookingPolicy";
import OperatorStars from "../components/OperatorStars";
import { formatMwk } from "@/lib/currency";
import { formatDuration } from "@/lib/routeStops";
import { normalizeMalawiPhone } from "@/lib/phoneNumbers";
import { normalizeBookingRecord } from "@/lib/bookingClientUtils";
import { REFERRAL_STORAGE_KEY, resolveInitialReferral, type ReferralSource } from "@/lib/referralStorage";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import type { ActiveRoute } from "@/lib/routesClient";
import type { ActiveUniversity } from "@/lib/universitiesClient";
import { lookupBuses, lookupRoutes, malawiToday, resolveTrip } from "@/lib/tripLookup";
import {
  addDays,
  buildBookingPayload,
  buildTripsHref,
  formatTripDate,
  LAST_BOOKING_KEY,
  seatsLeftLabel,
  sortBuses,
  type BusOption,
} from "@/lib/tripSearch";

type BookClientProps = {
  universities: ActiveUniversity[];
  initialFrom: string;
  initialTo: string;
  initialDate: string;
  initialSeats: number;
  initialRouteId: string;
  initialBusId: string;
  initialReferralCode: string | null;
};

type Booked = {
  bookingId: string;
  phone: string;
  fare?: number;
  bookingFeeAmount?: number;
  expiresAt?: string;
  operator?: string;
  seatNumbers?: string[];
};

/** The part of the form a problem belongs to, so it shows there and not at the bottom. */
type ErrorField = "bus" | "seats" | "name" | "phone" | "referral" | "form";

type ReferralState = { state: "idle" | "checking" | "valid" | "invalid"; message?: string };

const PROFILE_KEY = "twh_profile";

export default function BookClient({
  universities,
  initialFrom,
  initialTo,
  initialDate,
  initialSeats,
  initialRouteId,
  initialBusId,
  initialReferralCode,
}: BookClientProps) {
  const today = malawiToday();
  const trip = useMemo(() => resolveTrip(initialFrom, initialTo, universities), [initialFrom, initialTo, universities]);

  const [travelDate, setTravelDate] = useState(initialDate && initialDate >= today ? initialDate : today);
  const [seats, setSeats] = useState(initialSeats);
  const [routeId, setRouteId] = useState(initialRouteId);
  const [busId, setBusId] = useState(initialBusId);
  const [stopId, setStopId] = useState("");
  // Seat map of the chosen bus, when its operator drew one.
  const [seatLabels, setSeatLabels] = useState<string[]>([]);
  const [hasSeatMap, setHasSeatMap] = useState(false);
  const [seatMapKey, setSeatMapKey] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [studentId, setStudentId] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [referralSource, setReferralSource] = useState<ReferralSource | null>(null);
  const [referral, setReferral] = useState<ReferralState>({ state: "idle" });
  const [showReferral, setShowReferral] = useState(false);
  const [feePerSeat, setFeePerSeat] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setErrorState] = useState<{ field: ErrorField; message: string } | null>(null);
  const [changingBus, setChangingBus] = useState(false);
  const [booked, setBooked] = useState<Booked | null>(null);

  // Saved traveller details, a referral code from an ambassador link, and
  // the booking fee. Deferred with setTimeout(0) like the home page does,
  // so these stay "read external state on mount" effects.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") as { name?: string; phone?: string; studentId?: string };
        if (saved.name) setName(saved.name);
        if (saved.phone) setPhone(saved.phone);
        if (saved.studentId) setStudentId(saved.studentId);
      } catch {}

      let storedRaw: string | null = null;
      try {
        storedRaw = localStorage.getItem(REFERRAL_STORAGE_KEY);
      } catch {}
      const resolved = resolveInitialReferral({ urlCode: initialReferralCode, storedRaw });
      if (resolved) {
        if (resolved.nextStoredValue) {
          try {
            localStorage.setItem(REFERRAL_STORAGE_KEY, resolved.nextStoredValue);
          } catch {}
        }
        setReferralCode(resolved.code);
        setReferralSource(resolved.source);
        setShowReferral(true);
      }
    }, 0);

    fetch("/api/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((result) => {
        const fee = Number((result as { settings?: { booking_fee?: unknown } } | null)?.settings?.booking_fee);
        if (Number.isFinite(fee) && fee >= 0) setFeePerSeat(fee);
      })
      .catch(() => {});

    return () => window.clearTimeout(timer);
  }, [initialReferralCode]);

  const tripKey = trip ? `${initialFrom}|${initialTo}` : "";
  const [routeResult, setRouteResult] = useState<{ key: string; routes: ActiveRoute[] } | null>(null);
  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    lookupRoutes(trip).then((routes) => {
      if (!cancelled) setRouteResult({ key: tripKey, routes });
    });
    return () => {
      cancelled = true;
    };
  }, [trip, tripKey]);
  const routes = routeResult?.key === tripKey ? routeResult.routes : null;

  const busKey = routes ? `${tripKey}|${travelDate}` : "";
  const [busResult, setBusResult] = useState<{ key: string; buses: BusOption[] } | null>(null);
  useEffect(() => {
    if (!routes || !trip) return;
    let cancelled = false;
    lookupBuses(routes.map((route) => route.id), travelDate, trip).then((buses) => {
      if (!cancelled) setBusResult({ key: busKey, buses: sortBuses(buses, "earliest") });
    });
    return () => {
      cancelled = true;
    };
    // busKey captures routes + date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busKey]);
  const buses = busResult?.key === busKey ? busResult.buses : null;
  const loading = Boolean(trip && (routes === null || buses === null));

  // What has been chosen. A bus decides its route; with one route and no
  // timetable, that route is used; several routes need the traveller to pick.
  const chosenBus = buses?.find((bus) => bus.departureId === busId && bus.available) ?? null;
  const routeChoice = chosenBus
    ? routes?.find((route) => route.id === chosenBus.routeId) ?? null
    : routes?.find((route) => route.id === routeId) ?? (routes && routes.length === 1 ? routes[0] : null);
  const needsBus = Boolean(buses && buses.some((bus) => bus.available) && !chosenBus);
  const needsRoute = Boolean(routes && routes.length > 1 && !routeChoice && !needsBus);
  const fullyBooked = Boolean(buses && buses.length > 0 && !buses.some((bus) => bus.available));
  const maxSeats = chosenBus ? Math.max(1, Math.min(10, chosenBus.seatsLeft)) : 10;
  const farePerSeat = chosenBus?.fare || routeChoice?.fare || 0;
  // The bus's own stops, when its operator listed them; the first is the default.
  const segment = routeChoice?.segment ?? null;
  const busStops = chosenBus
    ? chosenBus.stops
    : segment?.boardingStopId
      ? [{ id: segment.boardingStopId, label: segment.boardingLabel, time: "" }]
      : [];
  const boardingStop = busStops.find((stop) => stop.id === stopId) ?? busStops[0] ?? null;
  const bookingFee = feePerSeat === null ? null : bookingFeeTotal(feePerSeat, booked ? seats : Math.min(seats, maxSeats));
  const pickupText = boardingStop ? [boardingStop.label, boardingStop.time].filter(Boolean).join(", ") : null;
  const nextDay = chosenBus?.journey?.day ?? 0;
  const isCampus = trip?.kind === "campus";

  const changeDate = (value: string) => {
    setTravelDate(value);
    setChangingBus(false);
    setBusId("");
    setStopId("");
    setSeatLabels([]);
    setHasSeatMap(false);
  };

  const checkReferral = async (code: string): Promise<boolean> => {
    if (!code.trim()) {
      setReferral({ state: "idle" });
      return true;
    }
    setReferral({ state: "checking", message: "Checking code…" });
    try {
      const res = await fetch("/api/referrals/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralCode: code.trim() }),
      });
      const result = await res.json();
      if (result?.success && result?.valid) {
        setReferral({ state: "valid", message: "Referral code applied." });
        return true;
      }
      setReferral({ state: "invalid", message: String(result?.error || "This referral code isn't valid.") });
      return false;
    } catch {
      // Same as the home page: a network blip shouldn't block a booking.
      setReferral({ state: "idle" });
      return true;
    }
  };

  const removeReferral = () => {
    setReferralCode("");
    setReferralSource(null);
    setReferral({ state: "idle" });
    try {
      localStorage.removeItem(REFERRAL_STORAGE_KEY);
    } catch {}
  };

  /** Shows a problem where it is, and brings that part of the form into view. */
  const fail = (field: ErrorField, message: string) => {
    setErrorState({ field, message });
    if (field === "bus") setChangingBus(true);
    window.setTimeout(() => {
      const place = document.getElementById(`at-${field}`);
      place?.scrollIntoView({ block: "center", behavior: "smooth" });
      place?.querySelector<HTMLElement>("input:not([type=radio])")?.focus({ preventScroll: true });
    }, 0);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trip) return;
    setErrorState(null);
    if (needsBus) return fail("bus", "Please choose a bus.");
    if (needsRoute) return fail("bus", "Please choose a bus company.");
    if (fullyBooked) return fail("bus", "All buses are full on this date. Please pick another date.");
    if (chosenBus && seats > chosenBus.seatsLeft) return fail("seats", `Only ${chosenBus.seatsLeft} seats are left on this bus.`);
    if (chosenBus && hasSeatMap && seatLabels.length !== seats) {
      return fail("seats", `Please choose ${seats === 1 ? "your seat" : `${seats} seats`} on the seat map.`);
    }
    if (name.trim().length < 2) return fail("name", "Please enter the passenger's full name.");
    if (!normalizeMalawiPhone(phone)) return fail("phone", "Please enter a valid Malawi phone number, for example 0991 234 567.");

    let code = referralCode.trim();
    if (code && !(await checkReferral(code))) {
      if (referralSource === "link") {
        // Auto-captured from a shared link, not typed: drop it silently.
        code = "";
        removeReferral();
      } else {
        return fail("referral", "Please use a valid referral code or remove it.");
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          buildBookingPayload({
            trip,
            name,
            phone,
            email,
            studentId,
            seats,
            travelDate,
            routeId: routeChoice?.id,
            departureId: chosenBus?.departureId,
            referralCode: code,
            boardingStop,
            dropoffStopId: chosenBus ? chosenBus.journey?.dropoffStopId : segment?.dropoffStopId,
            partOfRoute: Boolean(segment),
            seatLabels: chosenBus && hasSeatMap ? seatLabels : undefined,
          })
        ),
      });
      const result = await res.json();
      if (result?.success) {
        const record = normalizeBookingRecord(result.booking ?? {});
        const bookingId = record.bookingId || (typeof result.bookingId === "string" ? result.bookingId : "");
        try {
          localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: name.trim(), studentId: studentId.trim(), phone: phone.trim() }));
          if (bookingId) sessionStorage.setItem(LAST_BOOKING_KEY, JSON.stringify({ bookingId, contact: phone.trim() }));
        } catch {}
        if (!bookingId) {
          fail("form", String(result?.message || "This booking was already received. Check your SMS or use Find my booking."));
          setSubmitting(false);
          return;
        }
        setBooked({
          bookingId,
          phone: phone.trim(),
          fare: record.fare,
          bookingFeeAmount: record.bookingFeeAmount,
          expiresAt: record.bookingExpiresAt,
          operator: typeof result.operatorDisplayName === "string" ? result.operatorDisplayName : chosenBus?.operator.name,
          seatNumbers: Array.isArray(result.seatNumbers) ? result.seatNumbers.map(String) : undefined,
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        if (res.status === 409) {
          // Someone took a chosen seat first: show the map as it is now.
          setSeatLabels([]);
          setSeatMapKey((key) => key + 1);
        }
        fail("form", String(result?.error || "Booking failed. Please try again."));
      }
    } catch {
      fail("form", "Network error. Please check your connection and try again.");
    }
    setSubmitting(false);
  };

  if (!trip) return <ChooseTrip universities={universities} today={today} />;

  const backHref = buildTripsHref({ from: initialFrom, to: initialTo, date: travelDate, seats });
  const count = booked ? seats : Math.min(seats, maxSeats);
  const choosingBus = !booked && (loading || !chosenBus || changingBus);
  const operator = chosenBus?.operator ?? (booked?.operator || routeChoice?.operatorName ? { name: String(booked?.operator || routeChoice?.operatorName) } : null);
  const seatNumbers = [...(booked ? booked.seatNumbers ?? [] : hasSeatMap ? seatLabels : [])].sort((a, b) => Number(a) - Number(b));
  const pickup = pickupText ?? (routeChoice?.pickupLabel || null);
  const fareTotal = (booked?.fare ?? farePerSeat) * count;
  const feeTotal = booked?.bookingFeeAmount ?? bookingFee;
  const errorAt = (field: ErrorField) => (error?.field === field ? error.message : "");
  // A problem goes away as soon as the traveller starts to fix it.
  const clear = (field: ErrorField) => {
    if (error?.field === field) setErrorState(null);
  };

  const setCount = (next: number) => {
    clear("seats");
    setSeats(next);
    setSeatLabels((labels) => labels.slice(-next));
  };

  const ticket = (
    <TripTicket
      operator={operator}
      vehicle={chosenBus ? [chosenBus.vehicle?.name, `${chosenBus.capacity} seats`].filter(Boolean).join(", ") : null}
      corner={
        !booked && chosenBus && !changingBus && (buses?.length ?? 0) > 0 ? (
          <button type="button" onClick={() => setChangingBus(true)} className="ml-auto min-h-11 flex-none rounded-xl bg-[#eef3fa] px-3.5 text-sm font-bold text-navy transition hover:bg-[#e4ecf7]">
            Change
          </button>
        ) : null
      }
      top={
        <TripLine
          from={initialFrom}
          to={initialTo}
          departs={chosenBus ? chosenBus.departureTime : null}
          arrives={chosenBus?.arrivalTime ?? null}
          note={chosenBus?.journey?.minutes ? formatDuration(chosenBus.journey.minutes) : null}
        />
      }
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <TicketField label="Date" value={formatTripDate(nextDay > 0 ? addDays(travelDate, nextDay) : travelDate) + (nextDay > 0 ? " (next day)" : "")} />
        <TicketField label={count === 1 ? "Seat" : "Seats"} value={seatNumbers.length ? seatNumbers.join(", ") : hasSeatMap && !booked ? null : `${count} seat${count === 1 ? "" : "s"}`} empty="Choose below" />
        <TicketField label="Passenger" value={name.trim()} empty="Your name" />
        <TicketField label="Gets on at" value={pickup} empty={chosenBus ? initialFrom : "Confirmed by SMS"} />
      </dl>
    </TripTicket>
  );

  return (
    <main className="min-h-screen bg-off-white pb-32 text-navy-midnight lg:pb-20">
      <JourneyBand
        step={booked ? 3 : chosenBus || (!needsBus && !needsRoute && !loading) ? 2 : 1}
        title={booked ? "Pay to confirm your seat" : needsBus && !loading ? "Choose your bus" : "Almost on board"}
        subtitle={`${initialFrom} to ${initialTo}, ${formatTripDate(travelDate)}`}
        back={booked ? undefined : { href: backHref, label: "Back to buses" }}
      />

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pt-4 sm:px-8 lg:grid-cols-[1fr_390px] lg:items-start lg:gap-8 lg:pt-8">
        <aside className="contents lg:sticky lg:top-24 lg:order-2 lg:grid lg:gap-4">
          <div className={booked ? "order-2" : "order-1"}>{ticket}</div>
          <div className="order-3">
            <Costs count={count} fareTotal={fareTotal} feeTotal={feeTotal} />
          </div>
        </aside>

        {booked ? (
          <div className="order-1">
            <PayStep booked={booked} seats={seats} />
          </div>
        ) : (
          <form id="booking-form" onSubmit={submit} className="order-2 grid min-w-0 grid-cols-1 gap-4 lg:order-1" noValidate>
            {choosingBus && (
              <Panel
                id="at-bus"
                title={changingBus ? "Change your bus" : "Bus"}
                action={
                  <label className="flex min-w-0 items-center gap-2 text-sm text-slate-text">
                    <span>Date</span>
                    <input type="date" className="template-input !w-40 !py-2" min={today} value={travelDate} onChange={(event) => changeDate(event.target.value)} />
                  </label>
                }
              >
                {loading && <div className="h-20 animate-pulse rounded-xl bg-slate-100" aria-label="Loading buses" />}

                {!loading && buses && buses.length > 0 && (
                  <fieldset className="grid gap-2">
                    <legend className="sr-only">Choose a bus</legend>
                    {buses.map((bus) => (
                      <Choice
                        key={bus.departureId}
                        name="bus"
                        checked={bus.departureId === chosenBus?.departureId}
                        disabled={!bus.available}
                        onChange={() => {
                          clear("bus");
                          setBusId(bus.departureId);
                          setStopId("");
                          setChangingBus(false);
                          if (bus.departureId !== chosenBus?.departureId) {
                            setSeatLabels([]);
                            setHasSeatMap(false);
                          }
                          setRouteId(bus.routeId);
                          if (seats > bus.seatsLeft) setSeats(Math.max(1, bus.seatsLeft));
                        }}
                        onClick={() => {
                          if (bus.departureId === chosenBus?.departureId) setChangingBus(false);
                        }}
                      >
                        <span className="w-14 flex-none text-lg font-extrabold tracking-[-0.02em] text-navy">{bus.departureTime}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold leading-snug">
                            {bus.operator.name}
                            <OperatorStars rating={bus.operator.rating} />
                          </span>
                          {bus.journey && bus.journey.day > 0 && (
                            <span className="block text-[13px] font-semibold text-orange-text">Next day, {formatTripDate(addDays(travelDate, bus.journey.day))}</span>
                          )}
                          <span className={`block text-[13px] ${bus.available && bus.seatsLeft <= 5 ? "font-semibold text-amber-700" : "text-slate-text"}`}>{seatsLeftLabel(bus)}</span>
                        </span>
                        <span className="whitespace-nowrap text-right text-[15px] font-bold">{bus.fare > 0 ? formatMwk(bus.fare) : "Fare by SMS"}</span>
                      </Choice>
                    ))}
                    {fullyBooked && <p className="text-sm font-semibold text-red-700">All buses are full on this date. Try another date.</p>}
                  </fieldset>
                )}

                {!loading && buses && buses.length === 0 && routes && routes.length > 1 && (
                  <fieldset className="grid gap-2">
                    <legend className="mb-2 text-sm text-slate-text">Choose a bus company. Your departure time is confirmed by SMS.</legend>
                    {routes.map((route) => (
                      <Choice key={route.id} name="route" checked={route.id === routeChoice?.id} onChange={() => { setRouteId(route.id); clear("bus"); }}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-bold leading-snug">{route.operatorName || "Travel With Hawkins partner"}</span>
                          {route.pickupLabel && <span className="block text-[13px] text-slate-text">Pickup: {route.pickupLabel}</span>}
                        </span>
                        <span className="whitespace-nowrap text-[15px] font-bold">{route.fare > 0 ? formatMwk(route.fare) : "Fare by SMS"}</span>
                      </Choice>
                    ))}
                  </fieldset>
                )}

                {!loading && buses && buses.length === 0 && routes && routes.length === 1 && (
                  <div className="rounded-xl bg-[#eef3fa] p-4 text-sm leading-relaxed">
                    <p className="font-bold">{routes[0].operatorName || "Travel With Hawkins partner"}</p>
                    {routes[0].pickupLabel && <p className="text-slate-text">Pickup: {routes[0].pickupLabel}</p>}
                    <p className="text-slate-text">The departure time is confirmed by SMS before you travel.</p>
                  </div>
                )}

                {!loading && routes && routes.length === 0 && (
                  <div className="rounded-xl bg-orange-soft p-4 text-sm leading-relaxed">
                    <p className="font-bold">Booking request</p>
                    <p className="text-slate-700">No bus is listed for this trip yet. Send your details and we&apos;ll look for a bus and confirm by SMS.</p>
                  </div>
                )}
                <FieldError message={errorAt("bus")} />
              </Panel>
            )}

            <Panel id="at-seats" title={hasSeatMap ? "Seats" : "Passengers"} action={<Stepper value={count} max={maxSeats} onChange={setCount} />}>
              {chosenBus ? (
                <>
                  <SeatPicker departureId={chosenBus.departureId} seats={count} selected={seatLabels} onChange={(labels) => { setSeatLabels(labels); clear("seats"); }} onMap={setHasSeatMap} reloadKey={seatMapKey} />
                  {!hasSeatMap && <p className="text-sm leading-relaxed text-slate-text">{seatsLeftLabel(chosenBus)}. You sit in any free seat on this bus.</p>}
                </>
              ) : (
                <p className="text-sm leading-relaxed text-slate-text">How many people are travelling?</p>
              )}
              <FieldError message={errorAt("seats")} />
            </Panel>

            {chosenBus && busStops.length > 1 && (
              <Panel title="Where do you get on?">
                <fieldset>
                  <legend className="sr-only">Boarding stop</legend>
                  <div className="relative grid">
                    {busStops.map((stop, index) => {
                      const selected = stop.id === boardingStop?.id;
                      return (
                        <label key={stop.id} className={`relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-orange ${selected ? "bg-[#eef3fa]" : "hover:bg-slate-50"}`}>
                          <input type="radio" name="stop" className="sr-only" checked={selected} onChange={() => setStopId(stop.id)} />
                          {index < busStops.length - 1 && <span aria-hidden="true" className="absolute left-[20px] top-1/2 h-full w-0.5 bg-[#d3dce9]" />}
                          <span aria-hidden="true" className={`relative z-10 h-[18px] w-[18px] flex-none rounded-full border-[3px] bg-white ${selected ? "border-orange" : "border-[#9fb2ce]"}`} />
                          <span className={`min-w-0 flex-1 text-[15px] leading-snug ${selected ? "font-bold" : ""}`}>{stop.label}</span>
                          <span className={`text-[15px] ${selected ? "font-bold text-navy" : "text-slate-text"}`}>{stop.time}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </Panel>
            )}

            <Panel title={count > 1 ? "Main passenger" : "Passenger"} note="Your ticket goes to this phone number by SMS.">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="at-name" label="Full name" error={errorAt("name")}>
                  <input className="template-input" autoComplete="name" value={name} onChange={(event) => { setName(event.target.value); clear("name"); }} aria-invalid={Boolean(errorAt("name"))} required />
                </Field>
                <Field id="at-phone" label="Phone number" error={errorAt("phone")}>
                  <input
                    className="template-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="0991 234 567"
                    value={phone}
                    onChange={(event) => { setPhone(event.target.value); clear("phone"); }}
                    aria-invalid={Boolean(errorAt("phone"))}
                    required
                  />
                </Field>
                <Field label="Email (optional)">
                  <input className="template-input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                </Field>
                {isCampus && (
                  <Field label="Student ID (optional)">
                    <input className="template-input" value={studentId} onChange={(event) => setStudentId(event.target.value)} />
                  </Field>
                )}
              </div>

              <div id="at-referral" className="mt-3">
                {referralCode && referralSource === "link" ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-[#eef3fa] px-3 py-1.5 font-semibold text-navy">Referral: {referralCode}</span>
                    <button type="button" onClick={removeReferral} className="min-h-11 px-2 text-slate-text underline">
                      Remove
                    </button>
                  </p>
                ) : showReferral ? (
                  <Field label="Referral code (optional)">
                    <input
                      className="template-input uppercase"
                      value={referralCode}
                      onChange={(event) => {
                        setReferralCode(event.target.value.toUpperCase());
                        setReferralSource("manual");
                        setReferral({ state: "idle" });
                      }}
                      onBlur={() => void checkReferral(referralCode)}
                    />
                  </Field>
                ) : (
                  <button type="button" onClick={() => setShowReferral(true)} className="min-h-11 text-sm font-semibold text-navy underline underline-offset-4">
                    Add a referral code
                  </button>
                )}
                {referral.message && referral.state !== "idle" && (
                  <p className={`mt-1.5 text-sm ${referral.state === "invalid" ? "font-semibold text-red-700" : referral.state === "valid" ? "text-green-700" : "text-slate-text"}`} role="status">
                    {referral.message}
                  </p>
                )}
              </div>
            </Panel>

            <div id="at-form">
              <FieldError message={errorAt("form")} boxed />
            </div>

            <div className="hidden lg:grid">
              <button type="submit" disabled={submitting || loading} className={primaryButton}>
                {submitting ? "Booking…" : "Continue to payment"}
              </button>
            </div>
          </form>
        )}
      </div>

      {!booked && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(11,25,49,0.08)] lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-4">
            <div className="flex-none">
              <p className="text-[13px] leading-snug text-slate-text">Pay now</p>
              <p className="text-lg font-extrabold leading-snug">{bookingFee !== null ? formatMwk(bookingFee) : "Booking fee"}</p>
            </div>
            <button type="submit" form="booking-form" disabled={submitting || loading} className={`${primaryButton} flex-1`}>
              {submitting ? "Booking…" : "Continue"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Panel({ id, title, note, action, children }: { id?: string; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-24 ${panel}`}>
      <div className={`mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 ${action ? "min-h-11" : ""}`}>
        <div>
          <h2 className={panelTitle}>{title}</h2>
          {note && <p className="mt-0.5 text-sm leading-snug text-slate-text">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Choice({ name, checked, disabled = false, onChange, onClick, children }: { name: string; checked: boolean; disabled?: boolean; onChange: () => void; onClick?: () => void; children: ReactNode }) {
  return (
    <label
      className={`flex min-h-16 items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-orange ${
        disabled ? "cursor-not-allowed border-slate-200 opacity-60" : checked ? "cursor-pointer border-navy bg-[#eef3fa]" : "cursor-pointer border-[#c9d3e2] hover:border-navy"
      }`}
    >
      <input type="radio" name={name} className="h-[18px] w-[18px] flex-none accent-[#0D2655]" checked={checked} disabled={disabled} onChange={onChange} onClick={onClick} />
      {children}
    </label>
  );
}

function Stepper({ value, max, onChange }: { value: number; max: number; onChange: (next: number) => void }) {
  const button = "grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-[#b9c5d8] text-xl font-bold leading-none text-navy transition hover:border-navy disabled:border-slate-200 disabled:text-slate-300";
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Number of passengers">
      <button type="button" className={button} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="One passenger fewer">−</button>
      <span className="w-10 text-center text-xl font-extrabold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={button} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="One passenger more">+</button>
    </div>
  );
}

function FieldError({ message, boxed = false }: { message: string; boxed?: boolean }) {
  if (!message) return null;
  return (
    <p role="alert" className={`text-sm font-semibold leading-snug text-red-700 ${boxed ? "rounded-xl border border-red-200 bg-red-50 p-4" : "mt-3"}`}>
      {message}
    </p>
  );
}

function Field({ id, label, error = "", children }: { id?: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div id={id} className="scroll-mt-28">
      <label className="block text-sm font-semibold text-slate-700">
        <span className="mb-1.5 block">{label}</span>
        {children}
      </label>
      {error && <p role="alert" className="mt-1.5 text-sm font-semibold leading-snug text-red-700">{error}</p>}
    </div>
  );
}

/** What is paid now and what is paid later, so nobody is surprised on the bus. */
function Costs({ count, fareTotal, feeTotal }: { count: number; fareTotal: number; feeTotal: number | null }) {
  const seats = count > 1 ? `${count} seats` : "1 seat";
  return (
    <section aria-labelledby="costs" className={panel}>
      <h2 id="costs" className={panelTitle}>What you pay</h2>
      <ol className="mt-4">
        <li className="relative flex gap-3 pb-5">
          <span aria-hidden="true" className="absolute left-[7px] top-3 h-full w-0.5 bg-[#d3dce9]" />
          <span aria-hidden="true" className="relative mt-1 h-4 w-4 flex-none rounded-full border-[3px] border-orange bg-white" />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-3 text-[15px] font-bold leading-snug">
              <span>Now: booking fee</span>
              <span className="whitespace-nowrap">{feeTotal !== null ? formatMwk(feeTotal) : "…"}</span>
            </p>
            <p className="mt-0.5 text-sm leading-snug text-slate-text">{seats}. This holds and confirms your place.</p>
          </div>
        </li>
        <li className="flex gap-3">
          <span aria-hidden="true" className="relative mt-1 h-4 w-4 flex-none rounded-full border-[3px] border-[#9fb2ce] bg-white" />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-3 text-[15px] font-bold leading-snug">
              <span>Later: bus fare</span>
              <span className="whitespace-nowrap">{fareTotal > 0 ? formatMwk(fareTotal) : "By SMS"}</span>
            </p>
            <p className="mt-0.5 text-sm leading-snug text-slate-text">
              {count > 1 && fareTotal > 0 ? `${seats} at ${formatMwk(fareTotal / count)}. ` : ""}Online, or in cash when you board.
            </p>
          </div>
        </li>
      </ol>
      {fareTotal > 0 && feeTotal !== null && (
        <p className="mt-4 flex justify-between gap-3 border-t border-slate-200 pt-3 text-[15px] font-bold">
          <span>Whole trip</span>
          <span>{formatMwk(fareTotal + feeTotal)}</span>
        </p>
      )}
      <p className="mt-3 text-sm leading-relaxed text-slate-text">
        Cancel at least {FREE_CANCEL_HOURS} hours before departure and you get back the fare you paid. The booking fee comes back only if the bus company cancels.{" "}
        <Link href="/refunds" target="_blank" className="font-semibold text-navy underline underline-offset-2">Refund rules</Link>
      </p>
    </section>
  );
}

function PayStep({ booked, seats }: { booked: Booked; seats: number }) {
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fee = booked.bookingFeeAmount ?? 0;
  const manageHref = `/payment?bookingId=${encodeURIComponent(booked.bookingId)}`;

  const payFee = async () => {
    setError("");
    setPaying(true);
    try {
      const res = await fetch("/api/payments/booking-fee/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booked.bookingId, contact: booked.phone }),
      });
      const result = await res.json();
      if (result?.success && result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setError(String(result?.error || "Payment could not be started right now. Please try again shortly."));
    } catch {
      setError("Network error. Please check your connection and try again.");
    }
    setPaying(false);
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(booked.bookingId);
      setCopied(true);
    } catch {}
  };

  const holdUntil = booked.expiresAt && !Number.isNaN(Date.parse(booked.expiresAt))
    ? new Date(booked.expiresAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" })
    : null;

  return (
    <div className="grid gap-4">
      <section className={`${panel} ${styles.arrive}`}>
        <p className="flex items-center gap-2 text-[15px] font-bold text-[#0f6b38]">
          <span className={`grid h-6 w-6 place-items-center rounded-full bg-[#168C4B] text-white ${styles.tick}`}><IconCheck className="h-3.5 w-3.5" /></span>
          Booking received
        </p>

        {fee > 0 ? (
          <>
            <p className="mt-5 text-sm text-slate-text">Booking fee{seats > 1 ? ` for ${seats} seats` : ""}</p>
            <p className="text-[40px] font-extrabold leading-none tracking-[-0.035em] text-navy">{formatMwk(fee)}</p>
            {holdUntil && (
              <p className="mt-4 flex items-center gap-2.5 rounded-xl bg-orange-soft px-3.5 py-3 text-[15px] font-semibold leading-snug text-orange-text">
                <IconClock className="h-5 w-5 flex-none" />
                <span>We hold your seat until {holdUntil}</span>
              </p>
            )}
            {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-700" role="alert">{error}</p>}
            <button type="button" onClick={payFee} disabled={paying} className={`${primaryButton} mt-5 w-full`}>
              {paying ? "Opening payment…" : `Pay ${formatMwk(fee)}`}
            </button>
            <PaymentMethods />
          </>
        ) : (
          <Link href={manageHref} className={`${primaryButton} mt-5 w-full`}>
            Choose how to pay the fare
          </Link>
        )}
        <Link href={manageHref} className="mt-1 grid min-h-11 place-items-center text-sm font-semibold text-navy underline underline-offset-4">
          Pay later from Find my booking
        </Link>
      </section>

      <section className={panel}>
        <h2 className={panelTitle}>What happens next</h2>
        <ol className="mt-3 grid gap-3 text-[15px] leading-snug">
          {["Pay on the secure PayChangu page, by mobile money or card.", `We text your ticket with a QR code to ${booked.phone}.`, "Pay the bus fare online, or in cash when you board."].map((text, index) => (
            <li key={text} className="flex gap-3">
              <span aria-hidden="true" className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#e4ecf7] text-[13px] font-extrabold text-navy">{index + 1}</span>
              <span className="pt-0.5">{text}</span>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <div className="min-w-0">
            <p className="text-[13px] text-slate-text">Booking ID</p>
            <p className="break-all text-base font-extrabold tracking-wide">{booked.bookingId}</p>
          </div>
          <button type="button" onClick={copyId} className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-xl bg-[#eef3fa] px-3.5 text-sm font-bold text-navy hover:bg-[#e4ecf7]">
            <IconClipboard className="h-4 w-4" />
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
        <a
          href={buildWhatsAppLink(`Hello Travel With Hawkins, I need help with booking ${booked.bookingId}.`)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-11 items-center gap-2.5 text-sm font-semibold text-navy underline underline-offset-4"
        >
          <IconWhatsApp className="h-5 w-5 flex-none text-[#168C4B]" />
          Get help on WhatsApp
        </a>
      </section>
    </div>
  );
}

function ChooseTrip({ universities, today }: { universities: ActiveUniversity[]; today: string }) {
  const router = useRouter();
  const names = universities.map((university) => university.name);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(today);
  const [seats, setSeats] = useState(1);
  const ready = resolveTrip(from, to, universities) !== null;

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
      <JourneyBand step={1} title="Where are you going?" subtitle="Choose your trip to see buses and prices." />
      <div className="mx-auto max-w-xl px-4 pt-4 sm:px-8 lg:pt-8">
        <form
          className={`grid gap-4 ${panel}`}
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) router.push(buildTripsHref({ from, to, date, seats }));
          }}
        >
          <PlacesPair from={from} to={to} onFrom={setFrom} onTo={setTo} universities={names} />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Date">
              <input className="template-input" type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
            <Field label="Passengers">
              <select className="template-input" value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((count) => (
                  <option key={count} value={count}>{count}</option>
                ))}
              </select>
            </Field>
          </div>
          <button
            type="submit"
            disabled={!ready}
            className={`${primaryButton} disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100`}
          >
            Search buses
          </button>
        </form>
      </div>
    </main>
  );
}
