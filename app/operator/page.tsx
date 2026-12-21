"use client";

import LogoPanel, { type OperatorLogo } from "./_components/LogoPanel";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { authFetch } from "@/lib/auth";
import BookingsPanel from "./_components/BookingsPanel";
import CarHirePanel from "./_components/CarHirePanel";
import DocumentsPanel from "./_components/DocumentsPanel";
import FleetPanel from "./_components/FleetPanel";
import BoardingTab from "./_components/portal/BoardingTab";
import ManifestPanel from "./_components/ManifestPanel";
import HomeTab from "./_components/portal/HomeTab";
import MessagesTab from "./_components/portal/MessagesTab";
import EarningsTab from "./_components/portal/EarningsTab";
import { ASK_EVENT } from "./_components/portal/ask";
import type { Subject } from "./_components/portal/MessageThread";
import PortalNav, { type NavItem } from "./_components/portal/PortalNav";
import RoutesTab from "./_components/portal/RoutesTab";
import TimetableTab from "./_components/portal/TimetableTab";
import type { Overview, PortalTab } from "./_components/portal/types";
import { Card, PageHeading } from "./_components/portal/ui";
import StaffPanel from "./_components/StaffPanel";
import TaxiPanel from "./_components/TaxiPanel";
import VisitorBookingsPanel from "./_components/VisitorBookingsPanel";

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

const TABS: PortalTab[] = ["home", "messages", "routes", "timetable", "boarding", "buses", "bookings", "earnings", "services", "company"];

function tabFromHash(): PortalTab {
  const hash = window.location.hash.replace("#", "") as PortalTab;
  return TABS.includes(hash) ? hash : "home";
}

export default function OperatorDashboardPage() {
  const [data, setData] = useState<OperatorMe | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<PortalTab>("home");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [unread, setUnread] = useState(0);
  const [askSubject, setAskSubject] = useState<Subject | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const response = await authFetch("/api/operators/overview");
      const result = await response.json();
      if (result.success) setOverview(result);
    } catch {
      // The home checklist simply stays on "Loading"; every tab still works.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const timeoutId = window.setTimeout(async () => {
      setTab(tabFromHash());
      try {
        const response = await authFetch("/api/operators/me");
        const result = await response.json();

        if (!result.success) {
          if (!cancelled) setError(result.error || "Unable to load operator");
          return;
        }

        if (!cancelled) setData(result);
        void loadOverview();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load operator");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 0);

    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener("hashchange", onHash);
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

  const go = useCallback((next: PortalTab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "home" ? window.location.pathname : `#${next}`);
    window.scrollTo({ top: 0 });
    if (next === "home") void loadOverview();
  }, [loadOverview]);

  // "Ask about this" anywhere in the portal opens Messages, linked to it.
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
      <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
        <div className="flex flex-col items-center gap-3">
          <Image src="/logo.png" width={48} height={48} className="animate-pulse rounded-full object-cover" alt="Travel with Hawkins logo" />
          <p className="text-sm font-semibold text-slate-500">Loading your dashboard…</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-red-600">Error</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Couldn&apos;t load your dashboard</h1>
          <p className="mt-3 text-slate-600">{error || "Please try signing in again."}</p>
        </div>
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
  const toFix = overview?.checklist.routesToFix ?? 0;

  const items: NavItem[] = [
    { tab: "home", label: "Home" },
    { tab: "messages", label: "Messages", badge: unread ? String(unread) : undefined },
    ...(hasIntercity && (can("manageRoutes") || can("manageTrips")) ? [{ tab: "routes" as const, label: "Routes", badge: toFix ? `${toFix} to fix` : undefined }] : []),
    ...(hasIntercity && can("manageTrips") ? [{ tab: "timetable" as const, label: "Timetable" }] : []),
    ...(hasIntercity && can("manageBoarding") ? [{ tab: "boarding" as const, label: "Boarding" }] : []),
    ...(can("manageVehicles") || can("manageDrivers") ? [{ tab: "buses" as const, label: "Buses & drivers" }] : []),
    ...(can("viewBookings") ? [{ tab: "bookings" as const, label: "Bookings" }] : []),
    ...(can("manageFinance") ? [{ tab: "earnings" as const, label: "Earnings" }] : []),
    ...(can("manageRoutes") || can("viewBookings") ? [{ tab: "services" as const, label: "Car hire & taxi" }] : []),
    { tab: "company", label: "Company" },
  ];
  const current = items.some((i) => i.tab === tab) ? tab : "home";

  return (
    <div className="min-h-screen bg-[#F4F6FA] lg:flex">
      <PortalNav logoUrl={data.operator.logo?.url ?? null} name={data.operator.displayName} role={data.staffRole} items={items} current={current} onGo={go} />

      <main className="mx-auto w-full max-w-5xl min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {current === "home" && <HomeTab name={data.operator.displayName} overview={overview} hasIntercity={hasIntercity} onGo={go} />}

        {current === "messages" && <MessagesTab subject={askSubject} onClearSubject={() => setAskSubject(null)} onRead={markRead} />}

        {current === "routes" && <RoutesTab canManage={can("manageRoutes")} onChanged={() => void loadOverview()} />}

        {current === "timetable" && <TimetableTab onChanged={() => void loadOverview()} />}

        {current === "boarding" && <BoardingTab />}

        {current === "buses" && (
          <div className="space-y-5">
            <PageHeading title="Buses & drivers" subtitle="Each bus needs its seat count and photos. We approve a bus before it can be put on a trip." />
            <FleetPanel />
          </div>
        )}

        {current === "bookings" && (
          <div className="space-y-5">
            <PageHeading title="Bookings" subtitle="Passenger lists for each trip, grouped by where people board." />
            <ManifestPanel canManageBoarding={can("manageBoarding")} canCancelBookings={can("cancelBookings")} />
            <BookingsPanel />
          </div>
        )}

        {current === "earnings" && <EarningsTab />}

        {current === "services" && (
          <div className="space-y-5">
            <PageHeading title="Car hire & taxi" subtitle="Apply for and manage car hire and airport or taxi trips." />
            {can("manageRoutes") && <TaxiPanel />}
            {can("manageRoutes") && <CarHirePanel />}
            {can("viewBookings") && <VisitorBookingsPanel canManage={can("manageBookings")} />}
          </div>
        )}

        {current === "company" && (
          <div className="space-y-5">
            <PageHeading title="Company" subtitle="Your application, logo, documents and team." />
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
      </main>
    </div>
  );
}
