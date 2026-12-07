import { useEffect, useMemo, useState } from "react";
import {
  formatCutoffFromIso,
  formatIsoDateToDisplay,
  formatSummitDateLine,
  formatSummitRangeFromIsos,
  isoDateFromUtc,
  parseSummitDateRange,
  SEAT_CAPS,
} from "../../config";
import { resolveImageAssetUrl } from "../../lib/media";
import { POLL_QUESTION_BANK } from "../defaults";
import {
  can,
  formatWatTimestamp,
  maskEmail,
  normalizeStudioName,
  ROLE_LABELS,
} from "../rbac";
import { useAdminConsole } from "../store";
import type {
  AdminRoleName,
  AuditLogRecord,
  CountryLeadNomination,
  CountryLeadRecord,
  DataRequestRecord,
  PayoutSettingsRecord,
  PollAggregateRecord,
} from "../types";
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  ADMIN_TEXTAREA,
  Card,
  SectionHeader,
  StatusPill,
  TabBar,
  type ConfirmSpec,
} from "../components/AdminUi";

function csvCell(v: unknown): string {
  const s = String(v ?? "").replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function downloadBlob(content: string | Blob, filename: string, mime = "text/csv;charset=utf-8") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// SCREEN 11: STUDIOS & COUNTRY LEADS
// ============================================================================
const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "proton.me",
]);

export function StudiosLeadsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { role, attendees, studios, inquiries, countryLeads, referralsList } = admin;
  const canEdit = can(role, "attendees_edit");

  const [subTab, setSubTab] = useState<"studios" | "leads">("studios");

  // --- Studios State ---
  const [mergeTarget, setMergeTarget] = useState("");
  const [mergeVariantsInput, setMergeVariantsInput] = useState("");
  const [studioEdits, setStudioEdits] = useState<
    Record<string, { name: string; city: string; country: string; logoUrl: string }>
  >({});

  const studioClusters = useMemo(() => {
    const map = new Map<
      string,
      {
        canonicalKey: string;
        displayName: string;
        variants: Set<string>;
        eligible: typeof attendees;
        compCount: number;
        cities: Map<string, number>;
      }
    >();

    for (const a of attendees) {
      if (a.anonymised || a.refundStatus === "refunded") continue;
      const orgRaw = (a.organization || "").trim();
      const canonical = normalizeStudioName(orgRaw);
      if (!canonical) continue;

      if (!map.has(canonical)) {
        map.set(canonical, {
          canonicalKey: canonical,
          displayName: orgRaw,
          variants: new Set([orgRaw]),
          eligible: [],
          compCount: 0,
          cities: new Map(),
        });
      }
      const entry = map.get(canonical)!;
      entry.variants.add(orgRaw);
      if (a.compType) {
        // STRICT RULE: Comp passes NEVER count toward >=3 Participating Studios threshold
        entry.compCount += 1;
      } else {
        entry.eligible.push(a);
        const c = (a.city || "Lagos").trim() || "Lagos";
        entry.cities.set(c, (entry.cities.get(c) || 0) + 1);
      }
    }

    return Array.from(map.values())
      .map((cluster) => {
        const stored = studios.find(
          (s) =>
            (s as { canonicalKey?: string }).canonicalKey === cluster.canonicalKey ||
            normalizeStudioName(s.name) === cluster.canonicalKey,
        );
        const topCity =
          stored?.city ||
          Array.from(cluster.cities.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          "Lagos";

        // Fraud warnings: all free webmail OR 3+ passes created within 60 mins
        const warnings: string[] = [];
        if (cluster.eligible.length >= 2) {
          const domains = cluster.eligible.map(
            (a) => a.email.split("@")[1]?.toLowerCase() || "",
          );
          if (domains.every((d) => FREE_MAIL_DOMAINS.has(d))) {
            warnings.push("All passes use personal webmail domains");
          }
          const times = cluster.eligible
            .map((a) =>
              (a.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.getTime() || 0,
            )
            .filter((t) => t > 0)
            .sort((x, y) => x - y);
          if (times.length >= 3 && times[times.length - 1] - times[0] < 3600_000) {
            warnings.push("3+ passes registered within 1 hour");
          }
        }

        const tierBreakdown = {
          free: cluster.eligible.filter((a) => a.status === "free_live").length,
          standard: cluster.eligible.filter((a) => a.status === "paid_standard").length,
          pro: cluster.eligible.filter((a) => a.status === "paid_pro").length,
        };

        const storedStatus = (stored as { status?: string } | undefined)?.status;
        const status: "pending" | "approved" | "rejected" =
          storedStatus === "rejected"
            ? "rejected"
            : stored?.approved
              ? "approved"
              : "pending";

        return {
          ...cluster,
          variantsList: Array.from(cluster.variants),
          eligibleCount: cluster.eligible.length,
          tierBreakdown,
          warnings,
          stored,
          status,
          defaultCity: topCity,
          defaultCountry: stored?.country || "Nigeria",
          logoUrl: (stored as { logoUrl?: string } | undefined)?.logoUrl || "",
          rejectionReason: (stored as { rejectionReason?: string } | undefined)?.rejectionReason || "",
        };
      })
      .sort((a, b) => b.eligibleCount - a.eligibleCount);
  }, [attendees, studios]);

  const approvedWallStudios = useMemo(
    () =>
      studios
        .filter((s) => s.approved)
        .slice()
        .sort(
          (a, b) =>
            ((a as { wallOrder?: number }).wallOrder || 999) -
            ((b as { wallOrder?: number }).wallOrder || 999),
        ),
    [studios],
  );

  function exportShoutoutCsv() {
    const header = ["Wall Order", "Studio Name", "City", "Country", "Eligible Passes"].map(csvCell).join(",");
    const rows = approvedWallStudios.map((s, idx) =>
      [idx + 1, s.name, s.city, s.country, s.seatCount].map(csvCell).join(","),
    );
    downloadBlob([header, ...rows].join("\n"), "ctrlbuild-participating-studios-shoutout.csv");
  }

  function exportModeratorScript() {
    const listItems = approvedWallStudios
      .map(
        (s, i) =>
          `<li><strong>${i + 1}. ${escHtml(s.name)}</strong> — ${escHtml(s.city)}, ${escHtml(s.country)} (${s.seatCount} team passes)</li>`,
      )
      .join("");
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Moderator Studio Shoutouts</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:24px;color:#111}li{margin:8px 0;font-size:15px}</style></head>
<body><p style="font-family:monospace;color:#6408cd;font-weight:700">[CTRL] + BUILD 2027 // PARTICIPATING STUDIOS SHOUTOUT SCRIPT</p>
<h1>Thank You to Our Participating Studios</h1>
<p>Moderator prompt: Read out the participating studios across Africa with 3 or more registered team members.</p>
<ol>${listItems || "<li>No approved studios yet.</li>"}</ol></body></html>`;
    downloadBlob(html, "ctrlbuild-studio-shoutout-script.html", "text/html;charset=utf-8");
  }

  // --- Country Leads State ---
  const leadInquiries = useMemo(
    () => inquiries.filter((i) => i.kind === "country_lead"),
    [inquiries],
  );
  const [selectedLeadId, setSelectedLeadId] = useState<string>(countryLeads[0]?.id || "");
  const activeLead = useMemo(
    () => countryLeads.find((l) => l.id === selectedLeadId) || countryLeads[0] || null,
    [countryLeads, selectedLeadId],
  );
  const [nomKind, setNomKind] = useState<CountryLeadNomination["kind"]>("speaker");
  const [nomName, setNomName] = useState("");
  const [nomOrg, setNomOrg] = useState("");
  const [checkInDraft, setCheckInDraft] = useState("");

  useEffect(() => {
    setCheckInDraft(activeLead?.checkInNotes || "");
  }, [activeLead?.id, activeLead?.checkInNotes]);

  const refCountsByCode = useMemo(() => {
    const m = new Map<string, number>();
    referralsList.forEach((r) => {
      m.set(r.code, (m.get(r.code) || 0) + 1);
    });
    return m;
  }, [referralsList]);

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Guests & Revenue · Studios & Leads"
        title="Participating Studios & Country Leads"
        subtitle="Studios require 3+ non-comp team passes. Pilot supports 1 active Country Lead per country."
      />

      <TabBar<typeof subTab>
        active={subTab}
        onChange={setSubTab}
        tabs={[
          {
            id: "studios",
            label: "Participating Studios",
            count: studioClusters.filter((c) => c.eligibleCount >= 3).length,
          },
          { id: "leads", label: "Country Leads", count: countryLeads.length },
        ]}
      />

      {subTab === "studios" ? (
        <div className="space-y-5">
          {/* Approved Wall Order + Exports */}
          <Card
            title={`Approved Participating Studios Wall (${approvedWallStudios.length})`}
            kicker="Live Site Display & Moderator Shoutouts"
            right={
              <div className="flex flex-wrap gap-2">
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => void admin.rebuildCommunityStatsServer()}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Sync Public Pulse
                  </button>
                ) : null}
                <button type="button" onClick={exportShoutoutCsv} className={ADMIN_BTN_OUTLINE}>
                  Shoutout List CSV
                </button>
                <button
                  type="button"
                  onClick={exportModeratorScript}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Moderator Script HTML
                </button>
              </div>
            }
          >
            {approvedWallStudios.length === 0 ? (
              <p className="font-switzer text-[13px] text-black/65">
                No approved studios yet. Studios need ≥ 3 eligible non-comp passes and Ops/Owner approval.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {approvedWallStudios.map((s, idx) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-black/10 bg-[#fafafa] p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-space-grotesk text-[14px] font-bold">
                        #{idx + 1} · {s.name}
                      </p>
                      <p className="font-space-mono text-[11px] text-black/65">
                        {s.city}, {s.country} · {s.seatCount} passes
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const ids = approvedWallStudios.map((x) => x.id);
                            [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                            void admin.reorderStudiosServer(ids);
                          }}
                          className="rounded-md border border-black/15 bg-white px-2 py-1 font-space-mono text-[11px] disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === approvedWallStudios.length - 1}
                          onClick={() => {
                            const ids = approvedWallStudios.map((x) => x.id);
                            [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
                            void admin.reorderStudiosServer(ids);
                          }}
                          className="rounded-md border border-black/15 bg-white px-2 py-1 font-space-mono text-[11px] disabled:opacity-40"
                        >
                          ↓
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Merge Variants Helper */}
          {canEdit ? (
            <Card
              title="Merge Studio Name Variants"
              kicker="Normalize Registrations"
              collapsible
              defaultOpen={false}
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  value={mergeTarget}
                  onChange={(e) => setMergeTarget(e.target.value)}
                  placeholder="Canonical Display Name (e.g. Studio Five)"
                  className={ADMIN_INPUT}
                />
                <input
                  value={mergeVariantsInput}
                  onChange={(e) => setMergeVariantsInput(e.target.value)}
                  placeholder="Comma-separated variants (e.g. Studio 5 Ltd, Studio Five Architects)"
                  className={ADMIN_INPUT}
                />
                <button
                  type="button"
                  disabled={!mergeTarget.trim() || !mergeVariantsInput.trim()}
                  onClick={async () => {
                    const variants = mergeVariantsInput
                      .split(",")
                      .map((v) => v.trim())
                      .filter(Boolean);
                    const ok = await admin.mergeStudiosServer(mergeTarget.trim(), variants);
                    if (ok) {
                      setMergeTarget("");
                      setMergeVariantsInput("");
                    }
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Merge Variants
                </button>
              </div>
            </Card>
          ) : null}

          {/* Auto-Grouped Studios Queue */}
          <Card title="Detected Studio Groups" kicker="Comp Passes Excluded">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#fafafa] text-[11px] uppercase text-black/70">
                    <th className="p-2">Studio &amp; Variants</th>
                    <th className="p-2">Eligible vs Comp</th>
                    <th className="p-2">Location &amp; Logo</th>
                    <th className="p-2">Fraud Check</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {studioClusters.map((c) => {
                    const edit = studioEdits[c.canonicalKey] || {
                      name: c.stored?.name || c.displayName,
                      city: c.defaultCity,
                      country: c.defaultCountry,
                      logoUrl: c.logoUrl,
                    };
                    return (
                      <tr key={c.canonicalKey} className="align-top">
                        <td className="p-2">
                          <input
                            value={edit.name}
                            onChange={(e) =>
                              setStudioEdits((p) => ({
                                ...p,
                                [c.canonicalKey]: { ...edit, name: e.target.value },
                              }))
                            }
                            className={`${ADMIN_INPUT} mb-1 font-space-grotesk font-bold`}
                          />
                          <p className="text-[11px] text-black/60">
                            Variants: {c.variantsList.join(" · ")}
                          </p>
                        </td>
                        <td className="p-2">
                          <p className="font-bold text-black">
                            {c.eligibleCount} eligible{" "}
                            <span className="text-black/50">(+{c.compCount} comp excl.)</span>
                          </p>
                          <p className="text-[11px] text-black/65">
                            Free:{c.tierBreakdown.free} · Std:{c.tierBreakdown.standard} · Pro:
                            {c.tierBreakdown.pro}
                          </p>
                        </td>
                        <td className="space-y-1 p-2">
                          <div className="flex gap-1">
                            <input
                              value={edit.city}
                              onChange={(e) =>
                                setStudioEdits((p) => ({
                                  ...p,
                                  [c.canonicalKey]: { ...edit, city: e.target.value },
                                }))
                              }
                              placeholder="City"
                              className={`${ADMIN_INPUT} w-24`}
                            />
                            <input
                              value={edit.country}
                              onChange={(e) =>
                                setStudioEdits((p) => ({
                                  ...p,
                                  [c.canonicalKey]: { ...edit, country: e.target.value },
                                }))
                              }
                              placeholder="Country"
                              className={`${ADMIN_INPUT} w-24`}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              value={edit.logoUrl}
                              onChange={(e) =>
                                setStudioEdits((p) => ({
                                  ...p,
                                  [c.canonicalKey]: { ...edit, logoUrl: e.target.value },
                                }))
                              }
                              placeholder="Logo https:// or public Google Drive link (optional)"
                              className={ADMIN_INPUT}
                            />
                            {resolveImageAssetUrl(edit.logoUrl) ? (
                              <img
                                src={resolveImageAssetUrl(edit.logoUrl)}
                                alt={edit.name || c.displayName}
                                referrerPolicy="no-referrer"
                                className="size-8 shrink-0 rounded border border-black/15 bg-white object-contain p-0.5"
                              />
                            ) : null}
                          </div>
                        </td>
                        <td className="p-2">
                          {c.warnings.length === 0 ? (
                            <StatusPill tone="green">Clean</StatusPill>
                          ) : (
                            <div className="space-y-1">
                              {c.warnings.map((w, i) => (
                                <p key={i} className="text-[11px] font-bold text-amber-800">
                                  ⚠ {w}
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-2">
                          <StatusPill
                            tone={
                              c.status === "approved"
                                ? "green"
                                : c.status === "rejected"
                                  ? "red"
                                  : "amber"
                            }
                          >
                            {c.status}
                          </StatusPill>
                          {c.rejectionReason ? (
                            <p className="mt-1 text-[11px] text-red-700">{c.rejectionReason}</p>
                          ) : null}
                        </td>
                        <td className="p-2">
                          {canEdit ? (
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                disabled={c.eligibleCount < 3}
                                onClick={() =>
                                  void admin.approveStudioServer({
                                    studioId: c.stored?.id,
                                    name: edit.name,
                                    city: edit.city,
                                    country: edit.country,
                                    logoUrl: edit.logoUrl || undefined,
                                    variantNames: c.variantsList,
                                  })
                                }
                                className="cursor-pointer bg-emerald-700 px-2.5 py-1 text-[11px] font-bold uppercase text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {c.eligibleCount < 3 ? "Need ≥3 Eligible" : "Approve Wall"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestConfirm({
                                    level: 2,
                                    title: `Reject Studio '${edit.name}'?`,
                                    summary: "Removes studio from Participating Wall with a written audit reason.",
                                    requireReason: true,
                                    minReasonLength: 5,
                                    onConfirm: async (reason) => {
                                      await admin.rejectStudioServer({
                                        studioId: c.stored?.id,
                                        name: edit.name,
                                        city: edit.city,
                                        country: edit.country,
                                        seatCount: c.eligibleCount,
                                        rejectionReason: reason,
                                      });
                                    },
                                  })
                                }
                                className="cursor-pointer border border-red-700 bg-white px-2.5 py-1 text-[11px] font-bold uppercase text-red-700"
                              >
                                Reject
                              </button>
                            </div>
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
          </Card>
        </div>
      ) : (
        /* TAB: COUNTRY LEADS */
        <div className="space-y-5">
          <Card title={`Country Lead Applications (${leadInquiries.length})`} kicker="Pilot: 1 Active Lead Per Country">
            {leadInquiries.length === 0 ? (
              <p className="font-switzer text-[13px] text-black/65">
                No Country Lead applications yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {leadInquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/10 bg-[#fafafa] p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-space-grotesk text-[15px] font-bold">
                        {inq.name} · {inq.country}
                      </p>
                      <p className="font-space-mono text-[12px] text-black/70">
                        {inq.email} · {inq.organization} · Status: {inq.status.toUpperCase()}
                      </p>
                      <p className="mt-1 font-switzer text-[13px] text-black/80">{inq.message}</p>
                    </div>
                    {canEdit && inq.status !== "approved" ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void admin.approveCountryLeadServer({
                              inquiryId: inq.id,
                              uid: inq.uid,
                              name: inq.name,
                              email: inq.email,
                              country: inq.country,
                            })
                          }
                          className={ADMIN_BTN_PRIMARY}
                        >
                          Approve Lead + Code + Comp
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void admin.updateInquiryAdminAudited(
                              inq.id,
                              "declined",
                              "Declined or waitlisted for Country Lead pilot",
                            )
                          }
                          className={ADMIN_BTN_OUTLINE}
                        >
                          Waitlist / Decline
                        </button>
                      </div>
                    ) : (
                      <StatusPill tone={inq.status === "approved" ? "green" : "neutral"}>
                        {inq.status}
                      </StatusPill>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-12">
            <Card title="Country Leads Roster" kicker="Attribution Preserved on Deactivate" className="lg:col-span-5">
              {countryLeads.length === 0 ? (
                <p className="font-switzer text-[13px] text-black/65">
                  Approve a Country Lead application above to generate their immutable refCode and workspace.
                </p>
              ) : (
                <div className="space-y-2">
                  {countryLeads.map((lead) => {
                    const active = activeLead?.id === lead.id;
                    const count = refCountsByCode.get(lead.refCode) || 0;
                    return (
                      <button
                        key={lead.id}
                        type="button"
                        onClick={() => setSelectedLeadId(lead.id)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg border p-3 text-left transition ${
                          active
                            ? "border-black bg-[#121212] text-[#e2ff51]"
                            : "border-black/10 bg-white text-black hover:bg-[#fafafa]"
                        }`}
                      >
                        <div>
                          <p className="font-space-grotesk font-bold">
                            {lead.name} ({lead.country})
                          </p>
                          <p className="font-space-mono text-[11px] opacity-80">
                            Code: {lead.refCode} · {count} referral(s) · {(lead.nominations || []).length}/2 noms
                          </p>
                        </div>
                        <StatusPill
                          tone={
                            lead.status === "active"
                              ? "green"
                              : lead.status === "inactive"
                                ? "red"
                                : "amber"
                          }
                        >
                          {lead.status}
                        </StatusPill>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {activeLead ? (
              <Card
                title={`${activeLead.name} — ${activeLead.country}`}
                kicker={`Immutable Ref: ${activeLead.refCode} · Pro Comp: ${activeLead.compGranted ? "Active" : "Manual"}`}
                className="lg:col-span-7"
                right={
                  <button
                    type="button"
                    onClick={() => void admin.issueLeadCertificateServer(activeLead.id)}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    {activeLead.certificateId
                      ? `Download Cert (${activeLead.certificateId})`
                      : "Issue Certificate (Requires ≥2 Noms)"}
                  </button>
                }
              >
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                        Status (Deactivating keeps ref attribution)
                      </label>
                      <select
                        value={activeLead.status}
                        disabled={!canEdit}
                        onChange={(e) =>
                          void admin.updateCountryLeadServer(activeLead.id, {
                            status: e.target.value as CountryLeadRecord["status"],
                          })
                        }
                        className={ADMIN_INPUT}
                      >
                        <option value="active">Active</option>
                        <option value="applied">Applied</option>
                        <option value="inactive">Inactive (Preserve attribution)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                        Agreement Status
                      </label>
                      <select
                        value={activeLead.agreementStatus}
                        disabled={!canEdit}
                        onChange={(e) =>
                          void admin.updateCountryLeadServer(activeLead.id, {
                            agreementStatus: e.target.value as CountryLeadRecord["agreementStatus"],
                          })
                        }
                        className={ADMIN_INPUT}
                      >
                        <option value="pending">Pending</option>
                        <option value="sent">Sent</option>
                        <option value="accepted">Accepted</option>
                      </select>
                    </div>
                  </div>

                  {/* Nominations */}
                  <div className="border border-black/15 bg-[#f8f8f8] p-3">
                    <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                      Submitted Nominations ({(activeLead.nominations || []).length} / 2 required for certificate)
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {(activeLead.nominations || []).map((nom) => (
                        <div
                          key={nom.id}
                          className="flex items-center justify-between border border-black/10 bg-white px-2.5 py-1.5 font-space-mono text-[12px]"
                        >
                          <span>
                            [{nom.kind.toUpperCase()}] {nom.name}{" "}
                            {nom.organization ? `(${nom.organization})` : ""}
                          </span>
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() =>
                                void admin.updateCountryLeadServer(activeLead.id, {
                                  nominations: (activeLead.nominations || []).filter(
                                    (x) => x.id !== nom.id,
                                  ),
                                })
                              }
                              className="cursor-pointer text-[11px] text-red-700 underline"
                            >
                              Remove
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    {canEdit ? (
                      <div className="mt-3 grid gap-2 sm:grid-cols-4">
                        <select
                          value={nomKind}
                          onChange={(e) =>
                            setNomKind(e.target.value as CountryLeadNomination["kind"])
                          }
                          className={ADMIN_INPUT}
                        >
                          <option value="speaker">Speaker</option>
                          <option value="studio">Studio</option>
                          <option value="startup">Startup</option>
                        </select>
                        <input
                          value={nomName}
                          onChange={(e) => setNomName(e.target.value)}
                          placeholder="Nominee name"
                          className={ADMIN_INPUT}
                        />
                        <input
                          value={nomOrg}
                          onChange={(e) => setNomOrg(e.target.value)}
                          placeholder="Firm / Org"
                          className={ADMIN_INPUT}
                        />
                        <button
                          type="button"
                          disabled={!nomName.trim()}
                          onClick={async () => {
                            const next: CountryLeadNomination[] = [
                              ...(activeLead.nominations || []),
                              {
                                id: `nom_${Date.now()}`,
                                kind: nomKind,
                                name: nomName.trim(),
                                organization: nomOrg.trim(),
                                addedAt: new Date().toISOString(),
                              },
                            ];
                            const ok = await admin.updateCountryLeadServer(activeLead.id, {
                              nominations: next,
                            });
                            if (ok) {
                              setNomName("");
                              setNomOrg("");
                            }
                          }}
                          className={ADMIN_BTN_PRIMARY}
                        >
                          Add Nominee
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                      Monthly Check-in Notes
                    </label>
                    <textarea
                      rows={3}
                      value={checkInDraft}
                      onChange={(e) => setCheckInDraft(e.target.value)}
                      className={ADMIN_TEXTAREA}
                    />
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() =>
                          void admin.updateCountryLeadServer(activeLead.id, {
                            checkInNotes: checkInDraft,
                          })
                        }
                        className={`${ADMIN_BTN_OUTLINE} mt-2`}
                      >
                        Save Check-in Notes
                      </button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 12: POLLS AND REPORT DATA
// ============================================================================
function parseCsvLines(raw: string): string[][] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === "," && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });
}

function fuzzyMatchQuestionBank(title: string): string {
  const low = title.toLowerCase();
  if (low.includes("ai")) return "ai_daily_usage";
  if (low.includes("bim")) return "bim_standard_level";
  if (low.includes("barrier") || low.includes("blocker") || low.includes("challenge"))
    return "biggest_adoption_blocker";
  if (low.includes("spend") || low.includes("cost") || low.includes("licence"))
    return "license_cost_monthly";
  if (low.includes("payment") || low.includes("invoice")) return "fintech_payment_delay";
  if (low.includes("site") || low.includes("capture")) return "site_capture_method";
  return "";
}

export function PollsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { role, polls, attendees } = admin;
  const canEdit = can(role, "programme_edit") || can(role, "kill_switches");

  const { pollSessionTags, pollSessionFilterTags } = useMemo(() => {
    const ordered = [...admin.sessions]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((s) => (s.day === "Build Day" || s.n === "BD" ? "BD" : s.n.startsWith("S") ? s.n : `S${s.n}`));
    const fromPolls = polls.map((p) => p.sessionN).filter(Boolean);
    const allTags = Array.from(new Set([...ordered, ...fromPolls]));
    const filterTags = allTags.length > 0 ? allTags : ["BD", "S01", "S02", "S03", "S04", "S05", "S06"];
    const sponsorTags = filterTags.filter((t) => t !== "BD");
    return {
      pollSessionTags: sponsorTags.length > 0 ? sponsorTags : filterTags,
      pollSessionFilterTags: filterTags,
    };
  }, [admin.sessions, polls]);

  const [sessionFilter, setSessionFilter] = useState("ALL");
  const [importSession, setImportSession] = useState("S01");
  const [importTitle, setImportTitle] = useState("");
  const [importBankKey, setImportBankKey] = useState("");
  const [importPeak, setImportPeak] = useState(120);
  const [importCsvText, setImportCsvText] = useState("");
  const [importFindings, setImportFindings] = useState("");
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const [selectedPollId, setSelectedPollId] = useState<string>(polls[0]?.id || "");
  const selectedPoll = useMemo(
    () => polls.find((p) => p.id === selectedPollId) || polls[0] || null,
    [polls, selectedPollId],
  );
  const [findingsEdit, setFindingsEdit] = useState("");
  const [sponsorSummarySession, setSponsorSummarySession] = useState("S01");

  useEffect(() => {
    setFindingsEdit(selectedPoll?.headlineFindings || "");
  }, [selectedPoll?.id, selectedPoll?.headlineFindings]);

  const parsedPreview = useMemo(() => {
    if (!importCsvText.trim()) return null;
    const rows = parseCsvLines(importCsvText);
    if (rows.length < 2) return null;

    // Detect if Zoom export has email / answer columns vs summary Option,Count
    const header = rows[0].map((h) => h.toLowerCase());
    const emailIdx = header.findIndex((h) => h.includes("email"));
    const nameIdx = header.findIndex((h) => h.includes("name") && !h.includes("poll"));
    const answerIdx = header.findIndex((h) => h.includes("answer") || h.includes("option") || h.includes("response"));
    const countIdx = header.findIndex((h) => h === "count" || h === "votes" || h === "responses");

    const attendeeTierMap = new Map(
      attendees.map((a) => [a.email.toLowerCase(), a.status]),
    );
    const counts: Record<string, number> = {};
    const tierBreakdown: Record<string, Record<string, number>> = {
      free: {},
      standard: {},
      pro: {},
    };

    if (countIdx >= 0 && rows[0].length <= 3) {
      // Pre-aggregated Option,Count CSV
      for (const r of rows.slice(1)) {
        const opt = r[answerIdx >= 0 ? answerIdx : 0] || "";
        const val = Math.max(0, Math.round(Number(r[countIdx] || 0)));
        if (opt) counts[opt] = (counts[opt] || 0) + val;
      }
    } else {
      // Raw Zoom participant CSV -> match tier in memory ONLY then strictly discard email/name!
      for (const r of rows.slice(1)) {
        const ansCol = answerIdx >= 0 ? answerIdx : r.length - 1;
        const opt = (r[ansCol] || "").trim();
        if (!opt) continue;
        counts[opt] = (counts[opt] || 0) + 1;
        if (emailIdx >= 0 && r[emailIdx]) {
          const st = attendeeTierMap.get(r[emailIdx].trim().toLowerCase());
          const tKey =
            st === "paid_pro"
              ? "pro"
              : st === "paid_standard"
                ? "standard"
                : st === "free_live"
                  ? "free"
                  : null;
          if (tKey) {
            tierBreakdown[tKey][opt] = (tierBreakdown[tKey][opt] || 0) + 1;
          }
        }
      }
    }

    const strippedColumns = [
      emailIdx >= 0 ? rows[0][emailIdx] : null,
      nameIdx >= 0 ? rows[0][nameIdx] : null,
    ].filter(Boolean) as string[];

    return {
      options: Object.keys(counts),
      counts,
      total: Object.values(counts).reduce((s, n) => s + n, 0),
      tierBreakdown,
      strippedColumns,
    };
  }, [attendees, importCsvText]);

  const filteredPolls = useMemo(
    () => (sessionFilter === "ALL" ? polls : polls.filter((p) => p.sessionN === sessionFilter)),
    [polls, sessionFilter],
  );

  function exportAllPollsCsv() {
    const header = [
      "Session",
      "Question Bank Key",
      "Title",
      "Responses",
      "Peak Attendance",
      "Response Rate %",
      "Low Sample (<10)",
      "Option Breakdown",
      "Headline Findings",
    ]
      .map(csvCell)
      .join(",");
    const rows = polls.map((p) => {
      const rate =
        p.peakAttendance && p.peakAttendance > 0
          ? `${Math.round((p.responsesCount / p.peakAttendance) * 100)}%`
          : "—";
      return [
        p.sessionN,
        p.questionBankKey || "",
        p.title,
        p.responsesCount,
        p.peakAttendance || "",
        rate,
        p.responsesCount < 10 ? "YES" : "NO",
        Object.entries(p.counts || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(" | "),
        p.headlineFindings,
      ]
        .map(csvCell)
        .join(",");
    });
    downloadBlob([header, ...rows].join("\n"), "ctrlbuild-polls-aggregate.csv");
  }

  function exportPollChartPng(poll: PollAggregateRecord) {
    const canvas = document.createElement("canvas");
    canvas.width = 920;
    canvas.height = Math.max(320, 140 + poll.options.length * 56);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#f6f6f6";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#121212";
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = "#6408cd";
    ctx.font = "bold 14px monospace";
    ctx.fillText(`[CTRL] + BUILD 2027 · ${poll.sessionN} · n=${poll.responsesCount}`, 28, 36);

    ctx.fillStyle = "#121212";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(poll.title.slice(0, 74), 28, 68);

    const maxVal = Math.max(1, ...poll.options.map((o) => poll.counts?.[o] || 0));
    poll.options.forEach((opt, i) => {
      const y = 110 + i * 54;
      const val = poll.counts?.[opt] || 0;
      const pct = poll.responsesCount > 0 ? Math.round((val / poll.responsesCount) * 100) : 0;
      const barWidth = Math.round((val / maxVal) * 520);

      ctx.fillStyle = "#121212";
      ctx.font = "14px sans-serif";
      ctx.fillText(opt.slice(0, 36), 28, y);

      ctx.fillStyle = "#e2e2e2";
      ctx.fillRect(28, y + 10, 520, 20);

      ctx.fillStyle = "#6408cd";
      ctx.fillRect(28, y + 10, barWidth, 20);

      ctx.fillStyle = "#121212";
      ctx.font = "bold 13px monospace";
      ctx.fillText(`${val} (${pct}%)`, 564, y + 25);
    });

    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `poll-${poll.sessionN}-${poll.id}.png`, "image/png");
    });
  }

  function exportSponsorPollSummary() {
    const scoped = polls.filter(
      (p) => p.sessionN === sponsorSummarySession && p.responsesCount >= 10,
    );
    const items = scoped
      .map((p) => {
        const rows = p.options
          .map((o) => {
            const c = p.counts?.[o] || 0;
            const pct = Math.round((c / Math.max(1, p.responsesCount)) * 100);
            return `<tr><td>${escHtml(o)}</td><td>${c} (${pct}%)</td></tr>`;
          })
          .join("");
        return `<h2>${escHtml(p.title)} (n=${p.responsesCount})</h2>
${p.headlineFindings ? `<p><strong>Takeaway:</strong> ${escHtml(p.headlineFindings)}</p>` : ""}
<table><tbody>${rows}</tbody></table>`;
      })
      .join("");
    const safeSession = escHtml(sponsorSummarySession);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sponsor Poll Summary ${safeSession}</title>
<style>body{font-family:system-ui,sans-serif;max-width:740px;margin:40px auto;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin:12px 0 24px}td{border:1px solid #ccc;padding:8px}</style>
</head><body>
<p style="font-family:monospace;color:#6408cd;font-weight:700">[CTRL] + BUILD 2027 · SPONSOR SESSION POLL SUMMARY (${safeSession})</p>
<h1>Aggregated Poll Insights — Session ${safeSession}</h1>
<p>Privacy notice: Strictly aggregated for ${safeSession} only. Participant emails/names are stripped, and low-sample (<10) polls are excluded.</p>
${items || "<p>No polls with ≥10 responses recorded for this session yet.</p>"}
</body></html>`;
    downloadBlob(html, `sponsor-poll-summary-${sponsorSummarySession}.html`, "text/html;charset=utf-8");
  }

  const tierBreakdown = useMemo(() => {
    if (!selectedPoll?.tierBreakdownJson) return null;
    try {
      return JSON.parse(selectedPoll.tierBreakdownJson) as Record<
        string,
        { suppressed: boolean; total: number; counts?: Record<string, number> }
      >;
    } catch {
      return null;
    }
  }, [selectedPoll]);

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Event & Site · Polls & Report"
        title="Polls & Privacy-Safe Aggregation"
        subtitle="Participant PII is stripped on import. Cells with ≤10 responses are suppressed in By-Tier view."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportAllPollsCsv} className={ADMIN_BTN_OUTLINE}>
              Data Table CSV
            </button>
            <select
              value={sponsorSummarySession}
              onChange={(e) => setSponsorSummarySession(e.target.value)}
              aria-label="Sponsor summary session"
              className="rounded-md border border-black/15 bg-white px-2.5 py-1.5 font-space-mono text-[12px]"
            >
              {pollSessionTags.map((s) => (
                <option key={s} value={s}>
                  Sponsor Scope: {s}
                </option>
              ))}
            </select>
            <button type="button" onClick={exportSponsorPollSummary} className={ADMIN_BTN_PRIMARY}>
              Sponsor Poll Summary
            </button>
          </div>
        }
      />

      {/* Importer */}
      {canEdit ? (
        <Card
          title="Import Zoom Poll CSV"
          kicker="PII Stripped Before Storage"
          collapsible
          defaultOpen={polls.length === 0}
        >
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Session
              </label>
              <select
                value={importSession}
                onChange={(e) => setImportSession(e.target.value)}
                className={ADMIN_INPUT}
              >
                {pollSessionFilterTags.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Poll Question Title
              </label>
              <input
                value={importTitle}
                onChange={(e) => {
                  setImportTitle(e.target.value);
                  if (!importBankKey) {
                    setImportBankKey(fuzzyMatchQuestionBank(e.target.value));
                  }
                }}
                placeholder="e.g. Primary AI tool used weekly"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Question Bank Map
              </label>
              <select
                value={importBankKey}
                onChange={(e) => setImportBankKey(e.target.value)}
                className={ADMIN_INPUT}
              >
                <option value="">Custom / Unmapped</option>
                {POLL_QUESTION_BANK.map((q) => (
                  <option key={q.key} value={q.key}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Session Peak Attendance
              </label>
              <input
                type="number"
                min={0}
                value={importPeak}
                onChange={(e) => setImportPeak(Math.max(0, Number(e.target.value || 0)))}
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Paste Zoom CSV or Upload File
              </label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void file.text().then((txt) => setImportCsvText(txt));
                }}
                className="mb-2 block font-space-mono text-[12px]"
              />
              <textarea
                rows={4}
                value={importCsvText}
                onChange={(e) => setImportCsvText(e.target.value)}
                placeholder={"Option,Count\nRevit + Copilot,48\nAutoCAD only,19\nor raw Zoom CSV with User Email,Answer columns"}
                className={ADMIN_TEXTAREA}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Headline Report Findings
              </label>
              <textarea
                rows={4}
                value={importFindings}
                onChange={(e) => setImportFindings(e.target.value)}
                placeholder="Key practitioner insight for the post-summit benchmark report..."
                className={ADMIN_TEXTAREA}
              />
              {parsedPreview ? (
                <div className="mt-2 border border-emerald-700/40 bg-emerald-50 p-2 font-space-mono text-[11px] text-emerald-950">
                  Parsed {parsedPreview.options.length} option(s), {parsedPreview.total} total response(s).
                  {parsedPreview.strippedColumns.length > 0
                    ? ` Stripped PII columns: ${parsedPreview.strippedColumns.join(", ")}`
                    : ""}
                  {parsedPreview.total < 10 ? " · ⚠ Low sample (<10)" : ""}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 font-space-mono text-[12px]">
              <input
                type="checkbox"
                checked={allowDuplicate}
                onChange={(e) => setAllowDuplicate(e.target.checked)}
                className="size-4 accent-[#6408cd]"
              />
              Confirm import even if question exists in session
            </label>
            <button
              type="button"
              disabled={!importTitle.trim() || !parsedPreview || parsedPreview.options.length === 0}
              onClick={async () => {
                if (!parsedPreview) return;
                const res = await admin.importPollAggregateServer({
                  title: importTitle.trim(),
                  sessionN: importSession,
                  questionBankKey: importBankKey || undefined,
                  options: parsedPreview.options,
                  counts: parsedPreview.counts,
                  peakAttendance: importPeak,
                  tierBreakdown: parsedPreview.tierBreakdown,
                  headlineFindings: importFindings.trim(),
                  allowDuplicate,
                });
                if (res.ok) {
                  setImportTitle("");
                  setImportCsvText("");
                  setImportFindings("");
                  setAllowDuplicate(false);
                }
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              Save Aggregate Poll
            </button>
          </div>
        </Card>
      ) : null}

      {/* Polls List & Detail */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card
          title={`Imported Polls (${filteredPolls.length})`}
          kicker="Filter by Session"
          className="lg:col-span-5"
          right={
            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              className="rounded-md border border-black/15 bg-white px-2 py-1 font-space-mono text-[11px]"
            >
              <option value="ALL">All Sessions</option>
              {pollSessionFilterTags.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          }
        >
          {filteredPolls.length === 0 ? (
            <p className="font-switzer text-[13px] text-black/65">No polls imported yet.</p>
          ) : (
            <div className="space-y-2">
              {filteredPolls.map((p) => {
                const active = selectedPoll?.id === p.id;
                const rate =
                  p.peakAttendance && p.peakAttendance > 0
                    ? `${Math.round((p.responsesCount / p.peakAttendance) * 100)}%`
                    : "—";
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPollId(p.id)}
                    className={`w-full cursor-pointer rounded-lg border p-3 text-left transition ${
                      active
                        ? "border-black bg-[#121212] text-[#e2ff51]"
                        : "border-black/10 bg-white text-black hover:bg-[#fafafa]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-space-grotesk text-[14px] font-bold">{p.title}</p>
                      <StatusPill tone={p.responsesCount < 10 ? "amber" : "green"}>
                        {p.responsesCount < 10 ? `low_sample (${p.responsesCount})` : `n=${p.responsesCount}`}
                      </StatusPill>
                    </div>
                    <p className="mt-1 font-space-mono text-[11px] opacity-80">
                      Session {p.sessionN} · Response rate: {rate}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {selectedPoll ? (
          <Card
            title={selectedPoll.title}
            kicker={`Session ${selectedPoll.sessionN} · n=${selectedPoll.responsesCount}`}
            className="lg:col-span-7"
            right={
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => exportPollChartPng(selectedPoll)}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Chart PNG
                </button>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        level: 2,
                        title: `Delete Poll '${selectedPoll.title}'?`,
                        summary: "Permanently deletes this aggregated poll row.",
                        onConfirm: async () => {
                          await admin.deletePollServer(selectedPoll.id);
                        },
                      })
                    }
                    className={ADMIN_BTN_DANGER}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            }
          >
            <div className="space-y-4">
              {/* Bar Visualization */}
              <div className="space-y-2.5">
                {selectedPoll.options.map((opt) => {
                  const val = selectedPoll.counts?.[opt] || 0;
                  const pct =
                    selectedPoll.responsesCount > 0
                      ? Math.round((val / selectedPoll.responsesCount) * 100)
                      : 0;
                  return (
                    <div key={opt}>
                      <div className="flex justify-between font-space-mono text-[12px]">
                        <span className="font-bold">{opt}</span>
                        <span>
                          {val} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-3 w-full bg-black/10">
                        <div className="h-full bg-[#6408cd]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* By Tier Breakdown (n <= 10 suppression shield) */}
              {tierBreakdown ? (
                <div className="border border-black/15 bg-[#f8f8f8] p-3">
                  <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                    By-Tier Breakdown (Privacy Shield: cells ≤ 10 suppressed)
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {Object.entries(tierBreakdown).map(([tKey, cell]) => (
                      <div key={tKey} className="border border-black/10 bg-white p-2 font-space-mono text-[11px]">
                        <p className="font-bold uppercase">{tKey}</p>
                        {cell.suppressed || cell.total <= 10 ? (
                          <p className="mt-1 text-amber-800">
                            Suppressed (n ≤ 10 privacy threshold)
                          </p>
                        ) : (
                          <ul className="mt-1 space-y-0.5">
                            {Object.entries(cell.counts || {}).map(([o, v]) => (
                              <li key={o}>
                                {o}: {v}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                  Report Headline Findings
                </label>
                <textarea
                  rows={3}
                  value={findingsEdit}
                  disabled={!canEdit}
                  onChange={(e) => setFindingsEdit(e.target.value)}
                  className={ADMIN_TEXTAREA}
                />
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() =>
                      void admin.updatePollFindingsServer(selectedPoll.id, {
                        headlineFindings: findingsEdit,
                      })
                    }
                    className={`${ADMIN_BTN_PRIMARY} mt-2`}
                  >
                    Save Findings
                  </button>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 13: SETTINGS
// ============================================================================
type SettingsSubTab =
  | "roles"
  | "integrations"
  | "policies"
  | "seats"
  | "legal"
  | "payout"
  | "dsar"
  | "flags"
  | "danger";

export function SettingsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { role, config, attendees, orders, adminUsers, payoutSettings, dataRequests } = admin;
  const isOwner = role === "owner";
  const canSeePayout = role === "owner" || role === "finance";

  const [subTab, setSubTab] = useState<SettingsSubTab>(isOwner ? "roles" : "payout");
  const [cleanResetScopes, setCleanResetScopes] = useState({
    attendeesAndPayments: true,
    inquiriesAndPartners: true,
    logsAndComms: true,
    sponsors: false,
    programmeAndPolls: false,
    auditTrail: false,
    resetPhaseToWaitlist: false,
  });

  // Roles form
  const [newUid, setNewUid] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<AdminRoleName>("ops");
  const [new2fa, setNew2fa] = useState(true);

  // Integrations diagnostics
  const [diagResults, setDiagResults] = useState<
    { name: string; configured: boolean; ok: boolean; detail: string }[] | null
  >(null);

  // Policies & Dates form
  const [policiesDraft, setPoliciesDraft] = useState({
    buildDayDate: config.buildDayDate || "",
    summitDate: config.summitDate || "",
    refundCutoff: config.refundCutoff || "",
    transferCutoff: config.transferCutoff || "10 September 2027",
    reconciliationTime: config.reconciliationTime || "06:00 WAT",
    retentionReviewDate: config.retentionReviewDate || "2028-09-30",
    allowlistNote: config.allowlistNote || "",
  });

  useEffect(() => {
    setPoliciesDraft({
      buildDayDate: config.buildDayDate || "",
      summitDate: config.summitDate || "",
      refundCutoff: config.refundCutoff || "",
      transferCutoff: config.transferCutoff || "10 September 2027",
      reconciliationTime: config.reconciliationTime || "06:00 WAT",
      retentionReviewDate: config.retentionReviewDate || "2028-09-30",
      allowlistNote: config.allowlistNote || "",
    });
  }, [
    config.buildDayDate,
    config.summitDate,
    config.refundCutoff,
    config.transferCutoff,
    config.reconciliationTime,
    config.retentionReviewDate,
    config.allowlistNote,
  ]);

  const parsedPoliciesPreview = useMemo(
    () => parseSummitDateRange(policiesDraft.summitDate, policiesDraft.buildDayDate),
    [policiesDraft.summitDate, policiesDraft.buildDayDate],
  );
  const buildDayIsoVal = isoDateFromUtc(parsedPoliciesPreview.buildDayUtc);
  const day1IsoVal = isoDateFromUtc(parsedPoliciesPreview.day1Utc);
  const day2IsoVal = isoDateFromUtc(parsedPoliciesPreview.day2Utc);

  // Seats form
  const [seatsDraft, setSeatsDraft] = useState({
    freeCap: config.freeCap ?? SEAT_CAPS.free,
    standardCap: config.standardCap ?? SEAT_CAPS.standard,
    proCap: config.proCap ?? SEAT_CAPS.pro,
    freeSeatsRemaining: config.freeSeatsRemaining,
    standardEbRemaining: config.standardEbRemaining,
    proEbRemaining: config.proEbRemaining,
  });
  const [syncRemainingSeats, setSyncRemainingSeats] = useState(true);

  useEffect(() => {
    setSeatsDraft({
      freeCap: config.freeCap ?? SEAT_CAPS.free,
      standardCap: config.standardCap ?? SEAT_CAPS.standard,
      proCap: config.proCap ?? SEAT_CAPS.pro,
      freeSeatsRemaining: config.freeSeatsRemaining,
      standardEbRemaining: config.standardEbRemaining,
      proEbRemaining: config.proEbRemaining,
    });
  }, [
    config.freeCap,
    config.standardCap,
    config.proCap,
    config.freeSeatsRemaining,
    config.standardEbRemaining,
    config.proEbRemaining,
  ]);

  const freeSoldSeats = attendees.filter((a) => a.status === "free_live").length;
  const stdSoldSeats = attendees.filter(
    (a) => a.status === "paid_standard" || a.status === "paid_pro",
  ).length;
  const proSoldSeats = attendees.filter((a) => a.status === "paid_pro").length;
  const stdHeldSeats = orders.filter((o) => o.status === "pending" && o.tier === "standard").length;
  const proHeldSeats = orders.filter((o) => o.status === "pending" && o.tier === "pro").length;

  const nextFreeRemaining = syncRemainingSeats
    ? Math.max(0, Math.round(seatsDraft.freeCap) - freeSoldSeats)
    : Math.max(0, Math.round(seatsDraft.freeSeatsRemaining));
  const nextStdRemaining = syncRemainingSeats
    ? Math.max(0, Math.round(seatsDraft.standardCap) - stdSoldSeats - stdHeldSeats)
    : Math.max(0, Math.round(seatsDraft.standardEbRemaining));
  const nextProRemaining = syncRemainingSeats
    ? Math.max(0, Math.round(seatsDraft.proCap) - proSoldSeats - proHeldSeats)
    : Math.max(0, Math.round(seatsDraft.proEbRemaining));

  const seatsValidationError =
    !Number.isFinite(seatsDraft.freeCap) ||
    !Number.isFinite(seatsDraft.standardCap) ||
    !Number.isFinite(seatsDraft.proCap) ||
    seatsDraft.freeCap < 0 ||
    seatsDraft.standardCap < 0 ||
    seatsDraft.proCap < 0
      ? "Seat caps must be zero or positive numbers."
      : seatsDraft.freeCap > 50000 || seatsDraft.standardCap > 50000 || seatsDraft.proCap > 50000
        ? "Each tier cap cannot exceed 50,000 seats."
        : Math.round(seatsDraft.freeCap) < freeSoldSeats
          ? `Free Live cap cannot be lower than claimed seats (${freeSoldSeats}).`
          : Math.round(seatsDraft.standardCap) < stdSoldSeats + stdHeldSeats
            ? `Standard Early Bird cap cannot be lower than sold + held (${stdSoldSeats + stdHeldSeats}).`
            : Math.round(seatsDraft.proCap) < proSoldSeats + proHeldSeats
              ? `Pro Early Bird cap cannot be lower than sold + held (${proSoldSeats + proHeldSeats}).`
              : !syncRemainingSeats &&
                  (nextFreeRemaining > 50000 || nextStdRemaining > 50000 || nextProRemaining > 50000)
                ? "Remaining seat counts cannot exceed 50,000."
                : "";

  // Legal form
  const [legalDraft, setLegalDraft] = useState({
    termsVersion: config.termsVersion || "v3.0 (2027)",
    termsEffectiveDate: config.termsEffectiveDate || "2027-01-15",
    privacyVersion: config.privacyVersion || "v3.0 (2027)",
    privacyEffectiveDate: config.privacyEffectiveDate || "2027-01-15",
    reconsentRequired: Boolean(config.reconsentRequired),
  });

  // Payout Bank Details form
  const [payoutDraft, setPayoutDraft] = useState<PayoutSettingsRecord>({
    bankName: payoutSettings?.bankName || "",
    accountName: payoutSettings?.accountName || "",
    accountNumber: payoutSettings?.accountNumber || "",
    sortCode: payoutSettings?.sortCode || "",
    swiftCode: payoutSettings?.swiftCode || "",
    invoiceNotes: payoutSettings?.invoiceNotes || "",
  });

  useEffect(() => {
    if (payoutSettings) {
      setPayoutDraft({
        bankName: payoutSettings.bankName || "",
        accountName: payoutSettings.accountName || "",
        accountNumber: payoutSettings.accountNumber || "",
        sortCode: payoutSettings.sortCode || "",
        swiftCode: payoutSettings.swiftCode || "",
        invoiceNotes: payoutSettings.invoiceNotes || "",
      });
    }
  }, [payoutSettings]);

  // DSAR form
  const [dsarEmail, setDsarEmail] = useState("");
  const [dsarType, setDsarType] = useState<DataRequestRecord["type"]>("access");
  const [dsarNotes, setDsarNotes] = useState("");

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Comms & Settings · Settings"
        title="Settings & Security"
        subtitle="Team roles, integrations, event dates, seat capacities, legal versions, payout coordinates, and data requests."
        actions={
          isOwner ? (
            <button
              type="button"
              onClick={() => setSubTab("danger")}
              className={subTab === "danger" ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
            >
              Reset DB Clean
            </button>
          ) : null
        }
      />

      <TabBar<SettingsSubTab>
        active={subTab}
        onChange={setSubTab}
        tabs={[
          ...(isOwner ? [{ id: "roles" as const, label: "Roles" }] : []),
          ...(isOwner || role === "ops" || role === "finance"
            ? [{ id: "integrations" as const, label: "Integrations" }]
            : []),
          ...(isOwner ? [{ id: "policies" as const, label: "Dates & Policies" }] : []),
          ...(canSeePayout ? [{ id: "seats" as const, label: "Seats" }] : []),
          ...(isOwner ? [{ id: "legal" as const, label: "Legal" }] : []),
          ...(canSeePayout ? [{ id: "payout" as const, label: "Payout Bank" }] : []),
          ...(isOwner || role === "ops"
            ? [{ id: "dsar" as const, label: "Data Requests", count: dataRequests.length }]
            : []),
          ...(isOwner ? [{ id: "flags" as const, label: "Flags Audit" }] : []),
          ...(isOwner ? [{ id: "danger" as const, label: "Danger Zone" }] : []),
        ]}
      />

      {subTab === "roles" && isOwner ? (
        <div className="space-y-4">
          <Card title="Add or Update Admin User" kicker="Owner + Step-Up Reauth">
            <div className="grid gap-3 sm:grid-cols-5">
              <input
                value={newUid}
                onChange={(e) => setNewUid(e.target.value)}
                placeholder="Firebase Auth UID"
                className={ADMIN_INPUT}
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Google Email"
                className={ADMIN_INPUT}
              />
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Display Name"
                className={ADMIN_INPUT}
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRoleName)}
                className={ADMIN_INPUT}
              >
                {(["owner", "editor", "ops", "finance", "support"] as AdminRoleName[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!newUid.trim() || !newEmail.includes("@")}
                onClick={() =>
                  onRequestConfirm({
                    level: 3,
                    title: `Assign ${ROLE_LABELS[newRole]} role to ${newEmail}?`,
                    summary: "Grants RBAC console access and dispatches an email notice to the target & Owner.",
                    typedWord: "GRANT",
                    onConfirm: async () => {
                      const ok = await admin.saveAdminUser(
                        newUid,
                        newEmail,
                        newName,
                        newRole,
                        new2fa,
                      );
                      if (ok) {
                        setNewUid("");
                        setNewEmail("");
                        setNewName("");
                      }
                    },
                  })
                }
                className={ADMIN_BTN_PRIMARY}
              >
                Save Admin
              </button>
            </div>
            <label className="mt-2 flex cursor-pointer items-center gap-2 font-space-mono text-[12px]">
              <input
                type="checkbox"
                checked={new2fa}
                onChange={(e) => setNew2fa(e.target.checked)}
                className="size-4 accent-[#6408cd]"
              />
              Require Google 2-Step Verification on account
            </label>
          </Card>

          <Card title={`Active Admin Allowlist (${adminUsers.length})`} kicker="Last Active Owner Guarded">
            <div className="space-y-2">
              {adminUsers.map((u) => (
                <div
                  key={u.uid}
                  className="flex flex-wrap items-center justify-between gap-2 border border-black/15 bg-[#fafafa] p-3"
                >
                  <div>
                    <p className="font-space-grotesk font-bold">
                      {u.name || u.email} ·{" "}
                      <span className="font-space-mono text-[12px] text-[#6408cd]">
                        {(u.role || "support").toUpperCase()}
                      </span>
                    </p>
                    <p className="font-space-mono text-[11px] text-black/65">
                      {u.email} · UID: {u.uid} · 2SV: {u.twoFaRequired ? "Required" : "Optional"} ·{" "}
                      {u.active === false ? "DISABLED" : "ACTIVE"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm({
                          level: 3,
                          title: u.active === false ? `Reactivate ${u.email}?` : `Disable ${u.email}?`,
                          summary: "Server prevents disabling the last active Owner.",
                          typedWord: "CONFIRM",
                          onConfirm: async () => {
                            await admin.saveAdminUser(
                              u.uid,
                              u.email,
                              u.name || "",
                              (u.role === "admin" ? "owner" : u.role) as AdminRoleName,
                              Boolean(u.twoFaRequired),
                            );
                          },
                        })
                      }
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Verify / Sync
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm({
                          level: 3,
                          title: `Revoke Access for ${u.email}?`,
                          summary: "Immediately deletes admin allowlist entry. Last Owner protected.",
                          typedWord: "REVOKE",
                          onConfirm: async () => {
                            await admin.removeAdminUser(u.uid);
                          },
                        })
                      }
                      className={ADMIN_BTN_DANGER}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {subTab === "integrations" ? (
        <Card
          title="Integrations Health & Connectivity"
          kicker="No Secrets Displayed"
          right={
            <div className="flex flex-wrap items-center gap-2">
              {(isOwner || role === "ops") && (
                <button
                  type="button"
                  onClick={async () => {
                    await admin.runCronTickServer(false);
                    const res = await admin.testIntegrationsServer();
                    if (res) setDiagResults(res);
                  }}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Run Cron Tick Now
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const res = await admin.testIntegrationsServer();
                  if (res) setDiagResults(res);
                }}
                className={ADMIN_BTN_PRIMARY}
              >
                Test All Connections
              </button>
            </div>
          }
        >
          {diagResults ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {diagResults.map((c) => (
                <div key={c.name} className="border border-black/20 bg-[#fafafa] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-space-grotesk text-[14px] font-bold">{c.name}</p>
                    <StatusPill tone={c.ok ? "green" : "amber"}>
                      {c.ok ? "OK" : c.configured ? "WARN" : "SANDBOX"}
                    </StatusPill>
                  </div>
                  <p className="mt-1 font-space-mono text-[12px] text-black/75">{c.detail}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-switzer text-[13px] text-black/70">
              Click <strong>Test All Connections</strong> to run live connectivity probes for Firebase,
              Paystack, Email Provider (SPF/DKIM/DMARC), Rate Limiter, Turnstile &amp; Cron Runner.
            </p>
          )}
        </Card>
      ) : null}

      {subTab === "policies" && isOwner ? (
        <Card title="Summit Dates & Operational Policies" kicker="Updates config/summit & Public Site">
          <div className="mb-4 border border-black/15 bg-[#f8f8f8] p-3">
            <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
              Quick Calendar Picker (Auto-Formats Labels &amp; .ics Invites)
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-space-mono text-[11px] uppercase text-black/75">
                  Pick Build Day Date
                </label>
                <input
                  type="date"
                  value={buildDayIsoVal}
                  onChange={(e) => {
                    const formatted = formatIsoDateToDisplay(e.target.value);
                    if (formatted) {
                      setPoliciesDraft((prev) => ({ ...prev, buildDayDate: formatted }));
                    }
                  }}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[11px] uppercase text-black/75">
                  Pick Summit Day 1
                </label>
                <input
                  type="date"
                  value={day1IsoVal}
                  onChange={(e) => {
                    const iso1 = e.target.value;
                    if (!iso1) return;
                    const base = new Date(`${iso1}T00:00:00Z`);
                    const nextDay = new Date(base.getTime());
                    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
                    const iso2 = isoDateFromUtc(nextDay);
                    const rangeLabel = formatSummitRangeFromIsos(iso1, iso2);
                    const refundLabel = formatCutoffFromIso(iso1, 14);
                    const transferLabel = formatCutoffFromIso(iso1, 7);
                    setPoliciesDraft((prev) => ({
                      ...prev,
                      summitDate: rangeLabel || prev.summitDate,
                      refundCutoff: refundLabel || prev.refundCutoff,
                      transferCutoff: transferLabel || prev.transferCutoff,
                    }));
                  }}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[11px] uppercase text-black/75">
                  Pick Summit Day 2
                </label>
                <input
                  type="date"
                  value={day2IsoVal}
                  onChange={(e) => {
                    const iso2 = e.target.value;
                    if (!iso2) return;
                    const rangeLabel = formatSummitRangeFromIsos(day1IsoVal, iso2);
                    setPoliciesDraft((prev) => ({
                      ...prev,
                      summitDate: rangeLabel || prev.summitDate,
                    }));
                  }}
                  className={ADMIN_INPUT}
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Build Day Date (Display Label)
              </label>
              <input
                value={policiesDraft.buildDayDate}
                onChange={(e) => setPoliciesDraft({ ...policiesDraft, buildDayDate: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Main Summit Dates (Display Label)
              </label>
              <input
                value={policiesDraft.summitDate}
                onChange={(e) => setPoliciesDraft({ ...policiesDraft, summitDate: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Refund Cutoff (14 Days Prior)
              </label>
              <input
                value={policiesDraft.refundCutoff}
                onChange={(e) => setPoliciesDraft({ ...policiesDraft, refundCutoff: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Pass Transfer Cutoff
              </label>
              <input
                value={policiesDraft.transferCutoff}
                onChange={(e) =>
                  setPoliciesDraft({ ...policiesDraft, transferCutoff: e.target.value })
                }
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Daily Reconciliation Schedule
              </label>
              <input
                value={policiesDraft.reconciliationTime}
                onChange={(e) =>
                  setPoliciesDraft({ ...policiesDraft, reconciliationTime: e.target.value })
                }
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Data Retention Review Date
              </label>
              <input
                type="date"
                value={policiesDraft.retentionReviewDate}
                onChange={(e) =>
                  setPoliciesDraft({ ...policiesDraft, retentionReviewDate: e.target.value })
                }
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <div className="mt-4 border border-[#6408cd]/30 bg-[#f4ebff] p-3 font-space-mono text-[12px] text-black">
            <p className="font-bold uppercase text-[#6408cd]">Live Public Site Date Preview</p>
            <p className="mt-1">
              <strong>Hero &amp; Footer:</strong>{" "}
              {formatSummitDateLine(policiesDraft.buildDayDate, policiesDraft.summitDate)}
            </p>
            <p className="mt-0.5">
              <strong>Programme Headers:</strong> Warm-up ({policiesDraft.buildDayDate}) · Day 1 (
              {parsedPoliciesPreview.day1Label}) · Day 2 ({parsedPoliciesPreview.day2Label})
            </p>
            <p className="mt-0.5">
              <strong>Calendar (.ics) &amp; Edition Year:</strong> {buildDayIsoVal} ·{" "}
              {day1IsoVal} / {day2IsoVal} · Edition {parsedPoliciesPreview.year}
            </p>
          </div>

          <div className="mt-3">
            <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
              Security Allowlist &amp; 2SV Policy Note
            </label>
            <input
              value={policiesDraft.allowlistNote}
              onChange={(e) => setPoliciesDraft({ ...policiesDraft, allowlistNote: e.target.value })}
              className={ADMIN_INPUT}
            />
          </div>
          <button
            type="button"
            onClick={() =>
              void admin.updateSummitConfigAudited(
                policiesDraft,
                "update_dates_policies",
                "Updated summit dates, cutoffs & retention policy schedule",
              )
            }
            className={`${ADMIN_BTN_PRIMARY} mt-4`}
          >
            Save Dates &amp; Policies
          </button>
        </Card>
      ) : null}

      {subTab === "seats" && canSeePayout ? (
        <Card
          title="Seat Capacities & Early Bird Counters"
          kicker={isOwner ? "Owner Editable · Updates config/summit & Public Site" : "Finance View-Only"}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-black/10 bg-[#fafafa] p-4">
              <label className="block font-space-mono text-[11px] font-bold uppercase text-black/75">
                Free Live Total Seats
              </label>
              <input
                type="number"
                min={freeSoldSeats}
                max={50000}
                disabled={!isOwner}
                value={seatsDraft.freeCap}
                onChange={(e) =>
                  setSeatsDraft((prev) => ({ ...prev, freeCap: Number(e.target.value) }))
                }
                className={`${ADMIN_INPUT} mt-1.5`}
              />
              <p className="mt-2 font-space-mono text-[11px] text-black/60">
                Claimed: {freeSoldSeats} · Remaining:{" "}
                <strong className="text-[#6408cd]">{nextFreeRemaining}</strong>
              </p>
              {!syncRemainingSeats ? (
                <label className="mt-2.5 block">
                  <span className="font-space-mono text-[10px] uppercase text-black/60">
                    Remaining Override
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    disabled={!isOwner}
                    value={seatsDraft.freeSeatsRemaining}
                    onChange={(e) =>
                      setSeatsDraft((prev) => ({
                        ...prev,
                        freeSeatsRemaining: Number(e.target.value),
                      }))
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              ) : null}
            </div>

            <div className="rounded-lg border border-black/10 bg-[#fafafa] p-4">
              <label className="block font-space-mono text-[11px] font-bold uppercase text-black/75">
                Standard Early Bird Total Seats
              </label>
              <input
                type="number"
                min={stdSoldSeats + stdHeldSeats}
                max={50000}
                disabled={!isOwner}
                value={seatsDraft.standardCap}
                onChange={(e) =>
                  setSeatsDraft((prev) => ({ ...prev, standardCap: Number(e.target.value) }))
                }
                className={`${ADMIN_INPUT} mt-1.5`}
              />
              <p className="mt-2 font-space-mono text-[11px] text-black/60">
                Sold: {stdSoldSeats} · Held: {stdHeldSeats} · Remaining:{" "}
                <strong className="text-[#6408cd]">{nextStdRemaining}</strong>
              </p>
              {!syncRemainingSeats ? (
                <label className="mt-2.5 block">
                  <span className="font-space-mono text-[10px] uppercase text-black/60">
                    Remaining Override
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    disabled={!isOwner}
                    value={seatsDraft.standardEbRemaining}
                    onChange={(e) =>
                      setSeatsDraft((prev) => ({
                        ...prev,
                        standardEbRemaining: Number(e.target.value),
                      }))
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              ) : null}
            </div>

            <div className="rounded-lg border border-black/10 bg-[#fafafa] p-4">
              <label className="block font-space-mono text-[11px] font-bold uppercase text-black/75">
                Pro Early Bird Total Seats
              </label>
              <input
                type="number"
                min={proSoldSeats + proHeldSeats}
                max={50000}
                disabled={!isOwner}
                value={seatsDraft.proCap}
                onChange={(e) =>
                  setSeatsDraft((prev) => ({ ...prev, proCap: Number(e.target.value) }))
                }
                className={`${ADMIN_INPUT} mt-1.5`}
              />
              <p className="mt-2 font-space-mono text-[11px] text-black/60">
                Sold: {proSoldSeats} · Held: {proHeldSeats} · Remaining:{" "}
                <strong className="text-[#6408cd]">{nextProRemaining}</strong>
              </p>
              {!syncRemainingSeats ? (
                <label className="mt-2.5 block">
                  <span className="font-space-mono text-[10px] uppercase text-black/60">
                    Remaining Override
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    disabled={!isOwner}
                    value={seatsDraft.proEbRemaining}
                    onChange={(e) =>
                      setSeatsDraft((prev) => ({
                        ...prev,
                        proEbRemaining: Number(e.target.value),
                      }))
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              ) : null}
            </div>
          </div>

          <label className="mt-4 flex cursor-pointer items-center gap-2 font-switzer text-[13px] text-black/80">
            <input
              type="checkbox"
              disabled={!isOwner}
              checked={syncRemainingSeats}
              onChange={(e) => setSyncRemainingSeats(e.target.checked)}
              className="size-4 accent-[#6408cd]"
            />
            Automatically sync remaining seats to Total Seats − Sold − Held (recommended)
          </label>

          <div className="mt-4 rounded-lg border border-[#6408cd]/25 bg-[#f4ebff] p-3 font-space-mono text-[12px] text-black">
            <p className="font-bold uppercase text-[#6408cd]">Live Public Site Seat Preview</p>
            <p className="mt-1">
              Total Capacity:{" "}
              <strong>
                {(
                  Math.max(0, Math.round(seatsDraft.freeCap)) +
                  Math.max(0, Math.round(seatsDraft.standardCap)) +
                  Math.max(0, Math.round(seatsDraft.proCap))
                ).toLocaleString("en-NG")}
              </strong>{" "}
              ({Math.round(seatsDraft.freeCap)} Free Live · {Math.round(seatsDraft.standardCap)} Standard Early Bird ·{" "}
              {Math.round(seatsDraft.proCap)} Pro Early Bird)
            </p>
            <p className="mt-0.5">
              Total Remaining:{" "}
              <strong>
                {(nextFreeRemaining + nextStdRemaining + nextProRemaining).toLocaleString("en-NG")}
              </strong>{" "}
              ({nextFreeRemaining} Free Live · {nextStdRemaining} Standard Early Bird · {nextProRemaining} Pro Early Bird)
            </p>
          </div>

          {seatsValidationError ? (
            <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-space-mono text-[12px] text-red-800">
              {seatsValidationError}
            </p>
          ) : null}

          {isOwner ? (
            <button
              type="button"
              disabled={Boolean(seatsValidationError)}
              onClick={() => {
                const patch = {
                  freeCap: Math.round(seatsDraft.freeCap),
                  standardCap: Math.round(seatsDraft.standardCap),
                  proCap: Math.round(seatsDraft.proCap),
                  freeSeatsRemaining: nextFreeRemaining,
                  standardEbRemaining: nextStdRemaining,
                  proEbRemaining: nextProRemaining,
                };
                if (config.phase === "open" || config.phase === "live") {
                  onRequestConfirm({
                    level: 2,
                    title: "Update Live Seat Capacities",
                    summary:
                      "Updates live seat caps and public availability counters across the site and checkout immediately.",
                    details: (
                      <div className="space-y-1 font-space-mono text-[12px]">
                        <div className="flex justify-between">
                          <span>Free Live Cap</span>
                          <strong>
                            {config.freeCap ?? SEAT_CAPS.free} → {patch.freeCap} (Rem: {patch.freeSeatsRemaining})
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Standard Early Bird Cap</span>
                          <strong>
                            {config.standardCap ?? SEAT_CAPS.standard} → {patch.standardCap} (Rem:{" "}
                            {patch.standardEbRemaining})
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Pro Early Bird Cap</span>
                          <strong>
                            {config.proCap ?? SEAT_CAPS.pro} → {patch.proCap} (Rem: {patch.proEbRemaining})
                          </strong>
                        </div>
                      </div>
                    ),
                    requireReason: true,
                    minReasonLength: 5,
                    defaultReason: "Updated summit seat capacities in Settings",
                    onConfirm: async (reason) => {
                      await admin.updateSummitConfigAudited(patch, "update_seat_caps", reason);
                    },
                  });
                } else {
                  void admin.updateSummitConfigAudited(
                    patch,
                    "update_seat_caps",
                    "Updated summit seat capacities in Settings",
                  );
                }
              }}
              className={`${ADMIN_BTN_PRIMARY} mt-4`}
            >
              {config.phase === "open" || config.phase === "live"
                ? "Preview & Confirm Seat Numbers"
                : "Save Seat Numbers"}
            </button>
          ) : (
            <p className="mt-3 font-space-mono text-[11px] text-black/60">
              Read-only view for Finance. Contact the Owner to update seat capacities.
            </p>
          )}
        </Card>
      ) : null}

      {subTab === "legal" && isOwner ? (
        <Card title="Legal Text Versions & Re-Consent" kicker="Privacy Policy & Terms">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Terms Version
              </label>
              <input
                value={legalDraft.termsVersion}
                onChange={(e) => setLegalDraft({ ...legalDraft, termsVersion: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Terms Effective Date
              </label>
              <input
                type="date"
                value={legalDraft.termsEffectiveDate}
                onChange={(e) =>
                  setLegalDraft({ ...legalDraft, termsEffectiveDate: e.target.value })
                }
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Privacy Policy Version
              </label>
              <input
                value={legalDraft.privacyVersion}
                onChange={(e) => setLegalDraft({ ...legalDraft, privacyVersion: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Privacy Effective Date
              </label>
              <input
                type="date"
                value={legalDraft.privacyEffectiveDate}
                onChange={(e) =>
                  setLegalDraft({ ...legalDraft, privacyEffectiveDate: e.target.value })
                }
                className={ADMIN_INPUT}
              />
            </div>
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 border border-amber-700/35 bg-amber-50 p-3 font-switzer text-[13px]">
            <input
              type="checkbox"
              checked={legalDraft.reconsentRequired}
              onChange={(e) =>
                setLegalDraft({ ...legalDraft, reconsentRequired: e.target.checked })
              }
              className="size-4 accent-[#6408cd]"
            />
            <strong>Re-consent needed:</strong> Flag returning attendees to confirm updated legal terms
          </label>
          <button
            type="button"
            onClick={() =>
              void admin.updateSummitConfigAudited(
                legalDraft,
                "update_legal_versions",
                `Updated legal versions (T:${legalDraft.termsVersion}, P:${legalDraft.privacyVersion})`,
              )
            }
            className={`${ADMIN_BTN_PRIMARY} mt-4`}
          >
            Save Legal Settings
          </button>
        </Card>
      ) : null}

      {subTab === "payout" && canSeePayout ? (
        <Card
          title="Payout & Invoicing Bank Details"
          kicker="Owner Edit · Owner & Finance View Only · Auto-Included on Sponsor Invoices"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Bank Name
              </label>
              <input
                disabled={!isOwner}
                value={payoutDraft.bankName}
                onChange={(e) => setPayoutDraft({ ...payoutDraft, bankName: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Account Name
              </label>
              <input
                disabled={!isOwner}
                value={payoutDraft.accountName}
                onChange={(e) => setPayoutDraft({ ...payoutDraft, accountName: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Account Number (Redacted in Audit Diff)
              </label>
              <input
                disabled={!isOwner}
                value={payoutDraft.accountNumber}
                onChange={(e) => setPayoutDraft({ ...payoutDraft, accountNumber: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                  Sort / Routing
                </label>
                <input
                  disabled={!isOwner}
                  value={payoutDraft.sortCode || ""}
                  onChange={(e) => setPayoutDraft({ ...payoutDraft, sortCode: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                  SWIFT Code
                </label>
                <input
                  disabled={!isOwner}
                  value={payoutDraft.swiftCode || ""}
                  onChange={(e) => setPayoutDraft({ ...payoutDraft, swiftCode: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
            </div>
          </div>
          <div className="mt-3">
            <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
              Invoice Payment Instructions
            </label>
            <textarea
              rows={2}
              disabled={!isOwner}
              value={payoutDraft.invoiceNotes || ""}
              onChange={(e) => setPayoutDraft({ ...payoutDraft, invoiceNotes: e.target.value })}
              className={ADMIN_TEXTAREA}
            />
          </div>
          {isOwner ? (
            <button
              type="button"
              disabled={!payoutDraft.bankName.trim() || !payoutDraft.accountNumber.trim()}
              onClick={() => void admin.savePayoutSettingsServer(payoutDraft)}
              className={`${ADMIN_BTN_PRIMARY} mt-4`}
            >
              Save Bank Details
            </button>
          ) : (
            <p className="mt-3 font-space-mono text-[11px] text-black/60">
              Read-only view for Finance. Contact the Owner to update payout coordinates.
            </p>
          )}
        </Card>
      ) : null}

      {subTab === "dsar" && (isOwner || role === "ops") ? (
        <div className="space-y-4">
          <Card title="Log Data Request (DSAR)" kicker="30-Day Statutory SLA">
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="email"
                value={dsarEmail}
                onChange={(e) => setDsarEmail(e.target.value)}
                placeholder="Requester email"
                className={ADMIN_INPUT}
              />
              <select
                value={dsarType}
                onChange={(e) => setDsarType(e.target.value as DataRequestRecord["type"])}
                className={ADMIN_INPUT}
              >
                <option value="access">Data Access / Export</option>
                <option value="correction">Correction</option>
                <option value="deletion">Erasure / Deletion</option>
              </select>
              <input
                value={dsarNotes}
                onChange={(e) => setDsarNotes(e.target.value)}
                placeholder="Notes..."
                className={ADMIN_INPUT}
              />
              <button
                type="button"
                disabled={!dsarEmail.includes("@")}
                onClick={async () => {
                  const ok = await admin.saveDataRequestServer({
                    email: dsarEmail,
                    type: dsarType,
                    notes: dsarNotes,
                    status: "open",
                  });
                  if (ok) {
                    setDsarEmail("");
                    setDsarNotes("");
                  }
                }}
                className={ADMIN_BTN_PRIMARY}
              >
                Create DSAR Ticket
              </button>
            </div>
          </Card>

          <Card title={`Data Requests Inbox (${dataRequests.length})`} kicker="Access · Correction · Deletion">
            <div className="space-y-2">
              {dataRequests.map((dr) => (
                <div
                  key={dr.id}
                  className="flex flex-wrap items-center justify-between gap-2 border border-black/15 bg-[#fafafa] p-3 font-space-mono text-[12px]"
                >
                  <div>
                    <p className="font-bold">
                      [{dr.type.toUpperCase()}] {maskEmail(dr.email)} · Due: {dr.dueDate}
                    </p>
                    <p className="font-switzer text-[13px] text-black/75">{dr.notes || "—"}</p>
                  </div>
                  <select
                    value={dr.status}
                    onChange={(e) =>
                      void admin.saveDataRequestServer({
                        ...dr,
                        status: e.target.value as DataRequestRecord["status"],
                      })
                    }
                    className="border border-black/30 bg-white px-2 py-1 text-[12px]"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {subTab === "flags" && isOwner ? (
        <Card title="Feature Flags Audit Summary" kicker="Read-Only Snapshot (Edit on Phase & Flags)">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 font-space-mono text-[12px]">
            {[
              ["phase", config.phase],
              ["environment", config.environment || "production"],
              ["topicsReleased", String(Boolean(config.topicsReleased))],
              ["speakersReleased", String(Boolean(config.speakersReleased))],
              ["maintenance", String(Boolean(config.maintenance))],
              ["paymentsEnabled", String(config.paymentsEnabled !== false)],
              ["freeRegistrationEnabled", String(config.freeRegistrationEnabled !== false)],
              ["waitlistEnabled", String(config.waitlistEnabled !== false)],
              ["showSponsorForm", String(config.showSponsorForm !== false)],
              ["emailQueuePaused", String(Boolean(config.emailQueuePaused))],
              ["sessionSigningKeyVersion", `v${config.sessionSigningKeyVersion || 1}`],
              ["lastBackupAt", config.lastBackupAt ? formatWatTimestamp(config.lastBackupAt) : "Never"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border border-black/15 bg-[#fafafa] px-3 py-2">
                <span className="text-black/65">{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {subTab === "danger" && isOwner ? (
        <Card title="Danger Zone" kicker="Owner + Step-Up Reauth + Level 3 Typed Confirmation">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border border-red-700/40 bg-red-50 p-4">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold text-red-950">
                  Rotate Session Signing Secret (v{config.sessionSigningKeyVersion || 1})
                </p>
                <p className="font-switzer text-[13px] text-red-900">
                  Immediately invalidates all other active admin browser cookies. Your current session is re-issued.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    level: 3,
                    title: "Rotate Session Signing Secret?",
                    summary: "All other logged-in admins will be signed out immediately.",
                    typedWord: "ROTATE",
                    onConfirm: async () => {
                      await admin.rotateSigningSecretServer();
                    },
                  })
                }
                className={ADMIN_BTN_DANGER}
              >
                Rotate Secret
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border border-black/25 bg-[#f8f8f8] p-4">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold">
                  Clear Staging Test Data (Environment: {(config.environment || "production").toUpperCase()})
                </p>
                <p className="font-switzer text-[13px] text-black/75">
                  Strictly disabled in Production. Deletes smoke-test orders &amp; test queue entries in Staging only.
                </p>
              </div>
              <button
                type="button"
                disabled={config.environment !== "staging"}
                onClick={() =>
                  onRequestConfirm({
                    level: 3,
                    title: "Clear Staging Test Records?",
                    summary: "Deletes smokeTest orders and test queue items in Staging environment.",
                    typedWord: "CLEAR",
                    onConfirm: async () => {
                      await admin.clearStagingDataServer();
                    },
                  })
                }
                className={ADMIN_BTN_DANGER}
              >
                {config.environment === "staging" ? "Clear Staging Data" : "Disabled in Production"}
              </button>
            </div>

            <div className="border border-red-800/50 bg-red-50/90 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-space-grotesk text-[16px] font-bold text-red-950">
                    Clean Database Reset (Pre-Launch / Full Wipe)
                  </p>
                  <p className="font-switzer text-[13px] text-red-900">
                    Wipes selected Firestore collections cleanly and restores seat availability counters. CMS copy, Email Templates, Links Vault, and Admin Team remain untouched.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCleanResetScopes({
                        attendeesAndPayments: true,
                        inquiriesAndPartners: true,
                        logsAndComms: true,
                        sponsors: false,
                        programmeAndPolls: false,
                        auditTrail: false,
                        resetPhaseToWaitlist: false,
                      })
                    }
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Preset: Launch Clean
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCleanResetScopes({
                        attendeesAndPayments: true,
                        inquiriesAndPartners: true,
                        logsAndComms: true,
                        sponsors: true,
                        programmeAndPolls: true,
                        auditTrail: true,
                        resetPhaseToWaitlist: true,
                      })
                    }
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Preset: Wipe Everything
                  </button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  {
                    key: "attendeesAndPayments" as const,
                    label: "Attendees, Orders & Referrals",
                    detail: `${admin.attendees.length} attendees · ${admin.orders.length} orders · ${admin.referralsList.length} referrals · referral codes · nextEdition · resets seat counters`,
                  },
                  {
                    key: "inquiriesAndPartners" as const,
                    label: "Inquiries, Studios & Country Leads",
                    detail: `${admin.studios.length} studios · ${admin.countryLeads.length} country leads · all inquiries · ${admin.dataRequests.length} data requests`,
                  },
                  {
                    key: "logsAndComms" as const,
                    label: "Finance Logs, Email Queue & Alerts",
                    detail: `${admin.emailQueue.length} queued emails · reminders · campaigns · suppression · ${admin.reconciliationRuns.length} reconciliations · settlements · notifications · security events`,
                  },
                  {
                    key: "sponsors" as const,
                    label: "Sponsors & Commercial Deals",
                    detail: `${admin.sponsors.length} sponsor CRM records & commercial finance docs`,
                  },
                  {
                    key: "programmeAndPolls" as const,
                    label: "Programme & Polls",
                    detail: `${admin.sessions.length} sessions · ${admin.speakers.length} speakers · ${admin.moderators.length} moderators · talent contacts · ${admin.polls.length} polls`,
                  },
                  {
                    key: "auditTrail" as const,
                    label: "Audit Log History",
                    detail: `${admin.auditLogs.length} historical audit entries (writes 1 fresh reset entry afterwards)`,
                  },
                  {
                    key: "resetPhaseToWaitlist" as const,
                    label: "Reset Phase & Release Toggles",
                    detail: "Resets phase to waitlist, hides topics/speakers release flags, clears scheduled launches & manual guards",
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start gap-2.5 border border-red-900/20 bg-white p-3"
                  >
                    <input
                      type="checkbox"
                      checked={cleanResetScopes[item.key]}
                      onChange={(e) =>
                        setCleanResetScopes((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="mt-1 h-4 w-4 accent-red-700"
                    />
                    <span className="min-w-0">
                      <span className="block font-space-grotesk text-[13px] font-bold text-black">
                        {item.label}
                      </span>
                      <span className="block font-switzer text-[12px] text-black/70">
                        {item.detail}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="font-space-mono text-[11px] text-red-900">
                  Tip: Download a Full Backup JSON below first if you want a snapshot before resetting.
                </p>
                <button
                  type="button"
                  disabled={!Object.values(cleanResetScopes).some(Boolean)}
                  onClick={() => {
                    const selectedNames = [
                      cleanResetScopes.attendeesAndPayments && "Attendees/Orders/Referrals + Seat Counters",
                      cleanResetScopes.inquiriesAndPartners && "Inquiries/Studios/Country Leads/DSAR",
                      cleanResetScopes.logsAndComms && "Email Queue/Finance Logs/Notifications/Security",
                      cleanResetScopes.sponsors && "Sponsors & Commercial Deals",
                      cleanResetScopes.programmeAndPolls && "Programme Sessions/Speakers/Moderators/Polls",
                      cleanResetScopes.auditTrail && "Audit Trail",
                      cleanResetScopes.resetPhaseToWaitlist && "Summit Phase -> Waitlist",
                    ].filter(Boolean);
                    onRequestConfirm({
                      level: 3,
                      title: "Execute Clean Database Reset?",
                      summary: `Permanently wipes: ${selectedNames.join(" · ")}.`,
                      typedWord: "RESET CLEAN",
                      requireReason: true,
                      minReasonLength: 4,
                      defaultReason: "Clean database reset from Admin Settings",
                      onConfirm: async (reason) => {
                        await admin.resetDatabaseCleanServer(cleanResetScopes, reason);
                      },
                    });
                  }}
                  className={ADMIN_BTN_DANGER}
                >
                  Run Clean Database Reset
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border border-red-700/40 bg-red-50 p-4">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold text-red-950">
                  Quick Reset: Attendees &amp; Orders Only ({admin.attendees.length} attendees · {admin.orders.length} orders)
                </p>
                <p className="font-switzer text-[13px] text-red-900">
                  Deletes only registrations, orders, referrals, and referral codes, and resets Free/Early-Bird seat counters back to their caps.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    level: 3,
                    title: "Reset Entire Attendee Database?",
                    summary: `Deletes ${admin.attendees.length} registration(s), ${admin.orders.length} order(s), and all referrals/codes, and restores Free (${config.freeCap ?? 100}) / Standard EB (${config.standardCap ?? 150}) / Pro EB (${config.proCap ?? 75}) seat counters.`,
                    typedWord: "RESET",
                    onConfirm: async (reason) => {
                      await admin.resetAttendeeDatabaseServer(reason);
                    },
                  })
                }
                className={ADMIN_BTN_DANGER}
              >
                Reset Attendee DB
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border border-[#6408cd]/40 bg-[#f4ebff] p-4">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold">
                  Export Full Console JSON Backup
                </p>
                <p className="font-switzer text-[13px] text-black/80">
                  Last backup: {config.lastBackupAt ? formatWatTimestamp(config.lastBackupAt) : "Not recorded"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void admin.exportFullBackupServer()}
                className={ADMIN_BTN_PRIMARY}
              >
                Download Full Backup JSON
              </button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

// ============================================================================
// SCREEN 14: AUDIT LOG
// ============================================================================
export function AuditLogScreen() {
  const admin = useAdminConsole();
  const { auditLogs, role } = admin;
  const isOwner = role === "owner";

  const [actorFilter, setActorFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [collectionFilter, setCollectionFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [targetFilter, setTargetFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);

  const uniqueActions = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.action))).sort(),
    [auditLogs],
  );
  const uniqueCollections = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.targetCollection))).sort(),
    [auditLogs],
  );

  const filtered = useMemo(() => {
    return auditLogs.filter((l) => {
      if (actorFilter && !l.actorEmail.toLowerCase().includes(actorFilter.toLowerCase())) return false;
      if (actionFilter && l.action !== actionFilter) return false;
      if (collectionFilter && l.targetCollection !== collectionFilter) return false;
      if (severityFilter && (l.severity || "info") !== severityFilter) return false;
      if (targetFilter && !l.targetId.toLowerCase().includes(targetFilter.toLowerCase()))
        return false;
      const d = (l.createdAt as { toDate?: () => Date } | undefined)?.toDate?.();
      const isoDay = d ? d.toISOString().slice(0, 10) : "";
      if (fromDate && isoDay && isoDay < fromDate) return false;
      if (toDate && isoDay && isoDay > toDate) return false;
      return true;
    });
  }, [actionFilter, actorFilter, auditLogs, collectionFilter, fromDate, severityFilter, targetFilter, toDate]);

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Comms & Settings · Audit Log"
        title="Audit Log & Redacted Diffs"
        subtitle="Passcodes & bank numbers are masked. Append-only immutable trail; Owner CSV exports are audited."
        actions={
          isOwner ? (
            <button
              type="button"
              onClick={() =>
                void admin.exportAuditCsvServer({
                  actor: actorFilter || undefined,
                  action: actionFilter || undefined,
                  targetCollection: collectionFilter || undefined,
                  severity: severityFilter || undefined,
                  fromDate: fromDate || undefined,
                  toDate: toDate || undefined,
                })
              }
              className={ADMIN_BTN_PRIMARY}
            >
              Export Filtered CSV (Owner)
            </button>
          ) : null
        }
      />

      <Card
        title="Filter Audit Trail"
        kicker={`${filtered.length} matching records`}
        collapsible
        defaultOpen={false}
      >
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <input
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            placeholder="Actor email..."
            className={ADMIN_INPUT}
          />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className={ADMIN_INPUT}
          >
            <option value="">All Actions</option>
            {uniqueActions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            className={ADMIN_INPUT}
          >
            <option value="">All Collections</option>
            {uniqueCollections.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className={ADMIN_INPUT}
          >
            <option value="">All Severities</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="high_risk">High Risk</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className={ADMIN_INPUT}
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className={ADMIN_INPUT}
          />
        </div>
        <input
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          placeholder="Filter by Target ID..."
          className={`${ADMIN_INPUT} mt-2.5 max-w-sm`}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card title="Events" kicker="UTC / WAT" className={selectedLog ? "lg:col-span-7" : "lg:col-span-12"}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left font-space-mono text-[12px]">
              <thead>
                <tr className="border-b border-black/15 bg-[#fafafa] text-[11px] uppercase text-black/70">
                  <th className="p-2">Time (WAT)</th>
                  <th className="p-2">Actor</th>
                  <th className="p-2">Severity</th>
                  <th className="p-2">Action &amp; Target</th>
                  <th className="p-2">Reason</th>
                  <th className="p-2">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {filtered.map((l) => (
                  <tr key={l.id} className={selectedLog?.id === l.id ? "bg-[#f4ebff]" : ""}>
                    <td className="whitespace-nowrap p-2">{formatWatTimestamp(l.createdAt)}</td>
                    <td className="p-2">
                      <p className="font-bold">{l.actorEmail}</p>
                      <p className="text-[11px] uppercase text-black/55">{l.actorRole}</p>
                    </td>
                    <td className="p-2">
                      <StatusPill
                        tone={
                          l.severity === "high_risk"
                            ? "red"
                            : l.severity === "warning"
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {l.severity || "info"}
                      </StatusPill>
                    </td>
                    <td className="p-2">
                      <p className="font-bold text-[#6408cd]">{l.action}</p>
                      <p className="text-[11px] text-black/65">
                        {l.targetCollection}/{l.targetId}
                      </p>
                    </td>
                    <td className="p-2 font-switzer text-[13px]">{l.reason}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(l)}
                        className="cursor-pointer font-space-mono text-[11px] uppercase text-[#6408cd] underline"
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

        {selectedLog ? (
          <Card
            title={`Inspect: ${selectedLog.action}`}
            kicker={`${selectedLog.targetCollection}/${selectedLog.targetId}`}
            className="lg:col-span-5"
            right={
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className={ADMIN_BTN_OUTLINE}
              >
                Close
              </button>
            }
          >
            <dl className="space-y-1.5 border-b border-black/15 pb-3 font-space-mono text-[11px]">
              <div className="flex justify-between">
                <dt className="text-black/60">WAT Time</dt>
                <dd>{formatWatTimestamp(selectedLog.createdAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-black/60">IP Address</dt>
                <dd>{selectedLog.ip || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-black/60">Request ID</dt>
                <dd>{selectedLog.requestId || "—"}</dd>
              </div>
              <div>
                <dt className="text-black/60">User Agent</dt>
                <dd className="break-all text-black/80">{selectedLog.userAgent || "—"}</dd>
              </div>
            </dl>
            <div className="mt-3 space-y-3">
              <div>
                <p className="font-space-mono text-[11px] font-bold uppercase text-black/65">
                  Before (Redacted)
                </p>
                <pre className="mt-1 max-h-48 overflow-auto border border-black/15 bg-[#f8f8f8] p-2 font-space-mono text-[11px]">
                  {selectedLog.beforeJson || "—"}
                </pre>
              </div>
              <div>
                <p className="font-space-mono text-[11px] font-bold uppercase text-black/65">
                  After (Redacted)
                </p>
                <pre className="mt-1 max-h-48 overflow-auto border border-black/15 bg-[#f8f8f8] p-2 font-space-mono text-[11px]">
                  {selectedLog.afterJson || "—"}
                </pre>
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
