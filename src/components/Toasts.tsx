import { useSummit } from "../store";

export function Toasts() {
  const { toasts, dismissToast } = useSummit();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-4 z-[60] flex w-[calc(100%-2rem)] max-w-[360px] flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-start gap-3 rounded-[4px] border border-[#383838] bg-white px-4 py-3 shadow-[0_10px_40px_rgba(0,0,0,0.12)]"
        >
          <span
            className={`mt-[6px] inline-block size-[6px] shrink-0 rounded-full ${
              toast.tone === "error"
                ? "bg-[#6408cd]"
                : toast.tone === "success"
                  ? "bg-[#e2ff51] ring-1 ring-black/20"
                  : "bg-black/30"
            }`}
          />
          <p className="flex-1 font-switzer text-[13px] leading-[1.4] tracking-[-0.26px] text-black">
            {toast.text}
          </p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss message"
            className="mt-[-2px] font-space-grotesk text-[12px] text-black/40 transition-colors hover:text-black"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
