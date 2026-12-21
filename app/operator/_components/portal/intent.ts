// A one-off "open this when the page loads" note between portal tabs, so a
// setup step's button can open the new-route form or a bus's seat layout,
// not just the tab. Kept in sessionStorage and read once.

export type PortalIntent = "new-route" | "seat-layout";
const KEY = "twh-portal-intent";

export function setPortalIntent(intent: PortalIntent) {
  try {
    sessionStorage.setItem(KEY, intent);
  } catch {}
}

/** True (once) if the given intent was set. */
export function takePortalIntent(intent: PortalIntent): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== intent) return false;
    sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
