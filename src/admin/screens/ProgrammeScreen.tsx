import { useEffect, useMemo, useState } from "react";
import { formatSessionTimes, safeExternalUrl } from "../../config";
import { resolveImageAssetUrl } from "../../lib/media";
import type { SessionDoc, SpeakerDoc } from "../../store";
import { can } from "../rbac";
import { useAdminConsole } from "../store";
import type { ModeratorRecord } from "../types";
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
  SummaryStrip,
  TabBar,
  type ConfirmSpec,
} from "../components/AdminUi";

const SPEAKER_CHECKLIST_ITEMS: { key: keyof NonNullable<SpeakerDoc["checklist"]>; label: string }[] = [
  { key: "invited", label: "Invited" },
  { key: "confirmed", label: "Confirmed" },
  { key: "bio", label: "Bio received (<=60w)" },
  { key: "headshot", label: "1:1 Headshot verified" },
  { key: "releaseForm", label: "Release signed" },
  { key: "tearDownSlide", label: "Deck / tear-down slide" },
  { key: "techCheck", label: "Tech check done" },
  { key: "compSent", label: "Pro comp pass sent" },
];

const MOD_CHECKLIST_ITEMS: { key: keyof NonNullable<ModeratorRecord["checklist"]>; label: string }[] = [
  { key: "shortlisted", label: "Shortlisted" },
  { key: "invited", label: "Invited" },
  { key: "confirmed", label: "Confirmed" },
  { key: "bioPhoto", label: "Bio & headshot" },
  { key: "briefingCall", label: "Briefing call done" },
  { key: "cueSheet", label: "Cue sheet shared" },
  { key: "techCheck", label: "Tech check passed" },
];

const TRACK_SUGGESTIONS = [
  "Design",
  "Deliver",
  "Construct",
  "BIM & Standards",
  "Site Capture",
  "AI Workflows",
  "Digital Twins",
  "Construction Fintech",
];

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function addMinutesToWat(startWat: string, mins: number): string {
  const base = parseMinutes(startWat);
  if (base === null) return startWat;
  const total = (base + mins) % (24 * 60);
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  const m = String(total % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function sessionCompleteness(s: SessionDoc, speakers: SpeakerDoc[], moderators: ModeratorRecord[]): { done: number; total: number } {
  const shortDesc = s.shortDescription || s.body || "";
  const assignedSpeakers = speakers.filter((sp) => sp.session === s.n && sp.status !== "withdrawn" && !sp.isReserve);
  const hasMod = Boolean(s.moderatorId || s.moderatorName || moderators.some((m) => m.session === s.n));
  const checks = [
    Boolean(s.title?.trim()) && !s.title.toLowerCase().includes("untitled"),
    shortDesc.trim().length >= 20,
    assignedSpeakers.length >= (s.day === "Build Day" ? 1 : 2) || (s.speakerIds?.length || 0) >= 2,
    s.day === "Build Day" ? (s.segments?.reduce((a, b) => a + b.minutes, 0) === 120) : hasMod,
    Boolean(s.startTimeWat && s.endTimeWat),
  ];
  return { done: checks.filter(Boolean).length, total: checks.length };
}

export function ProgrammeScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const {
    sessions,
    speakers,
    moderators,
    sponsors,
    talentContacts,
    pendingSpeakerIntakes,
    config,
    role,
  } = admin;

  const canEdit = can(role, "programme_edit");
  const canViewPiiContacts = role === "owner" || role === "ops";

  const [tab, setTab] = useState<"sessions" | "speakers" | "moderators" | "run_of_show">("sessions");
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [editSession, setEditSession] = useState<SessionDoc | null>(null);
  const [editSpeaker, setEditSpeaker] = useState<SpeakerDoc | null>(null);
  const [headshotCrop, setHeadshotCrop] = useState<"object-top" | "object-center">("object-top");
  const [contactDraft, setContactDraft] = useState({
    email: "",
    phone: "",
    releaseFileUrl: "",
    notes: "",
  });
  const [intakeUrlPreview, setIntakeUrlPreview] = useState<string>("");
  const [editMod, setEditMod] = useState<ModeratorRecord | null>(null);
  const [speakerFilter, setSpeakerFilter] = useState<string>("all");
  const [sessionWarnings, setSessionWarnings] = useState<string[]>([]);

  useEffect(() => {
    void admin.fetchProgrammeContextServer();
  }, []);

  const orderedSessions = useMemo(
    () => [...sessions].sort((a, b) => a.order - b.order),
    [sessions],
  );

  // Readiness strip metrics
  const summitSessions = orderedSessions.filter((s) => s.day !== "Build Day" && s.n !== "BD");
  const activeSpeakers = speakers.filter((sp) => !sp.isReserve && sp.status !== "withdrawn");
  const completeSessionsCount = summitSessions.filter(
    (s) => sessionCompleteness(s, speakers, moderators).done === 5,
  ).length;
  const confirmedSpeakersCount = speakers.filter(
    (sp) =>
      !sp.isReserve &&
      (sp.status === "confirmed" ||
        sp.status === "details_received" ||
        sp.status === "ready" ||
        sp.status === "slides_received" ||
        sp.status === "release_signed"),
  ).length;
  const confirmedModsCount = moderators.filter((m) => m.checklist?.confirmed || m.isPublished).length;

  // Overlap & <20m gap detection
  const scheduleIssues = useMemo(() => {
    const overlaps: string[] = [];
    const tightGaps: string[] = [];
    (["Build Day", "Day 1", "Day 2"] as const).forEach((day) => {
      const daySess = orderedSessions
        .filter((s) => (s.day || "Day 1") === day)
        .sort((a, b) => (parseMinutes(a.startTimeWat) || 0) - (parseMinutes(b.startTimeWat) || 0));
      for (let i = 0; i < daySess.length; i++) {
        for (let j = i + 1; j < daySess.length; j++) {
          const aStart = parseMinutes(daySess[i].startTimeWat);
          const aEnd = parseMinutes(daySess[i].endTimeWat);
          const bStart = parseMinutes(daySess[j].startTimeWat);
          const bEnd = parseMinutes(daySess[j].endTimeWat);
          if (aStart !== null && aEnd !== null && bStart !== null && bEnd !== null) {
            if (aStart < bEnd && bStart < aEnd) {
              overlaps.push(
                `${day}: ${daySess[i].n} (${daySess[i].startTimeWat}–${daySess[i].endTimeWat}) overlaps ${daySess[j].n} (${daySess[j].startTimeWat}–${daySess[j].endTimeWat})`,
              );
            } else if (j === i + 1 && bStart - aEnd < 20) {
              tightGaps.push(
                `${day}: ${bStart - aEnd} min gap between ${daySess[i].n} and ${daySess[j].n} (recommended >= 20 min)`,
              );
            }
          }
        }
      }
    });
    return { overlaps, tightGaps };
  }, [orderedSessions]);

  const signedSponsors = useMemo(
    () => sponsors.filter((sp) => sp.stage === "signed" || sp.stage === "paid"),
    [sponsors],
  );

  async function moveSessionOrder(sess: SessionDoc, dir: -1 | 1) {
    if (!canEdit) return;
    const lane = orderedSessions.filter((s) => (s.day || "Day 1") === (sess.day || "Day 1"));
    const idx = lane.findIndex((s) => s.id === sess.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= lane.length) return;
    const target = lane[swapIdx];
    await admin.saveSessionServer({ ...sess, order: target.order }, "Reordered session within day lane");
    await admin.saveSessionServer({ ...target, order: sess.order }, "Reordered session within day lane");
  }

  function openSpeakerDrawer(sp: SpeakerDoc) {
    setEditSpeaker({ ...sp });
    setIntakeUrlPreview("");
    const tc = talentContacts[sp.id];
    setContactDraft({
      email: tc?.email || "",
      phone: tc?.phone || "",
      releaseFileUrl: tc?.releaseFileUrl || "",
      notes: tc?.notes || "",
    });
  }

  const filteredSpeakers = useMemo(() => {
    return [...speakers]
      .filter((sp) => {
        if (speakerFilter === "all") return true;
        if (speakerFilter === "reserve") return Boolean(sp.isReserve) || sp.status === "reserve";
        return (sp.status || "shortlisted") === speakerFilter;
      })
      .sort((a, b) => a.order - b.order);
  }, [speakerFilter, speakers]);

  async function handlePrintRunOfShow() {
    await admin.logRunOfShowPrintServer();
    window.print();
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        kicker="Event & Site · Programme"
        title="Programme & Talent"
        subtitle="Build sessions, speakers, moderators, and the day-of running order privately before release."
        actions={
          Object.keys(pendingSpeakerIntakes).length > 0 ? (
            <StatusPill tone="purple">
              {Object.keys(pendingSpeakerIntakes).length} pending speaker intake
            </StatusPill>
          ) : null
        }
      />

      <datalist id="programme-session-slots">
        {orderedSessions.map((s) => (
          <option key={s.id} value={s.n} label={s.title || `Session ${s.n}`} />
        ))}
        <option value="ALL" label="All Sessions" />
      </datalist>

      <div className="print:hidden">
        <SummaryStrip
          items={[
            {
              label: "Sessions Complete",
              value: `${completeSessionsCount} / ${Math.max(summitSessions.length, 1)}`,
              tone:
                summitSessions.length > 0 && completeSessionsCount === summitSessions.length
                  ? "green"
                  : "default",
              sub: `${orderedSessions.length} total (${summitSessions.length} summit)`,
            },
            {
              label: "Speakers Confirmed",
              value: `${confirmedSpeakersCount} / ${Math.max(activeSpeakers.length, 1)}`,
              tone:
                activeSpeakers.length > 0 && confirmedSpeakersCount >= activeSpeakers.length
                  ? "green"
                  : "default",
              sub: `${speakers.length} total profiles`,
            },
            {
              label: "Moderators Confirmed",
              value: `${confirmedModsCount} / ${Math.max(moderators.length, 1)}`,
              tone:
                moderators.length > 0 && confirmedModsCount >= moderators.length
                  ? "green"
                  : "default",
              sub: `${moderators.length} assigned`,
            },
            {
              label: "Public Release",
              value: (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <StatusPill tone={config.topicsReleased ? "green" : "amber"}>
                    Topics {config.topicsReleased ? "Live" : "Hidden"}
                  </StatusPill>
                  <StatusPill tone={config.speakersReleased ? "green" : "amber"}>
                    Speakers {config.speakersReleased ? "Live" : "Hidden"}
                  </StatusPill>
                </div>
              ),
            },
          ]}
        />
      </div>

      <div className="print:hidden">
        <TabBar
          tabs={[
            { id: "sessions" as const, label: "Sessions", count: orderedSessions.length },
            { id: "speakers" as const, label: "Speakers", count: speakers.length },
            { id: "moderators" as const, label: "Moderators", count: moderators.length },
            { id: "run_of_show" as const, label: "Run of Show" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {scheduleIssues.overlaps.length > 0 || scheduleIssues.tightGaps.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3.5 font-switzer text-[13px] text-amber-950 print:hidden">
          {scheduleIssues.overlaps.map((w) => (
            <p key={w} className="font-semibold text-red-800">
              Overlap: {w}
            </p>
          ))}
          {scheduleIssues.tightGaps.map((g) => (
            <p key={g}>Break gap notice: {g}</p>
          ))}
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB A: SESSIONS                                                       */}
      {/* ===================================================================== */}
      {tab === "sessions" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-black/10 bg-white p-1">
              <button
                type="button"
                onClick={() => setViewMode("board")}
                className={`cursor-pointer rounded-md px-3 py-1.5 font-space-grotesk text-[13px] font-semibold transition-colors ${
                  viewMode === "board"
                    ? "bg-[#121212] text-[#e2ff51]"
                    : "text-black/70 hover:text-black"
                }`}
              >
                Board View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`cursor-pointer rounded-md px-3 py-1.5 font-space-grotesk text-[13px] font-semibold transition-colors ${
                  viewMode === "list"
                    ? "bg-[#121212] text-[#e2ff51]"
                    : "text-black/70 hover:text-black"
                }`}
              >
                List Table
              </button>
            </div>
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setSessionWarnings([]);
                  setEditSession({
                    id: `session-${Date.now()}`,
                    n: "BD",
                    title: "",
                    body: "",
                    shortDescription: "",
                    longDescription: "",
                    track: "Design",
                    stack: [],
                    day: "Build Day",
                    startTimeWat: "14:00",
                    endTimeWat: "16:00",
                    durationMin: 120,
                    segments: [
                      { title: "Design Track", minutes: 40, track: "Design" },
                      { title: "Deliver Track", minutes: 40, track: "Deliver" },
                      { title: "Construct Track", minutes: 40, track: "Construct" },
                    ],
                    isPublished: false,
                    order: orderedSessions.length + 1,
                  });
                }}
                className={ADMIN_BTN_OUTLINE}
              >
                + Add Session / Build Day
              </button>
            ) : null}
          </div>

          {editSession ? (
            <Card
              title={`Editing ${editSession.day || "Day 1"} · Slot ${editSession.n}`}
              kicker="Session Editor Drawer"
              right={
                <div className="flex flex-wrap gap-2">
                  {editSession.backupTopic && canEdit ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRequestConfirm({
                          level: 2,
                          title: `Swap Session ${editSession.n} with Backup Topic?`,
                          summary:
                            "This replaces the live session title and short description with the backup topic and logs the previous version in topicHistory.",
                          details: (
                            <div className="space-y-1.5 font-space-mono text-[12px]">
                              <p className="text-red-800 line-through">Current: {editSession.title}</p>
                              <p className="font-bold text-emerald-900">
                                Backup: {editSession.backupTopic}
                              </p>
                            </div>
                          ),
                          requireReason: true,
                          minReasonLength: 5,
                          confirmLabel: "Swap with backup",
                          onConfirm: async (reason) => {
                            const ok = await admin.swapSessionBackupServer(editSession.id, reason);
                            if (ok) setEditSession(null);
                          },
                        });
                      }}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Swap with backup
                    </button>
                  ) : null}
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRequestConfirm({
                          level: 2,
                          title: `Delete Session ${editSession.n}?`,
                          summary:
                            "Deletion is blocked if a signed/paid Founding Session Partner is assigned to this slot.",
                          confirmLabel: "Delete session",
                          onConfirm: async () => {
                            const ok = await admin.deleteSessionServer(editSession.id);
                            if (ok) setEditSession(null);
                          },
                        });
                      }}
                      className={ADMIN_BTN_DANGER}
                    >
                      Delete
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setEditSession(null)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Close
                  </button>
                </div>
              }
            >
              {sessionWarnings.length > 0 ? (
                <div className="mb-3 border border-amber-600 bg-amber-50 p-2.5 font-space-mono text-[12px] text-amber-950">
                  {sessionWarnings.map((w) => (
                    <p key={w}>Warning: {w}</p>
                  ))}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Slot Code (e.g. BD, 01, 02…)</span>
                  <input
                    type="text"
                    value={editSession.n}
                    onChange={(e) => setEditSession({ ...editSession, n: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Day Lane</span>
                  <select
                    value={editSession.day || "Day 1"}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        day: e.target.value as "Build Day" | "Day 1" | "Day 2",
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="Build Day">Build Day (Sat 21 Aug)</option>
                    <option value="Day 1">Day 1 (Fri 17 Sep)</option>
                    <option value="Day 2">Day 2 (Sat 18 Sep)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Track / Theme</span>
                  <input
                    type="text"
                    list="track-suggestions"
                    value={editSession.track || ""}
                    onChange={(e) => setEditSession({ ...editSession, track: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                  <datalist id="track-suggestions">
                    {TRACK_SUGGESTIONS.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>

                <label className="block sm:col-span-3">
                  <div className="flex justify-between">
                    <span className="font-space-mono text-[12px] uppercase">Title (max 100)</span>
                    <span
                      className={`font-space-mono text-[12px] ${
                        editSession.title.length > 100 ? "font-bold text-red-700" : "text-black/60"
                      }`}
                    >
                      {editSession.title.length} / 100
                    </span>
                  </div>
                  <input
                    type="text"
                    value={editSession.title}
                    onChange={(e) => setEditSession({ ...editSession, title: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Start WAT (HH:MM)</span>
                  <input
                    type="text"
                    value={editSession.startTimeWat || "10:00"}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      const dur = editSession.durationMin || (editSession.day === "Build Day" ? 120 : 65);
                      setEditSession({
                        ...editSession,
                        startTimeWat: nextStart,
                        endTimeWat: addMinutesToWat(nextStart, dur),
                      });
                    }}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Duration (min)</span>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={editSession.durationMin ?? (editSession.day === "Build Day" ? 120 : 65)}
                    onChange={(e) => {
                      const dur = Number(e.target.value) || 65;
                      setEditSession({
                        ...editSession,
                        durationMin: dur,
                        endTimeWat: addMinutesToWat(editSession.startTimeWat || "10:00", dur),
                      });
                    }}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Multi-TZ Preview</span>
                  <div className="mt-1 border border-black/20 bg-[#f6f6f6] px-3 py-2 font-space-mono text-[12px] text-black/80">
                    {formatSessionTimes(
                      editSession.startTimeWat || "10:00",
                      editSession.endTimeWat || "11:05",
                    )}
                  </div>
                </label>

                <label className="block sm:col-span-3">
                  <div className="flex justify-between">
                    <span className="font-space-mono text-[12px] uppercase">
                      Short Description (Cards, max 180)
                    </span>
                    <span
                      className={`font-space-mono text-[12px] ${
                        (editSession.shortDescription ?? editSession.body).length > 180
                          ? "font-bold text-red-700"
                          : "text-black/60"
                      }`}
                    >
                      {(editSession.shortDescription ?? editSession.body).length} / 180
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={editSession.shortDescription ?? editSession.body}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        shortDescription: e.target.value,
                        body: e.target.value,
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <label className="block sm:col-span-3">
                  <div className="flex justify-between">
                    <span className="font-space-mono text-[12px] uppercase">
                      Long Description / African Context (max 600)
                    </span>
                    <span className="font-space-mono text-[12px] text-black/60">
                      {(editSession.longDescription ?? editSession.africanAngle ?? "").length} / 600
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={editSession.longDescription ?? editSession.africanAngle ?? ""}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        longDescription: e.target.value,
                        africanAngle: e.target.value,
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Assigned Founding Partner
                  </span>
                  <select
                    value={editSession.sponsorId || ""}
                    onChange={(e) => {
                      const sp = signedSponsors.find((x) => x.id === e.target.value);
                      setEditSession({
                        ...editSession,
                        sponsorId: e.target.value,
                        partner: sp ? sp.publicName || sp.company : "",
                      });
                    }}
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="">Open / No Sponsor</option>
                    {signedSponsors.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.company} (Slot {sp.sessionN || "TBD"} · {sp.stage})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Walkthrough Offset (min)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={editSession.sponsorWalkthroughStart ?? 40}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        sponsorWalkthroughStart: Number(e.target.value),
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Moderator</span>
                  <select
                    value={editSession.moderatorId || ""}
                    onChange={(e) => {
                      const mod = moderators.find((m) => m.id === e.target.value);
                      setEditSession({
                        ...editSession,
                        moderatorId: e.target.value,
                        moderatorName: mod ? mod.name : "",
                      });
                    }}
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="">Select moderator…</option>
                    {moderators.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (S{m.session})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Public Partner Label Preview */}
              {editSession.sponsorId || editSession.partner ? (
                <div className="mt-3 border border-[#6408cd]/30 bg-[#f4ebff] px-3 py-2 font-space-mono text-[12px] text-[#6408cd]">
                  Public label preview:{" "}
                  <strong>Founding Session Partner: {editSession.partner || "Assigned"}</strong>{" "}
                  (Walkthrough @ min {editSession.sponsorWalkthroughStart ?? 40}, 5 min)
                </div>
              ) : null}

              {/* Build Day 120-minute Segment Builder */}
              {editSession.day === "Build Day" || editSession.n === "BD" ? (
                <div className="mt-4 border border-black/25 bg-[#f8f8f8] p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                      Build Day Segments (must total exactly 120 minutes)
                    </p>
                    <span className="font-space-mono text-[12px] font-bold">
                      Total:{" "}
                      {(editSession.segments || []).reduce((acc, s) => acc + Number(s.minutes || 0), 0)}{" "}
                      / 120 min
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {(editSession.segments || []).map((seg, i) => (
                      <div key={i} className="grid gap-2 sm:grid-cols-[1fr_110px_130px_auto]">
                        <input
                          type="text"
                          value={seg.title}
                          placeholder="Segment title"
                          onChange={(e) => {
                            const next = [...(editSession.segments || [])];
                            next[i] = { ...seg, title: e.target.value };
                            setEditSession({ ...editSession, segments: next });
                          }}
                          className={ADMIN_INPUT}
                        />
                        <input
                          type="number"
                          value={seg.minutes}
                          onChange={(e) => {
                            const next = [...(editSession.segments || [])];
                            next[i] = { ...seg, minutes: Number(e.target.value) };
                            setEditSession({ ...editSession, segments: next });
                          }}
                          className={ADMIN_INPUT}
                        />
                        <select
                          value={seg.track}
                          onChange={(e) => {
                            const next = [...(editSession.segments || [])];
                            next[i] = { ...seg, track: e.target.value };
                            setEditSession({ ...editSession, segments: next });
                          }}
                          className={ADMIN_INPUT}
                        >
                          <option value="Design">Design</option>
                          <option value="Deliver">Deliver</option>
                          <option value="Construct">Construct</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (editSession.segments || []).filter((_, j) => j !== i);
                            setEditSession({ ...editSession, segments: next });
                          }}
                          className={ADMIN_BTN_OUTLINE}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditSession({
                          ...editSession,
                          segments: [
                            ...(editSession.segments || []),
                            { title: "Practical Demo", minutes: 30, track: "Design" },
                          ],
                        })
                      }
                      className={ADMIN_BTN_OUTLINE}
                    >
                      + Add Segment
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Backup Topic Title</span>
                  <input
                    type="text"
                    value={editSession.backupTopic || ""}
                    onChange={(e) => setEditSession({ ...editSession, backupTopic: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Tools / Stack (comma separated)
                  </span>
                  <input
                    type="text"
                    value={editSession.stack.join(", ")}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        stack: e.target.value
                          .split(",")
                          .map((x) => x.trim())
                          .filter(Boolean),
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>

              {editSession.topicHistory && editSession.topicHistory.length > 0 ? (
                <div className="mt-3 border border-black/15 bg-[#f8f8f8] p-3">
                  <p className="font-space-mono text-[11px] font-bold uppercase text-black/65">
                    Topic Swap History
                  </p>
                  {editSession.topicHistory.map((h, idx) => (
                    <p key={idx} className="mt-1 font-space-mono text-[12px]">
                      {h.swappedAt.slice(0, 10)}: "{h.previousTitle}" → "{h.newTitle}" ({h.reason})
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/15 pt-4">
                <label className="flex items-center gap-2 font-space-mono text-[12px]">
                  <input
                    type="checkbox"
                    checked={editSession.isPublished}
                    onChange={(e) =>
                      setEditSession({ ...editSession, isPublished: e.target.checked })
                    }
                    className="size-4 accent-[#6408cd]"
                  />
                  Published when topicsReleased = true
                </label>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await admin.saveSessionServer(editSession);
                      if (res.ok) {
                        setSessionWarnings(res.warnings || []);
                        if (!res.warnings?.length) setEditSession(null);
                      }
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Save Session
                  </button>
                ) : null}
              </div>
            </Card>
          ) : null}

          {viewMode === "board" ? (
            <div className="grid gap-4 lg:grid-cols-3">
              {(["Build Day", "Day 1", "Day 2"] as const).map((lane) => {
                const laneSessions = orderedSessions.filter((s) => (s.day || "Day 1") === lane);
                return (
                  <Card
                    key={lane}
                    kicker={lane === "Build Day" ? "Sat 21 Aug" : lane === "Day 1" ? "Fri 17 Sep" : "Sat 18 Sep"}
                    title={`${lane} (${laneSessions.length})`}
                  >
                    <div className="space-y-2.5">
                      {laneSessions.length === 0 ? (
                        <p className="py-4 text-center font-space-mono text-[12px] text-black/50">
                          No sessions in {lane}.
                        </p>
                      ) : (
                        laneSessions.map((sess, idx) => {
                          const comp = sessionCompleteness(sess, speakers, moderators);
                          const sessSpeakers = speakers.filter(
                            (sp) => sp.session === sess.n && !sp.isReserve && sp.status !== "withdrawn",
                          );
                          return (
                            <div
                              key={sess.id}
                              className="rounded-lg border border-black/10 bg-[#fafafa] p-3.5 transition-colors hover:border-black/25 hover:bg-white"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-space-mono text-[12px] font-bold text-[#6408cd]">
                                  SLOT {sess.n} · {sess.startTimeWat || "10:00"} WAT
                                </span>
                                <StatusPill
                                  tone={comp.done === comp.total ? "green" : comp.done >= 3 ? "amber" : "neutral"}
                                >
                                  {comp.done}/{comp.total} ready
                                </StatusPill>
                              </div>
                              <p className="mt-1.5 font-space-grotesk text-[15px] font-semibold text-black">
                                {sess.title || "Untitled"}
                              </p>
                              <p className="mt-1 font-switzer text-[12px] text-black/65">
                                Speakers: {sessSpeakers.map((s) => s.name).join(", ") || "None assigned"}
                              </p>
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                <StatusPill tone={sess.partner ? "purple" : "neutral"}>
                                  {sess.partner ? `Partner: ${sess.partner}` : "Open slot"}
                                </StatusPill>
                                {canEdit ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => void moveSessionOrder(sess, -1)}
                                      className="cursor-pointer rounded border border-black/15 bg-white px-2 py-1 font-space-mono text-[11px] hover:bg-black/5 disabled:opacity-30"
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === laneSessions.length - 1}
                                      onClick={() => void moveSessionOrder(sess, 1)}
                                      className="cursor-pointer rounded border border-black/15 bg-white px-2 py-1 font-space-mono text-[11px] hover:bg-black/5 disabled:opacity-30"
                                    >
                                      ↓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSessionWarnings([]);
                                        setEditSession({ ...sess });
                                      }}
                                      className="cursor-pointer rounded-md bg-[#121212] px-3 py-1 font-space-grotesk text-[12px] font-semibold text-[#e2ff51] hover:bg-[#6408cd] hover:text-white"
                                    >
                                      Edit
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-switzer text-[13px]">
                  <thead>
                    <tr className="border-b border-black/15 bg-[#fafafa] font-space-grotesk text-[12px] font-semibold text-black/65">
                      <th className="p-2.5">Slot</th>
                      <th className="p-2.5">Day & Time (WAT)</th>
                      <th className="p-2.5">Title</th>
                      <th className="p-2.5">Partner</th>
                      <th className="p-2.5">Readiness</th>
                      <th className="p-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedSessions.map((sess) => {
                      const comp = sessionCompleteness(sess, speakers, moderators);
                      return (
                        <tr key={sess.id} className="border-b border-black/10 hover:bg-[#fafafa]">
                          <td className="p-2.5 font-space-mono font-bold text-[#6408cd]">{sess.n}</td>
                          <td className="p-2.5 font-space-mono text-[12px]">
                            {sess.day || "Day 1"} · {sess.startTimeWat || "10:00"}
                          </td>
                          <td className="p-2.5 font-space-grotesk font-semibold">{sess.title || "Untitled"}</td>
                          <td className="p-2.5">{sess.partner || "Open slot"}</td>
                          <td className="p-2.5">
                            <StatusPill tone={comp.done === comp.total ? "green" : "neutral"}>
                              {comp.done}/{comp.total}
                            </StatusPill>
                          </td>
                          <td className="p-2.5">
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => setEditSession({ ...sess })}
                                className={ADMIN_BTN_OUTLINE}
                              >
                                Edit
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB B: SPEAKERS                                                       */}
      {/* ===================================================================== */}
      {tab === "speakers" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1 rounded-lg border border-black/10 bg-white p-1">
              {(
                [
                  "all",
                  "shortlisted",
                  "invited",
                  "confirmed",
                  "details_received",
                  "ready",
                  "reserve",
                  "withdrawn",
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSpeakerFilter(st)}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 font-space-grotesk text-[12px] font-semibold capitalize transition-colors ${
                    speakerFilter === st
                      ? "bg-[#121212] text-[#e2ff51]"
                      : "text-black/65 hover:bg-black/5 hover:text-black"
                  }`}
                >
                  {st.replace(/_/g, " ")}
                </button>
              ))}
            </div>
            {canEdit ? (
              <button
                type="button"
                onClick={() =>
                  openSpeakerDrawer({
                    id: `speaker-${Date.now()}`,
                    session: orderedSessions.find((s) => s.day !== "Build Day")?.n || orderedSessions[0]?.n || "01",
                    focus: "",
                    name: "",
                    role: "",
                    firm: "",
                    location: "Nigeria",
                    bio: "",
                    photoUrl: "",
                    status: "shortlisted",
                    isReserve: false,
                    checklist: {},
                    isPublished: false,
                    order: speakers.length + 1,
                  })
                }
                className={ADMIN_BTN_PRIMARY}
              >
                + Add Speaker
              </button>
            ) : null}
          </div>

          {editSpeaker ? (
            <Card
              title={editSpeaker.name || "New Speaker Profile"}
              kicker={`Speaker Drawer · Session ${editSpeaker.session}`}
              right={
                <div className="flex flex-wrap gap-2">
                  {canEdit && editSpeaker.status !== "withdrawn" ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRequestConfirm({
                          level: 2,
                          title: `Mark ${editSpeaker.name} as Withdrawn?`,
                          summary:
                            "This immediately unpublishes the speaker from the public site (isPublished = false) and records an alert for the team.",
                          requireReason: true,
                          minReasonLength: 5,
                          confirmLabel: "Withdraw & Unpublish",
                          onConfirm: async (reason) => {
                            const ok = await admin.withdrawSpeakerServer(editSpeaker.id, reason);
                            if (ok) setEditSpeaker(null);
                          },
                        });
                      }}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Mark Withdrawn
                    </button>
                  ) : null}
                  {canEdit && speakers.some((sp) => sp.id === editSpeaker.id) ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRequestConfirm({
                          level: 2,
                          title: `Delete Speaker ${editSpeaker.name || editSpeaker.id}?`,
                          summary:
                            "Permanently removes this speaker profile from the programme and unlinks any pending intake data.",
                          confirmLabel: "Delete speaker",
                          onConfirm: async () => {
                            const ok = await admin.deleteSpeakerServer(editSpeaker.id);
                            if (ok) setEditSpeaker(null);
                          },
                        });
                      }}
                      className={ADMIN_BTN_DANGER}
                    >
                      Delete
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setEditSpeaker(null)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Close
                  </button>
                </div>
              }
            >
              {/* Pending Self-Serve Intake Review Banner */}
              {pendingSpeakerIntakes[editSpeaker.id] ? (
                <div className="mb-4 border-2 border-[#6408cd] bg-[#f4ebff] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                        External Speaker Intake Submission Pending Review
                      </p>
                      <p className="mt-1 font-switzer text-[13px] text-black/80">
                        Submitted by {pendingSpeakerIntakes[editSpeaker.id].name} at{" "}
                        {pendingSpeakerIntakes[editSpeaker.id].submittedAt.slice(0, 16)}. Bio:{" "}
                        "{pendingSpeakerIntakes[editSpeaker.id].bio.slice(0, 100)}…"
                      </p>
                    </div>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await admin.applySpeakerIntakeServer(editSpeaker.id);
                          if (ok) setEditSpeaker(null);
                        }}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        Apply Intake to Profile
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-[1fr_140px]">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Assigned Session Slot</span>
                    <input
                      type="text"
                      list="programme-session-slots"
                      value={editSpeaker.session}
                      onChange={(e) => setEditSpeaker({ ...editSpeaker, session: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Status</span>
                    <select
                      value={editSpeaker.status || "shortlisted"}
                      onChange={(e) =>
                        setEditSpeaker({
                          ...editSpeaker,
                          status: e.target.value as SpeakerDoc["status"],
                        })
                      }
                      className={`${ADMIN_INPUT} mt-1`}
                    >
                      <option value="shortlisted">Shortlisted</option>
                      <option value="invited">Invited</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="details_received">Details received</option>
                      <option value="ready">Ready</option>
                      <option value="reserve">Reserve</option>
                      <option value="declined">Declined</option>
                      <option value="withdrawn">Withdrawn</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Full Name</span>
                    <input
                      type="text"
                      value={editSpeaker.name}
                      onChange={(e) => setEditSpeaker({ ...editSpeaker, name: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Role / Title</span>
                    <input
                      type="text"
                      value={editSpeaker.role}
                      onChange={(e) => setEditSpeaker({ ...editSpeaker, role: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Firm / Practice</span>
                    <input
                      type="text"
                      value={editSpeaker.firm}
                      onChange={(e) => setEditSpeaker({ ...editSpeaker, firm: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Location</span>
                    <input
                      type="text"
                      value={editSpeaker.location}
                      onChange={(e) => setEditSpeaker({ ...editSpeaker, location: e.target.value })}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                </div>

                {/* 1:1 Photo Crop Preview */}
                <div className="space-y-2">
                  <div className="size-32 overflow-hidden border-2 border-black bg-[#f6f6f6]">
                    {resolveImageAssetUrl(editSpeaker.photoUrl) ? (
                      <img
                        src={resolveImageAssetUrl(editSpeaker.photoUrl)}
                        alt={editSpeaker.name}
                        referrerPolicy="no-referrer"
                        className={`size-full object-cover ${headshotCrop}`}
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center p-2 text-center font-space-mono text-[11px] text-black/45">
                        1:1 Headshot
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setHeadshotCrop((c) => (c === "object-top" ? "object-center" : "object-top"))
                    }
                    className="w-full border border-black/30 py-1 font-space-mono text-[11px] uppercase"
                  >
                    Crop: {headshotCrop === "object-top" ? "Top" : "Center"}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Photo URL (https:// or public Google Drive link)
                  </span>
                  <input
                    type="url"
                    value={editSpeaker.photoUrl}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, photoUrl: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">LinkedIn / Website</span>
                  <input
                    type="text"
                    value={editSpeaker.socials || ""}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, socials: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>

              <label className="mt-3 block">
                <div className="flex justify-between">
                  <span className="font-space-mono text-[12px] uppercase">
                    Public Bio (60 words max)
                  </span>
                  <span
                    className={`font-space-mono text-[12px] ${
                      countWords(editSpeaker.bio) > 60 ? "font-bold text-red-700" : "text-black/60"
                    }`}
                  >
                    {countWords(editSpeaker.bio)} / 60 words
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={editSpeaker.bio}
                  onChange={(e) => setEditSpeaker({ ...editSpeaker, bio: e.target.value })}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </label>

              {/* 8-Item Onboarding Checklist */}
              <div className="mt-4 border-t border-black/15 pt-3">
                <p className="mb-2 font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  8-Point Speaker Readiness Checklist
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SPEAKER_CHECKLIST_ITEMS.map(({ key, label }) => {
                    const checked = Boolean(editSpeaker.checklist?.[key]);
                    return (
                      <label key={key} className="flex items-center gap-2 font-space-mono text-[12px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEditSpeaker({
                              ...editSpeaker,
                              checklist: {
                                ...(editSpeaker.checklist || {}),
                                [key]: e.target.checked,
                              },
                            })
                          }
                          className="size-4 accent-[#6408cd]"
                        />
                        {label}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 30-Day Tokenised Speaker Intake Portal Link */}
              <div className="mt-4 border border-black/20 bg-[#f8f8f8] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-space-mono text-[12px] font-bold uppercase">
                      Self-Serve Speaker Intake Portal (30-day token, no login required)
                    </p>
                    <p className="font-switzer text-[13px] text-black/70">
                      Share with the speaker so they can upload bio, headshot, and release sign-off.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await admin.createSpeakerIntakeLinkServer(editSpeaker.id, false);
                        if (res.ok && res.intakeToken) {
                          const url = `${window.location.origin}/?speakerIntake=${encodeURIComponent(res.intakeToken)}`;
                          setIntakeUrlPreview(url);
                          await navigator.clipboard?.writeText(url).catch(() => {});
                        }
                      }}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Generate &amp; Copy Intake Link
                    </button>
                    <button
                      type="button"
                      onClick={() => void admin.createSpeakerIntakeLinkServer(editSpeaker.id, true)}
                      className="border border-red-700/40 px-3 py-1.5 font-space-mono text-[11px] uppercase text-red-800 hover:bg-red-50"
                    >
                      Revoke Link
                    </button>
                  </div>
                </div>
                {intakeUrlPreview ? (
                  <p className="mt-2 break-all border border-black/15 bg-white p-2 font-space-mono text-[11px]">
                    {intakeUrlPreview}
                  </p>
                ) : null}
              </div>

              {/* Private PII Contact Section — STRICTLY Owner & Ops only */}
              {canViewPiiContacts ? (
                <div className="mt-4 border border-[#6408cd]/40 bg-[#f4ebff]/50 p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                      Private Talent Contact (talentContacts · Owner &amp; Ops Only)
                    </p>
                    <button
                      type="button"
                      onClick={() => void admin.saveTalentContactServer(editSpeaker.id, contactDraft)}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Save Contact PII
                    </button>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input
                      type="email"
                      value={contactDraft.email}
                      onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })}
                      placeholder="Private email (never public)"
                      className={ADMIN_INPUT}
                    />
                    <input
                      type="text"
                      value={contactDraft.phone}
                      onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })}
                      placeholder="Phone / WhatsApp (+234...)"
                      className={ADMIN_INPUT}
                    />
                    <input
                      type="url"
                      value={contactDraft.releaseFileUrl}
                      onChange={(e) =>
                        setContactDraft({ ...contactDraft, releaseFileUrl: e.target.value })
                      }
                      placeholder="Signed release file URL"
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/15 pt-4">
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 font-space-mono text-[12px]">
                    <input
                      type="checkbox"
                      checked={Boolean(editSpeaker.isReserve)}
                      onChange={(e) =>
                        setEditSpeaker({ ...editSpeaker, isReserve: e.target.checked })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    Reserve Pool Speaker
                  </label>
                  <label className="flex items-center gap-2 font-space-mono text-[12px]">
                    <input
                      type="checkbox"
                      checked={editSpeaker.isPublished}
                      disabled={editSpeaker.status === "withdrawn"}
                      onChange={(e) =>
                        setEditSpeaker({ ...editSpeaker, isPublished: e.target.checked })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    Published when speakersReleased = true
                  </label>
                </div>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await admin.saveSpeakerServer(editSpeaker);
                      if (ok) setEditSpeaker(null);
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Save Speaker
                  </button>
                ) : null}
              </div>
            </Card>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            {filteredSpeakers.map((sp) => {
              const checkCount = SPEAKER_CHECKLIST_ITEMS.filter(
                (i) => Boolean(sp.checklist?.[i.key]),
              ).length;
              const hasPendingIntake = Boolean(pendingSpeakerIntakes[sp.id]);
              return (
                <div
                  key={sp.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-black/10 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                >
                  <div className="flex items-start gap-3">
                    {resolveImageAssetUrl(sp.photoUrl) ? (
                      <img
                        src={resolveImageAssetUrl(sp.photoUrl)}
                        alt={sp.name}
                        referrerPolicy="no-referrer"
                        className="size-12 shrink-0 rounded-md border border-black/15 object-cover"
                      />
                    ) : (
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-md border border-black/10 bg-[#f6f6f6] font-space-mono text-[11px]">
                        S{sp.session}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill tone="purple">S{sp.session}</StatusPill>
                        <StatusPill
                          tone={
                            sp.status === "withdrawn" || sp.status === "declined"
                              ? "red"
                              : sp.isReserve
                                ? "amber"
                                : sp.isPublished
                                  ? "green"
                                  : "neutral"
                          }
                        >
                          {sp.isReserve ? "Reserve" : sp.status || "shortlisted"}
                        </StatusPill>
                        {hasPendingIntake ? <StatusPill tone="purple">Intake ready</StatusPill> : null}
                      </div>
                      <p className="mt-1 font-space-grotesk text-[16px] font-bold">{sp.name}</p>
                      <p className="font-switzer text-[13px] text-black/75">
                        {sp.role} · {sp.firm} ({sp.location})
                      </p>
                      <p className="mt-1 font-space-mono text-[11px] text-black/60">
                        Checklist: {checkCount}/8 · Bio: {countWords(sp.bio)} words
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {sp.isReserve && canEdit ? (
                      <button
                        type="button"
                        onClick={() =>
                          void admin.saveSpeakerServer({
                            ...sp,
                            isReserve: false,
                            status: "confirmed",
                          })
                        }
                        className={ADMIN_BTN_OUTLINE}
                      >
                        Promote from Reserve
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openSpeakerDrawer(sp)}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      {canEdit ? "Edit / Checklist" : "Inspect"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB C: MODERATORS                                                     */}
      {/* ===================================================================== */}
      {tab === "moderators" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            {canEdit ? (
              <button
                type="button"
                onClick={() =>
                  setEditMod({
                    id: `mod-${Date.now()}`,
                    session: orderedSessions.find((s) => s.day !== "Build Day")?.n || orderedSessions[0]?.n || "01",
                    name: "",
                    role: "Architect & Moderator",
                    firm: "",
                    location: "Nigeria",
                    bio: "",
                    photoUrl: "",
                    cueSheetUrl: "",
                    checklist: {},
                    isPublished: false,
                    order: moderators.length + 1,
                  })
                }
                className={ADMIN_BTN_PRIMARY}
              >
                + Add Moderator
              </button>
            ) : null}
          </div>

          {editMod ? (
            <Card
              title={editMod.name || "New Moderator"}
              kicker="Moderator Editor (Collision Protected)"
              right={
                <div className="flex flex-wrap gap-2">
                  {canEdit && moderators.some((m) => m.id === editMod.id) ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRequestConfirm({
                          level: 2,
                          title: `Delete Moderator ${editMod.name || editMod.id}?`,
                          summary: "Permanently removes this moderator record from the programme.",
                          confirmLabel: "Delete moderator",
                          onConfirm: async () => {
                            const ok = await admin.deleteModeratorServer(editMod.id);
                            if (ok) setEditMod(null);
                          },
                        });
                      }}
                      className={ADMIN_BTN_DANGER}
                    >
                      Delete
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setEditMod(null)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Close
                  </button>
                </div>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Assigned Session Slot</span>
                  <input
                    type="text"
                    list="programme-session-slots"
                    value={editMod.session}
                    onChange={(e) => setEditMod({ ...editMod, session: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Full Name</span>
                  <input
                    type="text"
                    value={editMod.name}
                    onChange={(e) => setEditMod({ ...editMod, name: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Firm / Studio</span>
                  <input
                    type="text"
                    value={editMod.firm}
                    onChange={(e) => setEditMod({ ...editMod, firm: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">
                    Cue Sheet Link (https://)
                  </span>
                  <input
                    type="url"
                    value={editMod.cueSheetUrl}
                    onChange={(e) => setEditMod({ ...editMod, cueSheetUrl: e.target.value })}
                    placeholder="https://docs.google.com/..."
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="flex items-center gap-2 pt-6 font-space-mono text-[12px]">
                  <input
                    type="checkbox"
                    checked={editMod.isPublished}
                    onChange={(e) => setEditMod({ ...editMod, isPublished: e.target.checked })}
                    className="size-4 accent-[#6408cd]"
                  />
                  Confirmed &amp; Published
                </label>
              </div>

              <div className="mt-4 border-t border-black/15 pt-3">
                <p className="mb-2 font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  7-Point Moderator Readiness Checklist
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MOD_CHECKLIST_ITEMS.map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 font-space-mono text-[12px]">
                      <input
                        type="checkbox"
                        checked={Boolean(editMod.checklist?.[key])}
                        onChange={(e) =>
                          setEditMod({
                            ...editMod,
                            checklist: { ...(editMod.checklist || {}), [key]: e.target.checked },
                          })
                        }
                        className="size-4 accent-[#6408cd]"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                {canEdit ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await admin.saveModeratorServer(editMod);
                      if (ok) setEditMod(null);
                    }}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Save Moderator
                  </button>
                ) : null}
              </div>
            </Card>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            {moderators.map((m) => {
              const done = MOD_CHECKLIST_ITEMS.filter((i) => Boolean(m.checklist?.[i.key])).length;
              return (
                <div key={m.id} className="rounded-lg border border-black/10 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusPill tone="purple">Session {m.session}</StatusPill>
                        <StatusPill tone={done === 7 ? "green" : "amber"}>{done}/7 ready</StatusPill>
                      </div>
                      <p className="mt-1 font-space-grotesk text-[16px] font-bold">{m.name}</p>
                      <p className="font-switzer text-[13px] text-black/75">
                        {m.firm} · {m.location}
                      </p>
                      {safeExternalUrl(m.cueSheetUrl) ? (
                        <a
                          href={safeExternalUrl(m.cueSheetUrl) || undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-block font-space-mono text-[12px] text-[#6408cd] underline"
                        >
                          Open Cue Sheet ↗
                        </a>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => setEditMod({ ...m })}
                        className={ADMIN_BTN_OUTLINE}
                      >
                        Edit
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB D: RUN OF SHOW                                                    */}
      {/* ===================================================================== */}
      {tab === "run_of_show" ? (
        <Card
          title="Live Day Run-of-Show Cue Sheet"
          kicker="Read-First Day-Of Operations"
          right={
            <button
              type="button"
              onClick={() => void handlePrintRunOfShow()}
              className={`${ADMIN_BTN_PRIMARY} print:hidden`}
            >
              Print / Export Run of Show
            </button>
          }
        >
          <div className="mb-4 border border-black/20 bg-[#f6f6f6] p-3 font-space-mono text-[12px]">
            <p className="font-bold uppercase text-[#6408cd]">Day-Of Producer &amp; Tech Escalation</p>
            <p className="mt-1">
              Producer Desk: {config.contactEmail} · Active Live Slot: Session{" "}
              {config.liveSessionN || "01"} · Break Notice: {config.liveBreakTime || "13:30 WAT"}
            </p>
          </div>

          <div className="space-y-4">
            {orderedSessions.map((s) => {
              const sSpeakers = speakers.filter(
                (sp) => sp.session === s.n && !sp.isReserve && sp.status !== "withdrawn",
              );
              const mod = moderators.find((m) => m.id === s.moderatorId || m.session === s.n);
              const walkMin = s.sponsorWalkthroughStart ?? 40;
              const checks = s.dayOfChecklist || {};
              const isBuildDay = s.day === "Build Day" || s.n === "BD";

              return (
                <div key={s.id} className="rounded-lg border border-black/15 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
                    <div>
                      <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                        {s.day || "Day 1"} · S{s.n} ·{" "}
                        {formatSessionTimes(s.startTimeWat || "10:00", s.endTimeWat || "11:05")}
                      </span>
                      <h3 className="font-jost text-[20px] font-medium text-black">{s.title}</h3>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusPill tone="neutral">
                        Mod: {mod ? mod.name : s.moderatorName || "TBD"}
                      </StatusPill>
                      {s.partner ? <StatusPill tone="purple">Partner: {s.partner}</StatusPill> : null}
                    </div>
                  </div>

                  {/* 5-segment 65-min cue timeline or Build Day segments */}
                  {isBuildDay && s.segments && s.segments.length > 0 ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      {s.segments.map((seg, idx) => (
                        <div key={idx} className="border border-black/20 bg-[#fafafa] p-2.5 font-space-mono text-[12px]">
                          <p className="font-bold text-[#6408cd]">
                            {seg.track} ({seg.minutes} min)
                          </p>
                          <p className="mt-0.5">{seg.title}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 grid gap-2 font-space-mono text-[12px] sm:grid-cols-5">
                      <div className="border border-black/15 bg-[#fafafa] p-2">
                        <p className="font-bold text-black/65">00–05m · Intro</p>
                        <p className="mt-0.5">{mod?.name || "Moderator"} opens room</p>
                      </div>
                      <div className="border border-black/15 bg-[#fafafa] p-2">
                        <p className="font-bold text-black/65">05–20m · Talk 1</p>
                        <p className="mt-0.5">{sSpeakers[0]?.name || "Speaker 1"}</p>
                      </div>
                      <div className="border border-black/15 bg-[#fafafa] p-2">
                        <p className="font-bold text-black/65">20–35m · Talk 2</p>
                        <p className="mt-0.5">{sSpeakers[1]?.name || "Speaker 2"}</p>
                      </div>
                      <div className="border border-[#6408cd]/35 bg-[#f4ebff] p-2">
                        <p className="font-bold text-[#6408cd]">
                          {walkMin}–{walkMin + 5}m · Partner
                        </p>
                        <p className="mt-0.5">{s.partner || "No sponsor demo"}</p>
                      </div>
                      <div className="border border-black/15 bg-[#fafafa] p-2">
                        <p className="font-bold text-black/65">45–65m · Q&amp;A</p>
                        <p className="mt-0.5">Live poll &amp; panel</p>
                      </div>
                    </div>
                  )}

                  {/* Day-of Interactive Checkboxes */}
                  <div className="mt-3 flex flex-wrap gap-4 border-t border-black/10 pt-2.5 print:hidden">
                    {(
                      [
                        ["greenRoomOk", "Speakers in green room (-15m)"],
                        ["walkthroughCued", "Partner walkthrough cued"],
                        ["pollLaunched", "Live poll pushed"],
                        ["recordingSaved", "Cloud recording verified"],
                      ] as const
                    ).map(([ck, label]) => (
                      <label key={ck} className="flex items-center gap-1.5 font-space-mono text-[12px]">
                        <input
                          type="checkbox"
                          checked={Boolean(checks[ck])}
                          disabled={!canEdit}
                          onChange={(e) =>
                            void admin.saveSessionServer(
                              {
                                ...s,
                                dayOfChecklist: { ...checks, [ck]: e.target.checked },
                              },
                              `Run-of-show check ${ck}=${e.target.checked}`,
                            )
                          }
                          className="size-4 accent-[#6408cd]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
