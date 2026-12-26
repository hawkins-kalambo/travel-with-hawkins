// The Board of Advisors portal: names, dates and rules shared by the pages
// and the server. Pure functions only.

/** Bookings made before this day are never counted. Decided by the founders on 26 Dec 2026: earlier ones were mostly tests. */
export const BOARD_COUNTS_FROM = "2027-01-01";

export const BOARD_AREAS = {
  bookings: "Bookings",
  money: "Money",
  companies: "Bus companies",
  service: "Customer service",
  ambassadors: "Ambassadors",
  other: "Something else",
} as const;
export type BoardArea = keyof typeof BOARD_AREAS;
export const isBoardArea = (value: unknown): value is BoardArea => typeof value === "string" && Object.hasOwn(BOARD_AREAS, value);

export const CHOICES = { for: "For", against: "Against", abstain: "I cannot vote" } as const;
export type Choice = keyof typeof CHOICES;
export const isChoice = (value: unknown): value is Choice => typeof value === "string" && Object.hasOwn(CHOICES, value);

export const DECISIONS = { yes: "Agreed", no: "Not going ahead", later: "Decide later" } as const;
export type Decision = keyof typeof DECISIONS;
export const isDecision = (value: unknown): value is Decision => typeof value === "string" && Object.hasOwn(DECISIONS, value);

// Malawi is UTC+2 all year.
const OFFSET = 2 * 3600_000;
export const malawiDay = (time: number | string): string => new Date((typeof time === "string" ? Date.parse(time) : time) + OFFSET).toISOString().slice(0, 10);
export const boardHasStarted = (now: number): boolean => malawiDay(now) >= BOARD_COUNTS_FROM;

const inMalawi = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Blantyre", ...options });
export const shortDay = (iso: string) => inMalawi(iso, { weekday: "short", day: "numeric", month: "short" });
export const fullDay = (iso: string) => inMalawi(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const clock = (iso: string) => inMalawi(iso, { hour: "2-digit", minute: "2-digit" });

/** "2027-01" and friends. */
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}
export const isMonth = (value: unknown): value is string => typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
export function monthName(month: string, style: "short" | "long" = "long"): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: style, timeZone: "UTC" });
}

export type Tally = { for: number; against: number; abstain: number };
export function tally(ballots: { choice: string }[]): Tally {
  const count = (choice: Choice) => ballots.filter((ballot) => ballot.choice === choice).length;
  return { for: count("for"), against: count("against"), abstain: count("abstain") };
}

/** An advisor sees the result once they have voted, or once the vote has closed. */
export const canSeeResult = (vote: { closesAt: string }, voted: boolean, now: number) => voted || Date.parse(vote.closesAt) <= now;

export type AgendaItem = { time: string; item: string; who: string };
export type AgreedItem = { text: string; owner: string; done: boolean };

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
export function readAgenda(value: unknown): AgendaItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 20)
    .map((row) => ({ time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(row?.time)) ? String(row.time) : "", item: text(row?.item, 160), who: text(row?.who, 80) }))
    .filter((row) => row.item);
}
export function readAgreed(value: unknown): AgreedItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 30)
    .map((row) => ({ text: text(row?.text, 300), owner: text(row?.owner, 80), done: row?.done === true }))
    .filter((row) => row.text);
}

export type BoardAdvice = { id: string; from: string; mine: boolean; area: BoardArea; body: string; status: "sent" | "replied" | "done"; reply: string | null; repliedBy: string | null; createdAt: string };
export type BoardVote = {
  id: string; question: string; gain: string | null; cost: string | null; risk: string | null; closesAt: string; open: boolean;
  myChoice: Choice | null; myReason: string | null; votedCount: number; advisorCount: number; result: Tally | null;
  decision: Decision | null; decisionNote: string | null; decidedAt: string | null;
};
export type BoardMeeting = { id: string; title: string; startsAt: string; endsAt: string; place: string | null; agenda: AgendaItem[]; agreed: AgreedItem[]; cancelled: boolean; myReply: boolean | null; comingCount: number };
export type BoardPaper = { id: string; title: string; meetingId: string | null; voteId: string | null; createdAt: string; read: boolean };
export type BoardUpdate = { body: string; author: string; createdAt: string; planSteps: string[]; planAt: number };
export type BoardAdvisor = { id: string; name: string; isChair: boolean; needsPromise: boolean };
export type BoardData = { advisor: BoardAdvisor; advisorCount: number; update: BoardUpdate | null; advice: BoardAdvice[]; votes: BoardVote[]; meetings: BoardMeeting[]; papers: BoardPaper[]; /** The newest monthly report, until this advisor has opened it. */ newReport: { month: string; sentAt: string } | null };
