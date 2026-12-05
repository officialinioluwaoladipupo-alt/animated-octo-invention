import { useMemo, useState } from "react";
import { AEC_LOCATIONS, DISCIPLINES, naira } from "../../config";
import { useSummit } from "../../store";
import { computeRevenueMetrics, resolveOrderChargeNgn } from "../revenue";
import { can, maskEmail } from "../rbac";
import { useAdminConsole } from "../store";
import type { AdminRegistrationExtended, OrderRecord } from "../types";
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  EmptyState,
  SectionHeader,
  StatusPill,
  SummaryStrip,
  TabBar,
  type ConfirmSpec,
} from "../components/AdminUi";

const PAGE_SIZE = 50;

const ORDER_REASON_CODES = [
  "AMOUNT_MISMATCH",
  "DUPLICATE_PAYMENT",
  "LATE_AFTER_HOLD",
  "UNKNOWN_REFERENCE",
  "EMAIL_MISMATCH",
  "CURRENCY_MISMATCH",
  "SIGNATURE_INVALID",
] as const;

function describeAccessSummary(att: AdminRegistrationExtended): string[] {
  if (att.anonymised) {
    return ["Account erased / merged — zero site or vault access."];
  }
  if (att.refundStatus === "refunded") {
    return ["Refunded order — paid privileges revoked; waitlist announcements only."];
  }
  if (att.status === "paid_pro") {
    return [
      "Build Day (21 Aug) + Summit Days 1–2 (17–18 Sep) Zoom rooms",
      "Pro Executive Roundtables + Private Practitioner Directory",
      "Full Benchmark Report PDF + Lifetime Replays Vault + Certificate",
    ];
  }
  if (att.status === "paid_standard") {
    return [
      "Build Day (21 Aug) + Summit Days 1–2 (17–18 Sep) Zoom rooms",
      "All Replays Vault + Resource Templates + Completion Certificate",
    ];
  }
  if (att.status === "free_live") {
    return [
      "Summit Days 1–2 live YouTube stream only (no Build Day workshop, no replays).",
    ];
  }
  return [
    "Waitlist status — release updates & 72-hour Early Bird priority window when open.",
  ];
}

export function AttendeesScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { attendees, sponsors, speakers, savedViews, referralsList, role } = admin;
  const isSupport = role === "support";
  const isOwner = role === "owner";
  const canEdit = can(role, "attendees_edit");

  const [search, setSearch] = useState(admin.globalSearch);
  const [segmentTab, setSegmentTab] = useState<
    "all" | "waitlisted" | "free_live" | "paid_standard" | "paid_pro" | "comp" | "refund_requested"
  >("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [consentFilter, setConsentFilter] = useState<"all" | "updates_only" | "partners_only">("all");
  const [page, setPage] = useState(1);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [drawerReg, setDrawerReg] = useState<AdminRegistrationExtended | null>(null);
  const [drawerTab, setDrawerTab] = useState<"profile" | "comp" | "privacy">("profile");
  const [showTableOpts, setShowTableOpts] = useState(false);
  const [revealedEmails, setRevealedEmails] = useState<Record<string, string>>({});

  // Column toggles
  const [showCols, setShowCols] = useState({
    country: true,
    paid: true,
    refs: true,
    consent: true,
  });

  // Comp pass dialog state
  const [compType, setCompType] = useState("partner");
  const [compTier, setCompTier] = useState<"paid_pro" | "paid_standard">("paid_pro");
  const [compLinkedId, setCompLinkedId] = useState("");
  const [compReason, setCompReason] = useState("");
  const [overrideCap, setOverrideCap] = useState(false);

  // Change email / manual tier / merge / preview state inside drawer
  const [newEmailInput, setNewEmailInput] = useState("");
  const [newEmailReason, setNewEmailReason] = useState("");
  const [manualTierTarget, setManualTierTarget] = useState<
    "waitlisted" | "free_live" | "paid_standard" | "paid_pro"
  >("paid_standard");
  const [mergeTargetUid, setMergeTargetUid] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [viewName, setViewName] = useState("");

  const refCountMap = useMemo(() => {
    const m = new Map<string, number>();
    referralsList.forEach((r) => m.set(r.referrerUid, (m.get(r.referrerUid) || 0) + 1));
    return m;
  }, [referralsList]);

  const countsBySeg = useMemo(() => {
    const c = {
      all: attendees.length,
      waitlisted: 0,
      free_live: 0,
      paid_standard: 0,
      paid_pro: 0,
      comp: 0,
      refund_requested: 0,
    };
    attendees.forEach((a) => {
      if (a.status === "waitlisted") c.waitlisted += 1;
      if (a.status === "free_live") c.free_live += 1;
      if (a.status === "paid_standard") c.paid_standard += 1;
      if (a.status === "paid_pro") c.paid_pro += 1;
      if (a.compType) c.comp += 1;
      if (a.refundStatus === "requested") c.refund_requested += 1;
    });
    return c;
  }, [attendees]);

  const filtered = useMemo(() => {
    const q = (search || admin.globalSearch).trim().toLowerCase();
    return attendees.filter((a) => {
      if (segmentTab === "comp") {
        if (!a.compType) return false;
      } else if (segmentTab === "refund_requested") {
        if (a.refundStatus !== "requested") return false;
      } else if (segmentTab !== "all" && a.status !== segmentTab) {
        return false;
      }
      if (countryFilter !== "all" && a.city !== countryFilter) return false;
      if (consentFilter === "updates_only" && !a.updatesOptIn) return false;
      if (consentFilter === "partners_only" && !a.partnerShareOptIn) return false;
      if (q) {
        const aliases = Array.isArray(a.emailAliases) ? a.emailAliases.join(" ") : "";
        const hay = `${a.email} ${aliases} ${a.displayName} ${a.organization} ${a.paymentReference} ${a.referralCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [admin.globalSearch, attendees, consentFilter, countryFilter, search, segmentTab]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function displayEmail(att: AdminRegistrationExtended): string {
    if (revealedEmails[att.uid]) return revealedEmails[att.uid];
    if (isSupport) return maskEmail(att.email || "");
    return att.email;
  }

  function toggleSelect(uid: string) {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  function requestExportCsv() {
    const targetRows =
      selectedUids.size > 0
        ? filtered.filter((r) => selectedUids.has(r.uid))
        : filtered;

    onRequestConfirm({
      level: 2,
      title: `Export ${targetRows.length} Attendees CSV`,
      summary: `Exports filtered attendee records (Consent filter: ${consentFilter}). Requires step-up auth and a written export justification.`,
      requireReason: true,
      confirmLabel: "Download CSV",
      onConfirm: async (reason) => {
        const ok = await admin.requireRecentAuth();
        if (!ok) return;
        const token = await summit.getIdToken();
        if (!token) return;
        const res = await fetch("/api/admin/export-csv", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            dataset: "attendees",
            rows: targetRows,
            reason,
            consentFilter,
          }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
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
        summit.toast(`Exported ${targetRows.length} attendee rows.`, "success");
      },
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

  async function openDrawer(att: AdminRegistrationExtended) {
    setDrawerReg({ ...att });
    setDrawerTab("profile");
    setNewEmailInput("");
    setNewEmailReason("");
    setManualTierTarget(att.status);
    setMergeTargetUid("");
    setPreviewUrl(null);
  }

  async function handlePreviewAsAttendee(att: AdminRegistrationExtended) {
    const tok = await admin.createPreviewTokenServer({
      phase: admin.config.phase,
      status: att.status,
      simEarlyRemaining: admin.config.standardEbRemaining,
      includeDrafts: false,
    });
    if (tok) {
      setPreviewUrl(`${window.location.origin}/?preview=${encodeURIComponent(tok)}`);
    } else {
      setPreviewUrl(`${window.location.origin}/?previewStatus=${encodeURIComponent(att.status)}`);
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Guests & Revenue · Attendees"
        title={`Attendees (${filtered.length})`}
        subtitle="Inspect profiles, grant comp passes, manage email aliases, and handle data requests."
        actions={
          <div className="flex flex-wrap gap-2">
            {can(role, "exports_csv") ? (
              <button type="button" onClick={requestExportCsv} className={ADMIN_BTN_PRIMARY}>
                Export CSV ({selectedUids.size || filtered.length})
              </button>
            ) : null}
            {selectedUids.size > 0 && can(role, "email_resend_access") ? (
              <button type="button" onClick={() => void bulkResendAccess()} className={ADMIN_BTN_OUTLINE}>
                Resend Access (max 50: {Math.min(50, selectedUids.size)})
              </button>
            ) : null}
          </div>
        }
      />

      <TabBar<typeof segmentTab>
        active={segmentTab}
        onChange={(next) => {
          setSegmentTab(next);
          setPage(1);
        }}
        tabs={[
          { id: "all", label: "All", count: countsBySeg.all },
          { id: "waitlisted", label: "Waitlist", count: countsBySeg.waitlisted },
          { id: "free_live", label: "Free", count: countsBySeg.free_live },
          { id: "paid_standard", label: "Standard", count: countsBySeg.paid_standard },
          { id: "paid_pro", label: "Pro", count: countsBySeg.paid_pro },
          { id: "comp", label: "Comp", count: countsBySeg.comp },
          { id: "refund_requested", label: "Refund Requests", count: countsBySeg.refund_requested },
        ]}
      />

      {/* Filters + Collapsible Columns & Saved Views */}
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, email, studio, ref..."
            className={ADMIN_INPUT}
          />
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
          <select
            value={consentFilter}
            onChange={(e) => {
              setConsentFilter(e.target.value as "all" | "updates_only" | "partners_only");
              setPage(1);
            }}
            className={ADMIN_INPUT}
          >
            <option value="all">All Consent States</option>
            <option value="updates_only">Updates Opt-In Only</option>
            <option value="partners_only">Partner Share Opt-In Only</option>
          </select>
          <button
            type="button"
            onClick={() => setShowTableOpts((v) => !v)}
            className={ADMIN_BTN_OUTLINE}
          >
            {showTableOpts ? "Hide Columns & Views" : "Columns & Saved Views"}
          </button>
        </div>

        {showTableOpts || savedViews.filter((v) => v.scope === "attendees").length > 0 ? (
          <div className="mt-3 space-y-2.5 border-t border-black/10 pt-3">
            {showTableOpts ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 font-space-mono text-[11px]">
                  <span className="uppercase text-black/60">Columns:</span>
                  {(
                    [
                      ["country", "Country"],
                      ["paid", "Paid"],
                      ["refs", "Referrals"],
                      ["consent", "Consent"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={showCols[k]}
                        onChange={(e) => setShowCols({ ...showCols, [k]: e.target.checked })}
                        className="size-3.5 accent-[#6408cd]"
                      />
                      {lbl}
                    </label>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={viewName}
                    onChange={(e) => setViewName(e.target.value)}
                    placeholder="Save current filter as..."
                    className={`${ADMIN_INPUT} max-w-[200px]`}
                  />
                  <button
                    type="button"
                    disabled={!viewName.trim()}
                    onClick={async () => {
                      await admin.saveView({
                        name: viewName.trim(),
                        scope: "attendees",
                        filters: {
                          segment: segmentTab,
                          country: countryFilter,
                          consent: consentFilter,
                          search,
                        },
                      });
                      setViewName("");
                    }}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Save View
                  </button>
                </div>
              </div>
            ) : null}

            {savedViews.filter((v) => v.scope === "attendees").length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-space-mono text-[11px] uppercase text-black/60">Saved views:</span>
                {savedViews
                  .filter((v) => v.scope === "attendees")
                  .map((v) => (
                    <div
                      key={v.id}
                      className="inline-flex items-center overflow-hidden rounded-md border border-black/15 bg-[#f8f8f8]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSegmentTab(
                            (v.filters.segment as typeof segmentTab) ||
                              (v.filters.status as typeof segmentTab) ||
                              "all",
                          );
                          setCountryFilter(v.filters.country || "all");
                          setConsentFilter(
                            (v.filters.consent as typeof consentFilter) || "all",
                          );
                          setSearch(v.filters.search || "");
                          setPage(1);
                        }}
                        className="px-2.5 py-1 font-space-mono text-[11px] text-[#6408cd] hover:bg-[#f4ebff]"
                      >
                        {v.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => admin.deleteView(v.id)}
                        className="border-l border-black/15 px-1.5 py-1 font-space-mono text-[11px] text-black/55 hover:text-red-700"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* Responsive Inspect Drawer */}
      {drawerReg ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-0 sm:static sm:inset-auto sm:z-auto sm:bg-transparent sm:p-0">
          <div className="min-h-full bg-[#f4f1ea] p-4 sm:min-h-0 sm:bg-transparent sm:p-0">
            <Card
              title={displayEmail(drawerReg)}
              kicker={`UID ${drawerReg.uid.slice(0, 8)} · ${drawerReg.status}`}
              right={
                <button
                  type="button"
                  onClick={() => setDrawerReg(null)}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Close
                </button>
              }
            >
              {/* Access Summary Banner */}
              <div className="mb-4 grid gap-3 rounded-lg border border-[#6408cd]/25 bg-[#f4ebff]/50 p-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                    What They Can See Right Now (Access Summary)
                  </p>
                  <ul className="mt-1 space-y-0.5 font-switzer text-[13px] text-black">
                    {describeAccessSummary(drawerReg).map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                  {drawerReg.refundStatus === "requested" ? (
                    <div className="mt-2 rounded-md border border-red-300 bg-red-50 px-2.5 py-1.5 font-space-mono text-[11px] text-red-900">
                      Refund requested by attendee{drawerReg.paymentReference ? ` (Ref: ${drawerReg.paymentReference})` : ""}. Issue the refund in Paystack Dashboard, then go to Orders → Refund Requests → Inspect → Mark Refunded.
                    </div>
                  ) : null}
                  {drawerReg.emailAliases && drawerReg.emailAliases.length > 0 ? (
                    <p className="mt-1 font-space-mono text-[11px] text-black/70">
                      Aliases:{" "}
                      {isSupport
                        ? drawerReg.emailAliases.map((e) => maskEmail(e)).join(", ")
                        : drawerReg.emailAliases.join(", ")}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePreviewAsAttendee(drawerReg)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Preview What They See
                  </button>
                  {previewUrl ? (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-space-mono text-[11px] text-[#6408cd] underline break-all"
                    >
                      Open Read-Only Preview ↗
                    </a>
                  ) : null}
                  {!isSupport ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const revealed = await admin.revealAttendeeEmailServer(
                          drawerReg.uid,
                          "Inspect drawer verification",
                        );
                        if (revealed) {
                          setRevealedEmails((prev) => ({ ...prev, [drawerReg.uid]: revealed }));
                        }
                      }}
                      className="font-space-mono text-[11px] uppercase text-black underline text-left"
                    >
                      Audited Reveal Email
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mb-4">
                <TabBar<typeof drawerTab>
                  active={drawerTab}
                  onChange={setDrawerTab}
                  tabs={[
                    { id: "profile", label: "Profile & Support" },
                    { id: "comp", label: "Comp & Tier" },
                    { id: "privacy", label: "Timeline & Privacy" },
                  ]}
                />
              </div>

              {drawerTab === "profile" ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block">
                      <span className="font-space-mono text-[11px] uppercase text-black/65">Display Name</span>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={drawerReg.displayName}
                        onChange={(e) => setDrawerReg({ ...drawerReg, displayName: e.target.value })}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[11px] uppercase text-black/65">Discipline</span>
                      <select
                        disabled={!canEdit}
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
                      <span className="font-space-mono text-[11px] uppercase text-black/65">Organization</span>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={drawerReg.organization}
                        onChange={(e) => setDrawerReg({ ...drawerReg, organization: e.target.value })}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[11px] uppercase text-black/65">Country</span>
                      <select
                        disabled={!canEdit}
                        value={drawerReg.city}
                        onChange={(e) => setDrawerReg({ ...drawerReg, city: e.target.value })}
                        className={`${ADMIN_INPUT} mt-1`}
                      >
                        {AEC_LOCATIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">Admin Notes</span>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={drawerReg.adminNote || ""}
                      onChange={(e) => setDrawerReg({ ...drawerReg, adminNote: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-lg border border-black/10 bg-[#fafafa] p-3">
                      <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                        Sign-In & Access Support
                      </p>
                      <p className="font-space-mono text-[11px] text-black/65">
                        OTP Failures: {drawerReg.otpFailedCount || 0} · Lock:{" "}
                        {drawerReg.otpLockedUntil ? drawerReg.otpLockedUntil : "None"}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void admin.clearOtpLockServer(drawerReg.uid)}
                          className={ADMIN_BTN_OUTLINE}
                        >
                          Clear Sign-In Lock
                        </button>
                        {can(role, "email_resend_access") ? (
                          <button
                            type="button"
                            onClick={() =>
                              void admin.sendAdminEmail({
                                mode: "single",
                                to: [drawerReg.email],
                                subject: "[CTRL] + BUILD 2027 — Your pass & access details",
                                text: `Hi ${drawerReg.displayName || ""},\n\nVisit My pass at ${window.location.origin} anytime to access your pass.\n\n— [CTRL] + BUILD Team`,
                              })
                            }
                            className={ADMIN_BTN_OUTLINE}
                          >
                            Resend Access Email
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {canEdit ? (
                      <div className="space-y-2 rounded-lg border border-black/10 bg-[#fafafa] p-3">
                        <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                          Consent Preferences
                        </p>
                        <div className="flex flex-wrap gap-4 font-switzer text-[13px]">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(drawerReg.updatesOptIn)}
                              onChange={(e) => {
                                const val = e.target.checked;
                                setDrawerReg({ ...drawerReg, updatesOptIn: val });
                                void admin.withdrawConsentServer(drawerReg.uid, { updatesOptIn: val });
                              }}
                              className="size-4 accent-[#6408cd]"
                            />
                            Summit Updates Opt-In
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(drawerReg.partnerShareOptIn)}
                              onChange={(e) => {
                                const val = e.target.checked;
                                setDrawerReg({ ...drawerReg, partnerShareOptIn: val });
                                void admin.withdrawConsentServer(drawerReg.uid, {
                                  partnerShareOptIn: val,
                                });
                              }}
                              className="size-4 accent-[#6408cd]"
                            />
                            Partner Share Opt-In
                          </label>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {canEdit ? (
                    <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                      <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                        Change Email Address (Preserves Alias)
                      </p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <input
                          type="email"
                          value={newEmailInput}
                          onChange={(e) => setNewEmailInput(e.target.value)}
                          placeholder="New email address..."
                          className={ADMIN_INPUT}
                        />
                        <input
                          type="text"
                          value={newEmailReason}
                          onChange={(e) => setNewEmailReason(e.target.value)}
                          placeholder="Reason (e.g. typo fix)..."
                          className={ADMIN_INPUT}
                        />
                        <button
                          type="button"
                          disabled={!newEmailInput.trim()}
                          onClick={async () => {
                            const ok = await admin.changeAttendeeEmailServer(
                              drawerReg.uid,
                              newEmailInput,
                              newEmailReason || "Attendee requested email update",
                            );
                            if (ok) {
                              setDrawerReg({
                                ...drawerReg,
                                email: newEmailInput.trim().toLowerCase(),
                                emailAliases: [...(drawerReg.emailAliases || []), drawerReg.email],
                              });
                              setNewEmailInput("");
                              setNewEmailReason("");
                            }
                          }}
                          className={ADMIN_BTN_OUTLINE}
                        >
                          Update Email
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {drawerTab === "comp" ? (
                <div className="space-y-4">
                  {canEdit ? (
                    <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                          Grant / Revoke Comp Pass (Zero Early Bird Impact)
                        </p>
                        {drawerReg.compType ? (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestConfirm({
                                level: 2,
                                title: `Revoke Comp Pass: ${drawerReg.email}`,
                                summary: "Removes complimentary tier and reverts pass status.",
                                requireReason: true,
                                confirmLabel: "Revoke Comp",
                                onConfirm: async (reason) => {
                                  await admin.revokeCompPassServer(drawerReg.uid, reason);
                                  setDrawerReg(null);
                                },
                              })
                            }
                            className="font-space-mono text-[11px] uppercase text-red-700 underline"
                          >
                            Revoke Current Comp ({drawerReg.compType})
                          </button>
                        ) : null}
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        <select
                          value={compType}
                          onChange={(e) => {
                            setCompType(e.target.value);
                            setCompLinkedId("");
                          }}
                          className={ADMIN_INPUT}
                        >
                          <option value="partner">Partner / Sponsor Comp</option>
                          <option value="speaker">Speaker Comp</option>
                          <option value="moderator">Moderator Comp</option>
                          <option value="media">Media Comp</option>
                          <option value="student">Student / Scholarship Comp</option>
                        </select>
                        <select
                          value={compTier}
                          onChange={(e) => setCompTier(e.target.value as "paid_pro" | "paid_standard")}
                          className={ADMIN_INPUT}
                        >
                          <option value="paid_pro">Pro Comp Pass</option>
                          <option value="paid_standard">Standard Comp Pass</option>
                        </select>
                        {compType === "partner" ? (
                          <select
                            value={compLinkedId}
                            onChange={(e) => setCompLinkedId(e.target.value)}
                            className={ADMIN_INPUT}
                          >
                            <option value="">Link Partner Sponsor...</option>
                            {sponsors.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.company} ({sp.bundleSessionN ? "4 max" : "2 max"})
                              </option>
                            ))}
                          </select>
                        ) : compType === "speaker" ? (
                          <select
                            value={compLinkedId}
                            onChange={(e) => setCompLinkedId(e.target.value)}
                            className={ADMIN_INPUT}
                          >
                            <option value="">Link Speaker...</option>
                            {speakers.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={compLinkedId}
                            onChange={(e) => setCompLinkedId(e.target.value)}
                            placeholder="Optional ref / org..."
                            className={ADMIN_INPUT}
                          />
                        )}
                        <input
                          type="text"
                          value={compReason}
                          onChange={(e) => setCompReason(e.target.value)}
                          placeholder="Written reason (min 20 chars)..."
                          className={ADMIN_INPUT}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        {isOwner ? (
                          <label className="flex items-center gap-2 font-space-mono text-[11px] text-amber-800">
                            <input
                              type="checkbox"
                              checked={overrideCap}
                              onChange={(e) => setOverrideCap(e.target.checked)}
                              className="size-3.5 accent-[#6408cd]"
                            />
                            Owner override if sponsor comp cap exceeded
                          </label>
                        ) : (
                          <span className="font-space-mono text-[11px] text-black/60">
                            Min 20 characters required · Audited.
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={compReason.trim().length < 20}
                          onClick={async () => {
                            const linkedSponsor = sponsors.find((s) => s.id === compLinkedId);
                            const linkedSpeaker = speakers.find((s) => s.id === compLinkedId);
                            const res = await admin.grantCompPassServer(drawerReg.uid, {
                              compType,
                              compTier,
                              compLinkedId,
                              compLinkedLabel:
                                linkedSponsor?.company || linkedSpeaker?.name || compLinkedId,
                              reason: compReason.trim(),
                              overrideCap,
                            });
                            if (res.ok) {
                              setCompReason("");
                              setDrawerReg(null);
                            }
                          }}
                          className={ADMIN_BTN_PRIMARY}
                        >
                          Grant Comp Pass
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="font-switzer text-[13px] text-black/65">
                      Comp passes and manual tier overrides require Ops or Owner permissions.
                    </p>
                  )}

                  {isOwner ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-amber-300 bg-amber-50/50 p-3">
                        <p className="font-space-mono text-[11px] font-bold uppercase text-amber-900">
                          Owner Override: Manual Tier Change
                        </p>
                        <div className="mt-2 flex gap-2">
                          <select
                            value={manualTierTarget}
                            onChange={(e) =>
                              setManualTierTarget(e.target.value as typeof manualTierTarget)
                            }
                            className={ADMIN_INPUT}
                          >
                            <option value="waitlisted">Waitlisted</option>
                            <option value="free_live">Free Live</option>
                            <option value="paid_standard">Standard Pass</option>
                            <option value="paid_pro">Pro Pass</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onRequestConfirm({
                                level: 3,
                                title: `Manual Tier Change: ${drawerReg.email}`,
                                summary: `Changes pass tier from ${drawerReg.status} to ${manualTierTarget}. Requires step-up auth & written justification.`,
                                typedWord: "CHANGE",
                                requireReason: true,
                                confirmLabel: "Apply Tier Change",
                                onConfirm: async (reason) => {
                                  const ok = await admin.manualChangeTierServer(
                                    drawerReg.uid,
                                    manualTierTarget,
                                    reason,
                                  );
                                  if (ok) setDrawerReg(null);
                                },
                              })
                            }
                            className={ADMIN_BTN_OUTLINE}
                          >
                            Change Tier
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg border border-amber-300 bg-amber-50/50 p-3">
                        <p className="font-space-mono text-[11px] font-bold uppercase text-amber-900">
                          Owner Action: Merge Into Existing Account
                        </p>
                        <div className="mt-2 flex gap-2">
                          <select
                            value={mergeTargetUid}
                            onChange={(e) => setMergeTargetUid(e.target.value)}
                            className={ADMIN_INPUT}
                          >
                            <option value="">Select target primary account...</option>
                            {attendees
                              .filter((a) => a.uid !== drawerReg.uid && !a.anonymised)
                              .slice(0, 120)
                              .map((a) => (
                                <option key={a.uid} value={a.uid}>
                                  {a.email} ({a.status})
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={!mergeTargetUid}
                            onClick={() =>
                              onRequestConfirm({
                                level: 3,
                                title: `Merge Duplicate ${drawerReg.email}`,
                                summary:
                                  "Merges this record into the selected target account, keeps highest tier & email alias, and marks this duplicate merged. Blocked if both accounts hold active paid orders.",
                                typedWord: "MERGE",
                                requireReason: true,
                                confirmLabel: "Merge Accounts",
                                onConfirm: async (reason) => {
                                  const ok = await admin.mergeAttendeesServer(
                                    drawerReg.uid,
                                    mergeTargetUid,
                                    reason,
                                  );
                                  if (ok) setDrawerReg(null);
                                },
                              })
                            }
                            className={ADMIN_BTN_OUTLINE}
                          >
                            Merge
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {drawerTab === "privacy" ? (
                <div className="space-y-4">
                  {drawerReg.timeline && drawerReg.timeline.length > 0 ? (
                    <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                      <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                        Account Timeline
                      </p>
                      <div className="mt-1.5 max-h-40 space-y-1 overflow-auto font-space-mono text-[11px]">
                        {drawerReg.timeline.map((ev, i) => (
                          <div key={`${ev.at}-${i}`}>
                            {ev.at.slice(0, 16).replace("T", " ")} · <strong>{ev.type}</strong>:{" "}
                            {ev.detail} ({ev.actor})
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="font-switzer text-[13px] text-black/60">No timeline events recorded yet.</p>
                  )}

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
                              "Strips all personal identifiers from attendee & financial orders (preserving accounting totals) and adds original email to emailSuppression.",
                            typedWord: "DELETE",
                            requireReason: true,
                            confirmLabel: "Execute GDPR Erasure",
                            onConfirm: async (reason) => {
                              const ok = await admin.gdprDeleteAttendeeServer(
                                drawerReg.uid,
                                "DELETE",
                                reason,
                              );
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
                </div>
              ) : null}

              {canEdit ? (
                <div className="mt-4 flex justify-end border-t border-black/10 pt-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await admin.updateAttendeeAudited(
                        drawerReg.uid,
                        {
                          displayName: drawerReg.displayName,
                          discipline: drawerReg.discipline,
                          organization: drawerReg.organization,
                          city: drawerReg.city,
                          adminNote: drawerReg.adminNote || "",
                        },
                        `Updated profile details for ${drawerReg.email}`,
                      );
                      setDrawerReg(null);
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Save Profile Changes
                  </button>
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      ) : null}

      {/* Paginated Attendees Table */}
      <Card>
        {paged.length === 0 ? (
          <EmptyState
            title="No attendees match these filters"
            body="Try clearing your search, segment tab, or consent filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/15 bg-[#fafafa] text-black/65">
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
                  {showCols.country ? <th className="py-2 pr-3">Country / Role</th> : null}
                  <th className="py-2 pr-3">Status</th>
                  {showCols.paid ? <th className="py-2 pr-3">Paid</th> : null}
                  {showCols.refs ? <th className="py-2 pr-3">Refs</th> : null}
                  {showCols.consent ? <th className="py-2 pr-3">Consent</th> : null}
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
                      <span className="text-black/70">{displayEmail(att)}</span>
                    </td>
                    {showCols.country ? (
                      <td className="py-2 pr-3">
                        <span>{att.city}</span>
                        <span className="block text-black/60">{att.discipline}</span>
                      </td>
                    ) : null}
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusPill tone={att.status.startsWith("paid") ? "green" : "purple"}>
                          {att.status}
                        </StatusPill>
                        {att.refundStatus === "requested" ? (
                          <StatusPill tone="red">Refund Requested</StatusPill>
                        ) : att.refundStatus === "refunded" ? (
                          <StatusPill tone="red">Refunded</StatusPill>
                        ) : null}
                        {att.compType ? (
                          <span className="font-space-mono text-[11px] uppercase text-[#6408cd]">
                            COMP ({att.compType})
                          </span>
                        ) : null}
                      </div>
                    </td>
                    {showCols.paid ? (
                      <td className="py-2 pr-3">{naira(att.amountPaidNgn || 0)}</td>
                    ) : null}
                    {showCols.refs ? (
                      <td className="py-2 pr-3">{refCountMap.get(att.uid) || 0}</td>
                    ) : null}
                    {showCols.consent ? (
                      <td className="py-2 pr-3 text-[11px]">
                        {att.updatesOptIn ? "Upd✓" : "Upd—"} ·{" "}
                        {att.partnerShareOptIn ? "Ptr✓" : "Ptr—"}
                      </td>
                    ) : null}
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => void openDrawer(att)}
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
        )}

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
  const { orders, attendees, reconciliationRuns, settlements, role } = admin;
  const canResolve = can(role, "orders_resolve");
  const canReconcile = can(role, "sponsors_finance"); // Owner & Finance
  const isOwner = role === "owner";
  const isSupport = role === "support";

  const [tab, setTab] = useState<
    "all" | "refund_requests" | "needs_review" | "holds" | "reconciliation"
  >("all");
  const [showSmokeTests, setShowSmokeTests] = useState(false);
  const [inspectOrd, setInspectOrd] = useState<OrderRecord | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [verifyChecks, setVerifyChecks] = useState<Record<string, boolean> | null>(null);

  // Exception resolution form
  const [reasonCode, setReasonCode] = useState<string>(ORDER_REASON_CODES[0]);
  const [resolutionAction, setResolutionAction] = useState<
    "accept_confirm" | "mark_abandoned" | "mark_duplicate_void" | "keep_review"
  >("accept_confirm");
  const [resolveNote, setResolveNote] = useState("");

  // Refund marking form
  const [refundRefInput, setRefundRefInput] = useState("");
  const [refundAmountInput, setRefundAmountInput] = useState<number>(0);
  const [restoreEarlyBird, setRestoreEarlyBird] = useState(false);

  // Reconciliation & Settlements (Owner & Finance)
  const [recFrom, setRecFrom] = useState(() =>
    new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10),
  );
  const [recTo, setRecTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [runningRec, setRunningRec] = useState(false);
  const [stlDate, setStlDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [stlAmount, setStlAmount] = useState(0);
  const [stlRef, setStlRef] = useState("");
  const [stlNotes, setStlNotes] = useState("");

  const baseOrders = useMemo(
    () => orders.filter((o) => showSmokeTests || !o.smokeTest),
    [orders, showSmokeTests],
  );
  const refundRequestedSet = useMemo(() => {
    const uids = new Set<string>();
    const emails = new Set<string>();
    attendees.forEach((a) => {
      if (a.refundStatus === "requested") {
        if (a.uid) uids.add(a.uid);
        if (a.email) emails.add(a.email.toLowerCase());
      }
    });
    return { uids, emails };
  }, [attendees]);
  function isOrderRefundRequested(ord: OrderRecord): boolean {
    if (ord.status === "refunded") return false;
    if (ord.status !== "verified" && ord.status !== "paid") return false;
    if (ord.uid && refundRequestedSet.uids.has(ord.uid)) return true;
    if (ord.email && refundRequestedSet.emails.has(ord.email.toLowerCase())) return true;
    return false;
  }
  const refundRequestedOrders = useMemo(
    () => baseOrders.filter((o) => isOrderRefundRequested(o)),
    [baseOrders, refundRequestedSet],
  );
  const needsReview = useMemo(
    () => baseOrders.filter((o) => o.status === "needs_review"),
    [baseOrders],
  );
  const pendingHolds = useMemo(
    () => baseOrders.filter((o) => o.status === "pending"),
    [baseOrders],
  );

  const visibleOrders = useMemo(() => {
    if (tab === "refund_requests") return refundRequestedOrders;
    if (tab === "needs_review") return needsReview;
    if (tab === "holds") return pendingHolds;
    return baseOrders;
  }, [baseOrders, needsReview, pendingHolds, refundRequestedOrders, tab]);

  const regByUid = useMemo(() => {
    const m = new Map<string, AdminRegistrationExtended>();
    attendees.forEach((a) => {
      if (a.uid) m.set(a.uid, a);
    });
    return m;
  }, [attendees]);

  const orderRevenue = useMemo(
    () =>
      computeRevenueMetrics({
        orders,
        attendees,
        sponsors: admin.sponsors,
        sponsorFinance: admin.sponsorFinance,
        upgradeRule: admin.config.upgradeRule,
        includeSmokeTests: showSmokeTests,
      }),
    [admin.config.upgradeRule, admin.sponsorFinance, admin.sponsors, attendees, orders, showSmokeTests],
  );

  const latestRec = reconciliationRuns[0];
  const latestRecRows = useMemo(() => {
    if (!latestRec?.rowsJson) return [];
    try {
      return JSON.parse(latestRec.rowsJson) as {
        reference: string;
        category: string;
        ordersAmount: number;
        paystackAmount: number;
        detail: string;
      }[];
    } catch {
      return [];
    }
  }, [latestRec]);

  const isPostSept3 = Date.now() > Date.parse("2027-09-03T23:59:59Z");

  function openInspect(ord: OrderRecord) {
    const resolvedAmt = resolveOrderChargeNgn(ord, baseOrders, regByUid, admin.config.upgradeRule);
    setInspectOrd(ord);
    setShowRawJson(false);
    setVerifyChecks(null);
    setResolveNote("");
    setRefundRefInput(ord.refundReference || "");
    setRefundAmountInput(resolvedAmt);
    setRestoreEarlyBird(false);
  }

  async function verifyPaystackNow(order: OrderRecord) {
    const res = await admin.verifyOrderPaystackServer(order.id);
    if (res.ok && res.checks) {
      setVerifyChecks(res.checks);
    }
  }

  async function exportOrdersCsv() {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        dataset: "orders",
        rows: visibleOrders,
        reason: `Exported ${visibleOrders.length} orders from ${tab}`,
      }),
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

  async function exportRecCsv() {
    if (!latestRecRows.length) return;
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        dataset: "reconciliation",
        rows: latestRecRows,
        reason: `Accountant CSV export for run ${latestRec?.fromDate} to ${latestRec?.toDate}`,
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ctrlbuild-reconciliation-${latestRec?.fromDate || "run"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Guests & Revenue · Orders"
        title="Orders, Holds & Reconciliation"
        subtitle="Inspect transaction checks, resolve flagged payments, issue refunds, and reconcile bank settlements."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-md border border-black/15 bg-white px-2.5 py-2 font-space-mono text-[11px]">
              <input
                type="checkbox"
                checked={showSmokeTests}
                onChange={(e) => setShowSmokeTests(e.target.checked)}
                className="size-3.5 accent-[#6408cd]"
              />
              Show Smoke Tests
            </label>
            {can(role, "exports_orders") ? (
              <button type="button" onClick={() => void exportOrdersCsv()} className={ADMIN_BTN_PRIMARY}>
                Export Orders CSV
              </button>
            ) : null}
          </div>
        }
      />

      <SummaryStrip
        items={[
          {
            label: "Settled Total",
            value: naira(orderRevenue.ticketsGross),
            sub: `Net ${naira(orderRevenue.ticketsNet)}`,
          },
          {
            label: "Refund Requests",
            value: refundRequestedOrders.length,
            tone: refundRequestedOrders.length > 0 ? "red" : "default",
          },
          { label: "Needs Review", value: needsReview.length, tone: needsReview.length > 0 ? "red" : "default" },
          {
            label: "Pending Holds",
            value: pendingHolds.length,
            sub: orderRevenue.pendingAmount > 0 ? naira(orderRevenue.pendingAmount) : undefined,
            tone: pendingHolds.length > 0 ? "amber" : "default",
          },
          { label: showSmokeTests ? "Orders (Live+Smoke)" : "Orders (Live)", value: baseOrders.length },
        ]}
      />

      <TabBar<typeof tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "all", label: "All Orders", count: baseOrders.length },
          { id: "refund_requests", label: "Refund Requests", count: refundRequestedOrders.length },
          { id: "needs_review", label: "Needs Review", count: needsReview.length },
          { id: "holds", label: "Holds", count: pendingHolds.length },
          ...(canReconcile ? [{ id: "reconciliation" as const, label: "Reconciliation & Settlements" }] : []),
        ]}
      />

      {/* Inspect Order Drawer */}
      {inspectOrd && tab !== "reconciliation" ? (
        <Card
          title={`Order ${inspectOrd.reference}`}
          kicker={`${inspectOrd.tier.toUpperCase()} (${inspectOrd.priceType}) · ${naira(resolveOrderChargeNgn(inspectOrd, baseOrders, regByUid, admin.config.upgradeRule))} · ${inspectOrd.status.toUpperCase()}`}
          right={
            <button
              type="button"
              onClick={() => setInspectOrd(null)}
              className={ADMIN_BTN_OUTLINE}
            >
              Close
            </button>
          }
        >
          {/* 5 Consistency Checks + Fee / Metadata */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
              <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                5 Paystack Verification Checks
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 font-space-mono text-[12px]">
                {(
                  [
                    ["amountMatch", "Amount matches tier"],
                    ["currencyMatch", "Currency = NGN"],
                    ["emailMatch", "Email matches"],
                    ["signatureValid", "Webhook sig valid"],
                    ["referenceMatch", "Reference unique"],
                  ] as const
                ).map(([k, lbl]) => {
                  const pass = verifyChecks
                    ? verifyChecks[k]
                    : k === "signatureValid"
                      ? inspectOrd.webhookSignatureValid !== false
                      : inspectOrd.status === "verified" || inspectOrd.status === "paid";
                  return (
                    <div key={k} className="flex items-center gap-1.5">
                      <span className={pass ? "text-emerald-700 font-bold" : "text-amber-700"}>
                        {pass ? "✓" : "•"}
                      </span>
                      <span>{lbl}</span>
                    </div>
                  );
                })}
              </div>
              {canReconcile && inspectOrd.feeKobo ? (
                <p className="mt-2 font-space-mono text-[11px] text-black/70">
                  Gateway Fee: {naira(Math.round(inspectOrd.feeKobo / 100))} · Channel:{" "}
                  {inspectOrd.channel || "card"} · Source: {inspectOrd.confirmationSource || "webhook"}
                </p>
              ) : null}
            </div>

            <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
              <p className="font-space-mono text-[11px] font-bold uppercase text-black">
                Order Event Timeline
              </p>
              {inspectOrd.events && inspectOrd.events.length > 0 ? (
                <div className="mt-1.5 max-h-28 overflow-auto space-y-1 font-space-mono text-[11px]">
                  {inspectOrd.events.map((ev, idx) => (
                    <div key={`${ev.at}-${idx}`}>
                      {ev.at.slice(0, 16).replace("T", " ")} · <strong>{ev.type}</strong>:{" "}
                      {ev.detail}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 font-space-mono text-[11px] text-black/60">
                  {inspectOrd.reviewReason || "Created via checkout session."}
                </p>
              )}
            </div>
          </div>

          {/* Owner-only expandable raw Paystack JSON */}
          {isOwner ? (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="font-space-mono text-[11px] uppercase text-[#6408cd] underline"
              >
                {showRawJson ? "Hide Raw Paystack JSON" : "Show Raw Paystack JSON (Owner Only)"}
              </button>
              {showRawJson ? (
                <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-black/15 bg-[#f6f6f6] p-3 font-space-mono text-[11px]">
                  {inspectOrd.paystackRaw || JSON.stringify(inspectOrd, null, 2)}
                </pre>
              ) : null}
            </div>
          ) : null}

          {/* Actions: Verify, Release Hold, Resolve Exception, Mark Refunded */}
          {canResolve || isOwner || role === "ops" ? (
            <div className="mt-4 space-y-4 border-t border-black/10 pt-4">
              <div className="flex flex-wrap gap-2">
                {isOwner || role === "finance" || role === "ops" ? (
                  <button
                    type="button"
                    onClick={() => void verifyPaystackNow(inspectOrd)}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Verify with Paystack Now
                  </button>
                ) : null}
                {isOwner && inspectOrd.status === "pending" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await admin.releaseHoldServer(inspectOrd.id);
                      if (ok) setInspectOrd(null);
                    }}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Release Pending Hold
                  </button>
                ) : null}
              </div>

              {/* Needs Review Resolution Dialog */}
              {canResolve ? (
                <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                  <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                    Resolve Exception / Manual Reconciliation
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <select
                      value={reasonCode}
                      onChange={(e) => setReasonCode(e.target.value)}
                      className={ADMIN_INPUT}
                    >
                      {ORDER_REASON_CODES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={resolutionAction}
                      onChange={(e) =>
                        setResolutionAction(e.target.value as typeof resolutionAction)
                      }
                      className={ADMIN_INPUT}
                    >
                      <option value="accept_confirm">Accept & Confirm Pass</option>
                      <option value="mark_abandoned">Mark Abandoned</option>
                      <option value="mark_duplicate_void">Void Duplicate</option>
                      <option value="keep_review">Keep in Needs Review</option>
                    </select>
                    <input
                      type="text"
                      value={resolveNote}
                      onChange={(e) => setResolveNote(e.target.value)}
                      placeholder="Resolution note (min 5 chars)..."
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-space-mono text-[11px] text-black/65">
                      Impact preview:{" "}
                      {resolutionAction === "accept_confirm"
                        ? `Marks order verified and unlocks ${inspectOrd.tier.toUpperCase()} pass for attendee.`
                        : `Updates order status (${resolutionAction}) without unlocking paid pass.`}
                    </span>
                    <button
                      type="button"
                      disabled={resolveNote.trim().length < 5}
                      onClick={async () => {
                        const ok = await admin.resolveOrderServer(inspectOrd.id, {
                          reasonCode,
                          resolutionAction,
                          note: resolveNote.trim(),
                        });
                        if (ok) setInspectOrd(null);
                      }}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Apply Resolution
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Level 3 + Step-up Mark Refunded */}
              {canResolve && inspectOrd.status !== "refunded" ? (
                <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                  <p className="font-space-mono text-[12px] font-bold uppercase text-red-800">
                    Mark Refunded (Level 3 + Step-Up Re-Auth)
                  </p>
                  {isOrderRefundRequested(inspectOrd) ? (
                    <p className="mt-1 font-space-mono text-[11px] font-bold text-red-800">
                      Attendee requested a refund from their pass portal. First issue the refund in your Paystack Dashboard to get the Paystack refund reference, then paste it below to revoke the pass and log the refund.
                    </p>
                  ) : null}
                  {isPostSept3 ? (
                    <p className="mt-1 font-space-mono text-[11px] text-amber-900">
                      Notice: Standard refund cutoff (3 Sept 2027) has passed. This refund will be flagged as a post-cutoff goodwill refund.
                    </p>
                  ) : null}
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={refundRefInput}
                      onChange={(e) => setRefundRefInput(e.target.value)}
                      placeholder="Paystack refund ref..."
                      className={ADMIN_INPUT}
                    />
                    <input
                      type="number"
                      value={refundAmountInput}
                      onChange={(e) => setRefundAmountInput(Number(e.target.value))}
                      placeholder="Refund amount (₦)"
                      className={ADMIN_INPUT}
                    />
                    {isOwner && inspectOrd.priceType === "early" ? (
                      <label className="flex items-center gap-2 font-space-mono text-[11px]">
                        <input
                          type="checkbox"
                          checked={restoreEarlyBird}
                          onChange={(e) => setRestoreEarlyBird(e.target.checked)}
                          className="size-4 accent-[#6408cd]"
                        />
                        Restore +1 Early Bird seat
                      </label>
                    ) : null}
                  </div>
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={!refundRefInput.trim()}
                      onClick={() =>
                        onRequestConfirm({
                          level: 3,
                          title: `Mark Order ${inspectOrd.reference} Refunded`,
                          summary: `Marks order (${naira(refundAmountInput)}) and attendee ${isSupport ? maskEmail(inspectOrd.email) : inspectOrd.email} REFUNDED with Paystack ref ${refundRefInput}.${isPostSept3 ? " Flagged as post-Sept 3 goodwill refund." : ""}`,
                          typedWord: "REFUND",
                          requireReason: true,
                          confirmLabel: "Confirm Refund",
                          onConfirm: async (reason) => {
                            const res = await admin.markOrderRefundedServer(inspectOrd.id, {
                              refundReference: refundRefInput.trim(),
                              refundAmountNgn: refundAmountInput,
                              restoreEarlyBird,
                              reason,
                              confirmWord: "REFUND",
                            });
                            if (res.ok) setInspectOrd(null);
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
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* TAB: RECONCILIATION & SETTLEMENTS (STRICTLY Owner & Finance) */}
      {tab === "reconciliation" && canReconcile ? (
        <div className="space-y-4">
          <Card title="Run Paystack vs Orders Reconciliation" kicker="Max 31 Days Per Run">
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="block">
                <span className="font-space-mono text-[11px] uppercase">From Date</span>
                <input
                  type="date"
                  value={recFrom}
                  onChange={(e) => setRecFrom(e.target.value)}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
              <label className="block">
                <span className="font-space-mono text-[11px] uppercase">To Date</span>
                <input
                  type="date"
                  value={recTo}
                  onChange={(e) => setRecTo(e.target.value)}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={runningRec}
                  onClick={async () => {
                    setRunningRec(true);
                    await admin.runReconciliationServer(recFrom, recTo);
                    setRunningRec(false);
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  {runningRec ? "Running..." : "Run Reconciliation"}
                </button>
              </div>
              {latestRec ? (
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => void exportRecCsv()}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Accountant CSV
                  </button>
                  {!latestRec.signedOffBy ? (
                    <button
                      type="button"
                      onClick={() => void admin.signOffReconciliationServer(latestRec.id)}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Sign Off Run
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {latestRec ? (
              <div className="mt-4 space-y-3 border-t border-black/10 pt-4">
                <div className="grid gap-2 font-space-mono text-[12px] sm:grid-cols-5">
                  <div className="rounded-lg border border-black/10 bg-[#fafafa] p-2.5">
                    <span className="text-[10px] uppercase text-black/60">Paystack Gross</span>
                    <p className="font-bold">{naira(latestRec.paystackGrossNgn)}</p>
                  </div>
                  <div className="rounded-lg border border-black/10 bg-[#fafafa] p-2.5">
                    <span className="text-[10px] uppercase text-black/60">Paystack Fees</span>
                    <p className="font-bold">{naira(latestRec.paystackFeesNgn)}</p>
                  </div>
                  <div className="rounded-lg border border-black/10 bg-[#fafafa] p-2.5">
                    <span className="text-[10px] uppercase text-black/60">Paystack Net</span>
                    <p className="font-bold text-emerald-700">{naira(latestRec.paystackNetNgn)}</p>
                  </div>
                  <div className="rounded-lg border border-black/10 bg-[#fafafa] p-2.5">
                    <span className="text-[10px] uppercase text-black/60">Matched</span>
                    <p className="font-bold">{latestRec.matchedCount}</p>
                  </div>
                  <div className="rounded-lg border border-black/10 bg-[#fafafa] p-2.5">
                    <span className="text-[10px] uppercase text-black/60">Discrepancies</span>
                    <p
                      className={`font-bold ${
                        latestRec.discrepancyCount > 0 ? "text-red-700" : "text-emerald-700"
                      }`}
                    >
                      {latestRec.discrepancyCount}
                    </p>
                  </div>
                </div>

                <p className="font-space-mono text-[11px] text-black/70">
                  Window {latestRec.fromDate} → {latestRec.toDate} · Run by {latestRec.createdBy} ·{" "}
                  {latestRec.signedOffBy
                    ? `Signed off by ${latestRec.signedOffBy} (${latestRec.signedOffAt?.slice(0, 16)})`
                    : "Pending finance sign-off"}
                </p>

                {latestRecRows.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                      <thead>
                        <tr className="border-b border-black/15 bg-[#fafafa] text-black/65">
                          <th className="py-1.5 pr-3">Reference</th>
                          <th className="py-1.5 pr-3">Category</th>
                          <th className="py-1.5 pr-3">Orders (₦)</th>
                          <th className="py-1.5 pr-3">Paystack (₦)</th>
                          <th className="py-1.5 pr-3">Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        {latestRecRows.map((row, idx) => (
                          <tr key={`${row.reference}-${idx}`} className="border-b border-black/10">
                            <td className="py-1.5 pr-3 font-bold">{row.reference}</td>
                            <td className="py-1.5 pr-3">
                              <StatusPill tone="amber">{row.category}</StatusPill>
                            </td>
                            <td className="py-1.5 pr-3">{naira(row.ordersAmount)}</td>
                            <td className="py-1.5 pr-3">{naira(row.paystackAmount)}</td>
                            <td className="py-1.5 pr-3">{row.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="font-space-mono text-[12px] text-emerald-800">
                    Zero discrepancies found across all Paystack & Firestore orders in this window.
                  </p>
                )}
              </div>
            ) : null}
          </Card>

          <Card title="Paystack Bank Payout Settlements Tracker" kicker="Bank Ledger">
            <div className="grid gap-2 sm:grid-cols-5">
              <input
                type="date"
                value={stlDate}
                onChange={(e) => setStlDate(e.target.value)}
                className={ADMIN_INPUT}
              />
              <input
                type="number"
                value={stlAmount || ""}
                onChange={(e) => setStlAmount(Number(e.target.value))}
                placeholder="Net bank amount (₦)"
                className={ADMIN_INPUT}
              />
              <input
                type="text"
                value={stlRef}
                onChange={(e) => setStlRef(e.target.value)}
                placeholder="Bank / Paystack payout ref..."
                className={ADMIN_INPUT}
              />
              <input
                type="text"
                value={stlNotes}
                onChange={(e) => setStlNotes(e.target.value)}
                placeholder="Notes..."
                className={ADMIN_INPUT}
              />
              <button
                type="button"
                disabled={stlAmount <= 0 || !stlRef.trim()}
                onClick={async () => {
                  const ok = await admin.recordSettlementServer({
                    settledDate: stlDate,
                    amountNgn: stlAmount,
                    bankReference: stlRef,
                    notes: stlNotes,
                  });
                  if (ok) {
                    setStlAmount(0);
                    setStlRef("");
                    setStlNotes("");
                  }
                }}
                className={ADMIN_BTN_PRIMARY}
              >
                Record Payout
              </button>
            </div>

            {settlements.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                  <thead>
                    <tr className="border-b border-black/15 bg-[#fafafa] text-black/65">
                      <th className="py-1.5 pr-3">Date</th>
                      <th className="py-1.5 pr-3">Amount</th>
                      <th className="py-1.5 pr-3">Bank Reference</th>
                      <th className="py-1.5 pr-3">Recorded By</th>
                      <th className="py-1.5 pr-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settlements.map((s) => (
                      <tr key={s.id} className="border-b border-black/10">
                        <td className="py-1.5 pr-3">{s.settledDate}</td>
                        <td className="py-1.5 pr-3 font-bold text-emerald-700">
                          {naira(s.amountNgn)}
                        </td>
                        <td className="py-1.5 pr-3">{s.bankReference}</td>
                        <td className="py-1.5 pr-3">{s.recordedBy}</td>
                        <td className="py-1.5 pr-3">{s.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 font-space-mono text-[12px] text-black/55">
                No bank payout settlements logged yet.
              </p>
            )}
          </Card>
        </div>
      ) : (
        /* Orders Table (All / Needs Review / Holds) */
        <Card>
          {visibleOrders.length === 0 ? (
            <EmptyState
              title="No orders in this queue"
              body="Completed, held, and flagged Paystack transactions appear here in real time."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#fafafa] text-black/65">
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 pr-3">Amount</th>
                    {canReconcile ? <th className="py-2 pr-3">Fee</th> : null}
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleOrders.map((ord) => (
                    <tr key={ord.id} className="border-b border-black/10 hover:bg-[#f8f8f8]">
                      <td className="py-2 pr-3 font-bold">
                        {ord.reference}
                        {ord.smokeTest ? (
                          <span className="ml-1 bg-black/10 px-1 text-[10px]">SMOKE</span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3">
                        {isSupport ? maskEmail(ord.email || "") : ord.email}
                      </td>
                      <td className="py-2 pr-3 uppercase">
                        {ord.tier} ({ord.priceType})
                      </td>
                      <td className="py-2 pr-3">
                        {naira(resolveOrderChargeNgn(ord, baseOrders, regByUid, admin.config.upgradeRule))}
                      </td>
                      {canReconcile ? (
                        <td className="py-2 pr-3">
                          {ord.feeKobo ? naira(Math.round(ord.feeKobo / 100)) : "—"}
                        </td>
                      ) : null}
                      <td className="py-2 pr-3">
                        <div className="flex flex-wrap items-center gap-1">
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
                          {isOrderRefundRequested(ord) ? (
                            <StatusPill tone="red">refund requested</StatusPill>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => openInspect(ord)}
                          className="uppercase text-[#6408cd] underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
