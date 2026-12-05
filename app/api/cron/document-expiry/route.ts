import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError, logInfo, logWarn } from "@/lib/logger";
import { planExpiryUpdates, type ExpiryDocument } from "@/lib/documentExpiry";
import {
  notifyAdminOfDocumentExpiry,
  notifyOperatorOfDocumentExpiry,
  type DocumentExpiryNotice,
} from "@/lib/operatorNotifications";

export const runtime = "nodejs";

// Same bearer-token check as app/api/cron/expire-bookings/route.ts.
function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

type Row = ExpiryDocument;

async function auditSystemChange(entry: {
  action: string;
  entityType: string;
  entityId: string;
  operatorId: string;
  previousStatus: string;
  newStatus: string;
  metadata?: Record<string, unknown>;
}) {
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: null,
    actor_role: "system",
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    operator_id: entry.operatorId,
    previous_value: { status: entry.previousStatus },
    new_value: { status: entry.newStatus },
    metadata: { source: "cron:document-expiry", ...(entry.metadata ?? {}) },
  });
  if (error) logError("Failed to write document-expiry audit log", { error: error.message, entityId: entry.entityId });
}

// Moves documents to the status planExpiryUpdates() chose, guarded on the
// status we read so a concurrent admin review is never overwritten.
async function applyDocumentStatus(docs: Row[], newStatus: string): Promise<Row[]> {
  if (!docs.length) return [];
  const byStatus = new Map<string, Row[]>();
  for (const doc of docs) byStatus.set(doc.status, [...(byStatus.get(doc.status) ?? []), doc]);

  const changed: Row[] = [];
  for (const [currentStatus, group] of byStatus) {
    const { data, error } = await supabaseAdmin
      .from("operator_documents")
      .update({ status: newStatus })
      .in("id", group.map((doc) => doc.id))
      .eq("status", currentStatus)
      .select("id");
    if (error) {
      logError("Failed to update document status", { newStatus, error: error.message });
      continue;
    }
    const updatedIds = new Set((data ?? []).map((row) => String(row.id)));
    changed.push(...group.filter((doc) => updatedIds.has(doc.id)));
  }
  return changed;
}

// E4/E5/D6 daily sweep — see lib/documentExpiry.ts for the rules.
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!expected || !provided || !timingSafeStringEqual(provided, expected)) {
    logWarn("Cron document-expiry rejected: missing or invalid bearer token");
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const { data: rows, error } = await supabaseAdmin
    .from("operator_documents")
    .select("id, operator_id, subject_type, subject_id, document_type, status, expires_at, created_at")
    .in("status", ["verified", "expiring"]);
  if (error) {
    logError("Cron document-expiry failed to load documents", { error: error.message });
    return NextResponse.json({ success: false }, { status: 500 });
  }

  const plan = planExpiryUpdates((rows ?? []) as Row[]);
  const expiring = await applyDocumentStatus(plan.toExpiring, "expiring");
  const expired = await applyDocumentStatus(plan.toExpired, "expired");
  const replaced = await applyDocumentStatus(plan.toReplaced, "replaced");

  for (const [docs, newStatus, action] of [
    [expiring, "expiring", "document_expiring"],
    [expired, "expired", "document_expired"],
    [replaced, "replaced", "document_replaced"],
  ] as const) {
    await Promise.all(
      docs.map((doc) =>
        auditSystemChange({
          action,
          entityType: "operator_document",
          entityId: doc.id,
          operatorId: doc.operator_id,
          previousStatus: doc.status,
          newStatus,
          metadata: { expiresAt: doc.expires_at, documentType: doc.document_type },
        })
      )
    );
  }

  // E5: an expired vehicle/driver document puts that vehicle/driver on hold.
  // Business-level documents never auto-pause the operator.
  const expiredVehicleIds = Array.from(new Set(expired.filter((d) => d.subject_type === "vehicle").map((d) => d.subject_id)));
  const expiredDriverIds = Array.from(new Set(expired.filter((d) => d.subject_type === "driver").map((d) => d.subject_id)));

  let heldVehicles: { id: string; operator_id: string; previousStatus: string }[] = [];
  if (expiredVehicleIds.length) {
    const { data: before } = await supabaseAdmin
      .from("vehicles")
      .select("id, status")
      .in("id", expiredVehicleIds)
      .in("status", ["active", "maintenance"]);
    const previousById = new Map((before ?? []).map((v) => [String(v.id), String(v.status)]));
    const { data, error: vehicleError } = await supabaseAdmin
      .from("vehicles")
      .update({ status: "expired_documents" })
      .in("id", expiredVehicleIds)
      .in("status", ["active", "maintenance"])
      .select("id, operator_id");
    if (vehicleError) logError("Failed to hold vehicles with expired documents", { error: vehicleError.message });
    heldVehicles = (data ?? []).map((v) => ({
      id: String(v.id),
      operator_id: String(v.operator_id),
      previousStatus: previousById.get(String(v.id)) ?? "active",
    }));
  }

  let heldDrivers: { id: string; operator_id: string }[] = [];
  if (expiredDriverIds.length) {
    const { data, error: driverError } = await supabaseAdmin
      .from("drivers")
      .update({ status: "expired_licence" })
      .in("id", expiredDriverIds)
      .eq("status", "verified")
      .select("id, operator_id");
    if (driverError) logError("Failed to hold drivers with expired documents", { error: driverError.message });
    heldDrivers = (data ?? []) as typeof heldDrivers;
  }

  await Promise.all([
    ...heldVehicles.map((vehicle) =>
      auditSystemChange({
        action: "hold_vehicle_expired_documents",
        entityType: "vehicle",
        entityId: vehicle.id,
        operatorId: vehicle.operator_id,
        previousStatus: vehicle.previousStatus,
        newStatus: "expired_documents",
      })
    ),
    ...heldDrivers.map((driver) =>
      auditSystemChange({
        action: "hold_driver_expired_licence",
        entityType: "driver",
        entityId: driver.id,
        operatorId: driver.operator_id,
        previousStatus: "verified",
        newStatus: "expired_licence",
      })
    ),
  ]);

  // Emails: once per state change, grouped by operator.
  const noticeDocs = [...expiring.map((d) => ({ doc: d, state: "expiring" as const })), ...expired.map((d) => ({ doc: d, state: "expired" as const }))];
  if (noticeDocs.length) {
    const operatorIds = Array.from(new Set(noticeDocs.map(({ doc }) => doc.operator_id)));
    const vehicleIds = noticeDocs.filter(({ doc }) => doc.subject_type === "vehicle").map(({ doc }) => doc.subject_id);
    const driverIds = noticeDocs.filter(({ doc }) => doc.subject_type === "driver").map(({ doc }) => doc.subject_id);

    const [operatorsRes, vehiclesRes, driversRes] = await Promise.all([
      supabaseAdmin.from("operators").select("id, display_name").in("id", operatorIds),
      vehicleIds.length
        ? supabaseAdmin.from("vehicles").select("id, registration_number").in("id", vehicleIds)
        : Promise.resolve({ data: [] as { id: string; registration_number: string }[] }),
      driverIds.length
        ? supabaseAdmin.from("drivers").select("id, full_name").in("id", driverIds)
        : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    ]);
    const operatorName = new Map((operatorsRes.data ?? []).map((o) => [String(o.id), String(o.display_name)]));
    const vehicleLabel = new Map((vehiclesRes.data ?? []).map((v) => [String(v.id), `Vehicle ${v.registration_number}`]));
    const driverLabel = new Map((driversRes.data ?? []).map((d) => [String(d.id), `Driver ${d.full_name}`]));

    const byOperator = new Map<string, DocumentExpiryNotice[]>();
    for (const { doc, state } of noticeDocs) {
      const subjectLabel =
        doc.subject_type === "vehicle"
          ? vehicleLabel.get(doc.subject_id) ?? "Vehicle"
          : doc.subject_type === "driver"
            ? driverLabel.get(doc.subject_id) ?? "Driver"
            : "Business";
      const notice: DocumentExpiryNotice = {
        documentType: doc.document_type,
        subjectType: doc.subject_type,
        subjectLabel,
        expiresAt: doc.expires_at ?? "",
        state,
      };
      byOperator.set(doc.operator_id, [...(byOperator.get(doc.operator_id) ?? []), notice]);
    }

    await Promise.allSettled([
      ...Array.from(byOperator.entries()).map(([operatorId, notices]) => notifyOperatorOfDocumentExpiry(operatorId, notices)),
      notifyAdminOfDocumentExpiry(
        Array.from(byOperator.entries()).map(([operatorId, notices]) => ({
          operatorName: operatorName.get(operatorId) ?? operatorId,
          notices,
        })),
        { vehicles: heldVehicles.length, drivers: heldDrivers.length }
      ),
    ]);
  }

  const result = {
    expiring: expiring.length,
    expired: expired.length,
    replaced: replaced.length,
    vehiclesHeld: heldVehicles.length,
    driversHeld: heldDrivers.length,
  };
  logInfo("Cron document-expiry completed", result);
  return NextResponse.json({ success: true, ...result });
}
