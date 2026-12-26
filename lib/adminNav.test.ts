import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { activeLink, adminNav, findPages, waitingFor } from "./adminNav.ts";
import { searchPattern } from "./adminSearch.ts";

const links = (role: string) => adminNav(role).flatMap((group) => group.links.map((link) => link.href));

test("every link opens a page that exists, once", () => {
  for (const role of ["super_admin", "university_admin", "viewer"]) {
    const all = links(role);
    assert.equal(new Set(all).size, all.length);
    for (const href of all) assert.ok(existsSync(`app/admin/(sub)${href.replace("/admin", "")}/page.tsx`), href);
  }
});

test("only super admins see Team and roles; others see only what they may open", () => {
  assert.ok(links("super_admin").includes("/admin/users"));
  assert.ok(!links("admin").includes("/admin/users"));
  assert.ok(!links("university_admin").includes("/admin/settings"));
  assert.deepEqual(links("viewer"), ["/admin", "/admin/bookings", "/admin/trips"]);
});

test("the menu shows the page you are on", () => {
  const menu = adminNav("super_admin");
  assert.equal(activeLink(menu, "/admin"), "/admin");
  assert.equal(activeLink(menu, "/admin/bookings/TWH-1"), "/admin/bookings");
  assert.equal(activeLink(menu, "/admin/business-configuration/universities"), "/admin/settings");
  assert.equal(activeLink(menu, "/admin/operator-messages"), "/admin/operator-messages");
});

test("counts of waiting work add up", () => {
  const companies = adminNav("super_admin").flatMap((group) => group.links).find((link) => link.href === "/admin/operators")!;
  assert.equal(waitingFor(companies, { drivers: 2, documents: 1, whatsapp: 9 }), 3);
});

test("pages are found by name or by another word for them", () => {
  const menu = adminNav("super_admin");
  assert.equal(findPages(menu, "refund")[0].href, "/admin/bookings");
  assert.equal(findPages(menu, "pay day")[0].href, "/admin/commission-rates");
  assert.deepEqual(findPages(menu, "b"), []);
});

test("a search can't add its own filter, and phone numbers match however they are written", () => {
  assert.equal(searchPattern("0991 234 567"), "%991234567%");
  assert.equal(searchPattern("+265 991 234 567"), "%991234567%");
  assert.equal(searchPattern("TWH-AB12"), "\"%TWH-AB12%\"");
  assert.equal(searchPattern('a",id.gt.0,(x)%'), '"%a id.gt.0 x%"');
  assert.equal(searchPattern("a"), null);
  assert.equal(searchPattern("09"), null);
});
