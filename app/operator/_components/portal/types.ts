import type { StopInput } from "@/lib/routeStops";

export type OperatorRoute = {
  id: string;
  origin: string;
  destination: string;
  fare: number;
  pendingFare: number | null;
  live: boolean;
  reviewStatus: "draft" | "submitted" | "approved" | "changes_requested" | string;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  arrivalMinutes: number | null;
  stops: (StopInput & { id: string })[];
  /** New stops and prices on a live route, waiting for approval. */
  pendingStops: { fare: number; arrivalMinutes: number; stops: StopInput[] } | null;
};

export type Overview = {
  checklist: {
    companyApproved: boolean;
    serviceStatus: string;
    busesApproved: number;
    busesWaiting: number;
    busesWithSeatMap?: number;
    routesLive: number;
    routesSubmitted: number;
    routesToFix: number;
    routesDraft: number;
    fareChangesWaiting: number;
    upcomingTrips: number;
  };
  upcoming: { id: string; label: string; travelDate: string; departureTime: string | null; capacity: number; seatsSold: number; seatsOnBoard?: number; seatsKept?: number }[];
  lastTripDate?: string | null;
  papers?: { expired: number; expiring: number };
  transfersWaiting?: number;
};

export type PortalTab = "home" | "messages" | "routes" | "timetable" | "boarding" | "buses" | "bookings" | "earnings" | "services" | "company" | "add-trips" | "trip" | "seats" | "more";
