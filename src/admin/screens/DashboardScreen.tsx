import { useMemo, useState } from "react";
import { naira, SEAT_CAPS } from "../../config";
import { useSummit } from "../../store";
import { DEFAULT_RUNBOOK_STEPS } from "../defaults";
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

  const freeSold = attendees.filter((a) => a.status === "free_live").length;
  const stdPaid = attendees.filter((a) => a.status === "paid_standard");
  const proPaid = attendees.filter((a) => a.status === "paid_pro");

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const stdHeld = pendingOrders.filter((o) => o.tier === "standard").length;
  const proHeld = pendingOrders.filter((o) => o.tier === "pro").length;

  const stdRegularSold = orders.filter(
    (o) =>
      o.tier === "standard" &&
      o.priceType === "regular" &&
      (o.status === "paid" || o.status === "verified"),
  ).length;
  const proRegularSold = orders.filter(
    (o) =>
      o.tier === "pro" &&
      o.priceType === "regular" &&
      (o.status === "paid" || o.status === "verified"),
  ).length;

  const compByType = useMemo(() => {
    const counts: Record<string, number> = {};
    attendees.forEach((a) => {
      if (a.compType) {
        counts[a.compType] = (counts[a.compType] || 0) + 1;
      }
    });
    return counts;
  }, [attendees]);
  const totalCompPasses = Object.values(compByType).reduce((s, n) => s + n, 0);

  const needsReviewOrders = orders.filter((o) => o.status === "needs_review");
  const refundedCount = attendees.filter((a) => a.refundStatus === "refunded").length;
  const pendingRefundRequests = attendees.filter((a) => a.refundStatus === "requested").length;

  const totalZoomPaid = stdPaid.length + proPaid.length;
  const zoomTone: "green" | "amber" | "red" =
    totalZoomPaid >= 290 ? "red" : totalZoomPaid >= 250 ? "amber" : "green";

  // Revenue Ledger (Owner & Finance only)
  const revenueStats = useMemo(() => {
    const paidOrders = orders.filter((o) => o.status === "paid" || o.status === "verified");
    let grossTickets = 0;
    let feesNgn = 0;
    let hasEstimatedFee = false;

    if (paidOrders.length > 0) {
      for (const o of paidOrders) {
        grossTickets += o.amountNgn || 0;
        if (typeof o.feeKobo === "number") {
          feesNgn += o.feeKobo / 100;
        } else if ((o.amountNgn || 0) > 0) {
          hasEstimatedFee = true;
          const amtKobo = (o.amountNgn || 0) * 100;
          const waived = (o.amountNgn || 0) < 2500 ? 0 : 10000;
          feesNgn += Math.min(200000, Math.round(amtKobo * 0.015) + waived) / 100;
        }
      }
    } else {
      grossTickets = attendees
        .filter((a) => a.refundStatus !== "refunded")
        .reduce((acc, a) => acc + (a.amountPaidNgn || 0), 0);
    }

    const pendingAmount = pendingOrders.reduce((acc, o) => acc + (o.amountNgn || 0), 0);
    const sponsorCollected = Object.values(sponsorFinance).reduce(
      (sum, f) => sum + (f.depositNgn || 0),
      0,
    );
    const sponsorPledged = Object.values(sponsorFinance).reduce(
      (sum, f) => sum + (f.amountNgn || 0),
      0,
    );

    const gross = revScope === "tickets_sponsors" ? grossTickets + sponsorCollected : grossTickets;
    const net = Math.max(0, Math.round(gross - feesNgn));
    return {
      gross,
      feesNgn: Math.round(feesNgn),
      hasEstimatedFee,
      net,
      pendingAmount,
      sponsorCollected,
      sponsorPledged,
    };
  }, [attendees, orders, pendingOrders, revScope, sponsorFinance]);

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
      fixTarget: "attendees",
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
        detail: "Review refund eligibility before cutoff date.",
        target: "attendees",
      });
    }
    if (totalZoomPaid >= 250) {
      items.push({
        id: "zoom_capacity",
        severity: totalZoomPaid >= 290 ? "red" : "amber",
        title: `Zoom interactive seats at ${totalZoomPaid} / 300`,
        detail: "Monitor Zoom Business seat limit or upgrade tier.",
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
  }, [config.maintenance, needsReviewOrders.length, pendingRefundRequests, speakers, totalZoomPaid]);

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

  // Status strip items
  const statusChips: {
    label: string;
    value: string;
    deviating: boolean;
    tone: "neutral" | "purple" | "amber" | "red";
  }[] = [
    {
      label: "PHASE",
      value: config.phase.toUpperCase(),
      deviating: config.phase === "live",
      tone: config.phase === "live" ? "purple" : "neutral",
    },
    {
      label: "TOPICS",
      value: config.topicsReleased ? "ON" : "OFF",
      deviating: config.phase !== "waitlist" && !config.topicsReleased,
      tone: config.phase !== "waitlist" && !config.topicsReleased ? "amber" : "neutral",
    },
    {
      label: "SPEAKERS",
      value: config.speakersReleased ? "ON" : "OFF",
      deviating: config.phase !== "waitlist" && !config.speakersReleased,
      tone: config.phase !== "waitlist" && !config.speakersReleased ? "amber" : "neutral",
    },
    {
      label: "PAYMENTS",
      value: config.paymentsEnabled !== false ? "ON" : "PAUSED",
      deviating: config.paymentsEnabled === false,
      tone: config.paymentsEnabled === false ? "red" : "neutral",
    },
    {
      label: "FREE REG",
      value: config.freeRegistrationEnabled !== false ? "ON" : "PAUSED",
      deviating: config.freeRegistrationEnabled === false,
      tone: config.freeRegistrationEnabled === false ? "red" : "neutral",
    },
    {
      label: "MAINTENANCE",
      value: config.maintenance ? "ON" : "OFF",
      deviating: Boolean(config.maintenance),
      tone: config.maintenance ? "red" : "neutral",
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Overview"
        title="Command Dashboard"
        subtitle={`Last updated ${lastUpdatedLabel} · Auto-refreshes every 60s when visible.`}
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
              onClick={() => admin.setLiveModeOverride(!admin.liveModeOverride)}
              className={isLiveMode ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
            >
              {isLiveMode ? "Live Mode: ON" : "Live Mode"}
            </button>
          </>
        }
      />

      {/* Status Strip */}
      <div className="flex flex-wrap gap-2">
        {statusChips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={!canAccessNav(role, "phase")}
            onClick={() => onNavigate("phase")}
            className={`cursor-pointer border px-3 py-1.5 font-space-mono text-[12px] font-bold uppercase transition-colors ${
              chip.tone === "red"
                ? "border-red-700 bg-red-600 text-white"
                : chip.tone === "amber"
                  ? "border-amber-700 bg-amber-100 text-amber-950"
                  : chip.tone === "purple"
                    ? "border-[#6408cd] bg-[#6408cd] text-white"
                    : "border-[#383838] bg-white text-black hover:bg-[#f4ebff]"
            }`}
          >
            {chip.label}: {chip.value}
          </button>
        ))}
      </div>

      {/* 12-Column Grid — Row 1: Seats (6) + Waitlist (3) + Revenue/Counts (3) */}
      <div className="grid grid-cols-12 gap-4">
        {/* Seats Card */}
        <Card
          title="Pass Inventory & Zoom Capacity"
          kicker="Sold / Held / Remaining"
          className="col-span-12 xl:col-span-6"
          right={
            canAccessNav(role, "pricing") ? (
              <button
                type="button"
                onClick={() => onNavigate("pricing")}
                className="cursor-pointer font-space-mono text-[12px] uppercase text-[#6408cd] underline"
              >
                Manage →
              </button>
            ) : null
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/15 text-black/60">
                  <th className="py-1.5 pr-2">Tier</th>
                  <th className="py-1.5 pr-2">Sold</th>
                  <th className="py-1.5 pr-2">Held</th>
                  <th className="py-1.5 pr-2">Remaining</th>
                  <th className="py-1.5">Cap</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-black/10">
                  <td className="py-2 pr-2 font-bold">Free Live</td>
                  <td className="py-2 pr-2">{freeSold}</td>
                  <td className="py-2 pr-2">0</td>
                  <td className="py-2 pr-2 font-bold text-[#6408cd]">{config.freeSeatsRemaining}</td>
                  <td className="py-2">{freeCap}</td>
                </tr>
                <tr className="border-b border-black/10">
                  <td className="py-2 pr-2 font-bold">Standard EB</td>
                  <td className="py-2 pr-2">{stdPaid.length}</td>
                  <td className="py-2 pr-2">{stdHeld}</td>
                  <td className="py-2 pr-2 font-bold text-[#6408cd]">{config.standardEbRemaining}</td>
                  <td className="py-2">{stdCap}</td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-bold">Pro EB</td>
                  <td className="py-2 pr-2">{proPaid.length}</td>
                  <td className="py-2 pr-2">{proHeld}</td>
                  <td className="py-2 pr-2 font-bold text-[#6408cd]">{config.proEbRemaining}</td>
                  <td className="py-2">{proCap}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap gap-3 border-t border-black/10 pt-3 font-space-mono text-[12px] text-black/75">
            <span>
              Regular sold: <strong>Std {stdRegularSold}</strong> · <strong>Pro {proRegularSold}</strong>
            </span>
            <span>
              Comp passes: <strong>{totalCompPasses}</strong>
              {totalCompPasses > 0
                ? ` (${Object.entries(compByType)
                    .map(([k, v]) => `${k}:${v}`)
                    .join(", ")})`
                : ""}
            </span>
          </div>

          {/* Zoom Business 300 Capacity Bar */}
          <div className="mt-3 border-t border-black/10 pt-3">
            <div className="flex items-center justify-between font-space-mono text-[12px]">
              <span className="font-bold">Zoom Live Room Capacity</span>
              <StatusPill tone={zoomTone}>{totalZoomPaid} / 300</StatusPill>
            </div>
            <div className="mt-1.5 h-2.5 w-full bg-black/10">
              <div
                className={`h-full ${
                  zoomTone === "red"
                    ? "bg-red-600"
                    : zoomTone === "amber"
                      ? "bg-amber-500"
                      : "bg-emerald-600"
                }`}
                style={{ width: `${Math.min(100, Math.round((totalZoomPaid / 300) * 100))}%` }}
              />
            </div>
            <p className="mt-1 font-space-mono text-[12px] text-black/55">
              Assumes Zoom Business (300)
            </p>
          </div>
        </Card>

        {/* Waitlist Card */}
        <Card
          title="Waitlist & Referrals"
          kicker="Last 7 Days"
          className="col-span-12 md:col-span-6 xl:col-span-3"
        >
          <p className="font-jost text-[34px] font-medium leading-none">{waitlistedCount}</p>
          <p className="mt-1 font-space-mono text-[12px] text-black/65">
            {waitlistConversionPct}% converted · {threeOfThreeCount} hit 3/3 goal
          </p>

          <div className="mt-4 flex h-14 items-end gap-1.5 border-b border-black/10 pb-2">
            {sparkline7.map((cnt, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div
                  title={`Day -${6 - i}: ${cnt}`}
                  style={{ height: `${Math.max(10, Math.round((cnt / maxSpark) * 100))}%` }}
                  className="w-full bg-[#6408cd]"
                />
              </div>
            ))}
          </div>
          <p className="mt-2 font-space-mono text-[12px] text-black/65">
            Total referrals logged: <strong>{admin.referralsList.length}</strong>
          </p>
        </Card>

        {/* Revenue Card (Owner & Finance ONLY; counts-only for Editor/Ops/Support) */}
        <Card
          title={canSeeMoney ? "Revenue Ledger" : "Paid Passes Summary"}
          kicker={canSeeMoney ? "Owner & Finance" : "Counts Only"}
          className="col-span-12 md:col-span-6 xl:col-span-3"
          right={
            canSeeMoney ? (
              <div className="flex border border-black/25 text-[11px] font-space-mono">
                <button
                  type="button"
                  onClick={() => setRevScope("tickets")}
                  className={`cursor-pointer px-2 py-0.5 ${
                    revScope === "tickets" ? "bg-black text-[#e2ff51]" : "bg-white text-black"
                  }`}
                >
                  Tickets
                </button>
                <button
                  type="button"
                  onClick={() => setRevScope("tickets_sponsors")}
                  className={`cursor-pointer px-2 py-0.5 ${
                    revScope === "tickets_sponsors" ? "bg-black text-[#e2ff51]" : "bg-white text-black"
                  }`}
                >
                  +Sponsors
                </button>
              </div>
            ) : null
          }
        >
          {canSeeMoney ? (
            <>
              <p className="font-jost text-[30px] font-medium leading-none">
                {naira(revenueStats.gross)}
              </p>
              <p className="mt-1 font-space-mono text-[12px] text-black/65">Gross collected</p>
              <dl className="mt-3 space-y-1.5 border-t border-black/10 pt-3 font-space-mono text-[12px]">
                <div className="flex justify-between">
                  <dt className="text-black/70">
                    Paystack fees {revenueStats.hasEstimatedFee ? "(est.)" : ""}
                  </dt>
                  <dd>-{naira(revenueStats.feesNgn)}</dd>
                </div>
                <div className="flex justify-between font-bold text-emerald-900">
                  <dt>Net settled</dt>
                  <dd>{naira(revenueStats.net)}</dd>
                </div>
                <div className="flex justify-between border-t border-black/10 pt-1.5">
                  <dt className="text-black/70">Pending checkout</dt>
                  <dd>{naira(revenueStats.pendingAmount)}</dd>
                </div>
                {revScope === "tickets_sponsors" ? (
                  <div className="flex justify-between text-[#6408cd]">
                    <dt>Sponsor pledged</dt>
                    <dd>{naira(revenueStats.sponsorPledged)}</dd>
                  </div>
                ) : null}
              </dl>
            </>
          ) : (
            <div className="space-y-2 font-space-mono text-[12px]">
              <p className="font-jost text-[30px] font-medium leading-none">{totalZoomPaid}</p>
              <p className="text-black/65">Paid passes active</p>
              <div className="border-t border-black/10 pt-2 text-black/75">
                <p>Standard: {stdPaid.length}</p>
                <p>Pro: {proPaid.length}</p>
                <p>Pending holds: {pendingOrders.length}</p>
                <p className="mt-2 text-[12px] text-black/55">
                  Monetary amounts restricted to Owner &amp; Finance.
                </p>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Live Mode Panel (Replaces Rows 2–3 when phase === 'live' or Live Mode toggled ON) */}
      {isLiveMode ? (
        <div className="space-y-4 border-2 border-[#6408cd] bg-[#f4ebff]/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Live Mode Active (375px Ready)
              </p>
              <h2 className="font-jost text-[22px] text-black">
                Stage:{" "}
                {config.liveSessionN === "break"
                  ? `BREAK (Back ${config.liveBreakTime})`
                  : `Session ${config.liveSessionN}`}
              </h2>
            </div>
            <StatusPill tone={zoomTone}>Zoom Live Cap: {totalZoomPaid} / 300</StatusPill>
          </div>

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
                  className={`cursor-pointer px-3 py-2 font-space-mono text-[12px] font-bold uppercase ${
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
                className={`cursor-pointer px-3 py-2 font-space-mono text-[12px] font-bold uppercase ${
                  config.liveSessionN === "break"
                    ? "bg-amber-600 text-white"
                    : "border border-black/30 bg-white text-black hover:bg-amber-100"
                }`}
              >
                Break
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <a
              href={vaultStandard.zoomJoinUrl || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] items-center justify-center border border-black bg-white px-3 text-center font-space-grotesk text-[13px] font-bold uppercase text-black hover:bg-[#e2ff51]"
            >
              Zoom Room ↗
            </a>
            <a
              href={vaultFree.youtubeStreamUrl || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] items-center justify-center border border-black bg-white px-3 text-center font-space-grotesk text-[13px] font-bold uppercase text-black hover:bg-[#e2ff51]"
            >
              YouTube ↗
            </a>
            <button
              type="button"
              onClick={() => onNavigate("links")}
              className="min-h-[48px] cursor-pointer border border-black bg-[#121212] px-3 font-space-grotesk text-[13px] font-bold uppercase text-[#e2ff51] hover:bg-[#6408cd] hover:text-white"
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
                      title: config.paymentsEnabled === false ? "Resume Payments?" : "Pause Payments?",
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

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Quick Attendee Lookup" kicker="Instant Access Resend">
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
                        className="cursor-pointer bg-[#121212] px-2.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] hover:bg-[#6408cd] hover:text-white"
                      >
                        {resendingUid === att.uid ? "Sending…" : "Resend Access"}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Live Runbook" kicker="Emergency Checklist">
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
      ) : (
        /* Normal Row 2: Sponsor Pipeline (4) + Health 9-Checks (4) + Needs Attention (4) */
        <div className="grid grid-cols-12 gap-4">
          {/* Sponsor Pipeline */}
          <Card
            title="Sponsor Pipeline"
            kicker="6 Session Partners"
            className="col-span-12 lg:col-span-4"
            right={
              canAccessNav(role, "sponsors") ? (
                <button
                  type="button"
                  onClick={() => onNavigate("sponsors")}
                  className="cursor-pointer font-space-mono text-[12px] uppercase text-[#6408cd] underline"
                >
                  Open →
                </button>
              ) : null
            }
          >
            <p className="font-jost text-[30px] font-medium leading-none">
              {sponsorPaidOrSigned} / 6{" "}
              <span className="text-[15px] text-black/60">confirmed</span>
            </p>
            {canSeeMoney ? (
              <p className="mt-1 font-space-mono text-[12px] text-[#6408cd]">
                Pledged: {naira(revenueStats.sponsorPledged)} · Paid: {naira(revenueStats.sponsorCollected)}
              </p>
            ) : null}

            <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-black/10 pt-3 font-space-mono text-[12px]">
              {(["prospect", "contacted", "call_booked", "proposal_sent", "signed", "paid"] as const).map(
                (stg) => (
                  <div key={stg} className="bg-[#f6f6f6] p-1.5">
                    <span className="block truncate text-[12px] uppercase text-black/60">
                      {stg.replace("_", " ")}
                    </span>
                    <strong>{sponsors.filter((s) => s.stage === stg).length}</strong>
                  </div>
                ),
              )}
            </div>

            {dueSponsorActions.length > 0 ? (
              <div className="mt-3 space-y-1.5 border-t border-black/10 pt-2">
                <p className="font-space-mono text-[12px] uppercase text-black/60">Next Actions</p>
                {dueSponsorActions.map((s) => (
                  <p key={s.id} className="font-switzer text-[13px] text-black/80">
                    <strong>{s.company}:</strong> {s.nextAction}{" "}
                    {s.nextDueDate ? `(${s.nextDueDate})` : ""}
                  </p>
                ))}
              </div>
            ) : null}
          </Card>

          {/* Health (9 checks) */}
          <Card
            title="System Health"
            kicker="9 Diagnostics"
            className="col-span-12 lg:col-span-4"
            right={isHealthStale ? <StatusPill tone="amber">HEALTH DATA STALE</StatusPill> : null}
          >
            <div className="space-y-2">
              {healthChecks.map((hc) => (
                <div
                  key={hc.label}
                  className="flex items-center justify-between gap-2 border border-black/10 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-space-grotesk text-[13px] font-bold text-black">
                      {hc.label}
                    </p>
                    <p className="truncate font-space-mono text-[12px] text-black/65">{hc.value}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill tone={hc.status}>{hc.status.toUpperCase()}</StatusPill>
                    {hc.status !== "green" && hc.fixTarget && canAccessNav(role, hc.fixTarget) ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(hc.fixTarget!)}
                        className="cursor-pointer font-space-mono text-[12px] text-[#6408cd] underline"
                      >
                        Fix
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Needs Attention Queue */}
          <Card title="Needs Attention" kicker="Priority Queue" className="col-span-12 lg:col-span-4">
            {needsAttentionItems.length === 0 ? (
              <p className="py-6 text-center font-switzer text-[14px] text-black/65">
                No urgent issues right now.
              </p>
            ) : (
              <div className="space-y-2.5">
                {needsAttentionItems.map((item) => (
                  <div
                    key={item.id}
                    className={`border p-3 ${
                      item.severity === "red"
                        ? "border-red-600 bg-red-50"
                        : "border-amber-600 bg-amber-50"
                    }`}
                  >
                    <p className="font-space-grotesk text-[14px] font-bold text-black">
                      {item.title}
                    </p>
                    <p className="mt-0.5 font-switzer text-[13px] text-black/80">{item.detail}</p>
                    {canAccessNav(role, item.target) ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.target)}
                        className="mt-1.5 cursor-pointer font-space-mono text-[12px] font-bold uppercase text-[#6408cd] underline"
                      >
                        Resolve →
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Row 3: Activity Feed (8) + Breakdown (4) */}
      <div className="grid grid-cols-12 gap-4">
        <Card
          title="Recent Admin Activity"
          kicker="Last 20 Audit Writes"
          className="col-span-12 lg:col-span-8"
          right={
            can(role, "audit_own") ? (
              <button
                type="button"
                onClick={() => onNavigate("audit")}
                className="cursor-pointer font-space-mono text-[12px] uppercase text-[#6408cd] underline"
              >
                Full Audit Log →
              </button>
            ) : null
          }
        >
          {auditLogs.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/65">
              No audit events recorded yet. Actions taken in this console appear here immediately.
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

        <Card title="Audience & Referrers" kicker="Breakdown" className="col-span-12 lg:col-span-4">
          <div className="space-y-4">
            <div>
              <p className="font-space-mono text-[12px] font-bold uppercase text-black/65">
                Top Cities / Countries
              </p>
              <div className="mt-1.5 space-y-1 font-space-mono text-[12px]">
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

            <div className="border-t border-black/10 pt-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black/65">
                Top Disciplines
              </p>
              <div className="mt-1.5 space-y-1 font-space-mono text-[12px]">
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

            <div className="border-t border-black/10 pt-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black/65">
                Top Referrers
              </p>
              <div className="mt-1.5 space-y-1 font-space-mono text-[12px]">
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
    </div>
  );
}
