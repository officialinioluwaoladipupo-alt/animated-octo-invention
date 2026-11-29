import { DATES } from "../config";
import { AFTER_SUMMIT, BUILD_DAY_ITEMS, SUMMIT_SESSIONS } from "../data/programme";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { ArrowUpRight } from "./Icon";
import { BlackCta, Display, SectionLabel } from "./ui";

export function Programme() {
  const { topicsReleased, attendee, phase } = useSummit();
  const { run } = useFlow();

  return (
    <section
      id="sessions"
      className="px-4 pt-[32px] pb-[56px] md:px-8 lg:px-[30px] lg:pt-[64px] lg:pb-[88px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>02 / Programme</SectionLabel>
        <Display className="max-w-[18ch]">
          <span className="block">One warm-up.</span>
          <span className="block">Two summit days.</span>
          <span className="block">Workshops after.</span>
        </Display>
      </div>

      {/* Build Day */}
      <div className="mt-12 border border-[#383838] lg:mt-20">
        <div className="flex flex-col gap-2 border-b border-[#383838] bg-[#f6f6f6] px-4 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-baseline gap-3">
            <span className="font-space-mono text-[11px] uppercase tracking-[-0.3px] text-[#6408cd]">
              Warm-up
            </span>
            <h3 className="font-jost text-[24px] leading-none font-normal tracking-[-0.6px]">
              Build Day
            </h3>
          </div>
          <p className="font-space-mono text-[10px] uppercase tracking-[-0.25px] text-black/55">
            {DATES.buildDay} · 2 hours · single track
          </p>
        </div>
        <ul>
          {BUILD_DAY_ITEMS.map((item) => (
            <li
              key={item.code}
              className="grid gap-2 border-b border-black/10 px-4 py-5 last:border-b-0 sm:grid-cols-[190px_1fr] sm:gap-8 lg:px-8 lg:py-6"
            >
              <span className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-[#6408cd]">
                {item.code}
              </span>
              <div>
                <h4 className="font-jost text-[21px] leading-[1.25] font-normal tracking-[-0.5px]">
                  {item.title}
                </h4>
                <p className="mt-1.5 max-w-[62ch] font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/70">
                  {item.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Main summit */}
      <div className="mt-12 flex flex-col gap-2 border-b border-black pb-3 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="flex items-baseline gap-3">
          <span className="font-space-mono text-[11px] uppercase tracking-[-0.3px] text-[#6408cd]">
            Main summit
          </span>
          <p className="font-space-mono text-[10px] uppercase tracking-[-0.25px] text-black/45">
            6 sessions
          </p>
        </div>
        <p className="font-space-mono text-[10px] uppercase tracking-[-0.25px] text-black/55">
          {DATES.summit}
        </p>
      </div>

      {topicsReleased ? (
        <div className="mt-6 grid gap-px bg-black/15 sm:grid-cols-2 lg:grid-cols-3">
          {SUMMIT_SESSIONS.map((session, index) => (
            <article key={session.n} className="flex flex-col bg-white p-5 lg:p-6">
              <div className="flex items-baseline justify-between font-space-mono text-[10px] uppercase tracking-[-0.2px]">
                <span className="text-black/45">Session {session.n}</span>
                {phase === "after" ? (
                  <button
                    type="button"
                    onClick={() => run({ label: "", kind: "vault" })}
                    className="text-[#6408cd] underline underline-offset-4"
                  >
                    Replay →
                  </button>
                ) : (
                  <span className="text-[#6408cd]">
                    {phase === "live"
                      ? index === 0
                        ? "Now playing"
                        : "Up next"
                      : "Confirmed"}
                  </span>
                )}
              </div>
              <h3 className="mt-4 font-jost text-[23px] leading-[1.2] font-normal tracking-[-0.5px]">
                {session.title}
              </h3>
              <p className="mt-2 flex-1 font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/70">
                {session.body}
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {session.stack.map((tool) => (
                  <span
                    key={tool}
                    className="border border-black/20 px-2 py-[3px] font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/60"
                  >
                    {tool}
                  </span>
                ))}
              </div>
              {session.partner ? (
                <p className="mt-3 font-space-mono text-[9px] uppercase tracking-[-0.18px] text-[#6408cd]">
                  [Session partner: {session.partner}]
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-6">
          <div className="grid gap-px bg-black/15 sm:grid-cols-2 lg:grid-cols-3">
            {SUMMIT_SESSIONS.map((session) => (
              <div key={session.n} className="bg-white p-5 lg:p-6">
                <div className="flex items-baseline justify-between font-space-mono text-[10px] uppercase tracking-[-0.2px]">
                  <span className="text-black/45">Session {session.n}</span>
                  <span className="text-black/25">Locked</span>
                </div>
                <p className="mt-8 max-w-[26ch] font-space-mono text-[10px] uppercase leading-[1.5] tracking-[-0.2px] text-black/40">
                  [Locked — revealing to waitlist first]
                </p>
              </div>
            ))}
          </div>
          {attendee.status === "unregistered" ? (
            <div className="mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-space-mono text-[10px] uppercase tracking-[-0.25px] text-black/45">
                Titles and descriptions unlock to the priority list first.
              </p>
              <BlackCta onClick={() => run({ label: "", kind: "waitlist" })}>
                JOIN THE LIST
              </BlackCta>
            </div>
          ) : null}
        </div>
      )}

      {/* After the summit */}
      <div className="mt-14 bg-[#f4ebff] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-baseline gap-3 border-b border-black/15 pb-3">
          <span className="font-space-mono text-[11px] uppercase tracking-[-0.3px] text-[#6408cd]">
            After
          </span>
          <h3 className="font-jost text-[24px] leading-none font-normal tracking-[-0.6px]">
            After the summit
          </h3>
        </div>
        <div className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {AFTER_SUMMIT.map((item) => (
            <div key={item.label} className="border-b border-black/10 pb-3">
              <p className="font-switzer text-[15px] tracking-[-0.3px] text-black">
                {item.label}
              </p>
              <p className="mt-0.5 font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/45">
                {item.note}
              </p>
            </div>
          ))}
        </div>
        <a
          href="#passes"
          className="mt-6 inline-flex items-center gap-1 font-jost text-[20px] leading-none tracking-[-0.5px] transition-opacity hover:opacity-60"
        >
          See what each pass unlocks
          <ArrowUpRight className="size-5" />
        </a>
      </div>
    </section>
  );
}
