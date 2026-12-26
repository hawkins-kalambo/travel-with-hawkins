import assert from "node:assert/strict";
import test from "node:test";
import { REFUND_WORKING_DAYS } from "./bookingPolicy.ts";
import { HELP_TOPICS, helpAnswers, searchHelp } from "./helpAnswers.ts";
import { TOUR_PLACES, tourPlaceFor } from "./tourPlaces.ts";

const first = (query: string) => searchHelp(query)[0]?.id;

test("every answer has its own link, a real topic and something to say", () => {
  assert.equal(new Set(helpAnswers.map((a) => a.id)).size, helpAnswers.length);
  for (const answer of helpAnswers) {
    assert.ok(answer.topic in HELP_TOPICS, answer.id);
    assert.ok(answer.a.length > 0 && answer.a.every(Boolean), answer.id);
  }
  for (const topic of Object.keys(HELP_TOPICS)) assert.ok(helpAnswers.some((a) => a.topic === topic), topic);
});

test("search finds the right answer for the words people use", () => {
  assert.equal(first("refund"), "refund");
  assert.equal(first("I want my money back"), "refund");
  assert.equal(first("can I pay with mpamba"), "pay-how");
  assert.equal(first("luggage"), "luggage");
  assert.equal(first("katundu"), "luggage");
  assert.equal(first("lost my ticket"), "ticket");
  assert.equal(first("self drive"), "car-driver");
  assert.equal(first("my flight is delayed"), "late-flight");
  assert.equal(first("scam"), "really-you");
  assert.deepEqual(searchHelp("zzzz"), []);
  assert.deepEqual(searchHelp("how do I"), []);
});

test("refund answers use the agreed policy", () => {
  assert.match(helpAnswers.find((a) => a.id === "refund")!.a.join(" "), new RegExp(`${REFUND_WORKING_DAYS} working days`));
});

test("a typed place gets its own picture", () => {
  assert.equal(TOUR_PLACES.length, 8);
  assert.equal(tourPlaceFor("Mount Mulanje for 2 days")?.code, "mulanje-mountain");
  assert.equal(tourPlaceFor("liwonde")?.near, "Machinga");
  assert.equal(tourPlaceFor("Likoma"), null);
});

test("nothing promises what differs from one operator to the next", () => {
  const all = helpAnswers.map((a) => [a.q, ...a.a].join(" ")).join(" ");
  assert.doesNotMatch(all, /\bsign (with|showing)|name on a sign|always waits?/i);
  assert.equal(first("where do I meet the driver at the airport"), "find-driver");
});
