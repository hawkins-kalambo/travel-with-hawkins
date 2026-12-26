"use client";

import { FormEvent, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCheck, IconChevronRight, IconClipboard, IconShield, IconWhatsApp } from "../components/Icon";
import PlaceSelect from "../components/PlaceSelect";
import SeatPicker from "../components/SeatPicker";
import { bookingFeeTotal, FREE_CANCEL_HOURS } from "@/lib/bookingPolicy";
import OperatorStars from "../components/OperatorStars";
import { formatMwk } from "@/lib/currency";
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
  passengersLabel,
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
  const [error, setError] = useState("");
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

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trip) return;
    setError("");
    if (needsBus) return setError("Please choose a bus.");
    if (needsRoute) return setError("Please choose a bus company.");
    if (fullyBooked) return setError("All buses are full on this date. Please pick another date.");
    if (name.trim().length < 2) return setError("Please enter the passenger's full name.");
    if (!normalizeMalawiPhone(phone)) return setError("Please enter a valid Malawi phone number, for example 0991 234 567.");
    if (chosenBus && seats > chosenBus.seatsLeft) return setError(`Only ${chosenBus.seatsLeft} seats are left on this bus.`);
    if (chosenBus && hasSeatMap && seatLabels.length !== seats) {
      return setError(`Please choose ${seats === 1 ? "your seat" : `${seats} seats`} on the seat map.`);
    }

    let code = referralCode.trim();
    if (code && !(await checkReferral(code))) {
      if (referralSource === "link") {
        // Auto-captured from a shared link, not typed: drop it silently.
        code = "";
        removeReferral();
      } else {
        return setError("Please use a valid referral code or remove it.");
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
          setError(String(result?.message || "This booking was already received. Check your SMS or use Find my booking."));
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
        setError(String(result?.error || "Booking failed. Please try again."));
      }
    } catch {
      setError("Network error. Please check your connection and try again.");
    }
    setSubmitting(false);
  };

  if (!trip) return <ChooseTrip universities={universities} today={today} />;

  const backHref = buildTripsHref({ from: initialFrom, to: initialTo, date: travelDate, seats });
  const step = booked ? 3 : chosenBus || (!needsBus && !needsRoute && !loading) ? 2 : 1;

  return (
    <main className="min-h-screen bg-off-white pb-28 text-slate-900 lg:pb-16">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            {!booked && (
              <Link href={backHref} aria-label="Back to buses" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-navy hover:bg-slate-100">
                <IconChevronRight className="h-5 w-5 rotate-180" />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold text-navy sm:text-xl">{booked ? "Pay to confirm your seat" : "Your booking"}</h1>
              <p className="truncate text-sm text-slate-text">
                {initialFrom} → {initialTo} · {formatTripDate(travelDate)}
              </p>
            </div>
          </div>
          <ol className="mt-4 grid grid-cols-3 gap-2 text-xs font-semibold sm:text-sm" aria-label="Booking steps">
            {["Bus", "Your details", "Pay"].map((label, index) => {
              const number = index + 1;
              const state = number < step ? "done" : number === step ? "now" : "next";
              return (
                <li key={label} aria-current={state === "now" ? "step" : undefined} className="flex flex-col gap-1.5">
                  <span className={`h-1 rounded-full ${state === "next" ? "bg-slate-200" : "bg-orange"}`} />
                  <span className={state === "next" ? "text-slate-text" : "text-navy"}>
                    {number} {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 pt-5 sm:px-8 lg:grid-cols-[1fr_360px] lg:items-start">
        {booked ? (
          <PayStep booked={booked} seats={seats} />
        ) : (
          <form id="booking-form" onSubmit={submit} className="grid gap-5" noValidate>
            {/* 1. Bus */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold">Bus</h2>
                <label className="flex min-w-0 items-center gap-2 text-sm text-slate-text">
                  <span>Date</span>
                  <input type="date" className="template-input !min-h-10 !w-40 !py-2" min={today} value={travelDate} onChange={(event) => changeDate(event.target.value)} />
                </label>
              </div>

              {loading && <div className="mt-4 h-20 animate-pulse rounded-xl bg-slate-100" aria-label="Loading buses" />}

              {!loading && buses && buses.length > 0 && (
                <fieldset className="mt-4 grid gap-2">
                  <legend className="sr-only">Choose a bus</legend>
                  {buses.map((bus) => {
                    const selected = bus.departureId === chosenBus?.departureId;
                    return (
                      <label
                        key={bus.departureId}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 transition sm:gap-3 ${
                          !bus.available ? "cursor-not-allowed border-slate-200 opacity-60" : selected ? "border-navy bg-sky-50 ring-1 ring-navy" : "border-slate-200 hover:border-navy"
                        }`}
                      >
                        <input
                          type="radio"
                          name="bus"
                          className="h-4 w-4 accent-[#0D2655]"
                          checked={selected}
                          disabled={!bus.available}
                          onChange={() => {
                            setBusId(bus.departureId);
                            setStopId("");
                            if (bus.departureId !== chosenBus?.departureId) {
                              setSeatLabels([]);
                              setHasSeatMap(false);
                            }
                            setRouteId(bus.routeId);
                            if (seats > bus.seatsLeft) setSeats(Math.max(1, bus.seatsLeft));
                          }}
                        />
                        <span className="w-12 shrink-0 text-base font-extrabold tracking-[-0.02em] text-navy sm:w-14 sm:text-lg">{bus.departureTime}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold leading-snug sm:text-base">
                            {bus.operator.name}
                            <OperatorStars rating={bus.operator.rating} />
                          </span>
                          {bus.journey && bus.journey.day > 0 && (
                            <span className="block text-xs font-semibold text-orange-text">Next day, {formatTripDate(addDays(travelDate, bus.journey.day))}</span>
                          )}
                          <span className={`block text-xs ${bus.available && bus.seatsLeft <= 5 ? "font-semibold text-amber-700" : "text-slate-text"}`}>
                            {seatsLeftLabel(bus)}
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-right text-sm font-bold sm:text-base">{bus.fare > 0 ? formatMwk(bus.fare) : "—"}</span>
                      </label>
                    );
                  })}
                  {fullyBooked && <p className="text-sm font-semibold text-red-700">All buses are full on this date. Try another date.</p>}
                </fieldset>
              )}

              {!loading && chosenBus && (
                <SeatPicker
                  departureId={chosenBus.departureId}
                  seats={Math.min(seats, maxSeats)}
                  selected={seatLabels}
                  onChange={setSeatLabels}
                  onMap={setHasSeatMap}
                  reloadKey={seatMapKey}
                />
              )}

              {!loading && buses && buses.length === 0 && routes && routes.length > 1 && (
                <fieldset className="mt-4 grid gap-2">
                  <legend className="mb-1 text-sm text-slate-text">Choose a bus company. Your departure time is confirmed by SMS.</legend>
                  {routes.map((route) => {
                    const selected = route.id === routeChoice?.id;
                    return (
                      <label
                        key={route.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                          selected ? "border-navy bg-sky-50 ring-1 ring-navy" : "border-slate-200 hover:border-navy"
                        }`}
                      >
                        <input type="radio" name="route" className="h-4 w-4 accent-[#0D2655]" checked={selected} onChange={() => setRouteId(route.id)} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold leading-snug">{route.operatorName || "Travel With Hawkins partner"}</span>
                          {route.pickupLabel && <span className="block text-xs text-slate-text">Pickup: {route.pickupLabel}</span>}
                        </span>
                        <span className="whitespace-nowrap font-bold">{route.fare > 0 ? formatMwk(route.fare) : "—"}</span>
                      </label>
                    );
                  })}
                </fieldset>
              )}

              {!loading && buses && buses.length === 0 && routes && routes.length === 1 && (
                <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
                  <p className="font-semibold">{routes[0].operatorName || "Travel With Hawkins partner"}</p>
                  {routes[0].pickupLabel && <p className="text-slate-text">Pickup: {routes[0].pickupLabel}</p>}
                  <p className="mt-1 text-slate-text">The departure time is confirmed by SMS before you travel.</p>
                </div>
              )}

              {!loading && routes && routes.length === 0 && (
                <div className="mt-4 rounded-xl bg-orange/10 p-4 text-sm">
                  <p className="font-semibold text-slate-900">Booking request</p>
                  <p className="mt-1 text-slate-700">No bus is listed for this trip yet. Send your details and we&apos;ll look for a bus and confirm by SMS.</p>
                </div>
              )}
            </section>

            {/* 2. Passenger */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold">Passenger details</h2>
              <p className="mt-1 text-sm text-slate-text">We send your ticket to this phone number by SMS.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Full name">
                  <input className="template-input" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                <Field label="Phone number">
                  <input
                    className="template-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="0991 234 567"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    aria-invalid={Boolean(phone.trim()) && !normalizeMalawiPhone(phone)}
                    required
                  />
                </Field>
                <Field label="Email (optional)">
                  <input className="template-input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                </Field>
                {chosenBus && busStops.length > 1 && (
                  <Field label="Where will you board?">
                    <select className="template-input" value={boardingStop?.id ?? ""} onChange={(event) => setStopId(event.target.value)}>
                      {busStops.map((stop) => (
                        <option key={stop.id} value={stop.id}>{stop.label} · {stop.time}</option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field label="Passengers">
                  <select
                    className="template-input"
                    value={Math.min(seats, maxSeats)}
                    onChange={(event) => {
                      const count = Number(event.target.value);
                      setSeats(count);
                      setSeatLabels((labels) => labels.slice(-count));
                    }}
                  >
                    {Array.from({ length: maxSeats }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </Field>
                {isCampus && (
                  <Field label="Student ID (optional)">
                    <input className="template-input" value={studentId} onChange={(event) => setStudentId(event.target.value)} />
                  </Field>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4">
                {referralCode && referralSource === "link" ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-sky-50 px-3 py-1 font-semibold text-navy">Referral: {referralCode}</span>
                    <button type="button" onClick={removeReferral} className="text-slate-text underline">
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
                  <button type="button" onClick={() => setShowReferral(true)} className="text-sm font-semibold text-navy underline">
                    Have a referral code?
                  </button>
                )}
                {referral.message && referral.state !== "idle" && (
                  <p className={`mt-2 text-sm ${referral.state === "invalid" ? "font-semibold text-red-700" : referral.state === "valid" ? "text-green-700" : "text-slate-text"}`}>
                    {referral.message}
                  </p>
                )}
              </div>
            </section>

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || loading}
              className="hidden min-h-12 items-center justify-center rounded-lg bg-orange px-6 text-base font-bold text-navy transition hover:bg-orange-bright disabled:opacity-60 lg:inline-flex"
            >
              {submitting ? "Booking…" : "Continue to payment"}
            </button>
          </form>
        )}

        <Summary
          from={initialFrom}
          to={initialTo}
          date={travelDate}
          seats={booked ? seats : Math.min(seats, maxSeats)}
          bus={chosenBus}
          operator={booked?.operator || chosenBus?.operator.name || routeChoice?.operatorName || null}
          pickup={pickupText ?? (routeChoice?.pickupLabel || null)}
          boardingDate={nextDay > 0 ? addDays(travelDate, nextDay) : null}
          farePerSeat={booked?.fare ?? farePerSeat}
          bookingFee={booked?.bookingFeeAmount ?? bookingFee}
          seatNumbers={booked ? booked.seatNumbers ?? [] : hasSeatMap ? seatLabels : []}
        />
      </div>

      {!booked && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-text">Pay now</p>
              <p className="text-lg font-extrabold">{bookingFee !== null ? formatMwk(bookingFee) : "Booking fee"}</p>
            </div>
            <button
              type="submit"
              form="booking-form"
              disabled={submitting || loading}
              className="min-h-12 rounded-lg bg-orange px-6 text-base font-bold text-navy transition hover:bg-orange-bright disabled:opacity-60"
            >
              {submitting ? "Booking…" : "Continue"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function Summary({
  from,
  to,
  date,
  seats,
  bus,
  operator,
  pickup,
  boardingDate,
  farePerSeat,
  bookingFee,
  seatNumbers = [],
}: {
  from: string;
  to: string;
  date: string;
  seats: number;
  bus: BusOption | null;
  operator: string | null;
  pickup: string | null;
  /** When the bus reaches the traveller's stop on the day after it sets off. */
  boardingDate: string | null;
  farePerSeat: number;
  bookingFee: number | null;
  seatNumbers?: string[];
}) {
  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-24">
      <h2 className="text-base font-bold">Your trip</h2>
      <p className="mt-3 text-lg font-bold text-navy">
        {from} → {to}
      </p>
      <dl className="mt-3 grid gap-2 text-sm">
        <Row label="Date" value={`${formatTripDate(date)}${bus ? `, ${bus.departureTime}` : ""}`} />
        {operator && <Row label="Bus" value={operator} />}
        {pickup && <Row label="Pickup" value={pickup} />}
        {boardingDate && <Row label="Get on" value={`${formatTripDate(boardingDate)} (next day)`} />}
        <Row label="Passengers" value={passengersLabel(seats)} />
        {seatNumbers.length > 0 && <Row label={seatNumbers.length === 1 ? "Seat" : "Seats"} value={[...seatNumbers].sort((a, b) => Number(a) - Number(b)).join(", ")} />}
      </dl>
      <dl className="mt-4 grid gap-2 border-t border-slate-100 pt-4 text-sm">
        {(() => {
          // Bus fares are per person; a booking stores the per-seat fare.
          const total = farePerSeat > 0 ? farePerSeat * seats : 0;
          if (total <= 0) return <Row label="Fare" value="Confirmed by SMS" />;
          return (
            <>
              <Row label={seats > 1 ? `Fare (${seats} seats)` : "Fare"} value={formatMwk(total)} />
              {seats > 1 && farePerSeat > 0 && <p className="-mt-1 text-right text-xs text-slate-text">{formatMwk(farePerSeat)} per seat</p>}
            </>
          );
        })()}
        <Row label={seats > 1 ? `Booking fee (${seats} seats)` : "Booking fee"} value={bookingFee !== null ? formatMwk(bookingFee) : "—"} />
      </dl>
      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-text">
        <p>
          <span className="font-semibold text-slate-900">Pay now:</span> the booking fee holds your seat.
        </p>
        <p className="mt-1">
          <span className="font-semibold text-slate-900">The fare:</span> pay online after the booking fee, or in cash when you board.
        </p>
        <p className="mt-1">
          <span className="font-semibold text-slate-900">Plans change?</span> Cancel at least {FREE_CANCEL_HOURS} hours before departure and you get back the fare you paid.{" "}
          <Link href="/refunds" target="_blank" className="font-semibold text-navy underline underline-offset-2">Refund rules</Link>
        </p>
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-text">
        <IconShield className="h-4 w-4 shrink-0 text-navy" />
        Secure payment by Airtel Money, TNM Mpamba or card through PayChangu.
      </p>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-text">{label}</dt>
      <dd className="text-right font-semibold text-slate-900">{value}</dd>
    </div>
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
    <section className="grid gap-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-green-700 text-white">
            <IconCheck className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold">Booking received</h2>
            <p className="text-sm text-slate-text">We&apos;ve sent the details to {booked.phone} by SMS.</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
          <div>
            <p className="text-xs text-slate-text">Booking ID</p>
            <p className="font-mono text-base font-bold tracking-wide">{booked.bookingId}</p>
          </div>
          <button type="button" onClick={copyId} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:border-navy">
            <IconClipboard className="h-4 w-4" />
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold">Pay the booking fee</h2>
        <p className="mt-1 text-sm text-slate-text">
          This confirms your seat{holdUntil ? `. We hold it until ${holdUntil}` : ""}. Once it&apos;s paid, we text you your ticket with a QR code to show when you board.
        </p>
        <ol className="mt-4 grid gap-3 text-sm">
          <li className="flex items-center justify-between gap-3 rounded-xl border border-navy bg-sky-50 p-3">
            <span>
              <span className="block font-semibold">1. Booking fee{seats > 1 ? ` for ${seats} seats` : ""}, now</span>
              <span className="block text-xs text-slate-text">Airtel Money, TNM Mpamba or card</span>
            </span>
            <span className="whitespace-nowrap font-bold">{formatMwk(fee)}</span>
          </li>
          <li className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <span>
              <span className="block font-semibold">2. Fare{seats > 1 ? ` for ${seats} seats` : ""}, next</span>
              <span className="block text-xs text-slate-text">Online after the fee, or cash when you board</span>
            </span>
            <span className="whitespace-nowrap text-right font-bold">{booked.fare && booked.fare > 0 ? formatMwk(booked.fare * seats) : "Confirmed by SMS"}</span>
          </li>
        </ol>

        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700" role="alert">{error}</p>}

        {fee > 0 ? (
          <button
            type="button"
            onClick={payFee}
            disabled={paying}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-orange px-6 text-base font-bold text-navy transition hover:bg-orange-bright disabled:opacity-60"
          >
            {paying ? "Opening payment…" : `Pay ${formatMwk(fee)}`}
          </button>
        ) : (
          <Link
            href={manageHref}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-orange px-6 text-base font-bold text-navy transition hover:bg-orange-bright"
          >
            Choose how to pay the fare
          </Link>
        )}
        <Link href={manageHref} className="mt-3 block text-center text-sm font-semibold text-navy underline">
          Pay later from Find my booking
        </Link>
      </div>

      <a
        href={buildWhatsAppLink(`Hello Travel With Hawkins, I need help with booking ${booked.bookingId}.`)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm hover:border-navy"
      >
        <IconWhatsApp className="h-6 w-6 shrink-0 text-[#168C4B]" />
        <span>
          Questions about this booking? <span className="font-semibold text-navy underline">Ask us on WhatsApp</span>
        </span>
      </a>
    </section>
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
    <main className="min-h-screen bg-off-white px-4 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-navy">Book a bus</h1>
        <p className="mt-1 text-sm text-slate-text">Choose your trip to see buses and prices.</p>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) router.push(buildTripsHref({ from, to, date, seats }));
          }}
        >
          <Field label="From">
            <PlaceSelect required value={from} onChange={setFrom} universities={names} placeholder="Leaving from" />
          </Field>
          <Field label="To">
            <PlaceSelect required value={to} onChange={setTo} universities={names} placeholder="Going to" exclude={from} />
          </Field>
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
            className="min-h-12 rounded-lg bg-orange px-6 text-base font-bold text-navy transition hover:bg-orange-bright disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            Search buses
          </button>
        </form>
      </div>
    </main>
  );
}
