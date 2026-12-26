"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { formatDuration } from "@/lib/routeStops";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { AIRPORTS, TOURIST_DESTINATIONS, TOWNS, TRIP_KINDS, type TripKind, type VisitorPlace } from "@/lib/visitorPlaces";
import { Ask, Choice, count, Panel, Say, smallNavy, smallPlain, Tag, textLink, Waiting, type Tone } from "./look";
import { send } from "./send";
import type { PortalTab } from "./types";

type Approval = { id: string; service_type: string; status: string; notes: string | null };
type View = "paid" | "airport" | "cars";

const APPROVAL: Record<string, { text: string; tone: Tone; note: string }> = {
  pending: { text: "We are checking", tone: "plain", note: "We have your request. We tell you here when you can start." },
  rejected: { text: "Not approved", tone: "bad", note: "We could not approve this. Write to us if you want to know more." },
  suspended: { text: "Stopped for now", tone: "bad", note: "You can't offer this at the moment. Write to us about it." },
};

/** Until a service is approved: ask for it, or see where the request is. */
function Gate({ approval, title, note, kind, onAsked, children }: { approval: Approval | undefined; title: string; note: string; kind: "taxi" | "car_hire"; onAsked: () => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (approval?.status === "approved") return children;
  const now = approval && APPROVAL[approval.status];
  return (
    <Panel title={title} note={now ? now.note : note} action={now && <Tag tone={now.tone}>{now.text}</Tag>}>
      {approval?.notes && <p className="mt-3 text-[15px] leading-relaxed">Our note: {approval.notes}</p>}
      {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
      {!approval && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const sent = await send("/api/operators/service-approvals", "POST", { serviceType: kind });
            if (sent.ok) await onAsked();
            else setError(sent.error);
            setBusy(false);
          }}
          className={`${primaryButton} mt-5 w-full sm:w-auto`}
        >
          {busy ? "Sending" : "Ask to offer this"}
        </button>
      )}
    </Panel>
  );
}

// --- Paid trips to answer --------------------------------------------------

type PaidTrip = {
  bookingId: string;
  name: string;
  phone: string | null;
  email: string | null;
  trip: string;
  pickup: string | null;
  details: string | null;
  passengers: number | null;
  bags: number | null;
  pickupAt: string | null;
  flightNumber: string | null;
  country: string | null;
  notes: string | null;
  price: number;
  yourShare: number;
  partnerStatus: "pending" | "accepted" | "declined" | "timed_out" | null;
  respondBy: string | null;
  refunded: boolean;
  assignedDriverId: string | null;
  assignedVehicleId: string | null;
  suggestedVehicleId: string | null;
};
type Option = { id: string; name: string; registration?: string };

const ANSWER: Record<string, { text: string; tone: Tone }> = {
  pending: { text: "Waiting for your answer", tone: "wait" },
  accepted: { text: "You said yes", tone: "good" },
  declined: { text: "You said no", tone: "plain" },
  timed_out: { text: "Not answered in time", tone: "bad" },
};
const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Blantyre", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "No time given");

function PaidTripCard({ trip, drivers, vehicles, canManage, onDone }: { trip: PaidTrip; drivers: Option[]; vehicles: Option[]; canManage: boolean; onDone: (message: string) => Promise<void> }) {
  const [driverId, setDriverId] = useState(trip.assignedDriverId ?? "");
  const [vehicleId, setVehicleId] = useState(trip.assignedVehicleId ?? trip.suggestedVehicleId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refusing, setRefusing] = useState(false);
  const state = trip.refunded ? { text: "Money paid back", tone: "plain" as Tone } : ANSWER[trip.partnerStatus ?? "pending"];
  const open = canManage && !trip.refunded && (trip.partnerStatus === "pending" || trip.partnerStatus === "accepted");
  const said = trip.partnerStatus === "accepted";

  const answer = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setError("");
    const sent = await send("/api/operators/transfer-bookings", "PATCH", { bookingId: trip.bookingId, ...body });
    setBusy(false);
    setRefusing(false);
    if (sent.ok) await onDone(done);
    else setError(sent.error);
  };

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-orange-text">{clock(trip.pickupAt)}</p>
          <h3 className="mt-0.5 text-xl font-extrabold leading-tight tracking-[-0.01em] text-navy [overflow-wrap:anywhere]">{trip.trip.replace(" → ", " to ")}</h3>
        </div>
        <Tag tone={state.tone}>{state.text}</Tag>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[15px] leading-snug sm:grid-cols-4">
        <div><dt className="text-slate-text">Traveller</dt><dd className="font-bold">{trip.name}{trip.country ? `, ${trip.country}` : ""}</dd></div>
        <div><dt className="text-slate-text">Travelling</dt><dd className="font-bold">{count(trip.passengers ?? 1, "person", "people")}{trip.bags !== null ? `, ${count(trip.bags, "bag")}` : ""}</dd></div>
        <div><dt className="text-slate-text">Flight</dt><dd className="font-bold">{trip.flightNumber ?? "Not given"}</dd></div>
        <div><dt className="text-slate-text">You get</dt><dd className="font-bold">{formatMwk(trip.yourShare)}</dd></div>
      </dl>
      {(trip.details || trip.notes) && <p className="mt-3 text-[15px] leading-relaxed text-[#27394d]">{[trip.details, trip.notes].filter(Boolean).join(". ")}</p>}
      <p className="mt-2 text-sm text-slate-text">{trip.bookingId}. The traveller paid {formatMwk(trip.price)}.</p>
      {said && (trip.phone || trip.email) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-4 text-[15px]">
          {trip.phone && <a href={`tel:${trip.phone}`} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-navy"><Phone size={17} aria-hidden="true" /> {trip.phone}</a>}
          {trip.email && <a href={`mailto:${trip.email}`} className="inline-flex min-h-11 items-center font-bold text-navy [overflow-wrap:anywhere]">{trip.email}</a>}
        </p>
      )}
      {open && (
        <div className="mt-4 rounded-2xl bg-[#eef3fa] p-4">
          {trip.partnerStatus === "pending" && trip.respondBy && <p className="mb-3 text-[15px] font-bold">Please answer by {clock(trip.respondBy)}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className={fieldLabel}>Driver</span><select value={driverId} onChange={(event) => setDriverId(event.target.value)} className={fieldInput}><option value="">{drivers.length ? "Choose a driver" : "No approved drivers yet"}</option>{drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label>
            <label><span className={fieldLabel}>Vehicle</span><select value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} className={fieldInput}><option value="">{vehicles.length ? "Choose a vehicle" : "No approved vehicles yet"}</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}, {vehicle.registration}</option>)}</select></label>
          </div>
          {error && <div className="mt-3"><Say tone="bad">{error}</Say></div>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy || !driverId || !vehicleId} onClick={() => void answer({ action: "accept", driverId, vehicleId }, said ? "Saved. We sent the traveller the new details." : "Thank you. We sent the traveller the driver's name, phone and vehicle.")} className={said ? smallPlain : `${smallNavy} max-sm:flex-1`}>{busy ? "One moment" : said ? "Save the change" : "Yes, we can"}</button>
            <button type="button" disabled={busy} onClick={() => setRefusing(true)} className={`${smallPlain} ${said ? "" : "max-sm:flex-1"}`}>{said ? "We can't do it" : "No, we can't"}</button>
          </div>
        </div>
      )}
      {refusing && <Ask title="You can't do this trip?" yes="Tell the team" reason={{ label: "Why not?", placeholder: "For example: our car is at the garage" }} onYes={(reason) => answer({ action: "decline", reason }, "Thank you for telling us. We look for another company.")} onClose={() => setRefusing(false)}><p>We look for another company for this traveller.</p></Ask>}
    </Panel>
  );
}

function PaidTrips({ canManage, onChanged }: { canManage: boolean; onChanged: () => void }) {
  const [data, setData] = useState<{ bookings: PaidTrip[]; drivers: Option[]; vehicles: Option[] } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/transfer-bookings")).json();
      if (result.success) setData(result);
      else setError(result.error || "We could not load the paid trips");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);
  if (error) return <Say tone="bad">{error}</Say>;
  if (!data) return <Panel><Waiting>Loading paid trips</Waiting></Panel>;
  // Trips that wait for an answer come first; the rest stay in day order.
  const waits = (trip: PaidTrip) => trip.partnerStatus === "pending" && !trip.refunded;
  const trips = [...data.bookings.filter(waits), ...data.bookings.filter((trip) => !waits(trip))];
  return (
    <div className="grid gap-4 lg:gap-6">
      {message && <Say tone="good">{message}</Say>}
      {trips.length === 0 && <Panel title="No paid trips yet" note="When a traveller books and pays for one of your airport trips or tours, it shows here. You say yes with a driver and a vehicle." />}
      {trips.map((trip) => <PaidTripCard key={`${trip.bookingId}-${trip.partnerStatus}`} trip={trip} drivers={data.drivers} vehicles={data.vehicles} canManage={canManage} onDone={async (text) => { setMessage(text); await load(); onChanged(); window.scrollTo({ top: 0, behavior: "smooth" }); }} />)}
    </div>
  );
}

// --- Airport trips, tours and taxis -----------------------------------------

type TaxiFare = { id: string; origin_label: string; destination_label: string; fare: number; status: string; trip_kind?: TripKind | null; vehicle_id?: string | null; max_passengers?: number | null; max_bags?: number | null; travel_minutes?: number | null; description?: string | null };
type FareVehicle = { id: string; registrationNumber: string; name: string; capacity: number | null };

const OTHER = "__other__";
const KIND: Record<TripKind, { label: string; note: string }> = {
  airport_pickup: { label: "From the airport", note: "To a town, hotel or lodge" },
  airport_dropoff: { label: "To the airport", note: "From a town, hotel or lodge" },
  destination_trip: { label: "To a tourist place", note: "Like Lilongwe to Cape Maclear" },
  city: { label: "Taxi in town", note: "Short trips" },
};
const EMPTY = { tripKind: "airport_pickup" as TripKind, originCode: "LLW", originLabel: "", destinationCode: "", destinationLabel: "", fare: "", vehicleId: "", maxPassengers: "", maxBags: "", travelMinutes: "", description: "" };

/** One end of a trip: a known place, or somewhere else typed in (a hotel, a lodge). */
function Place({ label, code, text, options, other, onChange }: { label: string; code: string; text: string; options: { group: string; places: VisitorPlace[] }[]; other: boolean; onChange: (code: string, text: string) => void }) {
  return (
    <div>
      <label>
        <span className={fieldLabel}>{label}</span>
        <select required value={code} onChange={(event) => onChange(event.target.value, event.target.value === OTHER ? text : "")} className={fieldInput}>
          <option value="" disabled>Choose a place</option>
          {options.map((group) => <optgroup key={group.group} label={group.group}>{group.places.map((place) => <option key={place.code} value={place.code}>{place.label}</option>)}</optgroup>)}
          {other && <option value={OTHER}>Somewhere else (hotel, lodge, area)</option>}
        </select>
      </label>
      {code === OTHER && <input required maxLength={120} value={text} onChange={(event) => onChange(OTHER, event.target.value)} aria-label={`${label}, name of the place`} placeholder="Name of the place" className={`${fieldInput} mt-2`} />}
    </div>
  );
}

function FareRow({ fare, vehicle, onDone, onError }: { fare: TaxiFare; vehicle?: string; onDone: (message: string) => Promise<void>; onError: (error: string) => void }) {
  const [asking, setAsking] = useState<"price" | "remove" | null>(null);
  const [price, setPrice] = useState(String(fare.fare));
  const [busy, setBusy] = useState(false);
  const newPrice = Number(price.replace(/[^0-9.]/g, ""));
  const on = fare.status === "active";
  const name = `${fare.origin_label} to ${fare.destination_label}`;
  const work = async (job: ReturnType<typeof send>, done: string) => {
    setBusy(true);
    const sent = await job;
    setBusy(false);
    setAsking(null);
    if (sent.ok) await onDone(done);
    else onError(sent.error);
  };
  const url = `/api/operators/taxi-fares/${fare.id}`;
  return (
    <li className="py-4 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-slate-text">{KIND[fare.trip_kind ?? "city"].label}</p>
          <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{name}</p>
          <p className="text-[15px] leading-snug text-slate-text">
            {[fare.max_passengers && `up to ${count(fare.max_passengers, "person", "people")}`, fare.max_bags !== null && fare.max_bags !== undefined && count(fare.max_bags, "bag"), fare.travel_minutes && `about ${formatDuration(fare.travel_minutes)}`, vehicle].filter(Boolean).join(", ")}
          </p>
          {fare.description && <p className="mt-1 text-[15px] leading-relaxed text-[#27394d]">{fare.description}</p>}
        </div>
        <p className="flex-none text-right"><span className="block text-lg font-extrabold tabular-nums">{formatMwk(fare.fare)}</span><Tag tone={on ? "good" : "plain"}>{on ? "On sale" : "Hidden"}</Tag></p>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-5">
        <button type="button" onClick={() => setAsking("price")} className="min-h-11 text-[15px] font-bold text-navy">Change the price</button>
        <button type="button" disabled={busy} onClick={() => void work(send(url, "PATCH", { status: on ? "inactive" : "active" }), on ? "Hidden. Travellers can't see it." : "On sale again.")} className="min-h-11 text-[15px] font-bold text-navy">{on ? "Hide it" : "Show it again"}</button>
        <button type="button" onClick={() => setAsking("remove")} className="min-h-11 text-[15px] font-bold text-red-700">Remove</button>
      </div>
      {asking === "price" && <Ask title={`New price, ${name}`} yes="Save the price" ready={newPrice > 0} onYes={() => work(send(url, "PATCH", { fare: newPrice }), "The new price is on sale.")} onClose={() => setAsking(null)}><label><span className={fieldLabel}>Price for the whole vehicle (MWK)</span><input autoFocus inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} className={`${fieldInput} text-lg font-bold placeholder:font-normal`} /></label></Ask>}
      {asking === "remove" && <Ask title="Remove this trip?" yes="Remove it" danger onYes={() => work(send(url, "DELETE"), "Removed.")} onClose={() => setAsking(null)}><p>{name}. Travellers can&apos;t book it any more.</p></Ask>}
    </li>
  );
}

function AirportTrips({ onGo }: { onGo: (tab: PortalTab) => void }) {
  const [fares, setFares] = useState<TaxiFare[] | null>(null);
  const [vehicles, setVehicles] = useState<FareVehicle[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/taxi-fares")).json();
      if (!result.success) return setError(result.error || "We could not load your trips");
      setFares(result.taxiFares);
      setVehicles(result.vehicles ?? []);
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const kind = form.tripKind;
  const towns = [{ group: "Towns and cities", places: TOWNS }, { group: "Tourist places", places: TOURIST_DESTINATIONS }];
  const airports = [{ group: "Airports", places: AIRPORTS }];
  const all = [...airports, ...towns];
  const local = kind === "city";
  const change = (tripKind: TripKind) => setForm({ ...form, tripKind, originCode: tripKind === "airport_pickup" ? "LLW" : "", originLabel: "", destinationCode: tripKind === "airport_dropoff" ? "LLW" : "", destinationLabel: "" });
  const chooseVehicle = (vehicleId: string) => {
    const seats = vehicles.find((vehicle) => vehicle.id === vehicleId)?.capacity;
    setForm({ ...form, vehicleId, maxPassengers: form.maxPassengers || (seats ? String(seats) : "") });
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await send("/api/operators/taxi-fares", "POST", {
      tripKind: kind,
      originCode: form.originCode === OTHER ? undefined : form.originCode,
      originLabel: form.originCode === OTHER ? form.originLabel : undefined,
      destinationCode: form.destinationCode === OTHER ? undefined : form.destinationCode,
      destinationLabel: form.destinationCode === OTHER ? form.destinationLabel : undefined,
      fare: Number(form.fare),
      vehicleId: form.vehicleId || undefined,
      maxPassengers: form.maxPassengers || undefined,
      maxBags: form.maxBags || undefined,
      travelMinutes: form.travelMinutes || undefined,
      description: form.description || undefined,
    });
    setBusy(false);
    if (!sent.ok) return setError(sent.error);
    setForm({ ...EMPTY, tripKind: kind, originCode: kind === "airport_pickup" ? form.originCode : "", destinationCode: kind === "airport_dropoff" ? form.destinationCode : "" });
    setMessage("Added. Travellers can book it now.");
    await load();
  };
  const set = (key: "fare" | "maxPassengers" | "maxBags" | "travelMinutes") => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      <Panel title="Your trips" className={`h-fit ${fares?.length ? "" : "max-lg:order-2"}`}>
        {!fares ? <Waiting /> : fares.length === 0 ? (
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">None yet. Add the first one, with a price for the whole vehicle.</p>
        ) : (
          <ul className="mt-1 divide-y divide-[#e6ebf3]">{fares.map((fare) => <FareRow key={fare.id} fare={fare} vehicle={vehicles.find((vehicle) => vehicle.id === fare.vehicle_id)?.name} onDone={async (text) => { setError(""); setMessage(text); await load(); }} onError={setError} />)}</ul>
        )}
      </Panel>
      <Panel title="Add a trip" className="h-fit">
        {(message || error) && <div className="mt-3">{error ? <Say tone="bad">{error}</Say> : <Say tone="good">{message}</Say>}</div>}
        <form onSubmit={(event) => void add(event)} className="mt-4 grid gap-4">
          <div role="group" aria-label="Kind of trip" className="grid grid-cols-2 gap-2">
            {TRIP_KINDS.map(({ value }) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => change(value)} className={`rounded-xl border-2 px-3.5 py-3 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${kind === value ? "border-orange bg-orange-soft" : "border-[#d3dcea] bg-white hover:border-navy"}`}>
                <span className="block text-[15px] font-bold leading-snug">{KIND[value].label}</span>
                <span className="block text-sm leading-snug text-slate-text">{KIND[value].note}</span>
              </button>
            ))}
          </div>
          <Place label="From" code={form.originCode} text={form.originLabel} options={kind === "airport_pickup" ? airports : kind === "airport_dropoff" ? towns : all} other={kind !== "airport_pickup"} onChange={(originCode, originLabel) => setForm({ ...form, originCode, originLabel })} />
          <Place label="To" code={form.destinationCode} text={form.destinationLabel} options={kind === "airport_dropoff" ? airports : kind === "airport_pickup" ? towns : all} other={kind !== "airport_dropoff"} onChange={(destinationCode, destinationLabel) => setForm({ ...form, destinationCode, destinationLabel })} />
          <label><span className={fieldLabel}>Price for the whole vehicle (MWK)</span><input type="number" inputMode="numeric" min={1} required value={form.fare} onChange={set("fare")} className={`${fieldInput} text-lg font-bold placeholder:font-normal`} /></label>
          <label>
            <span className={fieldLabel}>{local ? "Vehicle (optional)" : "Vehicle"}</span>
            <select value={form.vehicleId} onChange={(event) => chooseVehicle(event.target.value)} className={fieldInput}>
              <option value="">{vehicles.length ? "Choose a vehicle" : "No approved vehicles yet"}</option>
              {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{[vehicle.name, vehicle.registrationNumber, vehicle.capacity && count(vehicle.capacity, "seat")].filter(Boolean).join(", ")}</option>)}
            </select>
          </label>
          {vehicles.length === 0 && <button type="button" onClick={() => onGo("buses")} className={`${textLink} -mt-3 justify-self-start`}>Add a vehicle first</button>}
          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col justify-end"><span className={fieldLabel}>Most people</span><input type="number" inputMode="numeric" min={1} max={80} required={!local} value={form.maxPassengers} onChange={set("maxPassengers")} className={fieldInput} /></label>
            <label className="flex flex-col justify-end"><span className={fieldLabel}>Most bags</span><input type="number" inputMode="numeric" min={0} max={200} value={form.maxBags} onChange={set("maxBags")} className={fieldInput} /></label>
            <label className="flex flex-col justify-end"><span className={fieldLabel}>Minutes</span><input type="number" inputMode="numeric" min={5} max={2880} value={form.travelMinutes} onChange={set("travelMinutes")} className={fieldInput} /></label>
          </div>
          <label><span className={fieldLabel}>What do you include? (optional)</span><textarea rows={3} maxLength={600} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="How you meet the traveller, waiting time, water" className={fieldInput} /></label>
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Adding" : "Add this trip"}</button>
          <p className="text-sm leading-relaxed text-slate-text">Only write what your drivers always do. Travellers read this before they pay.</p>
        </form>
      </Panel>
    </div>
  );
}

// --- Car hire ----------------------------------------------------------------

type Car = { id: string; registration_number: string; make: string | null; model: string | null };
type Listing = { id: string; daily_rate: number; driver_included: boolean; status: string; vehicle: Car | null };
const carName = (car: Car | null) => (car ? [[car.make, car.model].filter(Boolean).join(" "), car.registration_number].filter(Boolean).join(", ") : "Vehicle");

function CarHire({ onGo }: { onGo: (tab: PortalTab) => void }) {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [carId, setCarId] = useState("");
  const [rate, setRate] = useState("");
  const [driver, setDriver] = useState<"with" | "self">("with");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [removing, setRemoving] = useState<Listing | null>(null);
  const load = useCallback(async () => {
    try {
      const [first, second] = await Promise.all([authFetch("/api/operators/car-hire-listings"), authFetch("/api/operators/vehicles")]);
      const [listed, owned] = await Promise.all([first.json(), second.json()]);
      if (!listed.success) return setError(listed.error || "We could not load your cars");
      const taken = new Set((listed.carHireListings as Listing[]).map((listing) => listing.vehicle?.id));
      setListings(listed.carHireListings);
      if (owned.success) setCars(owned.vehicles.filter((car: Car & { service_type: string; status: string }) => car.service_type === "car_hire" && car.status === "active" && !taken.has(car.id)));
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);
  const work = async (job: ReturnType<typeof send>, done: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await job;
    if (sent.ok) {
      setMessage(done);
      await load();
    } else setError(sent.error);
    setBusy(false);
    setRemoving(null);
    return sent.ok;
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      <Panel title="Your cars" className={`h-fit ${listings?.length ? "" : "max-lg:order-2"}`}>
        {!listings ? <Waiting /> : listings.length === 0 ? <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">None yet. Add a car with its price for one day.</p> : (
          <ul className="mt-1 divide-y divide-[#e6ebf3]">
            {listings.map((listing) => {
              const on = listing.status === "active";
              return (
                <li key={listing.id} className="py-4 last:pb-0">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0"><p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{carName(listing.vehicle)}</p><p className="text-[15px] text-slate-text">{listing.driver_included ? "With your driver" : "The traveller drives"}</p></div>
                    <p className="flex-none text-right"><span className="block text-lg font-extrabold tabular-nums">{formatMwk(listing.daily_rate)}</span><span className="block text-sm text-slate-text">a day</span></p>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-5">
                    <Tag tone={on ? "good" : "plain"}>{on ? "On offer" : "Hidden"}</Tag>
                    <button type="button" disabled={busy} onClick={() => void work(send(`/api/operators/car-hire-listings/${listing.id}`, "PATCH", { status: on ? "inactive" : "active" }), on ? "Hidden. Travellers can't see it." : "On offer again.")} className="min-h-11 text-[15px] font-bold text-navy">{on ? "Hide it" : "Show it again"}</button>
                    <button type="button" onClick={() => setRemoving(listing)} className="min-h-11 text-[15px] font-bold text-red-700">Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Add a car" className="h-fit">
        {(message || error) && <div className="mt-3">{error ? <Say tone="bad">{error}</Say> : <Say tone="good">{message}</Say>}</div>}
        {cars.length === 0 ? (
          <>
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">You have no approved car that is free to add. First add it under Buses and drivers, and choose Car hire.</p>
            <button type="button" onClick={() => onGo("buses")} className={`${smallPlain} mt-4`}>Open buses and drivers</button>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void work(send("/api/operators/car-hire-listings", "POST", { vehicleId: carId, dailyRate: Number(rate), driverIncluded: driver === "with" }), "Added. Travellers can see it now.").then((ok) => { if (ok) { setCarId(""); setRate(""); } });
            }}
            className="mt-4 grid gap-4"
          >
            <label><span className={fieldLabel}>Car</span><select required value={carId} onChange={(event) => setCarId(event.target.value)} className={fieldInput}><option value="">Choose a car</option>{cars.map((car) => <option key={car.id} value={car.id}>{carName(car)}</option>)}</select></label>
            <div><p className={fieldLabel}>Who drives?</p><Choice label="Who drives?" value={driver} onChange={setDriver} options={[{ value: "with", label: "Your driver" }, { value: "self", label: "The traveller" }]} /></div>
            <label><span className={fieldLabel}>Price for one day (MWK)</span><input type="number" inputMode="numeric" min={1} required value={rate} onChange={(event) => setRate(event.target.value)} className={`${fieldInput} text-lg font-bold placeholder:font-normal`} /></label>
            <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Adding" : "Add this car"}</button>
          </form>
        )}
      </Panel>
      {removing && <Ask title="Remove this car?" yes="Remove it" danger onYes={async () => { await work(send(`/api/operators/car-hire-listings/${removing.id}`, "DELETE"), "Removed."); }} onClose={() => setRemoving(null)}><p>{carName(removing.vehicle)}. Travellers can&apos;t hire it any more. The car stays in your list of vehicles.</p></Ask>}
    </div>
  );
}

/** Airport trips, tours, taxis and car hire: paid trips to answer, and what the company offers. */
export default function ServicesTab({ open, onOpen, canOffer, canSee, canAnswer, waiting, onGo, onChanged }: { open: string | null; onOpen: (id: string | null) => void; canOffer: boolean; canSee: boolean; canAnswer: boolean; waiting: number; onGo: (tab: PortalTab) => void; onChanged: () => void }) {
  const [approvals, setApprovals] = useState<Approval[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/service-approvals")).json();
      if (result.success) setApprovals(result.serviceApprovals);
      else setError(result.error || "We could not load your services");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    if (!canOffer) return;
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load, canOffer]);

  const views: { value: View; label: string }[] = [];
  if (canSee) views.push({ value: "paid", label: waiting ? `Paid trips (${waiting})` : "Paid trips" });
  if (canOffer) views.push({ value: "airport", label: "Airport, taxi" }, { value: "cars", label: "Car hire" });
  const view = views.some((item) => item.value === open) ? (open as View) : views[0].value;
  const find = (type: string) => approvals?.find((approval) => approval.service_type === type);

  return (
    <div className="grid gap-4 lg:gap-6">
      {views.length > 1 && <div className="w-full lg:max-w-xl"><Choice label="Show" value={view} onChange={(value) => onOpen(value)} options={views} /></div>}
      {view === "paid" ? <PaidTrips canManage={canAnswer} onChanged={onChanged} /> : error ? <Say tone="bad">{error}</Say> : !approvals ? <Panel><Waiting /></Panel> : view === "airport" ? (
        <Gate approval={find("taxi")} kind="taxi" onAsked={load} title="Airport trips, tours and taxis" note="Drive travellers from Lilongwe or Blantyre airport, to places like Cape Maclear, or across town. They book and pay online. We keep the commission you agreed with us."><AirportTrips onGo={onGo} /></Gate>
      ) : (
        <Gate approval={find("car_hire")} kind="car_hire" onAsked={load} title="Car hire" note="Hire out your cars by the day, with your driver or without. We keep the commission you agreed with us."><CarHire onGo={onGo} /></Gate>
      )}
    </div>
  );
}
