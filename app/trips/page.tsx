import type { Metadata } from "next";
import TripsClient from "./TripsClient";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isTown, legacyToFromTo } from "@/lib/places";

export const metadata: Metadata = {
  title: "Bus tickets",
  description: "Search bus trips between towns across Malawi, and to and from university campuses.",
  alternates: {
    canonical: "/trips",
  },
};

type TripsPageProps = {
  searchParams: Promise<{
    departure?: string | string[];
    university?: string | string[];
    date?: string | string[];
    seats?: string | string[];
    direction?: string | string[];
    from?: string | string[];
    to?: string | string[];
  }>;
};

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function TripsPage({ searchParams }: TripsPageProps) {
  const params = await searchParams;
  const requestedDeparture = firstValue(params.departure);
  const requestedUniversity = firstValue(params.university);
  const requestedSeats = Number(firstValue(params.seats));
  const requestedDirection = firstValue(params.direction);

  const { data: activeUniversities } = await supabaseAdmin
    .from("universities")
    .select("id, name")
    .eq("status", "active")
    .order("name", { ascending: true });

  const universityList = (activeUniversities ?? []).map((row) => ({ id: String(row.id), name: String(row.name) }));
  const universities = universityList.map((row) => row.name);

  // New links use ?from=&to=; old ones (?departure=&university=&direction=)
  // are mapped onto From/To so shared links keep working.
  const legacy = requestedUniversity || requestedDeparture
    ? legacyToFromTo(requestedDeparture, requestedUniversity, requestedDirection)
    : null;
  const requestedFrom = firstValue(params.from) || legacy?.from || "";
  const requestedTo = firstValue(params.to) || legacy?.to || "";
  const isKnownPlace = (value: string) => isTown(value) || universities.includes(value);

  return (
    <TripsClient
      initialFrom={isKnownPlace(requestedFrom) ? requestedFrom : ""}
      initialTo={isKnownPlace(requestedTo) ? requestedTo : ""}
      initialDate={firstValue(params.date)}
      initialSeats={Number.isInteger(requestedSeats) && requestedSeats >= 1 && requestedSeats <= 10 ? requestedSeats : 1}
      universities={universityList}
    />
  );
}

