# Phase 3 handoff — where we are (5 Dec 2026, after document-expiry slice)

Read this first when continuing Phase 3 in a new session (e.g. Claude in the cloud).
The detailed source of truth is [phase3-gap-and-continuation-plan.md](phase3-gap-and-continuation-plan.md);
its completion records at the bottom describe every finished slice. This file only gives you a starting point.

## 1. Which branch, and why it matters

- **Work on `staging`.** All marketplace-expansion Phase 3 work (multi-operator platform) lives here.
- `staging` split from `main` at `9f5c328` (10 Aug 2026). Since then:
  - About **43 changes on `staging` are not on `main`**: Phase 3 Steps 1–3, S3 route-model and capacity work, the taxi vertical and the admin Bookings-tab extraction.
  - **`main` has a lot `staging` does not**: the WhatsApp bot, the AI assistant (Phases A1–A3), the customer contact book plus SMS/email Customer Messages, and a WhatsApp status card (PRs #31–#48).
  - Some ambassador and admin fixes exist on both branches as separate copies of the same change, so their commit IDs differ.
- **Do not merge `staging` into `main`, or `main` into `staging`, without being asked.** It will conflict (for example `app/api/bookings/route.ts`, `package.json`'s `test` script, and `app/admin/(sub)/*`). Plan it as its own task.
- `.github/workflows/ci.yml` triggers on `main` only, so pushes to `staging` do **not** run CI. Run checks locally.

## 2. Project rules you must follow

- `AGENTS.md`: this is a newer Next.js with breaking changes. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code, and heed deprecation notices.
- **WhatsApp ownership boundary:** don't edit `lib/whatsapp/`, `app/api/whatsapp/`, `app/api/admin/whatsapp/`, `app/admin/(sub)/communication/whatsapp-inbox.tsx` or the WhatsApp migrations from Phase 3 work. `route_departures` counts as WhatsApp-owned, so read it but don't change its schema.
- Operator APIs must authenticate with `requireOperatorUser(request, response, "<permissionKey>")` (`lib/operatorAuth.ts`). This takes `operatorId` from the caller's own membership, **never from client input**. Every query must filter by `auth.operatorId`, and every new route needs a cross-operator isolation test.
- Permission keys are defined in `lib/operatorPermissions.ts`, and their role grants are locked in by `lib/operatorPermissions.test.ts`.
- Tests use the Node test runner, and **each test file must be listed explicitly** in `package.json`'s `"test"` script. Write a dynamic segment as `*`, not `[id]`, because Node treats `[id]` as a pattern and silently runs zero tests.
- Slice workflow used so far:
  1. Research pass.
  2. Small, read-only-first slice that reuses existing patterns.
  3. Tests.
  4. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
  5. Add a completion record to the plan doc, and flip that requirement's status in its table.
  6. One commit per slice, titled `Add Phase 3 Step N slice M: ...`.

## 3. What's done

| Step | Content | Status |
|---|---|---|
| Step 1 | Launch-safety: `feature_flags` and `incidents` tables (migration `2026_08_20_launch_safety_controls.sql`), operator and service pause enforced on the server, `/admin/users` authorization, operator notifications, isolation tests | Pushed |
| Step 2, slices 1–6 (S6) | Rate limits, an injection fix, security headers, Content-Security-Policy, Dependabot plus a report-only `npm audit` in CI, about 40 new tests including cross-tenant `canAccessUniversity` | Pushed |
| Step 3, slice 1 (D14) | Operator bookings view: `GET /api/operators/bookings`, `BookingsPanel.tsx`, new `viewBookings` permission | Pushed |
| Step 3, slice 2 (D15) | Passenger manifest: `GET /api/operators/manifest?departureId=`, `ManifestPanel.tsx` with Print and Export CSV, 404 when the departure belongs to another operator, `seatsFilled` excludes Cancelled and Expired bookings | Pushed 5 Dec 2026 (commit `7c5c463`) |
| Step 3, slice 3 (D16) | Operator boarding actions: `PATCH /api/operators/manifest` sets Boarding / Departed / Arrived for a whole departure, new `manageBoarding` permission (owner, manager, dispatcher), reuses `canTransitionJourneyStatus`, all-or-nothing (409 with blockers), one `audit_logs` row per booking, "Mark …" buttons in `ManifestPanel` | **Pushed 5 Dec 2026** |
| Step 3, slice 4 (D17, partial) | Operator cancellations: `POST /api/operators/bookings/cancel` (one booking or a whole departure), new `cancelBookings` permission (owner, manager), reason sent to customer, no customer fee, paid bookings flagged for a **manual full refund by Hawkins** (audit + admin email, no money moved), commissions reversed via shared `lib/bookingCancellation.ts`. Operator rescheduling/changes deliberately **not** built | **Pushed 5 Dec 2026** |
| Step 3, slice 5 (E4/E5/D6) | Document-expiry: optional expiry date on upload, daily cron `/api/cron/document-expiry` (`expiring` at 30 days → `expired` → vehicle/driver put on hold; newer valid copy → `replaced`), emails to operator and admin, countdowns in both UIs, admin "Reactivate" buttons, car-hire bookings now require an `active` vehicle | **Pushed 5 Dec 2026** |

After E4/E5/D6: **269 tests passing**. After D17: 249. After D16: typecheck and lint clean (2 old lint errors in the admin feature-flags and incidents pages were fixed in their own commit), build clean, **236 tests passing**. The cloud session only had Node 22, so tests were counted on a throwaway copy using Node 22's mock option name; re-run `npm test` on Node 24 to confirm.

## Production database: Phase 3 schema applied 5 Dec 2026 (partly)

Applied to the live Supabase project (`travel-with-hawkins`), with the user's approval, as one migration named `phase3_operator_schema_production`. The exact SQL is saved in [production-apply-2026-12-05.sql](production-apply-2026-12-05.sql). It contains:
`2026_08_10_operators_fleet_foundation`, `2026_08_10_bookings_operator_service_type`, `2026_08_10_operator_documents_storage_bucket`, `2026_08_11_car_hire_listings`, `2026_08_11_taxi_fares` and `2026_08_20_launch_safety_controls`.

Verified afterwards:
- one operator, "Travel With Hawkins" (approved, active), with an approved intercity service;
- all 15 routes and all 107 bookings backfilled to that operator;
- the 7 feature flags seeded;
- row-level security on for all 10 new tables;
- the `operator-documents` bucket is private.

**Deliberately NOT applied (do these during the staging ↔ main merge):**
- `2026_08_19_web_capacity_and_booking_expiry.sql`. Production's `create_capacity_checked_booking` is `main`'s newer **15-parameter** WhatsApp version (it adds `p_whatsapp_contact_id` and `p_policy_version`). Staging's **14-parameter** `CREATE OR REPLACE` would create a second overload beside it instead of replacing it, which can break the WhatsApp bot's RPC call. The two versions must be reconciled into one function first. `get_or_create_route_departure` and `expire_overdue_bookings` from the same file are also still missing.
- The `routes_destination_required` constraint (part of the fleet-foundation file). `main`'s live `2026_09_05_route_types_and_requests` creates `general` routes with `university_id` NULL and `destination_district` set, so this constraint would block them. Reconcile `destination_label` with `destination_district` during the merge.
- `2026_08_11_mzuni_routes_real_fares.sql`, because production fares already match.
- `2026_08_17_settings_business_configuration_columns.sql`, because operator features don't need it.

**Still true:** production runs `main`'s code, so the operator screens (D14–D17) only go live after the merge and a deploy. Bookings created on `main` after 5 Dec won't have `operator_id` set; re-run the idempotent backfill `UPDATE` from `2026_08_10_bookings_operator_service_type.sql` at merge time.

## 4. What's next

Category D (operator platform) has **8 of 24 requirements not implemented**. In suggested order:

0. ~~Staging ↔ main merge~~ — done as branch `merge/staging-into-main`, opened as a PR into `main` for the user to review (5 Dec 2026). See "Merge notes" below. After it merges, work on `main` (or a fresh branch from it), not `staging`.
   Original plan: **the staging ↔ main merge** (user chose "document expiry, then merge" on 5 Dec 2026). Reconcile the two `create_capacity_checked_booking` versions and the route destination fields, apply the rest of `2026_08_19`, re-run the `bookings.operator_id` backfill, and open a PR into `main` for the user to review.
1. ~~D16 Boarding and journey-status actions~~ — done (Step 3 slice 3). Open follow-ups: should drivers get `manageBoarding` plus manifest access, and is per-passenger boarding needed?
2. ~~D17 cancellations~~ — done (Step 3 slice 4) with the rules recorded in the plan doc. Still open: operator **changes/rescheduling** and operator penalties — ask the user before building either.
3. **D9 Departures and schedules, and D10 seat inventory and stop-sell.** D10 needs a per-date pause on `route_departures`.
4. **D8 Operator routes and D13 trips.** The panel on `app/operator/page.tsx` currently says "coming soon".
5. **D18 Messaging with customers and support, and D22 analytics.**

Other open items:
- ~~E4/E5 and D6~~ — done (Step 3 slice 5). Follow-ups: an admin way to set expiry dates on documents uploaded before 5 Dec, and possibly requiring an expiry date for certain document types (insurance, licences).
- ~~**E8**~~ — done (seats-left slice).
- ~~**B6**~~ — done (seats-left slice).
- **H4:** departure reminders. The `notify_trip_reminder` preference exists, but nothing sends reminders.
- **D24:** database-level row security (RLS) as a backstop for operator isolation.
- **S3 slice 3:** the third slice of the public intercity booking rework.
- The Next.js upgrade needed to fix 8 high-severity `npm audit` findings.

Not engineering work:
- S7 (pilot) is blocked on a real second operator.
- S4 (settlement) is deliberately deferred.
- D21 (subscriptions) needs a commercial model first.

## 5. Unrelated, unfinished work on other branches

Local branch `customer-messages` (based on `main`) has an **uncommitted** bulk-SMS fix that is not part of this push:
- `lib/africasTalking.ts`: skip non-Malawi numbers, and retry a rejected batch one number at a time.
- `lib/customerMessages.ts` and `customer-messages.tsx`: show failure reasons in the admin UI.

It exists only on the user's PC, so a cloud session can't see it.

## Merge notes (staging → main, 5 Dec 2026)

Branch `merge/staging-into-main`: `main` with `staging` merged in. 22 files clashed. How they were resolved:

**Code choices:**
- **Admin pages:** kept staging's split `(sub)/*` pages; main's legacy `app/admin/page.tsx` was removed. Ported from it: the official WhatsApp number in the broadcast builder (`5f6e79f`), and the 3-try role fetch into `(sub)/bookings` (`87a3f64`). The "false Access denied" fix (`1fd7b75`) isn't needed — the split pages never had that banner.
- **Revenue/reports:** staging's version (real `fare` only, no guessing from `settings.routes`). Paid revenue is unchanged; "outstanding fares" now shows 0 for 15 unpaid bookings with no fare instead of a guessed route price.
- **Kept main's versions of:** website-chat AI fallback, SMS channel + bulk SMS, communication page (WhatsApp tab), login → `/admin`.
- **Customer profile self-heal and `SiteHeader`:** staging's fixes.

**Data and routes:**
- **No-university routes:** main's model (`route_type = 'general'`, `destination_district`) wins everywhere. Staging's `destination_label` routes code was adapted: web booking of a general route, the manifest destination, and `lib/routesClient.ts`. The `routes_destination_required` constraint was removed from the migration file.
- **Booking function:** `2026_12_05_reconcile_capacity_booking.sql` — one 16-parameter `create_capacity_checked_booking()`. WhatsApp rules are unchanged; web gets 1–10 seats and a 48-hour hold. Both now set `operator_id`/`service_type`, and lapsed unpaid holds stop counting seats. Plus `get_or_create_route_departure()` and `expire_overdue_bookings()` (skips WhatsApp bookings, which `expire_whatsapp_reservations()` handles). **Applied to production 5 Dec 2026** and verified: one overload, the bot's named-argument call still resolves.

**Tests and checks:**
- Tests: `package.json` `test` is the union of both lists (62 files) plus `app/api/routes/route.auth.test.ts` (staging's auth tests, split out because the two route test files mock differently). Typecheck, WhatsApp typecheck, lint and build all clean. `npm test` 376/376; `npm run test:whatsapp` 336/337.
- The one `test:whatsapp` failure (`findAvailableDepartures shapes a departure…` in `lib/whatsapp/domain.test.ts`) **also fails on `main`**: it hard-codes travel date 2026-09-01, now in the past. WhatsApp-owned, so it was left for that work.

**Review before deploying:**
- Web bookings auto-create published departures (departure time empty, shown as 12:00). Check the WhatsApp bot's departure list is happy offering those to WhatsApp customers too.
- Set `CRON_SECRET` in Vercel if it isn't set already; the two new crons need it.

## After the merge (from 6 Dec 2026)

- `main` is now the working branch; `staging` is retired (don't build on it).
- Still to do: a logged-in end-to-end test of the operator portal on the live site. It needs a browser (Claude in Chrome or the desktop app), since the cloud session can't reach the site.
- Seats left (B6 + E8): PR from `feature/seats-left`.
