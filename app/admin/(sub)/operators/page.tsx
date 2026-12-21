"use client";

import OperatorMediaReview from "./OperatorMediaReview";
import AddOperatorForm from "./AddOperatorForm";
import { useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { daysUntilExpiry } from "@/lib/documentExpiry";
import Badge from "@/app/components/ui/Badge";
import { operatorApplicationStatusTone, operatorDocumentStatusTone } from "@/lib/statusTones";

type Operator = {
  id: string;
  legal_name: string;
  display_name: string;
  is_individual: boolean;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  application_status: string;
  status: string;
  created_at: string;
  commission_percent?: number | string | null;
};

type OperatorDocument = {
  id: string;
  operatorId: string;
  subjectType: string;
  documentType: string;
  status: string;
  expiresAt: string | null;
  rejectionReason: string | null;
  signedUrl: string | null;
  createdAt: string;
};

type Vehicle = {
  id: string;
  service_type: string;
  registration_number: string;
  make: string | null;
  model: string | null;
  status: string;
  display_name?: string | null;
};

type Driver = {
  id: string;
  full_name: string;
  phone: string;
  license_number: string;
  status: string;
};

type ServiceApproval = {
  id: string;
  service_type: string;
  status: string;
  notes: string | null;
};

const SERVICE_APPROVAL_ADMIN_ACTIONS: Record<string, { label: string; next: string }[]> = {
  pending: [
    { label: "Approve", next: "approved" },
    { label: "Reject", next: "rejected" },
  ],
  approved: [{ label: "Suspend", next: "suspended" }],
  suspended: [{ label: "Reinstate", next: "approved" }],
  rejected: [{ label: "Approve", next: "approved" }],
};

const VEHICLE_ADMIN_ACTIONS: Record<string, { label: string; next: string }[]> = {
  pending: [
    { label: "Verify", next: "active" },
    { label: "Suspend", next: "suspended" },
  ],
  active: [{ label: "Suspend", next: "suspended" }],
  maintenance: [{ label: "Suspend", next: "suspended" }],
  // E5: reactivate once a valid replacement document has been verified.
  expired_documents: [
    { label: "Reactivate", next: "active" },
    { label: "Suspend", next: "suspended" },
  ],
  suspended: [{ label: "Reinstate", next: "active" }],
};

const OPERATOR_STATUS_ACTIONS: Record<string, { label: string; next: string }[]> = {
  active: [
    { label: "Pause", next: "paused" },
    { label: "Suspend", next: "suspended" },
    { label: "Close", next: "closed" },
  ],
  paused: [
    { label: "Reinstate", next: "active" },
    { label: "Suspend", next: "suspended" },
    { label: "Close", next: "closed" },
  ],
  suspended: [
    { label: "Reinstate", next: "active" },
    { label: "Close", next: "closed" },
  ],
  closed: [{ label: "Reinstate", next: "active" }],
};

const DRIVER_ADMIN_ACTIONS: Record<string, { label: string; next: string }[]> = {
  pending: [
    { label: "Verify", next: "verified" },
    { label: "Suspend", next: "suspended" },
  ],
  verified: [{ label: "Suspend", next: "suspended" }],
  inactive: [{ label: "Suspend", next: "suspended" }],
  // E5: reactivate once a valid replacement licence has been verified.
  expired_licence: [
    { label: "Reactivate", next: "verified" },
    { label: "Suspend", next: "suspended" },
  ],
  suspended: [{ label: "Reinstate", next: "verified" }],
};

const APPLICATION_FILTERS = ["all", "submitted", "under_review", "changes_required", "approved", "rejected"];

export default function AdminOperatorsPage() {
  const [operators, setOperators] = useState<Operator[]>([]);
  const [filter, setFilter] = useState("submitted");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<OperatorDocument[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [serviceApprovals, setServiceApprovals] = useState<ServiceApproval[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  // Inline commission editor for one operator at a time.
  const [commissionEdit, setCommissionEdit] = useState<{ operatorId: string; value: string } | null>(null);

  const loadOperators = async () => {
    setLoading(true);
    setError("");
    try {
      const query = filter === "all" ? "" : `?applicationStatus=${filter}`;
      const response = await authFetch(`/api/admin/operators${query}`);
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Unable to load operators");
        return;
      }
      setOperators(result.operators);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load operators");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadOperators();
    }, 0);
    return () => window.clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const loadDocumentsFor = async (operatorId: string) => {
    setDocumentsLoading(true);
    try {
      const [documentsRes, fleetRes, serviceApprovalsRes] = await Promise.all([
        authFetch(`/api/admin/operators/documents?operatorId=${operatorId}`),
        authFetch(`/api/admin/operators/fleet?operatorId=${operatorId}`),
        authFetch(`/api/admin/operators/service-approvals?operatorId=${operatorId}`),
      ]);
      const [documentsResult, fleetResult, serviceApprovalsResult] = await Promise.all([documentsRes.json(), fleetRes.json(), serviceApprovalsRes.json()]);
      if (documentsResult.success) setDocuments(documentsResult.documents);
      if (fleetResult.success) {
        setVehicles(fleetResult.vehicles);
        setDrivers(fleetResult.drivers);
      }
      if (serviceApprovalsResult.success) setServiceApprovals(serviceApprovalsResult.serviceApprovals);
    } finally {
      setDocumentsLoading(false);
    }
  };

  // Links from the work queue (?operator=<id>) open that operator's fleet
  // and documents straight away, whatever its application status.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("operator");
    if (!requested) return;
    const timeoutId = window.setTimeout(() => {
      setFilter("all");
      setExpandedId(requested);
      void loadDocumentsFor(requested);
      window.setTimeout(() => document.getElementById(`operator-${requested}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 800);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const toggleExpand = async (operatorId: string) => {
    if (expandedId === operatorId) {
      setExpandedId(null);
      return;
    }

    setExpandedId(operatorId);
    await loadDocumentsFor(operatorId);
  };

  const updateFleetEntity = async (entityType: "vehicle" | "driver", entityId: string, status: string) => {
    setActionError("");
    const response = await authFetch("/api/admin/operators/fleet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType, entityId, status }),
    });
    const result = await response.json();
    if (!result.success) {
      setActionError(result.error || "Action failed");
      return;
    }
    if (expandedId) await loadDocumentsFor(expandedId);
  };

  const updateServiceApproval = async (serviceApprovalId: string, status: string) => {
    setActionError("");
    const response = await authFetch("/api/admin/operators/service-approvals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceApprovalId, status }),
    });
    const result = await response.json();
    if (!result.success) {
      setActionError(result.error || "Action failed");
      return;
    }
    if (expandedId) await loadDocumentsFor(expandedId);
  };

  const updateOperator = async (operatorId: string, payload: Record<string, unknown>) => {
    setActionError("");
    const response = await authFetch("/api/admin/operators", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operatorId, ...payload }),
    });
    const result = await response.json();
    if (!result.success) {
      setActionError(result.error || "Action failed");
      return;
    }
    await loadOperators();
  };

  const reviewDocument = async (documentId: string, status: "verified" | "rejected") => {
    setActionError("");
    let rejectionReason: string | undefined;
    if (status === "rejected") {
      rejectionReason = window.prompt("Reason for rejecting this document?") || undefined;
      if (!rejectionReason || rejectionReason.length < 5) {
        setActionError("A rejection reason of at least 5 characters is required");
        return;
      }
    }

    const response = await authFetch("/api/admin/operators/documents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, status, rejectionReason }),
    });
    const result = await response.json();
    if (!result.success) {
      setActionError(result.error || "Action failed");
      return;
    }
    if (expandedId) await loadDocumentsFor(expandedId);
  };

  return (
    <div className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-800">Operators</h1>
          <p className="mt-1 text-sm text-gray-600">Add bus companies, and review new applications and their documents.</p>
        </div>
        {!showAddForm && (
          <button onClick={() => setShowAddForm(true)} className="btn-primary">
            + Add operator
          </button>
        )}
      </div>

      {showAddForm && (
        <AddOperatorForm
          onClose={() => setShowAddForm(false)}
          onCreated={() => {
            // Show the new operator in the list whichever way it was added.
            if (filter === "all") void loadOperators();
            else setFilter("all");
          }}
        />
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {APPLICATION_FILTERS.map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold capitalize ${
              filter === value ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-700"
            }`}
          >
            {value.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {actionError && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</p>}

      <div className="mt-6 space-y-3">
        {loading && <p className="text-sm text-gray-500">Loading…</p>}
        {!loading && operators.length === 0 && <p className="text-sm text-gray-500">No operators match this filter.</p>}

        {operators.map((operator) => (
          <div key={operator.id} id={`operator-${operator.id}`} className="surface-card scroll-mt-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-bold text-gray-800">{operator.display_name}</p>
                <p className="text-sm text-gray-500">{operator.legal_name}</p>
                <p className="mt-1 text-sm text-gray-600">
                  {operator.contact_name} · {operator.contact_email} · {operator.contact_phone}
                </p>
                {commissionEdit?.operatorId === operator.id ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-1 text-gray-700">
                      Commission
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={0.5}
                        value={commissionEdit.value}
                        onChange={(e) => setCommissionEdit({ operatorId: operator.id, value: e.target.value })}
                        className="w-20 rounded-lg border border-gray-200 px-2 py-1"
                        aria-label="Commission percent"
                      />
                      %
                    </label>
                    <button
                      onClick={async () => {
                        await updateOperator(operator.id, { commissionPercent: Number(commissionEdit.value) });
                        setCommissionEdit(null);
                      }}
                      className="btn-primary px-3 py-1 text-xs"
                    >
                      Save
                    </button>
                    <button onClick={() => setCommissionEdit(null)} className="btn-secondary px-3 py-1 text-xs">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-gray-600">
                    Commission on transfers &amp; car hire: <strong>{Number(operator.commission_percent ?? 10)}%</strong>{" "}
                    <button
                      onClick={() => setCommissionEdit({ operatorId: operator.id, value: String(Number(operator.commission_percent ?? 10)) })}
                      className="ml-1 text-xs font-semibold text-primary-700 underline"
                    >
                      Change
                    </button>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={operatorApplicationStatusTone(operator.application_status)}>{operator.application_status.replace(/_/g, " ")}</Badge>
                <Badge tone="neutral">{operator.status}</Badge>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`/admin/operators/${operator.id}`} className="btn-primary">
                Open operator page
              </Link>
              <button onClick={() => toggleExpand(operator.id)} className="btn-secondary">
                {expandedId === operator.id ? "Hide details" : "Review fleet & documents"}
              </button>
              {operator.application_status !== "approved" && (
                <button onClick={() => updateOperator(operator.id, { applicationStatus: "approved" })} className="btn-primary">
                  Approve
                </button>
              )}
              {operator.application_status !== "rejected" && (
                <button onClick={() => updateOperator(operator.id, { applicationStatus: "rejected" })} className="btn-secondary">
                  Reject
                </button>
              )}
              {(OPERATOR_STATUS_ACTIONS[operator.status] ?? []).map((action) => (
                <button
                  key={action.label}
                  onClick={() => {
                    if (action.next === "suspended") {
                      const reason = window.prompt("Reason for suspending this operator?");
                      if (reason && reason.length >= 5) updateOperator(operator.id, { status: "suspended", suspensionReason: reason });
                      return;
                    }
                    if (action.next === "closed" && !window.confirm(`Close ${operator.display_name}? This operator will no longer be able to take bookings.`)) {
                      return;
                    }
                    updateOperator(operator.id, { status: action.next });
                  }}
                  className="btn-secondary"
                >
                  {action.label}
                </button>
              ))}
            </div>

            {expandedId === operator.id && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                {documentsLoading && <p className="text-sm text-gray-500">Loading…</p>}

                {!documentsLoading && serviceApprovals.length > 0 && (
                  <div className="mb-4 space-y-2">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">Services</h3>
                    {serviceApprovals.map((service) => (
                      <div key={service.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 px-4 py-3">
                        <p className="text-sm font-semibold capitalize text-gray-800">{service.service_type.replace(/_/g, " ")}</p>
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">{service.status}</Badge>
                          {(SERVICE_APPROVAL_ADMIN_ACTIONS[service.status] ?? []).map((action) => (
                            <button
                              key={action.label}
                              onClick={() => updateServiceApproval(service.id, action.next)}
                              className="btn-secondary px-3 py-1 text-xs"
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!documentsLoading && (vehicles.length > 0 || drivers.length > 0) && (
                  <div className="mb-4 space-y-2">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">Fleet</h3>
                    {vehicles.map((vehicle) => (
                      <div key={vehicle.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 px-4 py-3">
                        <p className="text-sm font-semibold text-gray-800">
                          {vehicle.registration_number} {vehicle.make && `· ${vehicle.make} ${vehicle.model ?? ""}`}
                        </p>
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">{vehicle.status}</Badge>
                          {(VEHICLE_ADMIN_ACTIONS[vehicle.status] ?? []).map((action) => (
                            <button
                              key={action.label}
                              onClick={() => updateFleetEntity("vehicle", vehicle.id, action.next)}
                              className="btn-secondary px-3 py-1 text-xs"
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                    {drivers.map((driver) => (
                      <div key={driver.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 px-4 py-3">
                        <p className="text-sm font-semibold text-gray-800">
                          {driver.full_name} · {driver.license_number}
                        </p>
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">{driver.status}</Badge>
                          {(DRIVER_ADMIN_ACTIONS[driver.status] ?? []).map((action) => (
                            <button
                              key={action.label}
                              onClick={() => updateFleetEntity("driver", driver.id, action.next)}
                              className="btn-secondary px-3 py-1 text-xs"
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <OperatorMediaReview key={operator.id} operatorId={operator.id} vehicles={vehicles} />

                <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">Documents</h3>
                {!documentsLoading && documents.length === 0 && <p className="text-sm text-gray-500">No documents uploaded yet.</p>}
                <div className="mt-2 space-y-2">
                  {documents.map((doc) => (
                    <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold capitalize text-gray-800">{doc.documentType.replace(/_/g, " ")}</p>
                        {doc.signedUrl && (
                          <a href={doc.signedUrl} target="_blank" rel="noreferrer" className="text-xs text-primary-600 underline">
                            View document
                          </a>
                        )}
                        {doc.expiresAt && doc.status !== "replaced" && (
                          <p
                            className={`text-xs ${
                              (daysUntilExpiry(doc.expiresAt) ?? 99) < 0
                                ? "text-red-600"
                                : (daysUntilExpiry(doc.expiresAt) ?? 99) <= 30
                                  ? "text-orange-600"
                                  : "text-gray-500"
                            }`}
                          >
                            {(daysUntilExpiry(doc.expiresAt) ?? 0) < 0 ? "Expired" : "Expires"} {doc.expiresAt.slice(0, 10)}
                            {(daysUntilExpiry(doc.expiresAt) ?? 99) >= 0 && (daysUntilExpiry(doc.expiresAt) ?? 99) <= 30
                              ? ` · in ${daysUntilExpiry(doc.expiresAt)} day(s)`
                              : ""}
                          </p>
                        )}
                        {doc.rejectionReason && <p className="text-xs text-red-600">{doc.rejectionReason}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={operatorDocumentStatusTone(doc.status)}>{doc.status}</Badge>
                        {doc.status === "pending" && (
                          <>
                            <button onClick={() => reviewDocument(doc.id, "verified")} className="btn-secondary px-3 py-1 text-xs">
                              Verify
                            </button>
                            <button onClick={() => reviewDocument(doc.id, "rejected")} className="btn-secondary px-3 py-1 text-xs">
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
