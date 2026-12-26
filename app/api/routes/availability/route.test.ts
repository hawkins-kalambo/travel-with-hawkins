import assert from "node:assert/strict";
import test, { mock } from "node:test";

// B6: GET /api/routes/availability — public seats-left lookup.

let routeRow: Record<string, unknown> | null = null;
let departureRow: Record<string, unknown> | null = null;
let bookingRows: Record<string, unknown>[] = [];
let settingsRow: Record<string, unknown> | null = { max_seats: 14 };
let rateLimited = false;
let bookingSelects: string[] = [];
let officeRows: Record<string, unknown>[] = [];

mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => rateLimited } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });

function single(data: unknown) {
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "eq", "is", "order", "limit"]) builder[name] = () => builder;
  builder.maybeSingle = async () => ({ data, error: null });
  return builder;
}

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        if (table === "routes") return single(routeRow);
        if (table === "route_departures") return single(departureRow);
        if (table === "settings") return single(settingsRow);
        if (table === "office_seats") return { select: () => ({ in: async () => ({ data: officeRows, error: null }) }) };
        const builder = {
          select: (columns: string) => {
            bookingSelects.push(columns);
            return builder;
          },
          eq: () => builder,
          then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: bookingRows, error: null }),
        };
        return builder;
      },
    },
  },
});

const { GET } = await import("./route.ts");

const ROUTE_ID = "11111111-1111-1111-1111-111111111111";
const req = (query: string) => new Request(`https://example.com/api/routes/availability?${query}`) as unknown as Parameters<typeof GET>[0];

test.beforeEach(() => {
  routeRow = { id: ROUTE_ID, status: "active", capacity: null };
  departureRow = null;
  bookingRows = [];
  settingsRow = { max_seats: 14 };
  rateLimited = false;
  bookingSelects = [];
  officeRows = [];
});

test("rejects a bad routeId or date with 400", async () => {
  assert.equal((await GET(req("routeId=nope&travelDate=2027-01-10"))).status, 400);
  assert.equal((await GET(req(`routeId=${ROUTE_ID}&travelDate=10/01/2027`))).status, 400);
});

test("returns 429 when rate limited", async () => {
  rateLimited = true;
  assert.equal((await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).status, 429);
});

test("an inactive or missing route is 404", async () => {
  routeRow = { id: ROUTE_ID, status: "inactive", capacity: 20 };
  assert.equal((await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).status, 404);
});

test("no departure yet: full default capacity", async () => {
  const body = await (await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).json();
  assert.deepEqual({ capacity: body.capacity, seatsLeft: body.seatsLeft, available: body.available }, { capacity: 14, seatsLeft: 14, available: true });
});

test("published departure: counts only seats still held, and returns no passenger details", async () => {
  departureRow = { id: "dep-1", capacity: 10, status: "published" };
  bookingRows = [
    { seats: 3, status: "Confirmed", booking_fee_status: "paid", booking_expires_at: null },
    { seats: 2, status: "Cancelled", booking_fee_status: "unpaid", booking_expires_at: null },
    { seats: 4, status: "Booked", booking_fee_status: "unpaid", booking_expires_at: "2020-01-01T00:00:00Z" },
  ];
  const res = await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`));
  const body = await res.json();
  assert.equal(body.seatsLeft, 7);
  assert.equal(body.available, true);
  assert.doesNotMatch(bookingSelects.join(" "), /name|phone|email/);
  assert.equal(Object.keys(body).sort().join(","), "available,capacity,seatsLeft,success");
});

test("a full or unpublished departure is unavailable", async () => {
  departureRow = { id: "dep-1", capacity: 2, status: "published" };
  bookingRows = [{ seats: 2, status: "Confirmed", booking_fee_status: "paid", booking_expires_at: null }];
  let body = await (await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).json();
  assert.equal(body.seatsLeft, 0);
  assert.equal(body.available, false);

  departureRow = { id: "dep-1", capacity: 20, status: "draft" };
  body = await (await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).json();
  assert.equal(body.available, false);
});

test("seats sold or kept at the bus company's office are not free online", async () => {
  departureRow = { id: "dep-1", capacity: 10, status: "published" };
  bookingRows = [{ seats: 3, status: "Confirmed", booking_fee_status: "paid", booking_expires_at: null }];
  officeRows = [{ departure_id: "dep-1", kind: "sold" }, { departure_id: "dep-1", kind: "kept" }];
  assert.equal((await (await GET(req(`routeId=${ROUTE_ID}&travelDate=2027-01-10`))).json()).seatsLeft, 5);
});
