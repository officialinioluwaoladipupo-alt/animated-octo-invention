import { useState } from "react";
import { PHASES, SEAT_CAPS } from "../config";
import { useSummit } from "../store";

function Num({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="font-space-mono text-[8px] uppercase tracking-[-0.16px] text-black/45">
        {label}
      </span>
      <input
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(Number.isFinite(next) ? Math.max(0, Math.min(max, next)) : 0);
        }}
        className="mt-1 w-full border border-[#383838] bg-white px-2 py-1.5 font-space-mono text-[11px] tabular-nums text-black outline-none focus:border-[#6408cd]"
      />
    </label>
  );
}

function Flag({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-space-mono text-[8px] uppercase tracking-[-0.14px] text-black/45">
        {label}
      </span>
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={`border px-2 py-1 font-space-mono text-[8px] uppercase tracking-[-0.16px] transition-colors ${
          value
            ? "border-[#6408cd] bg-[#f4ebff] text-[#6408cd]"
            : "border-[#383838] text-black/45 hover:text-black"
        }`}
      >
        {value ? "On" : "Off"}
      </button>
    </div>
  );
}

export function PreviewPanel() {
  const store = useSummit();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-[4px] border border-[#383838] bg-white px-3 py-2 font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/60 shadow-[0_10px_40px_rgba(0,0,0,0.12)] transition-colors hover:text-black"
        >
          <span className="inline-block size-[5px] rounded-full bg-[#6408cd]" />
          Preview · {store.phase}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 max-h-[85vh] w-[calc(100vw-2rem)] max-w-[300px] overflow-y-auto rounded-[4px] border border-[#383838] bg-white p-4 shadow-[0_20px_60px_rgba(0,0,0,0.18)]">
      <div className="flex items-center justify-between">
        <p className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-[#6408cd]">
          Preview controls
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close preview controls"
          className="font-space-grotesk text-[12px] text-black/40 transition-colors hover:text-black"
        >
          ✕
        </button>
      </div>
      <p className="mt-1 font-space-mono text-[8px] uppercase leading-[1.5] tracking-[-0.12px] text-black/35">
        Demo only. Drives sitePhase, release flags and seat caps.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-1.5">
        {PHASES.map((phase) => (
          <button
            key={phase.id}
            type="button"
            onClick={() => store.setPhase(phase.id)}
            className={`border px-2 py-2 text-left font-space-mono text-[8px] uppercase leading-tight tracking-[-0.12px] transition-colors ${
              store.phase === phase.id
                ? "border-[#6408cd] bg-[#f4ebff] text-[#6408cd]"
                : "border-[#383838] text-black/45 hover:text-black"
            }`}
          >
            <span className="block opacity-60">Phase {phase.index}</span>
            {phase.name}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-2 border-t border-black/10 pt-3">
        <Flag
          label="Topics released"
          value={store.topicsReleased}
          onChange={store.setTopicsReleased}
        />
        <Flag
          label="Speakers released"
          value={store.speakersReleased}
          onChange={store.setSpeakersReleased}
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-1.5 border-t border-black/10 pt-3">
        <Num
          label="Free"
          value={store.freeSeatsRemaining}
          max={SEAT_CAPS.free}
          onChange={(value) => store.setSeats({ free: value })}
        />
        <Num
          label="Std EB"
          value={store.standardEbRemaining}
          max={SEAT_CAPS.standard}
          onChange={(value) => store.setSeats({ standardEb: value })}
        />
        <Num
          label="Pro EB"
          value={store.proEbRemaining}
          max={SEAT_CAPS.pro}
          onChange={(value) => store.setSeats({ proEb: value })}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => store.setSeats({ free: 0 })}
          className="border border-[#383838] px-2 py-2 font-space-mono text-[8px] uppercase tracking-[-0.12px] text-black/50 transition-colors hover:text-black"
        >
          Sell out free
        </button>
        <button
          type="button"
          onClick={store.reset}
          className="border border-[#383838] px-2 py-2 font-space-mono text-[8px] uppercase tracking-[-0.12px] text-black/50 transition-colors hover:text-black"
        >
          Reset demo
        </button>
      </div>

      <div className="mt-4 border-t border-black/10 pt-3 font-space-mono text-[8px] uppercase leading-[1.6] tracking-[-0.12px] text-black/45">
        <p>
          User · <span className="text-black">{store.attendee.status}</span>
        </p>
        {store.attendee.email ? (
          <p className="mt-1 truncate normal-case tracking-normal text-black/40">
            {store.attendee.email}
          </p>
        ) : null}
        <p className="mt-1">
          Total seats · <span className="text-black">{store.totalSeats}</span>
        </p>
      </div>
    </div>
  );
}
