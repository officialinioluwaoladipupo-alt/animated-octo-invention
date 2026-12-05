import type { UpgradeRule } from "./types";
import type {
  AdminRegistrationExtended,
  OrderRecord,
  SponsorCrmRecord,
  SponsorFinanceRecord,
} from "./types";

export function estimatePaystackFeeKoboLocal(amountNgn: number): number {
  if (amountNgn <= 0) return 0;
  const amountKobo = Math.round(amountNgn * 100);
  const waived = amountNgn < 2500 ? 0 : 10000;
  return Math.min(200000, Math.round(amountKobo * 0.015) + waived);
}

/**
 * Resolves the actual Naira amount charged for a single order transaction.
 * Protects against historical upgrade orders that mistakenly wrote cumulative
 * totalNgn instead of the upgrade delta into `order.amountNgn`.
 */
export function resolveOrderChargeNgn(
  order: OrderRecord,
  allOrders: OrderRecord[],
  regByUid: Map<string, AdminRegistrationExtended>,
  upgradeRule: UpgradeRule = "pro_minus_paid",
): number {
  const rawStored = Math.max(0, Math.round(Number(order.amountNgn || 0)));

  // 1. If Paystack raw JSON is present and reports a verified kobo amount, trust it.
  if (order.paystackRaw) {
    try {
      const parsed = JSON.parse(order.paystackRaw) as { amount?: unknown; status?: unknown };
      if (
        typeof parsed.amount === "number" &&
        parsed.amount > 0 &&
        (parsed.status === "success" || parsed.status === undefined)
      ) {
        return Math.floor(parsed.amount / 100);
      }
    } catch {
      /* ignore malformed JSON */
    }
  }

  // 2. Guard against legacy upgrade orders that stored cumulative totalNgn alongside an earlier Standard order.
  if (order.priceType === "upgrade" && upgradeRule !== "full_pro" && order.uid) {
    const reg = regByUid.get(order.uid);
    const priorStandardPaid = allOrders
      .filter(
        (o) =>
          o.id !== order.id &&
          !o.smokeTest &&
          o.uid === order.uid &&
          o.tier === "standard" &&
          (o.status === "paid" || o.status === "verified"),
      )
      .reduce((sum, o) => sum + Math.max(0, Math.round(Number(o.amountNgn || 0))), 0);

    if (
      priorStandardPaid > 0 &&
      reg &&
      Math.round(Number(reg.amountPaidNgn || 0)) === rawStored &&
      rawStored > priorStandardPaid
    ) {
      return rawStored - priorStandardPaid;
    }
  }

  return rawStored;
}

export interface RevenueMetrics {
  ticketsGross: number;
  feesNgn: number;
  hasEstimatedFee: boolean;
  ticketsNet: number;
  refundedTotal: number;
  pendingAmount: number;
  needsReviewAmount: number;
  sponsorPledged: number;
  sponsorCollected: number;
  sponsorOutstanding: number;
  paidOrdersCount: number;
}

export function computeRevenueMetrics(params: {
  orders: OrderRecord[];
  attendees: AdminRegistrationExtended[];
  sponsors: SponsorCrmRecord[];
  sponsorFinance: Record<string, SponsorFinanceRecord>;
  upgradeRule?: UpgradeRule;
  includeSmokeTests?: boolean;
}): RevenueMetrics {
  const {
    orders,
    attendees,
    sponsors,
    sponsorFinance,
    upgradeRule = "pro_minus_paid",
    includeSmokeTests = false,
  } = params;

  const regByUid = new Map<string, AdminRegistrationExtended>();
  attendees.forEach((a) => {
    if (a.uid) regByUid.set(a.uid, a);
  });

  const scopedOrders = orders.filter((o) => includeSmokeTests || !o.smokeTest);

  let ticketsGross = 0;
  let totalFeeKobo = 0;
  let hasEstimatedFee = false;
  let refundedTotal = 0;
  let pendingAmount = 0;
  let needsReviewAmount = 0;
  let paidOrdersCount = 0;

  const uidsCoveredByOrders = new Set<string>();
  const refsCoveredByOrders = new Set<string>();

  for (const o of scopedOrders) {
    if (o.uid) uidsCoveredByOrders.add(o.uid);
    if (o.reference) refsCoveredByOrders.add(o.reference);

    const chargeNgn = resolveOrderChargeNgn(o, scopedOrders, regByUid, upgradeRule);

    if (o.status === "paid" || o.status === "verified") {
      paidOrdersCount += 1;
      ticketsGross += chargeNgn;
      if (typeof o.feeKobo === "number" && o.feeKobo >= 0) {
        totalFeeKobo += o.feeKobo;
      } else if (chargeNgn > 0) {
        hasEstimatedFee = true;
        totalFeeKobo += estimatePaystackFeeKoboLocal(chargeNgn);
      }
    } else if (o.status === "refunded") {
      const refundedNgn =
        typeof o.refundAmountNgn === "number" && o.refundAmountNgn >= 0
          ? Math.round(o.refundAmountNgn)
          : chargeNgn;
      refundedTotal += refundedNgn;
      // If an order had a partial refund (< charge), include the un-refunded retained balance.
      if (refundedNgn < chargeNgn) {
        ticketsGross += chargeNgn - refundedNgn;
        if (typeof o.feeKobo === "number" && o.feeKobo >= 0) {
          totalFeeKobo += o.feeKobo;
        } else if (chargeNgn > 0) {
          hasEstimatedFee = true;
          totalFeeKobo += estimatePaystackFeeKoboLocal(chargeNgn);
        }
      }
    } else if (o.status === "pending") {
      pendingAmount += Math.max(0, Math.round(Number(o.amountNgn || 0)));
    } else if (o.status === "needs_review") {
      needsReviewAmount += Math.max(0, Math.round(Number(o.amountNgn || 0)));
    }
  }

  // Include legacy/imported paid registrations only if they have NO order record at all.
  for (const a of attendees) {
    if (a.anonymised || a.compType || a.refundStatus === "refunded") continue;
    const paidNgn = Math.max(0, Math.round(Number(a.amountPaidNgn || 0)));
    if (paidNgn <= 0) continue;
    if (a.uid && uidsCoveredByOrders.has(a.uid)) continue;
    if (a.paymentReference && refsCoveredByOrders.has(a.paymentReference)) continue;
    ticketsGross += paidNgn;
    hasEstimatedFee = true;
    totalFeeKobo += estimatePaystackFeeKoboLocal(paidNgn);
  }

  const feesNgn = Math.round(totalFeeKobo / 100);
  const ticketsNet = Math.max(0, ticketsGross - feesNgn);

  let sponsorPledged = 0;
  let sponsorCollected = 0;
  for (const s of sponsors) {
    if (s.stage === "declined") continue;
    const fin = sponsorFinance[s.id];
    if (!fin || fin.invoiceStatus === "cancelled") continue;
    sponsorPledged += Math.max(0, Math.round(Number(fin.amountNgn || 0)));
    sponsorCollected += Math.max(0, Math.round(Number(fin.depositNgn || 0)));
  }

  return {
    ticketsGross,
    feesNgn,
    hasEstimatedFee,
    ticketsNet,
    refundedTotal,
    pendingAmount,
    needsReviewAmount,
    sponsorPledged,
    sponsorCollected,
    sponsorOutstanding: Math.max(0, sponsorPledged - sponsorCollected),
    paidOrdersCount,
  };
}
