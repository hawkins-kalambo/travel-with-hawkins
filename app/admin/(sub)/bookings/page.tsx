"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, Trash2 } from "lucide-react";
import {
  DATE_PRESETS,
  GROUP_BY_OPTIONS,
  bookingRoute,
  bookingsToCsv,
  dateRangeFor,
  groupBookings,
  inDateRange,
  malawiToday,
  operatorName,
  totalsFor,
  type BookingContext,
  type BookingTotals,
  type DatePreset,
  type GroupBy,
} from "@/lib/adminBookingGroups";
import { authFetch } from "@/lib/auth";
import type { BookingRecord } from "@/lib/bookingTypes";
import type { JourneyStatus } from "@/lib/bookingUtils";
import { getAllowedJourneyTransitions } from "@/lib/bookingLifecycle";
import { canConfirmCashFare, canRecordManualFarePayment } from "@/lib/adminBookingFareActions";
import { fetchAllUniversities, type ActiveUniversity } from "@/lib/universitiesClient";
import BookingDetailsPanel, { type BookingAuditEntry } from "@/app/admin/components/BookingDetailsPanel";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import { LoadingState } from "@/app/components/ui/Spinner";
import JourneyStatusBadge, { JOURNEY_STATUS_COLORS } from "@/app/components/ui/JourneyStatusBadge";
import MoneyStatusBadge, { BOOKING_FEE_STATUS_COLORS, FARE_STATUS_COLORS } from "@/app/components/ui/MoneyStatusBadge";

const API_BASE = "/api/admin/bookings";
const BOOKINGS_PAGE_SIZE = 25;
const GROUPS_PAGE_SIZE = 15;
const EMPTY_CONTEXT: BookingContext = { operatorNames: {}, departures: {} };

// Filters live in the web address (?operator=…&dates=week) so a view can be
// shared with a teammate or bookmarked.
const URL_KEYS = ["q", "operator", "group", "dates", "from", "to", "start", "end", "campus", "journey", "payment"] as const;
type UrlState = Partial<Record<(typeof URL_KEYS)[number], string>>;

function readUrlState(): UrlState {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const state: UrlState = {};
  for (const key of URL_KEYS) {
    const value = params.get(key);
    if (value) state[key] = value;
  }
  return state;
}

const isGroupBy = (value: string | undefined): value is GroupBy => GROUP_BY_OPTIONS.some((option) => option.value === value);
const isDatePreset = (value: string | undefined): value is DatePreset => DATE_PRESETS.some((option) => option.value === value);

const formatMoney = (amount: number) => `MWK ${Math.round(amount).toLocaleString()}`;

function TotalsLine({ totals }: { totals: BookingTotals }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      <span>
        <strong className="text-slate-900">{totals.bookings}</strong> booking{totals.bookings === 1 ? "" : "s"}
      </span>
      <span>
        <strong className="text-slate-900">{totals.seats}</strong> seat{totals.seats === 1 ? "" : "s"}
      </span>
      <span>
        Collected <strong className="text-green-700">{formatMoney(totals.collected)}</strong>
      </span>
      {totals.fareUnpaid > 0 && (
        <span>
          Fare unpaid <strong className="text-amber-700">{formatMoney(totals.fareUnpaid)}</strong>
        </span>
      )}
      {totals.cancelled > 0 && <span className="text-red-600">{totals.cancelled} cancelled</span>}
    </div>
  );
}

type EnrichedBooking = BookingRecord & { status: JourneyStatus };

export default function AdminBookingsPage() {
  const [loading, setLoading] = useState(true);
  const [isViewer, setIsViewer] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [bookings, setBookings] = useState<EnrichedBooking[]>([]);
  const [universities, setUniversities] = useState<ActiveUniversity[]>([]);

  const [context, setContext] = useState<BookingContext>(EMPTY_CONTEXT);

  const [search, setSearch] = useState("");
  const [universityFilter, setUniversityFilter] = useState("all");
  const [journeyFilter, setJourneyFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [operatorFilter, setOperatorFilter] = useState("all");
  const [groupBy, setGroupBy] = useState<GroupBy>("trip");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [fromFilter, setFromFilter] = useState("all");
  const [toFilter, setToFilter] = useState("all");
  const [bookingPage, setBookingPage] = useState(1);
  const [groupPage, setGroupPage] = useState(1);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [urlReady, setUrlReady] = useState(false);

  const [selectedBooking, setSelectedBooking] = useState<EnrichedBooking | null>(null);
  const [bookingHistory, setBookingHistory] = useState<BookingAuditEntry[]>([]);
  const [bookingHistoryLoading, setBookingHistoryLoading] = useState(false);
  const [reschedulingBooking, setReschedulingBooking] = useState<string | null>(null);
  const [statusUpdating, setStatusUpdating] = useState<string | null>(null);
  const [fareCashUpdating, setFareCashUpdating] = useState<string | null>(null);
  const [sendingReceipt, setSendingReceipt] = useState<string | null>(null);
  const [pendingBookingDelete, setPendingBookingDelete] = useState<EnrichedBooking | null>(null);

  const refreshBookings = async () => {
    try {
      const res = await authFetch(API_BASE, { method: "GET", cache: "no-store" });
      if (!res.ok) return;
      const data: unknown = await res.json();
      const list = (data as { bookings?: unknown } | null | undefined)?.bookings;
      const source: BookingRecord[] = Array.isArray(list) ? (list as BookingRecord[]) : [];
      const payload = data as Partial<BookingContext> | null;
      setContext({ operatorNames: payload?.operatorNames ?? {}, departures: payload?.departures ?? {} });
      setBookings(
        source.map((b) => ({
          ...b,
          status: typeof b.status === "string" && b.status.trim() ? (b.status as JourneyStatus) : "Booked",
        }))
      );
    } catch (error) {
      console.error("Failed to refresh bookings:", error);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(async () => {
      try {
        // Retried (ported from main's 87a3f64 legacy-page fix): the profile
        // fetch can land while auth is still hydrating right after login, and
        // a single failure would hide super_admin-only controls (e.g.
        // permanent delete) for the rest of the page's life.
        const loadRole = async () => {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            const profileRes = await authFetch("/api/profile");
            if (profileRes.ok) {
              const data: unknown = await profileRes.json();
              return (data as { profile?: { role?: string } } | null | undefined)?.profile?.role;
            }
            if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250));
          }
          return undefined;
        };
        const [role, universitiesData] = await Promise.all([loadRole(), fetchAllUniversities()]);
        setIsViewer(role === "viewer");
        setIsSuperAdmin(role === "super_admin");
        setUniversities(universitiesData);
        await refreshBookings();
      } finally {
        setLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Live operational view, same 15s refresh cadence as Trips.
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void refreshBookings();
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Restore filters from the web address once, then keep it in sync.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const state = readUrlState();
      if (state.q) setSearch(state.q);
      if (state.operator) setOperatorFilter(state.operator);
      if (isGroupBy(state.group)) setGroupBy(state.group);
      if (isDatePreset(state.dates)) setDatePreset(state.dates);
      if (state.start) setCustomStart(state.start);
      if (state.end) setCustomEnd(state.end);
      if (state.from) setFromFilter(state.from);
      if (state.to) setToFilter(state.to);
      if (state.campus) setUniversityFilter(state.campus);
      if (state.journey) setJourneyFilter(state.journey);
      if (state.payment) setPaymentFilter(state.payment);
      setUrlReady(true);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const state: UrlState = {
      q: search.trim() || undefined,
      operator: operatorFilter !== "all" ? operatorFilter : undefined,
      group: groupBy !== "trip" ? groupBy : undefined,
      dates: datePreset !== "all" ? datePreset : undefined,
      start: datePreset === "custom" ? customStart || undefined : undefined,
      end: datePreset === "custom" ? customEnd || undefined : undefined,
      from: fromFilter !== "all" ? fromFilter : undefined,
      to: toFilter !== "all" ? toFilter : undefined,
      campus: universityFilter !== "all" ? universityFilter : undefined,
      journey: journeyFilter !== "all" ? journeyFilter : undefined,
      payment: paymentFilter !== "all" ? paymentFilter : undefined,
    };
    const params = new URLSearchParams();
    for (const key of URL_KEYS) if (state[key]) params.set(key, state[key] as string);
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [urlReady, search, operatorFilter, groupBy, datePreset, customStart, customEnd, fromFilter, toFilter, universityFilter, journeyFilter, paymentFilter]);

  const resetPages = () => {
    setBookingPage(1);
    setGroupPage(1);
  };

  const universityById = useMemo(() => {
    const map = new Map<string, ActiveUniversity>();
    for (const u of universities) map.set(u.id, u);
    return map;
  }, [universities]);

  const dateRange = useMemo(
    () => dateRangeFor(datePreset, malawiToday(), { from: customStart, to: customEnd }),
    [datePreset, customStart, customEnd]
  );

  const routePlaces = useMemo(() => {
    const from = new Set<string>();
    const to = new Set<string>();
    for (const b of bookings) {
      const route = bookingRoute(b);
      if (route.from) from.add(route.from);
      if (route.to) to.add(route.to);
    }
    const sort = (values: Set<string>) => [...values].sort((a, b) => a.localeCompare(b));
    return { from: sort(from), to: sort(to) };
  }, [bookings]);

  // Everything except the operator filter — the operator cards use this so
  // they keep showing every company while one is selected.
  const filteredExceptOperator = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (universityFilter !== "all" && b.universityId !== universityFilter) return false;
      if (journeyFilter !== "all" && b.status !== journeyFilter) return false;
      if (!inDateRange(b.travelDate, dateRange)) return false;
      if (fromFilter !== "all" || toFilter !== "all") {
        const route = bookingRoute(b);
        if (fromFilter !== "all" && route.from !== fromFilter) return false;
        if (toFilter !== "all" && route.to !== toFilter) return false;
      }
      if (paymentFilter === "booking_fee_paid" && b.bookingFeeStatus !== "paid") return false;
      if (paymentFilter === "booking_fee_pending" && (b.bookingFeeStatus === "paid" || b.bookingFeeStatus === "refunded")) return false;
      if (paymentFilter === "fare_paid" && b.fareStatus !== "paid" && b.fareStatus !== "cash_collected") return false;
      if (paymentFilter === "fare_pending" && (b.fareStatus === "paid" || b.fareStatus === "cash_collected" || b.fareStatus === "refunded")) return false;
      // Paid visitor transfers the partner declined or didn't answer: reassign or refund.
      if (
        paymentFilter === "visitor_needs_action" &&
        !(b.paymentMode === "full_upfront" && b.fareStatus === "paid" && (b.partnerStatus === "declined" || b.partnerStatus === "timed_out"))
      )
        return false;
      if (!q) return true;
      const fields = [b.name, b.studentId, b.destination, b.tripId, b.bookingId, b.phone].map((f) => String(f ?? "").toLowerCase());
      return fields.some((f) => f.includes(q));
    });
  }, [bookings, dateRange, fromFilter, journeyFilter, paymentFilter, search, toFilter, universityFilter]);

  const filtered = useMemo(
    () =>
      operatorFilter === "all"
        ? filteredExceptOperator
        : filteredExceptOperator.filter((b) => (b.operatorId ?? "none") === operatorFilter),
    [filteredExceptOperator, operatorFilter]
  );

  const operatorCards = useMemo(
    () => groupBookings(filteredExceptOperator, "operator", context).map((group) => ({ ...group, operatorId: group.key.slice(3) })),
    [filteredExceptOperator, context]
  );

  const operatorOptions = useMemo(() => {
    const ids = new Set(Object.keys(context.operatorNames));
    for (const b of bookings) ids.add(b.operatorId ?? "none");
    return [...ids].map((id) => ({ id, name: operatorName(id === "none" ? undefined : id, context) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [bookings, context]);

  const overallTotals = useMemo(() => totalsFor(filtered), [filtered]);
  const groups = useMemo(() => groupBookings(filtered, groupBy, context), [filtered, groupBy, context]);
  const groupPageCount = Math.max(1, Math.ceil(groups.length / GROUPS_PAGE_SIZE));
  const safeGroupPage = Math.min(groupPage, groupPageCount);
  const pagedGroups = groups.slice((safeGroupPage - 1) * GROUPS_PAGE_SIZE, safeGroupPage * GROUPS_PAGE_SIZE);

  const toggleGroup = (key: string) =>
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const downloadCsv = () => {
    const csv = bookingsToCsv(filtered, context);
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const operatorPart = operatorFilter !== "all" ? `-${operatorName(operatorFilter === "none" ? undefined : operatorFilter, context).replace(/[^A-Za-z0-9]+/g, "-")}` : "";
    anchor.href = url;
    anchor.download = `bookings${operatorPart}-${malawiToday()}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const clearFilters = () => {
    setSearch("");
    setOperatorFilter("all");
    setDatePreset("all");
    setCustomStart("");
    setCustomEnd("");
    setFromFilter("all");
    setToFilter("all");
    setUniversityFilter("all");
    setJourneyFilter("all");
    setPaymentFilter("all");
    resetPages();
  };

  const bookingPageCount = Math.max(1, Math.ceil(filtered.length / BOOKINGS_PAGE_SIZE));
  const safeBookingPage = Math.min(bookingPage, bookingPageCount);
  const paginatedBookings = useMemo(() => {
    const start = (safeBookingPage - 1) * BOOKINGS_PAGE_SIZE;
    return filtered.slice(start, start + BOOKINGS_PAGE_SIZE);
  }, [filtered, safeBookingPage]);

  const updateStatus = async (bookingId: string, status: JourneyStatus) => {
    const cancellationReason =
      status === "Cancelled" ? prompt("Enter the cancellation reason (this will be shared with the customer):")?.trim() : undefined;
    if (status === "Cancelled" && (!cancellationReason || cancellationReason.length < 5)) {
      if (cancellationReason !== undefined) alert("Please provide a cancellation reason of at least 5 characters.");
      return;
    }

    try {
      setStatusUpdating(bookingId);
      const res = await authFetch(API_BASE, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, status, cancellationReason }),
      });
      const result = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || result?.success !== true) {
        alert(result?.error || `Failed to update status (HTTP ${res.status})`);
      }
      await refreshBookings();
    } catch (error) {
      console.error("Error updating status:", error);
      alert("Network error updating status");
      await refreshBookings();
    } finally {
      setStatusUpdating(null);
    }
  };

  const deleteCancelledBooking = async (booking: EnrichedBooking) => {
    const bookingId = booking.bookingId || "";
    if (!bookingId) return;

    try {
      const res = await authFetch(API_BASE, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const result = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !result.success) {
        alert(result.error || "Unable to delete the cancelled booking.");
        return;
      }

      setPendingBookingDelete(null);
      if (selectedBooking?.bookingId === bookingId) {
        setSelectedBooking(null);
        setBookingHistory([]);
      }
      await refreshBookings();
    } catch (error) {
      console.error("Failed to delete cancelled booking", error);
      alert("Network error deleting the cancelled booking.");
    }
  };

  const downloadPaymentReceipt = async (bookingId: string, paymentType: "booking_fee" | "transport_fare") => {
    try {
      const res = await authFetch(`/api/payments/receipt?bookingId=${encodeURIComponent(bookingId)}&paymentType=${paymentType}`, { method: "GET" });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        alert(result?.error || "Unable to generate receipt");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${bookingId}-${paymentType}.pdf`;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("Receipt download failed", error);
      alert("Network error generating receipt");
    }
  };

  const rescheduleBooking = async (booking: EnrichedBooking, travelDate: string) => {
    const bookingId = booking.bookingId || "";
    if (!bookingId) return false;

    try {
      setReschedulingBooking(bookingId);
      const res = await authFetch(API_BASE, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, travelDate }),
      });
      const result = (await res.json()) as { success?: boolean; booking?: EnrichedBooking; error?: string };
      if (!res.ok || result.success !== true) {
        alert(result.error || "Unable to reschedule booking");
        return false;
      }

      setSelectedBooking(null);
      await refreshBookings();
      return true;
    } catch (error) {
      console.error("Error rescheduling booking", error);
      alert("Network error rescheduling booking");
      return false;
    } finally {
      setReschedulingBooking(null);
    }
  };

  const openBookingDetails = async (booking: EnrichedBooking) => {
    setSelectedBooking(booking);
    setBookingHistory([]);
    if (!booking.bookingId) return;

    setBookingHistoryLoading(true);
    try {
      const res = await authFetch(`${API_BASE}?auditBookingId=${encodeURIComponent(booking.bookingId)}`, {
        method: "GET",
        cache: "no-store",
      });
      const result = (await res.json()) as { success?: boolean; history?: BookingAuditEntry[] };
      if (res.ok && result.success === true && Array.isArray(result.history)) setBookingHistory(result.history);
    } catch (error) {
      console.error("Unable to load booking history", error);
    } finally {
      setBookingHistoryLoading(false);
    }
  };

  const tableHead = (
    <thead className="bg-off-white border-b border-slate-200">
      <tr>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs">Booking ID</th>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs">Name</th>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs hidden md:table-cell">Student ID</th>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs hidden md:table-cell">Route</th>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs hidden lg:table-cell">Operator</th>
        <th className="text-left p-3 font-semibold text-slate-600 text-xs hidden sm:table-cell">Date</th>
        <th className="text-center p-3 font-semibold text-slate-600 text-xs">Seats</th>
        <th className="text-center p-3 font-semibold text-slate-600 text-xs">Journey</th>
        <th className="text-center p-3 font-semibold text-slate-600 text-xs">Payments</th>
        <th className="text-right p-3 font-semibold text-slate-600 text-xs">Actions</th>
      </tr>
    </thead>
  );

  const renderRow = (b: EnrichedBooking, i: number) => (
    <tr key={`${b.bookingId || i}`} className="hover:bg-off-white transition">
      <td className="p-3 font-mono text-xs text-slate-600 break-words-force max-w-25">{b.bookingId || "—"}</td>
      <td className="p-3 font-medium text-slate-900 break-words-force">{b.name || "—"}</td>
      <td className="p-3 text-slate-600 hidden md:table-cell break-words-force">{b.studentId || "—"}</td>
      <td className="p-3 text-slate-600 hidden md:table-cell break-words-force">
        {bookingRoute(b).label || "—"}
        {b.paymentMode === "full_upfront" && (
          <span
            className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              b.partnerStatus === "accepted"
                ? "bg-green-50 text-green-800"
                : b.partnerStatus === "declined" || b.partnerStatus === "timed_out"
                  ? "bg-red-50 text-red-700"
                  : "bg-amber-50 text-amber-800"
            }`}
          >
            Visitor transfer ·{" "}
            {b.fareStatus !== "paid"
              ? "not paid yet"
              : b.partnerStatus === "accepted"
                ? "driver confirmed"
                : b.partnerStatus === "declined"
                  ? "partner declined — reassign or refund"
                  : b.partnerStatus === "timed_out"
                    ? "partner didn't answer — reassign or refund"
                    : "waiting for partner"}
          </span>
        )}
      </td>
      <td className="p-3 text-slate-600 hidden lg:table-cell">{operatorName(b.operatorId, context)}</td>
      <td className="p-3 text-slate-600 hidden sm:table-cell">{b.travelDate || "—"}</td>
      <td className="p-3 text-center font-semibold">{b.seats || 1}</td>
      <td className="p-3 text-center">
        <JourneyStatusBadge status={b.status} />
      </td>
      <td className="p-3 text-center">
        <div className="flex min-w-32 flex-col items-start gap-1.5">
          <div className="flex items-center gap-1">
            <span className="w-16 text-left text-[10px] text-slate-500">Booking fee</span>
            <MoneyStatusBadge status={b.bookingFeeStatus || "unpaid"} colors={BOOKING_FEE_STATUS_COLORS} />
          </div>
          <div className="flex items-center gap-1">
            <span className="w-16 text-left text-[10px] text-slate-500">Fare</span>
            <MoneyStatusBadge status={b.fareStatus || "unpaid"} colors={FARE_STATUS_COLORS} />
          </div>
          {b.receiptSent ? <span className="text-[10px] text-green-700">Receipt sent</span> : null}
        </div>
      </td>
      <td className="p-3 text-right">
        <div className="flex flex-wrap gap-1 justify-end">
          <button
            onClick={() => void openBookingDetails(b)}
            className="rounded-lg border border-primary-200 bg-white px-2 py-1 text-[10px] font-semibold text-primary-700 hover:bg-primary-50"
          >
            View
          </button>
          {getAllowedJourneyTransitions(b.status).map((s) =>
            !isViewer ? (
              <button
                key={s}
                onClick={() => void updateStatus(b.bookingId || "", s)}
                disabled={statusUpdating === b.bookingId}
                className={`${(JOURNEY_STATUS_COLORS[s] || JOURNEY_STATUS_COLORS.Confirmed).button} text-white text-[10px] px-2 py-1 rounded-lg font-semibold disabled:opacity-50 transition`}
              >
                {statusUpdating === b.bookingId ? "..." : s === "Cancelled" ? "Cancel" : s}
              </button>
            ) : null
          )}

          {isSuperAdmin && b.status === "Cancelled" ? (
            <button
              type="button"
              onClick={() => setPendingBookingDelete(b)}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 transition hover:bg-red-100"
              aria-label={`Permanently delete booking ${b.bookingId || ""}`}
              title="Permanently delete cancelled booking"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}

          {!isViewer && canRecordManualFarePayment(b.bookingFeeStatus, b.fareStatus) ? (
            <button
              onClick={async () => {
                const id = b.bookingId || "";
                if (!id) return;
                const selectedMethod = prompt("Payment method: cash, bank_transfer, or manual_adjustment", b.fareStatus === "cash_selected" ? "cash" : "bank_transfer")
                  ?.trim()
                  .toLowerCase();
                if (!selectedMethod || !["cash", "bank_transfer", "manual_adjustment"].includes(selectedMethod)) {
                  if (selectedMethod) alert("Use cash, bank_transfer, or manual_adjustment.");
                  return;
                }
                const reference = selectedMethod === "bank_transfer" ? prompt("Enter the bank transfer reference:")?.trim() || "" : prompt("Optional payment reference:")?.trim() || "";
                if (selectedMethod === "bank_transfer" && !reference) {
                  alert("A bank transfer reference is required.");
                  return;
                }
                const notes = prompt("Optional admin notes:")?.trim() || "";
                if (!confirm(`Record this fare as paid by ${selectedMethod.replaceAll("_", " ")}?`)) return;
                setFareCashUpdating(id);
                try {
                  const res = await authFetch("/api/payments/fare/record-manual", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ bookingId: id, paymentMethod: selectedMethod, reference, notes }),
                  });
                  const result = await res.json();
                  if (!result?.success) {
                    alert(result?.error || "Failed to record fare payment");
                  }
                } catch (e) {
                  console.error(e);
                  alert("Network error recording fare payment");
                } finally {
                  await refreshBookings();
                  setFareCashUpdating(null);
                }
              }}
              disabled={fareCashUpdating === b.bookingId}
              className="bg-green-700 hover:bg-green-800 text-white text-[10px] px-2 py-1 rounded-lg font-semibold disabled:opacity-50 transition"
            >
              {fareCashUpdating === b.bookingId ? "..." : b.fareStatus === "cash_selected" ? "Confirm Cash Fare" : "Record Fare Payment"}
            </button>
          ) : null}

          {!isViewer && canConfirmCashFare(b.bookingFeeStatus, b.fareStatus) ? (
            <button
              onClick={async () => {
                const id = b.bookingId || "";
                if (!id) return;
                if (!confirm("Confirm that the cash fare was collected from the customer?")) return;
                setFareCashUpdating(id);
                try {
                  const res = await authFetch("/api/payments/fare/confirm-cash", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ bookingId: id }),
                  });
                  const result = await res.json();
                  if (!result?.success) {
                    alert(result?.error || "Failed to confirm cash fare");
                  }
                } catch (e) {
                  console.error(e);
                  alert("Network error confirming cash fare");
                } finally {
                  await refreshBookings();
                  setFareCashUpdating(null);
                }
              }}
              disabled={fareCashUpdating === b.bookingId}
              className="bg-amber-600 hover:bg-amber-700 text-white text-[10px] px-2 py-1 rounded-lg font-semibold disabled:opacity-50 transition"
            >
              {fareCashUpdating === b.bookingId ? "..." : "Confirm Cash Fare"}
            </button>
          ) : null}

          {!isViewer && (b.bookingFeeStatus === "paid" || b.fareStatus === "paid" || b.fareStatus === "cash_collected") ? (
            <>
              {b.bookingFeeStatus === "paid" ? (
                <button
                  onClick={() => void downloadPaymentReceipt(b.bookingId || "", "booking_fee")}
                  className="bg-slate-800 hover:bg-slate-900 text-white text-[10px] px-2 py-1 rounded-lg font-semibold transition"
                >
                  Booking Fee PDF
                </button>
              ) : null}
              {b.fareStatus === "paid" || b.fareStatus === "cash_collected" ? (
                <button
                  onClick={() => void downloadPaymentReceipt(b.bookingId || "", "transport_fare")}
                  className="bg-slate-800 hover:bg-slate-900 text-white text-[10px] px-2 py-1 rounded-lg font-semibold transition"
                >
                  Fare PDF
                </button>
              ) : null}
              <button
                onClick={async () => {
                  const id = b.bookingId || "";
                  if (!id) return;
                  if (!b.email) return;
                  const hasFareReceipt = b.fareStatus === "paid" || b.fareStatus === "cash_collected";
                  const paymentType =
                    hasFareReceipt && b.bookingFeeStatus === "paid"
                      ? confirm("Send the transport fare receipt? Select Cancel to send the booking fee receipt.")
                        ? "transport_fare"
                        : "booking_fee"
                      : hasFareReceipt
                        ? "transport_fare"
                        : "booking_fee";
                  setSendingReceipt(id);
                  try {
                    const res = await authFetch("/api/payments/send-receipt", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ bookingId: id, paymentType }),
                    });
                    const result = await res.json();
                    if (!result?.success) {
                      alert(result?.error || "Failed to send receipt");
                    } else {
                      await refreshBookings();
                    }
                  } catch (error) {
                    console.error(error);
                    alert("Network error sending receipt");
                  } finally {
                    setSendingReceipt(null);
                  }
                }}
                disabled={!b.email || sendingReceipt === b.bookingId}
                className="rounded-lg bg-primary-600 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-primary-700 disabled:bg-primary-200 disabled:text-slate-500"
              >
                {sendingReceipt === b.bookingId ? "Sending..." : "Send Receipt"}
              </button>
              {!b.email ? <span className="block text-[10px] text-slate-500 mt-1">No customer email available.</span> : null}
            </>
          ) : null}
        </div>
      </td>
    </tr>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary-700">Bookings</p>
          <h1 className="mt-1 text-2xl font-black text-gray-800">All Bookings</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">🔎</span>
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPages();
              }}
              placeholder="Search name, phone, booking ID..."
              className="w-full rounded-xl border border-primary-100 bg-primary-50 py-2 pl-9 pr-3 text-sm text-[#101815] placeholder:text-[#64748b] focus:border-navy focus:outline-none focus:ring-4 focus:ring-navy/20"
            />
            {search && (
              <button
                onClick={() => {
                  setSearch("");
                  resetPages();
                }}
                className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <button
            onClick={downloadCsv}
            disabled={filtered.length === 0}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-4 py-2 text-sm font-semibold text-primary-700 shadow-sm transition hover:bg-primary-50 disabled:opacity-40"
            title="Download the bookings you're looking at as a spreadsheet (CSV)"
          >
            <Download className="size-4" aria-hidden="true" />
            Download
          </button>
          <button
            onClick={() => {
              setLoading(true);
              void refreshBookings().finally(() => setLoading(false));
            }}
            className="shrink-0 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-midnight"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-primary-100 bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">
          Operator
          <select
            value={operatorFilter}
            onChange={(e) => {
              setOperatorFilter(e.target.value);
              resetPages();
            }}
            className="input-field mt-1"
          >
            <option value="all">All operators</option>
            {operatorOptions.map((operator) => (
              <option key={operator.id} value={operator.id}>
                {operator.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Travel dates
          <select
            value={datePreset}
            onChange={(e) => {
              setDatePreset(e.target.value as DatePreset);
              resetPages();
            }}
            className="input-field mt-1"
          >
            {DATE_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          From
          <select
            value={fromFilter}
            onChange={(e) => {
              setFromFilter(e.target.value);
              resetPages();
            }}
            className="input-field mt-1"
          >
            <option value="all">Anywhere</option>
            {routePlaces.from.map((place) => (
              <option key={place} value={place}>
                {place}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          To
          <select
            value={toFilter}
            onChange={(e) => {
              setToFilter(e.target.value);
              resetPages();
            }}
            className="input-field mt-1"
          >
            <option value="all">Anywhere</option>
            {routePlaces.to.map((place) => (
              <option key={place} value={place}>
                {place}
              </option>
            ))}
          </select>
        </label>

        {datePreset === "custom" && (
          <div className="flex gap-2 sm:col-span-2">
            <label className="flex-1 text-xs font-semibold text-slate-600">
              First date
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  resetPages();
                }}
                className="input-field mt-1"
              />
            </label>
            <label className="flex-1 text-xs font-semibold text-slate-600">
              Last date
              <input
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  resetPages();
                }}
                className="input-field mt-1"
              />
            </label>
          </div>
        )}

        <label className="text-xs font-semibold text-slate-600">
          Journey status
          <select
            value={journeyFilter}
            onChange={(event) => {
              setJourneyFilter(event.target.value);
              resetPages();
            }}
            className="input-field mt-1"
          >
            <option value="all">All journey statuses</option>
            {Object.keys(JOURNEY_STATUS_COLORS).map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Payment
          <select
            value={paymentFilter}
            onChange={(event) => {
              setPaymentFilter(event.target.value);
              resetPages();
            }}
            className="input-field mt-1"
          >
            <option value="all">All payment states</option>
            <option value="booking_fee_paid">Booking fee paid</option>
            <option value="booking_fee_pending">Booking fee pending</option>
            <option value="fare_paid">Fare paid / collected</option>
            <option value="fare_pending">Fare pending</option>
            <option value="visitor_needs_action">Visitor transfers needing action</option>
          </select>
        </label>
        {universities.length > 0 && (
          <label className="text-xs font-semibold text-slate-600">
            Campus trips
            <select
              value={universityFilter}
              onChange={(e) => {
                setUniversityFilter(e.target.value);
                resetPages();
              }}
              className="input-field mt-1"
            >
              <option value="all">All trips</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-end">
          <button
            onClick={clearFilters}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Clear filters
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading bookings…" />
      ) : (
        <>
          {operatorCards.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {operatorCards.map((card) => {
                const selected = operatorFilter === card.operatorId;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => {
                      setOperatorFilter(selected ? "all" : card.operatorId);
                      resetPages();
                    }}
                    className={`rounded-xl border p-4 text-left shadow-sm transition ${
                      selected ? "border-primary-600 bg-primary-50 ring-2 ring-primary-600/20" : "border-primary-100 bg-white hover:bg-off-white"
                    }`}
                    aria-pressed={selected}
                  >
                    <p className="font-bold text-slate-900">{card.title}</p>
                    <div className="mt-2">
                      <TotalsLine totals={card.totals} />
                    </div>
                    <p className="mt-2 text-[11px] font-semibold text-primary-700">{selected ? "Showing only this operator · click to show all" : "Click to show only this operator"}</p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-primary-100 bg-primary-50 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary-100 bg-white p-4">
              <TotalsLine totals={overallTotals} />
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Group bookings by">
                {GROUP_BY_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setGroupBy(option.value);
                      resetPages();
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      groupBy === option.value ? "bg-white text-primary-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}
                    aria-pressed={groupBy === option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-semibold text-slate-700">No bookings found</p>
                <p className="mt-1 text-sm text-slate-500">Try another date range or clear the filters.</p>
              </div>
            ) : groupBy !== "none" ? (
              <div className="divide-y divide-primary-100">
                {pagedGroups.map((group) => {
                  const open = openGroups.has(group.key);
                  return (
                    <div key={group.key} className="bg-white">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-off-white"
                        aria-expanded={open}
                      >
                        {open ? (
                          <ChevronDown className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900">{group.title}</p>
                          {group.subtitle && <p className="text-xs text-slate-500">{group.subtitle}</p>}
                          <div className="mt-1">
                            <TotalsLine totals={group.totals} />
                          </div>
                        </div>
                      </button>
                      {open && (
                        <div className="overflow-x-auto border-t border-slate-100">
                          <table className="w-full text-sm">
                            {tableHead}
                            <tbody className="divide-y divide-slate-100">{group.bookings.map((b, i) => renderRow(b, i))}</tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-3 bg-white px-4 py-3">
                  <p className="text-xs text-slate-500">
                    {groups.length} group{groups.length === 1 ? "" : "s"} · {filtered.length} booking{filtered.length === 1 ? "" : "s"}
                  </p>
                  {groupPageCount > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setGroupPage((page) => Math.max(1, page - 1))}
                        disabled={safeGroupPage === 1}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="text-xs font-semibold text-slate-600">
                        Page {safeGroupPage} of {groupPageCount}
                      </span>
                      <button
                        onClick={() => setGroupPage((page) => Math.min(groupPageCount, page + 1))}
                        disabled={safeGroupPage === groupPageCount}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  {tableHead}
                  <tbody className="divide-y divide-slate-100">{paginatedBookings.map((b, i) => renderRow(b, i))}</tbody>
                </table>
                <div className="sticky left-0 flex min-w-full items-center justify-between gap-3 border-t border-primary-100 bg-white px-4 py-3">
                  <p className="text-xs text-slate-500">
                    Showing {(safeBookingPage - 1) * BOOKINGS_PAGE_SIZE + 1}–{Math.min(safeBookingPage * BOOKINGS_PAGE_SIZE, filtered.length)} of {filtered.length}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setBookingPage((page) => Math.max(1, page - 1))}
                      disabled={safeBookingPage === 1}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-xs font-semibold text-slate-600">
                      Page {safeBookingPage} of {bookingPageCount}
                    </span>
                    <button
                      onClick={() => setBookingPage((page) => Math.min(bookingPageCount, page + 1))}
                      disabled={safeBookingPage === bookingPageCount}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {selectedBooking ? (
        <BookingDetailsPanel
          key={selectedBooking.bookingId}
          booking={selectedBooking}
          universityName={selectedBooking.universityId ? universityById.get(selectedBooking.universityId)?.name : undefined}
          isViewer={isViewer}
          rescheduling={reschedulingBooking === selectedBooking.bookingId}
          history={bookingHistory}
          historyLoading={bookingHistoryLoading}
          onClose={() => {
            setSelectedBooking(null);
            setBookingHistory([]);
          }}
          onReschedule={(travelDate) => rescheduleBooking(selectedBooking, travelDate)}
        />
      ) : null}
      <ConfirmDialog
        open={pendingBookingDelete !== null}
        title="Permanently delete booking?"
        description={`Booking ${pendingBookingDelete?.bookingId || ""} will be removed permanently. Payment, referral, and audit records will be retained. This action cannot be undone.`}
        confirmLabel="Delete booking"
        danger
        onCancel={() => setPendingBookingDelete(null)}
        onConfirm={() => (pendingBookingDelete ? deleteCancelledBooking(pendingBookingDelete) : undefined)}
      />
    </div>
  );
}
