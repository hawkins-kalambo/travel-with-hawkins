// A full page load (not Next's client-side router) to an internal page.
//
// Used only right after signing in or out: the browser's Supabase client must
// re-initialise from the session cookie the login route just set (or cleared).
// Client-side navigation keeps the stale pre-login session in memory, which is
// the bug the login pages hit before. Everything else should use
// useRouter().push() or <Link>.
export function fullPageNavigate(path: string): void {
  window.location.assign(path);
}
