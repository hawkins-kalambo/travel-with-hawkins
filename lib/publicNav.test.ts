import assert from "node:assert/strict";
import test from "node:test";
import { isActiveLink, isPublicPath } from "./publicNav.ts";

test("public pages get the shared header and footer", () => {
  for (const path of ["/", "/trips", "/car-hire", "/airport-taxi", "/tours", "/book", "/routes", "/visit-malawi", "/visit-malawi/book/abc", "/about", "/contact", "/help", "/terms", "/privacy", "/refunds", "/payment", "/payment/return", "/apply", "/ambassador/apply"]) {
    assert.equal(isPublicPath(path), true, path);
  }
});

test("admin, operator and account areas keep their own shells", () => {
  for (const path of ["/admin", "/admin/trips", "/operator/dashboard", "/customer/dashboard", "/customer/login", "/ambassador/dashboard", "/ambassador/login", "/login", "/communication"]) {
    assert.equal(isPublicPath(path), false, path);
  }
});

test("a prefix only matches whole path segments", () => {
  assert.equal(isPublicPath("/tripsearch"), false);
  assert.equal(isPublicPath("/payments-admin"), false);
});

test("hash links never highlight on the home page", () => {
  assert.equal(isActiveLink("/", []), false);
});

test("Bus tickets is active on trips, book and routes pages", () => {
  const busMatch = ["/trips", "/book", "/routes"];
  assert.equal(isActiveLink("/trips", busMatch), true);
  assert.equal(isActiveLink("/book", busMatch), true);
  assert.equal(isActiveLink("/routes", busMatch), true);
  assert.equal(isActiveLink("/", busMatch), false);
  assert.equal(isActiveLink("/visit-malawi", busMatch), false);
});

test("My bookings is active under /customer for account holders", () => {
  assert.equal(isActiveLink("/customer/dashboard", ["/customer"]), true);
  assert.equal(isActiveLink("/customers", ["/customer"]), false);
});

test("the service pages highlight their own header link", () => {
  assert.equal(isActiveLink("/car-hire", ["/car-hire"]), true);
  assert.equal(isActiveLink("/airport-taxi", ["/airport-taxi", "/visit-malawi"]), true);
  assert.equal(isActiveLink("/visit-malawi/book/abc", ["/airport-taxi", "/visit-malawi"]), true);
  assert.equal(isActiveLink("/tours", ["/tours"]), true);
  assert.equal(isActiveLink("/tours-extra", ["/tours"]), false);
});
