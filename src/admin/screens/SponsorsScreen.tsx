import { useState } from "react";
import { naira } from "../../config";
import { useSummit } from "../../store";
import { can } from "../rbac";
import { useAdminConsole } from "../store";
import type { SponsorCrmRecord, SponsorFinanceRecord, SponsorStage } from "../types";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
} from "../components/AdminUi";

const STAGES: { key: SponsorStage; label: string }[] = [
  { key: "prospect", label: "Prospect" },
  { key: "contacted", label: "Contacted" },
  { key: "call_booked", label: "Call Booked" },
  { key: "proposal_sent", label: "Proposal Sent" },
  { key: "signed", label: "Signed" },
  { key: "paid", label: "Paid" },
];

export function SponsorsScreen() {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { sponsors, sponsorFinance, role } = admin;
  const canFinance = can(role, "sponsors_finance");
  const canEditPublic = can(role, "sponsors_public");

  const [editing, setEditing] = useState<(Omit<SponsorCrmRecord, "id"> & { id?: string }) | null>(null);
  const [finDraft, setFinDraft] = useState<Partial<SponsorFinanceRecord>>({});
  const [formErr, setFormErr] = useState("");

  function openNew() {
    setFormErr("");
    setEditing({
      company: "",
      contactName: "",
      email: "",
      phone: "",
      country: "Nigeria",
      notes: "",
      stage: "prospect",
      sessionN: "",
      agreementStatus: "draft",
      paymentStatus: "unpaid",
      assetsChecklist: {},
      publicName: "",
      publicLogoUrl: "",
      publicTagline: "",
      showPublic: false,
      nextAction: "",
      nextDueDate: "",
    });
    setFinDraft({
      amountNgn: 0,
      depositNgn: 0,
      balanceDueDate: "2027-08-10",
      invoiceNumber: `CTRL-2027-SP${String(sponsors.length + 1).padStart(2, "0")}`,
      paymentRef: "",
    });
  }

  function openExisting(sp: SponsorCrmRecord) {
    setFormErr("");
    setEditing({ ...sp });
    const f = sponsorFinance[sp.id];
    setFinDraft(
      f || {
        amountNgn: 0,
        depositNgn: 0,
        balanceDueDate: "2027-08-10",
        invoiceNumber: `CTRL-2027-SP01`,
        paymentRef: "",
      },
    );
  }

  async function saveSponsor() {
    if (!editing) return;
    if (!editing.company.trim() || !editing.contactName.trim() || !editing.email.trim()) {
      setFormErr("Company, Contact Name, and Email are required.");
      return;
    }
    if ((editing.stage === "signed" || editing.stage === "paid") && !editing.sessionN) {
      setFormErr("Assign a Session slot (01–06) before moving to Signed or Paid.");
      return;
    }
    if (
      editing.stage === "paid" &&
      canFinance &&
      (!(finDraft.amountNgn && finDraft.amountNgn > 0) || !finDraft.paymentRef?.trim())
    ) {
      setFormErr("Agreed amount and Payment reference are required before marking Paid.");
      return;
    }

    setFormErr("");
    const ok = await admin.saveSponsorAudited(
      editing,
      canFinance ? finDraft : undefined,
      `Saved sponsor ${editing.company} (${editing.stage})`,
    );
    if (ok) setEditing(null);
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

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Partnerships"
        title="Founding Session Partners & Pipeline"
        subtitle="6 exclusive session slots. Commercial totals and invoice references are strictly restricted to Owner & Finance."
        actions={
          canEditPublic ? (
            <button type="button" onClick={openNew} className={ADMIN_BTN_PRIMARY}>
              + Add Sponsor Lead
            </button>
          ) : null
        }
      />

      {/* 6-Slot Occupancy Grid */}
      <Card title="6 Founding Session Slots Occupancy" kicker="Exclusivity Matrix">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {["01", "02", "03", "04", "05", "06"].map((n) => {
            const ownerSponsor = sponsors.find(
              (s) => s.sessionN === n && (s.stage === "signed" || s.stage === "paid" || s.showPublic),
            );
            return (
              <div
                key={n}
                className={`border p-3 ${
                  ownerSponsor ? "border-[#6408cd] bg-[#f4ebff]" : "border-black/20 bg-white"
                }`}
              >
                <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  Session {n}
                </p>
                <p className="mt-1 font-space-grotesk text-[14px] font-bold text-black">
                  {ownerSponsor ? ownerSponsor.company : "Open Slot"}
                </p>
                <p className="mt-0.5 font-space-mono text-[11px] uppercase text-black/65">
                  {ownerSponsor ? ownerSponsor.stage : "Available"}
                </p>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Editor Modal / Panel */}
      {editing ? (
        <Card
          title={editing.id ? `Sponsor: ${editing.company}` : "New Sponsor Record"}
          kicker="Sponsor Details & Checklist"
          right={
            <button type="button" onClick={() => setEditing(null)} className={ADMIN_BTN_OUTLINE}>
              Close
            </button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Company</span>
              <input
                type="text"
                value={editing.company}
                onChange={(e) => setEditing({ ...editing, company: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Contact Person</span>
              <input
                type="text"
                value={editing.contactName}
                onChange={(e) => setEditing({ ...editing, contactName: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Email</span>
              <input
                type="email"
                value={editing.email}
                onChange={(e) => setEditing({ ...editing, email: e.target.value })}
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
              <span className="font-space-mono text-[12px] uppercase">Pipeline Stage</span>
              <select
                value={editing.stage}
                onChange={(e) => setEditing({ ...editing, stage: e.target.value as SponsorStage })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                {STAGES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Assigned Session (01–06)</span>
              <select
                value={editing.sessionN || ""}
                onChange={(e) => setEditing({ ...editing, sessionN: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              >
                <option value="">Unassigned</option>
                {["01", "02", "03", "04", "05", "06"].map((n) => (
                  <option key={n} value={n}>
                    Session {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Commercial Fields (STRICTLY Owner & Finance) */}
          {canFinance ? (
            <div className="mt-4 border border-[#6408cd]/40 bg-[#f4ebff]/50 p-4">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Confidential Commercial & Invoicing (Owner & Finance Only)
              </p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Agreed Amount (₦)</span>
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
                  <span className="font-space-mono text-[12px] uppercase">Invoice Number</span>
                  <input
                    type="text"
                    value={finDraft.invoiceNumber || ""}
                    onChange={(e) => setFinDraft({ ...finDraft, invoiceNumber: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Payment Ref</span>
                  <input
                    type="text"
                    value={finDraft.paymentRef || ""}
                    onChange={(e) => setFinDraft({ ...finDraft, paymentRef: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>
            </div>
          ) : null}

          {/* 7-Item Sponsor Asset Checklist & Public Mirror */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="border border-black/15 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                7-Item Asset Checklist
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(
                  [
                    ["logo", "Logo (SVG/PNG)"],
                    ["bio50", "50-word bio"],
                    ["demoOutline", "10-min outline"],
                    ["demoDeck", "Demo video/deck"],
                    ["presenterName", "Presenter name"],
                    ["presenterRole", "Presenter title"],
                    ["compPasses", "Comp passes sent"],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 font-switzer text-[13px]">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.assetsChecklist?.[k])}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          assetsChecklist: {
                            ...(editing.assetsChecklist || {}),
                            [k]: e.target.checked,
                          },
                        })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    {lbl}
                  </label>
                ))}
              </div>
            </div>

            <div className="border border-black/15 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                Public Partner Mirror
              </p>
              <label className="mt-2 flex items-center gap-2 font-switzer text-[13px]">
                <input
                  type="checkbox"
                  checked={editing.showPublic}
                  onChange={(e) => setEditing({ ...editing, showPublic: e.target.checked })}
                  className="size-4 accent-[#6408cd]"
                />
                Publish partner badge on Programme session card
              </label>
              <input
                type="text"
                value={editing.publicName || ""}
                onChange={(e) => setEditing({ ...editing, publicName: e.target.value })}
                placeholder="Public display name"
                className={`${ADMIN_INPUT} mt-2`}
              />
            </div>
          </div>

          {formErr ? (
            <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 font-space-mono text-[12px] text-red-800">
              {formErr}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={saveSponsor} className={ADMIN_BTN_PRIMARY}>
              Save Sponsor Record
            </button>
          </div>
        </Card>
      ) : null}

      {/* 6-Column Kanban Pipeline */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        {STAGES.map((stg) => {
          const items = sponsors.filter((s) => s.stage === stg.key);
          return (
            <div key={stg.key} className="border border-[#383838] bg-[#f8f8f8] p-3">
              <div className="mb-2 flex items-center justify-between border-b border-black/15 pb-1.5">
                <span className="font-space-mono text-[12px] font-bold uppercase text-black">
                  {stg.label}
                </span>
                <StatusPill tone="neutral">{items.length}</StatusPill>
              </div>
              <div className="space-y-2">
                {items.map((sp) => {
                  const fin = sponsorFinance[sp.id];
                  return (
                    <div key={sp.id} className="border border-black/25 bg-white p-2.5">
                      <p className="font-space-grotesk text-[14px] font-bold text-black">
                        {sp.company}
                      </p>
                      <p className="font-switzer text-[12px] text-black/70">
                        {sp.contactName} · {sp.country}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {sp.sessionN ? (
                          <StatusPill tone="purple">S{sp.sessionN}</StatusPill>
                        ) : null}
                        {canFinance && fin ? (
                          <StatusPill tone="green">{naira(fin.amountNgn)}</StatusPill>
                        ) : null}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => openExisting(sp)}
                          className="font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                        >
                          Edit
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
    </div>
  );
}
