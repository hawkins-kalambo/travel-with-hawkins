import assert from "node:assert/strict";
import test from "node:test";
import { answerFromApprovedKnowledge, WEBSITE_CHAT_FACTS } from "./knowledge.ts";
import { CHAT_CASES } from "./knowledge.cases.ts";

// Every question in knowledge.cases.ts must get the right kind of reply, with
// the facts it needs and none of the outdated claims.
for (const c of CHAT_CASES) {
  test(`chat: "${c.q}"`, () => {
    const answer = answerFromApprovedKnowledge(c.q);
    assert.equal(answer.outcome, c.outcome ?? "answered");
    const text = answer.outcome === "answered" ? answer.text.toLowerCase() : "";
    for (const must of c.has ?? []) assert.ok(text.includes(must.toLowerCase()), `missing "${must}" in: ${text}`);
    for (const never of c.not ?? []) assert.ok(!text.includes(never.toLowerCase()), `should not say "${never}": ${text}`);
  });
}

test("the AI fallback facts describe the website, not the WhatsApp menu", () => {
  const facts = WEBSITE_CHAT_FACTS.join(" ").toLowerCase();
  for (const must of ["per seat", "48 hours", "airtel money", "car-hire", "airport-taxi", "tours", "0886 470 843"]) assert.ok(facts.includes(must), must);
  assert.ok(!facts.includes("make a booking"), "WhatsApp menu wording");
});
