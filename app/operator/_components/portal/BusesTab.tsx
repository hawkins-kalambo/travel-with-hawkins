"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, Camera, ChevronRight, Phone, Plus, X } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { featureLabel, MAX_VEHICLE_PHOTOS, VEHICLE_FEATURES } from "@/lib/vehicleFeatures";
import type { SeatLayout } from "@/lib/seatLayout";
import SeatLayoutEditor from "../SeatLayoutEditor";
import { askAbout } from "./ask";
import KeptSeats from "./KeptSeats";
import { readFileAsDataUrl } from "./files";
import { takePortalIntent } from "./intent";
import { Ask, BusFill, Choice, count, Panel, Say, smallNavy, smallPlain, smallRed, Tag, Waiting, type Tone } from "./look";
import { send } from "./send";

type Photo = { id: string; status: string; rejectionReason: string | null; url: string | null };
type Vehicle = {
  id: string;
  service_type: string;
  registration_number: string;
  make: string | null;
  model: string | null;
  capacity: number | null;
  status: string;
  display_name: string | null;
  features: string[] | null;
  hasSeatLayout?: boolean;
  layout?: SeatLayout | null;
  officeSeats?: string[];
  photos?: Photo[];
};
type Driver = { id: string; full_name: string; phone: string; license_number: string; status: string };

const USED_FOR: Record<string, string> = { intercity: "Bus", taxi: "Airport and taxi", car_hire: "Car hire" };
const VEHICLE_STATE: Record<string, { text: string; tone: Tone }> = {
  pending: { text: "We are checking it", tone: "plain" },
  active: { text: "Ready", tone: "good" },
  maintenance: { text: "At the garage", tone: "wait" },
  suspended: { text: "Stopped by us", tone: "bad" },
  expired_documents: { text: "Papers have run out", tone: "bad" },
  retired: { text: "Not used any more", tone: "plain" },
};
const DRIVER_STATE: Record<string, { text: string; tone: Tone }> = {
  pending: { text: "We are checking", tone: "plain" },
  verified: { text: "Ready", tone: "good" },
  inactive: { text: "Not working now", tone: "wait" },
  suspended: { text: "Stopped by us", tone: "bad" },
  expired_licence: { text: "Licence has run out", tone: "bad" },
};
const stateOf = (all: Record<string, { text: string; tone: Tone }>, status: string) => all[status] ?? { text: status.replace(/_/g, " "), tone: "plain" as Tone };
const nameOf = (vehicle: Vehicle) => vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.registration_number;

function Picture({ vehicle, className }: { vehicle: Vehicle; className: string }) {
  const photo = vehicle.photos?.find((item) => item.url && item.status !== "rejected");
  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
  if (photo?.url) return <img src={photo.url} alt="" className={`${className} object-cover`} />;
  return (
    <span className={`${className} grid place-items-center bg-[#e4ecf7] p-3`}>
      <BusFill capacity={vehicle.capacity || 28} booked={0} className="max-h-full" />
    </span>
  );
}

function AddVehicle({ onAdded, onClose }: { onAdded: (id: string | null) => void; onClose: () => void }) {
  const [form, setForm] = useState({ serviceType: "intercity", registrationNumber: "", make: "", model: "", capacity: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const sent = await send("/api/operators/vehicles", "POST", {
      serviceType: form.serviceType,
      registrationNumber: form.registrationNumber,
      make: form.make || undefined,
      model: form.model || undefined,
      capacity: form.capacity ? Number(form.capacity) : undefined,
    });
    setBusy(false);
    if (!sent.ok) return setError(sent.error);
    onAdded((sent.result.vehicle as { id?: string } | undefined)?.id ?? null);
  };
  return (
    <Back label="All vehicles" onBack={onClose} title="Add a vehicle">
      <form onSubmit={save} className="max-w-2xl">
        <Panel>
          <p className={fieldLabel}>What is it for?</p>
          <Choice label="What is it for?" value={form.serviceType} onChange={(serviceType) => setForm({ ...form, serviceType })} options={[{ value: "intercity", label: "Bus" }, { value: "taxi", label: "Airport, taxi" }, { value: "car_hire", label: "Car hire" }]} />
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label><span className={fieldLabel}>Number plate</span><input required value={form.registrationNumber} onChange={set("registrationNumber")} autoCapitalize="characters" className={`${fieldInput} font-bold uppercase placeholder:normal-case`} /></label>
            <label><span className={fieldLabel}>Seats for passengers</span><input type="number" inputMode="numeric" min={1} value={form.capacity} onChange={set("capacity")} className={fieldInput} /></label>
            <label><span className={fieldLabel}>Make</span><input value={form.make} onChange={set("make")} placeholder="Toyota" className={fieldInput} /></label>
            <label><span className={fieldLabel}>Model</span><input value={form.model} onChange={set("model")} placeholder="Coaster" className={fieldInput} /></label>
          </div>
          {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
          <button type="submit" disabled={busy} className={`${primaryButton} mt-5 w-full sm:w-auto`}>{busy ? "Saving" : "Add it"}</button>
          <p className="mt-3 text-sm leading-relaxed text-slate-text">We check each vehicle before it can carry passengers. You can add its photos next.</p>
        </Panel>
      </form>
    </Back>
  );
}

function Back({ label, title, onBack, children, aside }: { label: string; title: string; onBack: () => void; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div>
      <button type="button" onClick={onBack} className="-mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><ArrowLeft size={18} aria-hidden="true" /> {label}</button>
      <div className="mb-4 mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-2xl font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[28px]">{title}</h2>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** One vehicle: its photos, what travellers read about it, its seats, and whether it is in use. */
function VehiclePage({ vehicle, onChanged, onBack }: { vehicle: Vehicle; onChanged: () => Promise<void>; onBack: () => void }) {
  const [name, setName] = useState(vehicle.display_name ?? "");
  const [seats, setSeats] = useState(vehicle.capacity ? String(vehicle.capacity) : "");
  const [features, setFeatures] = useState<string[]>(vehicle.features ?? []);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState<"remove" | "retire" | null>(null);
  const now = stateOf(VEHICLE_STATE, vehicle.status);
  const photos = vehicle.photos ?? [];
  const used = photos.filter((photo) => photo.status !== "rejected").length;
  const isBus = vehicle.service_type === "intercity";
  const url = `/api/operators/vehicles/${vehicle.id}`;

  const run = async (what: string, work: ReturnType<typeof send>, done: string) => {
    setBusy(what);
    setError("");
    setMessage("");
    const sent = await work;
    if (sent.ok) {
      if (what === "remove") {
        await onChanged();
        return onBack();
      }
      setMessage(done);
      await onChanged();
    } else setError(sent.error);
    setBusy("");
    setAsking(null);
  };
  const addPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await run("photo", send(`${url}/photos`, "POST", { file: await readFileAsDataUrl(file) }), "Photo added. Travellers see it when we have checked it.");
  };

  return (
    <Back label="All vehicles" onBack={onBack} title={nameOf(vehicle)} aside={<Tag tone={now.tone}>{now.text}</Tag>}>
      <div className="grid gap-4 lg:gap-6">
        {error && <Say tone="bad">{error}</Say>}
        {message && <Say tone="good">{message}</Say>}
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          <Panel title="Photos" note={`Up to ${MAX_VEHICLE_PHOTOS}. Show the outside and the seats. We check each photo first.`}>
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
              {photos.map((photo) => (
                <li key={photo.id} className="min-w-0">
                  <span className="relative block">
                    {photo.url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
                      <img src={photo.url} alt={`${nameOf(vehicle)}, photo`} className="aspect-[4/3] w-full rounded-xl object-cover" />
                    ) : (
                      <span className="block aspect-[4/3] w-full rounded-xl bg-[#e4ecf7]" />
                    )}
                    <button type="button" disabled={Boolean(busy)} onClick={() => void run("photo", send(`${url}/photos?photoId=${photo.id}`, "DELETE"), "Photo removed.")} aria-label="Remove this photo" className="absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-full bg-white/95 text-red-700 shadow"><X size={20} aria-hidden="true" /></button>
                  </span>
                  <span className="mt-1.5 block">{photo.status === "approved" ? <Tag tone="good">Travellers see it</Tag> : photo.status === "rejected" ? <Tag tone="bad">Not used</Tag> : <Tag>We are checking</Tag>}</span>
                  {photo.status === "rejected" && photo.rejectionReason && <span className="mt-1 block text-sm text-red-800">{photo.rejectionReason}</span>}
                </li>
              ))}
              {used < MAX_VEHICLE_PHOTOS && (
                <li>
                  <label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-[#a9b8cf] text-center text-[15px] font-bold text-navy transition focus-within:ring-4 focus-within:ring-orange/40 hover:border-navy hover:bg-[#f4f8fd]">
                    <span className="grid justify-items-center gap-1.5"><Camera size={26} aria-hidden="true" />{busy === "photo" ? "Sending" : "Add a photo"}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void addPhoto(event)} disabled={Boolean(busy)} />
                  </label>
                </li>
              )}
            </ul>
          </Panel>

          <Panel title="What travellers read">
            <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px]">
              <label><span className={fieldLabel}>Name</span><input maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="Coaster, 28 seats" className={fieldInput} /></label>
              <label><span className={fieldLabel}>Seats</span><input type="number" inputMode="numeric" min={1} value={seats} onChange={(event) => setSeats(event.target.value)} className={fieldInput} /></label>
            </div>
            <fieldset className="mt-4">
              <legend className={fieldLabel}>What it has</legend>
              <div className="flex flex-wrap gap-2">
                {VEHICLE_FEATURES.map((feature) => {
                  const on = features.includes(feature.key);
                  return <button key={feature.key} type="button" aria-pressed={on} onClick={() => setFeatures(on ? features.filter((key) => key !== feature.key) : [...features, feature.key])} className={`min-h-11 rounded-full border-[1.5px] px-4 text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${on ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`}>{featureLabel(feature.key)}</button>;
                })}
              </div>
            </fieldset>
            <button type="button" disabled={Boolean(busy)} onClick={() => void run("details", send(url, "PATCH", { displayName: name, features, ...(seats ? { capacity: Number(seats) } : {}) }), "Saved.")} className={`${smallNavy} mt-5`}>{busy === "details" ? "Saving" : "Save"}</button>
          </Panel>
        </div>

        {isBus && vehicle.status !== "retired" && <SeatLayoutEditor vehicleId={vehicle.id} busName={nameOf(vehicle)} onSaved={() => void onChanged()} />}
        {isBus && vehicle.status !== "retired" && vehicle.layout && <KeptSeats key={JSON.stringify(vehicle.layout)} vehicleId={vehicle.id} layout={vehicle.layout} kept={vehicle.officeSeats ?? []} onSaved={() => void onChanged()} />}

        <Panel title="This vehicle" note={[USED_FOR[vehicle.service_type] ?? vehicle.service_type, `number plate ${vehicle.registration_number}`, [vehicle.make, vehicle.model].filter(Boolean).join(" ")].filter(Boolean).join(", ")}>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {vehicle.status === "active" && <button type="button" disabled={Boolean(busy)} onClick={() => void run("status", send(url, "PATCH", { status: "maintenance" }), "Marked as at the garage. You can't add trips with it until it is back.")} className={smallPlain}>It is at the garage</button>}
            {vehicle.status === "maintenance" && <button type="button" disabled={Boolean(busy)} onClick={() => void run("status", send(url, "PATCH", { status: "active" }), "Ready to use again.")} className={smallNavy}>It is back in use</button>}
            {["active", "maintenance", "expired_documents"].includes(vehicle.status) && <button type="button" onClick={() => setAsking("retire")} className={smallRed}>Stop using it</button>}
            {vehicle.status === "pending" && <button type="button" onClick={() => setAsking("remove")} className={smallRed}>Remove it</button>}
            <button type="button" onClick={() => askAbout({ kind: "vehicle", id: vehicle.id, label: [vehicle.display_name, vehicle.registration_number].filter(Boolean).join(", ") })} className="min-h-11 px-2 text-[15px] font-bold text-navy">Ask us</button>
          </div>
        </Panel>
      </div>
      {asking === "remove" && <Ask title="Remove this vehicle?" yes="Remove it" danger onYes={() => run("remove", send(url, "DELETE"), "")} onClose={() => setAsking(null)}><p>We have not approved it yet. You can add it again later.</p></Ask>}
      {asking === "retire" && <Ask title="Stop using this vehicle?" yes="Stop using it" danger onYes={() => run("status", send(url, "PATCH", { status: "retired" }), "You no longer use this vehicle.")} onClose={() => setAsking(null)}><p>You can&apos;t add trips with it any more. To bring it back later, write to us.</p></Ask>}
    </Back>
  );
}

function Drivers({ drivers, onChanged }: { drivers: Driver[]; onChanged: () => Promise<void> }) {
  const empty = { fullName: "", phone: "", licenseNumber: "" };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const work = async (job: ReturnType<typeof send>, done: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await job;
    if (sent.ok) {
      setMessage(done);
      await onChanged();
    } else setError(sent.error);
    setBusy(false);
    return sent.ok;
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!busy && (await work(send("/api/operators/drivers", "POST", form), `${form.fullName} is added. We check each driver first.`))) setForm(empty);
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
      <Panel title={drivers.length ? count(drivers.length, "driver") : "No drivers yet"} note={drivers.length ? undefined : "Add the people who drive for you. We check each one first."} className={`h-fit ${drivers.length ? "" : "max-lg:order-2"}`}>
        {drivers.length > 0 && (
          <ul className="mt-1 divide-y divide-[#e6ebf3]">
            {drivers.map((driver) => {
              const now = stateOf(DRIVER_STATE, driver.status);
              return (
                <li key={driver.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3.5 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{driver.full_name}</p>
                    <p className="text-[15px] leading-snug text-slate-text">Licence {driver.license_number}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4">
                    <Tag tone={now.tone}>{now.text}</Tag>
                    <a href={`tel:${driver.phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><Phone size={17} aria-hidden="true" /> Call</a>
                    {driver.status === "verified" && <button type="button" disabled={busy} onClick={() => void work(send(`/api/operators/drivers/${driver.id}`, "PATCH", { status: "inactive" }), `${driver.full_name} is marked as not working now.`)} className="min-h-11 text-[15px] font-bold text-navy">Not working now</button>}
                    {driver.status === "inactive" && <button type="button" disabled={busy} onClick={() => void work(send(`/api/operators/drivers/${driver.id}`, "PATCH", { status: "verified" }), `${driver.full_name} is back at work.`)} className="min-h-11 text-[15px] font-bold text-navy">Back at work</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Add a driver" className="h-fit">
        <form onSubmit={(event) => void add(event)} className="mt-4 grid gap-4">
          <label><span className={fieldLabel}>Full name</span><input required autoComplete="off" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} className={fieldInput} /></label>
          <label><span className={fieldLabel}>Phone number</span><input required type="tel" autoComplete="off" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="0991 234 567" className={fieldInput} /></label>
          <label><span className={fieldLabel}>Driving licence number</span><input required autoComplete="off" value={form.licenseNumber} onChange={(event) => setForm({ ...form, licenseNumber: event.target.value })} className={fieldInput} /></label>
          {error && <Say tone="bad">{error}</Say>}
          {message && <Say tone="good">{message}</Say>}
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving" : "Add the driver"}</button>
        </form>
      </Panel>
    </div>
  );
}

/** Vehicles and drivers. `open` comes from the address: "new", "drivers" or a vehicle's id. */
export default function BusesTab({ open, onOpen, onChanged }: { open: string | null; onOpen: (id: string | null) => void; onChanged: () => void }) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [first, second] = await Promise.all([authFetch("/api/operators/vehicles"), authFetch("/api/operators/drivers")]);
      const [cars, people] = await Promise.all([first.json(), second.json()]);
      if (people.success) setDrivers(people.drivers);
      if (!cars.success) return setError(cars.error || "We could not load your vehicles");
      setError("");
      setVehicles(cars.vehicles);
      // Opened from the setup guide's "Draw the seats" button: open the first
      // bus that has no seat map yet.
      if (takePortalIntent("seat-layout")) {
        const buses = (cars.vehicles as Vehicle[]).filter((v) => v.service_type === "intercity" && v.status !== "retired");
        const target = buses.find((v) => !v.hasSeatLayout) ?? buses[0];
        if (target) onOpen(target.id);
      }
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [onOpen]);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);
  const refresh = async () => {
    await load();
    onChanged();
  };

  if (error && !vehicles) return <Say tone="bad">{error}</Say>;
  if (!vehicles) return <Panel><Waiting>Loading your vehicles</Waiting></Panel>;
  if (open === "new") return <AddVehicle onClose={() => onOpen(null)} onAdded={(id) => { void refresh(); onOpen(id); }} />;
  const vehicle = vehicles.find((item) => item.id === open);
  if (vehicle) return <VehiclePage key={vehicle.id} vehicle={vehicle} onChanged={refresh} onBack={() => onOpen(null)} />;

  const showDrivers = open === "drivers";
  return (
    <div className="grid gap-4 lg:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-80"><Choice label="Show" value={showDrivers ? "drivers" : "vehicles"} onChange={(value) => onOpen(value === "drivers" ? "drivers" : null)} options={[{ value: "vehicles", label: "Vehicles" }, { value: "drivers", label: "Drivers" }]} /></div>
        {!showDrivers && <button type="button" onClick={() => onOpen("new")} className={`${primaryButton} w-full sm:w-auto`}><Plus size={20} aria-hidden="true" /> Add a vehicle</button>}
      </div>
      {showDrivers ? (
        <Drivers drivers={drivers} onChanged={refresh} />
      ) : vehicles.length === 0 ? (
        <Panel title="No vehicles yet" note="Add your first bus or car with its number plate and seats. Then add photos, so travellers know what they book." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {vehicles.map((item) => {
            const now = stateOf(VEHICLE_STATE, item.status);
            const todo = item.status === "retired" ? null : !item.photos?.length ? "Add photos" : item.service_type === "intercity" && !item.hasSeatLayout ? "Draw the seats" : null;
            return (
              <li key={item.id} className="grid">
                <button type="button" onClick={() => onOpen(item.id)} className="flex flex-col overflow-hidden rounded-[20px] bg-white text-left shadow-[0_4px_14px_rgba(11,25,49,0.07)] transition hover:shadow-[0_8px_24px_rgba(11,25,49,0.14)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50">
                  <Picture vehicle={item} className="h-36 w-full" />
                  <span className="flex w-full flex-1 items-start gap-3 p-5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-extrabold leading-tight [overflow-wrap:anywhere]">{nameOf(item)}</span>
                      <span className="mt-0.5 block text-[15px] leading-snug text-slate-text">{[item.registration_number, item.capacity && count(item.capacity, "seat"), item.service_type !== "intercity" && USED_FOR[item.service_type]].filter(Boolean).join(", ")}</span>
                      <span className="mt-3 flex flex-wrap items-center gap-2"><Tag tone={now.tone}>{now.text}</Tag>{todo && <Tag tone="wait">{todo}</Tag>}</span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" className="mt-1 flex-none text-[#8da2c2]" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
