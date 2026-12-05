import { useCallback, useEffect, useMemo, useState } from "react";
import { naira } from "../../config";
import { formatWatTimestamp, maskEmail } from "../rbac";
import { useAdminConsole } from "../store";
import type { PaystackRefundTxRecord } from "../types";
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

function refundStatusTone(status?: string): "green" | "amber" | "red" | "purple" | "neutral" {
  const s = (status || "").toLowerCase();
  if (s === "processed") return "green";
  if (s === "pending" || s === "processing") return "amber";
  if (s === "failed") return "red";
  return "neutral";
}

export function RefundsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const {
    role,
    attendees,
    orders,
    fetchPaystackRefundTransactionsServer,
    initiatePaystackRefundServer,
    syncPaystackRefundToLedgerServer,
  } = admin;
  const isOwner = role === "owner";
  const isSupport = role === "support";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gatewayMode, setGatewayMode] = useState<"live" | "sandbox">("live");
  const [transactions, setTransactions] = useState<PaystackRefundTxRecord[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [tab, setTab] = useState<"all" | "requests" | "refunded">("all");
  const [search, setSearch] = useState("");

  // Refund initiator state (from row selection or direct reference entry)
  const [selectedTx, setSelectedTx] = useState<
    (PaystackRefundTxRecord & { hasAttendeeRequest?: boolean }) | null
  >(null);
  const [targetRef, setTargetRef] = useState("");
  const [partialAmountInput, setPartialAmountInput] = useState("");
  const [restoreEarlyBird, setRestoreEarlyBird] = useState(false);

  const loadTransactions = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setLoadError(null);
      const res = await fetchPaystackRefundTransactionsServer({
        page: targetPage,
        perPage: 50,
      });
      if (!res.ok) {
        setLoadError(res.error || "Unable to fetch Paystack transactions.");
      } else {
        setGatewayMode(res.mode);
        setTransactions(res.transactions);
        setTotalCount(res.total);
      }
      setLoading(false);
    },
    [fetchPaystackRefundTransactionsServer, page],
  );

  useEffect(() => {
    void loadTransactions(page);
  }, [loadTransactions, page]);

  // Cross-reference attendee refund requests from context when available (e.g. Owner)
  const requestedSet = useMemo(() => {
    const uids = new Set<string>();
    const emails = new Set<string>();
    const refs = new Set<string>();
    attendees.forEach((a) => {
      if (a.refundStatus === "requested") {
        if (a.uid) uids.add(a.uid);
        if (a.email) emails.add(a.email.toLowerCase());
        if (a.paymentReference) refs.add(a.paymentReference.trim());
      }
    });
    return { uids, emails, refs };
  }, [attendees]);

  const enrichedTransactions = useMemo(() => {
    return transactions.map((tx) => {
      const hasAttendeeReq =
        tx.attendeeRefundStatus === "requested" ||
        requestedSet.refs.has(tx.reference) ||
        (tx.attendeeUid ? requestedSet.uids.has(tx.attendeeUid) : false) ||
        (tx.email ? requestedSet.emails.has(tx.email.toLowerCase()) : false);
      return {
        ...tx,
        hasAttendeeRequest: hasAttendeeReq,
        ledgerSyncNeeded: Boolean(tx.ledgerSyncNeeded || (tx.alreadyRefunded && hasAttendeeReq)),
      };
    });
  }, [requestedSet, transactions]);

  const pendingLocalRequests = useMemo(() => {
    return attendees
      .filter((a) => a.refundStatus === "requested" && !a.anonymised)
      .map((a) => {
        const matchedOrd =
          orders.find(
            (o) =>
              !o.smokeTest &&
              ((a.paymentReference && o.reference === a.paymentReference) ||
                o.uid === a.uid ||
                (a.email && o.email?.toLowerCase() === a.email.toLowerCase())),
          ) || null;
        const resolvedRef = (a.paymentReference || matchedOrd?.reference || "").trim();
        const matchedTx =
          enrichedTransactions.find(
            (t) =>
              (resolvedRef && t.reference === resolvedRef) ||
              (t.attendeeUid && t.attendeeUid === a.uid) ||
              (a.email && t.email?.toLowerCase() === a.email.toLowerCase()),
          ) || null;
        return {
          attendee: a,
          resolvedRef: resolvedRef || matchedTx?.reference || "",
          matchedTx,
          matchedOrd,
        };
      });
  }, [attendees, enrichedTransactions, orders]);

  const requestTxs = useMemo(
    () => enrichedTransactions.filter((t) => t.hasAttendeeRequest),
    [enrichedTransactions],
  );
  const refundedTxs = useMemo(
    () => enrichedTransactions.filter((t) => t.alreadyRefunded),
    [enrichedTransactions],
  );
  const unsyncedTxs = useMemo(
    () => enrichedTransactions.filter((t) => t.ledgerSyncNeeded),
    [enrichedTransactions],
  );
  const eligibleVolumeNgn = useMemo(
    () =>
      enrichedTransactions
        .filter((t) => !t.alreadyRefunded)
        .reduce((sum, t) => sum + Number(t.amountNgn || 0), 0),
    [enrichedTransactions],
  );

  const visibleTxs = useMemo(() => {
    const base =
      tab === "requests"
        ? requestTxs
        : tab === "refunded"
          ? refundedTxs
          : enrichedTransactions;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((tx) => {
      const ref = tx.reference.toLowerCase();
      const email = (tx.email || "").toLowerCase();
      const name = (tx.attendeeName || tx.customerName || "").toLowerCase();
      const refId = (tx.refundReference || "").toLowerCase();
      return ref.includes(q) || email.includes(q) || name.includes(q) || refId.includes(q);
    });
  }, [enrichedTransactions, refundedTxs, requestTxs, search, tab]);

  const isPostSept3 = Date.now() > Date.parse("2027-09-03T23:59:59Z");

  function selectTransactionForRefund(tx: PaystackRefundTxRecord) {
    setSelectedTx(tx);
    setTargetRef(tx.reference);
    setPartialAmountInput(String(tx.amountNgn || ""));
    setRestoreEarlyBird(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearSelection() {
    setSelectedTx(null);
    setTargetRef("");
    setPartialAmountInput("");
    setRestoreEarlyBird(false);
  }

  function handleTriggerRefund() {
    const cleanRef = targetRef.trim();
    if (!/^[a-zA-Z0-9_.\-]{4,128}$/.test(cleanRef)) {
      return;
    }

    const trimmedAmt = partialAmountInput.trim();
    const parsedAmt = trimmedAmt !== "" ? Number(trimmedAmt) : undefined;
    if (
      parsedAmt !== undefined &&
      (!Number.isFinite(parsedAmt) || !Number.isInteger(parsedAmt) || parsedAmt < 100)
    ) {
      return;
    }
    if (selectedTx && parsedAmt !== undefined && parsedAmt > selectedTx.amountNgn) {
      return;
    }

    const amountLabel =
      parsedAmt !== undefined
        ? naira(parsedAmt)
        : selectedTx
          ? `${naira(selectedTx.amountNgn)} (full refund)`
          : "Full transaction amount";

    const customerDesc = selectedTx
      ? `${isSupport ? maskEmail(selectedTx.email) : selectedTx.email}`
      : "Paystack reference lookup";

    onRequestConfirm({
      level: 3,
      title: `Initiate Paystack Refund: ${cleanRef}`,
      summary: `Submits a live refund to Paystack for ${cleanRef} (${customerDesc}) — Amount: ${amountLabel}. Updates matching order and attendee pass status upon success.${isPostSept3 ? " Flagged as post-Sept 3 goodwill refund." : ""}`,
      typedWord: "REFUND",
      requireReason: true,
      confirmLabel: "Execute Paystack Refund",
      onConfirm: async (reason) => {
        const res = await initiatePaystackRefundServer({
          reference: cleanRef,
          amountNgn:
            selectedTx && parsedAmt === selectedTx.amountNgn ? undefined : parsedAmt,
          reason,
          confirmWord: "REFUND",
          restoreEarlyBird,
        });
        if (res.ok) {
          clearSelection();
          await loadTransactions(page);
        }
      },
    });
  }

  function handleSyncRefundToLedger(tx: PaystackRefundTxRecord, attendeeUid?: string) {
    const customerDesc = isSupport ? maskEmail(tx.email) : tx.email;
    const refundLabel = tx.refundReference || tx.paystackRefundId || tx.reference;
    onRequestConfirm({
      level: 3,
      title: `Sync Refund to Local Ledger: ${tx.reference}`,
      summary: `Reconciles existing Paystack refund (${refundLabel}) for ${customerDesc} into the local orders and attendee pass ledger without calling Paystack POST /refund again.`,
      typedWord: "REFUND",
      requireReason: true,
      confirmLabel: "Sync Refund to Ledger",
      onConfirm: async (reason) => {
        const res = await syncPaystackRefundToLedgerServer({
          reference: tx.reference,
          attendeeUid: attendeeUid || tx.attendeeUid,
          reason,
          confirmWord: "REFUND",
          restoreEarlyBird: false,
        });
        if (res.ok) {
          clearSelection();
          await loadTransactions(page);
        }
      },
    });
  }

  function handleSyncByInputRef(attendeeUidOverride?: string) {
    const cleanRef = targetRef.trim();
    if (!/^[a-zA-Z0-9_.\-]{4,128}$/.test(cleanRef)) {
      return;
    }
    onRequestConfirm({
      level: 3,
      title: `Sync Existing Paystack Refund: ${cleanRef}`,
      summary: `Looks up ${cleanRef} on Paystack (supports Payment Reference or PS_REF_... Refund ID) and updates matching local order and attendee pass status to refunded without creating a duplicate Paystack refund.`,
      typedWord: "REFUND",
      requireReason: true,
      confirmLabel: "Sync Existing Refund",
      onConfirm: async (reason) => {
        const res = await syncPaystackRefundToLedgerServer({
          reference: cleanRef,
          attendeeUid: attendeeUidOverride || selectedTx?.attendeeUid,
          reason,
          confirmWord: "REFUND",
          restoreEarlyBird,
        });
        if (res.ok) {
          clearSelection();
          await loadTransactions(page);
        }
      },
    });
  }

  const trimmedAmt = partialAmountInput.trim();
  const parsedAmt = trimmedAmt !== "" ? Number(trimmedAmt) : undefined;
  const amountError =
    parsedAmt !== undefined &&
    (!Number.isFinite(parsedAmt) || !Number.isInteger(parsedAmt) || parsedAmt < 100)
      ? "Enter a whole Naira amount of at least ₦100, or leave blank for full refund."
      : selectedTx && parsedAmt !== undefined && parsedAmt > selectedTx.amountNgn
        ? `Amount cannot exceed transaction total (${naira(selectedTx.amountNgn)}).`
        : null;

  const refValid = /^[a-zA-Z0-9_.\-]{4,128}$/.test(targetRef.trim());
  const isPsRefInput = /^PS_REF_\d+$/i.test(targetRef.trim()) || /^\d{5,15}$/.test(targetRef.trim());

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Guests & Revenue · Refunds"
        title="Paystack Refunds"
        subtitle="Inspect recent successful Paystack transactions and initiate full or partial refunds directly through the Paystack Refunds API."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={gatewayMode === "live" ? "green" : "amber"}>
              {gatewayMode === "live" ? "Live Paystack API" : "Sandbox Ledger"}
            </StatusPill>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadTransactions(page)}
              className={ADMIN_BTN_OUTLINE}
            >
              {loading ? "Refreshing..." : "Refresh Paystack"}
            </button>
          </div>
        }
      />

      <SummaryStrip
        items={[
          {
            label: "Successful Txs Loaded",
            value: enrichedTransactions.length,
            sub: totalCount > enrichedTransactions.length ? `of ${totalCount} total` : undefined,
          },
          {
            label: "Eligible Volume (Loaded)",
            value: naira(eligibleVolumeNgn),
          },
          {
            label: "Attendee Requests",
            value: Math.max(pendingLocalRequests.length, requestTxs.length),
            tone:
              pendingLocalRequests.length > 0 || requestTxs.length > 0 ? "red" : "default",
          },
          {
            label: "Refunded (Loaded)",
            value: refundedTxs.length,
            tone: refundedTxs.length > 0 ? "purple" : "default",
          },
        ]}
      />

      {pendingLocalRequests.length > 0 ? (
        <Card
          title={`Pending Attendee Refund Requests (${pendingLocalRequests.length})`}
          kicker="Attendees currently flagged as refund requested in the pass portal. Sync an existing Paystack refund (or PS_REF ID) to clear the dashboard alert, or initiate a new refund."
        >
          <div className="space-y-2.5">
            {pendingLocalRequests.map(({ attendee, resolvedRef, matchedTx }) => {
              const displayEmail = isSupport ? maskEmail(attendee.email || "") : attendee.email;
              return (
                <div
                  key={attendee.uid}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-space-grotesk text-[14px] font-bold text-black">
                        {attendee.displayName || displayEmail}
                      </span>
                      <StatusPill tone="red">Refund Requested</StatusPill>
                      {matchedTx?.alreadyRefunded ? (
                        <StatusPill tone="amber">
                          Already Refunded on Paystack ({matchedTx.refundReference || "Sync Needed"})
                        </StatusPill>
                      ) : null}
                    </div>
                    <p className="font-space-mono text-[11px] text-black/70">
                      {displayEmail} · {attendee.status} · Paid {naira(attendee.amountPaidNgn || 0)}
                      {resolvedRef ? ` · Ref: ${resolvedRef}` : " · No local payment reference recorded"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {resolvedRef ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (matchedTx) {
                            handleSyncRefundToLedger(matchedTx, attendee.uid);
                          } else {
                            onRequestConfirm({
                              level: 3,
                              title: `Sync Existing Paystack Refund: ${resolvedRef}`,
                              summary: `Checks Paystack for an existing refund on ${resolvedRef} (${displayEmail}) and marks the local order and pass refunded.`,
                              typedWord: "REFUND",
                              requireReason: true,
                              confirmLabel: "Sync Refund to Ledger",
                              onConfirm: async (reason) => {
                                const res = await syncPaystackRefundToLedgerServer({
                                  reference: resolvedRef,
                                  attendeeUid: attendee.uid,
                                  reason,
                                  confirmWord: "REFUND",
                                  restoreEarlyBird: false,
                                });
                                if (res.ok) {
                                  await loadTransactions(page);
                                }
                              },
                            });
                          }
                        }}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        Sync Existing Refund →
                      </button>
                    ) : null}
                    {!matchedTx?.alreadyRefunded && resolvedRef ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (matchedTx) {
                            selectTransactionForRefund(matchedTx);
                          } else {
                            setSelectedTx(null);
                            setTargetRef(resolvedRef);
                            setPartialAmountInput(
                              attendee.amountPaidNgn ? String(attendee.amountPaidNgn) : "",
                            );
                          }
                        }}
                        className={ADMIN_BTN_OUTLINE}
                      >
                        Initiate New Refund
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {unsyncedTxs.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
          <div className="space-y-0.5">
            <p className="font-space-grotesk text-[14px] font-bold text-amber-950">
              {unsyncedTxs.length} Paystack refund{unsyncedTxs.length === 1 ? "" : "s"} pending local ledger sync
            </p>
            <p className="font-switzer text-[13px] text-amber-900">
              Refund already exists on Paystack ({unsyncedTxs[0].refundReference || unsyncedTxs[0].reference}),
              but local order or pass status has not updated yet. Sync safely without issuing a duplicate Paystack refund.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleSyncRefundToLedger(unsyncedTxs[0])}
            className={ADMIN_BTN_PRIMARY}
          >
            Sync Next to Ledger →
          </button>
        </div>
      ) : null}

      {/* Initiate or Sync Refund by Reference */}
      <Card
        title={
          selectedTx
            ? `Refund Actions for ${selectedTx.reference}`
            : "Initiate or Sync Refund by Reference"
        }
        kicker={
          selectedTx
            ? `${selectedTx.attendeeName || selectedTx.customerName || selectedTx.email} · Paid ${naira(selectedTx.amountNgn)} via ${selectedTx.channel}`
            : "Enter a Paystack Payment Reference or Refund ID (e.g. PS_REF_19426424) to initiate a refund or sync an existing refund to your local ledger."
        }
        right={
          selectedTx || targetRef ? (
            <button type="button" onClick={clearSelection} className={ADMIN_BTN_OUTLINE}>
              Clear
            </button>
          ) : null
        }
      >
        <div className="space-y-3">
          {selectedTx?.hasAttendeeRequest ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 font-switzer text-[13px] font-medium text-red-900">
              Attendee requested a refund from their pass portal. Initiating or syncing here updates
              the order and clears the pending refund attention alert automatically.
            </div>
          ) : null}
          {isPostSept3 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 font-switzer text-[13px] text-amber-900">
              Standard refund cutoff (3 Sept 2027) has passed. Refunds initiated now are logged as
              post-cutoff goodwill refunds.
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase text-black/65">
                Payment Ref or Paystack Refund ID
              </label>
              <input
                type="text"
                value={targetRef}
                onChange={(e) => {
                  const val = e.target.value;
                  setTargetRef(val);
                  if (selectedTx && val.trim() !== selectedTx.reference) {
                    setSelectedTx(null);
                  }
                }}
                placeholder="e.g. cb_... or PS_REF_19426424"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase text-black/65">
                Refund Amount (₦) · Blank = Full
              </label>
              <input
                type="number"
                min={100}
                step={1}
                value={partialAmountInput}
                onChange={(e) => setPartialAmountInput(e.target.value)}
                placeholder={selectedTx ? String(selectedTx.amountNgn) : "Leave blank for full refund"}
                className={ADMIN_INPUT}
              />
            </div>

            <div className="flex flex-col justify-end gap-2">
              {isOwner && selectedTx?.priceType === "early" ? (
                <label className="flex items-center gap-2 font-space-mono text-[11px] text-black/80">
                  <input
                    type="checkbox"
                    checked={restoreEarlyBird}
                    onChange={(e) => setRestoreEarlyBird(e.target.checked)}
                    className="size-4 accent-[#6408cd]"
                  />
                  Restore +1 Early Bird seat
                </label>
              ) : (
                <p className="font-switzer text-[12px] text-black/55">
                  Requires Level 3 typed confirmation (REFUND) and recent step-up sign-in.
                </p>
              )}
            </div>
          </div>

          {amountError ? (
            <p className="font-switzer text-[12px] font-medium text-red-700">{amountError}</p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3">
            <span className="font-space-mono text-[11px] text-black/60">
              {isPsRefInput
                ? "Detected Paystack Refund ID — click Sync Existing Paystack Refund to update local records."
                : gatewayMode === "live"
                  ? "Use Sync if a refund already exists on Paystack (e.g. PS_REF_19426424); otherwise Initiate."
                  : "Sandbox mode active (PAYSTACK_SECRET_KEY unset): simulates refund against local order ledger."}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!refValid}
                onClick={() => handleSyncByInputRef()}
                className={ADMIN_BTN_PRIMARY}
              >
                Sync Existing Paystack Refund →
              </button>
              <button
                type="button"
                disabled={
                  !refValid ||
                  Boolean(amountError) ||
                  Boolean(selectedTx?.alreadyRefunded) ||
                  isPsRefInput
                }
                onClick={handleTriggerRefund}
                className={ADMIN_BTN_DANGER}
              >
                Review & Initiate Paystack Refund
              </button>
            </div>
          </div>
        </div>
      </Card>

      <TabBar<typeof tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "all", label: "All Successful", count: enrichedTransactions.length },
          { id: "requests", label: "Attendee Requests", count: requestTxs.length },
          { id: "refunded", label: "Already Refunded", count: refundedTxs.length },
        ]}
        right={
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter reference, email, name..."
            className="w-56 rounded-md border border-black/15 bg-[#fafafa] px-2.5 py-1.5 font-switzer text-[13px] outline-none focus:border-[#6408cd]"
          />
        }
      />

      <Card>
        {loadError ? (
          <EmptyState
            title="Could not load Paystack transactions"
            body={loadError}
            action={
              <button
                type="button"
                onClick={() => void loadTransactions(page)}
                className={ADMIN_BTN_PRIMARY}
              >
                Retry
              </button>
            }
          />
        ) : loading ? (
          <div className="py-10 text-center font-space-mono text-[12px] text-black/60">
            Loading recent successful Paystack transactions...
          </div>
        ) : visibleTxs.length === 0 ? (
          <EmptyState
            title="No matching transactions"
            body={
              tab === "requests"
                ? "There are no pending attendee refund requests among the loaded successful transactions."
                : "Try clearing the search filter or refreshing from Paystack."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#fafafa] text-black/65">
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Customer / Attendee</th>
                    <th className="py-2 pr-3">Amount & Channel</th>
                    <th className="py-2 pr-3">Paid At (WAT)</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTxs.map((tx) => {
                    const displayEmail = isSupport ? maskEmail(tx.email) : tx.email;
                    return (
                      <tr key={tx.reference} className="border-b border-black/10 hover:bg-[#f8f8f8]">
                        <td className="py-2.5 pr-3">
                          <span className="block font-bold text-black">{tx.reference}</span>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-black/60">
                            {tx.tier ? (
                              <span>
                                {tx.tier.toUpperCase()}
                                {tx.priceType ? ` (${tx.priceType})` : ""}
                              </span>
                            ) : (
                              <span>Paystack {tx.domain || "live"}</span>
                            )}
                            {tx.domain === "test" ? (
                              <StatusPill tone="amber">Test Mode</StatusPill>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          {tx.attendeeName || tx.customerName ? (
                            <span className="block font-space-grotesk text-[13px] font-semibold text-black">
                              {tx.attendeeName || tx.customerName}
                            </span>
                          ) : null}
                          <span className="text-black/75">{displayEmail || "—"}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="block font-bold text-black">
                            {naira(tx.amountNgn)}
                          </span>
                          <span className="text-[11px] text-black/60">
                            {tx.channel}
                            {tx.feeKobo ? ` · fee ${naira(Math.round(tx.feeKobo / 100))}` : ""}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-black/75">
                          {tx.paidAt ? formatWatTimestamp(tx.paidAt) : "—"}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap items-center gap-1">
                            {tx.alreadyRefunded ? (
                              <StatusPill tone="red">
                                Refunded{tx.refundAmountNgn ? ` · ${naira(tx.refundAmountNgn)}` : ""}
                              </StatusPill>
                            ) : tx.hasAttendeeRequest ? (
                              <StatusPill tone="red">Refund Requested</StatusPill>
                            ) : (
                              <StatusPill tone="green">Success</StatusPill>
                            )}
                            {tx.paystackRefundStatus ? (
                              <StatusPill tone={refundStatusTone(tx.paystackRefundStatus)}>
                                Paystack: {tx.paystackRefundStatus}
                              </StatusPill>
                            ) : null}
                            {tx.ledgerSyncNeeded ? (
                              <StatusPill tone="amber">Needs Ledger Sync</StatusPill>
                            ) : null}
                          </div>
                          {tx.refundReference ? (
                            <span className="mt-1 block text-[11px] text-black/55">
                              Ref: {tx.refundReference}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {tx.ledgerSyncNeeded ? (
                            <button
                              type="button"
                              onClick={() => handleSyncRefundToLedger(tx)}
                              className={ADMIN_BTN_PRIMARY}
                            >
                              Sync to Ledger →
                            </button>
                          ) : tx.alreadyRefunded ? (
                            <div className="inline-flex items-center gap-2">
                              <span className="text-[11px] text-black/50">Completed</span>
                              <button
                                type="button"
                                onClick={() => handleSyncRefundToLedger(tx)}
                                className="text-[11px] text-[#6408cd] underline"
                              >
                                Re-sync
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => selectTransactionForRefund(tx)}
                              className={ADMIN_BTN_OUTLINE}
                            >
                              Initiate Refund →
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-black/10 pt-3 font-space-mono text-[12px]">
              <span>
                Page {page} · Showing {visibleTxs.length} transaction(s)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={transactions.length < 50 || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
