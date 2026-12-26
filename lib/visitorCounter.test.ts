import assert from "node:assert/strict";
import test from "node:test";
import { countablePage } from "./visitorCounter.ts";

const site = "https://www.travelwithhawkins.com";

test("booking IDs, phones and searches are never counted", () => {
  assert.equal(countablePage(`${site}/payment?bookingId=TWH-1&contact=0991234567#top`), `${site}/payment`);
  assert.equal(countablePage(`${site}/trips?from=Jenda&to=Kasungu&utm_source=facebook`), `${site}/trips?utm_source=facebook`);
});

test("tickets, ratings and signed-in pages are left out", () => {
  for (const path of ["/t/AbCdEfGh1234", "/rate/xyz", "/customer/bookings/TWH-1", "/operator", "/admin/bookings", "/login"]) {
    assert.equal(countablePage(site + path), null, path);
  }
  assert.equal(countablePage(`${site}/trips`), `${site}/trips`);
  assert.equal(countablePage(`${site}/tours`), `${site}/tours`, "only whole names match");
  assert.equal(countablePage("not a url"), null);
});
