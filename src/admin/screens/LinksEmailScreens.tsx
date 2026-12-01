import { useEffect, useMemo, useState } from "react";
import { DEFAULT_VAULT_LINK_DEFS } from "../defaults";
import {
  can,
  EMAIL_ALLOWED_PLACEHOLDERS,
  formatWatTimestamp,
  maskEmail,
  runEmailLint,
} from "../rbac";
import { useAdminConsole } from "../store";
import type {
  EmailSuppressionRecord,
  EmailTemplateRecord,
  VaultTestSimulationResult,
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
  SummaryStrip,
  TabBar,
  type ConfirmSpec,
} from "../components/AdminUi";

// ============================================================================
// SCREEN 9: LINKS VAULT
// ============================================================================
export function LinksVaultScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, vaultFree, vaultStandard, vaultPro, vaultLinkMeta, attendees } = admin;

  const metaMap = useMemo(
    () => new Map(vaultLinkMeta.map((m) => [m.key || m.id || "", m])),
    [vaultLinkMeta],
  );

  const [linkDrafts, setLinkDrafts] = useState<
    Record<string, { url: string; visibleFrom: "open" | "live" | "after" }>
  >({});
  const [streamNote, setStreamNote] = useState(vaultFree.streamNote || "");
  const [roundtableSchedule, setRoundtableSchedule] = useState(vaultPro.roundtableSchedule || "");
  const [certificateNote, setCertificateNote] = useState(vaultStandard.certificateNote || "");
  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeRevealed, setPasscodeRevealed] = useState(false);
  const [notifyPaidOnRotate, setNotifyPaidOnRotate] = useState(false);
  const [saving, setSaving] = useState(false);

  const [simPhase, setSimPhase] = useState<string>(config.phase);
  const [simResult, setSimResult] = useState<VaultTestSimulationResult | null>(null);
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [linkCat, setLinkCat] = useState<"all" | "live" | "replays" | "vault">("all");

  // Sync incoming Firestore vault data into editable state cleanly
  useEffect(() => {
    const initial: Record<string, { url: string; visibleFrom: "open" | "live" | "after" }> = {};
    for (const def of DEFAULT_VAULT_LINK_DEFS) {
      const meta = metaMap.get(def.key);
      let url = meta?.url || "";
      if (!url) {
        if (def.vaultDoc === "free") url = vaultFree.youtubeStreamUrl || "";
        else if (def.vaultDoc === "pro") {
          url = (vaultPro as unknown as Record<string, string>)[def.vaultField] || "";
        } else if (def.vaultField === "sessionReplays" && def.replaySlot) {
          url = vaultStandard.sessionReplays?.[def.replaySlot] || "";
        } else {
          url = (vaultStandard as unknown as Record<string, string>)[def.vaultField] || "";
        }
      }
      initial[def.key] = {
        url,
        visibleFrom: meta?.visibleFrom || def.defaultVisibleFrom,
      };
    }
    setLinkDrafts(initial);
    setStreamNote(vaultFree.streamNote || "");
    setRoundtableSchedule(vaultPro.roundtableSchedule || "");
    setCertificateNote(vaultStandard.certificateNote || "");
  }, [metaMap, vaultFree, vaultPro, vaultStandard]);

  const paidCount = useMemo(
    () =>
      attendees.filter(
        (a) =>
          (a.status === "paid_standard" || a.status === "paid_pro") &&
          !a.anonymised &&
          a.refundStatus !== "refunded",
      ).length,
    [attendees],
  );

  const lastTestFresh = useMemo(() => {
    if (!config.lastLinksTestAt) return false;
    const ms = Date.parse(config.lastLinksTestAt);
    return !Number.isNaN(ms) && Date.now() - ms < 24 * 3600_000;
  }, [config.lastLinksTestAt]);

  async function handleRevealPasscode() {
    if (passcodeRevealed) {
      setPasscodeRevealed(false);
      setPasscodeInput("");
      return;
    }
    const revealed = await admin.revealZoomPasscodeServer();
    if (revealed !== null) {
      setPasscodeInput(revealed);
      setPasscodeRevealed(true);
    }
  }

  function handleSaveLinks() {
    for (const def of DEFAULT_VAULT_LINK_DEFS) {
      const u = (linkDrafts[def.key]?.url || "").trim();
      if (u && !/^https:\/\//i.test(u)) {
        return;
      }
    }

    const doSave = async (reason?: string) => {
      setSaving(true);
      try {
        await admin.saveVaultAllServer({
          links: linkDrafts,
          streamNote,
          zoomPasscode: passcodeRevealed ? passcodeInput : vaultStandard.zoomPasscode || "",
          roundtableSchedule,
          certificateNote,
          notifyPaidOnRotate,
          reason,
        });
        setNotifyPaidOnRotate(false);
      } finally {
        setSaving(false);
      }
    };

    if (notifyPaidOnRotate) {
      onRequestConfirm({
        level: 2,
        title: "Rotate Link & Email Paid Attendees?",
        summary: `This updates the vault URLs and queues a live-access alert email to ${paidCount} active Standard/Pro attendee(s).`,
        requireReason: true,
        minReasonLength: 8,
        onConfirm: async (reason) => {
          await doSave(reason);
        },
      });
    } else {
      void doSave();
    }
  }

  const hasInvalidHttpUrl = DEFAULT_VAULT_LINK_DEFS.some((def) => {
    const u = (linkDrafts[def.key]?.url || "").trim();
    return Boolean(u) && !/^https:\/\//i.test(u);
  });

  const filteredLinkDefs = useMemo(() => {
    if (linkCat === "live") {
      return DEFAULT_VAULT_LINK_DEFS.filter(
        (d) => d.key.startsWith("youtube_") || d.key.startsWith("zoom_"),
      );
    }
    if (linkCat === "replays") {
      return DEFAULT_VAULT_LINK_DEFS.filter(
        (d) => d.key.startsWith("replay_") || d.key === "build_day_replay",
      );
    }
    if (linkCat === "vault") {
      return DEFAULT_VAULT_LINK_DEFS.filter(
        (d) =>
          !d.key.startsWith("youtube_") &&
          !d.key.startsWith("zoom_") &&
          !d.key.startsWith("replay_") &&
          d.key !== "build_day_replay",
      );
    }
    return DEFAULT_VAULT_LINK_DEFS;
  }, [linkCat]);

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Comms & Settings · Access Links"
        title="Access Links & Entitlements"
        subtitle="HTTPS-only room, replay, and vault links with tier simulation and audited passcode reveal."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={checkingLinks}
              onClick={async () => {
                setCheckingLinks(true);
                try {
                  await admin.bulkCheckVaultLinksServer();
                } finally {
                  setCheckingLinks(false);
                }
              }}
              className={ADMIN_BTN_OUTLINE}
            >
              {checkingLinks ? "Checking URLs…" : "Bulk Check Links"}
            </button>
            <button
              type="button"
              disabled={saving || hasInvalidHttpUrl}
              onClick={handleSaveLinks}
              className={ADMIN_BTN_PRIMARY}
            >
              {saving ? "Saving…" : "Save All Links"}
            </button>
          </div>
        }
      />

      {/* Readiness & 24h Test Guard Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/10 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={lastTestFresh ? "green" : "amber"}>
            {lastTestFresh ? "Links tested < 24h ✓" : "Test as tier required before Go Live"}
          </StatusPill>
          {config.lastLinksTestAt ? (
            <span className="font-space-mono text-[12px] text-black/65">
              Last test: {formatWatTimestamp(config.lastLinksTestAt)} ({config.lastLinksTestSummary || ""})
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={simPhase}
            onChange={(e) => setSimPhase(e.target.value)}
            aria-label="Simulation phase"
            className="rounded-md border border-black/15 bg-[#f8f8f8] px-2.5 py-1.5 font-space-mono text-[12px]"
          >
            <option value="waitlist">Phase: Waitlist</option>
            <option value="open">Phase: Open</option>
            <option value="live">Phase: Live</option>
            <option value="after">Phase: After</option>
          </select>
          <button
            type="button"
            onClick={async () => {
              const res = await admin.testVaultAsTierServer(simPhase);
              if (res) setSimResult(res);
            }}
            className={ADMIN_BTN_PRIMARY}
          >
            Test as Tier
          </button>
        </div>
      </div>

      {/* Entitlement Simulation Proof Panel */}
      {simResult ? (
        <Card
          title="Entitlement Simulation Proof"
          kicker={`Simulated Phase: ${simResult.phase.toUpperCase()}`}
          right={
            <StatusPill tone={simResult.passedAssertions ? "green" : "red"}>
              {simResult.passedAssertions ? "ALL ASSERTIONS PASS" : "LEAK DETECTED"}
            </StatusPill>
          }
        >
          <div className="mb-3 flex flex-wrap gap-2">
            {simResult.notes.map((n, i) => (
              <span
                key={i}
                className="rounded-md border border-black/10 bg-[#fafafa] px-2.5 py-1 font-space-mono text-[12px]"
              >
                {n}
              </span>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {simResult.tiers.map((t) => (
              <div key={t.tier} className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  {t.tier} ({t.allowedKeys.length} active)
                </p>
                {t.allowedKeys.length === 0 ? (
                  <p className="mt-2 font-switzer text-[13px] text-black/60">
                    No links exposed for this tier/phase.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 font-space-mono text-[11px] text-black">
                    {t.allowedKeys.map((k) => (
                      <li key={k}>✓ {k}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Zoom Passcode & Rotation Broadcast (Collapsible) */}
      <Card
        title="Passcode, Stream Notes & Link Rotation"
        kicker={vaultStandard.zoomPasscode ? "Zoom Passcode Set" : "No Passcode Set"}
        collapsible
        defaultOpen={false}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Zoom Meeting Passcode (Masked in audit diffs)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type={passcodeRevealed ? "text" : "password"}
                  value={passcodeRevealed ? passcodeInput : vaultStandard.zoomPasscode ? "••••••••" : ""}
                  disabled={!passcodeRevealed}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={passcodeRevealed ? "Enter Zoom passcode..." : "Click Reveal to view/edit"}
                  className={`${ADMIN_INPUT} flex-1`}
                />
                <button
                  type="button"
                  onClick={() => void handleRevealPasscode()}
                  className={ADMIN_BTN_OUTLINE}
                >
                  {passcodeRevealed ? "Hide" : "Reveal & Edit"}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                Free Stream Note
              </label>
              <input
                value={streamNote}
                onChange={(e) => setStreamNote(e.target.value)}
                placeholder="Stream starts 10:00 WAT on YouTube..."
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                  Roundtable Schedule (Pro)
                </label>
                <input
                  value={roundtableSchedule}
                  onChange={(e) => setRoundtableSchedule(e.target.value)}
                  placeholder="Sat 18 Sep · 16:00 WAT"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                  Certificate Vault Note
                </label>
                <input
                  value={certificateNote}
                  onChange={(e) => setCertificateNote(e.target.value)}
                  placeholder="Available after Day 2 close..."
                  className={ADMIN_INPUT}
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50/70 p-3">
              <input
                type="checkbox"
                checked={notifyPaidOnRotate}
                onChange={(e) => setNotifyPaidOnRotate(e.target.checked)}
                className="mt-0.5 size-4 accent-[#6408cd]"
              />
              <span className="font-switzer text-[13px] text-amber-950">
                <strong>Email paid attendees on Save</strong> — Use when rotating a leaked or dead Zoom
                URL ({paidCount} active paid attendees).
              </span>
            </label>
          </div>
        </div>
      </Card>

      {hasInvalidHttpUrl ? (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 font-space-mono text-[12px] font-bold text-red-900">
          BLOCKED: One or more non-empty URLs do not start with https://.
        </div>
      ) : null}

      <TabBar<typeof linkCat>
        active={linkCat}
        onChange={setLinkCat}
        tabs={[
          { id: "all", label: "All Links", count: DEFAULT_VAULT_LINK_DEFS.length },
          { id: "live", label: "Live Rooms", count: 5 },
          { id: "replays", label: "Replays", count: 7 },
          { id: "vault", label: "Vault & Certs", count: 6 },
        ]}
      />

      <Card
        title={`Access & Vault Links (${filteredLinkDefs.length})`}
        kicker="Server-Enforced Phase & Tier Visibility"
      >
        <p className="mb-3 font-switzer text-[13px] text-black/65">
          Links marked <strong>Live</strong> stay hidden before Live phase even for paid users.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-black/15 bg-[#fafafa] font-space-mono text-[11px] uppercase text-black/70">
                <th className="p-2.5">Key &amp; Resource</th>
                <th className="p-2.5">HTTPS URL</th>
                <th className="p-2.5">Visible From</th>
                <th className="p-2.5">Visible To</th>
                <th className="p-2.5">Health / Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 text-[13px]">
              {filteredLinkDefs.map((def) => {
                const draft = linkDrafts[def.key] || {
                  url: "",
                  visibleFrom: def.defaultVisibleFrom,
                };
                const meta = metaMap.get(def.key);
                const badUrl = Boolean(draft.url.trim()) && !/^https:\/\//i.test(draft.url.trim());
                return (
                  <tr key={def.key} className="hover:bg-[#fafafa]">
                    <td className="p-2.5 align-top">
                      <p className="font-space-grotesk font-bold text-black">{def.label}</p>
                      <p className="font-space-mono text-[11px] text-[#6408cd]">{def.key}</p>
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="url"
                        value={draft.url}
                        onChange={(e) =>
                          setLinkDrafts((prev) => ({
                            ...prev,
                            [def.key]: { ...draft, url: e.target.value },
                          }))
                        }
                        placeholder="https://..."
                        className={`${ADMIN_INPUT} ${badUrl ? "border-red-500 bg-red-50" : ""}`}
                      />
                    </td>
                    <td className="p-2.5 align-top">
                      <select
                        value={draft.visibleFrom}
                        onChange={(e) =>
                          setLinkDrafts((prev) => ({
                            ...prev,
                            [def.key]: {
                              ...draft,
                              visibleFrom: e.target.value as "open" | "live" | "after",
                            },
                          }))
                        }
                        className="rounded-md border border-black/15 bg-white px-2 py-2 font-space-mono text-[12px]"
                      >
                        <option value="open">Open</option>
                        <option value="live">Live</option>
                        <option value="after">After</option>
                      </select>
                    </td>
                    <td className="p-2.5 align-top font-space-mono text-[12px]">
                      <StatusPill
                        tone={
                          def.tierMin === "pro"
                            ? "purple"
                            : def.tierMin === "standard"
                              ? "amber"
                              : "green"
                        }
                      >
                        {def.visibleTo}
                      </StatusPill>
                    </td>
                    <td className="p-2.5 align-top font-space-mono text-[11px] text-black/70">
                      {meta?.lastCheckedStatus ? (
                        <p className={meta.lastCheckedOk ? "text-emerald-800" : "text-amber-800"}>
                          {meta.lastCheckedStatus}
                        </p>
                      ) : (
                        <p className="text-black/45">Not checked</p>
                      )}
                      {meta?.lastChangedAt ? (
                        <p className="mt-0.5 text-black/55">
                          {formatWatTimestamp(meta.lastChangedAt)} · {meta.lastChangedBy}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ============================================================================
// SCREEN 10: EMAIL & COMMS (Templates · Queue · Campaigns · Reminders · Suppression)
// ============================================================================
type EmailSubTab = "templates" | "queue" | "campaigns" | "reminders" | "suppression";

export function EmailCommsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const {
    role,
    config,
    emailTemplates,
    emailQueue,
    emailReminders,
    emailSuppression,
    attendees,
    savedViews,
  } = admin;

  const canTemplates = can(role, "email_templates");
  const canCampaigns = can(role, "email_send_segment");
  const canSuppressionRemove = role === "owner";
  const canSuppressionAdd = role === "owner" || role === "ops";

  const [tab, setTab] = useState<EmailSubTab>(canTemplates ? "templates" : "queue");

  // --- Tab A: Templates state ---
  const [selectedTplKey, setSelectedTplKey] = useState(
    emailTemplates[0]?.key || "waitlist_confirm",
  );
  const currentTpl = useMemo(
    () => emailTemplates.find((t) => t.key === selectedTplKey) || emailTemplates[0],
    [emailTemplates, selectedTplKey],
  );
  const [tplDraft, setTplDraft] = useState<EmailTemplateRecord | null>(currentTpl || null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [savingTpl, setSavingTpl] = useState(false);

  useEffect(() => {
    if (currentTpl) setTplDraft(currentTpl);
  }, [currentTpl]);

  const tplLint = useMemo(() => {
    if (!tplDraft) return [];
    return runEmailLint({
      key: tplDraft.key,
      category: tplDraft.category || "transactional",
      subject: tplDraft.subject,
      preheader: tplDraft.preheader || "",
      body: tplDraft.body,
      phase: config.phase,
    });
  }, [config.phase, tplDraft]);
  const tplHasBlocker = tplLint.some((i) => i.severity === "blocker");

  const tplHistory = useMemo(() => {
    if (!tplDraft?.versionsJson) return [];
    try {
      return JSON.parse(tplDraft.versionsJson) as {
        version: number;
        subject: string;
        preheader?: string;
        body: string;
        note: string;
        by: string;
        at: string;
      }[];
    } catch {
      return [];
    }
  }, [tplDraft]);

  // --- Tab C: Campaigns 5-step wizard state ---
  const [cmpStep, setCmpStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [cmpTplKey, setCmpTplKey] = useState(emailTemplates[0]?.key || "topics_released");
  const [cmpSubject, setCmpSubject] = useState("");
  const [cmpBody, setCmpBody] = useState("");
  const [cmpCategory, setCmpCategory] = useState<"transactional" | "marketing">("marketing");
  const [cmpSegment, setCmpSegment] = useState("waitlist");
  const [cmpCountry, setCmpCountry] = useState("");
  const [cmpStudio, setCmpStudio] = useState("");
  const [cmpTestSent, setCmpTestSent] = useState(false);
  const [cmpScheduleAt, setCmpScheduleAt] = useState("");
  const [cmpWarmup, setCmpWarmup] = useState(true);
  const [launchingCmp, setLaunchingCmp] = useState(false);

  useEffect(() => {
    const t = emailTemplates.find((x) => x.key === cmpTplKey);
    if (t) {
      setCmpSubject(t.subject);
      setCmpBody(t.body);
      setCmpCategory(t.category || "marketing");
      setCmpTestSent(false);
    }
  }, [cmpTplKey, emailTemplates]);

  const suppressedSet = useMemo(
    () => new Set(emailSuppression.map((s) => s.email.toLowerCase())),
    [emailSuppression],
  );

  const cmpAudienceAnalysis = useMemo(() => {
    let base = attendees.filter((a) => !a.anonymised && Boolean(a.email));
    if (cmpSegment === "waitlist") base = base.filter((a) => a.isWaitlisted);
    else if (cmpSegment === "waitlist_not_paid")
      base = base.filter((a) => a.isWaitlisted && a.status !== "paid_standard" && a.status !== "paid_pro");
    else if (cmpSegment === "free") base = base.filter((a) => a.status === "free_live");
    else if (cmpSegment === "standard") base = base.filter((a) => a.status === "paid_standard");
    else if (cmpSegment === "pro") base = base.filter((a) => a.status === "paid_pro");
    else if (cmpSegment === "all_paid")
      base = base.filter((a) => a.status === "paid_standard" || a.status === "paid_pro");
    else if (cmpSegment === "opt_in_only") base = base.filter((a) => a.updatesOptIn !== false);
    else if (cmpSegment.startsWith("view:")) {
      const sv = savedViews.find((v) => v.id === cmpSegment.slice(5));
      if (sv?.filters?.status) base = base.filter((a) => a.status === sv.filters.status);
    }

    if (cmpCountry.trim()) {
      const q = cmpCountry.trim().toLowerCase();
      base = base.filter((a) => (a.city || "").toLowerCase().includes(q));
    }
    if (cmpStudio.trim()) {
      const q = cmpStudio.trim().toLowerCase();
      base = base.filter((a) => (a.organization || "").toLowerCase().includes(q));
    }

    const excludedSuppressed = base.filter((a) => suppressedSet.has(a.email.toLowerCase()));
    const nonSuppressed = base.filter((a) => !suppressedSet.has(a.email.toLowerCase()));
    const excludedConsent =
      cmpCategory === "marketing" ? nonSuppressed.filter((a) => a.updatesOptIn === false) : [];
    const eligible =
      cmpCategory === "marketing"
        ? nonSuppressed.filter((a) => a.updatesOptIn !== false)
        : nonSuppressed;

    return {
      matchedTotal: base.length,
      excludedSuppressedCount: excludedSuppressed.length,
      excludedConsentCount: excludedConsent.length,
      eligible,
    };
  }, [attendees, cmpCategory, cmpCountry, cmpSegment, cmpStudio, savedViews, suppressedSet]);

  // --- Tab B: Queue metrics ---
  const queueMetrics = useMemo(() => {
    const queued = emailQueue.filter((q) => q.status === "queued" || q.status === "sending");
    const sent = emailQueue.filter((q) => q.status === "sent");
    const failed = emailQueue.filter((q) => q.status === "failed");
    const skipped = emailQueue.filter(
      (q) => q.status === "suppressed" || q.status === "skipped_no_consent",
    );
    return { queued, sent, failed, skipped };
  }, [emailQueue]);

  // --- Tab E: Suppression ---
  const [supQuery, setSupQuery] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supReason, setSupReason] = useState<EmailSuppressionRecord["reason"]>("unsubscribed");
  const [supNote, setSupNote] = useState("");

  const filteredSuppression = useMemo(() => {
    const q = supQuery.trim().toLowerCase();
    if (!q) return emailSuppression;
    return emailSuppression.filter(
      (s) =>
        s.email.toLowerCase().includes(q) ||
        s.reason.toLowerCase().includes(q) ||
        (s.note || "").toLowerCase().includes(q),
    );
  }, [emailSuppression, supQuery]);

  async function launchCampaignNow() {
    const count = cmpAudienceAnalysis.eligible.length;
    const execute = async (reason?: string) => {
      setLaunchingCmp(true);
      try {
        const res = await admin.enqueueEmailServer({
          mode: "campaign",
          templateKey: cmpTplKey,
          category: cmpCategory,
          subject: cmpSubject,
          body: cmpBody,
          segment: cmpSegment,
          recipients: cmpAudienceAnalysis.eligible.map((a) => ({
            uid: a.uid,
            email: a.email,
            displayName: a.displayName,
            tier: a.status,
            updatesOptIn: a.updatesOptIn,
            anonymised: a.anonymised,
          })),
          scheduledFor: cmpScheduleAt || undefined,
          stagedWarmup: cmpWarmup,
          reason,
        });
        if (res.ok) {
          setTab("queue");
          setCmpStep(1);
        }
      } finally {
        setLaunchingCmp(false);
      }
    };

    if (count > 1000) {
      onRequestConfirm({
        level: 3,
        title: `Send Campaign to ${count} Attendees?`,
        summary: `High-volume broadcast (>1,000 recipients). Requires step-up authentication and typed confirmation.`,
        typedWord: "SEND",
        requireReason: true,
        minReasonLength: 10,
        onConfirm: async (reason) => {
          await execute(reason);
        },
      });
    } else if (count > 200) {
      onRequestConfirm({
        level: 2,
        title: `Queue Campaign to ${count} Attendees?`,
        summary: `Category: ${cmpCategory.toUpperCase()} · Warm-up: ${cmpWarmup ? "Staged 50 -> 200 -> rest" : "Immediate"}`,
        requireReason: true,
        minReasonLength: 8,
        onConfirm: async (reason) => {
          await execute(reason);
        },
      });
    } else {
      await execute(`Campaign to ${count} attendees (${cmpSegment})`);
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Comms & Settings · Email"
        title="Email & Campaigns"
        subtitle="Templates, sending queue, segmented campaigns, reminders, and suppression list."
      />

      <TabBar<EmailSubTab>
        active={tab}
        onChange={setTab}
        tabs={[
          ...(canTemplates ? [{ id: "templates" as const, label: "Templates" }] : []),
          { id: "queue", label: "Queue", count: queueMetrics.queued.length },
          ...(canCampaigns ? [{ id: "campaigns" as const, label: "Campaigns" }] : []),
          ...(canTemplates
            ? [{ id: "reminders" as const, label: "Reminders", count: emailReminders.length }]
            : []),
          { id: "suppression", label: "Suppression", count: emailSuppression.length },
        ]}
      />

      {/* TAB A: TEMPLATES */}
      {tab === "templates" && tplDraft ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card title="Templates" kicker={`${emailTemplates.length} Fixed Categories`} className="lg:col-span-4">
            <div className="space-y-1.5">
              {emailTemplates.map((t) => {
                const active = t.key === tplDraft.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelectedTplKey(t.key)}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? "border-black bg-[#121212] text-[#e2ff51]"
                        : "border-black/10 bg-white text-black hover:bg-[#fafafa]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-space-grotesk text-[13px] font-bold">{t.name}</p>
                      <p className="font-space-mono text-[11px] opacity-75">
                        {t.key} · {t.category || "transactional"}
                      </p>
                    </div>
                    {t.paused ? <StatusPill tone="amber">Paused</StatusPill> : null}
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="space-y-4 lg:col-span-8">
            <Card
              title={tplDraft.name}
              kicker={`v${tplDraft.version || 1} · Category: ${(tplDraft.category || "transactional").toUpperCase()} (Locked)`}
              right={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void admin.enqueueEmailServer({
                        mode: "test",
                        templateKey: tplDraft.key,
                        category: tplDraft.category || "transactional",
                        subject: `[TEST] ${tplDraft.subject}`,
                        body: tplDraft.body,
                      })
                    }
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Send Test to Me
                  </button>
                  <button
                    type="button"
                    disabled={savingTpl || tplHasBlocker}
                    onClick={async () => {
                      setSavingTpl(true);
                      try {
                        await admin.saveEmailTemplateServer(tplDraft);
                      } finally {
                        setSavingTpl(false);
                      }
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    {savingTpl ? "Saving…" : "Save Template"}
                  </button>
                </div>
              }
            >
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 flex justify-between font-space-mono text-[11px] font-bold uppercase">
                      <span>Subject</span>
                      <span className={tplDraft.subject.length > 70 ? "text-red-700" : "text-black/60"}>
                        {tplDraft.subject.length}/70
                      </span>
                    </label>
                    <input
                      value={tplDraft.subject}
                      onChange={(e) => setTplDraft({ ...tplDraft, subject: e.target.value })}
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label className="mb-1 flex justify-between font-space-mono text-[11px] font-bold uppercase">
                      <span>Preheader</span>
                      <span
                        className={
                          (tplDraft.preheader || "").length > 110 ? "text-red-700" : "text-black/60"
                        }
                      >
                        {(tplDraft.preheader || "").length}/110
                      </span>
                    </label>
                    <input
                      value={tplDraft.preheader || ""}
                      onChange={(e) => setTplDraft({ ...tplDraft, preheader: e.target.value })}
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                    Body (Allowed placeholders: {EMAIL_ALLOWED_PLACEHOLDERS.join(" ")})
                  </label>
                  <textarea
                    rows={8}
                    value={tplDraft.body}
                    onChange={(e) => setTplDraft({ ...tplDraft, body: e.target.value })}
                    className={ADMIN_TEXTAREA}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-space-mono text-[11px] font-bold uppercase">
                      Version Change Note
                    </label>
                    <input
                      value={tplDraft.lastChangeNote || ""}
                      onChange={(e) => setTplDraft({ ...tplDraft, lastChangeNote: e.target.value })}
                      placeholder="Short note for version history..."
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-black/10 bg-[#fafafa] px-3 py-2">
                    <input
                      type="checkbox"
                      checked={tplDraft.paused}
                      onChange={(e) => setTplDraft({ ...tplDraft, paused: e.target.checked })}
                      className="size-4 accent-[#6408cd]"
                    />
                    <span className="font-space-mono text-[12px] font-bold uppercase">
                      Pause automated sends for this template
                    </span>
                  </label>
                </div>

                {/* Email Lint Engine */}
                <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                  <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                    Email Lint Checks
                  </p>
                  {tplLint.length === 0 ? (
                    <p className="mt-1 font-space-mono text-[12px] text-emerald-800">
                      ✓ All checks clear — subject, preheader, placeholders &amp; phase guard valid.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1">
                      {tplLint.map((iss, idx) => (
                        <li
                          key={idx}
                          className={`font-space-mono text-[12px] ${
                            iss.severity === "blocker" ? "font-bold text-red-700" : "text-amber-800"
                          }`}
                        >
                          [{iss.severity.toUpperCase()}] {iss.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Desktop / Mobile Preview */}
                <div className="rounded-lg border border-black/10 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="font-space-mono text-[11px] font-bold uppercase text-black/65">
                      Rendered Preview
                    </p>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewMode("desktop")}
                        className={`rounded-md px-2 py-0.5 font-space-mono text-[11px] ${
                          previewMode === "desktop" ? "bg-black text-[#e2ff51]" : "bg-[#f2f2f2]"
                        }`}
                      >
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode("mobile")}
                        className={`rounded-md px-2 py-0.5 font-space-mono text-[11px] ${
                          previewMode === "mobile" ? "bg-black text-[#e2ff51]" : "bg-[#f2f2f2]"
                        }`}
                      >
                        375px Mobile
                      </button>
                    </div>
                  </div>
                  <div
                    className={`rounded-lg border border-black/10 bg-white p-4 ${
                      previewMode === "mobile" ? "mx-auto max-w-[340px]" : "w-full"
                    }`}
                  >
                    <p className="font-space-grotesk text-[15px] font-bold text-black">
                      {tplDraft.subject}
                    </p>
                    {tplDraft.preheader ? (
                      <p className="mt-0.5 font-switzer text-[12px] text-black/55">
                        {tplDraft.preheader}
                      </p>
                    ) : null}
                    <pre className="mt-3 whitespace-pre-wrap font-switzer text-[13px] leading-relaxed text-black/85">
                      {tplDraft.body}
                    </pre>
                  </div>
                </div>

                {tplHistory.length > 0 ? (
                  <div className="border-t border-black/10 pt-3">
                    <p className="mb-2 font-space-mono text-[11px] font-bold uppercase text-black/65">
                      Version History
                    </p>
                    <div className="space-y-1.5">
                      {tplHistory.map((h) => (
                        <div
                          key={h.version}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-[#fafafa] px-2.5 py-1.5 text-[12px]"
                        >
                          <span className="font-space-mono">
                            v{h.version} · {h.note} ({h.by})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setTplDraft({
                                ...tplDraft,
                                subject: h.subject,
                                preheader: h.preheader || "",
                                body: h.body,
                                lastChangeNote: `Restored from v${h.version}`,
                              })
                            }
                            className="cursor-pointer font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                          >
                            Load Draft
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {/* TAB B: QUEUE */}
      {tab === "queue" ? (
        <div className="space-y-4">
          <SummaryStrip
            items={[
              { label: "Queued", value: queueMetrics.queued.length },
              { label: "Sent", value: queueMetrics.sent.length },
              { label: "Failed", value: queueMetrics.failed.length, tone: queueMetrics.failed.length > 0 ? "red" : "default" },
              { label: "Suppressed / Opt-Out", value: queueMetrics.skipped.length, tone: queueMetrics.skipped.length > 0 ? "amber" : "default" },
            ]}
          />

          <Card
            title="Dispatch Queue"
            kicker={config.emailQueuePaused ? "QUEUE PAUSED" : "QUEUE ACTIVE"}
            right={
              canCampaigns ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        level: 2,
                        title: config.emailQueuePaused ? "Resume Email Queue?" : "Pause Email Queue?",
                        summary: config.emailQueuePaused
                          ? "Allows due queued and scheduled campaign items to send."
                          : "Stops automated queue draining until resumed.",
                        onConfirm: async (reason) => {
                          await admin.updateSummitConfigAudited(
                            { emailQueuePaused: !config.emailQueuePaused },
                            "toggle_email_queue_pause",
                            reason || "Toggled email queue pause state",
                          );
                        },
                      })
                    }
                    className={config.emailQueuePaused ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                  >
                    {config.emailQueuePaused ? "Resume Queue" : "Pause Queue"}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(config.emailQueuePaused)}
                    onClick={() => void admin.processEmailQueueServer()}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Process Due Items
                  </button>
                </div>
              ) : null
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#fafafa] text-[11px] uppercase text-black/70">
                    <th className="p-2">Template &amp; Subject</th>
                    <th className="p-2">Recipient</th>
                    <th className="p-2">Category</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Scheduled (WAT)</th>
                    <th className="p-2">Attempts / Error</th>
                    <th className="p-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {emailQueue.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center font-switzer text-[13px] text-black/60">
                        Queue is empty. Test sends, rotations, and campaigns appear here.
                      </td>
                    </tr>
                  ) : (
                    emailQueue.map((item) => (
                      <tr key={item.id}>
                        <td className="p-2">
                          <p className="font-bold text-black">{item.templateKey}</p>
                          <p className="max-w-[240px] truncate text-[11px] text-black/65">
                            {item.subject}
                          </p>
                        </td>
                        <td className="p-2">{item.maskedEmail}</td>
                        <td className="p-2 uppercase">{item.category}</td>
                        <td className="p-2">
                          <StatusPill
                            tone={
                              item.status === "sent"
                                ? "green"
                                : item.status === "failed"
                                  ? "red"
                                  : item.status === "queued"
                                    ? "purple"
                                    : "amber"
                            }
                          >
                            {item.status}
                          </StatusPill>
                        </td>
                        <td className="p-2">{formatWatTimestamp(item.scheduledFor || item.createdAt)}</td>
                        <td className="p-2">
                          <span>{item.attempts}x</span>
                          {item.lastError ? (
                            <p className="max-w-[180px] truncate text-[11px] text-red-700">
                              {item.lastError}
                            </p>
                          ) : null}
                        </td>
                        <td className="p-2">
                          {item.status === "failed" && canCampaigns ? (
                            <button
                              type="button"
                              onClick={() => void admin.retryEmailQueueServer(item.id)}
                              className="cursor-pointer font-space-mono text-[11px] uppercase text-[#6408cd] underline"
                            >
                              Retry
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB C: CAMPAIGNS (5-Step Wizard) */}
      {tab === "campaigns" && canCampaigns ? (
        <Card
          title="5-Step Campaign Wizard"
          kicker={`Step ${cmpStep} of 5 · Opt-in & Suppression Enforced`}
        >
          <div className="mb-5 grid grid-cols-2 gap-1.5 font-space-mono text-[11px] sm:grid-cols-5">
            {[
              "1. Template",
              "2. Segment",
              "3. Audience",
              "4. Test First",
              "5. Schedule",
            ].map((lbl, idx) => {
              const stepNum = (idx + 1) as 1 | 2 | 3 | 4 | 5;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setCmpStep(stepNum)}
                  className={`rounded-md border px-2 py-1.5 text-center font-bold uppercase transition ${
                    cmpStep === stepNum
                      ? "border-black bg-[#121212] text-[#e2ff51]"
                      : cmpStep > stepNum
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-black/15 bg-white text-black/65 hover:bg-[#fafafa]"
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          {cmpStep === 1 ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Base Template
                  </label>
                  <select
                    value={cmpTplKey}
                    onChange={(e) => setCmpTplKey(e.target.value)}
                    className={ADMIN_INPUT}
                  >
                    {emailTemplates.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name} ({t.category || "transactional"})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Category Rule (Locked from Template)
                  </label>
                  <div className="border border-black/20 bg-[#f6f6f6] px-3 py-2 font-space-mono text-[12px] uppercase">
                    {cmpCategory} —{" "}
                    {cmpCategory === "marketing"
                      ? "Strictly skips updatesOptIn=false & adds unsubscribe link"
                      : "Transactional (skips suppressed & anonymised)"}
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                  Campaign Subject
                </label>
                <input
                  value={cmpSubject}
                  onChange={(e) => setCmpSubject(e.target.value)}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                  Body Copy
                </label>
                <textarea
                  rows={6}
                  value={cmpBody}
                  onChange={(e) => setCmpBody(e.target.value)}
                  className={ADMIN_TEXTAREA}
                />
              </div>
              <button type="button" onClick={() => setCmpStep(2)} className={ADMIN_BTN_PRIMARY}>
                Next: Choose Segment →
              </button>
            </div>
          ) : null}

          {cmpStep === 2 ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Audience Segment
                  </label>
                  <select
                    value={cmpSegment}
                    onChange={(e) => setCmpSegment(e.target.value)}
                    className={ADMIN_INPUT}
                  >
                    <option value="waitlist">Waitlist (All)</option>
                    <option value="waitlist_not_paid">Waitlist (Not Yet Paid)</option>
                    <option value="free">Free Live Pass Holders</option>
                    <option value="standard">Standard Pass Holders</option>
                    <option value="pro">Pro Pass Holders</option>
                    <option value="all_paid">All Paid Passes (Standard + Pro)</option>
                    <option value="opt_in_only">All Updates Opt-In</option>
                    {savedViews.map((sv) => (
                      <option key={sv.id} value={`view:${sv.id}`}>
                        Saved View: {sv.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Filter City / Country (Optional)
                  </label>
                  <input
                    value={cmpCountry}
                    onChange={(e) => setCmpCountry(e.target.value)}
                    placeholder="e.g. Lagos, Nairobi..."
                    className={ADMIN_INPUT}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Filter Studio (Optional)
                  </label>
                  <input
                    value={cmpStudio}
                    onChange={(e) => setCmpStudio(e.target.value)}
                    placeholder="Studio name..."
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setCmpStep(1)} className={ADMIN_BTN_OUTLINE}>
                  ← Back
                </button>
                <button type="button" onClick={() => setCmpStep(3)} className={ADMIN_BTN_PRIMARY}>
                  Next: Verify Audience Count →
                </button>
              </div>
            </div>
          ) : null}

          {cmpStep === 3 ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="border border-black/15 bg-[#f6f6f6] p-3">
                  <p className="font-space-mono text-[11px] uppercase text-black/60">Matched</p>
                  <p className="font-jost text-[28px]">{cmpAudienceAnalysis.matchedTotal}</p>
                </div>
                <div className="border border-black/15 bg-[#f6f6f6] p-3">
                  <p className="font-space-mono text-[11px] uppercase text-black/60">
                    Excluded (Suppressed / No Opt-In)
                  </p>
                  <p className="font-jost text-[28px] text-amber-800">
                    {cmpAudienceAnalysis.excludedSuppressedCount +
                      cmpAudienceAnalysis.excludedConsentCount}
                  </p>
                </div>
                <div className="border border-[#6408cd] bg-[#f4ebff] p-3">
                  <p className="font-space-mono text-[11px] uppercase text-[#6408cd]">
                    Will Receive Campaign
                  </p>
                  <p className="font-jost text-[28px] text-[#6408cd]">
                    {cmpAudienceAnalysis.eligible.length}
                  </p>
                </div>
              </div>

              <div className="border border-black/15 p-3">
                <p className="font-space-mono text-[11px] font-bold uppercase text-black/65">
                  5 Masked Sample Recipients
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {cmpAudienceAnalysis.eligible.slice(0, 5).map((a) => (
                    <span
                      key={a.uid}
                      className="border border-black/20 bg-white px-2.5 py-1 font-space-mono text-[12px]"
                    >
                      {maskEmail(a.email)} ({a.status})
                    </span>
                  ))}
                  {cmpAudienceAnalysis.eligible.length === 0 ? (
                    <span className="font-switzer text-[13px] text-red-700">
                      Zero eligible recipients match this filter.
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => setCmpStep(2)} className={ADMIN_BTN_OUTLINE}>
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={cmpAudienceAnalysis.eligible.length === 0}
                  onClick={() => setCmpStep(4)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Next: Mandatory Test Send →
                </button>
              </div>
            </div>
          ) : null}

          {cmpStep === 4 ? (
            <div className="space-y-4">
              <div className="border border-amber-700/40 bg-amber-50 p-4">
                <p className="font-space-mono text-[12px] font-bold uppercase text-amber-950">
                  Mandatory Gate: Send a Test Copy First
                </p>
                <p className="mt-1 font-switzer text-[13px] text-amber-950">
                  Every campaign must send a test copy to your own admin inbox before Step 5 unlocks.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await admin.enqueueEmailServer({
                      mode: "test",
                      templateKey: cmpTplKey,
                      category: cmpCategory,
                      subject: `[CAMPAIGN TEST] ${cmpSubject}`,
                      body: cmpBody,
                    });
                    if (res.ok) setCmpTestSent(true);
                  }}
                  className={`${ADMIN_BTN_PRIMARY} mt-3`}
                >
                  {cmpTestSent ? "Test Sent ✓ (Send Again)" : "Send Test to My Inbox"}
                </button>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => setCmpStep(3)} className={ADMIN_BTN_OUTLINE}>
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={!cmpTestSent}
                  onClick={() => setCmpStep(5)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Next: Schedule &amp; Launch →
                </button>
              </div>
            </div>
          ) : null}

          {cmpStep === 5 ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-space-mono text-[12px] font-bold uppercase">
                    Schedule Send Time (Blank = Send Now)
                  </label>
                  <input
                    type="datetime-local"
                    value={cmpScheduleAt}
                    onChange={(e) => setCmpScheduleAt(e.target.value)}
                    className={ADMIN_INPUT}
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 self-end border border-black/20 bg-[#f6f6f6] p-2.5">
                  <input
                    type="checkbox"
                    checked={cmpWarmup}
                    onChange={(e) => setCmpWarmup(e.target.checked)}
                    className="size-4 accent-[#6408cd]"
                  />
                  <span className="font-switzer text-[13px]">
                    <strong>Staged-send warm-up</strong> (50 now · 200 @ +15m · rest @ +30m)
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setCmpStep(4)} className={ADMIN_BTN_OUTLINE}>
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={launchingCmp || cmpAudienceAnalysis.eligible.length === 0}
                  onClick={() => void launchCampaignNow()}
                  className={ADMIN_BTN_PRIMARY}
                >
                  {launchingCmp
                    ? "Queueing…"
                    : `Queue Campaign (${cmpAudienceAnalysis.eligible.length} recipients)`}
                </button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* TAB D: REMINDERS */}
      {tab === "reminders" && canTemplates ? (
        <Card
          title="Automated Event Reminders (48h · 24h · 1h)"
          kicker="Build Day · Day 1 · Day 2 (WAT Schedule)"
          right={
            canCampaigns ? (
              <button
                type="button"
                onClick={() => void admin.regenerateRemindersServer()}
                className={ADMIN_BTN_PRIMARY}
              >
                Regenerate All 9 Reminders
              </button>
            ) : null
          }
        >
          {emailReminders.length === 0 ? (
            <p className="py-6 text-center font-switzer text-[14px] text-black/65">
              No reminders generated yet. Click <strong>Regenerate All 9 Reminders</strong> above to
              compute 48h, 24h &amp; 1h send schedules in WAT.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {emailReminders
                .slice()
                .sort((a, b) => a.sendAtIso.localeCompare(b.sendAtIso))
                .map((rem) => (
                  <div key={rem.id} className="rounded-lg border border-black/10 bg-[#fafafa] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-space-grotesk text-[14px] font-bold text-black">
                        {rem.label}
                      </p>
                      <StatusPill tone={rem.paused ? "amber" : "green"}>
                        {rem.paused ? "Paused" : rem.status}
                      </StatusPill>
                    </div>
                    <p className="mt-1 font-space-mono text-[12px] text-[#6408cd]">{rem.sendAtWat}</p>
                    <p className="mt-0.5 font-space-mono text-[11px] text-black/60">
                      Template: {rem.templateKey}
                    </p>
                    {canCampaigns ? (
                      <button
                        type="button"
                        onClick={() => void admin.toggleReminderServer(rem.id, !rem.paused)}
                        className={`${ADMIN_BTN_OUTLINE} mt-3 w-full py-1.5 text-[11px]`}
                      >
                        {rem.paused ? "Resume Reminder" : "Pause Reminder"}
                      </button>
                    ) : null}
                  </div>
                ))}
            </div>
          )}
        </Card>
      ) : null}

      {/* TAB E: SUPPRESSION LIST */}
      {tab === "suppression" ? (
        <div className="space-y-4">
          {canSuppressionAdd ? (
            <Card title="Add to Suppression List" kicker="Blocks Future Sends">
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  placeholder="address@firm.com"
                  className={ADMIN_INPUT}
                />
                <select
                  value={supReason}
                  onChange={(e) =>
                    setSupReason(e.target.value as EmailSuppressionRecord["reason"])
                  }
                  className={ADMIN_INPUT}
                >
                  <option value="unsubscribed">Unsubscribed</option>
                  <option value="bounced">Hard Bounced</option>
                  <option value="complaint">Spam Complaint (Alerts Owner)</option>
                  <option value="deleted">GDPR Deleted</option>
                  <option value="manual">Manual Block</option>
                </select>
                <input
                  value={supNote}
                  onChange={(e) => setSupNote(e.target.value)}
                  placeholder="Optional note..."
                  className={ADMIN_INPUT}
                />
                <button
                  type="button"
                  disabled={!supEmail.includes("@")}
                  onClick={async () => {
                    const ok = await admin.addSuppressionServer(supEmail, supReason, supNote);
                    if (ok) {
                      setSupEmail("");
                      setSupNote("");
                    }
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Add Suppression
                </button>
              </div>
            </Card>
          ) : null}

          <Card title={`Suppression List (${filteredSuppression.length})`} kicker="Audit Protected">
            <input
              type="search"
              value={supQuery}
              onChange={(e) => setSupQuery(e.target.value)}
              placeholder="Search suppressed email or reason..."
              className={`${ADMIN_INPUT} mb-3 max-w-md`}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#fafafa] text-[11px] uppercase text-black/70">
                    <th className="p-2">Email</th>
                    <th className="p-2">Reason</th>
                    <th className="p-2">Note</th>
                    <th className="p-2">Added By</th>
                    <th className="p-2">Owner Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {filteredSuppression.map((s) => (
                    <tr key={s.id}>
                      <td className="p-2 font-bold">{s.email}</td>
                      <td className="p-2">
                        <StatusPill tone={s.reason === "complaint" ? "red" : "amber"}>
                          {s.reason}
                        </StatusPill>
                      </td>
                      <td className="p-2 font-switzer">{s.note || "—"}</td>
                      <td className="p-2">{s.addedBy}</td>
                      <td className="p-2">
                        {canSuppressionRemove ? (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestConfirm({
                                level: 2,
                                title: `Remove ${s.email} from Suppression?`,
                                summary: "Owner-only action. Requires a written reason recorded to Audit Log.",
                                requireReason: true,
                                minReasonLength: 5,
                                onConfirm: async (reason) => {
                                  await admin.removeSuppressionServer(s.id, reason);
                                },
                              })
                            }
                            className="cursor-pointer font-space-mono text-[11px] uppercase text-red-700 underline"
                          >
                            Remove (Owner)
                          </button>
                        ) : (
                          <span className="text-black/45">Owner only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
