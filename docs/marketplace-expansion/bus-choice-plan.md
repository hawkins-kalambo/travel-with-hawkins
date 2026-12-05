# Travellers choose a specific bus — plan and records

Requested 5 Dec 2026: operators upload their vehicles, travellers choose and book an available bus on their date, and operator companies are shown by logo (admin can add logos).

## Decisions (user, 5 Dec 2026)

- **Travellers pick a specific bus.** Each bus an operator schedules for a date is its own option, shown with photo, operator logo, departure time, fare and seats left.
- **Vehicle info operators upload:** photos (1–3 per bus), seat count, features, and a bus name/type.
- **Logos:** the operator owner uploads their own; admins can add or replace any. Nothing operator-uploaded shows publicly until an admin approves it.
- **Scope:** intercity buses first. Car hire later.

## Parts

1. **Uploads (this part).** Bus name/type, features, seats and photos; owner logo upload; admin review and admin logo upload.
2. **Operators schedule buses (D9).** Pick own route + date + time + bus. The bus's seats become the trip's capacity, and the trip also appears in the WhatsApp bot. The bus link lives in a new table, because `route_departures` stays WhatsApp-owned (no schema change).
3. **Travellers pick a bus.**
   - The booking form lists the scheduled buses for the route and date.
   - The booking API accepts the chosen departure.
   - If no bus is scheduled, today's flow is unchanged.

## Part 1 record

**Database:** `db/migrations/2026_12_06_operator_media.sql`, **applied to production 5 Dec 2026**.
- New columns `vehicles.display_name` and `vehicles.features`.
- New `vehicle_photos` table (pending / approved / rejected).
- New logo columns on `operators`: `logo_path` (live), `logo_pending_path` (waiting for review), `logo_status`.
- New private bucket `operator-media`. Images are only ever served through 1-hour signed URLs.

**Shared code:**
- `lib/imageUpload.ts`: PNG/JPEG/WEBP only (never SVG or PDF), max 5MB.
- `lib/vehicleFeatures.ts`: a fixed feature list, max 3 photos.
- `lib/operatorMedia.ts`: store, remove and sign images.

**Operator APIs:**
- Vehicles: `GET/POST/PATCH` now handle `displayName`, `features` and photos.
- `POST/DELETE /api/operators/vehicles/[id]/photos`: own vehicles only (another operator's vehicle gives 404), max 3, uploads are pending.
- `POST /api/operators/logo`: owner only, pending until approved; the live logo keeps showing meanwhile.
- `/api/operators/me` now returns the logo.

**Admin API:** `/api/admin/operators/media`
- `GET`: logo and photos for one operator.
- `PATCH`: approve or reject a logo or photo (rejecting needs a 5–300 character reason the operator sees).
- `POST`: admin uploads a logo, live immediately.

**Screens:**
- Operator fleet panel: "Details & photos" per vehicle (`VehicleMediaEditor`).
- Operator dashboard: logo card (`LogoPanel`).
- Admin Operators page: "Logo and bus photos" review (`OperatorMediaReview`).

Every upload and decision is written to `audit_logs`.

**Tests:** 17 new, 393 passing.

## Part 2 record — operators schedule buses (D9 + D10)

**Database:** `db/migrations/2026_12_06_departure_vehicles.sql`, **applied to production 5 Dec 2026**.
- New table `departure_vehicles` (departure → vehicle → operator), deny-by-default RLS.
- `route_departures` is unchanged (it stays WhatsApp-owned).

**Rules:** `lib/departureSchedule.ts`
- A departure time (HH:MM) is required.
- Dates run from today to 180 days ahead.
- Allowed changes:
  - **stop sales:** open → closed;
  - **reopen:** closed → open;
  - **cancel:** only when nobody holds a seat. Passengers are cancelled first, with refunds, from the manifest's "Cancel departure" (D17).

**API:** `GET/POST /api/operators/departures` and `PATCH /api/operators/departures/[id]`, permission `manageTrips` (owner, manager, dispatcher).
- `GET` returns:
  - the operator's active routes;
  - their active intercity buses that have a seat count;
  - their upcoming trips, with seats held, counted the same way as the booking function.
- `POST` scheduling:
  - The route and the bus must be the caller's own (otherwise 404).
  - The bus must be active and intercity, with a seat count.
  - The same bus can't be at two trips at the same date and time (409).
  - The same route, date and time can't be used twice (409, from the existing unique index).
  - The trip is created **published**, with **capacity = the bus's seats**, and is linked to the bus. If linking fails, the trip is removed again.
  - Audited.
- `PATCH` (stop, reopen, cancel):
  - Ownership is checked via `checkDepartureOwnership` (404 if not the caller's).
  - The update is guarded on the status that was read.
  - Audited.

**Because the trip is a normal published departure,** the WhatsApp bot offers it automatically, under its own pilot rules (for example, no booking within 24 hours of departure).

**Screen:** `SchedulePanel` on the operator dashboard.
- A form with route, bus, date and time.
- A list of upcoming trips showing seats booked out of capacity, with Stop sales / Reopen sales / Cancel trip.
- Trips that web bookings created automatically show as "No bus assigned".

**Tests:** 17 new, 425 passing.

**Next, part 3:** travellers see the scheduled buses for their route and date (bus photo, operator logo, time, fare, seats left) and book that exact trip.

## Part 3 record — travellers pick a bus

**Public lookup:** `GET /api/routes/buses?routeIds=&travelDate=`, rate-limited to 60/min per IP.

What it lists: published trips that have a set time that hasn't passed yet (Malawi time), on active routes of **active** operators. A trip is hidden if its linked bus is no longer active.

What each bus shows:
- operator name and approved logo;
- bus name, features and approved photos, through 1-hour signed links;
- time, fare, and seats left (counted the same way as the booking function).

It never shows registration numbers or anything about passengers.

**Booking form** (`BookingModal.tsx`):
- When scheduled buses exist for the traveller's route options and date, it shows them as cards: photo, logo, operator, time, bus name, fare, features, and seats left (or "Full").
- The traveller must pick one, and picking a card also selects its route.
- The seat picker and the seats-left hint follow the chosen bus.
- With no scheduled buses, the form works exactly as before (the untimed web departure).

**Booking API:** `app/api/bookings/route.ts` takes an optional `departureId`. The trip must pass `isChosenDepartureBookable` (in `lib/departureSchedule.ts`):
- same verified route and date;
- published, not stopped;
- has a set time that hasn't passed.

That exact trip is then booked through the same capacity-checked booking function. A malformed id gets a 400 before any database work.

**Tests:** 6 new, 431 passing.

**Note:** the WhatsApp bot already offers these trips (part 2), so web and WhatsApp share the same buses and seats.
