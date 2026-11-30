import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from "react";
import { DATES, CONTACT_EMAIL, type Phase } from "../../config";
import {
  CMS_VARIANT_PHASES,
  CMS_VARIANT_STATUSES,
} from "../defaults";
import {
  can,
  cleanCopySpaces,
  formatMultiTzTimestamp,
  formatWatTimestamp,
  runContentLint,
  stripRichTextPaste,
} from "../rbac";
import { useAdminConsole } from "../store";
import type { ContentBlockRecord } from "../types";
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

type SimStatus = "new" | "waitlisted" | "free" | "paid";
type BlockFilter = "all" | "drafts" | "needs_variants" | "scheduled";

function toLocalDateTimeInput(iso?: string): string {
  if (!iso) {
    const d = new Date(Date.now() + 60 * 60_000);
    d.setSeconds(0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function matrixVariantKey(phase: Phase, status: string): string {
  return status === "default" ? phase : `${phase}_${status}`;
}

function resolveMatrixCell(
  block: ContentBlockRecord,
  draftMain: string,
  draftVariants: Record<string, string>,
  phase: Phase,
  status: string,
): { value: string; source: "custom" | "phase_default" | "global_default"; storageKey: string } {
  const exactKey = matrixVariantKey(phase, status);
  if (typeof draftVariants[exactKey] === "string" && draftVariants[exactKey].trim().length > 0) {
    return { value: draftVariants[exactKey], source: "custom", storageKey: exactKey };
  }

  // Contextual aliases already used by shipped v3 defaults
  if (block.key === `hero_${phase}` && status !== "default") {
    const aliasHeadline = `${status}_headline`;
    if (typeof draftVariants[aliasHeadline] === "string" && draftVariants[aliasHeadline].trim().length > 0) {
      return { value: draftVariants[aliasHeadline], source: "custom", storageKey: aliasHeadline };
    }
  }
  if (block.key === `hero_${phase}` && status === "default") {
    return { value: draftMain, source: "custom", storageKey: exactKey };
  }
  if (block.key === "passes" && status === "default") {
    const subKey = `${phase}_sub`;
    if (typeof draftVariants[subKey] === "string" && draftVariants[subKey].trim().length > 0) {
      return { value: draftVariants[subKey], source: "custom", storageKey: subKey };
    }
  }

  // Fallback inheritance: phase.default -> global.default
  if (status !== "default") {
    const phaseKey = matrixVariantKey(phase, "default");
    if (typeof draftVariants[phaseKey] === "string" && draftVariants[phaseKey].trim().length > 0) {
      return {
        value: draftVariants[phaseKey],
        source: "phase_default",
        storageKey: exactKey,
      };
    }
    if (block.key === `hero_${phase}` && draftMain.trim().length > 0) {
      return { value: draftMain, source: "phase_default", storageKey: exactKey };
    }
  }

  return { value: draftMain, source: "global_default", storageKey: exactKey };
}

function substituteTokens(
  text: string,
  params: { simPhase: Phase; simStatus: SimStatus; simSeats: number },
): string {
  const tier = params.simStatus === "paid" ? "Standard" : "Pro";
  return text
    .replace(/\{tier\}/g, tier)
    .replace(/\{total\}/g, String(params.simSeats))
    .replace(/\{freeSeatsRemaining\}/g, "64")
    .replace(/\{sessionTitle\}/g, "AI in Concept & Schematic Design")
    .replace(/\{liveBreakTime\}/g, "13:30 WAT")
    .replace(/\{email\}/g, "adaeze@studio.ng")
    .replace(/\{referralCount\}/g, "2")
    .replace(/\{refCode\}/g, "ADAEZE27")
    .replace(/\{refundCutoff\}/g, DATES.refundCutoff)
    .replace(/\{contactEmail\}/g, CONTACT_EMAIL);
}

export function ContentCmsScreen({
  onRequestConfirm,
}: {
  onRequestConfirm: (spec: ConfirmSpec) => void;
}) {
  const admin = useAdminConsole();
  const { contentBlocks, contentVersions, role } = admin;
  const currentEmail = admin.config.lastEditedBy || "";

  const [selectedKey, setSelectedKey] = useState(contentBlocks[0]?.key || "hero_waitlist");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState<BlockFilter>("all");

  const activeBlock = useMemo(
    () => contentBlocks.find((b) => b.key === selectedKey) || contentBlocks[0],
    [contentBlocks, selectedKey],
  );

  const [draftMain, setDraftMain] = useState("");
  const [draftVariants, setDraftVariants] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastAutosaved, setLastAutosaved] = useState<string>("");
  const [softLockNotice, setSoftLockNotice] = useState<string>("");

  // Variant matrix selection
  const [selectedCell, setSelectedCell] = useState<{ phase: Phase; status: string }>({
    phase: "waitlist",
    status: "default",
  });

  // Preview simulation
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [simPhase, setSimPhase] = useState<Phase>("waitlist");
  const [simStatus, setSimStatus] = useState<SimStatus>("new");
  const [simSeats, setSimSeats] = useState(325);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [previewCopied, setPreviewCopied] = useState(false);
  const [generatingPreview, setGeneratingPreview] = useState(false);

  // Publish & schedule
  const [showDiffPublish, setShowDiffPublish] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [scheduleInput, setScheduleInput] = useState(() => toLocalDateTimeInput());
  const [scheduling, setScheduling] = useState(false);
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null);

  const mainTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!activeBlock) return;
    setDraftMain(activeBlock.draftValue);
    setDraftVariants({ ...(activeBlock.draftVariants || {}) });
    setDirty(false);
    setShowDiffPublish(false);
    setPublishNote("");
    setSoftLockNotice("");
    setPreviewUrl("");
    setScheduleInput(toLocalDateTimeInput(activeBlock.scheduledAt));
  }, [activeBlock?.key]);

  // 2-second debounced autosave
  useEffect(() => {
    if (!activeBlock || !dirty || softLockNotice) return;
    const timer = window.setTimeout(async () => {
      setSavingDraft(true);
      const res = await admin.saveContentDraftServer(
        {
          ...activeBlock,
          draftValue: draftMain,
          draftVariants,
        },
        false,
      );
      setSavingDraft(false);
      if (res.ok) {
        setDirty(false);
        setSoftLockNotice("");
        setLastAutosaved(formatWatTimestamp(res.savedAt || new Date().toISOString()));
      } else if (res.softLockedBy) {
        setSoftLockNotice(res.softLockedBy);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [activeBlock, admin, dirty, draftMain, draftVariants, softLockNotice]);

  const filteredBlocks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return contentBlocks.filter((blk) => {
      const hasDraft =
        blk.draftValue !== blk.publishedValue ||
        JSON.stringify(blk.draftVariants || {}) !== JSON.stringify(blk.publishedVariants || {});
      const variantCount = Object.keys(blk.draftVariants || {}).length;
      if (filterMode === "drafts" && !hasDraft) return false;
      if (filterMode === "needs_variants" && variantCount >= 4) return false;
      if (filterMode === "scheduled" && !blk.scheduledAt) return false;
      if (!q) return true;
      return (
        blk.key.toLowerCase().includes(q) ||
        blk.label.toLowerCase().includes(q) ||
        blk.section.toLowerCase().includes(q) ||
        blk.draftValue.toLowerCase().includes(q)
      );
    });
  }, [contentBlocks, filterMode, searchTerm]);

  const lintIssues = useMemo(() => {
    if (!activeBlock) return [];
    return runContentLint({
      key: activeBlock.key,
      section: activeBlock.section,
      draftValue: draftMain,
      draftVariants,
      allowedPlaceholders: activeBlock.allowedPlaceholders,
      charLimit: activeBlock.charLimit,
      allBlocks: contentBlocks,
    });
  }, [activeBlock, contentBlocks, draftMain, draftVariants]);

  const blockers = useMemo(() => lintIssues.filter((i) => i.severity === "blocker"), [lintIssues]);
  const warnings = useMemo(() => lintIssues.filter((i) => i.severity === "warning"), [lintIssues]);
  const infos = useMemo(() => lintIssues.filter((i) => i.severity === "info"), [lintIssues]);

  if (!activeBlock) return null;

  const canPublish = can(role, "content_publish");
  const allowed = activeBlock.allowedPlaceholders || [];
  const hasHardBlocker = blockers.length > 0;
  const overCharLimit = Boolean(activeBlock.charLimit && draftMain.length > activeBlock.charLimit);

  const lockActiveFromDoc = Boolean(
    activeBlock.lockedBy &&
      activeBlock.lockedBy.toLowerCase() !== currentEmail.toLowerCase() &&
      activeBlock.lockedAt &&
      Date.now() - Date.parse(activeBlock.lockedAt) < 5 * 60_000,
  );
  const lockedByDisplay = softLockNotice || (lockActiveFromDoc ? activeBlock.lockedBy || "" : "");

  const blockVersions = contentVersions
    .filter((v) => v.blockKey === activeBlock.key)
    .sort((a, b) => b.version - a.version);

  const activeCellState = resolveMatrixCell(
    activeBlock,
    draftMain,
    draftVariants,
    selectedCell.phase,
    selectedCell.status,
  );

  // FAQ structured Q&A entries when key === 'faq'
  const faqEntries = useMemo(() => {
    if (activeBlock.key !== "faq") return [];
    return Object.entries(draftVariants)
      .filter(([k]) => /^q\d{2}$/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, val]) => {
        const idx = val.indexOf("||");
        const q = idx >= 0 ? val.slice(0, idx).trim() : val.trim();
        const a = idx >= 0 ? val.slice(idx + 2).trim() : "";
        return { key: k, q, a };
      });
  }, [activeBlock.key, draftVariants]);

  const hasUnpublishedDraft =
    draftMain !== activeBlock.publishedValue ||
    JSON.stringify(draftVariants) !== JSON.stringify(activeBlock.publishedVariants || {});

  function handlePasteSanitized(
    e: ClipboardEvent<HTMLTextAreaElement>,
    onApply: (next: string) => void,
    currentVal: string,
  ) {
    const rawHtml = e.clipboardData.getData("text/html");
    const rawPlain = e.clipboardData.getData("text/plain");
    const raw = rawPlain || rawHtml;
    if (!raw) return;
    const cleaned = stripRichTextPaste(raw);
    if (rawHtml || cleaned !== rawPlain) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart ?? currentVal.length;
      const end = target.selectionEnd ?? currentVal.length;
      const next = currentVal.slice(0, start) + cleaned + currentVal.slice(end);
      onApply(next);
      setDirty(true);
    }
  }

  function insertPlaceholder(ph: string) {
    const el = mainTextareaRef.current;
    if (el) {
      const start = el.selectionStart ?? draftMain.length;
      const end = el.selectionEnd ?? draftMain.length;
      const prefix = start > 0 && !/\s$/.test(draftMain.slice(0, start)) ? " " : "";
      const next = draftMain.slice(0, start) + prefix + ph + draftMain.slice(end);
      setDraftMain(next);
      setDirty(true);
      return;
    }
    setDraftMain((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${ph}`);
    setDirty(true);
  }

  function cleanAllSpaces() {
    setDraftMain((prev) => cleanCopySpaces(prev));
    setDraftVariants((prev) =>
      Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, cleanCopySpaces(v)])),
    );
    setDirty(true);
  }

  async function saveDraft(takeOverLock = false) {
    setSavingDraft(true);
    const res = await admin.saveContentDraftServer(
      {
        ...activeBlock,
        draftValue: draftMain,
        draftVariants,
      },
      takeOverLock,
    );
    setSavingDraft(false);
    if (res.ok) {
      setDirty(false);
      setSoftLockNotice("");
      setLastAutosaved(formatWatTimestamp(res.savedAt || new Date().toISOString()));
    } else if (res.softLockedBy) {
      setSoftLockNotice(res.softLockedBy);
    }
  }

  async function confirmPublish() {
    if (hasHardBlocker || !publishNote.trim()) return;
    setPublishing(true);
    const ok = await admin.publishContentServer(
      {
        ...activeBlock,
        draftValue: draftMain,
        draftVariants,
      },
      publishNote.trim(),
    );
    setPublishing(false);
    if (ok) {
      setShowDiffPublish(false);
      setPublishNote("");
      setDirty(false);
    }
  }

  async function handleSchedule(cancel = false) {
    if (!cancel && hasHardBlocker) return;
    setScheduling(true);
    const iso = cancel ? "" : new Date(scheduleInput).toISOString();
    await admin.scheduleContentServer(
      activeBlock.key,
      iso,
      cancel,
      draftMain,
      draftVariants,
    );
    setScheduling(false);
  }

  async function handleGeneratePreviewLink() {
    setGeneratingPreview(true);
    const token = await admin.createPreviewTokenServer({
      phase: simPhase,
      status: simStatus,
      simEarlyRemaining: simSeats,
      includeDrafts: true,
    });
    setGeneratingPreview(false);
    if (token) {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setPreviewUrl(`${origin}/?previewToken=${encodeURIComponent(token)}`);
      setPreviewCopied(false);
    }
  }

  function handleSelectBlock(nextKey: string) {
    if (nextKey === activeBlock.key) return;
    if (dirty) {
      onRequestConfirm({
        level: 2,
        title: `Unsaved edits in ${activeBlock.key}`,
        summary: "Save your draft before switching blocks, or confirm switching now to discard local edits.",
        confirmLabel: "Switch & Discard Local",
        onConfirm: async () => {
          setSelectedKey(nextKey);
        },
      });
      return;
    }
    setSelectedKey(nextKey);
  }

  function handleDiscardDraft() {
    onRequestConfirm({
      level: 2,
      title: `Discard unpublished draft for ${activeBlock.key}?`,
      summary: "This resets the draft headline and all variants back to the currently published copy.",
      confirmLabel: "Discard Draft",
      onConfirm: async () => {
        const ok = await admin.discardContentDraftServer(activeBlock);
        if (ok) {
          setDraftMain(activeBlock.publishedValue);
          setDraftVariants({ ...(activeBlock.publishedVariants || {}) });
          setDirty(false);
        }
      },
    });
  }

  // Resolved simulated preview text
  const simPreviewResolved = resolveMatrixCell(
    activeBlock,
    draftMain,
    draftVariants,
    simPhase,
    simStatus,
  );
  const simSubKey =
    draftVariants[`${simPhase}_${simStatus}_sub`] ||
    draftVariants[`${simStatus}_sub`] ||
    draftVariants[`${simPhase}_sub`] ||
    draftVariants.sub ||
    draftVariants.body ||
    "";

  const previewHeadline = substituteTokens(simPreviewResolved.value, {
    simPhase,
    simStatus,
    simSeats,
  });
  const previewSub = substituteTokens(simSubKey, {
    simPhase,
    simStatus,
    simSeats,
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Content CMS"
        title="Live Copy, Variants & Publishing"
        subtitle="13-rule live linter, phase × status matrix, 2-second draft autosave, and signed 1-hour previews."
        actions={
          <button
            type="button"
            onClick={() => admin.seedContentAndEmails()}
            className={ADMIN_BTN_OUTLINE}
          >
            Sync Defaults to Firestore
          </button>
        }
      />

      {/* Filter & Key Picker Strip */}
      <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
        {/* Left Key List */}
        <Card title="Content Keys" kicker={`${filteredBlocks.length} of ${contentBlocks.length}`} className="h-fit">
          <div className="space-y-2.5">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search key or copy…"
              className={ADMIN_INPUT}
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "drafts", label: "Drafts" },
                  { id: "needs_variants", label: "Needs variants" },
                  { id: "scheduled", label: "Scheduled" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`cursor-pointer border px-2 py-1 font-space-mono text-[11px] uppercase ${
                    filterMode === f.id
                      ? "border-[#6408cd] bg-[#6408cd] text-white"
                      : "border-black/20 bg-[#f6f6f6] text-black hover:bg-black/5"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
              {filteredBlocks.map((blk) => {
                const blkHasDraft =
                  blk.draftValue !== blk.publishedValue ||
                  JSON.stringify(blk.draftVariants || {}) !== JSON.stringify(blk.publishedVariants || {});
                return (
                  <button
                    key={blk.key}
                    type="button"
                    onClick={() => handleSelectBlock(blk.key)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 border px-3 py-2 text-left font-space-mono text-[12px] ${
                      blk.key === activeBlock.key
                        ? "border-[#6408cd] bg-[#f4ebff] font-bold text-[#6408cd]"
                        : "border-black/15 bg-white text-black hover:bg-[#f6f6f6]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{blk.key}</p>
                      <p className="truncate text-[11px] font-normal text-black/55">{blk.section}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {blkHasDraft ? <StatusPill tone="amber">Draft</StatusPill> : null}
                      {blk.scheduledAt ? <StatusPill tone="purple">Sched</StatusPill> : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Main 40 / 60 Split Workspace + Publish + History */}
        <div className="space-y-4">
          {/* Soft Lock Banner */}
          {lockedByDisplay ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-amber-700 bg-amber-50 px-4 py-3">
              <div>
                <p className="font-space-mono text-[12px] font-bold uppercase text-amber-900">
                  Soft Lock Active
                </p>
                <p className="font-switzer text-[13px] text-amber-950">
                  Currently being edited by <strong>{lockedByDisplay}</strong> (locked within the last 5 minutes).
                </p>
              </div>
              <button
                type="button"
                onClick={() => saveDraft(true)}
                className={ADMIN_BTN_PRIMARY}
              >
                Take over lock
              </button>
            </div>
          ) : null}

          {/* 40 / 60 Editor + Simulated Live Preview */}
          <div className="grid gap-4 xl:grid-cols-12">
            {/* LEFT 40% (5 cols on XL): Editor + Matrix + Linter */}
            <div className="space-y-4 xl:col-span-5">
              <Card
                title={activeBlock.label}
                kicker={`Section: ${activeBlock.section} · v${activeBlock.version}`}
                right={
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasUnpublishedDraft ? <StatusPill tone="amber">Unpublished</StatusPill> : <StatusPill tone="green">Synced</StatusPill>}
                    {activeBlock.scheduledAt ? <StatusPill tone="purple">Scheduled</StatusPill> : null}
                  </div>
                }
              >
                <div className="space-y-4">
                  {/* Primary Field */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-space-mono text-[12px] font-bold uppercase text-black/75">
                        Global Default Headline / Copy
                      </label>
                      <span
                        className={`font-space-mono text-[12px] ${
                          overCharLimit ? "font-bold text-red-700" : "text-black/60"
                        }`}
                      >
                        {draftMain.length} / {activeBlock.charLimit || 200}
                      </span>
                    </div>
                    <textarea
                      ref={mainTextareaRef}
                      rows={3}
                      value={draftMain}
                      onPaste={(e) => handlePasteSanitized(e, setDraftMain, draftMain)}
                      onChange={(e) => {
                        setDraftMain(e.target.value);
                        setDirty(true);
                      }}
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </div>

                  {/* Toolbar: Placeholder Inserter + Clean Spaces */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border border-black/15 bg-[#f8f8f8] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-space-mono text-[11px] uppercase text-black/65">
                        Tokens:
                      </span>
                      {allowed.length > 0 ? (
                        allowed.map((ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() => insertPlaceholder(ph)}
                            className="cursor-pointer border border-[#6408cd]/40 bg-white px-2 py-0.5 font-space-mono text-[12px] text-[#6408cd] hover:bg-[#f4ebff]"
                          >
                            {ph}
                          </button>
                        ))
                      ) : (
                        <span className="font-space-mono text-[11px] text-black/50">None</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={cleanAllSpaces}
                      className="cursor-pointer border border-black/25 bg-white px-2.5 py-1 font-space-mono text-[11px] font-bold uppercase text-black hover:bg-black hover:text-white"
                    >
                      Clean spaces
                    </button>
                  </div>

                  {/* Phase x Status Matrix Grid */}
                  <div className="border-t border-black/15 pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-space-mono text-[12px] font-bold uppercase text-black/80">
                        Phase × Status Variant Matrix
                      </p>
                      <span className="font-space-mono text-[11px] text-black/60">
                        Click cell to override
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse font-space-mono text-[11px]">
                        <thead>
                          <tr>
                            <th className="border border-black/15 bg-[#f4f4f4] px-2 py-1.5 text-left uppercase">
                              Status \ Phase
                            </th>
                            {CMS_VARIANT_PHASES.map((ph) => (
                              <th
                                key={ph}
                                className="border border-black/15 bg-[#f4f4f4] px-2 py-1.5 text-center uppercase"
                              >
                                {ph}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {CMS_VARIANT_STATUSES.map((st) => (
                            <tr key={st.id}>
                              <td className="border border-black/15 bg-[#fafafa] px-2 py-1.5 font-bold">
                                {st.label}
                              </td>
                              {CMS_VARIANT_PHASES.map((ph) => {
                                const cell = resolveMatrixCell(
                                  activeBlock,
                                  draftMain,
                                  draftVariants,
                                  ph,
                                  st.id,
                                );
                                const isActiveCell =
                                  selectedCell.phase === ph && selectedCell.status === st.id;
                                return (
                                  <td
                                    key={`${ph}_${st.id}`}
                                    className={`border border-black/15 p-1 text-center ${
                                      isActiveCell ? "bg-[#f4ebff] ring-2 ring-[#6408cd]" : ""
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedCell({ phase: ph, status: st.id });
                                        setSimPhase(ph);
                                        if (st.id !== "default") {
                                          setSimStatus(st.id as SimStatus);
                                        }
                                      }}
                                      className="w-full cursor-pointer px-1 py-1 text-center"
                                    >
                                      <span
                                        className={`inline-block px-1.5 py-0.5 text-[10px] uppercase ${
                                          cell.source === "custom"
                                            ? "bg-[#6408cd] text-white"
                                            : cell.source === "phase_default"
                                              ? "bg-amber-100 text-amber-900"
                                              : "bg-black/5 text-black/60"
                                        }`}
                                      >
                                        {cell.source === "custom"
                                          ? "Custom"
                                          : cell.source === "phase_default"
                                            ? "Phase def."
                                            : "Global"}
                                      </span>
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Selected Cell Override Box */}
                    <div className="mt-3 border border-[#6408cd]/30 bg-[#f4ebff]/35 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                          Cell: {selectedCell.phase} · {selectedCell.status} ({activeCellState.storageKey})
                        </span>
                        <StatusPill
                          tone={
                            activeCellState.source === "custom"
                              ? "purple"
                              : activeCellState.source === "phase_default"
                                ? "amber"
                                : "neutral"
                          }
                        >
                          {activeCellState.source === "custom"
                            ? "Custom override"
                            : activeCellState.source === "phase_default"
                              ? `Inherited from ${selectedCell.phase}.default`
                              : "Inherited from global.default"}
                        </StatusPill>
                      </div>
                      <textarea
                        rows={2}
                        value={draftVariants[activeCellState.storageKey] ?? ""}
                        placeholder={`Leave blank to inherit (${activeCellState.value.slice(0, 75)}…)`}
                        onPaste={(e) =>
                          handlePasteSanitized(
                            e,
                            (next) =>
                              setDraftVariants((prev) => ({
                                ...prev,
                                [activeCellState.storageKey]: next,
                              })),
                            draftVariants[activeCellState.storageKey] ?? "",
                          )
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftVariants((prev) => ({
                            ...prev,
                            [activeCellState.storageKey]: val,
                          }));
                          setDirty(true);
                        }}
                        className={`${ADMIN_INPUT} mt-2`}
                      />
                      {draftVariants[activeCellState.storageKey] ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftVariants((prev) => {
                              const next = { ...prev };
                              delete next[activeCellState.storageKey];
                              return next;
                            });
                            setDirty(true);
                          }}
                          className="mt-1.5 cursor-pointer font-space-mono text-[11px] uppercase text-red-700 underline"
                        >
                          Clear override & inherit fallback
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Structured FAQ Q&A Editor when key === 'faq' */}
                  {activeBlock.key === "faq" ? (
                    <div className="space-y-3 border-t border-black/15 pt-3">
                      <div className="flex items-center justify-between">
                        <p className="font-space-mono text-[12px] font-bold uppercase text-black/80">
                          FAQ Question & Answer List ({faqEntries.length} / 12)
                        </p>
                        {faqEntries.length < 12 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const nextNum = faqEntries.length + 1;
                              const nextKey = `q${String(nextNum).padStart(2, "0")}`;
                              setDraftVariants((prev) => ({
                                ...prev,
                                [nextKey]: "New question? || Add a concise answer here.",
                              }));
                              setDirty(true);
                            }}
                            className={ADMIN_BTN_OUTLINE}
                          >
                            + Add FAQ
                          </button>
                        ) : null}
                      </div>
                      {faqEntries.map((item) => (
                        <div key={item.key} className="space-y-2 border border-black/20 bg-[#fafafa] p-3">
                          <div className="flex items-center justify-between">
                            <span className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                              {item.key}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDraftVariants((prev) => {
                                  const next = { ...prev };
                                  delete next[item.key];
                                  return next;
                                });
                                setDirty(true);
                              }}
                              className="cursor-pointer font-space-mono text-[11px] uppercase text-red-700 underline"
                            >
                              Remove
                            </button>
                          </div>
                          <input
                            type="text"
                            value={item.q}
                            onChange={(e) => {
                              const nextVal = `${e.target.value} || ${item.a}`;
                              setDraftVariants((prev) => ({ ...prev, [item.key]: nextVal }));
                              setDirty(true);
                            }}
                            placeholder="Question"
                            className={ADMIN_INPUT}
                          />
                          <textarea
                            rows={2}
                            value={item.a}
                            onPaste={(e) =>
                              handlePasteSanitized(
                                e,
                                (cleaned) =>
                                  setDraftVariants((prev) => ({
                                    ...prev,
                                    [item.key]: `${item.q} || ${cleaned}`,
                                  })),
                                item.a,
                              )
                            }
                            onChange={(e) => {
                              const nextVal = `${item.q} || ${e.target.value}`;
                              setDraftVariants((prev) => ({ ...prev, [item.key]: nextVal }));
                              setDirty(true);
                            }}
                            placeholder="Answer"
                            className={ADMIN_INPUT}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Existing Structured Variant Keys (non-FAQ) */}
                  {activeBlock.key !== "faq" && Object.keys(draftVariants).length > 0 ? (
                    <div className="space-y-3 border-t border-black/15 pt-3">
                      <p className="font-space-mono text-[12px] font-bold uppercase text-black/75">
                        All Stored Sub-Copy & Variant Fields
                      </p>
                      {Object.entries(draftVariants).map(([vKey, vVal]) => (
                        <label key={vKey} className="block">
                          <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                            {vKey}
                          </span>
                          <textarea
                            rows={2}
                            value={vVal}
                            onPaste={(e) =>
                              handlePasteSanitized(
                                e,
                                (cleaned) => setDraftVariants((prev) => ({ ...prev, [vKey]: cleaned })),
                                vVal,
                              )
                            }
                            onChange={(e) => {
                              setDraftVariants((prev) => ({ ...prev, [vKey]: e.target.value }));
                              setDirty(true);
                            }}
                            className={`${ADMIN_INPUT} mt-1`}
                          />
                        </label>
                      ))}
                    </div>
                  ) : null}

                  {/* Save / Autosave / Discard Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/15 pt-3">
                    <span className="font-space-mono text-[12px] text-black/70">
                      {savingDraft
                        ? "Saving draft…"
                        : dirty
                          ? "Unsaved edits (autosaves in 2s)…"
                          : lastAutosaved
                            ? `Draft saved ${lastAutosaved}`
                            : `Last note: ${activeBlock.lastChangeNote || "—"}`}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {hasUnpublishedDraft ? (
                        <button
                          type="button"
                          onClick={handleDiscardDraft}
                          className={ADMIN_BTN_DANGER}
                        >
                          Discard draft
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={savingDraft}
                        onClick={() => saveDraft(false)}
                        className={ADMIN_BTN_OUTLINE}
                      >
                        Save Draft Now
                      </button>
                    </div>
                  </div>
                </div>
              </Card>

              {/* 13-Rule Lint Panel */}
              <Card
                title="Live Content Linter (13 Rules)"
                kicker={
                  blockers.length > 0
                    ? `${blockers.length} Blocker(s) · Publish disabled`
                    : `${warnings.length} Warning(s) · ${infos.length} Info`
                }
              >
                {lintIssues.length === 0 ? (
                  <p className="font-space-mono text-[12px] text-emerald-800">
                    ✓ All 13 lint rules passed cleanly. Ready to preview & publish.
                  </p>
                ) : (
                  <div className="space-y-2 font-space-mono text-[12px]">
                    {blockers.map((issue, idx) => (
                      <div key={`b-${idx}`} className="border-2 border-red-600 bg-red-50 p-2.5 text-red-900">
                        <span className="font-bold uppercase">[BLOCKER · {issue.scope}] </span>
                        {issue.message}
                      </div>
                    ))}
                    {warnings.map((issue, idx) => (
                      <div key={`w-${idx}`} className="border border-amber-700/50 bg-amber-50 p-2.5 text-amber-950">
                        <span className="font-bold uppercase">[WARNING · {issue.scope}] </span>
                        {issue.message}
                      </div>
                    ))}
                    {infos.map((issue, idx) => (
                      <div key={`i-${idx}`} className="border border-[#6408cd]/35 bg-[#f4ebff] p-2.5 text-[#6408cd]">
                        <span className="font-bold uppercase">[INFO · {issue.scope}] </span>
                        {issue.message}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* RIGHT 60% (7 cols on XL): Simulated Visitor Preview + Publish + Schedule */}
            <div className="space-y-4 xl:col-span-7">
              <Card
                title="Live Visitor Simulation Preview"
                kicker="Simulated Phase × Visitor Status × Early Seats"
                right={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("desktop")}
                      className={previewDevice === "desktop" ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("mobile")}
                      className={previewDevice === "mobile" ? ADMIN_BTN_PRIMARY : ADMIN_BTN_OUTLINE}
                    >
                      Mobile (375px)
                    </button>
                  </div>
                }
              >
                <div className="space-y-4">
                  {/* Simulator Controls */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="font-space-mono text-[11px] font-bold uppercase text-black/70">
                        Simulated Phase
                      </span>
                      <select
                        value={simPhase}
                        onChange={(e) => setSimPhase(e.target.value as Phase)}
                        className={`${ADMIN_INPUT} mt-1`}
                      >
                        <option value="waitlist">Phase 01: Waitlist</option>
                        <option value="open">Phase 02: Open</option>
                        <option value="live">Phase 03: Live</option>
                        <option value="after">Phase 04: After</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[11px] font-bold uppercase text-black/70">
                        Visitor Status
                      </span>
                      <select
                        value={simStatus}
                        onChange={(e) => setSimStatus(e.target.value as SimStatus)}
                        className={`${ADMIN_INPUT} mt-1`}
                      >
                        <option value="new">New Visitor</option>
                        <option value="waitlisted">Waitlisted</option>
                        <option value="free">Free Live</option>
                        <option value="paid">Paid Pass Holder</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[11px] font-bold uppercase text-black/70">
                        Early Seats Left
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={simSeats}
                        onChange={(e) => setSimSeats(Number(e.target.value) || 0)}
                        className={`${ADMIN_INPUT} mt-1`}
                      />
                    </label>
                  </div>

                  {/* Preview Canvas */}
                  <div className="border border-black/25 bg-[#121212] p-5 text-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-space-mono text-[12px] uppercase text-[#e2ff51]">
                        {simPhase.toUpperCase()} · {simStatus.toUpperCase()} · {previewDevice.toUpperCase()}
                      </p>
                      <span className="font-space-mono text-[11px] text-white/70">
                        Source: {simPreviewResolved.source}
                      </span>
                    </div>
                    <div
                      className={`mt-3 border border-black bg-[#FAF8F4] p-5 text-[#121212] ${
                        previewDevice === "mobile" ? "mx-auto max-w-[345px]" : "w-full"
                      }`}
                    >
                      <p className="font-space-mono text-[11px] uppercase tracking-wide text-[#6408cd]">
                        {draftVariants.kicker || `01 // ${activeBlock.section.toUpperCase()}`}
                      </p>
                      <h3 className="mt-2 font-jost text-[26px] leading-[1.15] font-medium tracking-[-0.5px]">
                        {previewHeadline}
                      </h3>
                      {previewSub ? (
                        <p className="mt-2.5 font-switzer text-[15px] leading-relaxed text-black/80">
                          {previewSub}
                        </p>
                      ) : null}
                      {activeBlock.key === "faq" && faqEntries.length > 0 ? (
                        <div className="mt-4 space-y-2 border-t border-black/15 pt-3">
                          {faqEntries.map((item) => (
                            <div key={item.key} className="border-b border-black/10 pb-2">
                              <p className="font-jost text-[15px] font-medium">
                                {substituteTokens(item.q, { simPhase, simStatus, simSeats })}
                              </p>
                              <p className="mt-0.5 font-switzer text-[13px] text-black/75">
                                {substituteTokens(item.a, { simPhase, simStatus, simSeats })}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Signed 1-Hour Full-Site Preview Link */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-black/15 bg-[#f8f8f8] p-3">
                    <div>
                      <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                        Shareable 1-Hour Full-Site Preview Link
                      </p>
                      <p className="font-switzer text-[13px] text-black/70">
                        Generates a signed token showing this phase &amp; draft copy on the live public shell.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={generatingPreview}
                      onClick={handleGeneratePreviewLink}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      {generatingPreview ? "Generating…" : "Generate 1h Preview Link"}
                    </button>
                  </div>

                  {previewUrl ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border border-[#6408cd] bg-[#f4ebff] px-3 py-2.5">
                      <code className="max-w-[420px] truncate font-space-mono text-[12px] text-[#6408cd]">
                        {previewUrl}
                      </code>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(previewUrl);
                              setPreviewCopied(true);
                            } catch {
                              /* ignore */
                            }
                          }}
                          className={ADMIN_BTN_OUTLINE}
                        >
                          {previewCopied ? "Copied ✓" : "Copy URL"}
                        </button>
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={ADMIN_BTN_PRIMARY}
                        >
                          Open Preview ↗
                        </a>
                      </div>
                    </div>
                  ) : null}
                </div>
              </Card>

              {/* Diff & Publish + Schedule Publish */}
              <Card title="Publish & Schedule" kicker="Atomic Live Release">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-space-mono text-[12px] text-black/75">
                      {hasHardBlocker
                        ? "Resolve all red linter blockers before publishing or scheduling."
                        : hasUnpublishedDraft
                          ? "Draft differs from published copy."
                          : "Draft matches currently live copy."}
                    </span>
                    {canPublish ? (
                      <button
                        type="button"
                        disabled={hasHardBlocker}
                        onClick={() => setShowDiffPublish((s) => !s)}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        {showDiffPublish ? "Hide Diff & Publish" : "Diff & Publish"}
                      </button>
                    ) : null}
                  </div>

                  {showDiffPublish ? (
                    <div className="space-y-3 border-2 border-[#6408cd] bg-[#f4ebff]/50 p-4">
                      <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                        Compare Published vs Draft
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="border border-black/20 bg-white p-3">
                          <p className="font-space-mono text-[11px] uppercase text-black/60">
                            Currently Live (v{activeBlock.version})
                          </p>
                          <p className="mt-1 font-switzer text-[13px]">{activeBlock.publishedValue}</p>
                        </div>
                        <div className="border border-[#6408cd] bg-white p-3">
                          <p className="font-space-mono text-[11px] uppercase text-[#6408cd]">
                            New Draft (v{activeBlock.version + 1})
                          </p>
                          <p className="mt-1 font-switzer text-[13px]">{draftMain}</p>
                        </div>
                      </div>
                      <label className="block">
                        <span className="font-space-mono text-[12px] uppercase text-black/75">
                          One-line change note (required)
                        </span>
                        <input
                          type="text"
                          value={publishNote}
                          onChange={(e) => setPublishNote(e.target.value)}
                          placeholder="e.g., Tightened waitlist hero copy and removed exclamation mark"
                          className={`${ADMIN_INPUT} mt-1`}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={publishing || !publishNote.trim() || hasHardBlocker}
                        onClick={confirmPublish}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        {publishing
                          ? "Publishing…"
                          : `Confirm & Publish Live (v${activeBlock.version + 1})`}
                      </button>
                    </div>
                  ) : null}

                  {/* Schedule Publish Row */}
                  {canPublish ? (
                    <div className="space-y-2 border-t border-black/15 pt-3">
                      <p className="font-space-mono text-[12px] font-bold uppercase text-black/80">
                        Schedule Future Publish
                      </p>
                      {activeBlock.scheduledAt ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#6408cd]/40 bg-[#f4ebff] px-3 py-2">
                          <span className="font-space-mono text-[12px] text-[#6408cd]">
                            Scheduled for: {formatMultiTzTimestamp(activeBlock.scheduledAt)} (by{" "}
                            {activeBlock.scheduledBy || "admin"})
                          </span>
                          <button
                            type="button"
                            disabled={scheduling}
                            onClick={() => handleSchedule(true)}
                            className={ADMIN_BTN_OUTLINE}
                          >
                            Cancel Schedule
                          </button>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="min-w-[220px] flex-1">
                          <span className="font-space-mono text-[11px] uppercase text-black/65">
                            Target date &amp; time (&gt;= 5m ahead)
                          </span>
                          <input
                            type="datetime-local"
                            value={scheduleInput}
                            onChange={(e) => setScheduleInput(e.target.value)}
                            className={`${ADMIN_INPUT} mt-1`}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={scheduling || hasHardBlocker || !scheduleInput}
                          onClick={() => handleSchedule(false)}
                          className={ADMIN_BTN_OUTLINE}
                        >
                          {scheduling ? "Scheduling…" : "Schedule Publish"}
                        </button>
                      </div>
                      {scheduleInput ? (
                        <p className="font-space-mono text-[11px] text-black/60">
                          {formatMultiTzTimestamp(new Date(scheduleInput).toISOString())}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Card>

              {/* Version History & Expandable Diff Restore */}
              <Card title="Version History" kicker="Inspect Diff & Restore to Draft">
                {blockVersions.length === 0 ? (
                  <p className="font-switzer text-[14px] text-black/65">
                    Publish a change to create version history entries.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {blockVersions.map((ver) => {
                      const isExpanded = expandedVersionId === ver.id;
                      return (
                        <div key={ver.id} className="border border-black/15">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <p className="font-space-mono text-[12px] font-bold">
                                v{ver.version} · {ver.changeNote}
                              </p>
                              <p className="font-space-mono text-[11px] text-black/60">
                                {ver.publishedBy} · {formatWatTimestamp(ver.createdAt)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedVersionId(isExpanded ? null : ver.id)
                                }
                                className={ADMIN_BTN_OUTLINE}
                              >
                                {isExpanded ? "Hide Diff" : "View Diff"}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await admin.restoreContentVersion(activeBlock.key, ver);
                                  if (ok) {
                                    setDraftMain(ver.snapshot);
                                    if (ver.variantsSnapshot) {
                                      setDraftVariants({ ...ver.variantsSnapshot });
                                    }
                                    setDirty(false);
                                  }
                                }}
                                className={ADMIN_BTN_PRIMARY}
                              >
                                Restore to Draft
                              </button>
                            </div>
                          </div>
                          {isExpanded ? (
                            <div className="grid gap-3 border-t border-black/15 bg-[#fafafa] p-3 sm:grid-cols-2">
                              <div className="border border-black/15 bg-white p-2.5">
                                <p className="font-space-mono text-[11px] uppercase text-black/60">
                                  Snapshot v{ver.version}
                                </p>
                                <p className="mt-1 font-switzer text-[13px]">{ver.snapshot}</p>
                              </div>
                              <div className="border border-black/15 bg-white p-2.5">
                                <p className="font-space-mono text-[11px] uppercase text-black/60">
                                  Current Draft
                                </p>
                                <p className="mt-1 font-switzer text-[13px]">{draftMain}</p>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
