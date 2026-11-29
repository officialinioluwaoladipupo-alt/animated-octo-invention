import { useEffect, useState } from "react";
import { can, maskEmail } from "../rbac";
import { useAdminConsole, type ExtendedVaultPro, type ExtendedVaultStandard } from "../store";
import type { EmailTemplateRecord } from "../types";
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

export function LinksVaultScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { vaultFree, vaultStandard, vaultPro, attendees, config } = admin;

  const [freeForm, setFreeForm] = useState(vaultFree);
  const [stdForm, setStdForm] = useState<ExtendedVaultStandard>(vaultStandard);
  const [proForm, setProForm] = useState<ExtendedVaultPro>(vaultPro);
  const [passcodeRevealed, setPasscodeRevealed] = useState(false);
  const [simTier, setSimTier] = useState<"waitlist" | "free" | "standard" | "pro">("standard");

  useEffect(() => setFreeForm(vaultFree), [vaultFree]);
  useEffect(() => setStdForm(vaultStandard), [vaultStandard]);
  useEffect(() => setProForm(vaultPro), [vaultPro]);

  async function revealPasscode() {
    setPasscodeRevealed((prev) => !prev);
    if (!passcodeRevealed) {
      await admin.writeAudit({
        action: "reveal_zoom_passcode",
        targetCollection: "vault",
        targetId: "standard",
        reason: "Admin viewed unmasked Zoom room passcode",
      });
    }
  }

  function rotateZoomLink() {
    const paidEmails = attendees
      .filter((a) => a.status === "paid_standard" || a.status === "paid_pro")
      .map((a) => a.email);
    onRequestConfirm({
      level: 2,
      title: "Rotate Live Zoom Room Link",
      summary: `Replaces the primary Zoom URL and offers instant re-notification to ${paidEmails.length} paid attendees.`,
      requireReason: true,
      defaultReason: "Security rotation of Zoom join link",
      onConfirm: async (reason) => {
        await admin.saveLinksVault("standard", stdForm, reason);
        if (paidEmails.length > 0 && stdForm.zoomJoinUrl) {
          await admin.sendAdminEmail({
            mode: "single",
            to: paidEmails.slice(0, 50),
            subject: "[CTRL] + BUILD 2027 — Updated Zoom Room Link",
            text: `Hi,\n\nWe updated the live Zoom link for security.\nNew link: ${stdForm.zoomJoinUrl}\nPasscode: ${stdForm.zoomPasscode}\n\n— [CTRL] + BUILD Team`,
          });
        }
      },
    });
  }

  const completeness = [
    { label: "youtube_live (Free+)", ok: Boolean(freeForm.youtubeStreamUrl) },
    { label: "zoom_summit_day1 (Standard+)", ok: Boolean(stdForm.zoomJoinUrl) },
    { label: "zoom_build_day (Standard+)", ok: Boolean(stdForm.zoomBuildDayUrl) },
    { label: "replay_playlist (After)", ok: Boolean(stdForm.replayPlaylistUrl) },
    { label: "workshop (Standard+)", ok: Boolean(stdForm.workshopJoinUrl) },
    { label: "downloads (Standard+)", ok: Boolean(stdForm.resourcePackUrl) },
    { label: "roundtable (Pro)", ok: Boolean(proForm.roundtableUrl) },
    { label: "directory (Pro)", ok: Boolean(proForm.directoryUrl) },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Entitlements"
        title="Links Vault & Entitlement Tester"
        subtitle="Strict HTTPS links served dynamically by pass tier. Passcode reveals are audit-logged."
      />

      {/* Phase Completeness & Entitlement Simulator */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Phase Completeness Check" kicker={`Current Phase: ${config.phase}`}>
          <div className="grid grid-cols-2 gap-2">
            {completeness.map((c) => (
              <div key={c.label} className="flex items-center justify-between border border-black/15 px-2.5 py-1.5">
                <span className="truncate font-space-mono text-[11px]">{c.label}</span>
                <StatusPill tone={c.ok ? "green" : "amber"}>{c.ok ? "SET" : "EMPTY"}</StatusPill>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Test as Tier Simulator" kicker="Access Verification">
          <div className="flex flex-wrap gap-2">
            {(["waitlist", "free", "standard", "pro"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSimTier(t)}
                className={simTier === t ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
              >
                {t}
              </button>
            ))}
          </div>
          <ul className="mt-3 space-y-1 border-t border-black/10 pt-2.5 font-space-mono text-[12px]">
            <li>YouTube Live: {simTier === "waitlist" ? "LOCKED" : freeForm.youtubeStreamUrl || "Pending URL"}</li>
            <li>
              Zoom &amp; Replays &amp; Workshop:{" "}
              {simTier === "standard" || simTier === "pro"
                ? stdForm.zoomJoinUrl || "Pending URL"
                : "LOCKED (Standard+)"}
            </li>
            <li>
              Roundtable &amp; Builder Directory:{" "}
              {simTier === "pro" ? proForm.roundtableUrl || "Pending URL" : "LOCKED (Pro only)"}
            </li>
          </ul>
        </Card>
      </div>

      {/* Vault Tier Forms */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Free Live Tier" kicker="vault/free">
          <div className="space-y-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">youtube_live (HTTPS)</span>
              <input
                type="url"
                value={freeForm.youtubeStreamUrl}
                onChange={(e) => setFreeForm({ ...freeForm, youtubeStreamUrl: e.target.value })}
                placeholder="https://youtube.com/live/..."
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">Stream Note</span>
              <input
                type="text"
                value={freeForm.streamNote}
                onChange={(e) => setFreeForm({ ...freeForm, streamNote: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <button
              type="button"
              onClick={() => admin.saveLinksVault("free", freeForm, "Updated Free stream links")}
              className={ADMIN_BTN_PRIMARY}
            >
              Save Free Tier
            </button>
          </div>
        </Card>

        <Card title="Pro Tier Additions" kicker="vault/pro">
          <div className="space-y-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">zoom_roundtable (HTTPS)</span>
              <input
                type="url"
                value={proForm.roundtableUrl}
                onChange={(e) => setProForm({ ...proForm, roundtableUrl: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">directory (Builder Directory HTTPS)</span>
              <input
                type="url"
                value={proForm.directoryUrl}
                onChange={(e) => setProForm({ ...proForm, directoryUrl: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase">report_full (HTTPS)</span>
              <input
                type="url"
                value={proForm.reportFullUrl || ""}
                onChange={(e) => setProForm({ ...proForm, reportFullUrl: e.target.value })}
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
            <button
              type="button"
              onClick={() => admin.saveLinksVault("pro", proForm, "Updated Pro vault links")}
              className={ADMIN_BTN_PRIMARY}
            >
              Save Pro Tier
            </button>
          </div>
        </Card>
      </div>

      {/* Standard Tier Extended 13+ Keyed Links */}
      <Card
        title="Standard+ Vault (Zoom Rooms, Passcode, Replays, Downloads, Report)"
        kicker="vault/standard"
        right={
          <button type="button" onClick={rotateZoomLink} className={ADMIN_BTN_DANGER}>
            Rotate Primary Zoom Link
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">zoom_summit_day1</span>
            <input
              type="url"
              value={stdForm.zoomJoinUrl}
              onChange={(e) => setStdForm({ ...stdForm, zoomJoinUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">zoom_summit_day2</span>
            <input
              type="url"
              value={stdForm.zoomDay2Url || ""}
              onChange={(e) => setStdForm({ ...stdForm, zoomDay2Url: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <div className="block">
            <span className="font-space-mono text-[12px] uppercase">Zoom Passcode (Masked)</span>
            <div className="mt-1 flex gap-1.5">
              <input
                type={passcodeRevealed ? "text" : "password"}
                value={stdForm.zoomPasscode}
                onChange={(e) => setStdForm({ ...stdForm, zoomPasscode: e.target.value })}
                className={ADMIN_INPUT}
              />
              <button type="button" onClick={revealPasscode} className={ADMIN_BTN_OUTLINE}>
                {passcodeRevealed ? "Hide" : "Reveal"}
              </button>
            </div>
          </div>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">zoom_build_day</span>
            <input
              type="url"
              value={stdForm.zoomBuildDayUrl || ""}
              onChange={(e) => setStdForm({ ...stdForm, zoomBuildDayUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">build_day_replay</span>
            <input
              type="url"
              value={stdForm.buildDayReplayUrl || ""}
              onChange={(e) => setStdForm({ ...stdForm, buildDayReplayUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">session_replays playlist</span>
            <input
              type="url"
              value={stdForm.replayPlaylistUrl}
              onChange={(e) => setStdForm({ ...stdForm, replayPlaylistUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">workshop link</span>
            <input
              type="url"
              value={stdForm.workshopJoinUrl}
              onChange={(e) => setStdForm({ ...stdForm, workshopJoinUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">downloads (Resource packs)</span>
            <input
              type="url"
              value={stdForm.resourcePackUrl}
              onChange={(e) => setStdForm({ ...stdForm, resourcePackUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">report_summary</span>
            <input
              type="url"
              value={stdForm.reportUrl}
              onChange={(e) => setStdForm({ ...stdForm, reportUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase">certificate_template</span>
            <input
              type="url"
              value={stdForm.certificateTemplateUrl || ""}
              onChange={(e) => setStdForm({ ...stdForm, certificateTemplateUrl: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="font-space-mono text-[12px] uppercase">Certificate Note</span>
            <input
              type="text"
              value={stdForm.certificateNote}
              onChange={(e) => setStdForm({ ...stdForm, certificateNote: e.target.value })}
              className={`${ADMIN_INPUT} mt-1`}
            />
          </label>
        </div>

        {/* Per-Session 1-6 Replays */}
        <div className="mt-4 border-t border-black/15 pt-3">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            Individual Session Replays (Sessions 01–06)
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {["01", "02", "03", "04", "05", "06"].map((n) => (
              <label key={n} className="block">
                <span className="font-space-mono text-[11px] uppercase">Session {n} Replay</span>
                <input
                  type="url"
                  value={stdForm.sessionReplays?.[n] || ""}
                  onChange={(e) =>
                    setStdForm({
                      ...stdForm,
                      sessionReplays: { ...(stdForm.sessionReplays || {}), [n]: e.target.value },
                    })
                  }
                  placeholder="https://..."
                  className={`${ADMIN_INPUT} mt-0.5`}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => admin.saveLinksVault("standard", stdForm, "Updated Standard vault links")}
            className={ADMIN_BTN_PRIMARY}
          >
            Save Standard Vault Links
          </button>
        </div>
      </Card>
    </div>
  );
}

export function EmailCommsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const summit = useSummit();
  const { emailTemplates, emailCampaigns, emailSuppression, attendees, role } = admin;
  const [tab, setTab] = useState<"templates" | "campaigns" | "reminders" | "suppression">("templates");
  const [selectedTpl, setSelectedTpl] = useState<EmailTemplateRecord>(emailTemplates[0]);

  const [segment, setSegment] = useState<"all_waitlist" | "all_paid" | "free_live" | "opt_in_only">(
    "opt_in_only",
  );
  const [cmpSubject, setCmpSubject] = useState("");
  const [cmpBody, setCmpBody] = useState("");
  const [testSentBeforeSend, setTestSentBeforeSend] = useState(false);
  const [supEmail, setSupEmail] = useState("");

  useEffect(() => {
    const found = emailTemplates.find((t) => t.key === selectedTpl?.key) || emailTemplates[0];
    if (found) setSelectedTpl(found);
  }, [emailTemplates, selectedTpl?.key]);

  const suppressedSet = new Set(emailSuppression.map((s) => s.email.toLowerCase()));
  const segmentRecipients = attendees.filter((a) => {
    if (suppressedSet.has(a.email.toLowerCase())) return false;
    if (segment === "all_waitlist") return a.isWaitlisted;
    if (segment === "all_paid") return a.status === "paid_standard" || a.status === "paid_pro";
    if (segment === "free_live") return a.status === "free_live";
    return Boolean(a.updatesOptIn);
  });

  async function sendTestCampaign() {
    if (!summit.user?.email || !cmpSubject.trim() || !cmpBody.trim()) return;
    const res = await admin.sendAdminEmail({
      mode: "test",
      to: [summit.user.email],
      subject: `[TEST] ${cmpSubject}`,
      text: cmpBody,
    });
    if (res.ok) setTestSentBeforeSend(true);
  }

  function triggerCampaignSend() {
    if (segmentRecipients.length === 0) return;
    if (segmentRecipients.length > 200 && !testSentBeforeSend) {
      summit.toast("Send a test email to yourself first when targeting > 200 recipients.", "error");
      return;
    }
    onRequestConfirm({
      level: 2,
      title: `Send Campaign to ${segmentRecipients.length} Recipients`,
      summary: `Segment: ${segment}. Estimated throttle time: ~${Math.ceil(segmentRecipients.length / 14)}s.`,
      confirmLabel: "Send Campaign",
      onConfirm: async () => {
        await admin.sendAdminEmail({
          mode: "campaign",
          to: segmentRecipients.map((r) => r.email),
          subject: cmpSubject,
          text: cmpBody,
          segment,
        });
        setTestSentBeforeSend(false);
      },
    });
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Communications"
        title="Email Templates, Campaigns & Suppression"
        subtitle="Suppressed emails and unsubscribed attendees are excluded automatically."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["templates", "Templates"],
                ["campaigns", "Campaigns"],
                ["reminders", "Reminders (48h/24h/1h)"],
                ["suppression", `Suppression (${emailSuppression.length})`],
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

      {tab === "templates" && selectedTpl ? (
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Card title="6 Core Templates">
            <div className="space-y-1.5">
              {emailTemplates.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedTpl(t)}
                  className={`block w-full border px-3 py-2 text-left font-space-mono text-[12px] ${
                    t.key === selectedTpl.key
                      ? "border-[#6408cd] bg-[#f4ebff] font-bold text-[#6408cd]"
                      : "border-black/15 bg-white text-black"
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </Card>

          <Card title={selectedTpl.name} kicker={`Template Key: ${selectedTpl.key}`}>
            <div className="space-y-3">
              <label className="block">
                <span className="font-space-mono text-[12px] uppercase">Subject Line</span>
                <input
                  type="text"
                  value={selectedTpl.subject}
                  onChange={(e) => setSelectedTpl({ ...selectedTpl, subject: e.target.value })}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
              <label className="block">
                <span className="font-space-mono text-[12px] uppercase">Message Body</span>
                <textarea
                  rows={8}
                  value={selectedTpl.body}
                  onChange={(e) => setSelectedTpl({ ...selectedTpl, body: e.target.value })}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>
              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    summit.user?.email &&
                    admin.sendAdminEmail({
                      mode: "test",
                      to: [summit.user.email],
                      subject: `[TEST] ${selectedTpl.subject}`,
                      text: selectedTpl.body,
                    })
                  }
                  className={ADMIN_BTN_OUTLINE}
                >
                  Send Test to Me
                </button>
                <button
                  type="button"
                  onClick={() => admin.saveEmailTemplate(selectedTpl)}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Save Template
                </button>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "campaigns" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Compose Segment Campaign" kicker="14 req/sec Throttled">
            {!can(role, "email_send_segment") ? (
              <p className="font-switzer text-[14px] text-black/70">
                Segment campaign dispatch is restricted to Owner & Ops.
              </p>
            ) : (
              <div className="space-y-3">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Target Segment</span>
                  <select
                    value={segment}
                    onChange={(e) => {
                      setSegment(e.target.value as typeof segment);
                      setTestSentBeforeSend(false);
                    }}
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="opt_in_only">Summit updates opted-in</option>
                    <option value="all_waitlist">All waitlisted registrants</option>
                    <option value="all_paid">All paid pass holders (Standard + Pro)</option>
                    <option value="free_live">Free Live pass holders</option>
                  </select>
                </label>

                <div className="border border-black/15 bg-[#f8f8f8] p-2.5 font-space-mono text-[12px]">
                  <p>
                    Estimated Recipients (excluding suppressed): <strong>{segmentRecipients.length}</strong>
                  </p>
                  {segmentRecipients.length > 0 ? (
                    <p className="mt-1 text-black/65">
                      Sample: {segmentRecipients.slice(0, 5).map((r) => maskEmail(r.email)).join(", ")}
                    </p>
                  ) : null}
                </div>

                <input
                  type="text"
                  value={cmpSubject}
                  onChange={(e) => setCmpSubject(e.target.value)}
                  placeholder="Campaign subject..."
                  className={ADMIN_INPUT}
                />
                <textarea
                  rows={6}
                  value={cmpBody}
                  onChange={(e) => setCmpBody(e.target.value)}
                  placeholder="Write plain-text summit announcement..."
                  className={ADMIN_INPUT}
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={sendTestCampaign} className={ADMIN_BTN_OUTLINE}>
                    1. Send Test to Me {testSentBeforeSend ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    disabled={segmentRecipients.length === 0 || !cmpSubject.trim() || !cmpBody.trim()}
                    onClick={triggerCampaignSend}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    2. Dispatch to Segment ({segmentRecipients.length})
                  </button>
                </div>
              </div>
            )}
          </Card>

          <Card title="Recent Dispatches" kicker="Campaign Log">
            {emailCampaigns.length === 0 ? (
              <p className="font-switzer text-[14px] text-black/65">No campaigns dispatched yet.</p>
            ) : (
              <div className="space-y-2">
                {emailCampaigns.map((c) => (
                  <div key={c.id} className="border border-black/15 p-2.5 font-space-mono text-[12px]">
                    <div className="flex justify-between">
                      <strong className="text-[#6408cd]">{c.segment}</strong>
                      <span>{c.recipientCount} sent</span>
                    </div>
                    <p className="mt-0.5 font-switzer text-[13px]">{c.subject}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "reminders" ? (
        <Card title="Automated Summit Reminders" kicker="48h · 24h · 1h Schedules">
          <div className="space-y-3">
            {emailTemplates
              .filter((t) => t.key.startsWith("reminder_"))
              .map((tpl) => (
                <div
                  key={tpl.key}
                  className="flex items-center justify-between border border-black/15 p-3"
                >
                  <div>
                    <p className="font-space-grotesk text-[15px] font-bold">{tpl.name}</p>
                    <p className="font-space-mono text-[12px] text-black/65">{tpl.subject}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => admin.saveEmailTemplate({ ...tpl, paused: !tpl.paused })}
                    className={tpl.paused ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                  >
                    {tpl.paused ? "PAUSED" : "ACTIVE"}
                  </button>
                </div>
              ))}
          </div>
        </Card>
      ) : null}

      {tab === "suppression" ? (
        <Card title="Email Suppression List" kicker="Bounces · Unsubscribes · GDPR Erasures">
          <div className="mb-4 flex gap-2">
            <input
              type="email"
              value={supEmail}
              onChange={(e) => setSupEmail(e.target.value)}
              placeholder="Suppress email address..."
              className={`${ADMIN_INPUT} max-w-[320px]`}
            />
            <button
              type="button"
              disabled={!supEmail.trim()}
              onClick={async () => {
                await admin.addSuppression(supEmail, "unsubscribe");
                setSupEmail("");
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              Add Suppression
            </button>
          </div>
          {emailSuppression.length === 0 ? (
            <p className="font-switzer text-[14px] text-black/65">Suppression list is empty.</p>
          ) : (
            <div className="space-y-1.5 font-space-mono text-[12px]">
              {emailSuppression.map((s) => (
                <div key={s.id} className="flex justify-between border border-black/15 px-3 py-2">
                  <span>{s.email}</span>
                  <StatusPill tone="red">{s.reason}</StatusPill>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
