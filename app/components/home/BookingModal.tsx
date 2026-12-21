"use client";

import { useEffect, useState } from "react";
import SeatPicker from "@/app/components/SeatPicker";
import OperatorStars from "@/app/components/OperatorStars";
import { IconX } from "@/app/components/Icon";
import PlaceSelect from "@/app/components/PlaceSelect";
import { planTrip } from "@/lib/places";
import { normalizeMalawiPhone } from "@/lib/phoneNumbers";
import { fetchActiveRoutes, fetchGeneralRoutes, type ActiveRoute } from "@/lib/routesClient";
import { formatMwk } from "@/lib/currency";
import type { ActiveUniversity } from "@/lib/universitiesClient";
import { buildJourneyName, type JourneyDirection } from "@/lib/journeyDirection";

export type BookingFormState = {
  name: string;
  studentId: string;
  phone: string;
  email: string;
  seats: number;
  referralCode: string;
  travelDate: string;
};

export type ReferralValidationState = {
  state: "idle" | "checking" | "valid" | "invalid";
  message?: string;
  ambassadorName?: string;
};

const POPULAR_ROUTES = [
  "Lilongwe - Mzuzu",
  "Blantyre - Mzuzu",
  "Zomba - Mzuzu",
  "Kasungu - Mzuzu",
  "Karonga - Mzuzu",
];

type BusOption = {
  departureId: string;
  routeId: string;
  departureTime: string;
  fare: number | null;
  capacity: number;
  seatsLeft: number;
  available: boolean;
  operator: { name: string; logoUrl: string | null; rating?: { average: number; count: number } | null };
  vehicle: { name: string; features: string[]; photos: string[] } | null;
};

type BookingModalProps = {
  bookingType: "route" | "custom";
  selectedRoute: string;
  customDestination: string;
  onSelectRoute: (route: string) => void;
  onCustomDestinationChange: (value: string) => void;
  routeOptions?: { routeId: string; label: string }[];
  onRouteOptionsChange?: (options: { routeId: string; label: string }[]) => void;
  selectedRouteId?: string;
  onSelectRouteId?: (routeId: string) => void;
  // Bus choice part 3: the specific scheduled bus the traveller picked.
  selectedDepartureId?: string;
  onSelectDepartureId?: (departureId: string) => void;
  // Seats picked on the chosen bus's seat map, when it has one.
  seatLabels?: string[];
  onSeatLabelsChange?: (labels: string[]) => void;
  onSeatMapChange?: (hasMap: boolean) => void;
  seatMapKey?: number;
  activeUniversities?: ActiveUniversity[];
  journeyDirection: JourneyDirection;
  onJourneyDirectionChange: (direction: JourneyDirection) => void;
  initialHomeDistrict?: string;
  initialUniversityName?: string;
  onHomeDistrictChange?: (district: string) => void;
  onUniversityNameChange?: (universityName: string) => void;
  // Nationwide search: the From/To places to start with, and a signal for
  // whether the chosen trip is town -> town (no university involved).
  initialFrom?: string;
  initialTo?: string;
  onGeneralTripChange?: (isGeneral: boolean) => void;
  error: string;
  form: BookingFormState;
  onFormChange: (form: BookingFormState) => void;
  referralValidation: ReferralValidationState;
  referralSource?: "link" | "manual" | null;
  onRemoveReferral?: () => void;
  today: string;
  loading: boolean;
  isFormValid: boolean;
  onSubmit: () => void;
  onClose: () => void;
};

export default function BookingModal({
  bookingType,
  selectedRoute,
  customDestination,
  onSelectRoute,
  onCustomDestinationChange,
  routeOptions = [],
  onRouteOptionsChange,
  selectedRouteId = "",
  onSelectRouteId,
  selectedDepartureId = "",
  onSelectDepartureId,
  seatLabels = [],
  onSeatLabelsChange,
  onSeatMapChange,
  seatMapKey = 0,
  activeUniversities = [],
  journeyDirection,
  onJourneyDirectionChange,
  initialHomeDistrict = "",
  initialUniversityName = "",
  onHomeDistrictChange,
  onUniversityNameChange,
  initialFrom,
  initialTo,
  onGeneralTripChange,
  error,
  form,
  onFormChange,
  referralValidation,
  referralSource,
  onRemoveReferral,
  today,
  loading,
  isFormValid,
  onSubmit,
  onClose,
}: BookingModalProps) {
  // Only the generic "Book Trip" open starts with an empty customDestination
  // — a booking arriving pre-resolved from the /book search flow (district +
  // university already known server-side, see app/book/page.tsx) keeps the
  // existing editable-text behavior below rather than fighting to re-derive
  // its district/university from that composed string. Decided once on
  // mount so clicking through the picker doesn't switch the UI back.
  const [useStructuredPicker] = useState(() => bookingType === "custom");

  // Nationwide search: the traveller picks From and To places (towns or
  // universities); lib/places.ts turns the pair into a campus trip (the
  // existing district/university/direction model) or a town -> town trip.
  const universityNames = activeUniversities.map((university) => university.name);
  const [fromPlace, setFromPlace] = useState(
    () => initialFrom ?? (journeyDirection === "from_university" ? initialUniversityName : initialHomeDistrict)
  );
  const [toPlace, setToPlace] = useState(
    () => initialTo ?? (journeyDirection === "from_university" ? initialHomeDistrict : initialUniversityName)
  );
  const plan = planTrip(fromPlace, toPlace, universityNames);
  const district = plan.kind === "campus" ? plan.homeDistrict : plan.kind === "general" ? plan.origin : "";
  const universityName = plan.kind === "campus" ? plan.university : "";
  const universityId = universityName ? activeUniversities.find((university) => university.name === universityName)?.id ?? "" : "";
  const generalDestination = plan.kind === "general" ? plan.destination : "";
  const tripDirection: JourneyDirection = plan.kind === "campus" ? plan.direction : journeyDirection;
  // Student ID is only asked on trips to or from a university (agreed Dec 2026).
  const isCampusTrip = useStructuredPicker ? plan.kind === "campus" : Boolean(initialUniversityName);
  const [routeChoices, setRouteChoices] = useState<ActiveRoute[]>([]);
  const [routeLookupState, setRouteLookupState] = useState<"idle" | "loading" | "resolved" | "none">("idle");

  // B6: seats left on the chosen route and date, shown before submitting.
  // Display only — the server's booking check is still the real guard.
  const effectiveRouteId = selectedRouteId || (routeChoices.length === 1 ? routeChoices[0].id : "");
  const routeChoicesByOperator = new Set(routeChoices.map((route) => route.operatorName ?? "")).size > 1;
  const [seatInfo, setSeatInfo] = useState<{ key: string; seatsLeft: number; available: boolean } | null>(null);
  const seatKey = effectiveRouteId && form.travelDate ? `${effectiveRouteId}:${form.travelDate}` : "";
  const currentSeatInfo = seatInfo && seatInfo.key === seatKey ? seatInfo : null;

  useEffect(() => {
    if (!seatKey) return;
    let cancelled = false;
    const params = new URLSearchParams({ routeId: effectiveRouteId, travelDate: form.travelDate });
    const timer = window.setTimeout(() => {
      void fetch(`/api/routes/availability?${params.toString()}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { seatsLeft?: number; available?: boolean } | null) => {
          if (cancelled || !data || typeof data.seatsLeft !== "number") return;
          setSeatInfo({ key: seatKey, seatsLeft: data.seatsLeft, available: Boolean(data.available) });
        })
        .catch(() => {
          // Unknown availability just means no hint; booking still works.
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [seatKey, effectiveRouteId, form.travelDate]);

  // Bus choice part 3: scheduled buses on the traveller's route options for
  // the chosen date. When any exist, the traveller picks one; when none do,
  // the form books exactly as before.
  const [busList, setBusList] = useState<{ key: string; buses: BusOption[] } | null>(null);
  const busKey =
    // Any resolved route options — the main district/university picker runs
    // with bookingType "custom", so this must not depend on bookingType.
    routeChoices.length > 0 && form.travelDate
      ? `${routeChoices.map((route) => route.id).sort().join(",")}:${form.travelDate}`
      : "";
  const buses = busList && busList.key === busKey ? busList.buses : [];

  useEffect(() => {
    if (!busKey) return;
    let cancelled = false;
    const params = new URLSearchParams({ routeIds: routeChoices.map((route) => route.id).join(","), travelDate: form.travelDate });
    const timer = window.setTimeout(() => {
      void fetch(`/api/routes/buses?${params.toString()}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { buses?: BusOption[] } | null) => {
          if (cancelled || !data) return;
          const list = Array.isArray(data.buses) ? data.buses : [];
          setBusList({ key: busKey, buses: list });
          // Drop a pick that's no longer on offer for this route/date.
          if (selectedDepartureId && !list.some((bus) => bus.departureId === selectedDepartureId)) onSelectDepartureId?.("");
        })
        .catch(() => {
          // No bus list just means the classic form; booking still works.
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // routeChoices/travelDate are captured by busKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busKey]);

  const chosenBus = buses.find((bus) => bus.departureId === selectedDepartureId) ?? null;
  const needsBusChoice = buses.length > 0 && !chosenBus;
  // With a bus chosen, its own seats are what count; with scheduled buses
  // but none chosen yet, there's no single number to show.
  const seatHint = chosenBus
    ? { seatsLeft: chosenBus.seatsLeft, available: chosenBus.available }
    : buses.length > 0
      ? null
      : currentSeatInfo;

  const maxSelectableSeats = seatHint ? Math.max(1, Math.min(10, seatHint.seatsLeft)) : 10;
  const notEnoughSeats = Boolean(seatHint && (!seatHint.available || form.seats > seatHint.seatsLeft));

  useEffect(() => {
    if (!useStructuredPicker) return;
    const lookupReady = generalDestination ? Boolean(district) : Boolean(district && universityId);
    if (!lookupReady) {
      const resetTimer = window.setTimeout(() => {
        setRouteChoices([]);
        setRouteLookupState("idle");
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }

    let cancelled = false;
    const loadingTimer = window.setTimeout(() => {
      if (!cancelled) setRouteLookupState("loading");
    }, 0);
    const lookup = generalDestination
      ? fetchGeneralRoutes(district, generalDestination)
      : fetchActiveRoutes(district, { universityId }, tripDirection);
    lookup.then((routes) => {
      if (cancelled) return;
      setRouteChoices(routes);
      setRouteLookupState(routes.length > 0 ? "resolved" : "none");
    });
    return () => {
      cancelled = true;
      window.clearTimeout(loadingTimer);
    };
  }, [useStructuredPicker, district, universityId, generalDestination, tripDirection]);


  // Keep the page's booking fields in step with the chosen From/To.
  useEffect(() => {
    if (!useStructuredPicker) return;
    onGeneralTripChange?.(plan.kind === "general");
    if (plan.kind === "campus") {
      onJourneyDirectionChange(plan.direction);
      onHomeDistrictChange?.(plan.homeDistrict);
      onUniversityNameChange?.(plan.university);
    } else if (plan.kind === "general") {
      onHomeDistrictChange?.(plan.origin);
      onUniversityNameChange?.("");
    }
    // plan is fully described by these values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useStructuredPicker, plan.kind, district, universityName, generalDestination, tripDirection]);

  useEffect(() => {
    if (!useStructuredPicker) return;
    const ready = generalDestination ? Boolean(district) : Boolean(district && universityId);
    if (!ready) return;
    onCustomDestinationChange(
      generalDestination ? `${district} - ${generalDestination}` : buildJourneyName(district, universityName, tripDirection)
    );

    if (routeChoices.length === 1) {
      onSelectRouteId?.(routeChoices[0].id);
      onRouteOptionsChange?.([]);
    } else if (routeChoices.length > 1) {
      onSelectRouteId?.("");
      // Several operators on the same towns: name the company and its fare.
      const byOperator = new Set(routeChoices.map((r) => r.operatorName ?? "")).size > 1;
      onRouteOptionsChange?.(
        routeChoices.map((r) => ({
          routeId: r.id,
          label: byOperator
            ? [r.operatorName || "Bus company", r.fare > 0 ? `MWK ${r.fare.toLocaleString()}` : "", r.pickupLabel].filter(Boolean).join(" · ")
            : r.pickupLabel || universityName || district,
        }))
      );
    } else {
      onSelectRouteId?.("");
      onRouteOptionsChange?.([]);
    }
  }, [
    useStructuredPicker,
    routeChoices,
    district,
    universityId,
    universityName,
    generalDestination,
    tripDirection,
    onCustomDestinationChange,
    onRouteOptionsChange,
    onSelectRouteId,
  ]);

  const resolvedFare =
    routeChoices.length === 1
      ? routeChoices[0].fare
      : routeChoices.find((r) => r.id === selectedRouteId)?.fare;

  const phoneValid = !form.phone.trim() || Boolean(normalizeMalawiPhone(form.phone));

  const resetResolvedRoute = () => {
    setRouteChoices([]);
    setRouteLookupState("idle");
    onSelectRouteId?.("");
    onRouteOptionsChange?.([]);
  };

  const changeFrom = (value: string) => {
    resetResolvedRoute();
    setFromPlace(value);
  };

  const changeTo = (value: string) => {
    resetResolvedRoute();
    setToPlace(value);
  };

  const swapPlaces = () => {
    resetResolvedRoute();
    setFromPlace(toPlace);
    setToPlace(fromPlace);
  };

  const selectPopularRoute = (route: string) => {
    const homeDistrict = route.split(" - ")[0]?.trim() || "";
    const university = activeUniversities.find((item) => item.name.startsWith("Mzuzu University"));
    resetResolvedRoute();
    setFromPlace(homeDistrict);
    setToPlace(university?.name || "Mzuzu University (MZUNI)");
    onSelectRoute(route);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex min-h-screen w-screen items-start justify-center overflow-y-auto overflow-x-hidden bg-black/60 p-2 sm:items-center sm:p-6">
      <div className="my-2 flex max-h-[calc(100dvh-1rem)] w-full max-w-[min(100%,28rem)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:my-0 sm:max-h-[calc(100vh-3rem)]">
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
          <div className="mb-4 flex items-start justify-between">
            <div>
              <h2 className="text-2xl font-black">Book Trip</h2>
              <p className="text-sm text-slate-600">
                Destination: <span className="font-bold text-navy">{bookingType === "custom" ? customDestination || "Enter below" : selectedRoute}</span>
              </p>
            </div>
            <button onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700">
              <IconX className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Popular routes</p>
            <div className="flex flex-wrap gap-2 pb-1">
              {POPULAR_ROUTES.map((route) => (
                <button
                  key={route}
                  onClick={() => selectPopularRoute(route)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${selectedRoute === route ? "border-orange bg-orange text-navy" : "border-slate-200 text-slate-700 hover:border-orange/40"}`}
                >
                  {route}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
              {error}
            </div>
          )}

          <div className="space-y-5">
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Your details</p>

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-1.5 block text-xs">
                  Full name <span className="text-red-500">*</span>
                </span>
                <input className="input-field" placeholder="e.g. John Banda" value={form.name} onChange={(e) => onFormChange({ ...form, name: e.target.value })} />
              </label>

              {isCampusTrip && (
                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">
                    Student ID <span className="font-normal text-slate-400">(optional)</span>
                  </span>
                  <input className="input-field" placeholder="e.g. BSC/12/2023" value={form.studentId} onChange={(e) => onFormChange({ ...form, studentId: e.target.value })} />
                </label>
              )}

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-1.5 block text-xs">
                  Phone number <span className="text-red-500">*</span>
                </span>
                <input
                  className={`input-field ${phoneValid ? "" : "border-red-400 focus:border-red-400"}`}
                  placeholder="e.g. 0991 234 567"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => onFormChange({ ...form, phone: e.target.value })}
                />
                {!phoneValid && (
                  <span className="mt-1 block text-xs font-normal text-red-600">
                    Enter a valid Malawi mobile number (e.g. 0991 234 567 or +265991234567).
                  </span>
                )}
              </label>

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-1.5 block text-xs">
                  Email address <span className="font-normal text-slate-400">(optional)</span>
                </span>
                <input className="input-field" placeholder="you@example.com" type="email" value={form.email} onChange={(e) => onFormChange({ ...form, email: e.target.value })} />
              </label>

              {referralSource === "link" && referralValidation.state === "valid" ? (
                <div className="flex items-center justify-between gap-3 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                  <span>
                    Referred by <strong>{referralValidation.ambassadorName || "an ambassador"}</strong> — thanks for supporting them!
                  </span>
                  {onRemoveReferral && (
                    <button type="button" onClick={onRemoveReferral} className="shrink-0 text-xs font-semibold text-green-700 underline">
                      Not you?
                    </button>
                  )}
                </div>
              ) : (
                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">
                    Referral code <span className="font-normal text-slate-400">(optional)</span>
                  </span>
                  <input className="input-field" placeholder="e.g. AMB1234" value={form.referralCode} onChange={(e) => onFormChange({ ...form, referralCode: e.target.value })} />
                </label>
              )}
              {referralSource !== "link" && referralValidation.state !== "idle" && (
                <p className={`text-sm ${referralValidation.state === "valid" ? "text-green-600" : referralValidation.state === "checking" ? "text-slate-500" : "text-red-600"}`}>
                  {referralValidation.message}
                </p>
              )}
            </div>

            <div className="space-y-4 border-t border-slate-100 pt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Trip details</p>



              {routeOptions.length > 1 && (
                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">
                    {routeChoicesByOperator ? "Bus company" : "Pickup point"} <span className="text-red-500">*</span>
                  </span>
                  <select
                    className="input-field"
                    value={selectedRouteId}
                    onChange={(e) => onSelectRouteId?.(e.target.value)}
                  >
                    <option value="">{routeChoicesByOperator ? "Select bus company" : "Select pickup point"}</option>
                    {routeOptions.map((option) => (
                      <option key={option.routeId} value={option.routeId}>{option.label}</option>
                    ))}
                  </select>
                </label>
              )}

              {routeChoices.length === 1 && routeChoices[0].pickupLabel && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  <span className="font-bold">Pickup:</span>{" "}
                  {routeChoices[0].pickupLabel}
                </div>
              )}

              {!useStructuredPicker && routeOptions.length === 1 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  <span className="font-bold">Pickup:</span>{" "}
                  {routeOptions[0].label}
                </div>
              )}

              {bookingType === "custom" && useStructuredPicker ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                    <label className="block text-sm font-bold text-slate-700">
                      <span className="mb-1.5 block text-xs">
                        From <span className="text-red-500">*</span>
                      </span>
                      <PlaceSelect className="input-field" value={fromPlace} onChange={changeFrom} universities={universityNames} placeholder="Leaving from" />
                    </label>
                    <button
                      type="button"
                      onClick={swapPlaces}
                      aria-label="Swap From and To"
                      className="mb-1 grid h-10 w-10 place-items-center rounded-full border border-slate-200 text-slate-600 hover:border-orange hover:text-orange"
                    >
                      ⇄
                    </button>
                    <label className="block text-sm font-bold text-slate-700">
                      <span className="mb-1.5 block text-xs">
                        To <span className="text-red-500">*</span>
                      </span>
                      <PlaceSelect className="input-field" value={toPlace} onChange={changeTo} universities={universityNames} placeholder="Going to" exclude={fromPlace} />
                    </label>
                  </div>

                  {fromPlace && toPlace && plan.kind === "invalid" && (
                    <p className="text-xs font-semibold text-red-600">{plan.reason}</p>
                  )}

                  {routeLookupState === "loading" && (
                    <p className="text-xs text-slate-500">Checking available routes…</p>
                  )}

                  {routeLookupState === "none" && (
                    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs font-medium text-amber-800">
                        We don&apos;t have a live route for this yet — enter your destination and we&apos;ll confirm the fare with you.
                      </p>
                      <input
                        className="input-field"
                        placeholder="e.g. Lilongwe - Blantyre"
                        value={customDestination}
                        onChange={(e) => onCustomDestinationChange(e.target.value)}
                      />
                    </div>
                  )}

                  {resolvedFare != null && (
                    <p className="text-sm font-black text-navy">Estimated fare: {formatMwk(resolvedFare)}</p>
                  )}
                </div>
              ) : bookingType === "custom" ? (
                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">
                    Destination <span className="text-red-500">*</span>
                  </span>
                  <input className="input-field" placeholder="e.g. Lilongwe - Blantyre" value={customDestination} onChange={(e) => onCustomDestinationChange(e.target.value)} />
                </label>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">Travel date</span>
                  <input className="input-field" type="date" min={today} value={form.travelDate} onChange={(e) => onFormChange({ ...form, travelDate: e.target.value })} />
                </label>

                <label className="block text-sm font-bold text-slate-700">
                  <span className="mb-1.5 block text-xs">Seats</span>
                  <select className="input-field" value={form.seats} onChange={(e) => onFormChange({ ...form, seats: Number(e.target.value) })}>
                    {Array.from({ length: maxSelectableSeats }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n} seat{n > 1 ? "s" : ""}</option>
                    ))}
                  </select>
                </label>
              </div>

              {buses.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold text-slate-700">
                    Choose your bus <span className="text-red-500">*</span>
                  </p>
                  <div className="space-y-2">
                    {buses.map((bus) => {
                      const selected = bus.departureId === selectedDepartureId;
                      return (
                        <button
                          key={bus.departureId}
                          type="button"
                          disabled={!bus.available}
                          onClick={() => {
                            onSelectDepartureId?.(bus.departureId);
                            onSelectRouteId?.(bus.routeId);
                          }}
                          className={`flex w-full gap-3 rounded-xl border p-3 text-left transition ${
                            selected ? "border-orange bg-orange/5 ring-2 ring-orange" : "border-slate-200 hover:border-slate-300"
                          } disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          {bus.vehicle?.photos[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
                            <img src={bus.vehicle.photos[0]} alt={bus.vehicle.name} className="h-16 w-20 flex-none rounded-lg object-cover" />
                          ) : (
                            <div className="flex h-16 w-20 flex-none items-center justify-center rounded-lg bg-slate-100 text-2xl">🚌</div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              {bus.operator.logoUrl && (
                                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
                                <img src={bus.operator.logoUrl} alt="" className="h-5 w-5 rounded object-contain" />
                              )}
                              <p className="truncate text-sm font-black text-slate-900">{bus.operator.name}</p>
                              <OperatorStars rating={bus.operator.rating} />
                              <span className="ml-auto text-sm font-black text-slate-900">{bus.departureTime}</span>
                            </div>
                            <p className="truncate text-xs text-slate-600">
                              {bus.vehicle?.name ?? "Scheduled bus"}
                              {bus.fare ? ` · MWK ${Number(bus.fare).toLocaleString()}` : ""}
                            </p>
                            {bus.vehicle && bus.vehicle.features.length > 0 && (
                              <p className="truncate text-[11px] text-slate-500">{bus.vehicle.features.join(" · ")}</p>
                            )}
                            <p className={`text-[11px] font-bold ${!bus.available ? "text-red-600" : bus.seatsLeft <= 5 ? "text-orange-700" : "text-green-700"}`}>
                              {!bus.available ? "Full" : `${bus.seatsLeft} seat${bus.seatsLeft === 1 ? "" : "s"} left`}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {chosenBus && onSeatLabelsChange && onSeatMapChange && (
                    <SeatPicker
                      departureId={chosenBus.departureId}
                      seats={Math.min(form.seats, maxSelectableSeats)}
                      selected={seatLabels}
                      onChange={onSeatLabelsChange}
                      onMap={onSeatMapChange}
                      reloadKey={seatMapKey}
                    />
                  )}
                </div>
              )}

              {seatHint && (
                <p
                  className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                    !seatHint.available || seatHint.seatsLeft === 0
                      ? "bg-red-50 text-red-700"
                      : notEnoughSeats || seatHint.seatsLeft <= 5
                        ? "bg-orange-50 text-orange-800"
                        : "bg-green-50 text-green-800"
                  }`}
                >
                  {!seatHint.available || seatHint.seatsLeft === 0
                    ? "This date is fully booked. Please choose another date."
                    : notEnoughSeats
                      ? `Only ${seatHint.seatsLeft} seat${seatHint.seatsLeft === 1 ? "" : "s"} left on this date — please choose fewer seats.`
                      : seatHint.seatsLeft <= 5
                        ? `Only ${seatHint.seatsLeft} seat${seatHint.seatsLeft === 1 ? "" : "s"} left on this date`
                        : `${seatHint.seatsLeft} seats left on this date`}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 p-5 pt-4">
          <div className="mb-3 rounded-lg border border-orange/20 bg-orange-soft p-3 text-sm text-slate-700">
            <p className="font-semibold text-navy">Booking is available now</p>
            <p className="mt-1">You can continue as a guest and receive your booking confirmation right away.</p>
          </div>
          <button onClick={onSubmit} disabled={loading || !isFormValid || notEnoughSeats || needsBusChoice} className="w-full rounded-md bg-orange py-3.5 font-black text-navy transition hover:bg-orange-bright disabled:bg-slate-300 disabled:hover:bg-slate-300">
            {loading ? "Processing..." : "Confirm Booking"}
          </button>
        </div>
      </div>
    </div>
  );
}
