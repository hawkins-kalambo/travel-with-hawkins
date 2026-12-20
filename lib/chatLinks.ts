// Splits a chat message into text and links to our own site, so answers like
// "see travelwithhawkins.com/car-hire" can be tapped. Only this site's
// addresses become links; anything else stays plain text.

export type ChatPart = { kind: "text"; text: string } | { kind: "link"; text: string; path: string };

const SITE_LINK = /(?:https?:\/\/)?(?:www\.)?travelwithhawkins\.com(\/[A-Za-z0-9\-/]*)?/g;

export function splitChatLinks(body: string): ChatPart[] {
  const parts: ChatPart[] = [];
  let last = 0;
  for (const match of body.matchAll(SITE_LINK)) {
    const start = match.index ?? 0;
    if (start > last) parts.push({ kind: "text", text: body.slice(last, start) });
    const path = (match[1] || "/").replace(/\/+$/, "") || "/";
    parts.push({ kind: "link", text: match[0], path });
    last = start + match[0].length;
  }
  if (last < body.length) parts.push({ kind: "text", text: body.slice(last) });
  return parts;
}
