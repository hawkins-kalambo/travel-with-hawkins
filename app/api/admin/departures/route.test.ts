import assert from "node:assert/strict";
import test, { mock } from "node:test";

// E8: GET /api/admin/departures — real capacity for the admin Trips gauge.

let authResult: unknown;
let rows: Record<string, unknown>[] = [];

mock.module("@/lib/universityAdminAuth", { exports: { requireUniversityOperationsUser: async () => authResult } });
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: () => {
        const builder = {
          select: () => builder,
          in: () => builder,
          then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: rows, error: null }),
        };
        return builder;
      },
    },
  },
});

const { GET } = await import("./route.ts");
const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const req = (ids: string) => new Request(`https://example.com/api/admin/departures?ids=${ids}`) as unknown as Parameters<typeof GET>[0];

test.beforeEach(() => {
  rows = [
    { id: A, capacity: 30, status: "published", travel_date: "2027-01-10", departure_time: null, route: { university_id: "uni-mine" } },
    { id: B, capacity: 60, status: "published", travel_date: "2027-01-10", departure_time: null, route: { university_id: "uni-other" } },
  ];
});

test("401 when not authenticated", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  assert.equal((await GET(req(A))).status, 401);
});

test("a global admin gets every requested departure's capacity", async () => {
  authResult = { authorized: true, isGlobal: true, universityIds: [] };
  const body = await (await GET(req(`${A},${B}`))).json();
  assert.deepEqual(body.departures.map((d: { capacity: number }) => d.capacity).sort(), [30, 60]);
});

test("a scoped university admin only gets departures on their own universities' routes", async () => {
  authResult = { authorized: true, isGlobal: false, universityIds: ["uni-mine"] };
  const body = await (await GET(req(`${A},${B}`))).json();
  assert.deepEqual(body.departures.map((d: { id: string }) => d.id), [A]);
});

test("invalid ids are ignored", async () => {
  authResult = { authorized: true, isGlobal: true, universityIds: [] };
  const body = await (await GET(req("not-an-id"))).json();
  assert.deepEqual(body.departures, []);
});
