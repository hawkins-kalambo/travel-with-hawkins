import assert from "node:assert/strict";
import test from "node:test";
import { splitChatLinks } from "./chatLinks.ts";

test("site addresses become links to the page", () => {
  assert.deepEqual(splitChatLinks("Hire a car: travelwithhawkins.com/car-hire. Thanks"), [
    { kind: "text", text: "Hire a car: " },
    { kind: "link", text: "travelwithhawkins.com/car-hire", path: "/car-hire" },
    { kind: "text", text: ". Thanks" },
  ]);
  assert.deepEqual(splitChatLinks("https://www.travelwithhawkins.com/operator/register"), [
    { kind: "link", text: "https://www.travelwithhawkins.com/operator/register", path: "/operator/register" },
  ]);
});

test("other websites stay plain text", () => {
  assert.deepEqual(splitChatLinks("see evil.example.com/travelwithhawkins"), [{ kind: "text", text: "see evil.example.com/travelwithhawkins" }]);
  assert.deepEqual(splitChatLinks("no links here"), [{ kind: "text", text: "no links here" }]);
});
