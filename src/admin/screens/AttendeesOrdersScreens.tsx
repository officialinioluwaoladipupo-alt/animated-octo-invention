import { useMemo, useState } from "react";
import { AEC_LOCATIONS, DISCIPLINES, naira } from "../../config";
import { useSummit } from "../../store";
import { can } from "../rbac";
import { useAdminConsole } from "../store";
import type { AdminRegistrationExtended, OrderRecord } from "../types";
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
  type ConfirmSpec,
} from "../components/AdminUi";

const PAGE_SIZE = 50;

export function AttendeesScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { attendees, savedViews, referralsList, role } = admin;

  const [search, setSearch] = useState(admin.globalSearch);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [drawerReg, setDrawerReg] = useState<AdminRegistrationExtended | null>(null);
  const [compType, setCompType] = useState("partner");
  const [compReason, setCompReason] = useState("");
  const [viewName, setViewName] = useState("");

  const refCountMap = useMemo(() => {
    const m = new Map<string, number>();
    referralsList.forEach((r) => m.set(r.referrerUid, (m.get(r.referrerUid) || 0) + 1));
    return m;
  }, [referralsList]);

  const filtered = useMemo(() => {
    const q = (search || admin.globalSearch).trim().toLowerCase();
    return attendees.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (countryFilter !== "all" && a.city !== countryFilter) return false;
      if (q) {
        const hay = `${a.email} ${a.displayName} ${a.organization} ${a.paymentReference} ${a.referralCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [admin.globalSearch, attendees, countryFilter, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function toggleSelect(uid: string) {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  async function exportCsv() {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const targetRows =
      selectedUids.size > 0
        ? filtered.filter((r) => selectedUids.has(r.uid))
        : filtered;
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dataset: "attendees", rows: targetRows }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      summit.toast(err.error || "Export failed.", "error");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ctrlbuild-attendees.csv";
    a.click();
    URL.revokeObjectURL(url);
    await admin.writeAudit({
      action: "export_attendees_csv",
      targetCollection: "registrations",
      targetId: "bulk",
      reason: `Exported ${targetRows.length} attendee rows`,
    });
  }

  async function bulkResendAccess() {
    const targets = filtered.filter((r) => selectedUids.has(r.uid)).slice(0, 50);
    if (targets.length === 0) return;
    await admin.sendAdminEmail({
      mode: "single",
      to: targets.map((t) => t.email),
      subject: "[CTRL] + BUILD 2027 — Your pass & access details",
      text: `Hi,\n\nVisit My pass at ${window.location.origin} anytime to view your pass and live room links.\n\n— [CTRL] + BUILD Team`,
    });
  }

  async function exportGdprJson(att: AdminRegistrationExtended) {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const res = await fetch("/api/admin/export-attendee-json", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(att),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gdpr-${att.uid.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await admin.writeAudit({
      action: "gdpr_export_json",
      targetCollection: "registrations",
      targetId: att.uid,
      reason: `Exported personal JSON bundle for ${att.email}`,
    });
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Directory"
        title={`Attendees (${filtered.length})`}
        subtitle="Paginated 50/page. Filter, inspect individual profiles, grant comp passes, or run GDPR exports."
        actions={
          <div className="flex flex-wrap gap-2">
            {can(role, "exports_csv") ? (
              <button type="button" onClick={exportCsv} className={ADMIN_BTN_PRIMARY}>
                Export CSV ({selectedUids.size || filtered.length})
              </button>
            ) : null}
            {selectedUids.size > 0 && can(role, "email_resend_access") ? (
              <button type="button" onClick={bulkResendAccess} className={ADMIN_BTN_OUTLINE}>
                Resend Access (max 50: {Math.min(50, selectedUids.size)})
              </button>
            ) : null}
          </div>
        }
      />

      {/* Filter & Saved Views */}
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search email, name, studio, ref..."
            className={ADMIN_INPUT}
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className={ADMIN_INPUT}
          >
            <option value="all">All Statuses</option>
            <option value="waitlisted">Waitlisted</option>
            <option value="free_live">Free Live</option>
            <option value="paid_standard">Standard Pass</option>
            <option value="paid_pro">Pro Pass</option>
          </select>
          <select
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setPage(1);
            }}
            className={ADMIN_INPUT}
          >
            <option value="all">All Countries</option>
            {AEC_LOCATIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="Save view name..."
              className={ADMIN_INPUT}
            />
            <button
              type="button"
              disabled={!viewName.trim()}
              onClick={async () => {
                await admin.saveView({
                  name: viewName.trim(),
                  scope: "attendees",
                  filters: { status: statusFilter, country: countryFilter, search },
                });
                setViewName("");
              }}
              className={ADMIN_BTN_OUTLINE}
            >
              Save
            </button>
          </div>
        </div>

        {savedViews.filter((v) => v.scope === "attendees").length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/10 pt-2.5">
            <span className="font-space-mono text-[11px] uppercase text-black/60">Saved views:</span>
            {savedViews
              .filter((v) => v.scope === "attendees")
              .map((v) => (
                <div key={v.id} className="inline-flex items-center border border-black/25 bg-[#f8f8f8]">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter(v.filters.status || "all");
                      setCountryFilter(v.filters.country || "all");
                      setSearch(v.filters.search || "");
                      setPage(1);
                    }}
                    className="px-2.5 py-1 font-space-mono text-[12px] text-[#6408cd] hover:bg-[#f4ebff]"
                  >
                    {v.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => admin.deleteView(v.id)}
                    className="border-l border-black/20 px-1.5 py-1 font-space-mono text-[11px] text-black/60 hover:text-red-700"
                  >
                    ✕
                  </button>
                </div>
              ))}
          </div>
        ) : null}
      </Card>

      {/* Detail Drawer */}
      {drawerReg ? (
        <Card
          title={drawerReg.email}
          kicker={`Attendee Detail · UID ${drawerReg.uid.slice(0, 8)}`}
          right={
            <button
              type="button"
              onClick={() => setDrawerReg(null)}
              className={ADMIN_BTN_OUTLINE}
            >
              Close Drawer
            </button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Display Name</span>
              <input
                type="text"
                value={drawerReg.displayName}
                onChange={(e) => setDrawerReg({ ...drawerReg, displayName: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Discipline</span>
              <select
                value={drawerReg.discipline}
                onChange={(e) => setDrawerReg({ ...drawerReg, discipline: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                {DISCIPLINES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Organization</span>
              <input
                type="text"
                value={drawerReg.organization}
                onChange={(e) => setDrawerReg({ ...drawerReg, organization: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Pass Tier</span>
              <select
                value={drawerReg.status}
                onChange={(e) =>
                  setDrawerReg({
                    ...drawerReg,
                    status: e.target.value as AdminRegistrationExtended["status"],
                  })
                }
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="waitlisted">Waitlisted</option>
                <option value="free_live">Free Live</option>
                <option value="paid_standard">Standard Pass</option>
                <option value="paid_pro">Pro Pass</option>
              </select>
            </label>
          </div>

          <label className="mt-3 block">
            <span className="font-space-mono text-[12px] uppercase">Admin Notes</span>
            <input
              type="text"
              value={drawerReg.adminNote || ""}
              onChange={(e) => setDrawerReg({ ...drawerReg, adminNote: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>

          {/* Comp Pass Grant */}
          {can(role, "attendees_edit") ? (
            <div className="mt-4 border-t border-black/15 pt-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Grant / Update Comp Pass
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <select
                  value={compType}
                  onChange={(e) => setCompType(e.target.value)}
                  className={ADMIN_INPUT}
                >
                  <option value="speaker">Speaker Comp</option>
                  <option value="partner">Partner / Sponsor Comp</option>
                  <option value="media">Media Comp</option>
                  <option value="student">Student Comp</option>
                  <option value="moderator">Moderator Comp</option>
                </select>
                <input
                  type="text"
                  value={compReason}
                  onChange={(e) => setCompReason(e.target.value)}
                  placeholder="Comp reason (required)..."
                  className={ADMIN_INPUT}
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={!compReason.trim()}
                    onClick={async () => {
                      await admin.updateAttendeeAudited(
                        drawerReg.uid,
                        {
                          status: "paid_pro",
                          compType,
                          compReason,
                        },
                        `Granted ${compType} Pro comp pass: ${compReason}`,
                      );
                      setCompReason("");
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Grant Pro Comp
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/15 pt-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void exportGdprJson(drawerReg)}
                className={ADMIN_BTN_OUTLINE}
              >
                GDPR Export JSON
              </button>
              {can(role, "data_deletion") ? (
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      level: 3,
                      title: `GDPR Anonymise & Delete: ${drawerReg.email}`,
                      summary:
                        "Irreversibly strips personal identifiers from this record and adds the email to emailSuppression.",
                      typedWord: "DELETE",
                      confirmLabel: "Execute GDPR Erasure",
                      onConfirm: async () => {
                        const ok = await admin.gdprAnonymiseAttendee(drawerReg.uid, drawerReg.email);
                        if (ok) setDrawerReg(null);
                      },
                    })
                  }
                  className={ADMIN_BTN_DANGER}
                >
                  GDPR Delete
                </button>
              ) : null}
            </div>

            {can(role, "attendees_edit") ? (
              <button
                type="button"
                onClick={async () => {
                  await admin.updateAttendeeAudited(
                    drawerReg.uid,
                    {
                      displayName: drawerReg.displayName,
                      discipline: drawerReg.discipline,
                      organization: drawerReg.organization,
                      status: drawerReg.status,
                      adminNote: drawerReg.adminNote || "",
                    },
                    `Updated profile/status for ${drawerReg.email}`,
                  );
                  setDrawerReg(null);
                }}
                className={ADMIN_BTN_PRIMARY}
              >
                Save Changes
              </button>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* Paginated Attendees Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-space-mono text-[12px]">
            <thead>
              <tr className="border-b border-black/20 text-black/65">
                <th className="py-2 pr-2">
                  <input
                    type="checkbox"
                    checked={paged.length > 0 && paged.every((r) => selectedUids.has(r.uid))}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedUids(new Set(paged.map((r) => r.uid)));
                      else setSelectedUids(new Set());
                    }}
                    className="size-4 accent-[#6408cd]"
                  />
                </th>
                <th className="py-2 pr-3">Attendee</th>
                <th className="py-2 pr-3">Country / Role</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Paid</th>
                <th className="py-2 pr-3">Refs</th>
                <th className="py-2 pr-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((att) => (
                <tr key={att.uid} className="border-b border-black/10 hover:bg-[#f8f8f8]">
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      checked={selectedUids.has(att.uid)}
                      onChange={() => toggleSelect(att.uid)}
                      className="size-4 accent-[#6408cd]"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <span className="block font-space-grotesk text-[14px] font-bold">
                      {att.displayName || "—"}
                    </span>
                    <span className="text-black/70">{att.email}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <span>{att.city}</span>
                    <span className="block text-black/60">{att.discipline}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <StatusPill tone={att.status.startsWith("paid") ? "green" : "purple"}>
                      {att.status}
                    </StatusPill>
                    {att.compType ? (
                      <span className="ml-1 font-space-mono text-[11px] uppercase text-[#6408cd]">
                        COMP ({att.compType})
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3">{naira(att.amountPaidNgn || 0)}</td>
                  <td className="py-2 pr-3">{refCountMap.get(att.uid) || 0}</td>
                  <td className="py-2 pr-3">
                    <button
                      type="button"
                      onClick={() => setDrawerReg(att)}
                      className="font-space-mono text-[12px] uppercase text-[#6408cd] underline"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-black/10 pt-3 font-space-mono text-[12px]">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className={ADMIN_BTN_OUTLINE}
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className={ADMIN_BTN_OUTLINE}
            >
              Next
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function OrdersScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { orders, attendees, role } = admin;
  const canResolve = can(role, "orders_resolve");

  const [tab, setTab] = useState<"needs_review" | "all" | "refunded">("all");
  const [inspectRaw, setInspectRaw] = useState<OrderRecord | null>(null);
  const [refundRefInput, setRefundRefInput] = useState("");

  // Combine orders collection + verified registration payment rows for complete visibility
  const needsReview = orders.filter((o) => o.status === "needs_review");
  const visibleOrders =
    tab === "needs_review"
      ? needsReview
      : tab === "refunded"
        ? orders.filter((o) => o.status === "refunded")
        : orders;

  const regTotalCollected = attendees
    .filter((a) => a.refundStatus !== "refunded")
    .reduce((sum, a) => sum + (a.amountPaidNgn || 0), 0);

  async function verifyPaystackNow(order: OrderRecord) {
    const token = await summit.getIdToken();
    if (!token) return;
    const res = await fetch("/api/admin/verify-paystack", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reference: order.reference }),
    });
    const data = (await res.json()) as {
      status?: string;
      gatewayResponse?: string;
      error?: string;
    };
    if (!res.ok) {
      summit.toast(data.error || "Paystack check failed.", "error");
      return;
    }
    await admin.updateOrderAudited(
      order.id,
      {
        status: data.status === "success" ? "verified" : "needs_review",
        paystackRaw: JSON.stringify(data),
      },
      `Paystack verify check: ${data.status}`,
    );
  }

  async function exportOrdersCsv() {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dataset: "orders", rows: visibleOrders }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ctrlbuild-orders.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Paystack Ledger"
        title="Orders, Paystack Verification & Refunds"
        subtitle="Inspect webhooks, verify pending payments directly against Paystack, or issue Level 3 refunds."
        actions={
          can(role, "exports_orders") ? (
            <button type="button" onClick={exportOrdersCsv} className={ADMIN_BTN_PRIMARY}>
              Export Orders CSV
            </button>
          ) : null
        }
      />

      {/* Reconciliation Summary */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card title="Registrations Settled" kicker="Firestore Sum">
          <p className="font-jost text-[28px] font-medium">{naira(regTotalCollected)}</p>
        </Card>
        <Card title="Needs Review Queue" kicker="Exceptions">
          <p className="font-jost text-[28px] font-medium text-red-700">{needsReview.length}</p>
        </Card>
        <Card title="Orders Recorded" kicker="Ledger Count">
          <p className="font-jost text-[28px] font-medium">{orders.length}</p>
        </Card>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["needs_review", `Needs Review (${needsReview.length})`],
            ["all", `All Orders (${orders.length})`],
            ["refunded", "Refunded"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={tab === k ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
          >
            {lbl}
          </button>
        ))}
      </div>

      {inspectRaw ? (
        <Card
          title={`Order ${inspectRaw.reference}`}
          kicker="Paystack Payload & Settlement"
          right={
            <button
              type="button"
              onClick={() => setInspectRaw(null)}
              className={ADMIN_BTN_OUTLINE}
            >
              Close
            </button>
          }
        >
          <pre className="max-h-56 overflow-auto border border-black/20 bg-[#f6f6f6] p-3 font-space-mono text-[12px]">
            {inspectRaw.paystackRaw || JSON.stringify(inspectRaw, null, 2)}
          </pre>

          {canResolve ? (
            <div className="mt-4 space-y-3 border-t border-black/15 pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void verifyPaystackNow(inspectRaw)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Verify with Paystack Now
                </button>
                <button
                  type="button"
                  onClick={() =>
                    admin.updateOrderAudited(
                      inspectRaw.id,
                      { status: "verified" },
                      "Finance manually accepted order",
                    )
                  }
                  className={ADMIN_BTN_OUTLINE}
                >
                  Mark Verified / Accept
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <input
                  type="text"
                  value={refundRefInput}
                  onChange={(e) => setRefundRefInput(e.target.value)}
                  placeholder="Paystack refund ref..."
                  className={`${ADMIN_INPUT} max-w-[260px]`}
                />
                <button
                  type="button"
                  disabled={!refundRefInput.trim()}
                  onClick={() =>
                    onRequestConfirm({
                      level: 3,
                      title: `Mark Order ${inspectRaw.reference} Refunded`,
                      summary: `Marks order and attendee ${inspectRaw.email} as REFUNDED with Paystack reference ${refundRefInput}.`,
                      typedWord: "REFUND",
                      confirmLabel: "Confirm Refund",
                      onConfirm: async (reason) => {
                        await admin.updateOrderAudited(
                          inspectRaw.id,
                          { status: "refunded", refundReference: refundRefInput.trim() },
                          reason,
                        );
                        await admin.updateAttendeeAudited(
                          inspectRaw.uid,
                          { refundStatus: "refunded" },
                          `Order refunded (${refundRefInput.trim()})`,
                        );
                        setInspectRaw(null);
                      },
                    })
                  }
                  className={ADMIN_BTN_DANGER}
                >
                  Mark Refunded
                </button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card>
        {visibleOrders.length === 0 ? (
          <p className="font-switzer text-[14px] text-black/65">
            No orders in this queue yet. Completed & flagged Paystack transactions appear here in real time.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/20 text-black/65">
                  <th className="py-2 pr-3">Reference</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Tier</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((ord) => (
                  <tr key={ord.id} className="border-b border-black/10">
                    <td className="py-2 pr-3 font-bold">{ord.reference}</td>
                    <td className="py-2 pr-3">{ord.email}</td>
                    <td className="py-2 pr-3 uppercase">
                      {ord.tier} ({ord.priceType})
                    </td>
                    <td className="py-2 pr-3">{naira(ord.amountNgn)}</td>
                    <td className="py-2 pr-3">
                      <StatusPill
                        tone={
                          ord.status === "verified" || ord.status === "paid"
                            ? "green"
                            : ord.status === "needs_review" || ord.status === "refunded"
                              ? "red"
                              : "amber"
                        }
                      >
                        {ord.status}
                      </StatusPill>
                    </td>
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => setInspectRaw(ord)}
                        className="uppercase text-[#6408cd] underline"
                      >
                        Inspect / Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
