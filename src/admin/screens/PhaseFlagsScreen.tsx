import { useState } from "react";
import { PHASES, type Phase } from "../../config";
import { can } from "../rbac";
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

export function PhaseFlagsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { config, role, sessions, speakers, vaultFree, vaultStandard } = admin;
  const [scheduledPhase, setScheduledPhase] = useState<Phase>(
    (config.scheduledPhase as Phase) || "open",
  );
  const [scheduledPhaseAt, setScheduledPhaseAt] = useState(config.scheduledPhaseAt || "");
  const [scheduledTopicsAt, setScheduledTopicsAt] = useState(config.scheduledTopicsAt || "");
  const [overrideNote, setOverrideNote] = useState("");

  const isOwner = can(role, "phase_control");
  const canKill = can(role, "kill_switches");

  // Transition Guard Checklist (Doc 7B 4.2 #2)
  const guards = [
    {
      id: "topics",
      label: "Programme topics populated & published (6 sessions)",
      ok: sessions.filter((s) => s.isPublished).length >= 6,
    },
    {
      id: "speakers",
      label: "Speakers confirmed with release & photo",
      ok: speakers.filter((s) => s.bio && s.name !== "Speaker to be announced").length >= 4,
    },
    {
      id: "pricing",
      label: "Pricing tiers & seat caps valid",
      ok:
        (config.standardEarlyPrice || 2500) < (config.standardRegularPrice || 3500) &&
        (config.proEarlyPrice || 7500) < (config.proRegularPrice || 10000),
    },
    {
      id: "links",
      label: "YouTube live & Zoom room URLs configured in Links Vault",
      ok: Boolean(vaultFree.youtubeStreamUrl && vaultStandard.zoomJoinUrl),
    },
  ];
  const allGuardsGreen = guards.every((g) => g.ok);

  async function requestPhaseChange(nextPhase: Phase) {
    if (!isOwner) return;
    const recentOk = await admin.requireRecentAuth();
    if (!recentOk) return;

    const currentIdx = PHASE_ORDER.indexOf(config.phase);
    const nextIdx = PHASE_ORDER.indexOf(nextPhase);
    const isBackward = nextIdx < currentIdx;

    if (!isBackward && !allGuardsGreen && !overrideNote.trim()) {
      onRequestConfirm({
        level: 3,
        title: `Override Transition Guards -> ${nextPhase.toUpperCase()}`,
        summary: `Some readiness checks are incomplete. Type ${nextPhase.toUpperCase()} and enter a reason to force this phase transition.`,
        typedWord: nextPhase.toUpperCase(),
        requireReason: true,
        confirmLabel: `Force move to ${nextPhase}`,
        onConfirm: async (reason) => {
          await admin.updateSummitConfigAudited(
            { phase: nextPhase },
            `phase_override_${nextPhase}`,
            reason,
            config.version,
          );
        },
      });
      return;
    }

    if (isBackward) {
      onRequestConfirm({
        level: 3,
        title: `Backward Phase Rollback -> ${nextPhase.toUpperCase()}`,
        summary: `Moving backward from ${config.phase.toUpperCase()} to ${nextPhase.toUpperCase()} changes public registration and vault visibility immediately.`,
        typedWord: nextPhase.toUpperCase(),
        requireReason: true,
        confirmLabel: `Rollback to ${nextPhase}`,
        onConfirm: async (reason) => {
          await admin.updateSummitConfigAudited(
            { phase: nextPhase },
            `phase_rollback_${nextPhase}`,
            reason,
            config.version,
          );
        },
      });
      return;
    }

    onRequestConfirm({
      level: 2,
      title: `Transition Phase: ${config.phase.toUpperCase()} -> ${nextPhase.toUpperCase()}`,
      summary: `Public CTAs, pricing visibility, and visitor flows will update immediately for all visitors.`,
      requireReason: true,
      defaultReason: `Scheduled transition to ${nextPhase}`,
      onConfirm: async (reason) => {
        await admin.updateSummitConfigAudited(
          { phase: nextPhase },
          `phase_transition_${nextPhase}`,
          reason,
          config.version,
        );
      },
    });
  }

  async function toggleFlagWithConfirm(
    key:
      | "maintenance"
      | "maintenanceKeepAccess"
      | "paymentsEnabled"
      | "freeRegistrationEnabled"
      | "waitlistEnabled"
      | "showSponsorForm"
      | "topicsReleased"
      | "speakersReleased",
    nextVal: boolean,
    label: string,
  ) {
    if (key === "maintenance" || key === "paymentsEnabled") {
      const recentOk = await admin.requireRecentAuth();
      if (!recentOk) return;
    }
    onRequestConfirm({
      level: 2,
      title: `${nextVal ? "Enable" : "Disable"} ${label}?`,
      summary: `This immediately updates live storefront behavior for public visitors.`,
      requireReason: true,
      onConfirm: async (reason) => {
        await admin.updateSummitConfigAudited(
          { [key]: nextVal },
          `flag_${key}_${nextVal ? "on" : "off"}`,
          reason,
          config.version,
        );
      },
    });
  }

  function formatMultiTzPreview(rawIso: string): string {
    if (!rawIso) return "Not scheduled";
    const d = new Date(rawIso);
    if (Number.isNaN(d.getTime())) return "Invalid date";
    const fmt = (tz: string) =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        dateStyle: "medium",
        timeStyle: "short",
        hour12: false,
      }).format(d);
    return `${fmt("Africa/Lagos")} WAT · ${fmt("Africa/Nairobi")} EAT · ${fmt("UTC")} GMT`;
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Controls"
        title="Phase Control & Kill Switches"
        subtitle="Phase transitions require Owner role + 30-min recent sign-in. Ops & Owner can trigger kill switches."
      />

      {/* 4-Step Visual Phase Switcher */}
      <Card
        title="Summit Lifecycle Phase"
        kicker="4-Phase Pipeline"
        right={<StatusPill tone="purple">Active: {config.phase}</StatusPill>}
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PHASES.map((p) => {
            const active = config.phase === p.id;
            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between border p-4 ${
                  active ? "border-[#6408cd] bg-[#f4ebff]" : "border-black/25 bg-white"
                }`}
              >
                <div>
                  <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                    Phase {p.index}
                  </span>
                  <h3 className="mt-1 font-jost text-[22px] font-medium text-black">{p.name}</h3>
                </div>
                <button
                  type="button"
                  disabled={!isOwner || active}
                  onClick={() => void requestPhaseChange(p.id)}
                  className={`mt-4 ${active ? ADMIN_BTN_OUTLINE : ADMIN_BTN_PRIMARY}`}
                >
                  {active ? "Current Phase" : `Switch to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Guard Checklist */}
        <div className="mt-5 border-t border-black/15 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-space-mono text-[12px] font-bold uppercase text-black">
              Transition Guard Checklist
            </p>
            <StatusPill tone={allGuardsGreen ? "green" : "amber"}>
              {allGuardsGreen ? "All checks green" : "Checks incomplete (Override requires reason)"}
            </StatusPill>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {guards.map((g) => (
              <div key={g.id} className="flex items-center justify-between border border-black/15 px-3 py-2">
                <span className="font-switzer text-[13px] text-black">{g.label}</span>
                <StatusPill tone={g.ok ? "green" : "amber"}>{g.ok ? "READY" : "OPEN"}</StatusPill>
              </div>
            ))}
          </div>
          {!allGuardsGreen && isOwner ? (
            <label className="mt-3 block">
              <span className="font-space-mono text-[12px] uppercase text-black/65">
                Optional pre-filled Owner override reason
              </span>
              <input
                type="text"
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
                placeholder="e.g., Opening early-bird while speaker headshots finish"
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
          ) : null}
        </div>
      </Card>

      {/* Public Visibility Releases & Schedules */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Content Releases & Auto-Schedule" kicker="Section Flags">
          <div className="space-y-3">
            <div className="flex items-center justify-between border border-black/15 p-3">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold">Topics Released</p>
                <p className="font-switzer text-[13px] text-black/70">
                  Shows the 6-session Programme section & navigation link publicly.
                </p>
              </div>
              <button
                type="button"
                disabled={!isOwner}
                onClick={() =>
                  void toggleFlagWithConfirm("topicsReleased", !config.topicsReleased, "Topics Released")
                }
                className={config.topicsReleased ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
              >
                {config.topicsReleased ? "RELEASED" : "HIDDEN"}
              </button>
            </div>

            <div className="flex items-center justify-between border border-black/15 p-3">
              <div>
                <p className="font-space-grotesk text-[15px] font-bold">Speakers Released</p>
                <p className="font-switzer text-[13px] text-black/70">
                  Shows full Speaker Line-up cards & navigation link publicly.
                </p>
              </div>
              <button
                type="button"
                disabled={!isOwner}
                onClick={() =>
                  void toggleFlagWithConfirm(
                    "speakersReleased",
                    !config.speakersReleased,
                    "Speakers Released",
                  )
                }
                className={config.speakersReleased ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
              >
                {config.speakersReleased ? "RELEASED" : "HIDDEN"}
              </button>
            </div>

            <div className="border-t border-black/15 pt-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Schedule Future Transition
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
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
              <p className="mt-1.5 font-space-mono text-[12px] text-black/70">
                {formatMultiTzPreview(scheduledPhaseAt)}
              </p>
              <div className="mt-3">
                <label className="block font-space-mono text-[12px] uppercase text-black/70">
                  Topics Release Timer (optional)
                </label>
                <input
                  type="datetime-local"
                  value={scheduledTopicsAt}
                  onChange={(e) => setScheduledTopicsAt(e.target.value)}
                  disabled={!isOwner}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </div>
              <button
                type="button"
                disabled={!isOwner}
                onClick={() =>
                  admin.updateSummitConfigAudited(
                    { scheduledPhase, scheduledPhaseAt, scheduledTopicsAt },
                    "save_schedule",
                    "Updated scheduled phase/topics transition times",
                  )
                }
                className={`${ADMIN_BTN_PRIMARY} mt-3`}
              >
                Save Schedule
              </button>
            </div>
          </div>
        </Card>

        {/* All 5 Kill Switches */}
        <Card title="Emergency Kill Switches" kicker="Owner & Ops">
          <div className="space-y-3">
            {[
              {
                key: "maintenance" as const,
                title: "Maintenance Mode",
                desc: "Puts public site in maintenance notice state immediately.",
                activeWhenTrue: true,
              },
              {
                key: "paymentsEnabled" as const,
                title: "Paystack Checkout",
                desc: "Turns off ticket purchases & returns 'Ticket sales are paused' on server.",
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
                title: "Waitlist Form",
                desc: "Pauses new Phase 1 waitlist sign-ups.",
                activeWhenTrue: false,
              },
              {
                key: "showSponsorForm" as const,
                title: "Sponsor & Lead Forms",
                desc: "Disables public Partner / Country Lead / Studio submission dialogs.",
                activeWhenTrue: false,
              },
            ].map((sw) => {
              const rawVal =
                sw.key === "maintenance"
                  ? Boolean(config.maintenance)
                  : config[sw.key] !== false;
              const isAlert = sw.activeWhenTrue ? rawVal : !rawVal;

              return (
                <div
                  key={sw.key}
                  className={`flex items-center justify-between gap-3 border p-3 ${
                    isAlert ? "border-red-600 bg-red-50" : "border-black/15 bg-white"
                  }`}
                >
                  <div>
                    <p className="font-space-grotesk text-[14px] font-bold text-black">{sw.title}</p>
                    <p className="font-switzer text-[13px] text-black/70">{sw.desc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!canKill}
                    onClick={() => void toggleFlagWithConfirm(sw.key, !rawVal, sw.title)}
                    className={isAlert ? ADMIN_BTN_DANGER : ADMIN_BTN_OUTLINE}
                  >
                    {sw.activeWhenTrue
                      ? rawVal
                        ? "ON (ACTIVE)"
                        : "OFF"
                      : rawVal
                        ? "ENABLED"
                        : "PAUSED"}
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
                  admin.updateSummitConfigAudited(
                    { maintenanceKeepAccess: e.target.checked },
                    "toggle_maintenance_keep_access",
                    "Toggled Keep Access Open during maintenance",
                  )
                }
                className="size-4 accent-[#6408cd]"
              />
              <span className="font-switzer text-[13px] text-black">
                Keep <strong>My pass &amp; Vault</strong> open during Maintenance Mode
              </span>
            </label>
          </div>
        </Card>
      </div>
    </div>
  );
}
