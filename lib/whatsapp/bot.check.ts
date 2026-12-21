// Decides whether a bot reply matches a BotCase (shared by the test and scoring).
import type { BotCase } from "./bot.cases.ts";
import type { BotReply } from "./bot.harness.ts";

export function checkBotReply(c: BotCase, r: BotReply): string | null {
  const all = r.texts.join("\n").toLowerCase();
  const bad = (c.not ?? []).find((n) => all.includes(n.toLowerCase()));
  if (bad) return `said "${bad}"`;
  switch (c.expect) {
    case "booking": return r.step === "route_entry" ? null : `expected booking flow, got step=${r.step}`;
    case "bookingId": return /booking id|nambala ya booking|booking yanu/.test(all) && /booking_id/.test(r.step ?? "") ? null : `expected booking ID prompt, got step=${r.step}`;
    case "list": return r.list && !r.handoff ? null : "expected a list";
    case "handoff": return r.handoff ? null : "expected hand-off to a person";
    case "request": {
      if (!r.handoff || !/rq-1234/.test(all)) return "expected the request to be logged for the team";
      const missing = (c.has ?? []).find((h) => !all.includes(h.toLowerCase()));
      return missing ? `missing "${missing}"` : null;
    }
    case "menu": return r.list && (r.step === null || r.step === "menu") && !r.handoff ? null : `expected main menu, got step=${r.step}`;
    case "offerAgent": return !r.handoff && /agent|team member|person|munthu/.test(all) && !/airtel|per seat/.test(all) ? null : "expected an offer of a person";
    case "refuse": return !r.handoff && /only help|can only|zokha/.test(all) ? null : "expected a polite refusal";
    case "answer": {
      if (r.handoff) return "handed off instead of answering";
      if (r.step && r.step !== "question" && r.step !== "menu") return `moved to step=${r.step} instead of answering`;
      const missing = (c.has ?? []).find((h) => !all.includes(h.toLowerCase()));
      return missing ? `missing "${missing}"` : null;
    }
  }
}
