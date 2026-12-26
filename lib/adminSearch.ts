// The search box in the admin portal. No database. Tested in adminNav.test.ts.

/**
 * What was typed as a database pattern, or null when it is too short. Letters
 * that mean something in a filter are taken out, so nobody can add their own.
 * Phone numbers are matched by their last digits: people write 0991..., and we
 * keep +265991...
 */
export function searchPattern(typed: string | null | undefined): string | null {
  const text = (typed ?? "").trim().slice(0, 60);
  const digits = text.replace(/\D/g, "");
  if (/^[+\d][\d\s()-]*$/.test(text)) return digits.length < 3 ? null : `%${digits.replace(/^(265|0)(?=\d{3})/, "")}%`;
  const clean = text.replace(/[^\p{L}\p{N}\s@._'-]/gu, " ").replace(/[_%]/g, " ").replace(/\s+/g, " ").trim();
  // A dot splits a filter, and a space is safe: "" quotes keep the value whole.
  return clean.length < 2 ? null : `"%${clean}%"`;
}
