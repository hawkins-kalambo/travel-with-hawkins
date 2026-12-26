// Which page visits we count, and what the counter is allowed to see.

// Pages behind a sign-in, and links that work like a password (tickets,
// ratings, one person's booking).
const PRIVATE = /^\/(admin|ambassador|operator|customer|auth|t|rate|communication|login|reset-password|update-password)(\/|$)/;

/**
 * The address to count, or null for a private page. Search details, booking
 * IDs and phone numbers sit after the "?", so only campaign tags are kept.
 */
export function countablePage(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (PRIVATE.test(url.pathname)) return null;
  const kept = [...url.searchParams].filter(([key]) => /^utm_(source|medium|campaign)$/.test(key));
  url.search = new URLSearchParams(kept).toString();
  url.hash = "";
  return url.toString();
}
