import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

// GET /api/routes/between — every bus that sells the journey, including
// longer routes that stop at both places.

let db: FakeDb;
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });

const { GET } = await import("./route.ts");
const find = async (from: string, to: string) => {
  const res = await GET(new Request(`https://example.com/api/routes/between?${new URLSearchParams({ from, to })}`) as never);
  return { status: res.status, routes: (await res.json()).routes as { id: string; fare: number; segment: Record<string, unknown> | null }[] };
};

const route = (id: string, from: string, to: string, fare: number, operator_id = "op-1", status = "active") => ({ id, origin_district: from, destination_district: to, fare, status, operator_id, arrival_minutes: 330 });
const stop = (route_id: string, position: number, place: string, minutes: number, fare: number | null) => ({ id: `${route_id}-${position}`, route_id, position, label: place, place, minutes_after_start: minutes, fare_from_start: fare });

test.beforeEach(() => {
  db = createFakeDb({
    operators: [{ id: "op-1", display_name: "Alpha", status: "active" }, { id: "op-2", display_name: "Paused", status: "paused" }],
    routes: [
      route("long", "Mzuzu City", "Lilongwe", 45000),
      route("direct", "Jenda", "Kasungu", 12000),
      route("draft", "Jenda", "Kasungu", 9000, "op-1", "inactive"),
      route("paused", "Jenda", "Kasungu", 8000, "op-2"),
    ],
    route_stops: [stop("long", 1, "Mzuzu City", 0, null), stop("long", 2, "Jenda", 130, 15000), stop("long", 3, "Kasungu", 200, 25000), stop("long", 4, "Mponela", 270, null)],
  });
});

test("finds the direct bus and the longer one that stops at both places", async () => {
  const { routes } = await find("Jenda", "Kasungu");
  assert.deepEqual(routes.map((r) => [r.id, r.fare]), [["direct", 12000], ["long", 10000]]);
  assert.equal(routes[0].segment, null);
  assert.deepEqual(routes[1].segment, { boardingStopId: "long-2", boardingLabel: "Jenda", dropoffStopId: "long-3", routeFrom: "Mzuzu City", routeTo: "Lilongwe" });
});

test("from the start to a stop, from a stop to the end, and the whole way", async () => {
  assert.equal((await find("Mzuzu City", "Kasungu")).routes[0].fare, 25000);
  assert.equal((await find("Kasungu", "Lilongwe")).routes[0].fare, 20000);
  const whole = (await find("Mzuzu City", "Lilongwe")).routes[0];
  assert.equal(whole.fare, 45000);
  assert.equal(whole.segment, null);
});

test("never the wrong way, never at a stop without a price, never an unknown place", async () => {
  assert.equal((await find("Kasungu", "Jenda")).routes.length, 0);
  assert.equal((await find("Jenda", "Mponela")).routes.length, 0);
  assert.equal((await find("Jenda", "Nowhere")).status, 400);
  assert.equal((await find("Jenda", "Jenda")).status, 400);
});
