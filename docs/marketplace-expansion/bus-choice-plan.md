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
