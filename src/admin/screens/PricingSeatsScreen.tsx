import { useEffect, useState } from "react";
import { naira, PRICES, SEAT_CAPS } from "../../config";
import { can, formatWatTimestamp } from "../rbac";
import { useAdminConsole } from "../store";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
  type ConfirmSpec,
} from "../components/AdminUi";

export function PricingSeatsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, attendees, orders, counterAdjustments, role } = admin;
  const canEdit = can(role, "pricing_edit");
  const canAdjust = can(role, "counter_adjust");

  const [freeCap, setFreeCap] = useState(config.freeCap ?? SEAT_CAPS.free);
  const [stdCap, setStdCap] = useState(config.standardCap ?? SEAT_CAPS.standard);
  const [proCap, setProCap] = useState(config.proCap ?? SEAT_CAPS.pro);
  const [stdEarly, setStdEarly] = useState(config.standardEarlyPrice ?? PRICES.standard.early);
  const [stdReg, setStdReg] = useState(config.standardRegularPrice ?? PRICES.standard.regular);
  const [proEarly, setProEarly] = useState(config.proEarlyPrice ?? PRICES.pro.early);
  const [proReg, setProReg] = useState(config.proRegularPrice ?? PRICES.pro.regular);
  const [ebHours, setEbHours] = useState(config.earlyBirdHours ?? 72);
  const [ebAudience, setEbAudience] = useState(config.earlyBirdAudience ?? "waitlist_only");

  // Counter Adjuster state
  const [adjKey, setAdjKey] = useState<"freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining">(
    "freeSeatsRemaining",
  );
  const [adjDelta, setAdjDelta] = useState(0);
  const [adjReason, setAdjReason] = useState("");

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
  }, [config]);

  const freeUsed = attendees.filter((a) => a.status === "free_live").length;
  const stdUsed = attendees.filter((a) => a.status === "paid_standard" || a.status === "paid_pro").length;
  const proUsed = attendees.filter((a) => a.status === "paid_pro").length;
  const heldOrders = orders.filter((o) => o.status === "pending").length;

  const expectedFreeRemaining = Math.max(0, freeCap - freeUsed);
  const expectedStdRemaining = Math.max(0, stdCap - stdUsed);
  const expectedProRemaining = Math.max(0, proCap - proUsed);

  const hasDrift =
    config.freeSeatsRemaining !== expectedFreeRemaining ||
    config.standardEbRemaining !== expectedStdRemaining ||
    config.proEbRemaining !== expectedProRemaining;

  const validationError =
    stdEarly >= stdReg
      ? "Standard early-bird price must be strictly lower than Standard regular price."
      : proEarly >= proReg
        ? "Pro early-bird price must be strictly lower than Pro regular price."
        : freeCap < freeUsed
          ? `Free cap cannot be lower than already-claimed seats (${freeUsed}).`
          : stdCap < stdUsed
            ? `Standard cap cannot be lower than sold seats (${stdUsed}).`
            : proCap < proUsed
              ? `Pro cap cannot be lower than sold seats (${proUsed}).`
              : "";

  function savePricing() {
    if (!canEdit || validationError) return;
    onRequestConfirm({
      level: 2,
      title: "Update Ticket Pricing & Caps",
      summary: `Standard: ${naira(stdEarly)} EB / ${naira(stdReg)} Reg (Cap ${stdCap}). Pro: ${naira(proEarly)} EB / ${naira(proReg)} Reg (Cap ${proCap}). Free cap: ${freeCap}.`,
      requireReason: true,
      defaultReason: "Updated ticket pricing & early-bird configuration",
      onConfirm: async (reason) => {
        await admin.updateSummitConfigAudited(
          {
            freeCap,
            standardCap: stdCap,
            proCap,
            standardEarlyPrice: stdEarly,
            standardRegularPrice: stdReg,
            proEarlyPrice: proEarly,
            proRegularPrice: proReg,
            earlyBirdHours: ebHours,
            earlyBirdAudience: ebAudience,
          },
          "update_pricing_caps",
          reason,
          config.version,
        );
      },
    });
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Commercial"
        title="Pricing, Early Bird & Seat Inventory"
        subtitle="Changes affect server-side Paystack checkout calculations immediately. Audited per change."
      />

      {/* Pricing & Caps Table */}
      <Card title="Ticket Tiers & Inventory" kicker={canEdit ? "Owner Editable" : "Finance View-Only"}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-space-mono text-[12px]">
            <thead>
              <tr className="border-b border-black/20 text-black/65">
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">Early Bird (₦)</th>
                <th className="py-2 pr-3">Regular (₦)</th>
                <th className="py-2 pr-3">Total Cap</th>
                <th className="py-2 pr-3">Claimed</th>
                <th className="py-2 pr-3">Remaining Counter</th>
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
                    min={freeUsed}
                    disabled={!canEdit}
                    value={freeCap}
                    onChange={(e) => setFreeCap(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[110px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">{freeUsed}</td>
                <td className="py-2.5 pr-3 font-bold text-[#6408cd]">
                  {config.freeSeatsRemaining}
                </td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-2.5 pr-3 font-bold">Standard</td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={500}
                    disabled={!canEdit}
                    value={stdEarly}
                    onChange={(e) => setStdEarly(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[120px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={500}
                    disabled={!canEdit}
                    value={stdReg}
                    onChange={(e) => setStdReg(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[120px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={stdUsed}
                    disabled={!canEdit}
                    value={stdCap}
                    onChange={(e) => setStdCap(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[110px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">{stdUsed}</td>
                <td className="py-2.5 pr-3 font-bold text-[#6408cd]">
                  {config.standardEbRemaining}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-bold">Pro</td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={1000}
                    disabled={!canEdit}
                    value={proEarly}
                    onChange={(e) => setProEarly(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[120px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={1000}
                    disabled={!canEdit}
                    value={proReg}
                    onChange={(e) => setProReg(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[120px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">
                  <input
                    type="number"
                    min={proUsed}
                    disabled={!canEdit}
                    value={proCap}
                    onChange={(e) => setProCap(Number(e.target.value))}
                    className={`${ADMIN_INPUT} max-w-[110px]`}
                  />
                </td>
                <td className="py-2.5 pr-3">{proUsed}</td>
                <td className="py-2.5 pr-3 font-bold text-[#6408cd]">
                  {config.proEbRemaining}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid gap-3 border-t border-black/15 pt-4 sm:grid-cols-2">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/70">
              Early-bird window (hours)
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
            <span className="font-space-mono text-[12px] uppercase text-black/70">
              Early-bird audience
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

        {validationError ? (
          <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 font-space-mono text-[12px] text-red-800">
            {validationError}
          </p>
        ) : null}

        {canEdit ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={Boolean(validationError)}
              onClick={savePricing}
              className={ADMIN_BTN_PRIMARY}
            >
              Preview & Save Pricing Changes
            </button>
          </div>
        ) : null}
      </Card>

      {/* Owner Counter Adjuster + Reconciliation */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Counter Adjustment Tool" kicker="Owner Only">
          <div className="space-y-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">Counter</span>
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
                  Standard EB Remaining ({config.standardEbRemaining})
                </option>
                <option value="proEbRemaining">
                  Pro EB Remaining ({config.proEbRemaining})
                </option>
              </select>
            </label>

            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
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
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                Required Audit Reason
              </span>
              <input
                type="text"
                disabled={!canAdjust}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="e.g., Released 10 held sponsor free seats"
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>

            <button
              type="button"
              disabled={!canAdjust || adjDelta === 0 || adjReason.trim().length < 3}
              onClick={async () => {
                const ok = await admin.adjustCounterOwner(adjKey, adjDelta, adjReason);
                if (ok) {
                  setAdjDelta(0);
                  setAdjReason("");
                }
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              Apply Counter Adjustment
            </button>
          </div>
        </Card>

        <Card
          title="Counter Reconciliation"
          kicker="Orders vs Atomic Counters"
          right={
            <StatusPill tone={hasDrift ? "amber" : "green"}>
              {hasDrift ? "Drift detected" : "Balanced"}
            </StatusPill>
          }
        >
          <p className="font-switzer text-[13px] text-black/75">
            Compares active registrations against remaining counter totals ({heldOrders} pending checkout(s)).
          </p>
          <dl className="mt-3 space-y-2 border-t border-black/10 pt-3 font-space-mono text-[12px]">
            <div className="flex justify-between">
              <dt>Free Live (Stored / Expected)</dt>
              <dd className="font-bold">
                {config.freeSeatsRemaining} / {expectedFreeRemaining}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Standard EB (Stored / Expected)</dt>
              <dd className="font-bold">
                {config.standardEbRemaining} / {expectedStdRemaining}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Pro EB (Stored / Expected)</dt>
              <dd className="font-bold">
                {config.proEbRemaining} / {expectedProRemaining}
              </dd>
            </div>
          </dl>
          {canAdjust ? (
            <button
              type="button"
              onClick={() => admin.reconcileCounters()}
              className={`${ADMIN_BTN_OUTLINE} mt-4 w-full`}
            >
              One-Click Reconcile Counters
            </button>
          ) : null}
        </Card>
      </div>

      {/* Adjustment History */}
      <Card title="Counter Adjustment History" kicker="Immutable Ledger">
        {counterAdjustments.length === 0 ? (
          <p className="font-switzer text-[14px] text-black/65">No manual counter adjustments logged.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/20 text-black/65">
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Counter</th>
                  <th className="py-2 pr-3">Delta</th>
                  <th className="py-2 pr-3">Prev → Next</th>
                  <th className="py-2 pr-3">Actor</th>
                  <th className="py-2 pr-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {counterAdjustments.map((adj) => (
                  <tr key={adj.id} className="border-b border-black/10">
                    <td className="py-2 pr-3">{formatWatTimestamp(adj.createdAt)}</td>
                    <td className="py-2 pr-3">{adj.counterKey}</td>
                    <td className="py-2 pr-3 font-bold">
                      {adj.delta > 0 ? `+${adj.delta}` : adj.delta}
                    </td>
                    <td className="py-2 pr-3">
                      {adj.previousValue} → {adj.nextValue}
                    </td>
                    <td className="py-2 pr-3">{adj.actorEmail}</td>
                    <td className="py-2 pr-3 font-switzer text-[13px]">{adj.reason}</td>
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
