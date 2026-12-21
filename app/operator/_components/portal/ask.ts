import type { Subject } from "./MessageThread";

// "Ask about this": any part of the portal can open Messages with a message
// already linked to a route, bus, trip or booking. The portal page listens.
export const ASK_EVENT = "twh:ask";

export function askAbout(subject: Subject) {
  window.dispatchEvent(new CustomEvent<Subject>(ASK_EVENT, { detail: subject }));
}

export const askButtonClass = "text-sm font-semibold text-navy underline-offset-2 hover:underline";
