import { useMemo, useState } from "react";
import { naira, safeExternalUrl, SEAT_CAPS } from "../../config";
import { useSummit } from "../../store";
import { DEFAULT_RUNBOOK_STEPS } from "../defaults";
import { computeRevenueMetrics } from "../revenue";
import { can, canAccessNav, formatWatTimestamp, maskEmail } from "../rbac";
import { useAdminConsole } from "../store";
import type { AdminNavKey } from "../types";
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
  onNavigate: (tab: AdminNavKey) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const {
    config,
    attendees,
    orders,
    sponsors,
    sponsorFinance,
    speakers,
    sessions,
    vaultFree,
    vaultStandard,
    auditLogs,
    serverHealth,
    role,
  } = admin;

  const [quickEmail, setQuickEmail] = useState("");
  const [resendingUid, setResendingUid] = useState<string | null>(null);
  const [revScope, setRevScope] = useState<"tickets" | "tickets_sponsors">("tickets");

  const isLiveMode = config.phase === "live" || admin.liveModeOverride;
  const [dashTab, setDashTab] = useState<"overview" | "live" | "health" | "activity">(
    isLiveMode ? "live" : "overview",
  );
  const canSeeMoney = role === "owner" || role === "finance";

  const lastUpdatedLabel = useMemo(() => {
    const d = new Date(admin.lastUpdatedAt);
    return `${new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d)} WAT`;
  }, [admin.lastUpdatedAt]);

  // Waitlist & referral metrics
  const waitlistedAttendees = attendees.filter((a) => a.isWaitlisted);
  const waitlistedCount = waitlistedAttendees.length;
  const waitlistConvertedCount = waitlistedAttendees.filter(
    (a) => a.status === "paid_standard" || a.status === "paid_pro",
  ).length;
  const waitlistConversionPct =
    waitlistedCount > 0 ? Math.round((waitlistConvertedCount / waitlistedCount) * 100) : 0;

  const referralCountsByUid = useMemo(() => {
    const map = new Map<string, number>();
    admin.referralsList.forEach((r) => {
      map.set(r.referrerUid, (map.get(r.referrerUid) || 0) + 1);
    });
    return map;
  }, [admin.referralsList]);

  const threeOfThreeCount = useMemo(() => {
    let count = 0;
    referralCountsByUid.forEach((v) => {
      if (v >= 3) count += 1;
    });
    return count;
  }, [referralCountsByUid]);

  const topReferrers = useMemo(() => {
    return Array.from(referralCountsByUid.entries())
      .map(([uid, count]) => {
        const reg = attendees.find((a) => a.uid === uid);
        return { uid, count, email: reg?.email || uid };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [attendees, referralCountsByUid]);

  // 7-day waitlist sparkline
  const sparkline7 = useMemo(() => {
    const buckets = new Array<number>(7).fill(0);
    const now = Date.now();
    attendees.forEach((a) => {
      const ts = (a.createdAt as { toDate?: () => Date } | undefined)?.toDate?.();
      if (!ts) return;
      const diffDays = Math.floor((now - ts.getTime()) / DAY_MS);
      if (diffDays >= 0 && diffDays < 7) {
        buckets[6 - diffDays] += 1;
      }
    });
    return buckets;
  }, [attendees]);
  const maxSpark = Math.max(1, ...sparkline7);

  // Inventory & holds
  const freeCap = config.freeCap ?? SEAT_CAPS.free;
  const stdCap = config.standardCap ?? SEAT_CAPS.standard;
  const proCap = config.proCap ?? SEAT_CAPS.pro;

  const freeSold = attendees.filter((a) => a.status === "free_live" && !a.anonymised).length;
  const stdPaid = attendees.filter(
    (a) => a.status === "paid_standard" && a.refundStatus !== "refunded" && !a.anonymised,
  );
  const proPaid = attendees.filter(
    (a) => a.status === "paid_pro" && a.refundStatus !== "refunded" && !a.anonymised,
  );

  const liveOrders = useMemo(() => orders.filter((o) => !o.smokeTest), [orders]);
  const pendingOrders = liveOrders.filter((o) => o.status === "pending");
  const stdHeld = pendingOrders.filter((o) => o.tier === "standard").length;
  const proHeld = pendingOrders.filter((o) => o.tier === "pro").length;

  const stdRegularSold = liveOrders.filter(
    (o) =>
      o.tier === "standard" &&
      o.priceType === "regular" &&
      (o.status === "paid" || o.status === "verified"),
  ).length;
  const proRegularSold = liveOrders.filter(
    (o) =>
      o.tier === "pro" &&
      o.priceType === "regular" &&
      (o.status === "paid" || o.status === "verified"),
  ).length;

  const compByType = useMemo(() => {
    const counts: Record<string, number> = {};
    attendees.forEach((a) => {
      if (a.compType && !a.anonymised) {
        counts[a.compType] = (counts[a.compType] || 0) + 1;
      }
    });
    return counts;
  }, [attendees]);
  const totalCompPasses = Object.values(compByType).reduce((s, n) => s + n, 0);

  const needsReviewOrders = liveOrders.filter((o) => o.status === "needs_review");
  const refundedCount = attendees.filter((a) => a.refundStatus === "refunded").length;
  const pendingRefundRequests = attendees.filter((a) => a.refundStatus === "requested").length;

  const interactiveZoomCap = Math.max(1, stdCap + proCap);
  const totalZoomPaid = stdPaid.length + proPaid.length;
  const zoomTone: "green" | "amber" | "red" =
    totalZoomPaid >= Math.round(interactiveZoomCap * 0.95)
      ? "red"
      : totalZoomPaid >= Math.round(interactiveZoomCap * 0.83)
        ? "amber"
        : "green";

  // Revenue Ledger (Owner & Finance only) — single shared source of truth across Dashboard & Orders
  const revenueStats = useMemo(() => {
    const m = computeRevenueMetrics({
      orders,
      attendees,
      sponsors,
      sponsorFinance,
      upgradeRule: config.upgradeRule,
      includeSmokeTests: false,
    });
    const gross =
      revScope === "tickets_sponsors" ? m.ticketsGross + m.sponsorCollected : m.ticketsGross;
    const net = Math.max(0, gross - m.feesNgn);
    return {
      ...m,
      gross,
      net,
    };
  }, [attendees, config.upgradeRule, orders, revScope, sponsorFinance, sponsors]);

  // Sponsor Pipeline
  const sponsorPaidOrSigned = sponsors.filter(
    (s) => s.stage === "signed" || s.stage === "paid",
  ).length;
  const dueSponsorActions = sponsors
    .filter((s) => Boolean(s.nextAction))
    .slice(0, 3);

  // 9 Health checks + Stale detection (>15 min)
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

  const healthTimestampMs = serverHealth?.lastHealthCheckAt
    ? Date.parse(serverHealth.lastHealthCheckAt)
    : admin.lastUpdatedAt;
  const isHealthStale =
    Boolean(serverHealth) &&
    !Number.isNaN(healthTimestampMs) &&
    Date.now() - healthTimestampMs > 15 * 60_000;

  const healthChecks: {
    label: string;
    status: "green" | "amber" | "red";
    value: string;
    fixTarget?: AdminNavKey;
  }[] = [
    {
      label: "Firebase Realtime",
      status: summit.configExists ? "green" : "amber",
      value: summit.configExists ? "Connected" : "Using defaults",
      fixTarget: "phase",
    },
    {
      label: "Paystack API",
      status: serverHealth?.paystackConfigured ? "green" : "amber",
      value: serverHealth?.paystackConfigured ? "Live secret set" : "Sandbox mode",
      fixTarget: "settings",
    },
    {
      label: "Email Provider",
      status: serverHealth?.emailProviderConfigured ? "green" : "amber",
      value: serverHealth?.emailProviderConfigured ? "Resend active" : "Queue log mode",
      fixTarget: "email",
    },
    {
      label: "Scheduled Timers",
      status: config.scheduledPhaseAt || serverHealth?.lastCronRunAt ? "green" : "amber",
      value: config.scheduledPhaseAt ? `${config.scheduledPhase} queued` : "Manual mode",
      fixTarget: "phase",
    },
    {
      label: "Backup Recency",
      status: config.lastBackupAt ? "green" : "amber",
      value: config.lastBackupAt ? formatWatTimestamp(config.lastBackupAt) : "Not recorded",
      fixTarget: "settings",
    },
    {
      label: "Webhook Recency",
      status: config.lastWebhookAt || serverHealth?.lastWebhookAt ? "green" : "amber",
      value: config.lastWebhookAt
        ? formatWatTimestamp(config.lastWebhookAt)
        : "No webhooks yet",
      fixTarget: "orders",
    },
    {
      label: "Links Vault",
      status: missingLinksCount === 0 ? "green" : "amber",
      value: missingLinksCount === 0 ? "Phase links ready" : `${missingLinksCount} link(s) missing`,
      fixTarget: "links",
    },
    {
      label: "Orders Review",
      status: needsReviewOrders.length > 0 ? "red" : pendingOrders.length > 0 ? "amber" : "green",
      value:
        needsReviewOrders.length > 0
          ? `${needsReviewOrders.length} flagged`
          : `${pendingOrders.length} pending`,
      fixTarget: "orders",
    },
    {
      label: "Refund Queue",
      status: pendingRefundRequests > 0 ? "red" : "green",
      value: `${pendingRefundRequests} open request(s)`,
      fixTarget: "refunds",
    },
  ];

  // Prioritised Needs Attention queue
  const needsAttentionItems = useMemo(() => {
    const items: {
      id: string;
      severity: "red" | "amber";
      title: string;
      detail: string;
      target: AdminNavKey;
    }[] = [];

    if (needsReviewOrders.length > 0) {
      items.push({
        id: "orders_review",
        severity: "red",
        title: `${needsReviewOrders.length} Paystack order(s) need manual review`,
        detail: "Verify reference and reconcile attendee seat.",
        target: "orders",
      });
    }
    if (pendingRefundRequests > 0) {
      items.push({
        id: "refunds_open",
        severity: "red",
        title: `${pendingRefundRequests} pending refund request(s)`,
        detail: "Open Refunds to issue Paystack refunds directly for paid transactions.",
        target: "refunds",
      });
    }
    if (totalZoomPaid >= Math.round(interactiveZoomCap * 0.83)) {
      items.push({
        id: "zoom_capacity",
        severity: totalZoomPaid >= Math.round(interactiveZoomCap * 0.95) ? "red" : "amber",
        title: `Zoom interactive seats at ${totalZoomPaid} / ${interactiveZoomCap}`,
        detail: "Monitor Zoom interactive seat cap or adjust seat capacity.",
        target: "pricing",
      });
    }
    const incompleteSpeakers = speakers.filter(
      (s) => s.status !== "release_signed" || !s.photoUrl || !s.bio,
    ).length;
    if (incompleteSpeakers > 0) {
      items.push({
        id: "speakers_open",
        severity: "amber",
        title: `${incompleteSpeakers} speaker checklist(s) incomplete`,
        detail: "Bio, headshot or signed release missing.",
        target: "programme",
      });
    }
    if (config.maintenance) {
      items.push({
        id: "maint_on",
        severity: "red",
        title: "Maintenance mode is ON",
        detail: "Public site hidden behind maintenance banner.",
        target: "phase",
      });
    }
    return items;
  }, [config.maintenance, interactiveZoomCap, needsReviewOrders.length, pendingRefundRequests, speakers, totalZoomPaid]);

  // Country & Discipline breakdowns
  const topCountries = useMemo(() => {
    const map = new Map<string, number>();
    attendees.forEach((a) => {
      const c = (a.city || "Unspecified").trim() || "Unspecified";
      map.set(c, (map.get(c) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [attendees]);

  const topDisciplines = useMemo(() => {
    const map = new Map<string, number>();
    attendees.forEach((a) => {
      const d = (a.discipline || "Unspecified").trim() || "Unspecified";
      map.set(d, (map.get(d) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [attendees]);

  // Quick lookup for Live Mode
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

  const phaseLabel =
    config.phase === "waitlist"
      ? "Waitlist"
      : config.phase === "open"
        ? "Registration Open"
        : config.phase === "live"
          ? "Summit Live"
          : "Post-Event";

  const healthIssuesCount = healthChecks.filter((h) => h.status !== "green").length;

  function handleToggleLiveMode() {
    const next = !admin.liveModeOverride;
    admin.setLiveModeOverride(next);
    if (next) {
      setDashTab("live");
    } else if (config.phase !== "live") {
      setDashTab("overview");
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Overview"
        title="Dashboard"
        subtitle={`Updated ${lastUpdatedLabel} · Auto-refreshes every 60s`}
        actions={
          <>
            <button
              type="button"
              onClick={() => void admin.refreshDashboard()}
              className={ADMIN_BTN_OUTLINE}
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={handleToggleLiveMode}
              className={isLiveMode ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
            >
              {isLiveMode ? "Live Day: ON" : "Live Day Mode"}
            </button>
          </>
        }
      />

      {/* Alert Strip (Only shown if there are real blockers or paused safeguards) */}
      {(needsAttentionItems.length > 0 ||
        config.maintenance ||
        (config.paymentsEnabled === false && !config.freeSummitMode) ||
        config.freeRegistrationEnabled === false) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <div className="min-w-0">
            <p className="font-space-grotesk text-[14px] font-semibold text-amber-950">
              {needsAttentionItems.length > 0
                ? `${needsAttentionItems.length} item${needsAttentionItems.length === 1 ? "" : "s"} need attention — ${needsAttentionItems[0].title}`
                : "Site safeguards are currently active"}
            </p>
            <p className="font-switzer text-[13px] text-amber-900/80">
              {needsAttentionItems[0]?.detail ||
                "Maintenance or registration pause flags are turned on."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {needsAttentionItems[0] && canAccessNav(role, needsAttentionItems[0].target) ? (
              <button
                type="button"
                onClick={() => onNavigate(needsAttentionItems[0].target)}
                className={ADMIN_BTN_OUTLINE}
              >
                Resolve →
              </button>
            ) : canAccessNav(role, "phase") ? (
              <button
                type="button"
                onClick={() => onNavigate("phase")}
                className={ADMIN_BTN_OUTLINE}
              >
                Review Flags →
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* Top 4 Calm At-A-Glance Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Event Phase & Visibility */}
        <Card
          kicker="Public Site State"
          title={phaseLabel}
          right={
            canAccessNav(role, "phase") ? (
              <button
                type="button"
                onClick={() => onNavigate("phase")}
                className="cursor-pointer font-switzer text-[12px] font-medium text-[#6408cd] hover:underline"
              >
                Manage →
              </button>
            ) : null
          }
        >
          <div className="space-y-1.5 font-switzer text-[13px] text-black/75">
            <div className="flex items-center justify-between">
              <span>Topics</span>
              <span className="font-medium text-black">
                {config.topicsReleased ? "Released" : "Hidden"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Speakers</span>
              <span className="font-medium text-black">
                {config.speakersReleased ? "Released" : "Hidden"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Access Model</span>
              <span className="font-medium text-black">
                {config.freeSummitMode
                  ? "Free Summit (₦0)"
                  : config.paymentsEnabled !== false
                    ? "Paid Active"
                    : "Payments Paused"}
              </span>
            </div>
          </div>
        </Card>

        {/* Card 2: Zoom & Paid Capacity */}
        <Card
          kicker="Interactive Zoom Cap"
          title={`${totalZoomPaid} / ${interactiveZoomCap}`}
          right={
            canAccessNav(role, "pricing") ? (
              <button
                type="button"
                onClick={() => onNavigate("pricing")}
                className="cursor-pointer font-switzer text-[12px] font-medium text-[#6408cd] hover:underline"
              >
                Seats →
              </button>
            ) : null
          }
        >
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-black/10">
            <div
              className={`h-full rounded-full ${
                zoomTone === "red"
                  ? "bg-red-600"
                  : zoomTone === "amber"
                    ? "bg-amber-500"
                    : "bg-emerald-600"
              }`}
              style={{ width: `${Math.min(100, Math.round((totalZoomPaid / interactiveZoomCap) * 100))}%` }}
            />
          </div>
          <div className="mt-3 flex items-center justify-between font-switzer text-[13px] text-black/70 tabular-nums">
            <span>
              Std {stdPaid.length} · Pro {proPaid.length}
            </span>
            <span>Free {freeSold}</span>
          </div>
        </Card>

        {/* Card 3: Waitlist & Referrals */}
        <Card
          kicker="Waitlist & Referrals"
          title={`${waitlistedCount} Waitlisted`}
          right={
            canAccessNav(role, "attendees") ? (
              <button
                type="button"
                onClick={() => onNavigate("attendees")}
                className="cursor-pointer font-switzer text-[12px] font-medium text-[#6408cd] hover:underline"
              >
                Guests →
              </button>
            ) : null
          }
        >
          <p className="font-switzer text-[13px] text-black/70 tabular-nums">
            {waitlistConversionPct}% converted · {threeOfThreeCount} hit 3/3 referrals
          </p>
          <div className="mt-3 flex h-8 items-end gap-1">
            {sparkline7.map((cnt, i) => (
              <div
                key={i}
                title={`Day -${6 - i}: ${cnt}`}
                style={{ height: `${Math.max(14, Math.round((cnt / maxSpark) * 100))}%` }}
                className="flex-1 rounded-sm bg-[#6408cd]/80"
              />
            ))}
          </div>
        </Card>

        {/* Card 4: Revenue (Owner/Finance) or Passes (Staff) */}
        <Card
          kicker={canSeeMoney ? "Collected Revenue" : "Paid Passes"}
          title={canSeeMoney ? naira(revenueStats.gross) : `${totalZoomPaid} Active`}
          right={
            canSeeMoney ? (
              <div className="flex rounded-md border border-black/15 bg-[#f6f6f6] p-0.5 font-switzer text-[11px]">
                <button
                  type="button"
                  onClick={() => setRevScope("tickets")}
                  className={`cursor-pointer rounded px-2 py-0.5 font-medium ${
                    revScope === "tickets" ? "bg-white text-black shadow-xs" : "text-black/60"
                  }`}
                >
                  Tickets
                </button>
                <button
                  type="button"
                  onClick={() => setRevScope("tickets_sponsors")}
                  className={`cursor-pointer rounded px-2 py-0.5 font-medium ${
                    revScope === "tickets_sponsors"
                      ? "bg-white text-black shadow-xs"
                      : "text-black/60"
                  }`}
                >
                  +Sponsors
                </button>
              </div>
            ) : null
          }
        >
          {canSeeMoney ? (
            <div className="space-y-1 font-switzer text-[13px] text-black/75 tabular-nums">
              <div className="flex justify-between">
                <span>Paystack fees{revenueStats.hasEstimatedFee ? " (est.)" : ""}</span>
                <span>−{naira(revenueStats.feesNgn)}</span>
              </div>
              <div className="flex justify-between">
                <span>Net settled</span>
                <span className="font-semibold text-emerald-800">{naira(revenueStats.net)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pending checkout</span>
                <span>{naira(revenueStats.pendingAmount)}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-1 font-switzer text-[13px] text-black/75 tabular-nums">
              <div className="flex justify-between">
                <span>Pending holds</span>
                <span>{pendingOrders.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Comp passes</span>
                <span>{totalCompPasses}</span>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Progressive Disclosure Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-black/10 bg-white p-1.5">
        {(
          [
            { key: "overview", label: "Overview & Seats" },
            { key: "live", label: isLiveMode ? "Live Day (Active)" : "Live Day Controls" },
            {
              key: "health",
              label:
                healthIssuesCount > 0
                  ? `Health & Sponsors (${healthIssuesCount} notice${healthIssuesCount === 1 ? "" : "s"})`
                  : "Health & Sponsors",
            },
            { key: "activity", label: "Activity & Audience" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setDashTab(tab.key)}
            className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-2 font-space-grotesk text-[13px] font-semibold transition-colors ${
              dashTab === tab.key
                ? "bg-[#121212] text-[#e2ff51]"
                : "text-black/70 hover:bg-black/[0.04] hover:text-black"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & SEATS */}
      {dashTab === "overview" && (
        <div className="grid grid-cols-12 gap-5">
          {/* Seat Inventory Table */}
          <Card
            title="Ticket Inventory"
            kicker="Sold, Held, and Remaining Capacity"
            className="col-span-12 lg:col-span-7"
            right={
              canAccessNav(role, "pricing") ? (
                <button
                  type="button"
                  onClick={() => onNavigate("pricing")}
                  className="cursor-pointer font-switzer text-[13px] font-medium text-[#6408cd] hover:underline"
                >
                  Edit Caps & Pricing →
                </button>
              ) : null
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-switzer text-[13px] tabular-nums">
                <thead>
                  <tr className="border-b border-black/10 text-black/55">
                    <th className="py-2 pr-3 font-medium">Tier</th>
                    <th className="py-2 pr-3 font-medium">Sold</th>
                    <th className="py-2 pr-3 font-medium">Held</th>
                    <th className="py-2 pr-3 font-medium">Remaining</th>
                    <th className="py-2 font-medium">Cap</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-black/8">
                    <td className="py-2.5 pr-3 font-medium text-black">Free Live</td>
                    <td className="py-2.5 pr-3">{freeSold}</td>
                    <td className="py-2.5 pr-3 text-black/50">0</td>
                    <td className="py-2.5 pr-3 font-semibold text-[#6408cd]">
                      {config.freeSeatsRemaining}
                    </td>
                    <td className="py-2.5 text-black/70">{freeCap}</td>
                  </tr>
                  <tr className="border-b border-black/8">
                    <td className="py-2.5 pr-3 font-medium text-black">Standard Early Bird</td>
                    <td className="py-2.5 pr-3">{stdPaid.length}</td>
                    <td className="py-2.5 pr-3">{stdHeld}</td>
                    <td className="py-2.5 pr-3 font-semibold text-[#6408cd]">
                      {config.standardEbRemaining}
                    </td>
                    <td className="py-2.5 text-black/70">{stdCap}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-black">Pro Early Bird</td>
                    <td className="py-2.5 pr-3">{proPaid.length}</td>
                    <td className="py-2.5 pr-3">{proHeld}</td>
                    <td className="py-2.5 pr-3 font-semibold text-[#6408cd]">
                      {config.proEbRemaining}
                    </td>
                    <td className="py-2.5 text-black/70">{proCap}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap gap-4 border-t border-black/8 pt-3 font-switzer text-[13px] text-black/65 tabular-nums">
              <span>
                Regular sold: <strong className="text-black">Std {stdRegularSold}</strong> ·{" "}
                <strong className="text-black">Pro {proRegularSold}</strong>
              </span>
              <span>
                Comp passes: <strong className="text-black">{totalCompPasses}</strong>
                {totalCompPasses > 0
                  ? ` (${Object.entries(compByType)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(", ")})`
                  : ""}
              </span>
              <span>
                Refunded: <strong className="text-black">{refundedCount}</strong>
              </span>
            </div>
          </Card>

          {/* Action Queue & Quick Shortcuts */}
          <Card
            title="Action Queue"
            kicker="Priority Items & Common Shortcuts"
            className="col-span-12 lg:col-span-5"
          >
            {needsAttentionItems.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <p className="font-space-grotesk text-[14px] font-semibold text-emerald-900">
                  All clear
                </p>
                <p className="mt-0.5 font-switzer text-[13px] text-emerald-800/80">
                  No flagged orders, pending refunds, or missing speaker checklists.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {needsAttentionItems.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                      item.severity === "red"
                        ? "border-red-200 bg-red-50/80"
                        : "border-amber-200 bg-amber-50/80"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-space-grotesk text-[13px] font-semibold text-black">
                        {item.title}
                      </p>
                      <p className="mt-0.5 font-switzer text-[12px] text-black/70">{item.detail}</p>
                    </div>
                    {canAccessNav(role, item.target) ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.target)}
                        className="cursor-pointer shrink-0 font-switzer text-[12px] font-semibold text-[#6408cd] hover:underline"
                      >
                        Fix →
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 border-t border-black/8 pt-4">
              <p className="mb-2.5 font-switzer text-[12px] font-medium text-black/55">
                Jump to common tasks
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: "programme", label: "Edit Programme" },
                    { key: "attendees", label: "Find Attendee" },
                    { key: "orders", label: "Review Orders" },
                    { key: "links", label: "Access Links" },
                  ] as const
                )
                  .filter((shortcut) => canAccessNav(role, shortcut.key))
                  .map((shortcut) => (
                    <button
                      key={shortcut.key}
                      type="button"
                      onClick={() => onNavigate(shortcut.key)}
                      className="cursor-pointer rounded-md border border-black/10 bg-[#fafafa] px-3 py-2 text-left font-space-grotesk text-[13px] font-medium text-black transition-colors hover:border-[#6408cd]/40 hover:bg-[#f4ebff]/40"
                    >
                      {shortcut.label} →
                    </button>
                  ))}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: LIVE DAY CONTROLS */}
      {dashTab === "live" && (
        <div className="space-y-5">
          <Card
            title={
              config.liveSessionN === "break"
                ? `Stage on Break (Back ${config.liveBreakTime})`
                : `Stage: Session ${config.liveSessionN}`
            }
            kicker="Live Stage Control & Quick Safeguards"
            right={
              <StatusPill tone={zoomTone}>
                Zoom Cap: {totalZoomPaid} / {interactiveZoomCap}
              </StatusPill>
            }
          >
            {can(role, "kill_switches") ? (
              <div className="flex flex-wrap gap-2">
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
                    className={`cursor-pointer rounded-md px-3.5 py-2 font-space-grotesk text-[13px] font-semibold transition-colors ${
                      config.liveSessionN === s.n
                        ? "bg-[#6408cd] text-white"
                        : "border border-black/15 bg-white text-black hover:bg-black/5"
                    }`}
                  >
                    Session {s.n}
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
                  className={`cursor-pointer rounded-md px-3.5 py-2 font-space-grotesk text-[13px] font-semibold transition-colors ${
                    config.liveSessionN === "break"
                      ? "bg-amber-600 text-white"
                      : "border border-black/15 bg-white text-black hover:bg-amber-50"
                  }`}
                >
                  Break
                </button>
              </div>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {safeExternalUrl(vaultStandard.zoomJoinUrl) ? (
                <a
                  href={safeExternalUrl(vaultStandard.zoomJoinUrl) || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-center rounded-md border border-black/15 bg-white px-3 text-center font-space-grotesk text-[13px] font-semibold text-black hover:bg-[#e2ff51]"
                >
                  Zoom Room ↗
                </a>
              ) : (
                <span className="flex min-h-[44px] items-center justify-center rounded-md border border-black/10 bg-black/[0.02] px-3 text-center font-space-grotesk text-[13px] text-black/45">
                  Zoom Unset
                </span>
              )}
              {safeExternalUrl(vaultFree.youtubeStreamUrl) ? (
                <a
                  href={safeExternalUrl(vaultFree.youtubeStreamUrl) || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-center rounded-md border border-black/15 bg-white px-3 text-center font-space-grotesk text-[13px] font-semibold text-black hover:bg-[#e2ff51]"
                >
                  YouTube ↗
                </a>
              ) : (
                <span className="flex min-h-[44px] items-center justify-center rounded-md border border-black/10 bg-black/[0.02] px-3 text-center font-space-grotesk text-[13px] text-black/45">
                  YouTube Unset
                </span>
              )}
              <button
                type="button"
                onClick={() => onNavigate("links")}
                className={`${ADMIN_BTN_PRIMARY} min-h-[44px]`}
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
                        title: config.maintenance
                          ? "Disable Maintenance Mode?"
                          : "Enable Maintenance Mode?",
                        summary: config.maintenance
                          ? "Restores public storefront immediately."
                          : "Hides public landing page behind maintenance screen.",
                        requireReason: !config.maintenance,
                        minReasonLength: 10,
                        onConfirm: async (reason) => {
                          await admin.toggleFlagServer("maintenance", !config.maintenance, reason);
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
                        title:
                          config.paymentsEnabled === false ? "Resume Payments?" : "Pause Payments?",
                        summary: "Pauses or resumes Paystack checkout server-side.",
                        requireReason: config.paymentsEnabled !== false,
                        minReasonLength: 10,
                        onConfirm: async (reason) => {
                          await admin.toggleFlagServer(
                            "paymentsEnabled",
                            !(config.paymentsEnabled !== false),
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
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Quick Attendee Lookup" kicker="Instant Access Resend">
              <input
                type="search"
                value={quickEmail}
                onChange={(e) => setQuickEmail(e.target.value)}
                placeholder="Type attendee email or name..."
                className={ADMIN_INPUT}
              />
              <div className="mt-3 space-y-2">
                {quickMatch.length === 0 && quickEmail.trim() ? (
                  <p className="font-switzer text-[13px] text-black/55">
                    No matching attendee found.
                  </p>
                ) : null}
                {quickMatch.map((att) => (
                  <div
                    key={att.uid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-[#fafafa] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-space-mono text-[12px] font-bold text-black">
                        {role === "support" ? maskEmail(att.email) : att.email}
                      </p>
                      <p className="font-switzer text-[13px] text-black/70">
                        {att.displayName || "—"} · {att.status}
                      </p>
                    </div>
                    {can(role, "email_resend_access") ? (
                      <button
                        type="button"
                        disabled={resendingUid === att.uid}
                        onClick={() => void quickResendAccess(att.uid, att.email, att.status)}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        {resendingUid === att.uid ? "Sending…" : "Resend Access"}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Live Runbook" kicker="Day-of Checklist">
              <div className="space-y-2">
                {DEFAULT_RUNBOOK_STEPS.map((step) => {
                  const checked = Boolean(admin.runbookChecks[step.id]);
                  return (
                    <label
                      key={step.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/10 p-2.5 hover:bg-black/[0.02]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!can(role, "kill_switches")}
                        onChange={(e) => void admin.toggleRunbookCheck(step.id, e.target.checked)}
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
      )}

      {/* TAB 3: HEALTH & SPONSORS */}
      {dashTab === "health" && (
        <div className="grid grid-cols-12 gap-5">
          <Card
            title="System Health"
            kicker="9 Operational Checks"
            className="col-span-12 lg:col-span-7"
            right={isHealthStale ? <StatusPill tone="amber">Health data stale</StatusPill> : null}
          >
            <div className="divide-y divide-black/8">
              {healthChecks.map((hc) => (
                <div key={hc.label} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-space-grotesk text-[14px] font-medium text-black">
                      {hc.label}
                    </p>
                    <p className="truncate font-switzer text-[12px] text-black/60">{hc.value}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <StatusPill tone={hc.status}>
                      {hc.status === "green"
                        ? "Ready"
                        : hc.status === "amber"
                          ? "Check"
                          : "Action needed"}
                    </StatusPill>
                    {hc.status !== "green" && hc.fixTarget && canAccessNav(role, hc.fixTarget) ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(hc.fixTarget!)}
                        className="cursor-pointer font-switzer text-[12px] font-medium text-[#6408cd] hover:underline"
                      >
                        Fix →
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Sponsor Pipeline"
            kicker={
              sessions.length > 0
                ? `${sessions.filter((s) => s.n !== "BD" && s.day !== "Build Day").length || sessions.length} Session Partner Slots (+ General)`
                : "Session & General Partners"
            }
            className="col-span-12 lg:col-span-5"
            right={
              canAccessNav(role, "sponsors") ? (
                <button
                  type="button"
                  onClick={() => onNavigate("sponsors")}
                  className="cursor-pointer font-switzer text-[13px] font-medium text-[#6408cd] hover:underline"
                >
                  Open Pipeline →
                </button>
              ) : null
            }
          >
            <p className="font-jost text-[28px] font-medium leading-none tabular-nums">
              {sponsorPaidOrSigned}{" "}
              <span className="font-switzer text-[14px] font-normal text-black/60">
                confirmed · {sponsors.length} tracked
              </span>
            </p>
            {canSeeMoney ? (
              <p className="mt-1.5 font-switzer text-[13px] text-[#6408cd] tabular-nums">
                Pledged: {naira(revenueStats.sponsorPledged)} · Collected:{" "}
                {naira(revenueStats.sponsorCollected)}
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-black/8 pt-4 font-switzer text-[12px] tabular-nums">
              {(
                ["prospect", "contacted", "call_booked", "proposal_sent", "signed", "paid"] as const
              ).map((stg) => (
                <div key={stg} className="rounded-md bg-[#f6f6f6] px-2.5 py-2">
                  <span className="block truncate capitalize text-black/60">
                    {stg.replace("_", " ")}
                  </span>
                  <strong className="text-[14px] text-black">
                    {sponsors.filter((s) => s.stage === stg).length}
                  </strong>
                </div>
              ))}
            </div>

            {dueSponsorActions.length > 0 ? (
              <div className="mt-4 space-y-1.5 border-t border-black/8 pt-3">
                <p className="font-switzer text-[12px] font-medium text-black/55">Next actions</p>
                {dueSponsorActions.map((s) => (
                  <p key={s.id} className="font-switzer text-[13px] text-black/80">
                    <strong>{s.company}:</strong> {s.nextAction}{" "}
                    {s.nextDueDate ? `(${s.nextDueDate})` : ""}
                  </p>
                ))}
              </div>
            ) : null}
          </Card>
        </div>
      )}

      {/* TAB 4: ACTIVITY & AUDIENCE */}
      {dashTab === "activity" && (
        <div className="grid grid-cols-12 gap-5">
          <Card
            title="Recent Admin Activity"
            kicker="Last 20 Changes"
            className="col-span-12 lg:col-span-8"
            right={
              can(role, "audit_own") ? (
                <button
                  type="button"
                  onClick={() => onNavigate("audit")}
                  className="cursor-pointer font-switzer text-[13px] font-medium text-[#6408cd] hover:underline"
                >
                  Full Audit Log →
                </button>
              ) : null
            }
          >
            {auditLogs.length === 0 ? (
              <p className="font-switzer text-[14px] text-black/60">
                No audit events recorded yet. Changes made in this console appear here automatically.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-switzer text-[13px]">
                  <thead>
                    <tr className="border-b border-black/10 text-black/55">
                      <th className="py-2 pr-3 font-medium">When</th>
                      <th className="py-2 pr-3 font-medium">Actor</th>
                      <th className="py-2 pr-3 font-medium">Action</th>
                      <th className="py-2 pr-3 font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.slice(0, 20).map((log) => (
                      <tr key={log.id} className="border-b border-black/8 last:border-b-0">
                        <td className="py-2.5 pr-3 whitespace-nowrap text-black/60 tabular-nums">
                          {formatWatTimestamp(log.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3">{log.actorEmail}</td>
                        <td className="py-2.5 pr-3 font-medium text-[#6408cd]">{log.action}</td>
                        <td className="py-2.5 pr-3 text-black/75">{log.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Audience & Referrers"
            kicker="Top Segments"
            className="col-span-12 lg:col-span-4"
          >
            <div className="space-y-4">
              <div>
                <p className="font-switzer text-[12px] font-semibold text-black/55">
                  Top Cities / Countries
                </p>
                <div className="mt-1.5 space-y-1 font-switzer text-[13px] tabular-nums">
                  {topCountries.length === 0 ? (
                    <p className="text-black/55">No data yet</p>
                  ) : (
                    topCountries.map(([c, n]) => (
                      <div key={c} className="flex justify-between">
                        <span className="truncate">{c}</span>
                        <strong>{n}</strong>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border-t border-black/8 pt-3">
                <p className="font-switzer text-[12px] font-semibold text-black/55">
                  Top Disciplines
                </p>
                <div className="mt-1.5 space-y-1 font-switzer text-[13px] tabular-nums">
                  {topDisciplines.length === 0 ? (
                    <p className="text-black/55">No data yet</p>
                  ) : (
                    topDisciplines.map(([d, n]) => (
                      <div key={d} className="flex justify-between">
                        <span className="truncate">{d}</span>
                        <strong>{n}</strong>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border-t border-black/8 pt-3">
                <p className="font-switzer text-[12px] font-semibold text-black/55">
                  Top Referrers
                </p>
                <div className="mt-1.5 space-y-1 font-switzer text-[13px] tabular-nums">
                  {topReferrers.length === 0 ? (
                    <p className="text-black/55">No referrals yet</p>
                  ) : (
                    topReferrers.map((r) => (
                      <div key={r.uid} className="flex justify-between">
                        <span className="truncate">{maskEmail(r.email)}</span>
                        <strong className="text-[#6408cd]">{r.count}</strong>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
