// The operator's setup steps: what's done, what's waiting on Travel with
// Hawkins, and how to do each step. The operator's Home (SetupGuide) and the
// admin's page for an operator show the same steps. Tested in
// setupSteps.test.ts.

import type { PortalIntent } from "./intent";
import type { Overview, PortalTab } from "./types";

export type Step = {
  key: string;
  done: boolean;
  text: string;
  todo?: string;
  tab?: PortalTab;
  waiting?: boolean;
  /** Can be done now (false while an earlier step it needs isn't done). */
  available?: boolean;
  /** Button label for the step, and what it opens beyond the tab. */
  action?: string;
  intent?: PortalIntent;
  /** Short how-to, one line per tap. */
  howTo?: string[];
};

function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/** The steps from an approved company to a bus on sale, worked out from the overview. */
export function setupSteps(overview: Overview, hasIntercity: boolean): Step[] {
  const c = overview.checklist;
  const steps: Step[] = [
    c.companyApproved
      ? { key: "company", done: true, text: "Company approved" }
      : { key: "company", done: false, waiting: true, text: "Company approval", todo: "We're checking your application. We'll email you." },
  ];
  if (!hasIntercity) return steps;

  const hasBus = c.busesApproved + c.busesWaiting > 0;
  const seatMaps = c.busesWithSeatMap ?? 0;
  const routeSent = c.routesLive + c.routesSubmitted > 0;

  steps.push(
    c.serviceStatus === "approved"
      ? { key: "service", done: true, text: "Bus service approved" }
      : { key: "service", done: false, waiting: true, text: "Bus service approval", todo: "We're checking your bus service." }
  );

  steps.push({
    key: "bus",
    done: c.busesApproved > 0,
    waiting: c.busesApproved === 0 && c.busesWaiting > 0,
    text: c.busesApproved > 0 ? `${plural(c.busesApproved, "bus", "buses")} approved` : c.busesWaiting > 0 ? "Bus approval" : "Add your bus",
    todo: c.busesWaiting > 0 ? `We're checking ${plural(c.busesWaiting, "bus", "buses")}, usually within a day. Add photos meanwhile.` : "Add each bus you'll run, with its seat count and photos.",
    tab: "buses",
    available: true,
    action: c.busesWaiting > 0 ? "Open buses" : "Add a bus",
    howTo: [
      "Open Buses & drivers.",
      "Choose Intercity, type the registration number, make, model and number of seats, then tap Add vehicle.",
      "Tap Details & photos and add photos of the outside and inside. Travellers see them when they choose a bus.",
      "We check the bus, usually within a day.",
    ],
  });

  steps.push({
    key: "seats",
    done: seatMaps > 0,
    text: seatMaps > 0 ? `Seat map set on ${plural(seatMaps, "bus", "buses")}` : "Draw the seats",
    todo: hasBus ? "Show where the seats are, so travellers can pick theirs." : "After you add a bus.",
    tab: "buses",
    intent: "seat-layout",
    available: hasBus,
    action: "Draw the seats",
    howTo: [
      "On your bus in Buses & drivers, tap Seat layout.",
      "Choose the shape closest to your bus: Minibus, Coaster, or a 2 + 2 or 2 + 3 coach, and set the rows.",
      "Tap a seat to remove it where there's a door or luggage space. Tap + to add a seat.",
      "Tap Save layout. The seat count becomes the bus's capacity.",
    ],
  });

  const routeBits = [
    c.routesSubmitted ? `${c.routesSubmitted} in review` : "",
    c.routesDraft ? `${plural(c.routesDraft, "draft")} not sent` : "",
  ].filter(Boolean);
  steps.push(
    c.routesToFix > 0
      ? {
          key: "route",
          done: false,
          text: "Fix your route",
          todo: `${plural(c.routesToFix, "route")} ${c.routesToFix === 1 ? "needs" : "need"} a change before it can go on sale. Our note says what to change.`,
          tab: "routes",
          available: true,
          action: "Open routes",
          howTo: ["Open Routes and tap Fix and resend on the route.", "Read our note at the top, make the change, then tap Send for review."],
        }
      : {
          key: "route",
          done: routeSent,
          text: routeSent ? `Route sent${routeBits.length ? ` (${routeBits.join(", ")})` : ""}` : "Add a route",
          todo: c.routesDraft ? `${plural(c.routesDraft, "draft")} not sent yet. Open it and tap Send for review.` : "Choose the towns, the fare per seat and where passengers board.",
          tab: "routes",
          intent: c.routesDraft ? undefined : "new-route",
          available: true,
          action: c.routesDraft ? "Open routes" : "Add a route",
          howTo: [
            "Open Routes and tap New route.",
            "Tap one of the main routes, or choose From and To.",
            "Enter the fare per seat.",
            "List the boarding points in order, with how long after leaving the bus reaches each, then when it arrives.",
            "Tap Send for review. After saving, you can add the return trip in one tap.",
          ],
        }
  );

  steps.push({
    key: "approved",
    done: c.routesLive > 0,
    waiting: c.routesLive === 0 && c.routesSubmitted > 0 && c.routesToFix === 0,
    text: c.routesLive > 0 ? `${plural(c.routesLive, "route")} approved` : "Route approved",
    todo: c.routesSubmitted > 0 ? "We check new routes, usually within a day, and message you here." : "After you send a route.",
  });

  steps.push({
    key: "timetable",
    done: c.upcomingTrips > 0,
    text: c.upcomingTrips > 0 ? `${plural(c.upcomingTrips, "trip")} on sale` : "Set your timetable",
    todo: c.routesLive > 0 && c.busesApproved > 0 ? "Choose the days and time your bus runs. Travellers can book straight away." : "After a route and a bus are approved.",
    tab: "timetable",
    available: c.routesLive > 0 && c.busesApproved > 0,
    action: "Add trips",
    howTo: [
      "Open Trips and tap Add trips.",
      "Choose the route and the bus.",
      "Choose the days the bus runs and the time it leaves.",
      "Choose for how many weeks. You see the days before you add them.",
      "Add more weeks before they run out, so travellers can always book ahead.",
    ],
  });
  return steps;
}
