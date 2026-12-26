"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { authFetch } from "@/lib/auth";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { primaryButton } from "@/app/components/booking/styles";
import CarHirePanel from "./_components/CarHirePanel";
import DocumentsPanel from "./_components/DocumentsPanel";
import FleetPanel from "./_components/FleetPanel";
import LogoPanel, { type OperatorLogo } from "./_components/LogoPanel";
import StaffPanel from "./_components/StaffPanel";
import TaxiPanel from "./_components/TaxiPanel";
import VisitorBookingsPanel from "./_components/VisitorBookingsPanel";
import AddTrips from "./_components/portal/AddTrips";
import { ASK_EVENT } from "./_components/portal/ask";
import BoardingTab from "./_components/portal/BoardingTab";
import { longDay, Panel, today } from "./_components/portal/look";
import type { Subject } from "./_components/portal/MessageThread";
import MessagesTab from "./_components/portal/MessagesTab";
import MoneyTab from "./_components/portal/MoneyTab";
import MoreTab from "./_components/portal/MoreTab";
import OperatorFrame, { PAGES, PlainBand, type FrameLink, type Page } from "./_components/portal/OperatorFrame";
import PassengersTab from "./_components/portal/PassengersTab";
import RoutesTab from "./_components/portal/RoutesTab";
import { setupSteps, type Step } from "./_components/portal/setupSteps";
import TodayTab from "./_components/portal/TodayTab";
import TripPage from "./_components/portal/TripPage";
import TripsTab from "./_components/portal/TripsTab";
import type { Overview, PortalTab } from "./_components/portal/types";
import { Card } from "./_components/portal/ui";

type OperatorMe = {
  operator: {
    id: string;
    legalName: string;
    displayName: string;
    logo?: OperatorLogo;
    isIndividual: boolean;
    applicationStatus: string;
    status: string;
    paychanguConnectStatus: string;
    createdAt: string;
  };
  serviceApprovals: { service_type: string; status: string }[];
  staffRole: string;
  permissions: string[];
};

const APPLICATION_STATUS_COPY: Record<string, { label: string; tone: string; message: string }> = {
  submitted: {
    label: "Application submitted",
    tone: "bg-amber-50 text-amber-800",
    message: "Our team is reviewing your application. We'll be in touch if we need anything else from you.",
  },
  under_review: {
    label: "Under review",
    tone: "bg-amber-50 text-amber-800",
    message: "Your application is being actively reviewed.",
  },
  changes_required: {
    label: "Changes required",
    tone: "bg-orange-50 text-orange-800",
    message: "We need a few changes before we can approve your application. Check your email for details.",
  },
  rejected: {
    label: "Not approved",
    tone: "bg-red-50 text-red-800",
    message: "Your application was not approved at this time.",
  },
  approved: {
    label: "Approved",
    tone: "bg-green-50 text-green-800",
    message: "You're approved.",
  },
};

const SERVICE_NAMES: Record<string, string> = { intercity: "Bus", taxi: "Airport & taxi", car_hire: "Car hire" };

const TABS: PortalTab[] = [...(Object.keys(PAGES) as Page[]), "add-trips", "trip", "more"];

/** Where the address points: "#timetable", or one trip as "#trip/<id>". */
function placeFromHash(): { tab: PortalTab; id: string | null } {
  const [tab, id] = window.location.hash.replace("#", "").split("/");
  return TABS.includes(tab as PortalTab) ? { tab: tab as PortalTab, id: id || null } : { tab: "home", id: null };
}

/** The setup steps as four stops on the road at the top of Today. */
const SETUP_STOPS = [
  { label: "Approved", keys: ["company", "service"] },
  { label: "Bus", keys: ["bus", "seats"] },
  { label: "Route", keys: ["route", "approved"] },
  { label: "Trips", keys: ["timetable"] },
];
function setupStop(steps: Step[]): number {
  const at = SETUP_STOPS.findIndex((stop) => steps.some((step) => stop.keys.includes(step.key) && !step.done));
  return at < 0 ? SETUP_STOPS.length : at + 1;
}

export default function OperatorDashboardPage() {
  const [data, setData] = useState<OperatorMe | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [place, setPlace] = useState<{ tab: PortalTab; id: string | null }>({ tab: "home", id: null });
  const [overview, setOverview] = useState<Overview | null>(null);
  const [unread, setUnread] = useState(0);
  const [askSubject, setAskSubject] = useState<Subject | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const response = await authFetch("/api/operators/overview");
      const result = await response.json();
      if (result.success) setOverview(result);
    } catch {
      // Today simply stays on "Loading"; every other page still works.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const timeoutId = window.setTimeout(async () => {
      setPlace(placeFromHash());
      try {
        const response = await authFetch("/api/operators/me");
        const result = await response.json();

        if (!result.success) {
          if (!cancelled) setError(result.error || "We could not load your company");
          return;
        }

        if (!cancelled) setData(result);
        void loadOverview();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "We could not load your company");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 0);

    // The phone's back button moves between pages of the portal.
    const onMove = () => setPlace(placeFromHash());
    window.addEventListener("hashchange", onMove);
    window.addEventListener("popstate", onMove);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener("hashchange", onMove);
      window.removeEventListener("popstate", onMove);
    };
  }, [loadOverview]);

  // Unread messages for the badge. Checking also tells the system the portal
  // is open, so the team's replies don't trigger an SMS while you're here.
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    const check = () =>
      authFetch("/api/operators/messages?peek=1")
        .then((r) => r.json() as Promise<{ unread?: number }>)
        .then((b) => { if (!cancelled) setUnread(b.unread ?? 0); })
        .catch(() => undefined);
    void check();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 30_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, [data]);

  const markRead = useCallback(() => setUnread(0), []);

  const go = useCallback((tab: PortalTab, id: string | null = null) => {
    setPlace({ tab, id });
    const address = tab === "home" ? window.location.pathname : `#${tab}${id ? `/${id}` : ""}`;
    window.history.pushState(null, "", address);
    window.scrollTo({ top: 0 });
    if (tab === "home") void loadOverview();
  }, [loadOverview]);
  const open = useCallback((tab: PortalTab) => go(tab), [go]);

  // "Ask us about this" anywhere in the portal opens Messages, linked to it.
  useEffect(() => {
    const onAsk = (event: Event) => {
      setAskSubject((event as CustomEvent<Subject>).detail);
      go("messages");
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [go]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-off-white px-4">
        <div className="grid justify-items-center gap-3" role="status">
          <Image src="/logo.png" width={56} height={56} className="h-14 w-14 object-contain" alt="" />
          <p className="text-base font-semibold text-slate-text">Opening your portal</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-off-white px-4 text-navy-midnight">
        <Panel className="w-full max-w-md">
          <h1 className="text-2xl font-extrabold leading-tight tracking-[-0.02em] text-navy">We could not open your portal</h1>
          <p className="mt-2 text-base leading-relaxed text-slate-text">{error || "Please sign in again."}</p>
          <a href="/operator/login" className={`${primaryButton} mt-5 w-full`}>Sign in again</a>
        </Panel>
      </div>
    );
  }

  const statusCopy = APPLICATION_STATUS_COPY[data.operator.applicationStatus] ?? {
    label: data.operator.applicationStatus,
    tone: "bg-gray-100 text-gray-700",
    message: "",
  };

  const can = (permission: string) => data.permissions.includes(permission);
  const hasIntercity = data.serviceApprovals.some((s) => s.service_type === "intercity");
  const papers = overview?.papers ? overview.papers.expired + overview.papers.expiring : 0;

  const allowed: (FrameLink | false)[] = [
    { tab: "home" },
    hasIntercity && can("manageTrips") && { tab: "timetable" },
    hasIntercity && can("manageBoarding") && { tab: "boarding" },
    can("viewBookings") && { tab: "bookings" },
    { tab: "messages", badge: unread },
    hasIntercity && (can("manageRoutes") || can("manageTrips")) && { tab: "routes", badge: overview?.checklist.routesToFix ?? 0 },
    (can("manageVehicles") || can("manageDrivers")) && { tab: "buses" },
    (can("manageRoutes") || can("viewBookings")) && { tab: "services", badge: overview?.transfersWaiting ?? 0 },
    can("manageFinance") && { tab: "earnings" },
    { tab: "company", badge: can("manageDocuments") ? papers : 0 },
  ];
  const links = allowed.filter((link): link is FrameLink => Boolean(link));
  const mayOpen = (tab: PortalTab) => links.some((link) => link.tab === tab);

  const { tab, id } = place;
  const showTrip = tab === "trip" && id !== null && mayOpen("bookings");
  const showAdd = tab === "add-trips" && mayOpen("timetable");
  const page: Page | "more" = tab === "more" ? "more" : showTrip || showAdd ? (mayOpen("timetable") ? "timetable" : "bookings") : mayOpen(tab) ? (tab as Page) : "home";

  const steps = overview ? setupSteps(overview, hasIntercity) : [];
  const settingUp = steps.some((step) => !step.done);
  const band = showTrip ? undefined : showAdd ? (
    <JourneyBand title="Add trips" subtitle="Choose the days and time your bus runs" back={{ href: "#timetable", label: "Back to trips", onClick: (event) => { event.preventDefault(); go("timetable"); } }} />
  ) : page === "more" ? (
    <PlainBand title="More" note="Everything else in your portal" />
  ) : page === "home" ? (
    settingUp && hasIntercity ? (
      <JourneyBand title={overview?.upcoming.length ? "Today" : "Welcome"} subtitle={overview?.upcoming.length ? longDay(today()) : "A few steps, and travellers can book your bus"} step={setupStop(steps)} steps={SETUP_STOPS.map((stop) => stop.label)} stepsLabel="Getting your bus on sale" />
    ) : (
      <JourneyBand title="Today" subtitle={longDay(today())} />
    )
  ) : (
    <PlainBand title={PAGES[page].label} note={PAGES[page].note} />
  );

  const openTrip = (tripId: string) => go("trip", tripId);
  const refresh = () => void loadOverview();

  return (
    <OperatorFrame logoUrl={data.operator.logo?.url ?? null} name={data.operator.displayName} role={data.staffRole} links={links} current={page} onGo={open} band={band}>
      {showTrip ? (
        <TripPage key={id} id={id} can={can} onBack={() => go(mayOpen("timetable") ? "timetable" : "bookings")} onBoard={() => go("boarding", id)} onChanged={refresh} />
      ) : showAdd ? (
        <AddTrips onChanged={refresh} onDone={() => go("timetable")} />
      ) : (
        <>
          {page === "home" && <TodayTab overview={overview} steps={steps} unread={unread} hasBuses={hasIntercity} can={mayOpen} onGo={open} onOpenTrip={openTrip} />}
          {page === "more" && <MoreTab links={links} person={data.staffRole.replace(/_/g, " ")} onGo={open} />}
          {page === "timetable" && <TripsTab onGo={open} onOpenTrip={openTrip} />}
          {page === "boarding" && <BoardingTab key={id ?? "all"} startWith={id} />}
          {page === "bookings" && <PassengersTab onOpenTrip={openTrip} />}
          {page === "earnings" && <MoneyTab />}
          {page === "messages" && <MessagesTab subject={askSubject} onClearSubject={() => setAskSubject(null)} onRead={markRead} />}
          {page === "routes" && <RoutesTab canManage={can("manageRoutes")} onChanged={refresh} />}
          {page === "buses" && <FleetPanel />}
          {page === "services" && (
            <div className="space-y-5">
              {can("manageRoutes") && <TaxiPanel />}
              {can("manageRoutes") && <CarHirePanel />}
              {can("viewBookings") && <VisitorBookingsPanel canManage={can("manageBookings")} />}
            </div>
          )}
          {page === "company" && (
            <div className="space-y-5">
              <Card>
                <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${statusCopy.tone}`}>{statusCopy.label}</span>
                {statusCopy.message && <p className="mt-3 text-sm text-slate-600">{statusCopy.message}</p>}
                <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Legal name</dt>
                    <dd className="font-semibold text-slate-900">{data.operator.legalName}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Your role</dt>
                    <dd className="font-semibold capitalize text-slate-900">{data.staffRole.replace(/_/g, " ")}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Payouts (PayChangu)</dt>
                    <dd className="font-semibold capitalize text-slate-900">{data.operator.paychanguConnectStatus.replace(/_/g, " ")}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Services</dt>
                    <dd className="font-semibold text-slate-900">
                      {data.serviceApprovals.map((s) => `${SERVICE_NAMES[s.service_type] ?? s.service_type} (${s.status.replace(/_/g, " ")})`).join(", ") || "None"}
                    </dd>
                  </div>
                </dl>
              </Card>
              {data.operator.logo && <LogoPanel initialLogo={data.operator.logo} isOwner={data.staffRole === "owner"} />}
              {can("manageDocuments") && <DocumentsPanel operatorId={data.operator.id} />}
              {can("manageStaff") && <StaffPanel ownStaffRole={data.staffRole} />}
            </div>
          )}
        </>
      )}
    </OperatorFrame>
  );
}
