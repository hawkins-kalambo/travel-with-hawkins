import assert from "node:assert/strict";
import test from "node:test";
import { setupBotHarness } from "./bot.harness.ts";
import { BOT_CASES } from "./bot.cases.ts";
import { checkBotReply } from "./bot.check.ts";

// Every message in bot.cases.ts, sent through the real WhatsApp processor
// with the AI off, must get the right kind of reply (answer, booking flow,
// booking-ID prompt, hand-off, menu, offer of a person or a polite refusal).
const ask = await setupBotHarness();

for (const c of BOT_CASES) {
  test(`whatsapp: "${c.q}"`, async () => {
    const reply = await ask(c.q, { language: c.language, step: c.step });
    const problem = checkBotReply(c, reply);
    assert.equal(problem, null, `${problem} — bot said: ${reply.texts.join(" / ")}`);
  });
}
