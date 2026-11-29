import { useMemo, useState } from "react";
import { naira, SEAT_CAPS } from "../../config";
import { useSummit } from "../../store";
import { DEFAULT_RUNBOOK_STEPS } from "../defaults";
import { can, formatWatTimestamp, maskEmail } from "../rbac";
import { useAdminConsole } from "../store";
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

const DAY_MS = 24 * 60 * 60 * 1000;

export function DashboardScreen({
  onRequestConfirm,
  onNavigate,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
  onNavigate: (tab: "phase" | "orders" | "programme" | "links" | "sponsors" | "attendees" | "audit") => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { config, attendees, orders, sponsors, sponsorFinance, speakers, sessions, vaultFree, vaultStandard, auditLogs, serverHealth, role } = admin;
  const [quickEmail, setQuickEmail] = useState("");
  const [resendingUid, setResendingUid] = useState<string | null>(null);

  const isLiveMode = config.phase === "live" || admin.liveModeOverride;

  const daysToBuild = Math.max(
    0,
    Math.ceil((Date.UTC(2027, 7, 21) - Date.now()) / DAY_MS),
  );
  const daysToSummit = Math.max(
    0,
    Math.ceil((Date.UTC(2027, 8, 17) - Date.now()) / DAY_MS),
  );

  // Waitlist & referral metrics
  const waitlistedCount = attendees.filter((a) => a.isWaitlisted).length;
  const referralCountsByUid = useMemo(() => {
    const map = new Map<string, number>();
    admin.referralsList.forEach((r) => {
      map.set(r.referrerUid, (map.get(r.referrerUid) || 0) + 1);
    });
    return map;
  }, [admin.referralsList]);

  const referredSignups = admin.referralsList.length;
  const referralRatePct =
    attendees.length > 0 ? Math.round((referredSignups / attendees.length) * 100) : 0;

  const topReferrers = useMemo(() => {
    return Array.from(referralCountsByUid.entries())
      .map(([uid, count]) => {
        const reg = attendees.find((a) => a.uid === uid);
        return { uid, count, email: reg?.email || uid };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [attendees, referralCountsByUid]);

  // 14-day signup sparkline buckets
  const sparklineBars = useMemo(() => {
    const buckets = new Array<number>(14).fill(0);
    const now = Date.now();
    attendees.forEach((a) => {
      const ts = (a.createdAt as { toDate?: () => Date } | undefined)?.toDate?.();
      if (!ts) return;
      const diffDays = Math.floor((now - ts.getTime()) / DAY_MS);
      if (diffDays >= 0 && diffDays < 14) {
        buckets[13 - diffDays] += 1;
      }
    });
    return buckets;
  }, [attendees]);
  const maxSpark = Math.max(1, ...sparklineBars);

  // Seats & Revenue
  const freeCap = config.freeCap ?? SEAT_CAPS.free;
  const stdCap = config.standardCap ?? SEAT_CAPS.standard;
  const proCap = config.proCap ?? SEAT_CAPS.pro;
  const freeTaken = Math.max(0, freeCap - config.freeSeatsRemaining);
  const stdPaid = attendees.filter((a) => a.status === "paid_standard");
  const proPaid = attendees.filter((a) => a.status === "paid_pro");
  const compPasses = attendees.filter((a) => Boolean(a.compType)).length;
  const pendingOrders = orders.filter((o) => o.status === "pending");
  const needsReviewOrders = orders.filter((o) => o.status === "needs_review");
  const refundedCount = attendees.filter((a) => a.refundStatus === "refunded").length;

  const totalRevenueNgn = useMemo(() => {
    return attendees
      .filter((a) => a.refundStatus !== "refunded")
      .reduce((acc, a) => acc + (a.amountPaidNgn || 0), 0);
  }, [attendees]);
  const stdRevenue = stdPaid
    .filter((a) => a.refundStatus !== "refunded")
    .reduce((acc, a) => acc + (a.amountPaidNgn || 0), 0);
  const proRevenue = proPaid
    .filter((a) => a.refundStatus !== "refunded")
    .reduce((acc, a) => acc + (a.amountPaidNgn || 0), 0);

  // Sponsor metrics
  const sponsorPaidOrSigned = sponsors.filter(
    (s) => s.stage === "signed" || s.stage === "paid",
  ).length;
  const totalSponsorPledged = useMemo(() => {
    if (!can(role, "sponsors_finance")) return 0;
    return Object.values(sponsorFinance).reduce((sum, f) => sum + (f.amountNgn || 0), 0);
  }, [role, sponsorFinance]);

  // 8 Health checks (Doc 7B Section 4.1 #5)
  const missingLinksCount = useMemo(() => {
    let missing = 0;
    if (config.phase === "open" || config.phase === "live") {
      if (!vaultFree.youtubeStreamUrl) missing += 1;
      if (!vaultStandard.zoomJoinUrl) missing += 1;
    }
    if (config.phase === "after") {
      if (!vaultStandard.replayPlaylistUrl) missing += 1;
      if (!vaultStandard.resourcePackUrl) missing += 1;
    }
    return missing;
  }, [config.phase, vaultFree.youtubeStreamUrl, vaultStandard]);

  const incompleteSpeakersCount = speakers.filter(
    (s) => s.status !== "release_signed" || !s.photoUrl || !s.bio,
  ).length;

  const healthChecks: { label: string; status: "green" | "amber" | "red"; detail: string }[] = [
    {
      label: "Firebase Realtime",
      status: summit.configExists ? "green" : "amber",
      detail: summit.configExists ? "Synced" : "Unseeded defaults",
    },
    {
      label: "Paystack Checkout",
      status: serverHealth?.paystackConfigured ? "green" : "amber",
      detail: serverHealth?.paystackConfigured ? "Live secret active" : "Sandbox signature mode",
    },
    {
      label: "Email Provider",
      status: serverHealth?.emailProviderConfigured ? "green" : "amber",
      detail: serverHealth?.emailProviderConfigured ? "Resend configured" : "Server queue log mode",
    },
    {
      label: "Phase Auto-Timer",
      status: config.scheduledPhaseAt ? "green" : "amber",
      detail: config.scheduledPhaseAt ? `${config.scheduledPhase} queued` : "Manual transition",
    },
    {
      label: "Vault Links Ready",
      status: missingLinksCount === 0 ? "green" : "amber",
      detail: missingLinksCount === 0 ? "All phase URLs filled" : `${missingLinksCount} missing URL(s)`,
    },
    {
      label: "Orders Review Queue",
      status: needsReviewOrders.length > 0 ? "red" : pendingOrders.length > 0 ? "amber" : "green",
      detail:
        needsReviewOrders.length > 0
          ? `${needsReviewOrders.length} needs review`
          : `${pendingOrders.length} pending`,
    },
    {
      label: "Speaker Readiness",
      status: incompleteSpeakersCount > 0 ? "amber" : "green",
      detail: `${incompleteSpeakersCount} checklist(s) open`,
    },
    {
      label: "Refund Queue",
      status: attendees.some((a) => a.refundStatus === "requested") ? "red" : "green",
      detail: `${attendees.filter((a) => a.refundStatus === "requested").length} open request(s)`,
    },
  ];

  // Quick lookup matches for Live Mode
  const quickMatch = useMemo(() => {
    const q = quickEmail.trim().toLowerCase();
    if (!q) return [];
    return attendees
      .filter((a) => a.email.toLowerCase().includes(q) || a.displayName.toLowerCase().includes(q))
      .slice(0, 5);
  }, [attendees, quickEmail]);

  async function quickResendAccess(uid: string, email: string, tier: string) {
    setResendingUid(uid);
    try {
      await admin.sendAdminEmail({
        mode: "single",
        to: [email],
        subject: "[CTRL] + BUILD 2027 — Your live access links",
        text: `Hi,\n\nHere are your active pass details (${tier}).\nYouTube stream: ${vaultFree.youtubeStreamUrl || "Open in My pass"}\nZoom room: ${tier.startsWith("paid") ? vaultStandard.zoomJoinUrl || "Open in My pass" : "Standard/Pro pass only"}\nPasscode: ${tier.startsWith("paid") ? vaultStandard.zoomPasscode || "—" : "—"}\n\nOpen My pass: ${window.location.origin}`,
      });
    } finally {
      setResendingUid(null);
    }
  }

  const totalZoomPaid = stdPaid.length + proPaid.length;

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Overview"
        title="Command Dashboard"
        subtitle={`Built for 375px live-day mobile control & real-time operations across all 4 summit phases.`}
        actions={
          <>
            <button
              type="button"
              onClick={() => admin.setLiveModeOverride(!admin.liveModeOverride)}
              className={isLiveMode ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
            >
              {isLiveMode ? "Live View: ON" : "Switch to Live-Day View"}
            </button>
          </>
        }
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="border border-[#383838] bg-[#f4ebff] p-3.5">
          <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">Current Phase</p>
          <p className="mt-1 font-jost text-[24px] font-medium uppercase leading-none text-black">
            {config.phase}
          </p>
          <p className="mt-1.5 font-space-mono text-[12px] text-black/75">
            Topics {config.topicsReleased ? "ON" : "OFF"} · Speakers {config.speakersReleased ? "ON" : "OFF"}
          </p>
        </div>

        <div className="border border-[#383838] bg-white p-3.5">
          <p className="font-space-mono text-[12px] uppercase text-black/65">Countdown</p>
          <p className="mt-1 font-jost text-[24px] font-medium leading-none text-black">
            {daysToSummit}d to Summit
          </p>
          <p className="mt-1.5 font-space-mono text-[12px] text-black/70">
            {daysToBuild}d to Build Day (21 Aug)
          </p>
        </div>

        <div className="border border-[#383838] bg-white p-3.5">
          <p className="font-space-mono text-[12px] uppercase text-black/65">Total Registrations</p>
          <p className="mt-1 font-jost text-[24px] font-medium leading-none text-black">
            {attendees.length}
          </p>
          <p className="mt-1.5 font-space-mono text-[12px] text-black/70">
            {waitlistedCount} waitlisted · {totalZoomPaid} paid
          </p>
        </div>

        <div className="border border-[#383838] bg-white p-3.5">
          <p className="font-space-mono text-[12px] uppercase text-black/65">Collected Revenue</p>
          <p className="mt-1 font-jost text-[24px] font-medium leading-none text-black">
            {naira(totalRevenueNgn)}
          </p>
          <p className="mt-1.5 font-space-mono text-[12px] text-black/70">
            {refundedCount} refunded · {needsReviewOrders.length} alerts
          </p>
        </div>
      </div>

      {/* Live-Day Mobile Home (Section 4.1 #7 & Section 7) */}
      {isLiveMode ? (
        <div className="space-y-4 border-2 border-[#6408cd] bg-[#f4ebff]/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Live-Day Control Mode (375px Mobile Ready)
              </p>
              <h2 className="font-jost text-[22px] text-black">
                Active Stage: {config.liveSessionN === "break" ? `BREAK (Back ${config.liveBreakTime})` : `Session ${config.liveSessionN}`}
              </h2>
            </div>
            <StatusPill tone={totalZoomPaid > 270 ? "red" : "green"}>
              Zoom Capacity: {totalZoomPaid} / 300
            </StatusPill>
          </div>

          {/* Live Stage Session Selector */}
          {can(role, "kill_switches") ? (
            <div className="flex flex-wrap gap-1.5">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    admin.updateSummitConfigAudited(
                      { liveSessionN: s.n },
                      "set_live_session",
                      `Switched live stage to Session ${s.n}`,
                    )
                  }
                  className={`px-3 py-2 font-space-mono text-[12px] font-bold uppercase ${
                    config.liveSessionN === s.n
                      ? "bg-[#6408cd] text-white"
                      : "border border-black/30 bg-white text-black hover:bg-black hover:text-white"
                  }`}
                >
                  S{s.n}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  admin.updateSummitConfigAudited(
                    { liveSessionN: "break", liveBreakTime: config.liveBreakTime || "13:30 WAT" },
                    "set_live_break",
                    "Switched stage to Break",
                  )
                }
                className={`px-3 py-2 font-space-mono text-[12px] font-bold uppercase ${
                  config.liveSessionN === "break"
                    ? "bg-amber-600 text-white"
                    : "border border-black/30 bg-white text-black hover:bg-amber-100"
                }`}
              >
                Break
              </button>
            </div>
          ) : null}

          {/* Giant Touch Controls */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <a
              href={vaultStandard.zoomJoinUrl || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] items-center justify-center border border-black bg-white px-3 text-center font-space-grotesk text-[13px] font-bold uppercase text-black hover:bg-[#e2ff51]"
            >
              Open Zoom Room ↗
            </a>
            <a
              href={vaultFree.youtubeStreamUrl || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] items-center justify-center border border-black bg-white px-3 text-center font-space-grotesk text-[13px] font-bold uppercase text-black hover:bg-[#e2ff51]"
            >
              Open YouTube ↗
            </a>
            <button
              type="button"
              onClick={() => onNavigate("links")}
              className="min-h-[48px] border border-black bg-[#121212] px-3 font-space-grotesk text-[13px] font-bold uppercase text-[#e2ff51] hover:bg-[#6408cd] hover:text-white"
            >
              Rotate Link
            </button>
            {can(role, "kill_switches") ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      level: 2,
                      title: config.maintenance ? "Disable Maintenance Mode?" : "Enable Maintenance Mode?",
                      summary: config.maintenance
                        ? "Restores public access immediately."
                        : "Hides public landing page behind maintenance screen (My pass stays open).",
                      requireReason: true,
                      onConfirm: async (reason) => {
                        await admin.updateSummitConfigAudited(
                          { maintenance: !config.maintenance },
                          "toggle_maintenance",
                          reason,
                        );
                      },
                    })
                  }
                  className={config.maintenance ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                >
                  {config.maintenance ? "Maintenance: ON" : "Maintenance: OFF"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      level: 2,
                      title: config.paymentsEnabled === false ? "Resume Ticket Sales?" : "Pause Ticket Sales?",
                      summary: "Immediately disables or resumes Paystack checkout routes.",
                      requireReason: true,
                      onConfirm: async (reason) => {
                        await admin.updateSummitConfigAudited(
                          { paymentsEnabled: !(config.paymentsEnabled !== false) },
                          "toggle_payments",
                          reason,
                        );
                      },
                    })
                  }
                  className={config.paymentsEnabled === false ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                >
                  {config.paymentsEnabled === false ? "Payments: PAUSED" : "Payments: ON"}
                </button>
              </>
            ) : null}
          </div>

          {/* Quick Attendee Email Lookup + Runbook */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Quick Attendee Lookup" kicker="Instant Support">
              <input
                type="search"
                value={quickEmail}
                onChange={(e) => setQuickEmail(e.target.value)}
                placeholder="Type attendee email or name..."
                className={ADMIN_INPUT}
              />
              <div className="mt-3 space-y-2">
                {quickMatch.map((att) => (
                  <div
                    key={att.uid}
                    className="flex flex-wrap items-center justify-between gap-2 border border-black/15 bg-[#f8f8f8] p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-space-mono text-[12px] font-bold text-black">
                        {att.email}
                      </p>
                      <p className="font-switzer text-[13px] text-black/70">
                        {att.displayName || "—"} · {att.status}
                      </p>
                    </div>
                    {can(role, "email_resend_access") ? (
                      <button
                        type="button"
                        disabled={resendingUid === att.uid}
                        onClick={() => quickResendAccess(att.uid, att.email, att.status)}
                        className="bg-[#121212] px-2.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] hover:bg-[#6408cd] hover:text-white"
                      >
                        {resendingUid === att.uid ? "Sending…" : "Resend Access"}
                      </button>
                    ) : null}
                  </div>
                ))}
                {quickEmail.trim() && quickMatch.length === 0 ? (
                  <p className="font-switzer text-[13px] text-black/60">No matching attendee.</p>
                ) : null}
              </div>
            </Card>

            <Card title="Live Incident Runbook" kicker="Emergency Checklist">
              <div className="space-y-2">
                {DEFAULT_RUNBOOK_STEPS.map((step) => {
                  const checked = Boolean(admin.runbookChecks[step.id]);
                  return (
                    <label
                      key={step.id}
                      className="flex cursor-pointer items-start gap-2.5 border border-black/15 p-2 hover:bg-[#f8f8f8]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!can(role, "kill_switches")}
                        onChange={(e) => admin.toggleRunbookCheck(step.id, e.target.checked)}
                        className="mt-0.5 size-4 accent-[#6408cd]"
                      />
                      <span
                        className={`font-switzer text-[13px] leading-snug ${
                          checked ? "text-black/45 line-through" : "text-black"
                        }`}
                      >
                        {step.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {/* 6 Core Dashboard Cards */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {/* 1. Waitlist */}
        <Card title="Waitlist & Referrals" kicker="Growth">
          <div className="flex items-end justify-between">
            <div>
              <p className="font-jost text-[32px] font-medium leading-none">{waitlistedCount}</p>
              <p className="mt-1 font-space-mono text-[12px] text-black/65">
                {referralRatePct}% referred ({referredSignups} joins)
              </p>
            </div>
            <div className="flex h-12 items-end gap-1">
              {sparklineBars.map((cnt, i) => (
                <div
                  key={i}
                  title={`Day ${i + 1}: ${cnt}`}
                  style={{ height: `${Math.max(12, Math.round((cnt / maxSpark) * 100))}%` }}
                  className="w-2 bg-[#6408cd]/75"
                />
              ))}
            </div>
          </div>

          <div className="mt-4 border-t border-black/10 pt-3">
            <p className="font-space-mono text-[12px] uppercase text-black/60">
              Top 5 Referrers (Masked PII)
            </p>
            {topReferrers.length === 0 ? (
              <p className="mt-1.5 font-switzer text-[13px] text-black/55">No referrals recorded yet.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {topReferrers.map((r) => (
                  <li key={r.uid} className="flex justify-between font-space-mono text-[12px]">
                    <span>{maskEmail(r.email)}</span>
                    <strong className="text-[#6408cd]">{r.count} ref</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* 2. Seats */}
        <Card title="Pass Capacities & Seats" kicker="Inventory">
          <div className="space-y-3">
            {[
              { label: "Free Live", taken: freeTaken, cap: freeCap },
              { label: "Standard EB", taken: Math.max(0, stdCap - config.standardEbRemaining), cap: stdCap },
              { label: "Pro EB", taken: Math.max(0, proCap - config.proEbRemaining), cap: proCap },
            ].map((gauge) => {
              const pct = Math.min(100, Math.round((gauge.taken / Math.max(1, gauge.cap)) * 100));
              return (
                <div key={gauge.label}>
                  <div className="flex justify-between font-space-mono text-[12px]">
                    <span>{gauge.label}</span>
                    <span>
                      {gauge.taken} / {gauge.cap}
                    </span>
                  </div>
                  <div className="mt-1 h-2.5 w-full bg-black/10">
                    <div className="h-full bg-[#6408cd]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            <p className="border-t border-black/10 pt-2 font-space-mono text-[12px] text-black/70">
              Comp passes issued: <strong>{compPasses}</strong> · Pending orders: <strong>{pendingOrders.length}</strong>
            </p>
          </div>
        </Card>

        {/* 3. Revenue */}
        <Card
          title="Revenue Breakdown"
          kicker="Paystack Ledger"
          right={
            <button
              type="button"
              onClick={() => onNavigate("orders")}
              className="font-space-mono text-[12px] uppercase text-[#6408cd] underline"
            >
              Orders →
            </button>
          }
        >
          <p className="font-jost text-[32px] font-medium leading-none">{naira(totalRevenueNgn)}</p>
          <dl className="mt-4 space-y-2 border-t border-black/10 pt-3 font-space-mono text-[12px]">
            <div className="flex justify-between">
              <dt className="text-black/70">Standard ({stdPaid.length})</dt>
              <dd className="font-bold">{naira(stdRevenue)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-black/70">Pro ({proPaid.length})</dt>
              <dd className="font-bold">{naira(proRevenue)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-black/70">Needs Review Orders</dt>
              <dd className="font-bold text-red-700">{needsReviewOrders.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-black/70">Refunded</dt>
              <dd>{refundedCount}</dd>
            </div>
          </dl>
        </Card>

        {/* 4. Sponsors */}
        <Card
          title="Sponsors & Slots"
          kicker="6 Session Partners"
          right={
            can(role, "sponsors_public") ? (
              <button
                type="button"
                onClick={() => onNavigate("sponsors")}
                className="font-space-mono text-[12px] uppercase text-[#6408cd] underline"
              >
                Pipeline →
              </button>
            ) : null
          }
        >
          <p className="font-jost text-[32px] font-medium leading-none">
            {sponsorPaidOrSigned} of 6 <span className="text-[16px] text-black/60">confirmed</span>
          </p>
          {can(role, "sponsors_finance") ? (
            <p className="mt-1 font-space-mono text-[12px] text-[#6408cd]">
              Total pipeline pledged: {naira(totalSponsorPledged)}
            </p>
          ) : null}
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-black/10 pt-3 font-space-mono text-[12px]">
            {(["prospect", "contacted", "call_booked", "proposal_sent", "signed", "paid"] as const).map(
              (stg) => (
                <div key={stg} className="bg-[#f6f6f6] p-2">
                  <span className="block truncate text-[11px] uppercase text-black/60">
                    {stg.replace("_", " ")}
                  </span>
                  <strong>{sponsors.filter((s) => s.stage === stg).length}</strong>
                </div>
              ),
            )}
          </div>
        </Card>

        {/* 5. System Health */}
        <Card title="System Health" kicker="8 Diagnostics" className="xl:col-span-2">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {healthChecks.map((hc) => (
              <div
                key={hc.label}
                className="flex items-center justify-between border border-black/15 px-3 py-2"
              >
                <div>
                  <p className="font-space-grotesk text-[14px] font-bold text-black">{hc.label}</p>
                  <p className="font-switzer text-[12px] text-black/70">{hc.detail}</p>
                </div>
                <StatusPill tone={hc.status}>{hc.status.toUpperCase()}</StatusPill>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Activity Feed */}
      <Card
        title="Recent Admin Activity"
        kicker="Last 20 Audit Writes"
        right={
          can(role, "audit_own") ? (
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="font-space-mono text-[12px] uppercase text-[#6408cd] underline"
            >
              Full Audit Log →
            </button>
          ) : null
        }
      >
        {auditLogs.length === 0 ? (
          <p className="font-switzer text-[14px] text-black/65">
            No audit events recorded yet. Actions you take appear here immediately.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/20 text-black/65">
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Actor</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.slice(0, 20).map((log) => (
                  <tr key={log.id} className="border-b border-black/10">
                    <td className="py-2 pr-3 whitespace-nowrap text-black/70">
                      {formatWatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-2 pr-3">{log.actorEmail}</td>
                    <td className="py-2 pr-3 font-bold text-[#6408cd]">{log.action}</td>
                    <td className="py-2 pr-3 font-switzer text-[13px]">{log.reason}</td>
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
