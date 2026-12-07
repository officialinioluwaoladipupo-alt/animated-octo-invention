import { useEffect, useMemo, useState } from "react";
import { naira } from "../../config";
import { resolveImageAssetUrl } from "../../lib/media";
import { useSummit } from "../../store";
import { can } from "../rbac";
import { useAdminConsole } from "../store";
import type {
  SponsorContact,
  SponsorCrmRecord,
  SponsorFinanceRecord,
  SponsorStage,
} from "../types";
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

const ACTIVE_STAGES: { key: SponsorStage; label: string }[] = [
  { key: "prospect", label: "Prospect" },
  { key: "contacted", label: "Contacted" },
  { key: "call_booked", label: "Call Booked" },
  { key: "proposal_sent", label: "Proposal Sent" },
  { key: "signed", label: "Signed" },
  { key: "paid", label: "Paid" },
];

const ARCHIVED_STAGES: { key: SponsorStage; label: string }[] = [
  { key: "on_hold", label: "On Hold" },
  { key: "declined", label: "Declined" },
];

const ASSET_ITEMS: { key: keyof NonNullable<SponsorCrmRecord["assetsChecklist"]>; label: string }[] = [
  { key: "logo", label: "Logo (SVG/PNG)" },
  { key: "bio50", label: "50-word bio" },
  { key: "demoOutline", label: "10-min outline" },
  { key: "demoDeck", label: "Demo video/deck" },
  { key: "presenterName", label: "Presenter name" },
  { key: "presenterRole", label: "Presenter role" },
  { key: "compPasses", label: "Comp passes sent" },
];

const SALES_TITLE_RE = /\b(sales|account\s*exec|business\s*dev|bdm|marketing|growth|partnerships)\b/i;

function checklistDoneCount(c?: SponsorCrmRecord["assetsChecklist"]): number {
  if (!c) return 0;
  return ASSET_ITEMS.filter((i) => Boolean(c[i.key])).length;
}

export function SponsorsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { sponsors, sponsorFinance, pendingSponsorUploads, attendees, role } = admin;
  const canFinance = can(role, "sponsors_finance");
  const canEditPublic = can(role, "sponsors_public");
  const isOwner = role === "owner";

  const [tab, setTab] = useState<"pipeline" | "slots" | "companies" | "assets">("pipeline");
  const [drawerTab, setDrawerTab] = useState<"overview" | "commercial" | "assets">("overview");
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<(Omit<SponsorCrmRecord, "id"> & { id?: string }) | null>(null);
  const [finDraft, setFinDraft] = useState<Partial<SponsorFinanceRecord>>({});
  const [formErr, setFormErr] = useState("");

  // Reserve slot modal/panel state
  const [reserveSponsorId, setReserveSponsorId] = useState("");
  const [reserveSlot, setReserveSlot] = useState("01");
  const [reserveDays, setReserveDays] = useState(14);

  // Stage transition controls inside drawer
  const [stageTarget, setStageTarget] = useState<SponsorStage>("prospect");
  const [declineReason, setDeclineReason] = useState("");
  const [newActivityNote, setNewActivityNote] = useState("");
  const [newContactDraft, setNewContactDraft] = useState<SponsorContact>({
    name: "",
    role: "",
    email: "",
    phone: "",
    isPrimary: false,
  });

  // Payment logger form (Owner & Finance only)
  const [payAmount, setPayAmount] = useState(0);
  const [payRef, setPayRef] = useState("");
  const [payMethod, setPayMethod] = useState("Bank transfer");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Upload links & asset review notes
  const [uploadLinks, setUploadLinks] = useState<Record<string, { url: string; expiresAt: string }>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    void admin.fetchSponsorsServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dynamicSessionSlots = useMemo(() => {
    const fromProgramme = admin.sessions
      .filter((s) => s.day !== "Build Day" && s.n !== "BD" && s.n)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((s) => s.n);
    const fromSponsors = sponsors
      .flatMap((sp) => [sp.sessionN, sp.bundleSessionN])
      .filter((n): n is string => Boolean(n && n !== "ALL" && n !== "BD"));
    const merged = Array.from(new Set([...fromProgramme, ...fromSponsors]));
    return merged.length > 0 ? merged : ["01", "02", "03", "04", "05", "06"];
  }, [admin.sessions, sponsors]);

  const generalPartners = useMemo(
    () => sponsors.filter((s) => s.sessionN === "ALL" && s.stage !== "declined"),
    [sponsors],
  );

  const compUsageBySponsor = useMemo(() => {
    const map: Record<string, number> = {};
    attendees.forEach((a) => {
      if (a.compType === "partner" && a.compLinkedId) {
        map[a.compLinkedId] = (map[a.compLinkedId] || 0) + 1;
      }
    });
    return map;
  }, [attendees]);

  // Commercial KPI strip — strictly computed only when role has sponsors_finance
  const commercialKpis = useMemo(() => {
    if (!canFinance) return null;
    const signedOrPaid = sponsors.filter((s) => s.stage === "signed" || s.stage === "paid");
    const paidCount = sponsors.filter((s) => s.stage === "paid").length;
    let totalAgreed = 0;
    let totalReceived = 0;
    let overdueCount = 0;
    const todayIso = new Date().toISOString().slice(0, 10);

    sponsors.forEach((s) => {
      if (s.stage === "declined") return;
      const fin = sponsorFinance[s.id];
      if (!fin || fin.invoiceStatus === "cancelled") return;
      totalAgreed += Number(fin.amountNgn || 0);
      totalReceived += Number(fin.depositNgn || 0);
      const outstanding = Math.max(0, Number(fin.amountNgn || 0) - Number(fin.depositNgn || 0));
      if (
        (s.stage === "signed" || fin.invoiceStatus === "overdue") &&
        outstanding > 0 &&
        fin.balanceDueDate &&
        fin.balanceDueDate < todayIso
      ) {
        overdueCount += 1;
      }
    });

    return {
      signedSlots: signedOrPaid.reduce((sum, s) => sum + (s.bundleSessionN ? 2 : 1), 0),
      paidCount,
      totalAgreed,
      totalReceived,
      outstanding: Math.max(0, totalAgreed - totalReceived),
      overdueCount,
    };
  }, [canFinance, sponsorFinance, sponsors]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sponsors.filter((s) => {
      if (!q) return true;
      return `${s.company} ${s.contactName} ${s.email} ${s.country} ${s.sessionN || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [search, sponsors]);

  const summitMs = Date.parse("2027-09-17T09:00:00Z");
  const daysUntilSummit = Math.ceil((summitMs - Date.now()) / 86400_000);

  function openNew() {
    setFormErr("");
    setDrawerTab("overview");
    setDeclineReason("");
    setStageTarget("prospect");
    setEditing({
      company: "",
      contactName: "",
      email: "",
      phone: "",
      contacts: [],
      country: "Nigeria",
      source: "inbound",
      notes: "",
      stage: "prospect",
      sessionN: "",
      bundleSessionN: "",
      agreementStatus: "draft",
      agreementFileUrl: "",
      paymentStatus: "unpaid",
      presenterName: "",
      presenterRole: "",
      assetsChecklist: {},
      publicName: "",
      publicLogoUrl: "",
      publicTagline: "",
      showPublic: false,
      nextAction: "",
      nextDueDate: "",
      activities: [],
    });
    setFinDraft({
      currency: "NGN",
      amountNgn: 0,
      agreedAmountUsd: 0,
      fxRate: 1600,
      discountNgn: 0,
      discountReason: "",
      depositNgn: 0,
      depositRequiredPct: 50,
      balanceDueDate: "2027-08-10",
      invoiceNumber: `CTRL-2027-SP${String(sponsors.length + 1).padStart(2, "0")}`,
      invoiceStatus: "draft",
      paymentRef: "",
      payments: [],
    });
  }

  function openExisting(sp: SponsorCrmRecord) {
    setFormErr("");
    setDrawerTab("overview");
    setDeclineReason(sp.declineReason || "");
    setStageTarget(sp.stage);
    setEditing({
      ...sp,
      contacts: sp.contacts ? [...sp.contacts] : [],
      activities: sp.activities ? [...sp.activities] : [],
    });
    const f = sponsorFinance[sp.id];
    setFinDraft(
      f
        ? { ...f }
        : {
            currency: "NGN",
            amountNgn: 0,
            agreedAmountUsd: 0,
            fxRate: 1600,
            discountNgn: 0,
            discountReason: "",
            depositNgn: 0,
            depositRequiredPct: 50,
            balanceDueDate: "2027-08-10",
            invoiceNumber: `CTRL-2027-SP${String(sponsors.length + 1).padStart(2, "0")}`,
            invoiceStatus: "draft",
            paymentRef: "",
            payments: [],
          },
    );
    setPayAmount(0);
    setPayRef("");
  }

  async function saveSponsor() {
    if (!editing) return;
    if (!editing.company.trim() || !editing.contactName.trim() || !editing.email.trim()) {
      setFormErr("Company, Primary Contact Name, and Email are required.");
      return;
    }
    if ((editing.stage === "signed" || editing.stage === "paid") && !editing.sessionN) {
      setFormErr("Assign a Session slot or ALL (General Partner) before saving as Signed or Paid.");
      return;
    }
    if (
      editing.stage === "paid" &&
      canFinance &&
      (!(finDraft.amountNgn && finDraft.amountNgn > 0) ||
        (!finDraft.paymentRef?.trim() && !(finDraft.depositNgn && finDraft.depositNgn > 0)))
    ) {
      setFormErr("Agreed amount and payment confirmation are required before Paid.");
      return;
    }

    setFormErr("");
    const ok = await admin.saveSponsorAudited(
      editing,
      canFinance ? finDraft : undefined,
      `Saved sponsor ${editing.company} (${editing.stage})`,
    );
    if (ok) {
      await admin.fetchSponsorsServer();
      setEditing(null);
    }
  }

  async function runStageTransition() {
    if (!editing?.id) return;
    const res = await admin.moveSponsorStageServer(editing.id, {
      stage: stageTarget,
      sessionN: editing.sessionN,
      bundleSessionN: editing.bundleSessionN,
      agreementStatus: editing.agreementStatus,
      declineReason: stageTarget === "declined" ? declineReason : undefined,
      expectedVersion: editing.version,
    });
    if (res.ok) {
      setEditing({ ...editing, stage: stageTarget, declineReason });
    }
  }

  async function logPayment() {
    if (!editing?.id || !canFinance) return;
    const ok = await admin.logSponsorPaymentServer(editing.id, {
      amountNgn: payAmount,
      paymentRef: payRef,
      method: payMethod,
      date: payDate,
      agreedAmountNgn: finDraft.amountNgn,
    });
    if (ok) {
      setPayAmount(0);
      setPayRef("");
      await admin.fetchSponsorsServer();
    }
  }

  async function downloadInvoice(sp: SponsorCrmRecord) {
    const token = await summit.getIdToken();
    const f = sponsorFinance[sp.id];
    if (!token || !f) return;
    const res = await fetch("/api/admin/generate-invoice", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        invoiceNumber: f.invoiceNumber,
        company: sp.company,
        contactName: sp.contactName,
        email: sp.email,
        sessionN: sp.sessionN,
        amountNgn: f.amountNgn,
        depositNgn: f.depositNgn,
        balanceDueDate: f.balanceDueDate,
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${f.invoiceNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleGenerateUploadLink(sponsorId: string, revoke = false) {
    const res = await admin.createSponsorUploadLinkServer(sponsorId, revoke);
    if (res.ok && res.revoked) {
      setUploadLinks((prev) => {
        const next = { ...prev };
        delete next[sponsorId];
        return next;
      });
    } else if (res.ok && res.uploadToken) {
      const url = `${window.location.origin}/?sponsorUpload=${encodeURIComponent(res.uploadToken)}`;
      setUploadLinks((prev) => ({
        ...prev,
        [sponsorId]: { url, expiresAt: res.expiresAt || "" },
      }));
      try {
        await navigator.clipboard.writeText(url);
        summit.toast("Copied 30-day Sponsor Asset Upload link to clipboard.", "success");
      } catch {
        /* ignore clipboard errors */
      }
    }
  }

  const pendingUploadEntries = Object.entries(pendingSponsorUploads);

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Event & Site · Partnerships"
        title="Sponsors & CRM"
        subtitle="Manage session sponsorship slots and event partners dynamically. Financial details are visible only to Owner and Finance."
        actions={
          canEditPublic ? (
            <button type="button" onClick={openNew} className={ADMIN_BTN_PRIMARY}>
              + Add Sponsor Lead
            </button>
          ) : null
        }
      />

      {canFinance && commercialKpis ? (
        <SummaryStrip
          items={[
            {
              label: "Slots Signed",
              value: `${commercialKpis.signedSlots} / ${dynamicSessionSlots.length}`,
              sub: `${dynamicSessionSlots.length} session slots (+ ALL)`,
            },
            {
              label: "Paid Partners",
              value: `${commercialKpis.paidCount}`,
              tone: "green",
              sub: "Settled partners",
            },
            { label: "Total Agreed", value: naira(commercialKpis.totalAgreed), sub: "Committed" },
            {
              label: "Received",
              value: naira(commercialKpis.totalReceived),
              tone: "green",
              sub: "Cash in",
            },
            {
              label: "Outstanding",
              value: naira(commercialKpis.outstanding),
              tone: commercialKpis.outstanding > 0 ? "amber" : "default",
              sub: "Receivable",
            },
            {
              label: "Overdue Balances",
              value: commercialKpis.overdueCount,
              tone: commercialKpis.overdueCount > 0 ? "red" : "default",
              sub: "Past due",
            },
          ]}
        />
      ) : null}

      <TabBar
        tabs={[
          { id: "pipeline" as const, label: "Pipeline", count: sponsors.length },
          { id: "slots" as const, label: "Slots", count: dynamicSessionSlots.length },
          { id: "companies" as const, label: "Companies" },
          {
            id: "assets" as const,
            label: "Assets & Links",
            count: pendingUploadEntries.length ? `${pendingUploadEntries.length} pending` : undefined,
          },
        ]}
        active={tab}
        onChange={setTab}
        right={
          tab === "pipeline" ? (
            <label className="flex cursor-pointer items-center gap-2 font-switzer text-[12px] text-black/70">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="size-4 accent-[#6408cd]"
              />
              Show declined / on hold
            </label>
          ) : null
        }
      />

      {/* Sponsor Drawer */}
      {editing ? (
        <Card
          title={editing.id ? `Sponsor: ${editing.company}` : "New Sponsor Lead"}
          kicker={
            editing.id
              ? `Stage: ${editing.stage.toUpperCase()} · Slot: ${editing.sessionN || "Unassigned"}`
              : "CRM Record"
          }
          right={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-black/10 bg-[#fafafa] p-0.5">
                {(
                  [
                    { id: "overview" as const, label: "Overview" },
                    ...(canFinance ? [{ id: "commercial" as const, label: "Commercial" }] : []),
                    { id: "assets" as const, label: "Assets & Log" },
                  ]
                ).map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => setDrawerTab(dt.id)}
                    className={`cursor-pointer rounded px-2.5 py-1 font-space-grotesk text-[12px] font-semibold transition-colors ${
                      drawerTab === dt.id ? "bg-[#121212] text-[#e2ff51]" : "text-black/65 hover:text-black"
                    }`}
                  >
                    {dt.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setEditing(null)} className={ADMIN_BTN_OUTLINE}>
                Close
              </button>
            </div>
          }
        >
          {drawerTab === "overview" ? (
            <div>
              {/* Identity & Primary Contact */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Company *</span>
              <input
                type="text"
                value={editing.company}
                onChange={(e) => setEditing({ ...editing, company: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Primary Contact *</span>
              <input
                type="text"
                value={editing.contactName}
                onChange={(e) => setEditing({ ...editing, contactName: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Email *</span>
              <input
                type="email"
                value={editing.email}
                onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Phone / WhatsApp</span>
              <input
                type="text"
                value={editing.phone || ""}
                onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Country</span>
              <input
                type="text"
                value={editing.country}
                onChange={(e) => setEditing({ ...editing, country: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Lead Source</span>
              <select
                value={editing.source || "inbound"}
                onChange={(e) => setEditing({ ...editing, source: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="inbound">Inbound site form</option>
                <option value="outbound">Outbound founder reach</option>
                <option value="referral">Partner / speaker referral</option>
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Assigned Session</span>
              <select
                value={editing.sessionN || ""}
                onChange={(e) => setEditing({ ...editing, sessionN: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="">Unassigned</option>
                <option value="ALL">ALL — General Event Partner</option>
                {dynamicSessionSlots.map((n) => (
                  <option key={n} value={n}>
                    Session {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Bundle 2nd Slot (Optional)</span>
              <select
                value={editing.bundleSessionN || ""}
                onChange={(e) => setEditing({ ...editing, bundleSessionN: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="">Single Slot (2 Pro comps)</option>
                {dynamicSessionSlots
                  .filter((n) => n !== editing.sessionN)
                  .map((n) => (
                    <option key={n} value={n}>
                      + Session {n} (4 Pro comps)
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {/* Agreement, Presenter & Next Action */}
          <div className="mt-4 grid gap-3 border-t border-black/15 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Agreement Status</span>
              <select
                value={editing.agreementStatus || "draft"}
                onChange={(e) => setEditing({ ...editing, agreementStatus: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="signed">Signed</option>
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Agreement File URL</span>
              <input
                type="url"
                value={editing.agreementFileUrl || ""}
                onChange={(e) => setEditing({ ...editing, agreementFileUrl: e.target.value })}
                placeholder="https://..."
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Next Action</span>
              <input
                type="text"
                value={editing.nextAction || ""}
                onChange={(e) => setEditing({ ...editing, nextAction: e.target.value })}
                placeholder="e.g. Send NDA / follow up"
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Next Due Date</span>
              <input
                type="date"
                value={editing.nextDueDate || ""}
                onChange={(e) => setEditing({ ...editing, nextDueDate: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
          </div>

          {/* Presenter + Sales-title Soft Warning + Comp Pass Usage */}
          <div className="mt-4 grid gap-3 border-t border-black/15 pt-4 sm:grid-cols-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Demo Presenter Name</span>
              <input
                type="text"
                value={editing.presenterName || ""}
                onChange={(e) => setEditing({ ...editing, presenterName: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Presenter Role / Title</span>
              <input
                type="text"
                value={editing.presenterRole || ""}
                onChange={(e) => setEditing({ ...editing, presenterRole: e.target.value })}
                placeholder="e.g. Principal BIM Lead"
                className={`${ADMIN_INPUT} mt-1`}
              />
              {editing.presenterRole && SALES_TITLE_RE.test(editing.presenterRole) ? (
                <p className="mt-1 font-space-mono text-[11px] text-amber-800">
                  Warning: Role looks sales-oriented; practitioner/solutions engineer recommended for the 10-min walkthrough.
                </p>
              ) : null}
            </label>
            <div className="border border-black/15 bg-[#f8f8f8] p-3">
              <p className="font-space-mono text-[11px] uppercase text-black/65">
                Pro Comp Pass Allocation
              </p>
              <p className="mt-1 font-space-grotesk text-[18px] font-bold">
                {editing.id ? compUsageBySponsor[editing.id] || 0 : 0} /{" "}
                {editing.bundleSessionN ? 4 : 2} used
              </p>
              <p className="font-space-mono text-[11px] text-black/60">
                Assign partner comps in Attendees screen.
              </p>
            </div>
          </div>

          {/* Multiple Contacts List */}
          <div className="mt-4 border-t border-black/15 pt-4">
            <p className="font-space-mono text-[12px] font-bold uppercase text-black">
              Additional Stakeholders & Contacts ({editing.contacts?.length || 0})
            </p>
            {editing.contacts && editing.contacts.length > 0 ? (
              <div className="mt-2 space-y-1.5">
                {editing.contacts.map((c, idx) => (
                  <div
                    key={`${c.email}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 border border-black/15 bg-[#f8f8f8] px-3 py-1.5 font-space-mono text-[12px]"
                  >
                    <span>
                      <strong>{c.name}</strong> ({c.role || "Contact"}) · {c.email}{" "}
                      {c.phone ? `· ${c.phone}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          contacts: editing.contacts?.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-red-700 underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-2 grid gap-2 sm:grid-cols-5">
              <input
                type="text"
                value={newContactDraft.name}
                onChange={(e) => setNewContactDraft({ ...newContactDraft, name: e.target.value })}
                placeholder="Name"
                className={ADMIN_INPUT}
              />
              <input
                type="text"
                value={newContactDraft.role || ""}
                onChange={(e) => setNewContactDraft({ ...newContactDraft, role: e.target.value })}
                placeholder="Role"
                className={ADMIN_INPUT}
              />
              <input
                type="email"
                value={newContactDraft.email}
                onChange={(e) => setNewContactDraft({ ...newContactDraft, email: e.target.value })}
                placeholder="Email"
                className={ADMIN_INPUT}
              />
              <input
                type="text"
                value={newContactDraft.phone || ""}
                onChange={(e) => setNewContactDraft({ ...newContactDraft, phone: e.target.value })}
                placeholder="Phone"
                className={ADMIN_INPUT}
              />
              <button
                type="button"
                disabled={!newContactDraft.name.trim() || !newContactDraft.email.trim()}
                onClick={() => {
                  setEditing({
                    ...editing,
                    contacts: [...(editing.contacts || []), newContactDraft],
                  });
                  setNewContactDraft({ name: "", role: "", email: "", phone: "", isPrimary: false });
                }}
                className={ADMIN_BTN_OUTLINE}
              >
                + Add Contact
              </button>
            </div>
          </div>

          {/* Stage Gate Action Bar */}
          {editing.id ? (
            <div className="mt-4 border border-black/20 bg-[#f8f8f8] p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                Pipeline Stage Gate Transition (Server Validated)
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  value={stageTarget}
                  onChange={(e) => setStageTarget(e.target.value as SponsorStage)}
                  className={`${ADMIN_INPUT} max-w-[210px]`}
                >
                  {[...ACTIVE_STAGES, ...ARCHIVED_STAGES].map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label}
                    </option>
                  ))}
                </select>
                {stageTarget === "declined" ? (
                  <input
                    type="text"
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    placeholder="Decline / pause reason..."
                    className={`${ADMIN_INPUT} max-w-[280px]`}
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => void runStageTransition()}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Apply Stage Gate
                </button>
                {editing.reservedUntil ? (
                  <StatusPill tone="amber">
                    Hold until {editing.reservedUntil.slice(0, 10)}
                  </StatusPill>
                ) : null}
              </div>
            </div>
          ) : null}
            </div>
          ) : null}

          {/* Confidential Deal & Invoicing Block (STRICTLY Owner & Finance ONLY) */}
          {drawerTab === "commercial" && canFinance ? (
            <div className="rounded-lg border border-[#6408cd]/25 bg-[#f4ebff]/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  Confidential Commercial, Invoicing & Payments (Owner & Finance Only)
                </p>
                {editing.id && sponsorFinance[editing.id] ? (
                  <button
                    type="button"
                    onClick={() => void downloadInvoice(editing as SponsorCrmRecord)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Download HTML Invoice
                  </button>
                ) : null}
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Billing Currency</span>
                  <select
                    value={finDraft.currency || "NGN"}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, currency: e.target.value as "NGN" | "USD" })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="NGN">NGN (₦)</option>
                    <option value="USD">USD ($ + FX)</option>
                  </select>
                </label>
                {finDraft.currency === "USD" ? (
                  <>
                    <label className="block">
                      <span className="font-space-mono text-[12px] uppercase">Agreed USD ($)</span>
                      <input
                        type="number"
                        value={finDraft.agreedAmountUsd ?? 0}
                        onChange={(e) => {
                          const usd = Number(e.target.value);
                          const fx = Number(finDraft.fxRate || 1600);
                          setFinDraft({
                            ...finDraft,
                            agreedAmountUsd: usd,
                            amountNgn: Math.round(usd * fx),
                          });
                        }}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[12px] uppercase">FX Rate (₦/$)</span>
                      <input
                        type="number"
                        value={finDraft.fxRate ?? 1600}
                        onChange={(e) => {
                          const fx = Number(e.target.value);
                          const usd = Number(finDraft.agreedAmountUsd || 0);
                          setFinDraft({
                            ...finDraft,
                            fxRate: fx,
                            amountNgn: Math.round(usd * fx),
                          });
                        }}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                  </>
                ) : null}
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Agreed Total (₦)</span>
                  <input
                    type="number"
                    value={finDraft.amountNgn ?? 0}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, amountNgn: Number(e.target.value) })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Discount (₦)</span>
                  <input
                    type="number"
                    value={finDraft.discountNgn ?? 0}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, discountNgn: Number(e.target.value) })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Deposit Received (₦)</span>
                  <input
                    type="number"
                    value={finDraft.depositNgn ?? 0}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, depositNgn: Number(e.target.value) })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Balance Due Date</span>
                  <input
                    type="date"
                    value={finDraft.balanceDueDate || "2027-08-10"}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, balanceDueDate: e.target.value })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Invoice Number</span>
                  <input
                    type="text"
                    value={finDraft.invoiceNumber || ""}
                    onChange={(e) =>
                      setFinDraft({ ...finDraft, invoiceNumber: e.target.value })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Invoice Status</span>
                  <select
                    value={finDraft.invoiceStatus || "draft"}
                    onChange={(e) =>
                      setFinDraft({
                        ...finDraft,
                        invoiceStatus: e.target.value as SponsorFinanceRecord["invoiceStatus"],
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="draft">Draft</option>
                    <option value="sent">Sent</option>
                    <option value="part_paid">Part Paid</option>
                    <option value="paid">Paid</option>
                    <option value="overdue">Overdue</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
              </div>

              {/* Log Payment Installment + Payment History */}
              {editing.id ? (
                <div className="mt-4 border-t border-[#6408cd]/25 pt-3">
                  <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                    Log Sponsor Deposit / Balance Payment
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-5">
                    <input
                      type="number"
                      value={payAmount || ""}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                      placeholder="Amount (₦)"
                      className={ADMIN_INPUT}
                    />
                    <input
                      type="text"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="Transfer / Paystack ref..."
                      className={ADMIN_INPUT}
                    />
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className={ADMIN_INPUT}
                    >
                      <option value="Bank transfer">Bank transfer</option>
                      <option value="Paystack invoice">Paystack invoice</option>
                      <option value="FX wire">FX wire</option>
                    </select>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className={ADMIN_INPUT}
                    />
                    <button
                      type="button"
                      disabled={payAmount <= 0 || !payRef.trim()}
                      onClick={() => void logPayment()}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Record Payment
                    </button>
                  </div>

                  {finDraft.payments && finDraft.payments.length > 0 ? (
                    <div className="mt-2 space-y-1 font-space-mono text-[11px] text-black/75">
                      {finDraft.payments.map((p) => (
                        <div key={p.id}>
                          • {p.date} — {naira(p.amountNgn)} ({p.method}) · ref {p.reference} · by{" "}
                          {p.recordedBy}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* 45-Day Cancellation Policy & Level 3 Cancel Contract */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#6408cd]/20 pt-3">
                    <div className="font-space-mono text-[11px] text-black/75">
                      45-day cancellation calculator ({daysUntilSummit}d before Sept 17 2027):{" "}
                      <strong>
                        {daysUntilSummit >= 45
                          ? `50% deposit refundable (${naira(Math.round((finDraft.depositNgn || 0) * 0.5))})`
                          : "Within 45 days — ₦0 refundable"}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm({
                          level: 3,
                          title: `Cancel Sponsor Contract: ${editing.company}`,
                          summary: `Moves ${editing.company} to Declined, clears Session ${editing.sessionN || "—"}, removes public badge, and computes refund (${daysUntilSummit >= 45 ? "50% of deposit" : "0% within 45d"}).`,
                          typedWord: "CANCEL",
                          requireReason: true,
                          confirmLabel: "Cancel Contract & Free Slot",
                          onConfirm: async (reason) => {
                            if (!editing.id) return;
                            const res = await admin.cancelSponsorServer(editing.id, reason);
                            if (res.ok) setEditing(null);
                          },
                        })
                      }
                      className={ADMIN_BTN_DANGER}
                    >
                      Cancel Contract
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 7-Item Checklist + Public Partner Mirror + Activity */}
          {drawerTab === "assets" ? (
            <div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-black/10 p-3">
                  <p className="font-space-grotesk text-[13px] font-semibold text-black">
                    7-Item Asset Checklist ({checklistDoneCount(editing.assetsChecklist)}/7)
                  </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {ASSET_ITEMS.map((item) => (
                  <label key={item.key} className="flex items-center gap-2 font-switzer text-[13px]">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.assetsChecklist?.[item.key])}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          assetsChecklist: {
                            ...(editing.assetsChecklist || {}),
                            [item.key]: e.target.checked,
                          },
                        })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="border border-black/15 p-3 space-y-2">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                Public Partner Mirror, Logo &amp; Marquee
              </p>
              <label className="flex items-center gap-2 font-switzer text-[13px]">
                <input
                  type="checkbox"
                  checked={editing.showPublic}
                  onChange={(e) => setEditing({ ...editing, showPublic: e.target.checked })}
                  className="size-4 accent-[#6408cd]"
                />
                Publish partner name &amp; logo on Homepage Marquee &amp; Programme
              </label>
              <input
                type="text"
                value={editing.publicName || ""}
                onChange={(e) => setEditing({ ...editing, publicName: e.target.value })}
                placeholder="Public display name"
                className={ADMIN_INPUT}
              />
              <input
                type="url"
                value={editing.publicLogoUrl || ""}
                onChange={(e) => setEditing({ ...editing, publicLogoUrl: e.target.value })}
                placeholder="HTTPS SVG/PNG or public Google Drive file link (shows in homepage marquee)"
                className={ADMIN_INPUT}
              />
              {resolveImageAssetUrl(editing.publicLogoUrl) ? (
                <div className="flex items-center gap-3 border border-black/15 bg-[#f6f6f6] px-3 py-2">
                  <img
                    src={resolveImageAssetUrl(editing.publicLogoUrl)}
                    alt={editing.publicName || editing.company}
                    referrerPolicy="no-referrer"
                    className="h-8 max-w-[120px] object-contain"
                  />
                  <span className="font-space-mono text-[11px] uppercase text-black/70">
                    Marquee Logo Preview
                  </span>
                </div>
              ) : null}
              <input
                type="text"
                value={editing.publicTagline || ""}
                onChange={(e) => setEditing({ ...editing, publicTagline: e.target.value })}
                placeholder="Short partner tagline (1 line)"
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          {/* Activity Timeline */}
          <div className="mt-4 border-t border-black/15 pt-4">
            <p className="font-space-mono text-[12px] font-bold uppercase text-black">
              CRM Activity Timeline
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={newActivityNote}
                onChange={(e) => setNewActivityNote(e.target.value)}
                placeholder="Log call, proposal follow-up, or note..."
                className={ADMIN_INPUT}
              />
              <button
                type="button"
                disabled={!newActivityNote.trim()}
                onClick={() => {
                  const entry = {
                    type: "note",
                    note: newActivityNote.trim(),
                    actor: summit.user?.email || "admin",
                    at: new Date().toISOString(),
                  };
                  setEditing({
                    ...editing,
                    activities: [entry, ...(editing.activities || [])].slice(0, 40),
                  });
                  setNewActivityNote("");
                }}
                className={ADMIN_BTN_OUTLINE}
              >
                Add Note
              </button>
            </div>
            {editing.activities && editing.activities.length > 0 ? (
              <div className="mt-2 max-h-36 overflow-auto space-y-1 rounded-md border border-black/10 bg-[#f8f8f8] p-2.5 font-space-mono text-[11px]">
                {editing.activities.map((a, idx) => (
                  <div key={`${a.at}-${idx}`}>
                    <span className="text-black/55">{a.at.slice(0, 16).replace("T", " ")}</span> ·{" "}
                    <strong>{a.actor}</strong>: {a.note}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
            </div>
          ) : null}

          {formErr ? (
            <p className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 font-switzer text-[13px] text-red-800">
              {formErr}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end gap-2 border-t border-black/10 pt-3">
            <button type="button" onClick={() => setEditing(null)} className={ADMIN_BTN_OUTLINE}>
              Cancel
            </button>
            {canEditPublic ? (
              <button type="button" onClick={() => void saveSponsor()} className={ADMIN_BTN_PRIMARY}>
                Save Sponsor Record
              </button>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* TAB 1: PIPELINE KANBAN */}
      {tab === "pipeline" ? (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            {ACTIVE_STAGES.map((stg) => {
              const items = sponsors.filter((s) => s.stage === stg.key);
              return (
                <div key={stg.key} className="rounded-lg border border-black/10 bg-[#f8f8f8] p-3">
                  <div className="mb-2.5 flex items-center justify-between border-b border-black/10 pb-2">
                    <span className="font-space-grotesk text-[13px] font-semibold text-black">
                      {stg.label}
                    </span>
                    <StatusPill tone="neutral">{items.length}</StatusPill>
                  </div>
                  <div className="space-y-2">
                    {items.map((sp) => {
                      const fin = sponsorFinance[sp.id];
                      const salesWarn = Boolean(sp.presenterRole && SALES_TITLE_RE.test(sp.presenterRole));
                      return (
                        <div key={sp.id} className="rounded-md border border-black/10 bg-white p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                          <p className="font-space-grotesk text-[14px] font-semibold text-black">
                            {sp.company}
                          </p>
                          <p className="font-switzer text-[12px] text-black/65">
                            {sp.contactName} · {sp.country}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {sp.sessionN ? (
                              <StatusPill tone="purple">
                                S{sp.sessionN}
                                {sp.bundleSessionN ? `+S${sp.bundleSessionN}` : ""}
                              </StatusPill>
                            ) : null}
                            {sp.reservedUntil && sp.stage !== "signed" && sp.stage !== "paid" ? (
                              <StatusPill tone="amber">Hold {sp.reservedUntil.slice(5, 10)}</StatusPill>
                            ) : null}
                            {salesWarn ? <StatusPill tone="amber">Sales Title</StatusPill> : null}
                            {canFinance && fin ? (
                              <StatusPill tone="green">{naira(fin.amountNgn)}</StatusPill>
                            ) : null}
                          </div>
                          {sp.nextAction ? (
                            <p className="mt-1.5 font-space-mono text-[10px] text-black/60">
                              Next: {sp.nextAction} {sp.nextDueDate ? `(${sp.nextDueDate})` : ""}
                            </p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openExisting(sp)}
                              className="font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                            >
                              Open Drawer
                            </button>
                            {canFinance && fin ? (
                              <button
                                type="button"
                                onClick={() => void downloadInvoice(sp)}
                                className="font-space-mono text-[11px] uppercase text-black underline"
                              >
                                Invoice
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    {items.length === 0 ? (
                      <p className="py-4 text-center font-space-mono text-[11px] text-black/45">Empty</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {showArchived ? (
            <div className="grid gap-3 md:grid-cols-2">
              {ARCHIVED_STAGES.map((stg) => {
                const items = sponsors.filter((s) => s.stage === stg.key);
                return (
                  <Card key={stg.key} title={`${stg.label} (${items.length})`} kicker="Archived">
                    {items.length === 0 ? (
                      <p className="font-space-mono text-[12px] text-black/50">None</p>
                    ) : (
                      <div className="space-y-2">
                        {items.map((sp) => (
                          <div
                            key={sp.id}
                            className="flex items-center justify-between border border-black/15 p-2.5"
                          >
                            <div>
                              <p className="font-space-grotesk text-[14px] font-bold">{sp.company}</p>
                              <p className="font-space-mono text-[11px] text-black/65">
                                {sp.declineReason || sp.notes || sp.contactName}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openExisting(sp)}
                              className={ADMIN_BTN_OUTLINE}
                            >
                              Inspect
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: SLOTS & 14-DAY RESERVATIONS */}
      {tab === "slots" ? (
        <div className="space-y-4">
          <Card
            title={`${dynamicSessionSlots.length} Session Slots Exclusivity Matrix`}
            kicker="Dynamic Programme Slots & Event Partners"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dynamicSessionSlots.map((n) => {
                const signedOwner = sponsors.find(
                  (s) =>
                    (s.sessionN === n || s.bundleSessionN === n) &&
                    (s.stage === "signed" || s.stage === "paid"),
                );
                const reservedOwner = sponsors.find(
                  (s) =>
                    (s.sessionN === n || s.bundleSessionN === n) &&
                    s.stage !== "signed" &&
                    s.stage !== "paid" &&
                    s.stage !== "declined" &&
                    s.reservedUntil &&
                    Date.parse(s.reservedUntil) > Date.now(),
                );
                const holder = signedOwner || reservedOwner;
                return (
                  <div
                    key={n}
                    className={`rounded-lg border p-4 ${
                      signedOwner
                        ? "border-[#6408cd]/35 bg-[#f4ebff]"
                        : reservedOwner
                          ? "border-amber-300 bg-amber-50"
                          : "border-black/10 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                        Session {n}
                      </p>
                      <StatusPill
                        tone={signedOwner ? "purple" : reservedOwner ? "amber" : "neutral"}
                      >
                        {signedOwner ? signedOwner.stage : reservedOwner ? "14d Hold" : "Open"}
                      </StatusPill>
                    </div>
                    <p className="mt-2 font-space-grotesk text-[16px] font-bold text-black">
                      {holder ? holder.company : "Open Slot"}
                    </p>
                    <p className="mt-1 font-space-mono text-[11px] text-black/65">
                      {signedOwner
                        ? `Partner: ${signedOwner.publicName || signedOwner.company} · ${checklistDoneCount(signedOwner.assetsChecklist)}/7 assets`
                        : reservedOwner
                          ? `Reserved until ${reservedOwner.reservedUntil?.slice(0, 10)} by ${reservedOwner.reservedBy || "owner"}`
                          : "Available for proposal or 14-day reservation"}
                    </p>
                    {holder ? (
                      <button
                        type="button"
                        onClick={() => openExisting(holder)}
                        className="mt-2 font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                      >
                        Open Sponsor Drawer
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {generalPartners.length > 0 ? (
              <div className="mt-4 border-t border-black/10 pt-3">
                <p className="mb-2 font-space-mono text-[11px] font-bold uppercase text-black/65">
                  General Event Partners (ALL Sessions)
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {generalPartners.map((gp) => (
                    <div key={gp.id} className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-space-grotesk text-[14px] font-bold">{gp.company}</span>
                        <StatusPill tone={gp.stage === "paid" || gp.stage === "signed" ? "purple" : "neutral"}>
                          {gp.stage}
                        </StatusPill>
                      </div>
                      <button
                        type="button"
                        onClick={() => openExisting(gp)}
                        className="mt-2 font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                      >
                        Open Sponsor Drawer
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>

          {isOwner ? (
            <Card title="Place 14-Day Slot Reservation (Owner Only)" kicker="Soft Hold">
              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  value={reserveSponsorId}
                  onChange={(e) => setReserveSponsorId(e.target.value)}
                  className={ADMIN_INPUT}
                >
                  <option value="">Select sponsor...</option>
                  {sponsors
                    .filter((s) => s.stage !== "declined")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.company} ({s.stage})
                      </option>
                    ))}
                </select>
                <select
                  value={reserveSlot}
                  onChange={(e) => setReserveSlot(e.target.value)}
                  className={ADMIN_INPUT}
                >
                  <option value="ALL">ALL (General Event Partner)</option>
                  {dynamicSessionSlots.map((n) => (
                    <option key={n} value={n}>
                      Session {n}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={reserveDays}
                  onChange={(e) => setReserveDays(Number(e.target.value))}
                  className={ADMIN_INPUT}
                />
                <button
                  type="button"
                  disabled={!reserveSponsorId}
                  onClick={() => void admin.reserveSponsorSlotServer(reserveSponsorId, reserveSlot, reserveDays)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Reserve Slot ({reserveDays}d)
                </button>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: COMPANIES TABLE */}
      {tab === "companies" ? (
        <Card title={`All Sponsor Companies (${filteredCompanies.length})`} kicker="CRM Directory">
          <div className="mb-3 flex flex-wrap gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, contact, country, session..."
              className={`${ADMIN_INPUT} max-w-sm`}
            />
          </div>
          {filteredCompanies.length === 0 ? (
            <EmptyState
              title="No matching sponsors"
              body="Add a sponsor lead or adjust your search query."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/20 text-black/65">
                    <th className="py-2 pr-3">Company</th>
                    <th className="py-2 pr-3">Primary Contact</th>
                    <th className="py-2 pr-3">Stage</th>
                    <th className="py-2 pr-3">Slot</th>
                    <th className="py-2 pr-3">Assets</th>
                    <th className="py-2 pr-3">Comps</th>
                    {canFinance ? <th className="py-2 pr-3">Agreed / Paid</th> : null}
                    <th className="py-2 pr-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCompanies.map((sp) => {
                    const fin = sponsorFinance[sp.id];
                    const cap = sp.bundleSessionN ? 4 : 2;
                    return (
                      <tr key={sp.id} className="border-b border-black/10 hover:bg-[#f8f8f8]">
                        <td className="py-2 pr-3">
                          <span className="font-space-grotesk text-[14px] font-bold">
                            {sp.company}
                          </span>
                          <span className="block text-[11px] text-black/60">{sp.country}</span>
                        </td>
                        <td className="py-2 pr-3">
                          <span>{sp.contactName}</span>
                          <span className="block text-[11px] text-black/60">{sp.email}</span>
                        </td>
                        <td className="py-2 pr-3">
                          <StatusPill
                            tone={
                              sp.stage === "paid"
                                ? "green"
                                : sp.stage === "signed"
                                  ? "purple"
                                  : sp.stage === "declined"
                                    ? "red"
                                    : "neutral"
                            }
                          >
                            {sp.stage}
                          </StatusPill>
                        </td>
                        <td className="py-2 pr-3">
                          {sp.sessionN ? `S${sp.sessionN}${sp.bundleSessionN ? `+S${sp.bundleSessionN}` : ""}` : "—"}
                        </td>
                        <td className="py-2 pr-3">{checklistDoneCount(sp.assetsChecklist)}/7</td>
                        <td className="py-2 pr-3">
                          {compUsageBySponsor[sp.id] || 0}/{cap}
                        </td>
                        {canFinance ? (
                          <td className="py-2 pr-3">
                            {fin ? `${naira(fin.amountNgn)} / ${naira(fin.depositNgn)}` : "—"}
                          </td>
                        ) : null}
                        <td className="py-2 pr-3">
                          <button
                            type="button"
                            onClick={() => openExisting(sp)}
                            className="uppercase text-[#6408cd] underline"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* TAB 4: ASSETS READINESS & 30-DAY SPONSOR UPLOAD LINKS */}
      {tab === "assets" ? (
        <div className="space-y-4">
          {pendingUploadEntries.length > 0 ? (
            <Card title="Pending Sponsor Portal Submissions" kicker="Review & Approve">
              <div className="space-y-3">
                {pendingUploadEntries.map(([sponsorId, u]) => {
                  const sp = sponsors.find((s) => s.id === sponsorId);
                  return (
                    <div key={sponsorId} className="border border-amber-600 bg-amber-50 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-space-grotesk text-[15px] font-bold">
                            {sp?.company || sponsorId} — Public Name: {u.publicName}
                          </p>
                          <p className="font-space-mono text-[11px] text-black/70">
                            Presenter: {u.presenterName} ({u.presenterRole}) · Submitted{" "}
                            {u.submittedAt.slice(0, 16)}
                          </p>
                          <p className="mt-1 font-switzer text-[13px]">{u.bio50}</p>
                          <p className="mt-1 font-space-mono text-[11px] text-black/75">
                            Outline: {u.demoOutline} · Deck: {u.demoDeckUrl || "—"} · Logo:{" "}
                            {u.publicLogoUrl || "—"}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={reviewNotes[sponsorId] || ""}
                            onChange={(e) =>
                              setReviewNotes((prev) => ({ ...prev, [sponsorId]: e.target.value }))
                            }
                            placeholder="Optional review note..."
                            className={`${ADMIN_INPUT} max-w-[200px]`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void admin.reviewSponsorAssetsServer(
                                sponsorId,
                                "approved",
                                reviewNotes[sponsorId],
                              )
                            }
                            className={ADMIN_BTN_PRIMARY}
                          >
                            Approve & Apply
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void admin.reviewSponsorAssetsServer(
                                sponsorId,
                                "rejected",
                                reviewNotes[sponsorId] || "Needs revision",
                              )
                            }
                            className={ADMIN_BTN_OUTLINE}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          <Card title="Sponsor Asset Readiness & 30-Day Upload Links" kicker="Cross-Partner Matrix">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/20 text-black/65">
                    <th className="py-2 pr-3">Sponsor</th>
                    {ASSET_ITEMS.map((i) => (
                      <th key={i.key} className="py-2 pr-2">
                        {i.label.split(" ")[0]}
                      </th>
                    ))}
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">30-Day Upload Link</th>
                  </tr>
                </thead>
                <tbody>
                  {sponsors
                    .filter((s) => s.stage !== "declined")
                    .map((sp) => {
                      const link = uploadLinks[sp.id];
                      return (
                        <tr key={sp.id} className="border-b border-black/10">
                          <td className="py-2 pr-3">
                            <span className="font-space-grotesk text-[14px] font-bold">
                              {sp.company}
                            </span>
                            <span className="block text-[11px] text-black/60">
                              {sp.sessionN ? `S${sp.sessionN}` : sp.stage}
                            </span>
                          </td>
                          {ASSET_ITEMS.map((i) => (
                            <td key={i.key} className="py-2 pr-2">
                              {sp.assetsChecklist?.[i.key] ? (
                                <span className="font-bold text-emerald-700">✓</span>
                              ) : (
                                <span className="text-black/35">—</span>
                              )}
                            </td>
                          ))}
                          <td className="py-2 pr-3">
                            <StatusPill
                              tone={
                                sp.assets?.reviewStatus === "approved"
                                  ? "green"
                                  : sp.assets?.reviewStatus === "rejected"
                                    ? "red"
                                    : "neutral"
                              }
                            >
                              {sp.assets?.reviewStatus || `${checklistDoneCount(sp.assetsChecklist)}/7`}
                            </StatusPill>
                          </td>
                          <td className="py-2 pr-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleGenerateUploadLink(sp.id, false)}
                                className={ADMIN_BTN_OUTLINE}
                              >
                                {link ? "Copy New Link" : "Create Link"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleGenerateUploadLink(sp.id, true)}
                                className="font-space-mono text-[11px] uppercase text-red-700 underline"
                              >
                                Revoke
                              </button>
                              {link ? (
                                <span className="block text-[10px] text-emerald-800">
                                  Expires {link.expiresAt.slice(0, 10)}
                                </span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
