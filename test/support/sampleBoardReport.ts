import type { BoardNumbers } from "../../lib/boardNumbers.ts";
import type { BoardReport } from "../../lib/boardReport.ts";

// Made-up numbers for March 2027, to show and test the report's design.
const month = (to: string, v: { booked: number; paid: number; went: number; refunds: number; commission: number; incidents: number; papers: number; ending: number[]; rating: number | null; ratings: number; reply: number; solved: number; open: number; old: number; requests: number; companies: number; brought: number; first: number; roads: [string, number][] }): BoardNumbers => ({
  from: to, to, previous: null, months: [],
  bookings: { bookedSeats: v.booked, paidSeats: v.paid, travelledSeats: v.went, roads: v.roads.map(([road, seats]) => ({ road, seats })) },
  money: { received: v.paid * 5000, refunds: v.refunds, commission: v.commission, left: v.paid * 5000 - v.refunds - v.commission },
  companies: { active: v.companies, buses: 5, busesWithPapers: v.papers, endingSoon: v.ending.map((days) => ({ what: "A bus paper", days })), incidents: v.incidents, incidentsOpen: 0, rating: v.rating, ratings: v.ratings },
  service: { replyMinutes: v.reply, replies: 20, ticketsSolved: v.solved, ticketsOpen: v.open, ticketsOld: v.old, requests: v.requests, requestsWaiting: 0 },
  ambassadors: { active: 4, paidSeats: v.brought, firstTimers: v.first },
});

export const sampleBoardReport: BoardReport = {
  month: "2027-03",
  madeAt: "2027-04-01T04:00:00Z",
  sample: true,
  history: [
    month("2027-01", { booked: 104, paid: 34, went: 31, refunds: 0, commission: 10000, incidents: 1, papers: 3, ending: [], rating: null, ratings: 0, reply: 48, solved: 6, open: 4, old: 2, requests: 2, companies: 1, brought: 4, first: 30, roads: [["Lilongwe and Mzuzu", 34]] }),
    month("2027-02", { booked: 121, paid: 66, went: 61, refunds: 5000, commission: 22500, incidents: 1, papers: 4, ending: [13], rating: 4.4, ratings: 11, reply: 31, solved: 9, open: 3, old: 1, requests: 5, companies: 2, brought: 9, first: 51, roads: [["Lilongwe and Mzuzu", 40], ["Karonga and Mzuzu", 26]] }),
    month("2027-03", { booked: 138, paid: 97, went: 90, refunds: 15000, commission: 35000, incidents: 0, papers: 4, ending: [21], rating: 4.6, ratings: 23, reply: 22, solved: 12, open: 2, old: 1, requests: 8, companies: 2, brought: 14, first: 68, roads: [["Lilongwe and Mzuzu", 46], ["Karonga and Mzuzu", 27], ["Blantyre and Mzuzu", 16], ["Kasungu and Mzuzu", 8]] }),
  ],
  weeks: [
    { label: "1 to 7 March", bookedSeats: 38, paidSeats: 27, received: 135000 },
    { label: "8 to 14 March", bookedSeats: 31, paidSeats: 22, received: 110000 },
    { label: "15 to 21 March", bookedSeats: 29, paidSeats: 19, received: 95000 },
    { label: "22 to 28 March", bookedSeats: 28, paidSeats: 21, received: 105000 },
    { label: "29 to 31 March", bookedSeats: 12, paidSeats: 8, received: 40000 },
  ],
  serviceCommission: { "2027-01": 0, "2027-02": 18000, "2027-03": 42000 },
  costs: [
    { name: "SMS and WhatsApp messages", byMonth: { "2027-01": 28000, "2027-02": 36000, "2027-03": 47000 } },
    { name: "Website and internet", byMonth: { "2027-01": 85000, "2027-02": 85000, "2027-03": 85000 } },
    { name: "Marketing", byMonth: { "2027-01": 60000, "2027-02": 40000, "2027-03": 75000 } },
  ],
  comment: { author: "Hawkins Kalambo", body: "More travellers now pay for the seats they book. The reminder messages helped, and so did a second bus company on the Karonga road.\n\nIn April we want to finish the papers for the last bus and start trips to Blantyre every Friday." },
  plan: { steps: ["Trust", "Messages", "New look", "Live bus"], at: 4 },
  agreed: [
    { text: "Check every bus paper before a bus goes on sale", owner: "Hawkins", done: true },
    { text: "Name one person for weekend replies", owner: "Mwira", done: true },
    { text: "Talk to two more bus companies on the Blantyre road", owner: "Hawkins", done: false },
  ],
  advice: [
    { area: "companies", body: "Ask every bus company to plan a second driver for trips that leave at night.", status: "replied", reply: "Agreed. It is in the new agreement from April." },
    { area: "ambassadors", body: "Start selling trips to students before they leave campus.", status: "done", reply: "Done. 14 seats were paid from the campus." },
  ],
  votes: [{ question: "Should we sell tickets from Mzuzu to Dar es Salaam?", result: { for: 3, against: 1, abstain: 0 }, decision: "later", note: "We look at it again in June, with one partner company." }],
};
