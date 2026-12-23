import assert from "node:assert/strict";
import test, { mock } from "node:test";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let busesByDate: Record<string, Row[]> = {};
const asked: [string[], string][] = [];

mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });
mock.module("@/lib/busesServer", {
  exports: {
    loadBuses: async (routeIds: string[], date: string) => {
      asked.push([routeIds, date]);
      return (busesByDate[date] ?? []).filter((bus) => routeIds.includes(String(bus.routeId)));
    },
  },
});
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        const checks: ((row: Row) => boolean)[] = [];
        const b = {
          select: () => b,
          order: () => b,
          limit: () => b,
          eq: (col: string, val: unknown) => (checks.push((row) => row[col] === val), b),
          in: (col: string, val: unknown[]) => (checks.push((row) => val.includes(row[col])), b),
          gte: (col: string, val: string) => (checks.push((row) => String(row[col]) >= val), b),
          not: (col: string) => (checks.push((row) => row[col] != null), b),
          then: (resolve: (value: { data: Row[]; error: null }) => void) =>
            resolve({ data: (tables[table] ?? []).filter((row) => checks.every((check) => check(row))), error: null }),
        };
        return b;
      },
    },
  },
});

const { GET } = await import("./route.ts");
const year = new Date().getUTCFullYear() + 1;
const [D1, D2] = [`${year}-03-10`, `${year}-03-11`];
const request = new Request("https://example.com/api/trips/upcoming") as unknown as Parameters<typeof GET>[0];
const active = { status: "active" };

test.beforeEach(() => {
  asked.length = 0;
  tables = {
    routes: [
      { id: "r1", status: "active", direction: "general", origin_district: "Karonga", destination_district: "Mzuzu City", university: null, operator: active },
      { id: "r2", status: "active", direction: "from_university", origin_district: "Lilongwe", destination_district: null, university: { name: "Mzuzu University (MZUNI)", status: "active" }, operator: active },
      { id: "paused", status: "active", direction: "general", origin_district: "Zomba", destination_district: "Dedza", university: null, operator: { status: "paused" } },
      { id: "draft", status: "inactive", direction: "general", origin_district: "Salima", destination_district: "Dedza", university: null, operator: active },
    ],
    route_departures: [
      { route_id: "r1", travel_date: D1, departure_time: "03:00:00", status: "published" },
      { route_id: "paused", travel_date: D1, departure_time: "04:00:00", status: "published" },
      { route_id: "r2", travel_date: D2, departure_time: "06:00:00", status: "published" },
      { route_id: "r1", travel_date: "2020-01-01", departure_time: "03:00:00", status: "published" },
    ],
  };
  busesByDate = {
    [D1]: [{ departureId: "d1", routeId: "r1", available: true }, { departureId: "full", routeId: "r1", available: false }],
    [D2]: [{ departureId: "d2", routeId: "r2", available: true }],
  };
});

test("lists the next bookable trips with where they go, soonest first", async () => {
  const response = await GET(request);
  const body = await response.json();
  assert.deepEqual(
    body.trips.map((trip: Row) => [trip.departureId, trip.from, trip.to, trip.travelDate]),
    [
      ["d1", "Karonga", "Mzuzu City", D1],
      ["d2", "Mzuzu University (MZUNI)", "Lilongwe", D2],
    ]
  );
  assert.match(response.headers.get("cache-control") ?? "", /s-maxage=60/);
});

test("never asks for paused operators' or inactive routes", async () => {
  await GET(request);
  assert.deepEqual(asked, [[["r1"], D1], [["r2"], D2]]);
});

test("no posted trips is an empty list, not an error", async () => {
  tables.route_departures = [];
  const response = await GET(request);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).trips, []);
});
