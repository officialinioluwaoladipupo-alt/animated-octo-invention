import { useMemo, useState } from "react";
import { PRIMARY_ADMIN_EMAIL } from "../../config";
import { useSummit } from "../../store";
import { POLL_QUESTION_BANK } from "../defaults";
import { can, formatWatTimestamp, ROLE_LABELS } from "../rbac";
import { useAdminConsole } from "../store";
import type { AdminRoleName, PollAggregateRecord } from "../types";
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

function normalizeStudioName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\b(ltd|limited|llc|inc|architects|studio|associates)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function StudiosLeadsScreen() {
  const admin = useAdminConsole();
  const { attendees, studios, inquiries, referralsList } = admin;
  const [tab, setTab] = useState<"studios" | "leads" | "referrals">("studios");
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  // Auto-group studios by normalized org name from attendees
  const groupedStudios = useMemo(() => {
    const map = new Map<
      string,
      { norm: string; displayName: string; country: string; count: number; emails: string[] }
    >();
    attendees.forEach((a) => {
      if (!a.organization?.trim() || a.anonymised) return;
      const norm = normalizeStudioName(a.organization);
      if (!norm) return;
      const existing = map.get(norm);
      if (existing) {
        existing.count += 1;
        existing.emails.push(a.email);
      } else {
        map.set(norm, {
          norm,
          displayName: a.organization.trim(),
          country: a.city || "Nigeria",
          count: 1,
          emails: [a.email],
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [attendees]);

  const refLeaderboard = useMemo(() => {
    const counts = new Map<string, number>();
    referralsList.forEach((r) => counts.set(r.referrerUid, (counts.get(r.referrerUid) || 0) + 1));
    return Array.from(counts.entries())
      .map(([uid, count]) => {
        const reg = attendees.find((a) => a.uid === uid);
        return { uid, count, email: reg?.email || uid, org: reg?.organization || "—", code: reg?.referralCode || "—" };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 30);
  }, [attendees, referralsList]);

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Community"
        title="Studios, Country Leads & Referrals"
        subtitle="Studios with >=3 attendees show 'Ready to approve'. Approving publishes to the Participating Studios wall."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["studios", `Studios (${groupedStudios.length})`],
                ["leads", `Applications (${inquiries.length})`],
                ["referrals", `Leaderboard (${refLeaderboard.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={tab === k ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      />

      {tab === "studios" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Auto-Grouped Organizations" kicker="From Registered Attendees">
            <div className="space-y-2.5">
              {groupedStudios.map((grp) => {
                const alreadyPublished = studios.some(
                  (s) => normalizeStudioName(s.name) === grp.norm && s.approved,
                );
                return (
                  <div
                    key={grp.norm}
                    className="flex items-center justify-between gap-3 border border-black/15 p-3"
                  >
                    <div>
                      <p className="font-space-grotesk text-[15px] font-bold">{grp.displayName}</p>
                      <p className="font-space-mono text-[12px] text-black/65">
                        {grp.country} · {grp.count} seat(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {grp.count >= 3 && !alreadyPublished ? (
                        <StatusPill tone="green">Ready to approve</StatusPill>
                      ) : null}
                      {alreadyPublished ? (
                        <StatusPill tone="purple">Live on wall</StatusPill>
                      ) : grp.count >= 3 ? (
                        <button
                          type="button"
                          onClick={() =>
                            admin.saveStudioAudited({
                              id: `st_${grp.norm}`,
                              name: grp.displayName,
                              city: grp.country,
                              country: grp.country,
                              seatCount: grp.count,
                              approved: true,
                            })
                          }
                          className={ADMIN_BTN_PRIMARY}
                        >
                          Publish to Wall
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {groupedStudios.length === 0 ? (
                <p className="font-switzer text-[14px] text-black/65">No studio affiliations recorded yet.</p>
              ) : null}
            </div>
          </Card>

          <Card title="Published Studios Wall" kicker={`${studios.length} Entries`}>
            <div className="space-y-2">
              {studios.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between border border-black/15 px-3 py-2"
                >
                  <div>
                    <p className="font-space-grotesk text-[14px] font-bold">{st.name}</p>
                    <p className="font-space-mono text-[12px] text-black/65">
                      {st.city}, {st.country} · {st.seatCount} passes
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => admin.saveStudioAudited({ ...st, approved: !st.approved })}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    {st.approved ? "Hide" : "Approve"}
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "leads" ? (
        <Card title="Studio Group, Country Lead & Partner Applications" kicker="Inquiries Inbox">
          {inquiries.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/65">No applications submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {inquiries.map((inq) => (
                <div key={inq.id} className="border border-black/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                      {inq.kind.replace("_", " ")} · {inq.organization} ({inq.country})
                    </span>
                    <StatusPill tone={inq.status === "approved" ? "green" : "amber"}>
                      {inq.status}
                    </StatusPill>
                  </div>
                  <p className="mt-1 font-space-mono text-[12px] text-black/75">
                    {inq.name} · {inq.email}
                  </p>
                  <p className="mt-2 font-switzer text-[14px] text-black/85">{inq.message}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={noteById[inq.id] ?? inq.adminNote ?? ""}
                      onChange={(e) => setNoteById((p) => ({ ...p, [inq.id]: e.target.value }))}
                      placeholder="Reviewer note..."
                      className={`${ADMIN_INPUT} max-w-[260px]`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        admin.updateInquiryAdminAudited(
                          inq.id,
                          "approved",
                          noteById[inq.id] ?? "Approved",
                          inq.kind === "studio"
                            ? {
                                id: `st_${normalizeStudioName(inq.organization)}`,
                                name: inq.organization,
                                city: inq.country,
                                country: inq.country,
                                seatCount: Math.max(3, inq.seatCount || 3),
                                approved: true,
                              }
                            : undefined,
                        )
                      }
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        admin.updateInquiryAdminAudited(
                          inq.id,
                          "declined",
                          noteById[inq.id] ?? "Declined",
                        )
                      }
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {tab === "referrals" ? (
        <Card title="Referral Leaderboard" kicker="Top 30 Advocates">
          {refLeaderboard.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/65">No confirmed referrals yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/20 text-black/65">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Organization</th>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Referrals</th>
                  </tr>
                </thead>
                <tbody>
                  {refLeaderboard.map((r, idx) => (
                    <tr key={r.uid} className="border-b border-black/10">
                      <td className="py-2 pr-3 font-bold">{idx + 1}</td>
                      <td className="py-2 pr-3">{r.email}</td>
                      <td className="py-2 pr-3">{r.org}</td>
                      <td className="py-2 pr-3">{r.code}</td>
                      <td className="py-2 pr-3 font-bold text-[#6408cd]">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}

export function PollsScreen() {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { polls } = admin;
  const [title, setTitle] = useState("");
  const [sessionN, setSessionN] = useState("01");
  const [bankKey, setBankKey] = useState(POLL_QUESTION_BANK[0].key);
  const [rawCsv, setRawCsv] = useState("Option,Votes\nAutodesk Revit + AI,42\nBlenderBIM / FreeCAD,28\nRhino + Grasshopper,19");
  const [findings, setFindings] = useState("");
  const [parseWarn, setParseWarn] = useState("");

  function parseAndSavePoll() {
    const lines = rawCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setParseWarn("Paste at least one header line and one option/vote row.");
      return;
    }
    const options: string[] = [];
    const counts: Record<string, number> = {};
    let total = 0;
    const unmatched: string[] = [];

    lines.slice(1).forEach((line) => {
      const parts = line.split(",");
      if (parts.length < 2) {
        unmatched.push(line);
        return;
      }
      const opt = parts[0].trim().replace(/^"|"$/g, "");
      const num = Number(parts[1].trim());
      if (!opt || Number.isNaN(num)) {
        unmatched.push(line);
        return;
      }
      options.push(opt);
      counts[opt] = num;
      total += num;
    });

    if (options.length === 0) {
      setParseWarn("Could not parse valid Option,Votes columns.");
      return;
    }
    setParseWarn(
      unmatched.length > 0 ? `${unmatched.length} malformed row(s) flagged and skipped.` : "",
    );
    void admin.savePoll({
      title: title.trim() || POLL_QUESTION_BANK.find((b) => b.key === bankKey)?.label || "Live Poll",
      sessionN,
      questionBankKey: bankKey,
      responsesCount: total,
      options,
      counts,
      headlineFindings: findings,
      uploadedBy: summit.user?.email || "admin",
    });
    setTitle("");
    setFindings("");
  }

  async function exportPollsCsv() {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const rows = polls.flatMap((p) =>
      p.options.map((opt) => ({
        sessionN: p.sessionN,
        title: p.title,
        option: opt,
        votes: p.counts[opt] || 0,
      })),
    );
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dataset: "polls", rows }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ctrlbuild-polls-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // State of African AEC Tech"
        title="Polls & Post-Summit Report Data"
        subtitle="Upload Zoom poll CSV outputs, map to the research question bank, and export charts/tables."
        actions={
          <button type="button" onClick={exportPollsCsv} className={ADMIN_BTN_PRIMARY}>
            Export Poll Tables CSV
          </button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Import Zoom Poll CSV" kicker="Aggregator">
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={sessionN}
                onChange={(e) => setSessionN(e.target.value)}
                className={ADMIN_INPUT}
              >
                {["01", "02", "03", "04", "05", "06"].map((n) => (
                  <option key={n} value={n}>
                    Session {n}
                  </option>
                ))}
              </select>
              <select
                value={bankKey}
                onChange={(e) => setBankKey(e.target.value)}
                className={ADMIN_INPUT}
              >
                {POLL_QUESTION_BANK.map((q) => (
                  <option key={q.key} value={q.key}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Question title (optional override)..."
              className={ADMIN_INPUT}
            />
            <textarea
              rows={5}
              value={rawCsv}
              onChange={(e) => setRawCsv(e.target.value)}
              className={ADMIN_INPUT}
            />
            <textarea
              rows={2}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              placeholder="Headline findings note for report editors..."
              className={ADMIN_INPUT}
            />
            {parseWarn ? (
              <p className="font-space-mono text-[12px] text-amber-800">{parseWarn}</p>
            ) : null}
            <button type="button" onClick={parseAndSavePoll} className={ADMIN_BTN_PRIMARY}>
              Parse & Save Poll Results
            </button>
          </div>
        </Card>

        <Card title="Mapped Poll Results" kicker={`${polls.length} Datasets`}>
          {polls.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/65">No poll data uploaded yet.</p>
          ) : (
            <div className="space-y-4">
              {polls.map((p: PollAggregateRecord) => (
                <div key={p.id} className="border border-black/20 p-3">
                  <div className="flex justify-between font-space-mono text-[12px]">
                    <span className="font-bold text-[#6408cd]">Session {p.sessionN}</span>
                    <span>{p.responsesCount} votes</span>
                  </div>
                  <p className="mt-1 font-space-grotesk text-[15px] font-bold">{p.title}</p>
                  <div className="mt-2 space-y-1.5">
                    {p.options.map((opt) => {
                      const v = p.counts[opt] || 0;
                      const pct = p.responsesCount ? Math.round((v / p.responsesCount) * 100) : 0;
                      return (
                        <div key={opt}>
                          <div className="flex justify-between font-space-mono text-[11px]">
                            <span>{opt}</span>
                            <span>
                              {v} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-0.5 h-2 bg-black/10">
                            <div className="h-full bg-[#6408cd]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {p.headlineFindings ? (
                    <p className="mt-2 border-t border-black/10 pt-2 font-switzer text-[13px] text-black/75">
                      {p.headlineFindings}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function SettingsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, adminUsers, serverHealth } = admin;
  const [newUid, setNewUid] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<AdminRoleName>("editor");
  const [twoFa, setTwoFa] = useState(true);

  const [buildDayDate, setBuildDayDate] = useState(config.buildDayDate);
  const [summitDate, setSummitDate] = useState(config.summitDate);
  const [refundCutoff, setRefundCutoff] = useState(config.refundCutoff);
  const [transferCutoff, setTransferCutoff] = useState(config.transferCutoff || "10 September 2027");
  const [contactEmail, setContactEmail] = useState(config.contactEmail);
  const [allowlistNote, setAllowlistNote] = useState(config.allowlistNote || "");

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Governance"
        title="Settings, Roles & Integrations"
        subtitle="Owner-only security controls. Role assignments and revocations require 30-min Google re-authentication."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Role Assignments */}
        <Card title="Admin Team & RBAC Roles" kicker="adminUsers">
          <div className="space-y-2 border-b border-black/15 pb-3">
            <div className="flex items-center justify-between border border-[#6408cd] bg-[#f4ebff] px-3 py-2">
              <div>
                <p className="font-space-mono text-[12px] font-bold">{PRIMARY_ADMIN_EMAIL}</p>
                <p className="font-space-mono text-[11px] uppercase text-[#6408cd]">
                  Primary Owner · Protected
                </p>
              </div>
              <StatusPill tone="purple">OWNER</StatusPill>
            </div>

            {adminUsers.map((u) => (
              <div
                key={u.uid}
                className="flex items-center justify-between border border-black/15 px-3 py-2"
              >
                <div>
                  <p className="font-space-mono text-[12px] font-bold">{u.email}</p>
                  <p className="font-space-mono text-[11px] uppercase text-black/65">
                    {ROLE_LABELS[u.role === "admin" ? "owner" : u.role] || u.role} · UID {u.uid.slice(0, 8)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      level: 3,
                      title: `Revoke Admin Access for ${u.email}?`,
                      summary: "Immediately revokes console & Firestore write access.",
                      typedWord: "REVOKE",
                      onConfirm: async () => {
                        await admin.removeAdminUser(u.uid);
                      },
                    })
                  }
                  className={ADMIN_BTN_DANGER}
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-2.5">
            <p className="font-space-mono text-[12px] font-bold uppercase text-black/75">
              Grant Role
            </p>
            <input
              type="text"
              value={newUid}
              onChange={(e) => setNewUid(e.target.value)}
              placeholder="Firebase Auth UID..."
              className={ADMIN_INPUT}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Google Email..."
                className={ADMIN_INPUT}
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name..."
                className={ADMIN_INPUT}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRoleName)}
                className={`${ADMIN_INPUT} max-w-[200px]`}
              >
                <option value="editor">Editor (CMS & Programme)</option>
                <option value="ops">Ops (Live, Links, Attendees)</option>
                <option value="finance">Finance (Orders & Sponsor ₦)</option>
                <option value="support">Support (Lookup & Resend)</option>
                <option value="owner">Owner (Full Access)</option>
              </select>
              <label className="flex items-center gap-2 font-switzer text-[13px]">
                <input
                  type="checkbox"
                  checked={twoFa}
                  onChange={(e) => setTwoFa(e.target.checked)}
                  className="size-4 accent-[#6408cd]"
                />
                Require Google 2FA
              </label>
            </div>
            <button
              type="button"
              disabled={!newUid.trim() || !newEmail.trim()}
              onClick={async () => {
                const ok = await admin.saveAdminUser(newUid, newEmail, newName, newRole, twoFa);
                if (ok) {
                  setNewUid("");
                  setNewEmail("");
                  setNewName("");
                }
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              Assign Admin Role
            </button>
          </div>
        </Card>

        {/* Dates, Cutoffs & Integrations */}
        <Card title="Summit Dates, Cutoffs & Integrations" kicker="Global Config">
          <div className="space-y-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Build Day Date</span>
              <input
                type="text"
                value={buildDayDate}
                onChange={(e) => setBuildDayDate(e.target.value)}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Main Summit Date</span>
              <input
                type="text"
                value={summitDate}
                onChange={(e) => setSummitDate(e.target.value)}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="font-space-mono text-[12px] uppercase">Refund Cutoff</span>
                <input
                  type="text"
                  value={refundCutoff}
                  onChange={(e) => setRefundCutoff(e.target.value)}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
              <label className="block">
                <span className="font-space-mono text-[12px] uppercase">Ticket Transfer Cutoff</span>
                <input
                  type="text"
                  value={transferCutoff}
                  onChange={(e) => setTransferCutoff(e.target.value)}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
            </div>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Support Contact Email</span>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">IP / Security Allowlist Note</span>
              <input
                type="text"
                value={allowlistNote}
                onChange={(e) => setAllowlistNote(e.target.value)}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>

            <div className="border border-black/15 bg-[#f8f8f8] p-3 font-space-mono text-[12px]">
              <div className="flex items-center justify-between">
                <span>
                  Paystack: {serverHealth?.paystackConfigured ? "Connected" : "Sandbox"} · Email:{" "}
                  {serverHealth?.emailProviderConfigured ? "Resend Active" : "Server Queue"}
                </span>
                <button
                  type="button"
                  onClick={() => admin.refreshHealth()}
                  className="text-[#6408cd] underline"
                >
                  Test Connection
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                admin.updateSummitConfigAudited(
                  { buildDayDate, summitDate, refundCutoff, transferCutoff, contactEmail, allowlistNote },
                  "update_settings",
                  "Updated summit dates, cutoffs, and governance note",
                )
              }
              className={ADMIN_BTN_PRIMARY}
            >
              Save Settings
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function AuditLogScreen() {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { auditLogs, role } = admin;
  const [filterAction, setFilterAction] = useState("");
  const [filterActor, setFilterActor] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const visible = auditLogs.filter((l) => {
    if (filterAction && !l.action.toLowerCase().includes(filterAction.toLowerCase())) return false;
    if (filterActor && !l.actorEmail.toLowerCase().includes(filterActor.toLowerCase())) return false;
    return true;
  });

  const activeLog = visible.find((l) => l.id === selected);

  async function exportAuditCsv() {
    const ok = await admin.requireRecentAuth();
    if (!ok) return;
    const token = await summit.getIdToken();
    if (!token) return;
    const rows = visible.map((l) => ({
      ...l,
      createdAtIso: formatWatTimestamp(l.createdAt),
    }));
    const res = await fetch("/api/admin/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dataset: "audit", rows }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ctrlbuild-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Compliance"
        title={`Immutable Audit Log (${visible.length})`}
        subtitle="Append-only record of admin mutations. Firestore rules strictly prohibit updates or deletes."
        actions={
          can(role, "audit_all") ? (
            <button type="button" onClick={exportAuditCsv} className={ADMIN_BTN_PRIMARY}>
              Export Audit CSV
            </button>
          ) : null
        }
      />

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <input
            type="search"
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            placeholder="Filter by action..."
            className={ADMIN_INPUT}
          />
          <input
            type="search"
            value={filterActor}
            onChange={(e) => setFilterActor(e.target.value)}
            placeholder="Filter by actor email..."
            className={ADMIN_INPUT}
          />
        </div>

        {activeLog ? (
          <div className="mb-4 border-2 border-[#6408cd] bg-[#f4ebff]/40 p-4">
            <div className="flex justify-between">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                {activeLog.action} · {activeLog.targetCollection}/{activeLog.targetId}
              </p>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="font-space-mono text-[12px] underline"
              >
                Close Diff
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <pre className="max-h-40 overflow-auto border border-black/20 bg-white p-2 font-space-mono text-[11px]">
                Before: {activeLog.beforeJson || "—"}
              </pre>
              <pre className="max-h-40 overflow-auto border border-black/20 bg-white p-2 font-space-mono text-[11px]">
                After: {activeLog.afterJson || "—"}
              </pre>
            </div>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-space-mono text-[12px]">
            <thead>
              <tr className="border-b border-black/20 text-black/65">
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Actor & Role</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2 pr-3">Reason</th>
                <th className="py-2 pr-3">Diff</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((l) => (
                <tr key={l.id} className="border-b border-black/10">
                  <td className="py-2 pr-3 whitespace-nowrap">{formatWatTimestamp(l.createdAt)}</td>
                  <td className="py-2 pr-3">
                    {l.actorEmail} <span className="text-[#6408cd]">({l.actorRole})</span>
                  </td>
                  <td className="py-2 pr-3 font-bold">{l.action}</td>
                  <td className="py-2 pr-3">
                    {l.targetCollection}/{l.targetId}
                  </td>
                  <td className="py-2 pr-3 font-switzer text-[13px]">{l.reason}</td>
                  <td className="py-2 pr-3">
                    <button
                      type="button"
                      onClick={() => setSelected(l.id)}
                      className="text-[#6408cd] underline"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
