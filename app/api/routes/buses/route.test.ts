import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Bus choice part 3: GET /api/routes/buses — public list of scheduled buses.

const R1 = "11111111-1111-1111-1111-111111111111";
const R2 = "22222222-2222-2222-2222-222222222222";

let tables: Record<string, Record<string, unknown>[]> = {};
let photoStatusFilter: unknown[] = [];

mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });
mock.module("@/lib/operatorMedia", {
  exports: { signOperatorImages: async (paths: string[]) => new Map(paths.map((path) => [path, `https://signed/${path}`])) },
});

function builder(table: string) {
  const filters: [string, string, unknown][] = [];
  const b = {
    select: () => b,
    order: () => b,
    in: (col: string, val: unknown[]) => {
      filters.push(["in", col, val]);
      return b;
    },
    eq: (col: string, val: unknown) => {
      if (table === "vehicle_photos" && col === "status") photoStatusFilter.push(val);
      filters.push(["eq", col, val]);
      return b;
    },
    not: (col: string) => {
      filters.push(["notnull", col, null]);
      return b;
    },
    then: (resolve: (value: { data: unknown; error: null }) => void) =>
      resolve({
        data: (tables[table] ?? []).filter((row) =>
          filters.every(([op, col, val]) =>
            op === "eq" ? row[col] === val : op === "in" ? (val as unknown[]).includes(row[col]) : row[col] != null
          )
        ),
        error: null,
      }),
  };
  return b;
}

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (table: string) => builder(table) } } });

const { GET } = await import("./route.ts");
const nextYear = new Date().getUTCFullYear() + 1;
const DATE = `${nextYear}-03-10`;
const req = (query: string) => new Request(`https://example.com/api/routes/buses?${query}`) as unknown as Parameters<typeof GET>[0];

test.beforeEach(() => {
  photoStatusFilter = [];
  tables = {
    routes: [
      { id: R1, fare: 45000, status: "active", operator: { id: "op-A", display_name: "Alpha Coaches", status: "active", logo_path: "op-A/logo/a.png" } },
      { id: R2, fare: 40000, status: "active", operator: { id: "op-B", display_name: "Paused Lines", status: "paused", logo_path: null } },
    ],
    route_departures: [
      { id: "d1", route_id: R1, travel_date: DATE, departure_time: "07:30:00", capacity: 30, status: "published" },
      { id: "d2", route_id: R1, travel_date: DATE, departure_time: "06:00:00", capacity: 15, status: "published" },
      { id: "d3", route_id: R2, travel_date: DATE, departure_time: "08:00:00", capacity: 30, status: "published" },
      { id: "d4", route_id: R1, travel_date: DATE, departure_time: "09:00:00", capacity: 30, status: "closed" },
      { id: "d5", route_id: R1, travel_date: DATE, departure_time: null, capacity: 14, status: "published" },
    ],
    departure_vehicles: [
      { departure_id: "d1", vehicle_id: "v1" },
      { departure_id: "d2", vehicle_id: "v2" },
    ],
    vehicles: [
      { id: "v1", display_name: "Luxury coach", make: "Yutong", model: "ZK6", capacity: 30, features: ["ac", "wifi"], status: "active", registration_number: "MZ 1234" },
      { id: "v2", display_name: "Old bus", make: null, model: null, capacity: 15, features: [], status: "maintenance", registration_number: "LL 9" },
    ],
    vehicle_photos: [{ vehicle_id: "v1", file_path: "op-A/vehicles/v1/p.jpg", sort_order: 0, status: "approved" }],
    bookings: [{ departure_id: "d1", seats: 4, status: "Confirmed", booking_fee_status: "paid", booking_expires_at: null }],
  };
});

test("validates input", async () => {
  assert.equal((await GET(req(`routeIds=nope&travelDate=${DATE}`))).status, 400);
  assert.equal((await GET(req(`routeIds=${R1}&travelDate=tomorrow`))).status, 400);
});

test("lists only open, timed trips on active operators' routes whose bus is on the road", async () => {
  const body = await (await GET(req(`routeIds=${R1},${R2}&travelDate=${DATE}`))).json();
  // d2: bus in maintenance; d3: operator paused; d4: sales stopped; d5: untimed web slot.
  assert.deepEqual(body.buses.map((bus: { departureId: string }) => bus.departureId), ["d1"]);
});

test("shows the bus's public details, approved photos, logo and seats left — never the registration number", async () => {
  const body = await (await GET(req(`routeIds=${R1}&travelDate=${DATE}`))).json();
  const bus = body.buses[0];
  assert.equal(bus.departureTime, "07:30");
  assert.equal(bus.seatsLeft, 26);
  assert.equal(bus.operator.name, "Alpha Coaches");
  assert.equal(bus.operator.logoUrl, "https://signed/op-A/logo/a.png");
  assert.equal(bus.vehicle.name, "Luxury coach");
  assert.deepEqual(bus.vehicle.features, ["Air conditioning", "WiFi"]);
  assert.deepEqual(bus.vehicle.photos, ["https://signed/op-A/vehicles/v1/p.jpg"]);
  assert.deepEqual(photoStatusFilter, ["approved"]);
  assert.doesNotMatch(JSON.stringify(body), /MZ 1234|registration/);
});

test("between two stops: the part's times and fare, and nothing for a town the bus doesn't sell", async () => {
  Object.assign(tables.routes[0], { origin_district: "Karonga", destination_district: "Mzuzu City", arrival_minutes: 210 });
  tables.route_departures[0].departure_time = "23:00:00";
  tables.route_stops = [
    { id: "s1", route_id: R1, position: 1, label: "Depot", place: "Karonga", minutes_after_start: 0, fare_from_start: null },
    { id: "s2", route_id: R1, position: 2, label: "Uliwa market", place: "Uliwa", minutes_after_start: 80, fare_from_start: 10000 },
    { id: "s3", route_id: R1, position: 3, label: "Chiweta", place: "Chiweta", minutes_after_start: 120, fare_from_start: 24000 },
  ];
  const find = async (from: string, to: string) => (await (await GET(req(new URLSearchParams({ routeIds: R1, travelDate: DATE, from, to }).toString()))).json()).buses;
  const [bus] = await find("Uliwa", "Mzuzu City");
  assert.equal(bus.fare, 35000);
  assert.equal(bus.departureTime, "00:20");
  assert.equal(bus.arrivalTime, "02:30");
  assert.equal(bus.journey.day, 1);
  assert.equal(bus.journey.minutes, 130);
  assert.deepEqual(bus.stops, [{ id: "s2", label: "Uliwa market", time: "00:20" }]);
  assert.deepEqual(bus.journey.points.map((p: { place: string }) => p.place), ["Karonga", "Uliwa", "Chiweta", "Mzuzu City"]);
  assert.equal((await find("Karonga", "Mzuzu City"))[0].fare, 45000);
  assert.equal((await find("Mzuzu City", "Uliwa")).length, 0);
  assert.equal((await find("Uliwa", "Rumphi")).length, 0);
});
