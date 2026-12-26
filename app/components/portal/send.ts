import { authFetch } from "@/lib/auth";

export type Sent = { ok: true; result: Record<string, unknown> } | { ok: false; error: string };

/** Sends a change to the server and always comes back with a clear answer. */
export async function send(url: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<Sent> {
  try {
    const response = await authFetch(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = (await response.json()) as Record<string, unknown>;
    return result.success ? { ok: true, result } : { ok: false, error: String(result.error || "That did not work. Try again.") };
  } catch {
    return { ok: false, error: "We could not reach the server. Check your connection." };
  }
}
