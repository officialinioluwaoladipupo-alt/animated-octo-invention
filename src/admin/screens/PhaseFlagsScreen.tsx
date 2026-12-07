import { useEffect, useState } from "react";
import { PHASES, type Phase } from "../../config";
import { can, formatMultiTzTimestamp, formatWatTimestamp } from "../rbac";
import { useAdminConsole } from "../store";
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

const PHASE_ORDER: Phase[] = ["waitlist", "open", "live", "after"];

const MANUAL_GUARDS = [
  { id: "manual_paystack_test", label: "Paystack ₦100 live smoke test verified" },
  { id: "manual_waitlist_email_ready", label: "Early-bird waitlist announcement email reviewed" },
  { id: "manual_zoom_dryrun", label: "Zoom host dry-run & YouTube backup verified" },
] as const;

export function PhaseFlagsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, role, sessions, speakers, sponsors, attendees, vaultFree, vaultStandard } = admin;

  const [scheduledPhase, setScheduledPhase] = useState<Phase>(
    (config.scheduledPhase as Phase) || "open",
  );
  const [scheduledPhaseAt, setScheduledPhaseAt] = useState(config.scheduledPhaseAt || "");
  const [scheduledTopicsAt, setScheduledTopicsAt] = useState(config.scheduledTopicsAt || "");
  const [editingSchedule, setEditingSchedule] = useState(!config.scheduledPhaseAt);
  const [overrideNote, setOverrideNote] = useState("");
  const [emailTopicsWaitlist, setEmailTopicsWaitlist] = useState(false);
  const [emailSpeakersWaitlist, setEmailSpeakersWaitlist] = useState(false);

  useEffect(() => {
    setScheduledPhase(((config.scheduledPhase as Phase) || "open"));
    setScheduledPhaseAt(config.scheduledPhaseAt || "");
    setScheduledTopicsAt(config.scheduledTopicsAt || "");
    if (config.scheduledPhaseAt) setEditingSchedule(false);
  }, [config.scheduledPhase, config.scheduledPhaseAt, config.scheduledTopicsAt]);

  const isOwner = can(role, "phase_control");
  const canKill = can(role, "kill_switches");

  const publishedSessionsCount = sessions.filter((s) => s.isPublished).length;
  const readySpeakersCount = speakers.filter(
    (s) => s.isPublished && s.bio && s.name && s.name !== "Speaker to be announced",
  ).length;
  const signedSponsorsCount = sponsors.filter(
    (s) => s.stage === "signed" || s.stage === "paid",
  ).length;
  const pricingValid =
    (config.standardEarlyPrice || 2500) < (config.standardRegularPrice || 3500) &&
    (config.proEarlyPrice || 7500) < (config.proRegularPrice || 10000);
  const linksReady = Boolean(vaultFree.youtubeStreamUrl && vaultStandard.zoomJoinUrl);

  const totalSessionsCount = sessions.length;
  const totalSpeakersCount = speakers.length;

  const autoGuards = [
    {
      id: "topics",
      label: `Programme published (${publishedSessionsCount} / ${Math.max(totalSessionsCount, 1)} sessions)`,
      ok: publishedSessionsCount >= 1,
      advisory: false,
    },
    {
      id: "pricing",
      label: config.freeSummitMode ? "Free Summit Mode active (₦0)" : "Pricing tiers & seat caps valid",
      ok: config.freeSummitMode ? true : pricingValid,
      advisory: false,
    },
    {
      id: "speakers",
      label: `Confirmed speakers w/ bio (${readySpeakersCount} / ${Math.max(totalSpeakersCount, 1)} ready)`,
      ok: readySpeakersCount >= 1,
      advisory: false,
    },
    {
      id: "links",
      label: "Zoom room & YouTube URLs filled in Links Vault",
      ok: linksReady,
      advisory: false,
    },
    {
      id: "sponsors_adv",
      label: `Session partners signed (${signedSponsorsCount} active)`,
      ok: signedSponsorsCount >= 1,
      advisory: true,
    },
  ];

  const blockingGuardsOpen = autoGuards.filter((g) => !g.advisory && !g.ok);
  const paidAttendeesCount = attendees.filter(
    (a) => a.status === "paid_standard" || a.status === "paid_pro",
  ).length;

  async function requestPhaseChange(nextPhase: Phase) {
    if (!isOwner) return;
    const recentOk = await admin.requireRecentAuth();
    if (!recentOk) return;

    const currentIdx = PHASE_ORDER.indexOf(config.phase);
    const nextIdx = PHASE_ORDER.indexOf(nextPhase);
    const isBackward = nextIdx < currentIdx;

    if (isBackward) {
      onRequestConfirm({
        level: 3,
        title: `Rollback Phase: ${config.phase.toUpperCase()} -> ${nextPhase.toUpperCase()}`,
        summary: `Moving backward changes public site visibility immediately. Paid attendees are not affected — ${paidAttendeesCount} existing paid pass holder(s) keep their pass and vault access.`,
        typedWord: nextPhase.toUpperCase(),
        requireReason: true,
        minReasonLength: 10,
        confirmLabel: `Rollback to ${nextPhase.toUpperCase()}`,
        onConfirm: async (reason) => {
          await admin.transitionPhaseServer({
            nextPhase,
            confirmWord: nextPhase.toUpperCase(),
            reason,
          });
        },
      });
      return;
    }

    const needsOverride = blockingGuardsOpen.length > 0;
    onRequestConfirm({
      level: 3,
      title: needsOverride
        ? `Override Blockers & Move to ${nextPhase.toUpperCase()}`
        : `Transition Phase -> ${nextPhase.toUpperCase()}`,
      summary: needsOverride
        ? `${blockingGuardsOpen.length} blocking guard(s) are open: ${blockingGuardsOpen.map((b) => b.label).join("; ")}. Enter an override reason (min 20 chars) and type ${nextPhase.toUpperCase()}.`
        : `Public CTAs, status bar, and pass flows will update immediately for all visitors.`,
      typedWord: nextPhase.toUpperCase(),
      requireReason: true,
      minReasonLength: needsOverride ? 20 : 3,
      defaultReason: needsOverride
        ? overrideNote
        : `Transitioned summit from ${config.phase} to ${nextPhase}`,
      confirmLabel: needsOverride ? `Override & Move to ${nextPhase.toUpperCase()}` : `Confirm ${nextPhase.toUpperCase()}`,
      onConfirm: async (reason) => {
        const ok = await admin.transitionPhaseServer({
          nextPhase,
          confirmWord: nextPhase.toUpperCase(),
          reason,
          overrideReason: needsOverride ? reason : undefined,
        });
        if (ok) setOverrideNote("");
      },
    });
  }

  async function saveScheduleHandler() {
    if (!isOwner) return;
    await admin.schedulePhaseServer({
      scheduledPhase,
      scheduledPhaseAt,
      scheduledTopicsAt,
    });
    setEditingSchedule(false);
  }

  function handleReleaseToggle(target: "topics" | "speakers", nextVal: boolean) {
    if (!isOwner) return;
    const emailWaitlist = target === "topics" ? emailTopicsWaitlist : emailSpeakersWaitlist;
    const label = target === "topics" ? "Programme Topics" : "Speaker Line-up";

    if (!nextVal) {
      onRequestConfirm({
        level: 2,
        title: `Hide ${label} from Public Site?`,
        summary: `Hiding ${label} removes the section and top navigation link immediately.`,
        requireReason: true,
        minReasonLength: 5,
        confirmLabel: "Hide again",
        onConfirm: async (reason) => {
          await admin.releaseSectionServer(target, false, false, reason);
        },
      });
      return;
    }

    onRequestConfirm({
      level: 2,
      title: `Release ${label} Publicly?`,
      summary: emailWaitlist
        ? `Publishes ${label} on the live site and records a waitlist email notification.`
        : `Publishes ${label} immediately on the public landing page and nav bar.`,
      requireReason: false,
      confirmLabel: `Release ${label}`,
      onConfirm: async () => {
        await admin.releaseSectionServer(target, true, emailWaitlist);
      },
    });
  }

  async function handleToggleFreeSummitMode(nextFree: boolean) {
    if (!canKill) return;
    const recentOk = await admin.requireRecentAuth();
    if (!recentOk) return;
    onRequestConfirm({
      level: 2,
      title: nextFree
        ? "Switch Whole Summit to Free to Attend?"
        : "Restore Paid Ticket Tiers & Paystack?",
      summary: nextFree
        ? "Disables Paystack checkout everywhere and makes all sessions, live Zoom rooms, and replays 100% Free to Attend (₦0) for registered attendees."
        : "Re-enables Paid Standard & Pro ticket tiers and Paystack checkout using your configured Naira pricing.",
      requireReason: false,
      confirmLabel: nextFree ? "Enable Free Summit Mode" : "Restore Paid Passes",
      onConfirm: async (reason) => {
        await admin.toggleFlagServer("freeSummitMode", nextFree, reason);
      },
    });
  }

  async function handleKillSwitch(
    flag:
      | "maintenance"
      | "paymentsEnabled"
      | "freeRegistrationEnabled"
      | "waitlistEnabled"
      | "showSponsorForm",
    nextVal: boolean,
    title: string,
    isEnteringAlert: boolean,
  ) {
    if (!canKill) return;
    if (flag === "maintenance" || flag === "paymentsEnabled") {
      const recentOk = await admin.requireRecentAuth();
      if (!recentOk) return;
    }
    onRequestConfirm({
      level: 2,
      title: isEnteringAlert ? `Trigger ${title}?` : `Restore ${title}?`,
      summary: isEnteringAlert
        ? "Applies immediately on public visitors and server checkout routes. A reason (min 10 chars) is required."
        : "Restores normal live behavior immediately.",
      requireReason: isEnteringAlert,
      minReasonLength: isEnteringAlert ? 10 : 0,
      confirmLabel: isEnteringAlert ? "Apply Switch" : "Restore Normal",
      onConfirm: async (reason) => {
        await admin.toggleFlagServer(flag, nextVal, reason);
      },
    });
  }

  // Live Public Summary calculation
  const publicNavItems = [
    "About",
    config.topicsReleased ? "Programme" : null,
    "Passes",
    config.speakersReleased ? "Speakers" : null,
    "Partners",
    "FAQ",
  ].filter(Boolean) as string[];

  const statusBannerPreview = config.freeSummitMode
    ? `FREE SUMMIT // ALL SESSIONS ₦0 TO ATTEND`
    : config.phase === "waitlist"
      ? "PHASE 01 // WAITLIST OPEN"
      : config.phase === "open"
        ? `PHASE 02 // REGISTRATION OPEN · ${config.standardEbRemaining + config.proEbRemaining} EARLY SEATS LEFT`
        : config.phase === "live"
          ? `PHASE 03 // LIVE NOW · SESSION ${config.liveSessionN || "01"}`
          : "PHASE 04 // VAULT OPEN";

  const ctasByVisitor = {
    waitlist: [
      ["New", "Join the waitlist"],
      ["Waitlisted", "You're on the list ✓"],
      ["Free", "n/a"],
      ["Paid", "n/a"],
    ],
    open: [
      ["New", config.freeSummitMode ? "Claim free pass" : "Get a pass"],
      ["Waitlisted", config.freeSummitMode ? "Claim free pass" : "Claim early bird"],
      ["Free", config.freeSummitMode ? "Free pass confirmed ✓" : "Upgrade"],
      ["Paid", "Pass confirmed ✓"],
    ],
    live: [
      ["New", config.freeSummitMode ? "Claim free pass" : "Get a pass"],
      ["Waitlisted", config.freeSummitMode ? "Claim free pass" : "Get a pass"],
      ["Free", "Watch live"],
      ["Paid", "Enter room"],
    ],
    after: [
      ["New", config.freeSummitMode ? "Claim free pass" : "Unlock replays"],
      ["Waitlisted", config.freeSummitMode ? "Claim free pass" : "Unlock replays"],
      ["Free", config.freeSummitMode ? "Open replays vault" : "Upgrade"],
      ["Paid", "Open vault"],
    ],
  }[config.phase];

  const isScheduleBlocked =
    Boolean(config.scheduledPhaseAt) &&
    ((config.scheduledPhase === "open" && (publishedSessionsCount < 1 || (!config.freeSummitMode && !pricingValid))) ||
      (config.scheduledPhase === "live" && (publishedSessionsCount < 1 || (!config.freeSummitMode && !pricingValid) || !linksReady)));

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Lifecycle Controls"
        title="Phase Control, Releases & Kill Switches"
        subtitle="Phase changes & releases require Owner + 30m recent Google auth. Ops & Owner can trigger kill switches."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left Main Controls */}
        <div className="space-y-6">
          {/* Section A: Phase */}
          <Card
            title="Section A // Summit Phase & Transition Guards"
            kicker="4-Phase Pipeline"
            right={<StatusPill tone="purple">Live: {config.phase.toUpperCase()}</StatusPill>}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PHASES.map((p) => {
                const active = config.phase === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between border p-3.5 ${
                      active ? "border-[#6408cd] bg-[#f4ebff]" : "border-black/25 bg-white"
                    }`}
                  >
                    <div>
                      <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                        Phase {p.index}
                      </span>
                      <h3 className="mt-1 font-jost text-[20px] font-medium text-black">{p.name}</h3>
                    </div>
                    <button
                      type="button"
                      disabled={!isOwner || active}
                      onClick={() => void requestPhaseChange(p.id)}
                      className={`mt-4 ${active ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}`}
                    >
                      {active ? "Current" : `Move to ${p.name}`}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Transition Guard Checklist (Auto + Manual) */}
            <div className="mt-5 border-t border-black/15 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                  Transition Guard Checklist
                </p>
                <StatusPill tone={blockingGuardsOpen.length === 0 ? "green" : "amber"}>
                  {blockingGuardsOpen.length === 0
                    ? "Blocking checks clear"
                    : `${blockingGuardsOpen.length} blocker(s) open`}
                </StatusPill>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {autoGuards.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 border border-black/15 px-3 py-2"
                  >
                    <span className="font-switzer text-[13px] text-black">{g.label}</span>
                    <StatusPill tone={g.ok ? "green" : g.advisory ? "neutral" : "amber"}>
                      {g.ok ? "READY" : g.advisory ? "ADVISORY" : "OPEN"}
                    </StatusPill>
                  </div>
                ))}
              </div>

              {/* Manual Guard Checkboxes persisted to Firestore */}
              <div className="mt-3 space-y-2 border-t border-black/10 pt-3">
                <p className="font-space-mono text-[12px] uppercase text-black/65">
                  Manual Owner Sign-off Checks
                </p>
                {MANUAL_GUARDS.map((mg) => {
                  const state = config.manualGuards?.[mg.id];
                  const checked = Boolean(state?.checked);
                  return (
                    <label
                      key={mg.id}
                      className="flex cursor-pointer items-center justify-between gap-3 border border-black/15 bg-[#fafafa] px-3 py-2 hover:bg-[#f4ebff]/40"
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          disabled={!isOwner}
                          checked={checked}
                          onChange={(e) => void admin.toggleManualGuardServer(mg.id, e.target.checked)}
                          className="size-4 accent-[#6408cd]"
                        />
                        <span className="font-switzer text-[13px] text-black">{mg.label}</span>
                      </span>
                      {state?.by ? (
                        <span className="font-space-mono text-[11px] text-black/55">
                          {state.by} · {formatWatTimestamp(state.at)}
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>

              {blockingGuardsOpen.length > 0 && isOwner ? (
                <label className="mt-3 block">
                  <span className="font-space-mono text-[12px] uppercase text-black/65">
                    Override Blockers Note (min 20 chars if overriding)
                  </span>
                  <input
                    type="text"
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                    placeholder="Reason for overriding open transition blockers..."
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              ) : null}
            </div>

            {/* Scheduled Transition */}
            <div className="mt-5 border-t border-black/15 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  Scheduled Phase Transition (Min 5 min future)
                </p>
                {config.scheduledPhaseAt ? (
                  <div className="flex items-center gap-2">
                    <StatusPill tone={isScheduleBlocked ? "red" : "purple"}>
                      {isScheduleBlocked ? "BLOCKED: " : "QUEUED: "}
                      {String(config.scheduledPhase || "").toUpperCase()}
                    </StatusPill>
                    {isOwner ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingSchedule((v) => !v)}
                          className="cursor-pointer font-space-mono text-[12px] underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void admin.schedulePhaseServer({
                              scheduledPhase,
                              scheduledPhaseAt: "",
                              scheduledTopicsAt: "",
                              cancel: true,
                            })
                          }
                          className="cursor-pointer font-space-mono text-[12px] text-red-700 underline"
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {config.scheduledPhaseAt && !editingSchedule ? (
                <p className="mt-2 font-space-mono text-[12px] text-black/80">
                  {formatMultiTzTimestamp(config.scheduledPhaseAt)}
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      value={scheduledPhase}
                      onChange={(e) => setScheduledPhase(e.target.value as Phase)}
                      disabled={!isOwner}
                      className={ADMIN_INPUT}
                    >
                      {PHASES.map((p) => (
                        <option key={p.id} value={p.id}>
                          Target: {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="datetime-local"
                      value={scheduledPhaseAt}
                      onChange={(e) => setScheduledPhaseAt(e.target.value)}
                      disabled={!isOwner}
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <p className="font-space-mono text-[12px] text-black/65">
                    Preview: {formatMultiTzTimestamp(scheduledPhaseAt)}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <label className="block">
                      <span className="font-space-mono text-[12px] uppercase text-black/65">
                        Topics Auto-Release Time (optional)
                      </span>
                      <input
                        type="datetime-local"
                        value={scheduledTopicsAt}
                        onChange={(e) => setScheduledTopicsAt(e.target.value)}
                        disabled={!isOwner}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={!isOwner}
                      onClick={() => void saveScheduleHandler()}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Save Schedule
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* Section B: Releases */}
          <Card title="Section B // Public Programme & Speaker Releases" kicker="Section Flags">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="border border-black/15 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-space-grotesk text-[15px] font-bold">Programme Topics</p>
                    <p className="font-space-mono text-[12px] text-black/65">
                      {publishedSessionsCount} / {Math.max(totalSessionsCount, 1)} sessions published
                    </p>
                  </div>
                  <StatusPill tone={config.topicsReleased ? "green" : "neutral"}>
                    {config.topicsReleased ? "RELEASED" : "HIDDEN"}
                  </StatusPill>
                </div>

                {!config.topicsReleased ? (
                  <label className="mt-3 flex cursor-pointer items-center gap-2 font-switzer text-[13px] text-black/80">
                    <input
                      type="checkbox"
                      checked={emailTopicsWaitlist}
                      onChange={(e) => setEmailTopicsWaitlist(e.target.checked)}
                      className="size-4 accent-[#6408cd]"
                    />
                    Email the waitlist when live
                  </label>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!isOwner || (!config.topicsReleased && publishedSessionsCount < 1)}
                    onClick={() => handleReleaseToggle("topics", !config.topicsReleased)}
                    className={config.topicsReleased ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}
                  >
                    {config.topicsReleased ? "Hide again" : "Release Topics"}
                  </button>
                  <a
                    href="/?preview=1"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-space-mono text-[12px] text-[#6408cd] underline"
                  >
                    Preview in site ↗
                  </a>
                </div>
              </div>

              <div className="border border-black/15 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-space-grotesk text-[15px] font-bold">Speaker Line-up</p>
                    <p className="font-space-mono text-[12px] text-black/65">
                      {readySpeakersCount} / {Math.max(totalSpeakersCount, 1)} confirmed speakers w/ bio
                    </p>
                  </div>
                  <StatusPill tone={config.speakersReleased ? "green" : "neutral"}>
                    {config.speakersReleased ? "RELEASED" : "HIDDEN"}
                  </StatusPill>
                </div>

                {!config.speakersReleased ? (
                  <label className="mt-3 flex cursor-pointer items-center gap-2 font-switzer text-[13px] text-black/80">
                    <input
                      type="checkbox"
                      checked={emailSpeakersWaitlist}
                      onChange={(e) => setEmailSpeakersWaitlist(e.target.checked)}
                      className="size-4 accent-[#6408cd]"
                    />
                    Email the waitlist when live
                  </label>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!isOwner || (!config.speakersReleased && readySpeakersCount < 1)}
                    onClick={() => handleReleaseToggle("speakers", !config.speakersReleased)}
                    className={config.speakersReleased ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}
                  >
                    {config.speakersReleased ? "Hide again" : "Release Speakers"}
                  </button>
                  <a
                    href="/?preview=1"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-space-mono text-[12px] text-[#6408cd] underline"
                  >
                    Preview in site ↗
                  </a>
                </div>
              </div>
            </div>
          </Card>

          {/* Free Summit Mode (Disable Payments & Make Whole Summit Free) */}
          <Card
            title="Free Summit Mode // Toggle Off Payments"
            kicker="Whole Event Free to Attend"
            right={
              <StatusPill tone={config.freeSummitMode ? "purple" : "neutral"}>
                {config.freeSummitMode ? "FREE MODE ON (₦0)" : "PAID TICKETS ACTIVE"}
              </StatusPill>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-[54ch]">
                <p className="font-switzer text-[14px] text-black/85">
                  When enabled, Paystack checkout is turned off across the entire site and server, and every registered visitor attends all sessions, live rooms, and replays completely free (₦0).
                </p>
              </div>
              <button
                type="button"
                disabled={!canKill}
                onClick={() => void handleToggleFreeSummitMode(!config.freeSummitMode)}
                className={config.freeSummitMode ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}
              >
                {config.freeSummitMode ? "Disable Free Mode (Restore Paid)" : "Make Whole Summit Free →"}
              </button>
            </div>
          </Card>

          {/* Section C: Kill Switches */}
          <Card title="Section C // Emergency Kill Switches" kicker="Owner & Ops">
            <div className="space-y-3">
              {[
                {
                  key: "maintenance" as const,
                  title: "Maintenance Mode",
                  desc: "Hides public landing page behind maintenance screen.",
                  activeWhenTrue: true,
                },
                {
                  key: "paymentsEnabled" as const,
                  title: "Paystack Checkout",
                  desc: "Turns off ticket purchases & returns paused notice server-side.",
                  activeWhenTrue: false,
                },
                {
                  key: "freeRegistrationEnabled" as const,
                  title: "Free Live Registration",
                  desc: "Pauses new Free Live seat claims cleanly.",
                  activeWhenTrue: false,
                },
                {
                  key: "waitlistEnabled" as const,
                  title: "Waitlist Sign-up Form",
                  desc: "Pauses new Phase 1 waitlist sign-ups.",
                  activeWhenTrue: false,
                },
                {
                  key: "showSponsorForm" as const,
                  title: "Sponsor & Lead Forms",
                  desc: "Disables Partner / Country Lead / Studio submission dialogs.",
                  activeWhenTrue: false,
                },
              ].map((sw) => {
                const rawVal =
                  sw.key === "maintenance"
                    ? Boolean(config.maintenance)
                    : config[sw.key] !== false;
                const isAlert = sw.activeWhenTrue ? rawVal : !rawVal;
                const changedAt = config.killSwitchChangedAt?.[sw.key];
                const staleAlert =
                  isAlert &&
                  Boolean(changedAt) &&
                  Date.now() - Date.parse(changedAt!) > 2 * 3600_000;

                return (
                  <div
                    key={sw.key}
                    className={`flex flex-wrap items-center justify-between gap-3 border p-3 ${
                      isAlert ? "border-red-600 bg-red-50" : "border-black/15 bg-white"
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-space-grotesk text-[14px] font-bold text-black">
                          {sw.title}
                        </p>
                        {staleAlert ? <StatusPill tone="amber">Still on &gt; 2h</StatusPill> : null}
                      </div>
                      <p className="font-switzer text-[13px] text-black/70">{sw.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canKill}
                      onClick={() => void handleKillSwitch(sw.key, !rawVal, sw.title, !isAlert)}
                      className={isAlert ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                    >
                      {sw.activeWhenTrue
                        ? rawVal
                          ? "ON (Restore)"
                          : "OFF"
                        : rawVal
                          ? "ENABLED"
                          : "PAUSED (Restore)"}
                    </button>
                  </div>
                );
              })}

              <label className="flex cursor-pointer items-center gap-2.5 border border-black/15 bg-[#f8f8f8] p-3">
                <input
                  type="checkbox"
                  disabled={!canKill}
                  checked={config.maintenanceKeepAccess !== false}
                  onChange={(e) =>
                    void admin.toggleFlagServer("maintenanceKeepAccess", e.target.checked, "")
                  }
                  className="size-4 accent-[#6408cd]"
                />
                <span className="font-switzer text-[13px] text-black">
                  Keep <strong>My pass &amp; Vault</strong> open during Maintenance Mode
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 border border-black/15 bg-[#f8f8f8] p-3">
                <input
                  type="checkbox"
                  disabled={!canKill}
                  checked={config.showCommunityPulse !== false}
                  onChange={(e) =>
                    void admin.toggleFlagServer("showCommunityPulse", e.target.checked, "")
                  }
                  className="size-4 accent-[#6408cd]"
                />
                <span className="font-switzer text-[13px] text-black">
                  Show <strong>Live Continental Pulse &amp; Referral Leaderboard</strong> on the
                  public homepage
                </span>
              </label>
            </div>
          </Card>
        </div>

        {/* Right Live Public Summary Card */}
        <aside className="h-fit xl:sticky xl:top-[76px]">
          <Card title="Live Public Summary" kicker="What Visitors See Now">
            <div className="space-y-4 font-space-mono text-[12px]">
              <div>
                <p className="text-black/60">STATUS BAR STRING</p>
                <p className="mt-1 border border-black/20 bg-[#121212] px-2.5 py-1.5 text-[#e2ff51]">
                  {statusBannerPreview}
                </p>
              </div>

              <div>
                <p className="text-black/60">VISIBLE NAV LINKS</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {publicNavItems.map((nav) => (
                    <span key={nav} className="border border-black/20 bg-[#f6f6f6] px-2 py-0.5">
                      {nav}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-black/60">PRICES VISIBLE ON SITE?</p>
                <p className="mt-1 font-bold">
                  {config.freeSummitMode
                    ? "NO — FREE SUMMIT MODE (₦0 All-Access)"
                    : config.phase === "waitlist"
                      ? "NO (Waitlist hides Naira prices)"
                      : "YES (Naira & Paystack active)"}
                </p>
              </div>

              <div>
                <p className="text-black/60">HERO CTA BY VISITOR STATUS</p>
                <div className="mt-1 space-y-1 border border-black/15 bg-[#f8f8f8] p-2.5">
                  {ctasByVisitor.map(([visitor, cta]) => (
                    <div key={visitor} className="flex justify-between">
                      <span className="text-black/65">{visitor}</span>
                      <strong>{cta}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
