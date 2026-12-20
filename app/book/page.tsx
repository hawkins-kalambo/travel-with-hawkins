import type { Metadata } from "next";
import BookClient from "./BookClient";
import { sanitizeReferralCode } from "@/lib/referralStorage";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isTown, legacyToFromTo } from "@/lib/places";
import { isIsoDate, isUuid } from "@/lib/tripSearch";

export const metadata: Metadata = {
  title: "Book a Trip",
  description: "Book bus travel across Malawi with Travel With Hawkins — town to town, or to and from university campuses.",
  alternates: {
    canonical: "/book",
  },
};

type BookPageProps = {
  searchParams: Promise<{
    departure?: string | string[];
    university?: string | string[];
    date?: string | string[];
    seats?: string | string[];
    ref?: string | string[];
    direction?: string | string[];
    from?: string | string[];
    to?: string | string[];
    route?: string | string[];
    bus?: string | string[];
  }>;
};

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

// Checkout for a bus trip. Links come from the /trips results page
// (?from=&to=&date=&seats=&route=&bus=), ambassador referral links
// (/book?ref=CODE) and older shared links (?departure=&university=&direction=),
// which are mapped onto From/To so they keep working.
export default async function BookPage({ searchParams }: BookPageProps) {
  const params = await searchParams;
  const requestedDeparture = firstValue(params.departure);
  const requestedUniversity = firstValue(params.university);
  const requestedSeats = Number(firstValue(params.seats));
  const requestedDate = firstValue(params.date);

  const { data: universityRows } = await supabaseAdmin
    .from("universities")
    .select("id, name")
    .eq("status", "active")
    .order("name", { ascending: true });
  const universities = (universityRows ?? []).map((row) => ({ id: String(row.id), name: String(row.name) }));
  const isKnownPlace = (value: string) => isTown(value) || universities.some((university) => university.name === value);

  const legacy = requestedUniversity || requestedDeparture
    ? legacyToFromTo(requestedDeparture, requestedUniversity, firstValue(params.direction))
    : null;
  const from = firstValue(params.from) || legacy?.from || "";
  const to = firstValue(params.to) || legacy?.to || "";
  const routeId = firstValue(params.route);
  const busId = firstValue(params.bus);

  return (
    <BookClient
      universities={universities}
      initialFrom={isKnownPlace(from) ? from : ""}
      initialTo={isKnownPlace(to) ? to : ""}
      initialDate={isIsoDate(requestedDate) ? requestedDate : ""}
      initialSeats={Number.isInteger(requestedSeats) && requestedSeats >= 1 && requestedSeats <= 10 ? requestedSeats : 1}
      initialRouteId={isUuid(routeId) ? routeId : ""}
      initialBusId={isUuid(busId) ? busId : ""}
      // Sanitized server-side so the client never trusts a raw query value.
      initialReferralCode={sanitizeReferralCode(firstValue(params.ref)) ?? null}
    />
  );
}
