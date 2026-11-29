import { useEffect, useMemo, useState } from "react";
import {
  findBracketPlaceholders,
  findUnknownPlaceholders,
  hasWaitlistPriceLeak,
  can,
  formatWatTimestamp,
} from "../rbac";
import { useAdminConsole } from "../store";
import type { ContentBlockRecord } from "../types";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
} from "../components/AdminUi";

export function ContentCmsScreen() {
  const admin = useAdminConsole();
  const { contentBlocks, contentVersions, role } = admin;
  const [selectedKey, setSelectedKey] = useState(contentBlocks[0]?.key || "hero_waitlist");
  const activeBlock = useMemo(
    () => contentBlocks.find((b) => b.key === selectedKey) || contentBlocks[0],
    [contentBlocks, selectedKey],
  );

  const [draftMain, setDraftMain] = useState("");
  const [draftVariants, setDraftVariants] = useState<Record<string, string>>({});
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [publishNote, setPublishNote] = useState("");
  const [showDiffPublish, setShowDiffPublish] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!activeBlock) return;
    setDraftMain(activeBlock.draftValue);
    setDraftVariants({ ...(activeBlock.draftVariants || {}) });
    setDirty(false);
  }, [activeBlock]);

  if (!activeBlock) return null;

  const canPublish = can(role, "content_publish");
  const allowed = activeBlock.allowedPlaceholders || [];
  const allTexts = [draftMain, ...Object.values(draftVariants)];

  const bracketErrors = allTexts.flatMap((t) => findBracketPlaceholders(t));
  const unknownPlaceholderErrors = allTexts.flatMap((t) => findUnknownPlaceholders(t, allowed));
  const waitlistPriceError =
    hasWaitlistPriceLeak(activeBlock.section, activeBlock.key, draftMain) ||
    Object.entries(draftVariants).some(([k, v]) =>
      hasWaitlistPriceLeak(activeBlock.section, `${activeBlock.key}_${k}`, v),
    );

  const hasHardBlocker =
    bracketErrors.length > 0 || unknownPlaceholderErrors.length > 0 || waitlistPriceError;

  const overCharLimit = Boolean(
    activeBlock.charLimit && draftMain.length > activeBlock.charLimit,
  );

  const blockVersions = contentVersions.filter((v) => v.blockKey === activeBlock.key);

  async function saveDraft() {
    await admin.saveContentDraft({
      ...activeBlock,
      draftValue: draftMain,
      draftVariants,
    });
    setDirty(false);
  }

  async function confirmPublish() {
    if (hasHardBlocker || !publishNote.trim()) return;
    const ok = await admin.publishContentBlock(
      {
        ...activeBlock,
        draftValue: draftMain,
        draftVariants,
      },
      publishNote.trim(),
    );
    if (ok) {
      setShowDiffPublish(false);
      setPublishNote("");
      setDirty(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Console // Content CMS"
        title="Live Copy, Variants & Versioning"
        subtitle="Blocks waitlist price leaks, unreplaced [BRACKETS], and unknown {placeholders} before publish."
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

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Left Key List */}
        <Card title="Content Keys" kicker="11 Sections" className="h-fit">
          <div className="space-y-1.5">
            {contentBlocks.map((blk) => {
              const hasUnpublishedDraft =
                blk.draftValue !== blk.publishedValue ||
                JSON.stringify(blk.draftVariants || {}) !== JSON.stringify(blk.publishedVariants || {});
              return (
                <button
                  key={blk.key}
                  type="button"
                  onClick={() => {
                    if (dirty && !window.confirm("Discard unsaved edits in current block?")) return;
                    setSelectedKey(blk.key);
                  }}
                  className={`flex w-full items-center justify-between border px-3 py-2 text-left font-space-mono text-[12px] ${
                    blk.key === selectedKey
                      ? "border-[#6408cd] bg-[#f4ebff] font-bold text-[#6408cd]"
                      : "border-black/15 bg-white text-black hover:bg-[#f6f6f6]"
                  }`}
                >
                  <span className="truncate">{blk.key}</span>
                  {hasUnpublishedDraft ? <StatusPill tone="amber">Draft</StatusPill> : null}
                </button>
              );
            })}
          </div>
        </Card>

        {/* Right Editor & Preview */}
        <div className="space-y-4">
          <Card
            title={activeBlock.label}
            kicker={`Section: ${activeBlock.section} · v${activeBlock.version}`}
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
              {/* Main Draft Field */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-space-mono text-[12px] font-bold uppercase text-black/75">
                    Primary Headline / Copy
                  </label>
                  <span
                    className={`font-space-mono text-[12px] ${
                      overCharLimit ? "font-bold text-amber-700" : "text-black/60"
                    }`}
                  >
                    {draftMain.length} / {activeBlock.charLimit || 200} chars
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={draftMain}
                  onChange={(e) => {
                    setDraftMain(e.target.value);
                    setDirty(true);
                  }}
                  className={`${ADMIN_INPUT} mt-1`}
                />
              </div>

              {/* Allowed Placeholders Insert Bar */}
              {allowed.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 bg-[#f8f8f8] px-3 py-2">
                  <span className="font-space-mono text-[12px] uppercase text-black/65">
                    Insert placeholder:
                  </span>
                  {allowed.map((ph) => (
                    <button
                      key={ph}
                      type="button"
                      onClick={() => {
                        setDraftMain((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${ph}`);
                        setDirty(true);
                      }}
                      className="border border-[#6408cd]/40 bg-white px-2 py-0.5 font-space-mono text-[12px] text-[#6408cd] hover:bg-[#f4ebff]"
                    >
                      {ph}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Phase/Status Variants */}
              {Object.keys(draftVariants).length > 0 ? (
                <div className="space-y-3 border-t border-black/15 pt-3">
                  <p className="font-space-mono text-[12px] font-bold uppercase text-black/70">
                    Sub-Copy & Phase/Status Variants
                  </p>
                  {Object.entries(draftVariants).map(([vKey, vVal]) => (
                    <label key={vKey} className="block">
                      <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                        {vKey}
                      </span>
                      <textarea
                        rows={2}
                        value={vVal}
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

              {/* Linters & Hard Blockers */}
              {hasHardBlocker ? (
                <div className="border-2 border-red-600 bg-red-50 p-3 font-space-mono text-[12px] text-red-900">
                  <p className="font-bold uppercase">Publish Blocked — Fix Lint Issues:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {waitlistPriceError ? (
                      <li>Waitlist copy cannot contain currency symbols or ticket prices (₦ / NGN / 2,500).</li>
                    ) : null}
                    {bracketErrors.length > 0 ? (
                      <li>Unreplaced [BRACKET] placeholders found: {bracketErrors.join(", ")}</li>
                    ) : null}
                    {unknownPlaceholderErrors.length > 0 ? (
                      <li>
                        Unknown placeholder tokens: {unknownPlaceholderErrors.join(", ")} (Allowed:{" "}
                        {allowed.join(", ") || "none"})
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null}

              {/* Live Preview Box */}
              <div className="border border-black/25 bg-[#121212] p-4 text-white">
                <p className="font-space-mono text-[12px] uppercase text-[#e2ff51]">
                  Live {previewDevice} preview
                </p>
                <div
                  className={`mt-2 bg-white p-4 text-black ${
                    previewDevice === "mobile" ? "mx-auto max-w-[345px]" : "w-full"
                  }`}
                >
                  <p className="font-jost text-[22px] leading-tight font-medium">
                    {draftMain
                      .replace("{tier}", "Standard")
                      .replace("{total}", "325")
                      .replace("{sessionTitle}", "AI in Concept Design")
                      .replace("{email}", "adaeze@studio.ng")}
                  </p>
                  {draftVariants.sub || draftVariants.new_sub || draftVariants.body ? (
                    <p className="mt-2 font-switzer text-[14px] text-black/80">
                      {draftVariants.sub || draftVariants.new_sub || draftVariants.body}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/15 pt-3">
                <span className="font-space-mono text-[12px] text-black/65">
                  {dirty ? "Unsaved changes in draft" : `Last note: ${activeBlock.lastChangeNote || "—"}`}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={saveDraft} className={ADMIN_BTN_OUTLINE}>
                    Save Draft
                  </button>
                  {canPublish ? (
                    <button
                      type="button"
                      disabled={hasHardBlocker}
                      onClick={() => setShowDiffPublish((s) => !s)}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      Diff & Publish
                    </button>
                  ) : null}
                </div>
              </div>

              {showDiffPublish ? (
                <div className="space-y-3 border-2 border-[#6408cd] bg-[#f4ebff]/50 p-4">
                  <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                    Compare Published vs Draft
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="border border-black/20 bg-white p-2.5">
                      <p className="font-space-mono text-[11px] uppercase text-black/60">
                        Currently Live
                      </p>
                      <p className="mt-1 font-switzer text-[13px]">{activeBlock.publishedValue}</p>
                    </div>
                    <div className="border border-[#6408cd] bg-white p-2.5">
                      <p className="font-space-mono text-[11px] uppercase text-[#6408cd]">
                        New Draft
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
                      placeholder="e.g., Clarified early-bird copy before registration opens"
                      className={`${ADMIN_INPUT} mt-1`}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!publishNote.trim()}
                    onClick={confirmPublish}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    Confirm & Publish Live (v{activeBlock.version + 1})
                  </button>
                </div>
              ) : null}
            </div>
          </Card>

          {/* Version History & Restore */}
          <Card title="Version History" kicker="Restore Previous Snapshot">
            {blockVersions.length === 0 ? (
              <p className="font-switzer text-[14px] text-black/65">
                Publish a change to create version history entries.
              </p>
            ) : (
              <div className="space-y-2">
                {blockVersions.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-black/15 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-space-mono text-[12px] font-bold">
                        v{ver.version} · {ver.changeNote}
                      </p>
                      <p className="font-space-mono text-[11px] text-black/60">
                        {ver.publishedBy} · {formatWatTimestamp(ver.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => admin.restoreContentVersion(activeBlock.key, ver)}
                      className={ADMIN_BTN_OUTLINE}
                    >
                      Restore to Draft
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
