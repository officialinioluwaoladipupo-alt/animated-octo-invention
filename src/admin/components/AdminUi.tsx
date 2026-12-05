import { useEffect, useState, type ReactNode } from "react";

export const ADMIN_INPUT =
  "w-full rounded-md border border-black/15 bg-white px-3 py-2 font-switzer text-[14px] text-black placeholder:text-black/40 outline-none transition-colors focus:border-[#6408cd] focus:ring-2 focus:ring-[#6408cd]/15";

export const ADMIN_TEXTAREA =
  "w-full rounded-md border border-black/15 bg-white px-3 py-2 font-switzer text-[14px] text-black placeholder:text-black/40 outline-none transition-colors focus:border-[#6408cd] focus:ring-2 focus:ring-[#6408cd]/15";

export const ADMIN_BTN_PRIMARY =
  "cursor-pointer whitespace-nowrap shrink-0 rounded-md bg-[#121212] px-4 py-2 font-space-grotesk text-[13px] font-semibold tracking-tight text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white disabled:cursor-not-allowed disabled:opacity-45";

export const ADMIN_BTN_OUTLINE =
  "cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-black/15 bg-white px-3.5 py-2 font-space-grotesk text-[13px] font-semibold tracking-tight text-black transition-colors hover:border-black/35 hover:bg-black/[0.03] disabled:cursor-not-allowed disabled:opacity-45";

export const ADMIN_BTN_DANGER =
  "cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-red-700 bg-red-600 px-4 py-2 font-space-grotesk text-[13px] font-semibold tracking-tight text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45";

export function SectionHeader({
  kicker,
  title,
  subtitle,
  actions,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const cleanKicker = kicker.replace(/^\/\/\s*/, "").replace(/\s*\/\/\s*/g, " · ");
  return (
    <div className="flex flex-col justify-between gap-4 border-b border-black/10 pb-5 sm:flex-row sm:items-end">
      <div>
        <p className="font-space-grotesk text-[12px] font-semibold text-[#6408cd]">{cleanKicker}</p>
        <h1 className="mt-1 font-jost text-[26px] leading-tight font-medium tracking-[-0.5px] text-black sm:text-[32px]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 max-w-[68ch] font-switzer text-[14px] leading-relaxed text-black/65">
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: "green" | "amber" | "red" | "purple" | "neutral";
  children: ReactNode;
}) {
  const cls =
    tone === "green"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : tone === "red"
          ? "border-red-200 bg-red-50 text-red-800"
          : tone === "purple"
            ? "border-[#6408cd]/20 bg-[#f4ebff] text-[#6408cd]"
            : "border-black/10 bg-[#f6f6f6] text-black/70";

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 font-switzer text-[12px] font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

export function Card({
  title,
  kicker,
  right,
  children,
  className = "",
  collapsible = false,
  defaultOpen = true,
}: {
  title?: string;
  kicker?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`rounded-lg border border-black/10 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6 ${className}`}
    >
      {(title || kicker || right) && (
        <div
          className={`flex flex-wrap items-start justify-between gap-3 ${
            open ? "mb-4 border-b border-black/8 pb-3" : ""
          }`}
        >
          <div className="min-w-0">
            {kicker ? (
              <p className="font-switzer text-[12px] font-medium text-black/50">{kicker}</p>
            ) : null}
            {title ? (
              <h2 className="font-space-grotesk text-[16px] font-semibold tracking-tight text-black">
                {title}
              </h2>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {right}
            {collapsible ? (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="cursor-pointer rounded-md border border-black/10 px-2.5 py-1 font-switzer text-[12px] font-medium text-black/70 hover:bg-black/5"
              >
                {open ? "Hide" : "Show"}
              </button>
            ) : null}
          </div>
        </div>
      )}
      {open ? children : null}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-black/20 bg-[#fafafa] px-5 py-8 text-center">
      <p className="font-space-grotesk text-[15px] font-semibold text-black">{title}</p>
      <p className="mx-auto mt-1 max-w-[46ch] font-switzer text-[14px] text-black/65">{body}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  right,
}: {
  tabs: { id: T; label: string; count?: number | string }[];
  active: T;
  onChange: (id: T) => void;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/10 bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
      <div className="flex flex-wrap gap-1">
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange(t.id)}
              className={`cursor-pointer rounded-md px-3.5 py-2 font-space-grotesk text-[13px] font-semibold transition-colors ${
                isActive
                  ? "bg-[#121212] text-[#e2ff51]"
                  : "text-black/70 hover:bg-black/5 hover:text-black"
              }`}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  className={`ml-1.5 font-space-mono text-[11px] ${
                    isActive ? "text-[#e2ff51]/85" : "text-black/45"
                  }`}
                >
                  {t.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2 pr-1">{right}</div> : null}
    </div>
  );
}

export function SummaryStrip({
  items,
}: {
  items: {
    label: string;
    value: ReactNode;
    sub?: string;
    tone?: "default" | "purple" | "green" | "amber" | "red";
  }[];
}) {
  const colsClass =
    items.length <= 2
      ? "sm:grid-cols-2"
      : items.length === 3
        ? "sm:grid-cols-3"
        : items.length === 5
          ? "sm:grid-cols-2 lg:grid-cols-5"
          : items.length >= 6
            ? "sm:grid-cols-3 lg:grid-cols-6"
            : "sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div
      className={`grid grid-cols-2 divide-y divide-black/10 rounded-lg border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.02)] sm:divide-x sm:divide-y-0 ${colsClass}`}
    >
      {items.map((item) => {
        const valColor =
          item.tone === "purple"
            ? "text-[#6408cd]"
            : item.tone === "green"
              ? "text-emerald-700"
              : item.tone === "amber"
                ? "text-amber-700"
                : item.tone === "red"
                  ? "text-red-700"
                  : "text-black";
        return (
          <div key={item.label} className="p-4">
            <p className="font-switzer text-[12px] font-medium text-black/55">{item.label}</p>
            <div className={`mt-1 font-jost text-[26px] leading-tight font-medium ${valColor}`}>
              {item.value}
            </div>
            {item.sub ? (
              <p className="mt-0.5 font-switzer text-[12px] text-black/50">{item.sub}</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export interface ConfirmSpec {
  level: 2 | 3;
  title: string;
  summary: string;
  details?: ReactNode;
  confirmLabel?: string;
  typedWord?: string;
  requireReason?: boolean;
  minReasonLength?: number;
  defaultReason?: string;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function ConfirmModal({
  spec,
  onClose,
}: {
  spec: ConfirmSpec | null;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState(spec?.defaultReason || "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTyped("");
    setReason(spec?.defaultReason || "");
  }, [spec]);

  if (!spec) return null;

  const needsWord = spec.level === 3 && Boolean(spec.typedWord);
  const wordOk = !needsWord || typed.trim() === spec.typedWord;
  const minLen = spec.minReasonLength ?? 3;
  const reasonOk = !spec.requireReason || reason.trim().length >= minLen;

  async function submit() {
    if (!spec || !wordOk || !reasonOk) return;
    setBusy(true);
    try {
      await spec.onConfirm(reason.trim() || spec.summary);
      setTyped("");
      setReason("");
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[520px] overflow-hidden rounded-xl border border-black/15 bg-white shadow-xl">
        <div
          className={`flex items-center justify-between border-b border-black/10 px-5 py-3 ${
            spec.level === 3 ? "bg-red-50" : "bg-[#f4ebff]"
          }`}
        >
          <span
            className={`font-space-grotesk text-[12px] font-semibold ${
              spec.level === 3 ? "text-red-800" : "text-[#6408cd]"
            }`}
          >
            Level {spec.level} Confirmation Required
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation"
            className="cursor-pointer font-space-mono text-[14px] text-black/70 hover:text-black"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 p-5">
          <h3 className="font-jost text-[22px] font-medium leading-snug text-black">{spec.title}</h3>
          <p className="font-switzer text-[14px] leading-relaxed text-black/80">{spec.summary}</p>

          {spec.details ? (
            <div className="border border-black/15 bg-[#f8f8f8] p-3 text-[13px]">{spec.details}</div>
          ) : null}

          {spec.requireReason ? (
            <label className="block">
              <div className="flex items-center justify-between">
                <span className="font-space-mono text-[12px] uppercase text-black/75">
                  Audit reason (min {minLen} chars)
                </span>
                <span
                  className={`font-space-mono text-[12px] ${
                    reasonOk ? "text-emerald-800" : "text-black/60"
                  }`}
                >
                  {reason.trim().length} / {minLen}+
                </span>
              </div>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="State clearly why this change is happening..."
                className={`${ADMIN_INPUT} mt-1`}
              />
            </label>
          ) : null}

          {needsWord ? (
            <label className="block">
              <span className="font-space-mono text-[12px] font-bold uppercase text-red-800">
                Type <code>{spec.typedWord}</code> to confirm
              </span>
              <input
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={spec.typedWord}
                className={`${ADMIN_INPUT} mt-1 border-red-600`}
              />
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={ADMIN_BTN_OUTLINE} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={busy || !wordOk || !reasonOk}
              className={spec.level === 3 ? ADMIN_BTN_DANGER : ADMIN_BTN_PRIMARY}
            >
              {busy ? "Applying…" : spec.confirmLabel || "Confirm"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function UndoToast({
  message,
  secondsLeft,
  onUndo,
  onDismiss,
}: {
  message: string;
  secondsLeft: number;
  onUndo: () => Promise<void> | void;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed right-4 bottom-20 z-[65] flex max-w-[420px] items-center justify-between gap-3 rounded-lg border border-black/20 bg-[#121212] px-4 py-3 text-white shadow-xl lg:bottom-5">
      <div>
        <p className="font-space-grotesk text-[13px] font-bold text-[#e2ff51]">{message}</p>
        <p className="font-space-mono text-[12px] text-white/70">Undo window: {secondsLeft}s</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onUndo();
            setBusy(false);
          }}
          className="cursor-pointer bg-[#e2ff51] px-3 py-1.5 font-space-mono text-[12px] font-bold uppercase text-black hover:bg-white"
        >
          {busy ? "Undoing…" : "Undo"}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss undo"
          className="cursor-pointer font-space-mono text-[13px] text-white/60 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export function VersionConflictModal({
  entityLabel,
  remoteJson,
  localJson,
  onReload,
  onClose,
}: {
  entityLabel: string;
  remoteJson: string;
  localJson: string;
  onReload: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-[700px] rounded-xl border border-red-300 bg-white p-6 shadow-xl">
        <p className="font-space-mono text-[12px] font-bold uppercase text-red-700">
          Concurrency Conflict Detected
        </p>
        <h3 className="mt-1 font-jost text-[22px] text-black">
          {entityLabel} was updated by another admin.
        </h3>
        <p className="mt-1 font-switzer text-[14px] text-black/75">
          Reload to see their latest changes before overwriting.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="font-space-mono text-[12px] uppercase text-black/60">Remote (Latest)</p>
            <pre className="mt-1 max-h-56 overflow-auto border border-black/20 bg-[#f6f6f6] p-2 font-space-mono text-[12px]">
              {remoteJson}
            </pre>
          </div>
          <div>
            <p className="font-space-mono text-[12px] uppercase text-black/60">Your Draft</p>
            <pre className="mt-1 max-h-56 overflow-auto border border-black/20 bg-[#f4ebff]/50 p-2 font-space-mono text-[12px]">
              {localJson}
            </pre>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={ADMIN_BTN_OUTLINE}>
            Dismiss
          </button>
          <button type="button" onClick={onReload} className={ADMIN_BTN_PRIMARY}>
            Reload latest state
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReauthModal({
  open,
  onReauth,
  onClose,
}: {
  open: boolean;
  onReauth: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-[440px] rounded-xl border border-black/15 bg-white p-6 shadow-xl">
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Security Re-authentication Required
        </p>
        <h3 className="mt-1 font-jost text-[22px] text-black">Verify your Google session</h3>
        <p className="mt-2 font-switzer text-[14px] text-black/80">
          Your last Google sign-in was more than 30 minutes ago. Re-authenticate before running
          high-risk actions (phase transition, kill switch, role change, CSV/GDPR export, deletion).
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={ADMIN_BTN_OUTLINE} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onReauth();
              setBusy(false);
            }}
            className={ADMIN_BTN_PRIMARY}
          >
            {busy ? "Verifying…" : "Re-authenticate with Google"}
          </button>
        </div>
      </div>
    </div>
  );
}
