import test from "node:test";
import assert from "node:assert/strict";

import { getOperatorRolePermissions, hasOperatorPermission, normalizeOperatorStaffRole } from "./operatorPermissions.ts";

test("normalizeOperatorStaffRole recognizes every staff role, case/whitespace-insensitively", () => {
  assert.equal(normalizeOperatorStaffRole(" Owner "), "owner");
  assert.equal(normalizeOperatorStaffRole("MANAGER"), "manager");
  assert.equal(normalizeOperatorStaffRole("dispatcher"), "dispatcher");
  assert.equal(normalizeOperatorStaffRole("finance_officer"), "finance_officer");
  assert.equal(normalizeOperatorStaffRole("booking_agent"), "booking_agent");
  assert.equal(normalizeOperatorStaffRole("driver"), "driver");
});

test("normalizeOperatorStaffRole rejects unknown or non-string values", () => {
  assert.equal(normalizeOperatorStaffRole("super_admin"), null);
  assert.equal(normalizeOperatorStaffRole(""), null);
  assert.equal(normalizeOperatorStaffRole(undefined), null);
  assert.equal(normalizeOperatorStaffRole(123), null);
});

test("owner has complete operator control", () => {
  assert.equal(hasOperatorPermission("owner", "manageStaff"), true);
  assert.equal(hasOperatorPermission("owner", "manageFinance"), true);
  assert.equal(hasOperatorPermission("owner", "manageVehicles"), true);
});

test("dispatcher gets trips/manifests but not staff or finance (Master Plan §4.4)", () => {
  assert.equal(hasOperatorPermission("dispatcher", "manageTrips"), true);
  assert.equal(hasOperatorPermission("dispatcher", "viewManifests"), true);
  assert.equal(hasOperatorPermission("dispatcher", "manageStaff"), false);
  assert.equal(hasOperatorPermission("dispatcher", "manageFinance"), false);
});

test("finance_officer is scoped to payments only, not fleet or staff", () => {
  assert.equal(hasOperatorPermission("finance_officer", "manageFinance"), true);
  assert.equal(hasOperatorPermission("finance_officer", "manageVehicles"), false);
  assert.equal(hasOperatorPermission("finance_officer", "manageStaff"), false);
  assert.equal(hasOperatorPermission("finance_officer", "manageBookings"), false);
});

test("booking_agent can manage bookings but nothing about the fleet", () => {
  assert.equal(hasOperatorPermission("booking_agent", "manageBookings"), true);
  assert.equal(hasOperatorPermission("booking_agent", "manageVehicles"), false);
  assert.equal(hasOperatorPermission("booking_agent", "manageTrips"), false);
});

test("driver is limited to their own assigned scope", () => {
  assert.equal(hasOperatorPermission("driver", "viewManifests"), true);
  assert.equal(hasOperatorPermission("driver", "reportIncidents"), true);
  assert.equal(hasOperatorPermission("driver", "manageBookings"), false);
  assert.equal(hasOperatorPermission("driver", "manageVehicles"), false);
});

test("only owner and manager can manage compliance documents", () => {
  assert.equal(hasOperatorPermission("owner", "manageDocuments"), true);
  assert.equal(hasOperatorPermission("manager", "manageDocuments"), true);
  assert.equal(hasOperatorPermission("dispatcher", "manageDocuments"), false);
  assert.equal(hasOperatorPermission("finance_officer", "manageDocuments"), false);
  assert.equal(hasOperatorPermission("booking_agent", "manageDocuments"), false);
  assert.equal(hasOperatorPermission("driver", "manageDocuments"), false);
});

test("an unrecognized role has zero permissions rather than throwing", () => {
  assert.deepEqual(getOperatorRolePermissions("not_a_real_role"), []);
  assert.equal(hasOperatorPermission("not_a_real_role", "viewDashboard"), false);
});

test("viewBookings is granted to owner, manager, dispatcher and booking_agent, not finance_officer or driver", () => {
  assert.equal(hasOperatorPermission("owner", "viewBookings"), true);
  assert.equal(hasOperatorPermission("manager", "viewBookings"), true);
  assert.equal(hasOperatorPermission("dispatcher", "viewBookings"), true);
  assert.equal(hasOperatorPermission("booking_agent", "viewBookings"), true);
  assert.equal(hasOperatorPermission("finance_officer", "viewBookings"), false);
  assert.equal(hasOperatorPermission("driver", "viewBookings"), false);
});

test("every staff role can view the dashboard and manage their own profile", () => {
  for (const role of ["owner", "manager", "dispatcher", "finance_officer", "booking_agent", "driver"]) {
    assert.equal(hasOperatorPermission(role, "viewDashboard"), true, `${role} should see the dashboard`);
    assert.equal(hasOperatorPermission(role, "manageOwnProfile"), true, `${role} should manage their own profile`);
  }
});

// D16: the first operator WRITE action on bookings (Boarding/Departed/
// Arrived). Deliberately not granted to driver yet — drivers can't open the
// manifest (it's gated by viewBookings), so granting it would need a
// separate decision about driver manifest access.
test("manageBoarding is granted to owner, manager and dispatcher only", () => {
  assert.equal(hasOperatorPermission("owner", "manageBoarding"), true);
  assert.equal(hasOperatorPermission("manager", "manageBoarding"), true);
  assert.equal(hasOperatorPermission("dispatcher", "manageBoarding"), true);
  assert.equal(hasOperatorPermission("booking_agent", "manageBoarding"), false);
  assert.equal(hasOperatorPermission("finance_officer", "manageBoarding"), false);
  assert.equal(hasOperatorPermission("driver", "manageBoarding"), false);
});

// D17: cancelling has money consequences (refunds owed), so it is limited to
// owner and manager.
test("cancelBookings is granted to owner and manager only", () => {
  assert.equal(hasOperatorPermission("owner", "cancelBookings"), true);
  assert.equal(hasOperatorPermission("manager", "cancelBookings"), true);
  assert.equal(hasOperatorPermission("dispatcher", "cancelBookings"), false);
  assert.equal(hasOperatorPermission("booking_agent", "cancelBookings"), false);
  assert.equal(hasOperatorPermission("finance_officer", "cancelBookings"), false);
  assert.equal(hasOperatorPermission("driver", "cancelBookings"), false);
});
