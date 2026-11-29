import { useEffect, useState, type FormEvent } from "react";
import {
  AEC_LOCATIONS,
  LIMITS,
  PHASES,
  PRIMARY_ADMIN_EMAIL,
  SEAT_CAPS,
  type InquiryStatus,
  type Phase,
  type RefundStatus,
  type UserStatus,
} from "../config";
import { BRAND_LOGOS } from "../data/media";
import { useFlow } from "../flow";
import {
  useSummit,
  type InquiryDoc,
  type RegistrationDoc,
  type SessionDoc,
  type SpeakerDoc,
  type StudioDoc,
  type VaultFreeDoc,
  type VaultProDoc,
  type VaultStandardDoc,
} from "../store";
import { Button } from "./ui";

type Tab =
  | "config"
  | "sessions"
  | "speakers"
  | "vault"
  | "attendees"
  | "inquiries"
  | "admins";

const INPUT =
  "w-full border border-[#383838] bg-white px-2.5 py-2 font-space-mono text-[13px] text-black outline-none transition-colors focus:border-[#6408cd]";

function validHttpsOrEmpty(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  return LIMITS.httpsPattern.test(trimmed);
}

export function AdminCms() {
  const store = useSummit();
  const { adminOpen, closeAdmin } = useFlow();
  const [tab, setTab] = useState<Tab>("config");

  useEffect(() => {
    if (!adminOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAdmin();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [adminOpen, closeAdmin]);

  if (!adminOpen || !store.isAdmin) return null;

  const tabs: { id: Tab; label: string }[] = [
    { id: "config", label: "Phase & Config" },
    { id: "sessions", label: `Sessions (${store.sessions.length})` },
    { id: "speakers", label: `Speakers (${store.speakers.length})` },
    { id: "vault", label: "Vault Links" },
    { id: "attendees", label: `Attendees (${store.adminRegistrations.length})` },
    { id: "inquiries", label: `Inquiries & Studios (${store.adminInquiries.length})` },
    { id: "admins", label: "Admins" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeAdmin();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-cms-title"
        className="flex max-h-[94vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-[4px] border border-[#383838] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#383838] bg-[#121212] px-5 py-3 text-white">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={BRAND_LOGOS.iconBoneOnBlack}
              alt="CTRL+BUILD"
              className="size-8 shrink-0 border border-white/20 object-contain"
            />
            <div className="min-w-0">
              <p
                id="admin-cms-title"
                className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#e2ff51]"
              >
                CTRL BUILD 2027 · Organizer CMS
              </p>
              <p className="truncate font-space-mono text-[12px] text-white/75">
                Signed in as {store.user?.email}
                {store.isPrimaryAdmin ? " (Primary Organizer)" : " (Delegated Admin)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAdmin}
            aria-label="Close Admin CMS"
            className="flex size-10 shrink-0 items-center justify-center font-space-grotesk text-[18px] text-white/70 hover:text-white"
          >
            ✕
          </button>
        </div>

        {!store.configExists ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#6408cd]/40 bg-[#f4ebff] px-5 py-3">
            <p className="font-switzer text-[14px] text-black">
              Firestore CMS documents have not been seeded yet. Initialize default summit config,
              sessions, speaker slots, and vault docs so changes persist globally.
            </p>
            <Button type="button" onClick={store.seedCmsDefaults}>
              Initialize CMS Defaults in Firestore
            </Button>
          </div>
        ) : null}

        <div className="flex overflow-x-auto border-b border-[#383838] bg-[#f6f6f6] px-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 border-b-2 px-3 py-3 font-space-mono text-[12px] uppercase tracking-[-0.18px] transition-colors ${
                tab === item.id
                  ? "border-[#6408cd] bg-white font-bold text-[#6408cd]"
                  : "border-transparent text-black/65 hover:text-black"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === "config" ? <ConfigTab /> : null}
          {tab === "sessions" ? <SessionsTab /> : null}
          {tab === "speakers" ? <SpeakersTab /> : null}
          {tab === "vault" ? <VaultTab /> : null}
          {tab === "attendees" ? <AttendeesTab /> : null}
          {tab === "inquiries" ? <InquiriesAndStudiosTab /> : null}
          {tab === "admins" ? <AdminsTab /> : null}
        </div>
      </div>
    </div>
  );
}

function ConfigTab() {
  const store = useSummit();
  const [phase, setPhase] = useState<Phase>(store.phase);
  const [topicsReleased, setTopicsReleased] = useState(store.topicsReleased);
  const [speakersReleased, setSpeakersReleased] = useState(store.speakersReleased);
  const [freeSeats, setFreeSeats] = useState(store.freeSeatsRemaining);
  const [stdSeats, setStdSeats] = useState(store.standardEbRemaining);
  const [proSeats, setProSeats] = useState(store.proEbRemaining);
  const [buildDayDate, setBuildDayDate] = useState(store.buildDayDate);
  const [summitDate, setSummitDate] = useState(store.summitDate);
  const [refundCutoff, setRefundCutoff] = useState(store.refundCutoff);
  const [contactEmail, setContactEmail] = useState(store.contactEmail);
  const [liveSessionN, setLiveSessionN] = useState(store.liveSessionN);
  const [liveBreakTime, setLiveBreakTime] = useState(store.liveBreakTime);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPhase(store.phase);
    setTopicsReleased(store.topicsReleased);
    setSpeakersReleased(store.speakersReleased);
    setFreeSeats(store.freeSeatsRemaining);
    setStdSeats(store.standardEbRemaining);
    setProSeats(store.proEbRemaining);
    setBuildDayDate(store.buildDayDate);
    setSummitDate(store.summitDate);
    setRefundCutoff(store.refundCutoff);
    setContactEmail(store.contactEmail);
    setLiveSessionN(store.liveSessionN);
    setLiveBreakTime(store.liveBreakTime);
  }, [
    store.buildDayDate,
    store.contactEmail,
    store.freeSeatsRemaining,
    store.liveBreakTime,
    store.liveSessionN,
    store.phase,
    store.proEbRemaining,
    store.refundCutoff,
    store.speakersReleased,
    store.standardEbRemaining,
    store.summitDate,
    store.topicsReleased,
  ]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!LIMITS.emailPattern.test(contactEmail.trim())) {
      store.toast("Enter a valid contact email.", "error");
      return;
    }
    setSaving(true);
    try {
      await store.updateConfig({
        phase,
        topicsReleased,
        speakersReleased,
        freeSeatsRemaining: Math.max(0, Math.min(10000, Math.floor(freeSeats))),
        standardEbRemaining: Math.max(0, Math.min(10000, Math.floor(stdSeats))),
        proEbRemaining: Math.max(0, Math.min(10000, Math.floor(proSeats))),
        buildDayDate: buildDayDate.trim().slice(0, 64),
        summitDate: summitDate.trim().slice(0, 64),
        refundCutoff: refundCutoff.trim().slice(0, 64),
        contactEmail: contactEmail.trim().toLowerCase(),
        liveSessionN: liveSessionN.trim().slice(0, 16) || "01",
        liveBreakTime: liveBreakTime.trim().slice(0, 64) || "13:30 WAT",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <div>
        <p className="font-space-mono text-[12px] uppercase text-black/60">Summit Phase</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PHASES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPhase(p.id)}
              className={`border px-3 py-2.5 text-left transition-colors ${
                phase === p.id
                  ? "border-[#6408cd] bg-[#f4ebff] text-[#6408cd]"
                  : "border-[#383838] bg-white text-black hover:bg-[#f6f6f6]"
              }`}
            >
              <span className="block font-space-mono text-[12px] uppercase">Phase {p.index}</span>
              <span className="font-jost text-[20px] leading-tight">{p.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center justify-between border border-[#383838] px-4 py-3">
          <div>
            <span className="block font-space-grotesk text-[15px] font-medium">
              Reveal Session Topics
            </span>
            <span className="font-space-mono text-[12px] text-black/60">
              Unlocks session titles, stacks & descriptions publicly
            </span>
          </div>
          <input
            type="checkbox"
            checked={topicsReleased}
            onChange={(e) => setTopicsReleased(e.target.checked)}
            className="size-5 accent-[#6408cd]"
          />
        </label>

        <label className="flex items-center justify-between border border-[#383838] px-4 py-3">
          <div>
            <span className="block font-space-grotesk text-[15px] font-medium">
              Reveal Speaker Line-up
            </span>
            <span className="font-space-mono text-[12px] text-black/60">
              Publishes confirmed speaker cards on #speakers
            </span>
          </div>
          <input
            type="checkbox"
            checked={speakersReleased}
            onChange={(e) => setSpeakersReleased(e.target.checked)}
            className="size-5 accent-[#6408cd]"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Free Live Seats Left (cap {SEAT_CAPS.free})
          </span>
          <input
            type="number"
            min={0}
            max={10000}
            value={freeSeats}
            onChange={(e) => setFreeSeats(Number(e.target.value))}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Standard EB Left (cap {SEAT_CAPS.standard})
          </span>
          <input
            type="number"
            min={0}
            max={10000}
            value={stdSeats}
            onChange={(e) => setStdSeats(Number(e.target.value))}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Pro EB Left (cap {SEAT_CAPS.pro})
          </span>
          <input
            type="number"
            min={0}
            max={10000}
            value={proSeats}
            onChange={(e) => setProSeats(Number(e.target.value))}
            className={`${INPUT} mt-1`}
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">Build Day Date</span>
          <input
            type="text"
            required
            maxLength={64}
            value={buildDayDate}
            onChange={(e) => setBuildDayDate(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Main Summit Dates
          </span>
          <input
            type="text"
            required
            maxLength={64}
            value={summitDate}
            onChange={(e) => setSummitDate(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">Refund Cutoff</span>
          <input
            type="text"
            required
            maxLength={64}
            value={refundCutoff}
            onChange={(e) => setRefundCutoff(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">Contact Email</span>
          <input
            type="email"
            required
            maxLength={160}
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
      </div>

      <div className="grid gap-3 border border-[#383838] bg-[#f6f6f6] p-4 sm:grid-cols-2">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
            Phase 03 Live Control · Active Session / Break
          </span>
          <select
            value={liveSessionN}
            onChange={(e) => setLiveSessionN(e.target.value)}
            className={`${INPUT} mt-1`}
          >
            {store.sessions.map((s) => (
              <option key={s.id} value={s.n}>
                Session {s.n} — {s.title.slice(0, 48)}
              </option>
            ))}
            <option value="break">BREAK (Show return time)</option>
          </select>
        </label>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Break Return Time (used when BREAK selected)
          </span>
          <input
            type="text"
            maxLength={64}
            value={liveBreakTime}
            onChange={(e) => setLiveBreakTime(e.target.value)}
            placeholder="e.g. 13:30 WAT"
            className={`${INPUT} mt-1`}
          />
        </label>
      </div>

      <Button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save Summit Config"}
      </Button>
    </form>
  );
}

function SessionsTab() {
  const store = useSummit();
  const [editing, setEditing] = useState<SessionDoc | null>(null);
  const [stackText, setStackText] = useState("");
  const [saving, setSaving] = useState(false);

  function startEdit(s: SessionDoc) {
    setEditing({ ...s });
    setStackText(s.stack.join(", "));
  }

  function startNew() {
    const nextOrder = store.sessions.length + 1;
    const n = String(nextOrder).padStart(2, "0");
    setEditing({
      id: `session-${Date.now()}`,
      n,
      title: "",
      body: "",
      stack: [],
      partner: "",
      day: nextOrder <= 3 ? "Day 1" : "Day 2",
      startTimeWat: "10:00",
      endTimeWat: "11:00",
      africanAngle: "",
      walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
      isPublished: true,
      order: nextOrder,
    });
    setStackText("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!editing.n.trim() || !editing.title.trim() || !editing.body.trim()) {
      store.toast("Session number, title, and description are required.", "error");
      return;
    }
    setSaving(true);
    try {
      const stack = stackText
        .split(",")
        .map((x) => x.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 10);
      await store.saveSession({
        ...editing,
        n: editing.n.trim().slice(0, 8),
        title: editing.title.trim().slice(0, LIMITS.sessionTitleMax),
        body: editing.body.trim().slice(0, LIMITS.sessionBodyMax),
        partner: editing.partner?.trim().slice(0, 120) || undefined,
        day: editing.day === "Day 2" ? "Day 2" : "Day 1",
        startTimeWat: editing.startTimeWat?.trim().slice(0, 16) || "10:00",
        endTimeWat: editing.endTimeWat?.trim().slice(0, 16) || "11:00",
        africanAngle: editing.africanAngle?.trim().slice(0, 600) || undefined,
        walkthroughNote: editing.walkthroughNote?.trim().slice(0, 200) || undefined,
        stack,
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-switzer text-[14px] text-black/75">
          Manage summit sessions, tool tags, and labelled session partners.
        </p>
        <Button type="button" onClick={startNew}>
          + Add Session
        </Button>
      </div>

      {editing ? (
        <form onSubmit={submit} className="space-y-3 border border-[#6408cd] bg-[#f4ebff]/40 p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Code (e.g. 01)</span>
              <input
                type="text"
                required
                maxLength={8}
                value={editing.n}
                onChange={(e) => setEditing({ ...editing, n: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Order</span>
              <input
                type="number"
                min={0}
                max={100}
                value={editing.order}
                onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) || 0 })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="font-space-mono text-[12px] uppercase text-black/60">
                Founding Partner Label (optional)
              </span>
              <input
                type="text"
                maxLength={120}
                value={editing.partner ?? ""}
                onChange={(e) => setEditing({ ...editing, partner: e.target.value })}
                placeholder="e.g. BuildPay Africa"
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Title</span>
            <input
              type="text"
              required
              maxLength={LIMITS.sessionTitleMax}
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Description</span>
            <textarea
              rows={3}
              required
              maxLength={LIMITS.sessionBodyMax}
              value={editing.body}
              onChange={(e) => setEditing({ ...editing, body: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Day</span>
              <select
                value={editing.day || "Day 1"}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    day: e.target.value === "Day 2" ? "Day 2" : "Day 1",
                  })
                }
                className={`${INPUT} mt-1`}
              >
                <option value="Day 1">Day 1 (Fri 17 Sep)</option>
                <option value="Day 2">Day 2 (Sat 18 Sep)</option>
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">
                Start WAT (HH:MM)
              </span>
              <input
                type="text"
                maxLength={16}
                value={editing.startTimeWat ?? "10:00"}
                onChange={(e) => setEditing({ ...editing, startTimeWat: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">
                End WAT (HH:MM)
              </span>
              <input
                type="text"
                maxLength={16}
                value={editing.endTimeWat ?? "11:00"}
                onChange={(e) => setEditing({ ...editing, endTimeWat: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              African Firm Angle (shown in Session Detail modal)
            </span>
            <textarea
              rows={2}
              maxLength={600}
              value={editing.africanAngle ?? ""}
              onChange={(e) => setEditing({ ...editing, africanAngle: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Partner Walkthrough Note (10-min labelled note)
            </span>
            <input
              type="text"
              maxLength={200}
              value={editing.walkthroughNote ?? ""}
              onChange={(e) => setEditing({ ...editing, walkthroughNote: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Tools / Stack (comma-separated, max 10)
            </span>
            <input
              type="text"
              value={stackText}
              onChange={(e) => setStackText(e.target.value)}
              placeholder="Revit, Speckle, IFC, OpenBIM"
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="flex items-center gap-2 font-space-mono text-[12px] uppercase">
            <input
              type="checkbox"
              checked={editing.isPublished}
              onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
              className="size-4 accent-[#6408cd]"
            />
            Published (visible when Topics Released is ON)
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save Session"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="divide-y divide-black/15 border border-[#383838]">
        {store.sessions.map((s) => (
          <div key={s.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                Session {s.n} · Order {s.order} · {s.isPublished ? "Published" : "Draft"}
                {s.partner ? ` · Partner: ${s.partner}` : ""}
              </p>
              <p className="mt-1 font-jost text-[20px] leading-snug">{s.title}</p>
              <p className="mt-1 font-switzer text-[14px] text-black/70">{s.body}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="outline" onClick={() => startEdit(s)}>
                Edit
              </Button>
              <Button type="button" variant="ghost" onClick={() => store.deleteSession(s.id)}>
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SpeakersTab() {
  const store = useSummit();
  const [editing, setEditing] = useState<SpeakerDoc | null>(null);
  const [saving, setSaving] = useState(false);

  function startNew() {
    const nextOrder = store.speakers.length + 1;
    setEditing({
      id: `speaker-${Date.now()}`,
      session: String(nextOrder).padStart(2, "0"),
      focus: "BIM & Open Workflows",
      name: "",
      role: "",
      firm: "",
      location: AEC_LOCATIONS[0],
      bio: "",
      photoUrl: "",
      isPublished: true,
      order: nextOrder,
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!editing.name.trim() || !editing.session.trim() || !editing.focus.trim()) {
      store.toast("Speaker name, session code, and focus are required.", "error");
      return;
    }
    if (!validHttpsOrEmpty(editing.photoUrl)) {
      store.toast("Photo URL must begin with https:// or be left blank.", "error");
      return;
    }
    setSaving(true);
    try {
      await store.saveSpeaker({
        ...editing,
        session: editing.session.trim().slice(0, 8),
        focus: editing.focus.trim().slice(0, 100),
        name: editing.name.trim().slice(0, LIMITS.displayNameMax),
        role: editing.role.trim().slice(0, 120),
        firm: editing.firm.trim().slice(0, 120),
        location: editing.location.trim().slice(0, 120),
        bio: editing.bio.trim().slice(0, LIMITS.bioMax),
        photoUrl: editing.photoUrl.trim().slice(0, LIMITS.urlMax),
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-switzer text-[14px] text-black/75">
          Manage confirmed practitioners, firm credits, HTTPS headshots, and short bios.
        </p>
        <Button type="button" onClick={startNew}>
          + Add Speaker
        </Button>
      </div>

      {editing ? (
        <form onSubmit={submit} className="space-y-3 border border-[#6408cd] bg-[#f4ebff]/40 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Session Code</span>
              <input
                type="text"
                required
                maxLength={8}
                value={editing.session}
                onChange={(e) => setEditing({ ...editing, session: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Focus</span>
              <input
                type="text"
                required
                maxLength={100}
                value={editing.focus}
                onChange={(e) => setEditing({ ...editing, focus: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Order</span>
              <input
                type="number"
                min={0}
                max={100}
                value={editing.order}
                onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) || 0 })}
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Name</span>
              <input
                type="text"
                required
                maxLength={LIMITS.displayNameMax}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Role</span>
              <input
                type="text"
                maxLength={120}
                value={editing.role}
                onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">Studio / Firm</span>
              <input
                type="text"
                maxLength={120}
                value={editing.firm}
                onChange={(e) => setEditing({ ...editing, firm: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/60">City, Country</span>
              <input
                type="text"
                maxLength={120}
                value={editing.location}
                onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Headshot HTTPS URL (optional)
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={editing.photoUrl}
              onChange={(e) => setEditing({ ...editing, photoUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Short Bio</span>
            <textarea
              rows={2}
              maxLength={LIMITS.bioMax}
              value={editing.bio}
              onChange={(e) => setEditing({ ...editing, bio: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="flex items-center gap-2 font-space-mono text-[12px] uppercase">
            <input
              type="checkbox"
              checked={editing.isPublished}
              onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
              className="size-4 accent-[#6408cd]"
            />
            Published (visible when Speakers Released is ON)
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save Speaker"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="divide-y divide-black/15 border border-[#383838]">
        {store.speakers.map((sp) => (
          <div key={sp.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                Session {sp.session} · {sp.focus} · {sp.isPublished ? "Published" : "Draft"}
              </p>
              <p className="mt-1 font-jost text-[20px] leading-snug">{sp.name}</p>
              <p className="font-switzer text-[14px] text-black/70">
                {sp.role} · {sp.firm} ({sp.location})
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing({ ...sp })}>
                Edit
              </Button>
              <Button type="button" variant="ghost" onClick={() => store.deleteSpeaker(sp.id)}>
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function VaultTab() {
  const store = useSummit();
  const [free, setFree] = useState<VaultFreeDoc>({
    youtubeStreamUrl: store.vaultFree?.youtubeStreamUrl ?? "",
    streamNote: store.vaultFree?.streamNote ?? "",
  });
  const [std, setStd] = useState<VaultStandardDoc>({
    zoomJoinUrl: store.vaultStandard?.zoomJoinUrl ?? "",
    zoomPasscode: store.vaultStandard?.zoomPasscode ?? "",
    replayPlaylistUrl: store.vaultStandard?.replayPlaylistUrl ?? "",
    workshopJoinUrl: store.vaultStandard?.workshopJoinUrl ?? "",
    resourcePackUrl: store.vaultStandard?.resourcePackUrl ?? "",
    reportUrl: store.vaultStandard?.reportUrl ?? "",
    certificateNote: store.vaultStandard?.certificateNote ?? "",
  });
  const [pro, setPro] = useState<VaultProDoc>({
    roundtableUrl: store.vaultPro?.roundtableUrl ?? "",
    roundtableSchedule: store.vaultPro?.roundtableSchedule ?? "",
    directoryUrl: store.vaultPro?.directoryUrl ?? "",
  });

  useEffect(() => {
    if (store.vaultFree) setFree(store.vaultFree);
  }, [store.vaultFree]);
  useEffect(() => {
    if (store.vaultStandard) setStd(store.vaultStandard);
  }, [store.vaultStandard]);
  useEffect(() => {
    if (store.vaultPro) setPro(store.vaultPro);
  }, [store.vaultPro]);

  async function saveFree(e: FormEvent) {
    e.preventDefault();
    if (!validHttpsOrEmpty(free.youtubeStreamUrl)) {
      store.toast("YouTube link must start with https:// or be empty.", "error");
      return;
    }
    await store.saveVaultFree({
      youtubeStreamUrl: free.youtubeStreamUrl.trim(),
      streamNote: free.streamNote.trim().slice(0, 300),
    });
  }

  async function saveStd(e: FormEvent) {
    e.preventDefault();
    const urls = [
      std.zoomJoinUrl,
      std.replayPlaylistUrl,
      std.workshopJoinUrl,
      std.resourcePackUrl,
      std.reportUrl,
    ];
    if (!urls.every(validHttpsOrEmpty)) {
      store.toast("Every vault URL must start with https:// or be empty.", "error");
      return;
    }
    await store.saveVaultStandard({
      zoomJoinUrl: std.zoomJoinUrl.trim(),
      zoomPasscode: std.zoomPasscode.trim().slice(0, 64),
      replayPlaylistUrl: std.replayPlaylistUrl.trim(),
      workshopJoinUrl: std.workshopJoinUrl.trim(),
      resourcePackUrl: std.resourcePackUrl.trim(),
      reportUrl: std.reportUrl.trim(),
      certificateNote: std.certificateNote.trim().slice(0, 300),
    });
  }

  async function savePro(e: FormEvent) {
    e.preventDefault();
    if (!validHttpsOrEmpty(pro.roundtableUrl) || !validHttpsOrEmpty(pro.directoryUrl)) {
      store.toast("Pro URLs must start with https:// or be empty.", "error");
      return;
    }
    await store.saveVaultPro({
      roundtableUrl: pro.roundtableUrl.trim(),
      roundtableSchedule: pro.roundtableSchedule.trim().slice(0, 200),
      directoryUrl: pro.directoryUrl.trim(),
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={saveFree} className="space-y-3 border border-[#383838] p-4">
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Tier 01 · Free Live Vault (/vault/free)
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              YouTube Live HTTPS URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={free.youtubeStreamUrl}
              onChange={(e) => setFree({ ...free, youtubeStreamUrl: e.target.value })}
              placeholder="https://youtube.com/live/..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Stream Note</span>
            <input
              type="text"
              maxLength={300}
              value={free.streamNote}
              onChange={(e) => setFree({ ...free, streamNote: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
        </div>
        <Button type="submit">Save Free Stream</Button>
      </form>

      <form onSubmit={saveStd} className="space-y-3 border border-[#383838] p-4">
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Tier 02 · Standard Vault (/vault/standard)
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Zoom Join URL</span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={std.zoomJoinUrl}
              onChange={(e) => setStd({ ...std, zoomJoinUrl: e.target.value })}
              placeholder="https://zoom.us/j/..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">Zoom Passcode</span>
            <input
              type="text"
              maxLength={64}
              value={std.zoomPasscode}
              onChange={(e) => setStd({ ...std, zoomPasscode: e.target.value })}
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Replay Playlist URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={std.replayPlaylistUrl}
              onChange={(e) => setStd({ ...std, replayPlaylistUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Workflow Workshop URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={std.workshopJoinUrl}
              onChange={(e) => setStd({ ...std, workshopJoinUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Resource Pack URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={std.resourcePackUrl}
              onChange={(e) => setStd({ ...std, resourcePackUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              AEC 2027 Report URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={std.reportUrl}
              onChange={(e) => setStd({ ...std, reportUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
        </div>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">Certificate Note</span>
          <input
            type="text"
            maxLength={300}
            value={std.certificateNote}
            onChange={(e) => setStd({ ...std, certificateNote: e.target.value })}
            className={`${INPUT} mt-1`}
          />
        </label>
        <Button type="submit">Save Standard Vault</Button>
      </form>

      <form onSubmit={savePro} className="space-y-3 border border-[#6408cd]/40 bg-[#f4ebff]/40 p-4">
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Tier 03 · Pro Vault (/vault/pro)
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Roundtable Room URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={pro.roundtableUrl}
              onChange={(e) => setPro({ ...pro, roundtableUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/60">
              Builder Directory URL
            </span>
            <input
              type="url"
              maxLength={LIMITS.urlMax}
              value={pro.directoryUrl}
              onChange={(e) => setPro({ ...pro, directoryUrl: e.target.value })}
              placeholder="https://..."
              className={`${INPUT} mt-1`}
            />
          </label>
        </div>
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/60">
            Roundtable Schedule Note
          </span>
          <input
            type="text"
            maxLength={200}
            value={pro.roundtableSchedule}
            onChange={(e) => setPro({ ...pro, roundtableSchedule: e.target.value })}
            className={`${INPUT} mt-1`}
          />
        </label>
        <Button type="submit">Save Pro Vault</Button>
      </form>
    </div>
  );
}

function AttendeesTab() {
  const store = useSummit();
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  if (!store.isPrimaryAdmin) {
    return (
      <p className="border border-[#383838] bg-[#f6f6f6] p-4 font-switzer text-[14px]">
        Full attendee directory listing and CSV export are restricted to the primary organizer
        account ({PRIMARY_ADMIN_EMAIL}).
      </p>
    );
  }

  const filtered = store.adminRegistrations.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.email.toLowerCase().includes(q) ||
      r.displayName.toLowerCase().includes(q) ||
      r.organization.toLowerCase().includes(q) ||
      r.status.toLowerCase().includes(q)
    );
  });

  async function downloadCsv() {
    setExporting(true);
    try {
      const token = await store.getIdToken();
      if (!token) {
        store.toast("Sign in required to export CSV.", "error");
        return;
      }
      const res = await fetch("/api/admin/export-csv", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rows: filtered }),
      });
      if (!res.ok) {
        store.toast("Could not export CSV.", "error");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ctrlbuild-registrations.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      store.toast(`Exported ${filtered.length} registrations.`, "success");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by name, email, firm, or tier…"
          className={`${INPUT} max-w-[340px]`}
        />
        <Button type="button" onClick={downloadCsv} disabled={exporting}>
          {exporting ? "Exporting…" : `Export Safe CSV (${filtered.length})`}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <p className="border border-[#383838] p-4 font-switzer text-[14px] text-black/65">
          No matching registrations found.
        </p>
      ) : (
        <div className="divide-y divide-black/15 border border-[#383838]">
          {filtered.map((reg: RegistrationDoc) => (
            <div key={reg.uid} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <p className="font-space-grotesk text-[15px] font-bold">
                  {reg.displayName || "Unnamed"}{" "}
                  <span className="font-space-mono text-[12px] font-normal text-black/60">
                    ({reg.email})
                  </span>
                </p>
                <p className="mt-0.5 font-space-mono text-[12px] uppercase text-black/60">
                  {reg.discipline} · {reg.city} {reg.organization ? `· ${reg.organization}` : ""} ·
                  Ref: {reg.paymentReference || "none"} · ₦{reg.amountPaidNgn.toLocaleString("en-NG")}
                  {reg.updatesOptIn ? " · [Updates OK]" : ""}
                  {reg.partnerShareOptIn ? " · [Partner Opt-In]" : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={`Pass tier for ${reg.email}`}
                  value={reg.status}
                  onChange={(e) =>
                    store.updateRegistrationAdmin(reg.uid, {
                      status: e.target.value as Exclude<UserStatus, "unregistered">,
                    })
                  }
                  className="border border-[#383838] bg-white px-2 py-1.5 font-space-mono text-[12px]"
                >
                  <option value="waitlisted">waitlisted</option>
                  <option value="free_live">free_live</option>
                  <option value="paid_standard">paid_standard</option>
                  <option value="paid_pro">paid_pro</option>
                </select>
                <select
                  aria-label={`Refund status for ${reg.email}`}
                  value={reg.refundStatus}
                  onChange={(e) =>
                    store.updateRegistrationAdmin(reg.uid, {
                      refundStatus: e.target.value as RefundStatus,
                    })
                  }
                  className="border border-[#383838] bg-white px-2 py-1.5 font-space-mono text-[12px]"
                >
                  <option value="none">refund: none</option>
                  <option value="requested">refund: requested</option>
                  <option value="refunded">refund: refunded</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InquiriesAndStudiosTab() {
  const store = useSummit();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [newStudio, setNewStudio] = useState<StudioDoc>({
    id: "",
    name: "",
    city: "Lagos",
    country: "Nigeria",
    seatCount: 3,
    approved: true,
  });

  async function addStudio(e: FormEvent) {
    e.preventDefault();
    if (!newStudio.name.trim()) {
      store.toast("Studio name required.", "error");
      return;
    }
    await store.saveStudio({
      ...newStudio,
      id: `studio_${Date.now()}`,
      name: newStudio.name.trim().slice(0, 120),
      city: newStudio.city.trim().slice(0, 80) || "Lagos",
      country: newStudio.country.trim().slice(0, 80) || "Nigeria",
      seatCount: Math.max(3, Math.min(500, Math.floor(newStudio.seatCount))),
    });
    setNewStudio({ id: "", name: "", city: "Lagos", country: "Nigeria", seatCount: 3, approved: true });
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Participating Studios Wall (/studios)
        </h3>
        <form onSubmit={addStudio} className="mt-2 grid gap-2 border border-[#383838] p-3 sm:grid-cols-5">
          <input
            type="text"
            placeholder="Studio Name"
            value={newStudio.name}
            onChange={(e) => setNewStudio({ ...newStudio, name: e.target.value })}
            className={INPUT}
          />
          <input
            type="text"
            placeholder="City"
            value={newStudio.city}
            onChange={(e) => setNewStudio({ ...newStudio, city: e.target.value })}
            className={INPUT}
          />
          <input
            type="text"
            placeholder="Country"
            value={newStudio.country}
            onChange={(e) => setNewStudio({ ...newStudio, country: e.target.value })}
            className={INPUT}
          />
          <input
            type="number"
            min={3}
            max={500}
            value={newStudio.seatCount}
            onChange={(e) => setNewStudio({ ...newStudio, seatCount: Number(e.target.value) || 3 })}
            className={INPUT}
          />
          <Button type="submit">+ Publish Studio</Button>
        </form>
        {store.studios.length > 0 ? (
          <div className="mt-2 divide-y divide-black/10 border border-[#383838]">
            {store.studios.map((st) => (
              <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="font-switzer text-[14px]">
                  <strong>{st.name}</strong> — {st.city}, {st.country} ({st.seatCount} seats) ·{" "}
                  <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                    {st.approved ? "Published" : "Hidden"}
                  </span>
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => store.saveStudio({ ...st, approved: !st.approved })}
                  >
                    {st.approved ? "Hide" : "Approve"}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => store.deleteStudio(st.id)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div>
        <h3 className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Partner, Studio & Country Lead Inquiries
        </h3>
        {!store.isPrimaryAdmin ? (
          <p className="mt-2 border border-[#383838] bg-[#f6f6f6] p-4 font-switzer text-[14px]">
            Viewing all applicant inquiries requires primary organizer login ({PRIMARY_ADMIN_EMAIL}).
          </p>
        ) : store.adminInquiries.length === 0 ? (
          <p className="mt-2 border border-[#383838] p-4 font-switzer text-[14px] text-black/65">
            No applications submitted yet.
          </p>
        ) : (
          <div className="mt-2 divide-y divide-black/15 border border-[#383838]">
            {store.adminInquiries.map((inq: InquiryDoc) => {
              const note = notes[inq.id] ?? inq.adminNote ?? "";
              return (
                <div key={inq.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-space-grotesk text-[15px] font-bold">
                      [{inq.kind.toUpperCase()}] {inq.organization} · {inq.name}
                    </p>
                    <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                      {inq.status} · {inq.email}
                    </span>
                  </div>
                  <p className="font-space-mono text-[12px] uppercase text-black/60">
                    {inq.country}
                    {inq.seatCount > 0 ? ` · ${inq.seatCount} seats requested` : ""}
                  </p>
                  <p className="font-switzer text-[14px] text-black/80">{inq.message}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={400}
                      value={note}
                      onChange={(e) => setNotes({ ...notes, [inq.id]: e.target.value })}
                      placeholder="Organizer note…"
                      className={`${INPUT} min-w-[200px] flex-1`}
                    />
                    <select
                      value={inq.status}
                      onChange={(e) =>
                        store.updateInquiryAdmin(inq.id, e.target.value as InquiryStatus, note)
                      }
                      className="border border-[#383838] bg-white px-2.5 py-2 font-space-mono text-[12px]"
                    >
                      <option value="new">new</option>
                      <option value="reviewing">reviewing</option>
                      <option value="approved">approved</option>
                      <option value="declined">declined</option>
                    </select>
                    {inq.kind === "studio" ? (
                      <Button
                        type="button"
                        onClick={() => {
                          const [cityPart, countryPart] = inq.country.split(",").map((s) => s.trim());
                          store.updateInquiryAdmin(inq.id, "approved", note, {
                            id: `studio_${inq.id}`,
                            name: inq.organization.slice(0, 120),
                            city: (cityPart || inq.country).slice(0, 80),
                            country: (countryPart || "Pan-African").slice(0, 80),
                            seatCount: Math.max(3, inq.seatCount || 3),
                            approved: true,
                          });
                        }}
                      >
                        Approve & Publish Studio Wall
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function AdminsTab() {
  const store = useSummit();
  const [uid, setUid] = useState("");
  const [email, setEmail] = useState("");

  if (!store.isPrimaryAdmin) {
    return (
      <p className="border border-[#383838] bg-[#f6f6f6] p-4 font-switzer text-[14px]">
        Admin delegation list is restricted to {PRIMARY_ADMIN_EMAIL}. Your UID is{" "}
        <code>{store.user?.uid}</code>.
      </p>
    );
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!uid.trim() || !LIMITS.emailPattern.test(email.trim())) {
      store.toast("Enter both a valid Firebase UID and Google email address.", "error");
      return;
    }
    await store.addAdminRole(uid, email);
    setUid("");
    setEmail("");
  }

  return (
    <div className="space-y-4">
      <div className="border border-[#383838] bg-[#f4ebff]/50 p-4">
        <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">Primary Organizer</p>
        <p className="mt-1 font-space-mono text-[12px] text-black">{PRIMARY_ADMIN_EMAIL}</p>
      </div>

      <form onSubmit={add} className="grid gap-2 border border-[#383838] p-4 sm:grid-cols-3">
        <input
          type="text"
          required
          placeholder="Firebase User UID"
          value={uid}
          onChange={(e) => setUid(e.target.value)}
          className={INPUT}
        />
        <input
          type="email"
          required
          placeholder="Co-organizer Google email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={INPUT}
        />
        <Button type="submit">Grant Delegated Admin</Button>
      </form>

      <div className="divide-y divide-black/15 border border-[#383838]">
        {store.adminRoles.length === 0 ? (
          <p className="p-4 font-switzer text-[14px] text-black/65">
            No delegated admins added yet.
          </p>
        ) : (
          store.adminRoles.map((role) => (
            <div key={role.uid} className="flex items-center justify-between gap-2 p-3">
              <div>
                <p className="font-space-mono text-[12px] text-black">{role.email}</p>
                <p className="font-space-mono text-[12px] text-black/55">UID: {role.uid}</p>
              </div>
              <Button type="button" variant="ghost" onClick={() => store.removeAdminRole(role.uid)}>
                Revoke
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
