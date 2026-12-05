# Nationwide UI — plan and records

Requested 5 Dec 2026: Travel with Hawkins is going nationwide, so the site must stop reading as "students only".

## Decisions (user, 5 Dec 2026)

- **Students:** one section, not the focus of the site.
- **Student ID:** optional, and only asked on campus trips (to or from a university).
- **Headline:** "Travel Malawi, the easy way".
- **First build:** phases 1 and 2 together.

## Phases

1. **Words and look:** homepage, page titles and Google description, boarding pass, About, Routes, Contact, customer sign-up, booking emails and SMS.
2. **New search:** From → To → Date → Passengers. Universities are one more kind of place (`lib/places.ts`):
   - town → university: campus trip, going to university;
   - university → town: campus trip, going home;
   - town → town: general route (`route_type 'general'`, `destination_district`).
3. **Booking form:** Student ID only on campus trips; generic "Pickup point"; bus cards for every route type.
4. **Routes and content:**
   - Popular routes and /routes include town-to-town trips.
   - Admins can easily add general routes.
   - The Students section stays.
   - **Business:** decide which town-to-town routes and fares to offer first.

## Phases 1 + 2 record

**Search:**
- `lib/places.ts`, pure and tested: `planTrip` and `legacyToFromTo`.
- `app/components/PlaceSelect.tsx`: one picker, with "Towns & cities" and "Universities" groups.
- Homepage `TripSearchCard`: From, ⇄ swap, To, date, passengers. The "Going to university / Going home" switch is gone.
- `/trips` and `/book` take `?from=&to=`. Old `?departure=&university=&direction=` links are mapped, so shared links still work.
- `/book` passes town → town trips to the booking form (`isGeneral`).

**Booking form (`BookingModal`):**
- From/To pickers with swap. These drive the existing district, university and direction for campus trips.
- Town → town trips use the new `fetchGeneralRoutes` (`/api/routes` now accepts `destinationDistrict`).
- Student ID shows only on campus trips. The page sends no university or direction for town → town trips.

**Wording:**
- Site title and description; homepage hero ("Travel Malawi, the easy way"), stats, "Why Travel With Hawkins", footer.
- Boarding pass: "Boarding Pass", with Student ID only when one was given; booking success steps.
- About and Routes pages rewritten for all travellers; Contact description.
- Customer sign-up now defaults to "Traveller", with Student as an option.
- New `StudentsSection`: campus trips and the ambassador programme.

**Not changed:** booking emails and SMS (already neutral); the WhatsApp bot's own messages (separate code); the ambassador application (stays student-focused).

**Also fixed:** bus cards never showed in the main booking flow (#61, included here).

**Checks:** 5 new tests, 436 passing. Homepage, mobile search, results and booking form screenshots checked locally.

**Note for the team:** the homepage numbers ("5,000+ travellers", "25+ bus companies", "120+ routes", "4.9/5") were kept as they were. Production currently has 1 operator and 15 routes, so please update them to real figures before promoting the nationwide launch.
