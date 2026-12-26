/**
 * Admin addresses that someone who looks after one university, or who can only
 * look, may reach. The gate (proxy.ts) only lets the request through; each
 * address then checks the assignment and limits the rows itself with
 * requireUniversityOperationsUser. Never list an address here that does not.
 */
export function isScopedAdminApi(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return ["/api/admin/bookings", "/api/admin/trips"].some((base) => path === base || path.startsWith(`${base}/`)) || path === "/api/admin/search";
}
