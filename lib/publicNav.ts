// Which pages show the shared public header and footer, and which header
// link is highlighted for the current page. Kept free of React so it can be
// unit tested.

// The public, customer-facing pages. Admin, operator, customer-account and
// ambassador-account areas keep their own shells, so this is an allowlist:
// a new public page has to be added on purpose.
export const PUBLIC_PREFIXES = [
  "/trips",
  "/car-hire",
  "/airport-taxi",
  "/tours",
  "/book",
  "/routes",
  "/visit-malawi",
  "/about",
  "/contact",
  "/help",
  "/terms",
  "/privacy",
  "/refunds",
  "/payment",
  "/rate",
  "/request",
  "/apply",
  "/ambassador/apply",
] as const;

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_PREFIXES.some((prefix) => underPrefix(pathname, prefix));
}

// A header link is active only when the current path sits under one of the
// paths it lists. Hash links ("/#car-hire") list none on purpose: every one
// of them points at "/", which is how the old menu highlighted five items at
// once on the home page.
export function isActiveLink(pathname: string, match: readonly string[]): boolean {
  return match.some((base) => underPrefix(pathname, base));
}
