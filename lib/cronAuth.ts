import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

function same(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Is this call from a scheduler? Vercel Cron sends CRON_SECRET as a bearer
 * token; Supabase's scheduler (pg_cron) sends its own token for the named job,
 * checked inside the database so the app never reads it
 * (db/migrations/2026_12_21d_payment_reminders.sql).
 */
export async function isSchedulerCall(request: NextRequest, jobName: string): Promise<boolean> {
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret && bearer && same(bearer, cronSecret)) return true;

  const token = request.headers.get("x-scheduler-token")?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) return false;
  const { data, error } = await supabaseAdmin.rpc("scheduler_token_matches", { p_name: jobName, p_token: token });
  return !error && data === true;
}
