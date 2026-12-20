import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { readFileSync } from "node:fs";

// The live admin knowledge entries (20 Dec 2026), answers left out: matching
// only reads topic, keywords and example questions.
const rows = JSON.parse(readFileSync(new URL("./knowledgeStore.live.fixture.json", import.meta.url), "utf8"))
  .map((r: Record<string, unknown>) => ({ ...r, approved_answer: `answer:${r.topic}` }));

function builder() {
  const chain: Record<string, unknown> = {
    select() { return chain; }, eq() { return chain; }, in() { return chain; }, order() { return chain; },
    limit() { return Promise.resolve({ data: rows, error: null }); },
  };
  return chain;
}
mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: { from: () => builder(), rpc: async () => ({ data: null, error: { code: "PGRST202" } }) } },
});
mock.module("@/lib/logger", { exports: { logWarn() {}, logError() {}, logInfo() {} } });

const { searchKnowledge } = await import("./knowledgeStore.ts");

// Questions that must reach the named entry.
const HITS: [string, string][] = [
  ["is it safe to pay", "Paying safely"],
  ["how do I pay", "Paying safely"],
  ["how do I book", "How to make a booking"],
  ["can I book a seat", "How to make a booking"],
  ["I want to talk to someone", "Talking to a person"],
  ["is the booking fee the fare", "Booking fee vs transport fare"],
  ["how long do I have to pay", "When the booking fee is due"],
  ["payment deadline", "When the booking fee is due"],
  ["do you go to MZUNI", "Student travel"],
  ["there is no bus on my date", "Reserving before a trip is scheduled"],
  ["no trip for that day", "Reserving before a trip is scheduled"],
  ["can I change my travel date", "Changing a booking"],
  ["group booking", "One passenger per booking"],
  ["where do I board", "Pickup point and boarding time"],
  ["pickup point", "Pickup point and boarding time"],
  ["can I cancel", "Cancellations and refunds"],
  ["I want my money back", "Cancellations and refunds"],
  ["where is my receipt", "Receipts"],
  ["how much luggage can I bring", "Luggage"],
  ["can I bring two bags", "Luggage"],
];

// Questions no entry covers: they must not get a stored answer.
const MISSES = [
  "Is there wifi on the bus?",
  "is there a toilet on the bus",
  "does the bus have air conditioning",
  "is there a bus to Mangochi tomorrow",
  "can I eat food on the bus",
  "can I charge my phone on the bus",
  "can I travel with my dog",
];

for (const [question, topic] of HITS) {
  test(`live entry hit: "${question}" -> ${topic}`, async () => {
    const hit = await searchKnowledge(question, "en");
    assert.equal(hit.source, "table", `no stored entry matched "${question}"`);
    assert.equal(hit.source === "table" && hit.topic, topic);
  });
}

for (const question of MISSES) {
  test(`live entry miss: "${question}"`, async () => {
    const hit = await searchKnowledge(question, "en");
    assert.notEqual(hit.source, "table", `"${question}" wrongly got: ${hit.source === "table" ? hit.topic : ""}`);
  });
}
