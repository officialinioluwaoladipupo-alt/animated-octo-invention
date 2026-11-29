import { useMemo, useState } from "react";
import { formatSessionTimes } from "../../config";
import type { SessionDoc, SpeakerDoc } from "../../store";
import { can } from "../rbac";
import { useAdminConsole } from "../store";
import type { ModeratorRecord } from "../types";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
} from "../components/AdminUi";

const DEFAULT_CHECKLIST = {
  bio: false,
  headshot: false,
  releaseForm: false,
  tearDownSlide: false,
  techCheck: false,
};

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function ProgrammeScreen() {
  const admin = useAdminConsole();
  const { sessions, speakers, moderators, role } = admin;
  const canEdit = can(role, "programme_edit");
  const [tab, setTab] = useState<"sessions" | "speakers" | "moderators" | "run_of_show">("sessions");
  const [editSession, setEditSession] = useState<SessionDoc | null>(null);
  const [editSpeaker, setEditSpeaker] = useState<SpeakerDoc | null>(null);
  const [editMod, setEditMod] = useState<ModeratorRecord | null>(null);

  const orderedSessions = useMemo(
    () => [...sessions].sort((a, b) => a.order - b.order),
    [sessions],
  );

  // Detect schedule overlaps within same day
  const overlapWarnings = useMemo(() => {
    const warns: string[] = [];
    (["Day 1", "Day 2"] as const).forEach((day) => {
      const daySess = orderedSessions.filter((s) => (s.day || "Day 1") === day);
      for (let i = 0; i < daySess.length; i++) {
        for (let j = i + 1; j < daySess.length; j++) {
          const aStart = parseMinutes(daySess[i].startTimeWat);
          const aEnd = parseMinutes(daySess[i].endTimeWat);
          const bStart = parseMinutes(daySess[j].startTimeWat);
          const bEnd = parseMinutes(daySess[j].endTimeWat);
          if (aStart !== null && aEnd !== null && bStart !== null && bEnd !== null) {
            if (aStart < bEnd && bStart < aEnd) {
              warns.push(
                `${day}: Session ${daySess[i].n} (${daySess[i].startTimeWat}-${daySess[i].endTimeWat}) overlaps Session ${daySess[j].n} (${daySess[j].startTimeWat}-${daySess[j].endTimeWat})`,
              );
            }
          }
        }
      }
    });
    return warns;
  }, [orderedSessions]);

  async function moveSessionOrder(idx: number, dir: -1 | 1) {
    if (!canEdit) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= orderedSessions.length) return;
    const a = orderedSessions[idx];
    const b = orderedSessions[swapIdx];
    await admin.saveSessionAudited({ ...a, order: b.order });
    await admin.saveSessionAudited({ ...b, order: a.order });
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Curriculum & Talent"
        title="Programme, Speakers & Moderators"
        subtitle="Changes publish directly to the public Programme & Speaker cards once released."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["sessions", "Sessions Board"],
                ["speakers", `Speakers (${speakers.length})`],
                ["moderators", `Moderators (${moderators.length})`],
                ["run_of_show", "Live Run-of-Show"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={tab === k ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {overlapWarnings.length > 0 ? (
        <div className="border-2 border-amber-600 bg-amber-50 p-3 font-space-mono text-[12px] text-amber-900">
          <p className="font-bold uppercase">Schedule Time Overlap Detected:</p>
          {overlapWarnings.map((w) => (
            <p key={w}>• {w}</p>
          ))}
        </div>
      ) : null}

      {/* TAB 1: SESSIONS */}
      {tab === "sessions" ? (
        <div className="space-y-4">
          {editSession ? (
            <Card
              title={`Editing Session ${editSession.n}`}
              kicker="Session Drawer"
              right={
                <button
                  type="button"
                  onClick={() => setEditSession(null)}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Close
                </button>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Number (01–06)</span>
                  <input
                    type="text"
                    value={editSession.n}
                    onChange={(e) => setEditSession({ ...editSession, n: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Day</span>
                  <select
                    value={editSession.day || "Day 1"}
                    onChange={(e) =>
                      setEditSession({ ...editSession, day: e.target.value as "Day 1" | "Day 2" })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="Day 1">Day 1</option>
                    <option value="Day 2">Day 2</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">Session Title</span>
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
                    onChange={(e) =>
                      setEditSession({ ...editSession, startTimeWat: e.target.value })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">End WAT (HH:MM)</span>
                  <input
                    type="text"
                    value={editSession.endTimeWat || "11:15"}
                    onChange={(e) =>
                      setEditSession({ ...editSession, endTimeWat: e.target.value })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">Summary Body</span>
                  <textarea
                    rows={3}
                    value={editSession.body}
                    onChange={(e) => setEditSession({ ...editSession, body: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">African Angle Note</span>
                  <textarea
                    rows={2}
                    value={editSession.africanAngle || ""}
                    onChange={(e) =>
                      setEditSession({ ...editSession, africanAngle: e.target.value })
                    }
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
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 10),
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Founding Partner Label
                  </span>
                  <input
                    type="text"
                    value={editSession.partner || ""}
                    onChange={(e) => setEditSession({ ...editSession, partner: e.target.value })}
                    placeholder="Empty unless confirmed sponsor"
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">
                    Backup Topic (Live emergency fallback)
                  </span>
                  <input
                    type="text"
                    value={(editSession as SessionDoc & { backupTopic?: string }).backupTopic || ""}
                    onChange={(e) =>
                      setEditSession({
                        ...editSession,
                        backupTopic: e.target.value,
                      } as SessionDoc)
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-space-mono text-[12px]">
                  <input
                    type="checkbox"
                    checked={editSession.isPublished}
                    onChange={(e) =>
                      setEditSession({ ...editSession, isPublished: e.target.checked })
                    }
                    className="size-4 accent-[#6408cd]"
                  />
                  Published on public site
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    await admin.saveSessionAudited(editSession);
                    setEditSession(null);
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Save Session
                </button>
              </div>
            </Card>
          ) : null}

          <div className="space-y-3">
            {orderedSessions.map((sess, idx) => (
              <div
                key={sess.id}
                className="flex flex-col justify-between gap-3 border border-[#383838] bg-white p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="purple">
                      {sess.day || "Day 1"} · S{sess.n}
                    </StatusPill>
                    <StatusPill tone={sess.isPublished ? "green" : "amber"}>
                      {sess.isPublished ? "Published" : "Draft"}
                    </StatusPill>
                    {sess.partner ? (
                      <StatusPill tone="neutral">Partner: {sess.partner}</StatusPill>
                    ) : null}
                  </div>
                  <h3 className="mt-1.5 font-jost text-[20px] font-medium text-black">
                    {sess.title}
                  </h3>
                  <p className="mt-0.5 font-space-mono text-[12px] text-black/65">
                    {formatSessionTimes(sess.startTimeWat, sess.endTimeWat)}
                  </p>
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveSessionOrder(idx, -1)}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedSessions.length - 1}
                      onClick={() => void moveSessionOrder(idx, 1)}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditSession(sess)}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Edit
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* TAB 2: SPEAKERS */}
      {tab === "speakers" ? (
        <div className="space-y-4">
          {editSpeaker ? (
            <Card
              title={`Editing Speaker — ${editSpeaker.name}`}
              kicker={`Session ${editSpeaker.session}`}
              right={
                <button
                  type="button"
                  onClick={() => setEditSpeaker(null)}
                  className={ADMIN_BTN_OUTLINE}
                >
                  Close
                </button>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2">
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
                  <span className="font-space-mono text-[12px] uppercase">Session (01–06)</span>
                  <input
                    type="text"
                    value={editSpeaker.session}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, session: e.target.value })}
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
                  <span className="font-space-mono text-[12px] uppercase">Firm / Organization</span>
                  <input
                    type="text"
                    value={editSpeaker.firm}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, firm: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Country / City</span>
                  <input
                    type="text"
                    value={editSpeaker.location}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, location: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Production Status</span>
                  <select
                    value={editSpeaker.status || "invited"}
                    onChange={(e) =>
                      setEditSpeaker({
                        ...editSpeaker,
                        status: e.target.value as SpeakerDoc["status"],
                      })
                    }
                    className={`${ADMIN_INPUT} mt-1`}
                  >
                    <option value="invited">Invited</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="slides_received">Slides Received</option>
                    <option value="release_signed">Release Signed</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">
                    Headshot HTTPS URL (1:1 aspect recommended)
                  </span>
                  <input
                    type="url"
                    value={editSpeaker.photoUrl}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, photoUrl: e.target.value })}
                    placeholder="https://..."
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-space-mono text-[12px] uppercase">Bio (max 500 chars)</span>
                  <textarea
                    rows={3}
                    value={editSpeaker.bio}
                    onChange={(e) => setEditSpeaker({ ...editSpeaker, bio: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>

              {/* 5-Item Speaker Checklist */}
              <div className="mt-4 border-t border-black/15 pt-3">
                <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                  5-Item Readiness Checklist
                </p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {(
                    [
                      ["bio", "Bio approved"],
                      ["headshot", "Headshot verified"],
                      ["releaseForm", "Release signed"],
                      ["tearDownSlide", "Tear-Down slide received"],
                      ["techCheck", "Tech check passed"],
                    ] as const
                  ).map(([ck, label]) => {
                    const currentChecklist = editSpeaker.checklist || DEFAULT_CHECKLIST;
                    return (
                      <label key={ck} className="flex items-center gap-1.5 font-switzer text-[13px]">
                        <input
                          type="checkbox"
                          checked={Boolean(currentChecklist[ck])}
                          onChange={(e) =>
                            setEditSpeaker({
                              ...editSpeaker,
                              checklist: { ...currentChecklist, [ck]: e.target.checked },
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

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 font-space-mono text-[12px]">
                    <input
                      type="checkbox"
                      checked={editSpeaker.isPublished}
                      onChange={(e) =>
                        setEditSpeaker({ ...editSpeaker, isPublished: e.target.checked })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    Published
                  </label>
                  <label className="flex items-center gap-2 font-space-mono text-[12px]">
                    <input
                      type="checkbox"
                      checked={Boolean(editSpeaker.isReserve)}
                      onChange={(e) =>
                        setEditSpeaker({ ...editSpeaker, isReserve: e.target.checked })
                      }
                      className="size-4 accent-[#6408cd]"
                    />
                    Reserve / Backup Speaker
                  </label>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await admin.saveSpeakerAudited(editSpeaker);
                    setEditSpeaker(null);
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Save Speaker
                </button>
              </div>
            </Card>
          ) : null}

          <Card
            title="Speakers Roster & Readiness"
            kicker="Live Curriculum"
            right={
              canEdit ? (
                <button
                  type="button"
                  onClick={() =>
                    setEditSpeaker({
                      id: `speaker_${Date.now()}`,
                      session: "01",
                      focus: "Practitioner",
                      name: "",
                      role: "",
                      firm: "",
                      location: "Nigeria",
                      bio: "",
                      photoUrl: "",
                      status: "invited",
                      isReserve: false,
                      checklist: { ...DEFAULT_CHECKLIST },
                      isPublished: false,
                      order: speakers.length + 1,
                    })
                  }
                  className={ADMIN_BTN_PRIMARY}
                >
                  + Add Speaker
                </button>
              ) : null
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-space-mono text-[12px]">
                <thead>
                  <tr className="border-b border-black/20 text-black/65">
                    <th className="py-2 pr-3">Session</th>
                    <th className="py-2 pr-3">Name & Firm</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Checklist</th>
                    <th className="py-2 pr-3">Published</th>
                    <th className="py-2 pr-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {speakers.map((sp) => {
                    const cl = sp.checklist || DEFAULT_CHECKLIST;
                    const done = Object.values(cl).filter(Boolean).length;
                    return (
                      <tr key={sp.id} className="border-b border-black/10">
                        <td className="py-2 pr-3 font-bold">
                          S{sp.session}
                          {sp.isReserve ? " (RES)" : ""}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-space-grotesk text-[14px] font-bold">
                            {sp.name}
                          </span>
                          <span className="block text-black/65">
                            {sp.firm} · {sp.location}
                          </span>
                        </td>
                        <td className="py-2 pr-3">
                          <StatusPill tone={sp.status === "release_signed" ? "green" : "amber"}>
                            {sp.status || "invited"}
                          </StatusPill>
                        </td>
                        <td className="py-2 pr-3">{done} / 5</td>
                        <td className="py-2 pr-3">{sp.isPublished ? "Yes" : "No"}</td>
                        <td className="py-2 pr-3">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => setEditSpeaker(sp)}
                              className={ADMIN_BTN_OUTLINE}
                            >
                              Edit
                            </button>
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
      ) : null}

      {/* TAB 3: MODERATORS */}
      {tab === "moderators" ? (
        <div className="space-y-4">
          {editMod ? (
            <Card title={`Moderator — ${editMod.name || "New"}`}>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Name</span>
                  <input
                    type="text"
                    value={editMod.name}
                    onChange={(e) => setEditMod({ ...editMod, name: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Session (01–06)</span>
                  <input
                    type="text"
                    value={editMod.session}
                    onChange={(e) => setEditMod({ ...editMod, session: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Firm / Role</span>
                  <input
                    type="text"
                    value={editMod.firm}
                    onChange={(e) => setEditMod({ ...editMod, firm: e.target.value })}
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">Cue Sheet HTTPS URL</span>
                  <input
                    type="url"
                    value={editMod.cueSheetUrl}
                    onChange={(e) => setEditMod({ ...editMod, cueSheetUrl: e.target.value })}
                    placeholder="https://..."
                    className={`${ADMIN_INPUT} mt-1`}
                  />
                </label>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setEditMod(null)} className={ADMIN_BTN_OUTLINE}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await admin.saveModeratorAudited(editMod);
                    setEditMod(null);
                  }}
                  className={ADMIN_BTN_PRIMARY}
                >
                  Save Moderator
                </button>
              </div>
            </Card>
          ) : null}

          <Card
            title="Session Moderators & Cue Sheets"
            right={
              canEdit ? (
                <button
                  type="button"
                  onClick={() =>
                    setEditMod({
                      id: `mod_${Date.now()}`,
                      session: "01",
                      name: "",
                      role: "Moderator",
                      firm: "",
                      location: "Lagos",
                      bio: "",
                      photoUrl: "",
                      cueSheetUrl: "",
                      isPublished: true,
                      order: moderators.length + 1,
                    })
                  }
                  className={ADMIN_BTN_PRIMARY}
                >
                  + Add Moderator
                </button>
              ) : null
            }
          >
            {moderators.length === 0 ? (
              <p className="font-switzer text-[14px] text-black/65">No moderators assigned yet.</p>
            ) : (
              <div className="space-y-2">
                {moderators.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-black/15 p-3"
                  >
                    <div>
                      <p className="font-space-grotesk text-[15px] font-bold">
                        S{m.session} · {m.name} ({m.firm})
                      </p>
                      <p className="font-space-mono text-[12px] text-black/65">
                        Cue Sheet: {m.cueSheetUrl || "Pending URL"}
                      </p>
                    </div>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => setEditMod(m)}
                        className={ADMIN_BTN_OUTLINE}
                      >
                        Edit
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* TAB 4: LIVE RUN OF SHOW */}
      {tab === "run_of_show" ? (
        <Card
          title="Consolidated Live Run-of-Show"
          kicker="Printable Schedule"
          right={
            <button type="button" onClick={() => window.print()} className={ADMIN_BTN_OUTLINE}>
              Print Run-of-Show
            </button>
          }
        >
          <div className="space-y-3">
            {orderedSessions.map((sess) => {
              const sessSpeakers = speakers.filter((sp) => sp.session === sess.n);
              const mod = moderators.find((m) => m.session === sess.n);
              return (
                <div key={sess.id} className="border border-black/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2">
                    <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                      {sess.day || "Day 1"} · {sess.startTimeWat || "10:00"}–{sess.endTimeWat || "11:15"} WAT
                    </span>
                    {sess.partner ? (
                      <StatusPill tone="purple">10-min Partner Walkthrough: {sess.partner}</StatusPill>
                    ) : (
                      <StatusPill tone="neutral">Unsponsored</StatusPill>
                    )}
                  </div>
                  <p className="mt-2 font-jost text-[20px] font-medium">
                    Session {sess.n}: {sess.title}
                  </p>
                  <p className="mt-1 font-switzer text-[13px] text-black/75">
                    <strong>Moderator:</strong> {mod ? `${mod.name} (${mod.firm})` : "TBD"} ·{" "}
                    <strong>Speakers:</strong>{" "}
                    {sessSpeakers.map((s) => `${s.name}${s.isReserve ? " [Reserve]" : ""}`).join(", ") || "TBD"}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
