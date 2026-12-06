import { useEffect, useMemo, useState } from "react";
import { naira, PRICES, SEAT_CAPS } from "../../config";
import { can, formatMultiTzTimestamp, formatWatTimestamp } from "../rbac";
import { useAdminConsole } from "../store";
import type { ReconcileRow, UpgradeRule } from "../types";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
  SummaryStrip,
  TabBar,
  UndoToast,
  type ConfirmSpec,
} from "../components/AdminUi";

type PricingTab = "pricing" | "holds" | "history";

function toLocalInputValue(rawIso?: string): string {
  if (!rawIso) return "";
  const d = new Date(rawIso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PricingSeatsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, attendees, orders, counterAdjustments, auditLogs, role } = admin;
  const canEdit = can(role, "pricing_edit");
  const canAdjust = can(role, "counter_adjust");

  const [tab, setTab] = useState<PricingTab>("pricing");
  const [freeCap, setFreeCap] = useState(config.freeCap ?? SEAT_CAPS.free);
  const [stdCap, setStdCap] = useState(config.standardCap ?? SEAT_CAPS.standard);
  const [proCap, setProCap] = useState(config.proCap ?? SEAT_CAPS.pro);
  const [stdEarly, setStdEarly] = useState(config.standardEarlyPrice ?? PRICES.standard.early);
  const [stdReg, setStdReg] = useState(config.standardRegularPrice ?? PRICES.standard.regular);
  const [proEarly, setProEarly] = useState(config.proEarlyPrice ?? PRICES.pro.early);
  const [proReg, setProReg] = useState(config.proRegularPrice ?? PRICES.pro.regular);
  const [ebHours, setEbHours] = useState(config.earlyBirdHours ?? 72);
  const [ebAudience, setEbAudience] = useState(config.earlyBirdAudience ?? "waitlist_only");
  const [ebStartsAt, setEbStartsAt] = useState(toLocalInputValue(config.earlyBirdStartsAt));
  const [ebEndsAt, setEbEndsAt] = useState(toLocalInputValue(config.earlyBirdEndsAt));
  const [upgradeRule, setUpgradeRule] = useState<UpgradeRule>(
    config.upgradeRule || "pro_minus_paid",
  );

  // Counter Adjuster state
  const [adjKey, setAdjKey] = useState<
    "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining"
  >("freeSeatsRemaining");
  const [adjDelta, setAdjDelta] = useState(0);
  const [adjReason, setAdjReason] = useState("");
  const [undoBanner, setUndoBanner] = useState<{
    counterKey: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining";
    revertDelta: number;
    message: string;
    expiresAt: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Reconcile state
  const [reconcileReport, setReconcileReport] = useState<ReconcileRow[] | null>(null);

  useEffect(() => {
    setFreeCap(config.freeCap ?? SEAT_CAPS.free);
    setStdCap(config.standardCap ?? SEAT_CAPS.standard);
    setProCap(config.proCap ?? SEAT_CAPS.pro);
    setStdEarly(config.standardEarlyPrice ?? PRICES.standard.early);
    setStdReg(config.standardRegularPrice ?? PRICES.standard.regular);
    setProEarly(config.proEarlyPrice ?? PRICES.pro.early);
    setProReg(config.proRegularPrice ?? PRICES.pro.regular);
    setEbHours(config.earlyBirdHours ?? 72);
    setEbAudience(config.earlyBirdAudience ?? "waitlist_only");
    setEbStartsAt(toLocalInputValue(config.earlyBirdStartsAt));
    setEbEndsAt(toLocalInputValue(config.earlyBirdEndsAt));
    setUpgradeRule(config.upgradeRule || "pro_minus_paid");
  }, [config]);

  // 1-second tick for active hold countdowns and 60s Undo toast
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (undoBanner && nowMs >= undoBanner.expiresAt) {
      setUndoBanner(null);
    }
  }, [nowMs, undoBanner]);

  const freeSold = attendees.filter((a) => a.status === "free_live").length;
  const stdSold = attendees.filter(
    (a) => a.status === "paid_standard" || a.status === "paid_pro",
  ).length;
  const proSold = attendees.filter((a) => a.status === "paid_pro").length;

  const activeHoldOrders = useMemo(
    () => orders.filter((o) => o.status === "pending"),
    [orders],
  );
  const stdHeld = activeHoldOrders.filter((o) => o.tier === "standard").length;
  const proHeld = activeHoldOrders.filter((o) => o.tier === "pro").length;

  const expectedFreeRemaining = Math.max(0, freeCap - freeSold);
  const expectedStdRemaining = Math.max(0, stdCap - stdSold - stdHeld);
  const expectedProRemaining = Math.max(0, proCap - proSold - proHeld);

  const hasDrift =
    config.freeSeatsRemaining !== expectedFreeRemaining ||
    config.standardEbRemaining !== expectedStdRemaining ||
    config.proEbRemaining !== expectedProRemaining;

  const validationError = [stdEarly, stdReg, proEarly, proReg].some(
    (p) => !Number.isFinite(p) || p < 100,
  )
    ? "All paid pass prices must be at least ₦100 (Paystack minimum)."
    : stdEarly >= stdReg
      ? "Standard early-bird price must be strictly lower than Standard regular price."
      : proEarly >= proReg
        ? "Pro early-bird price must be strictly lower than Pro regular price."
        : proEarly <= stdEarly || proReg <= stdReg
          ? "Pro prices must be strictly higher than Standard prices."
          : freeCap < freeSold
            ? `Free cap cannot be lower than claimed seats (${freeSold}).`
            : stdCap < stdSold + stdHeld
              ? `Standard cap cannot be lower than sold + held (${stdSold + stdHeld}).`
              : proCap < proSold + proHeld
                ? `Pro cap cannot be lower than sold + held (${proSold + proHeld}).`
                : "";

  const hasLowFeeNote = [stdEarly, stdReg, proEarly, proReg].some((p) => p < 2500);

  // Price diff preview lines
  const priceDiffs = [
    {
      label: "Standard Early Bird",
      before: config.standardEarlyPrice ?? PRICES.standard.early,
      after: stdEarly,
    },
    {
      label: "Standard Regular",
      before: config.standardRegularPrice ?? PRICES.standard.regular,
      after: stdReg,
    },
    {
      label: "Pro Early Bird",
      before: config.proEarlyPrice ?? PRICES.pro.early,
      after: proEarly,
    },
    {
      label: "Pro Regular",
      before: config.proRegularPrice ?? PRICES.pro.regular,
      after: proReg,
    },
    { label: "Free Cap", before: config.freeCap ?? SEAT_CAPS.free, after: freeCap, isCount: true },
    { label: "Standard Cap", before: config.standardCap ?? SEAT_CAPS.standard, after: stdCap, isCount: true },
    { label: "Pro Cap", before: config.proCap ?? SEAT_CAPS.pro, after: proCap, isCount: true },
  ].filter((d) => d.before !== d.after);

  async function commitPricingSave(reason: string) {
    await admin.savePricingServer({
      standardEarlyPrice: stdEarly,
      standardRegularPrice: stdReg,
      proEarlyPrice: proEarly,
      proRegularPrice: proReg,
      freeCap,
      standardCap: stdCap,
      proCap: proCap,
      earlyBirdHours: ebHours,
      earlyBirdAudience: ebAudience,
      earlyBirdStartsAt: ebStartsAt ? new Date(ebStartsAt).toISOString() : "",
      earlyBirdEndsAt: ebEndsAt ? new Date(ebEndsAt).toISOString() : "",
      upgradeRule,
      reason,
    });
  }

  function handleSavePricingClick() {
    if (!canEdit || validationError) return;
    const isLiveMoneyPhase = config.phase === "open" || config.phase === "live";

    if (isLiveMoneyPhase) {
      onRequestConfirm({
        level: 2,
        title: "Update Live Ticket Pricing & Caps",
        summary: `Ticket sales are live (${config.phase.toUpperCase()}). Saving updates Paystack checkout calculations immediately.`,
        details:
          priceDiffs.length > 0 ? (
            <div className="space-y-1 font-space-mono text-[12px]">
              {priceDiffs.map((d) => (
                <div key={d.label} className="flex justify-between">
                  <span>{d.label}</span>
                  <strong>
                    {d.isCount ? d.before : naira(d.before)} → {d.isCount ? d.after : naira(d.after)}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <span className="font-space-mono text-[12px]">
              Updates early-bird window / upgrade rule configuration.
            </span>
          ),
        requireReason: true,
        minReasonLength: 5,
        defaultReason: "Updated live pricing / early-bird / upgrade rules",
        onConfirm: async (reason) => {
          await commitPricingSave(reason);
        },
      });
    } else {
      void commitPricingSave("Updated pricing & seat configuration during waitlist");
    }
  }

  function extendEarlyBird24h() {
    const base = ebEndsAt ? new Date(ebEndsAt).getTime() : Date.now();
    const next = new Date(Math.max(Date.now(), base) + 24 * 3600_000);
    setEbEndsAt(toLocalInputValue(next.toISOString()));
    setEbHours((h) => h + 24);
  }

  function endEarlyBirdNow() {
    setEbEndsAt(toLocalInputValue(new Date().toISOString()));
  }

  async function applyCounterAdjustment() {
    if (!canAdjust || adjDelta === 0 || adjReason.trim().length < 20) return;
    const res = await admin.adjustCounterServer(adjKey, adjDelta, adjReason.trim());
    if (res.ok) {
      setUndoBanner({
        counterKey: adjKey,
        revertDelta: -adjDelta,
        message: `Adjusted ${adjKey} (${adjDelta > 0 ? `+${adjDelta}` : adjDelta})`,
        expiresAt: Date.now() + 60_000,
      });
      setAdjDelta(0);
      setAdjReason("");
    }
  }

  async function runReconcileCheck() {
    const r = await admin.reconcileCountersServer(false);
    if (r.ok && r.report) {
      setReconcileReport(r.report);
    }
  }

  function confirmApplyReconcile() {
    onRequestConfirm({
      level: 3,
      title: "Apply Counter Reconciliation",
      summary:
        "Overwrites stored remaining counters to match active registrations minus active pending checkout holds.",
      typedWord: "APPLY",
      requireReason: false,
      confirmLabel: "Apply Reconciliation",
      onConfirm: async () => {
        const res = await admin.reconcileCountersServer(true, "APPLY");
        if (res.ok && res.report) setReconcileReport(res.report);
      },
    });
  }

  // Worked Upgrade Example
  const workedUpgradeCharge =
    upgradeRule === "full_pro"
      ? proReg
      : upgradeRule === "pro_minus_current_std"
        ? Math.max(100, proReg - stdReg)
        : Math.max(100, proReg - stdEarly);

  const pricingHistory = useMemo(
    () =>
      auditLogs.filter(
        (l) =>
          l.action.includes("pricing") ||
          l.action.includes("counter") ||
          l.action.includes("reconcile") ||
          l.action.includes("hold"),
      ),
    [auditLogs],
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Guests & Revenue · Pricing"
        title="Pricing & Seat Counters"
        subtitle="Server Paystack calculations read these values live. Counter adjustments require Owner auth."
      />

      <SummaryStrip
        items={[
          { label: "Standard Early Bird Left", value: config.standardEbRemaining, tone: "purple" },
          { label: "Pro Early Bird Left", value: config.proEbRemaining, tone: "purple" },
          { label: "Free Live Left", value: config.freeSeatsRemaining },
          { label: "Active Holds", value: activeHoldOrders.length },
        ]}
      />

      <TabBar<PricingTab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "pricing", label: "Pricing & Early Bird" },
          { id: "holds", label: "Holds & Counters", count: activeHoldOrders.length },
          {
            id: "history",
            label: "Change History",
            count: counterAdjustments.length + pricingHistory.length,
          },
        ]}
        right={
          <StatusPill tone={hasDrift ? "amber" : "green"}>
            {hasDrift ? "Counter drift" : "Counters balanced"}
          </StatusPill>
        }
      />

      {tab === "pricing" ? (
        <div className="space-y-5">
          <Card
            title="Free Summit Mode // Payments Off & Whole Event Free"
            kicker="Global Event Access Mode"
            right={
              <StatusPill tone={config.freeSummitMode ? "purple" : "neutral"}>
                {config.freeSummitMode ? "FREE SUMMIT ACTIVE (₦0)" : "PAID TICKETS ENABLED"}
              </StatusPill>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-[58ch] font-switzer text-[14px] text-black/80">
                Toggle this ON to disable all Paystack payments and make every session, live interactive Zoom room, and replay free to attend (₦0). Toggle OFF anytime to restore your Naira pricing tiers below.
              </p>
              {can(role, "kill_switches") ? (
                <button
                  type="button"
                  onClick={async () => {
                    const recentOk = await admin.requireRecentAuth();
                    if (!recentOk) return;
                    const nextFree = !config.freeSummitMode;
                    onRequestConfirm({
                      level: 2,
                      title: nextFree
                        ? "Enable Free Summit Mode (Payments Off)?"
                        : "Restore Paid Ticket Tiers & Paystack?",
                      summary: nextFree
                        ? "Disables Paystack checkout everywhere and makes all sessions free to attend."
                        : "Re-enables Paid Standard & Pro ticket tiers using your prices below.",
                      confirmLabel: nextFree ? "Make Whole Summit Free" : "Restore Paid Tickets",
                      onConfirm: async (reason) => {
                        await admin.toggleFlagServer("freeSummitMode", nextFree, reason);
                      },
                    });
                  }}
                  className={config.freeSummitMode ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}
                >
                  {config.freeSummitMode ? "Restore Paid Tickets" : "Toggle Off Payments (Make Free)"}
                </button>
              ) : null}
            </div>
          </Card>

          <Card
            title="Ticket Prices & Seat Caps"
            kicker={canEdit ? "Owner Editable" : "Finance View-Only"}
            right={
              canEdit ? (
                <button
                  type="button"
                  disabled={Boolean(validationError)}
                  onClick={handleSavePricingClick}
                  className={ADMIN_BTN_PRIMARY}
                >
                  {config.phase === "open" || config.phase === "live"
                    ? "Preview & Confirm Changes"
                    : "Save Pricing & Rules"}
                </button>
              ) : undefined
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 text-black/65">
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 pr-3">Early Bird (₦)</th>
                    <th className="py-2 pr-3">Regular (₦)</th>
                    <th className="py-2 pr-3">Total Cap</th>
                    <th className="py-2 pr-3">Sold</th>
                    <th className="py-2 pr-3">Held</th>
                    <th className="py-2">Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-black/10">
                    <td className="py-2.5 pr-3 font-bold">Free Live</td>
                    <td className="py-2.5 pr-3">₦0</td>
                    <td className="py-2.5 pr-3">₦0</td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={freeSold}
                        disabled={!canEdit}
                        value={freeCap}
                        onChange={(e) => setFreeCap(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[110px]`}
                      />
                    </td>
                    <td className="py-2.5 pr-3">{freeSold}</td>
                    <td className="py-2.5 pr-3">0</td>
                    <td className="py-2.5 font-bold text-[#6408cd]">{config.freeSeatsRemaining}</td>
                  </tr>
                  <tr className="border-b border-black/10">
                    <td className="py-2.5 pr-3 font-bold">Standard</td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={100}
                        disabled={!canEdit}
                        value={stdEarly}
                        onChange={(e) => setStdEarly(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[120px]`}
                      />
                      <span className="mt-0.5 block text-[11px] text-black/50">
                        {(stdEarly * 100).toLocaleString()} kobo
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={100}
                        disabled={!canEdit}
                        value={stdReg}
                        onChange={(e) => setStdReg(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[120px]`}
                      />
                      <span className="mt-0.5 block text-[11px] text-black/50">
                        {(stdReg * 100).toLocaleString()} kobo
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={stdSold + stdHeld}
                        disabled={!canEdit}
                        value={stdCap}
                        onChange={(e) => setStdCap(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[110px]`}
                      />
                    </td>
                    <td className="py-2.5 pr-3">{stdSold}</td>
                    <td className="py-2.5 pr-3">{stdHeld}</td>
                    <td className="py-2.5 font-bold text-[#6408cd]">{config.standardEbRemaining}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-bold">Pro</td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={100}
                        disabled={!canEdit}
                        value={proEarly}
                        onChange={(e) => setProEarly(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[120px]`}
                      />
                      <span className="mt-0.5 block text-[11px] text-black/50">
                        {(proEarly * 100).toLocaleString()} kobo
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={100}
                        disabled={!canEdit}
                        value={proReg}
                        onChange={(e) => setProReg(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[120px]`}
                      />
                      <span className="mt-0.5 block text-[11px] text-black/50">
                        {(proReg * 100).toLocaleString()} kobo
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={proSold + proHeld}
                        disabled={!canEdit}
                        value={proCap}
                        onChange={(e) => setProCap(Number(e.target.value))}
                        className={`${ADMIN_INPUT} max-w-[110px]`}
                      />
                    </td>
                    <td className="py-2.5 pr-3">{proSold}</td>
                    <td className="py-2.5 pr-3">{proHeld}</td>
                    <td className="py-2.5 font-bold text-[#6408cd]">{config.proEbRemaining}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {hasLowFeeNote ? (
              <p className="mt-3 rounded-lg border border-[#6408cd]/25 bg-[#f4ebff] px-3 py-2 font-space-mono text-[12px] text-[#6408cd]">
                Note: Paystack waives the ₦100 flat settlement fee on transactions below ₦2,500.
              </p>
            ) : null}

            {validationError ? (
              <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-space-mono text-[12px] text-red-800">
                {validationError}
              </p>
            ) : null}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Early-Bird Window" kicker="Schedule & Audience">
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">
                      Window Starts
                    </span>
                    <input
                      type="datetime-local"
                      disabled={!canEdit}
                      value={ebStartsAt}
                      onChange={(e) => setEbStartsAt(e.target.value)}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">
                      Window Ends
                    </span>
                    <input
                      type="datetime-local"
                      disabled={!canEdit}
                      value={ebEndsAt}
                      onChange={(e) => setEbEndsAt(e.target.value)}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                </div>
                <p className="font-space-mono text-[12px] text-black/60">
                  Ends: {formatMultiTzTimestamp(ebEndsAt)}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">
                      Duration (hours)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      disabled={!canEdit}
                      value={ebHours}
                      onChange={(e) => setEbHours(Number(e.target.value))}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">
                      Audience
                    </span>
                    <select
                      disabled={!canEdit}
                      value={ebAudience}
                      onChange={(e) => setEbAudience(e.target.value)}
                      className={`${ADMIN_INPUT} mt-1`}
                    >
                      <option value="waitlist_only">Waitlist members only</option>
                      <option value="all_visitors">All visitors</option>
                    </select>
                  </label>
                </div>

                {canEdit ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={extendEarlyBird24h} className={ADMIN_BTN_OUTLINE}>
                      Extend +24h
                    </button>
                    <button type="button" onClick={endEarlyBirdNow} className={ADMIN_BTN_OUTLINE}>
                      End early bird now
                    </button>
                  </div>
                ) : null}

                <div className="border-t border-black/10 pt-3 font-space-mono text-[12px] text-black/75">
                  <p>
                    Waitlisted visitor sees:{" "}
                    <strong>
                      {naira(stdEarly)} / {naira(proEarly)}
                    </strong>
                  </p>
                  <p>
                    Public visitor sees:{" "}
                    <strong>
                      {ebAudience === "all_visitors"
                        ? `${naira(stdEarly)} / ${naira(proEarly)}`
                        : `${naira(stdReg)} / ${naira(proReg)}`}
                    </strong>
                  </p>
                </div>
              </div>
            </Card>

            <Card title="Standard -> Pro Upgrade Rule" kicker="Checkout Credit">
              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: "pro_minus_paid" as const,
                      title: "Pro price minus amount already paid",
                      desc: "Waitlisted Standard early-bird holder pays the exact difference to current Pro.",
                    },
                    {
                      id: "pro_minus_current_std" as const,
                      title: "Pro price minus current Standard price",
                      desc: "Credits the current Standard tier price rather than the historical paid amount.",
                    },
                    {
                      id: "full_pro" as const,
                      title: "Full Pro price",
                      desc: "Charges full current Pro price with no prior-payment credit.",
                    },
                  ]
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition ${
                      upgradeRule === opt.id
                        ? "border-[#6408cd]/40 bg-[#f4ebff]"
                        : "border-black/10 hover:bg-[#fafafa]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="upgradeRule"
                      disabled={!canEdit}
                      checked={upgradeRule === opt.id}
                      onChange={() => setUpgradeRule(opt.id)}
                      className="mt-0.5 size-4 accent-[#6408cd]"
                    />
                    <div>
                      <p className="font-space-grotesk text-[14px] font-bold">{opt.title}</p>
                      <p className="font-switzer text-[13px] text-black/65">{opt.desc}</p>
                    </div>
                  </label>
                ))}

                <div className="rounded-lg border border-black/10 bg-[#f8f8f8] p-3 font-space-mono text-[12px]">
                  <span className="text-black/60">Worked example: </span>
                  Paid {naira(stdEarly)} (Standard Early Bird) → upgrading to Pro ({naira(proReg)}) charges{" "}
                  <strong>{naira(workedUpgradeCharge)}</strong>.
                </div>
              </div>

              {canEdit ? (
                <div className="mt-4 flex justify-end border-t border-black/10 pt-4">
                  <button
                    type="button"
                    disabled={Boolean(validationError)}
                    onClick={handleSavePricingClick}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    {config.phase === "open" || config.phase === "live"
                      ? "Preview & Confirm Changes"
                      : "Save Pricing & Rules"}
                  </button>
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "holds" ? (
        <div className="space-y-5">
          <Card
            title="Active Checkout Holds"
            kicker={`${activeHoldOrders.length} Pending Hold(s)`}
          >
            {activeHoldOrders.length === 0 ? (
              <p className="font-switzer text-[14px] text-black/60">No active seat holds right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                  <thead>
                    <tr className="border-b border-black/15 text-black/60">
                      <th className="py-2 pr-3">Reference</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Tier</th>
                      <th className="py-2 pr-3">Expires In</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeHoldOrders.map((o) => {
                      const expMs = o.holdExpiresAt
                        ? Date.parse(o.holdExpiresAt)
                        : Date.now() + 15 * 60_000;
                      const remSec = Math.max(0, Math.floor((expMs - nowMs) / 1000));
                      const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
                      const ss = String(remSec % 60).padStart(2, "0");
                      return (
                        <tr key={o.id} className="border-b border-black/10">
                          <td className="py-2 pr-3 font-bold">{o.reference}</td>
                          <td className="py-2 pr-3">{o.email}</td>
                          <td className="py-2 pr-3 uppercase">{o.tier}</td>
                          <td className="py-2 pr-3">
                            <StatusPill tone={remSec < 120 ? "red" : "amber"}>
                              {mm}:{ss}
                            </StatusPill>
                          </td>
                          <td className="py-2">
                            {canAdjust ? (
                              <button
                                type="button"
                                onClick={() => void admin.releaseHoldServer(o.id)}
                                className="cursor-pointer font-space-mono text-[12px] text-[#6408cd] underline"
                              >
                                Release hold
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Counter Adjustment Tool" kicker="Owner Only · Min 20-char Reason">
              <div className="space-y-3">
                <label className="block">
                  <span className="font-space-mono text-[11px] uppercase text-black/65">Counter</span>
                  <select
                    disabled={!canAdjust}
                    value={adjKey}
                    onChange={(e) =>
                      setAdjKey(
                        e.target.value as
                          | "freeSeatsRemaining"
                          | "standardEbRemaining"
                          | "proEbRemaining",
                      )
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="freeSeatsRemaining">
                      Free Live Remaining ({config.freeSeatsRemaining})
                    </option>
                    <option value="standardEbRemaining">
                      Standard Early Bird Remaining ({config.standardEbRemaining})
                    </option>
                    <option value="proEbRemaining">
                      Pro Early Bird Remaining ({config.proEbRemaining})
                    </option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-space-mono text-[11px] uppercase text-black/65">
                    Delta (+ or -)
                  </span>
                  <input
                    type="number"
                    disabled={!canAdjust}
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(Number(e.target.value))}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between">
                    <span className="font-space-mono text-[11px] uppercase text-black/65">
                      Audit Reason (min 20 chars)
                    </span>
                    <span className="font-space-mono text-[11px] text-black/55">
                      {adjReason.trim().length} / 20+
                    </span>
                  </div>
                  <input
                    type="text"
                    disabled={!canAdjust}
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="e.g., Released 10 held sponsor seats back to general early bird"
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <button
                  type="button"
                  disabled={!canAdjust || adjDelta === 0 || adjReason.trim().length < 20}
                  onClick={() => void applyCounterAdjustment()}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Apply Counter Adjustment
                </button>
              </div>
            </Card>

            <Card
              title="Counter Reconciliation"
              kicker="Expected vs Stored vs Drift"
              right={
                <StatusPill tone={hasDrift ? "amber" : "green"}>
                  {hasDrift ? "Drift detected" : "Balanced"}
                </StatusPill>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                  <thead>
                    <tr className="border-b border-black/15 text-black/60">
                      <th className="py-1.5 pr-2">Tier</th>
                      <th className="py-1.5 pr-2">Expected</th>
                      <th className="py-1.5 pr-2">Stored</th>
                      <th className="py-1.5">Drift</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      reconcileReport || [
                        {
                          key: "freeSeatsRemaining",
                          label: "Free Live",
                          expected: expectedFreeRemaining,
                          stored: config.freeSeatsRemaining,
                          drift: config.freeSeatsRemaining - expectedFreeRemaining,
                        },
                        {
                          key: "standardEbRemaining",
                          label: "Standard Early Bird",
                          expected: expectedStdRemaining,
                          stored: config.standardEbRemaining,
                          drift: config.standardEbRemaining - expectedStdRemaining,
                        },
                        {
                          key: "proEbRemaining",
                          label: "Pro Early Bird",
                          expected: expectedProRemaining,
                          stored: config.proEbRemaining,
                          drift: config.proEbRemaining - expectedProRemaining,
                        },
                      ]
                    ).map((row) => (
                      <tr key={row.key} className="border-b border-black/10">
                        <td className="py-2 pr-2 font-bold">{row.label}</td>
                        <td className="py-2 pr-2">{row.expected}</td>
                        <td className="py-2 pr-2">{row.stored}</td>
                        <td
                          className={`py-2 font-bold ${
                            row.drift !== 0 ? "text-red-700" : "text-emerald-800"
                          }`}
                        >
                          {row.drift > 0 ? `+${row.drift}` : row.drift}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canAdjust ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void runReconcileCheck()}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Check Server Drift
                  </button>
                  <button
                    type="button"
                    onClick={confirmApplyReconcile}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Apply Reconciliation Fix
                  </button>
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "history" ? (
        <Card title="Pricing & Counter Change History" kicker="Immutable Ledger">
          {counterAdjustments.length === 0 && pricingHistory.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/60">
              No pricing or counter adjustments logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 text-black/60">
                    <th className="py-2 pr-3">When</th>
                    <th className="py-2 pr-3">Action / Counter</th>
                    <th className="py-2 pr-3">Change</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {counterAdjustments.map((adj) => (
                    <tr key={adj.id} className="border-b border-black/10">
                      <td className="py-2 pr-3">{formatWatTimestamp(adj.createdAt)}</td>
                      <td className="py-2 pr-3 font-bold">{adj.counterKey}</td>
                      <td className="py-2 pr-3">
                        {adj.previousValue} → {adj.nextValue} ({adj.delta > 0 ? `+${adj.delta}` : adj.delta})
                      </td>
                      <td className="py-2 pr-3">{adj.actorEmail}</td>
                      <td className="py-2 font-switzer text-[13px]">{adj.reason}</td>
                    </tr>
                  ))}
                  {pricingHistory
                    .filter((l) => !l.action.startsWith("adjust_counter"))
                    .slice(0, 15)
                    .map((log) => (
                      <tr key={log.id} className="border-b border-black/10">
                        <td className="py-2 pr-3">{formatWatTimestamp(log.createdAt)}</td>
                        <td className="py-2 pr-3 font-bold text-[#6408cd]">{log.action}</td>
                        <td className="py-2 pr-3">Config updated</td>
                        <td className="py-2 pr-3">{log.actorEmail}</td>
                        <td className="py-2 font-switzer text-[13px]">{log.reason}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {undoBanner ? (
        <UndoToast
          message={undoBanner.message}
          secondsLeft={Math.max(1, Math.ceil((undoBanner.expiresAt - nowMs) / 1000))}
          onDismiss={() => setUndoBanner(null)}
          onUndo={async () => {
            await admin.adjustCounterServer(
              undoBanner.counterKey,
              undoBanner.revertDelta,
              "Undo recent counter adjustment within 60s window",
            );
            setUndoBanner(null);
          }}
        />
      ) : null}
    </div>
  );
}
