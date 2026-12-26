import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { isScopedAdminApi } from "./adminApiScope.ts";

test("bookings, trips and search are open to one-university staff, nothing else is", () => {
  for (const path of ["/api/admin/bookings", "/api/admin/bookings/TWH-1", "/api/admin/trips", "/api/admin/trips/abc", "/api/admin/trips/", "/api/admin/search"]) assert.equal(isScopedAdminApi(path), true, path);
  for (const path of ["/api/admin/users", "/api/admin/bookings-export", "/api/admin/searches", "/api/admin/search/all", "/api/admin/ambassador-pay", "/api/admin", "/api/trips"]) assert.equal(isScopedAdminApi(path), false, path);
});

test("every address let through the gate checks the university itself", () => {
  const routes = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder) : []).flatMap((name) => { const file = join(folder, name); return statSync(file).isDirectory() ? routes(file) : name === "route.ts" ? [file] : []; });
  const files = ["bookings", "trips", "search"].flatMap((name) => routes(join("app/api/admin", name)));
  assert.equal(files.length >= 5, true);
  for (const file of files) {
    const code = readFileSync(file, "utf8");
    const handlers = code.match(/export async function (GET|POST|PATCH|PUT|DELETE)/g) ?? [];
    const checks = code.match(/await requireUniversityOperationsUser\(/g) ?? [];
    assert.equal(checks.length >= handlers.length, true, `${file}: ${handlers.length} handlers, ${checks.length} checks`);
  }
});
