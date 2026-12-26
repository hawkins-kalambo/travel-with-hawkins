// When ambassadors are paid, and what a booking may pay them. No database.
// The team sets the pay day in Admin; it is kept in settings.referral_program.pay.
// Tested in ambassadorPay.test.ts.

export const PAY_EVERY = [7, 14, 28] as const;
export type PayPlan = {
  everyDays: (typeof PAY_EVERY)[number];
  /** One pay day, YYYY-MM-DD. The others are counted from it. */
  firstDay: string | null;
  /** How the money is sent, in the team's own words. */
  how: string | null;
};
/** Ambassadors are paid every fortnight until the team changes it. */
export const DEFAULT_PAY: PayPlan = { everyDays: 14, firstDay: null, how: null };

const DAY = 86_400_000;
const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export function readPayPlan(value: unknown): PayPlan {
  const pay = (value ?? {}) as Record<string, unknown>;
  const every = PAY_EVERY.find((days) => days === Number(pay.everyDays));
  const how = typeof pay.how === "string" ? pay.how.trim().slice(0, 60) : "";
  return { everyDays: every ?? DEFAULT_PAY.everyDays, firstDay: isDay(pay.firstDay) ? pay.firstDay : null, how: how || null };
}

/** The next pay day from today, today included. Null until the team has chosen one. */
export function nextPayDay(plan: PayPlan, today: string): string | null {
  if (!plan.firstDay) return null;
  const gap = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${plan.firstDay}T00:00:00Z`)) / DAY);
  const ahead = gap <= 0 ? 0 : Math.ceil(gap / plan.everyDays) * plan.everyDays;
  return new Date(Date.parse(`${plan.firstDay}T00:00:00Z`) + ahead * DAY).toISOString().slice(0, 10);
}

export const everyWords = (plan: PayPlan) => (plan.everyDays === 7 ? "every week" : plan.everyDays === 14 ? "every two weeks" : "every four weeks");

/** "Every two weeks, by Airtel Money." */
export const payWords = (plan: PayPlan) => `${everyWords(plan).replace(/^e/, "E")}${plan.how ? `, by ${plan.how}` : ""}.`;

export type Rate = { type: "fixed" | "percentage"; amount: number };

/** Checks a rate against the cheapest fare it will be used on. Returns what is wrong, or null. */
export function rateProblem(rate: { type: unknown; amount: unknown }, lowestFare: number): string | null {
  if (rate.type !== "fixed" && rate.type !== "percentage") return "Choose an amount or a part of the fare.";
  const amount = Number(rate.amount);
  if (rate.amount === "" || rate.amount === null || !Number.isInteger(amount) || amount < 0) return "Write a whole number, 0 or more.";
  if (rate.type === "percentage" && amount > 50) return "Use 50% or less.";
  if (rate.type === "fixed" && lowestFare > 0 && amount > lowestFare) return "This is more than the fare.";
  return null;
}
