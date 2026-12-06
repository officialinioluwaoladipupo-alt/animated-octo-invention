import { formatSessionTimes, parseSummitDateRange } from "../config";
import { AFTER_SUMMIT, BUILD_DAY_ITEMS } from "../data/programme";
import { useFlow } from "../flow";
import { useSummit, type SessionDoc } from "../store";
import { ArrowUpRight } from "./Icon";
import { Display, SectionLabel } from "./ui";

export function Programme() {
  const {
    topicsReleased,
    phase,
    sessions,
    liveSessionN,
    buildDayDate,
    summitDate,
    day1DateLabel,
    day2DateLabel,
    isPrimaryAdmin,
    configFlags,
  } = useSummit();
  const { open, run } = useFlow();

  const parsedDates = parseSummitDateRange(summitDate, buildDayDate);

  // v3 rule: Programme shows only when topicsReleased is true
  if (!topicsReleased) return null;

  const visibleSessions = sessions
    .filter((s) => s.isPublished || isPrimaryAdmin)
    .sort((a, b) => a.order - b.order);

  const mainSessions = visibleSessions.filter((s) => s.day !== "Build Day" && s.n !== "BD");
  const hasExplicitDays = mainSessions.some((s) => s.day === "Day 1" || s.day === "Day 2");
  const half = Math.ceil(mainSessions.length / 2);
  const day1 = mainSessions.filter((s, idx) => (hasExplicitDays ? s.day === "Day 1" : idx < half));
  const day2 = mainSessions.filter((s, idx) => (hasExplicitDays ? s.day === "Day 2" : idx >= half));
  const sessionCount = mainSessions.length > 0 ? mainSessions.length : visibleSessions.length;

  const activeIndex = visibleSessions.findIndex((s) => s.n === liveSessionN);

  function liveStatus(session: SessionDoc): "live" | "done" | "upcoming" | null {
    if (phase !== "live") return null;
    if (liveSessionN === "break") {
      return "upcoming";
    }
    if (session.n === liveSessionN) return "live";
    const idx = visibleSessions.findIndex((s) => s.n === session.n);
    if (activeIndex >= 0 && idx < activeIndex) return "done";
    return "upcoming";
  }

  function renderSessionGroup(dayLabel: string, dateLabel: string, list: SessionDoc[]) {
    if (list.length === 0) return null;
    return (
      <div className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-black pb-3">
          <div className="flex items-baseline gap-3">
            <span className="font-space-mono text-[13px] font-bold uppercase tracking-[-0.2px] text-[#6408cd]">
              {dayLabel}
            </span>
            <span className="font-space-mono text-[13px] uppercase text-black/70">
              {dateLabel}
            </span>
          </div>
          <span className="font-space-mono text-[12px] uppercase text-black/65">
            Click any session for full brief
          </span>
        </div>

        <div className="mt-5 grid gap-px bg-black/15 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((session) => {
            const state = liveStatus(session);
            return (
              <article
                key={session.id}
                className={`flex flex-col p-5 transition-colors lg:p-6 ${
                  state === "live" ? "bg-[#f4ebff]" : "bg-white"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 font-space-mono text-[12px] uppercase tracking-[-0.2px]">
                  <span className="text-black/70">Session {session.n}</span>
                  {phase === "after" ? (
                    <button
                      type="button"
                      onClick={() => run({ label: "", kind: "vault" })}
                      className="cursor-pointer font-bold text-[#6408cd] underline underline-offset-4"
                    >
                      Replay →
                    </button>
                  ) : state === "live" ? (
                    <span className="bg-[#6408cd] px-2 py-0.5 font-bold text-white">[LIVE]</span>
                  ) : state === "done" ? (
                    <span className="bg-black/10 px-2 py-0.5 font-bold text-black/75">[DONE]</span>
                  ) : (
                    <span className="text-[#6408cd]">Confirmed</span>
                  )}
                </div>

                <p className="mt-2 font-space-mono text-[12px] text-black/70">
                  {formatSessionTimes(
                    session.startTimeWat,
                    session.endTimeWat,
                    dayLabel === "Day 2" ? parsedDates.day2Utc : parsedDates.day1Utc,
                  )}
                </p>

                <button
                  type="button"
                  onClick={() => open({ kind: "session", sessionId: session.id })}
                  className="mt-3 text-left font-jost text-[23px] leading-[1.2] font-normal tracking-[-0.5px] text-black transition-colors hover:text-[#6408cd]"
                >
                  {session.title}
                </button>

                <p className="mt-2 flex-1 font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/75">
                  {session.body}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  {session.stack.map((tool) => (
                    <span
                      key={tool}
                      className="border border-black/20 px-2.5 py-1 font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/80"
                    >
                      {tool}
                    </span>
                  ))}
                </div>

                {session.partner ? (
                  <p className="mt-3 font-space-mono text-[12px] font-bold uppercase tracking-[-0.15px] text-[#6408cd]">
                    [SESSION PARTNER: {session.partner}]
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => open({ kind: "session", sessionId: session.id })}
                  className="mt-4 w-fit font-space-mono text-[12px] uppercase text-black/80 underline underline-offset-4 hover:text-[#6408cd]"
                >
                  Session details →
                </button>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section
      id="programme"
      className="px-4 pt-[32px] pb-[56px] md:px-8 lg:px-[30px] lg:pt-[64px] lg:pb-[88px]"
    >
      <div id="sessions" className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>02 // PROGRAMME</SectionLabel>
        <Display className="max-w-[20ch]">
          Two days. {sessionCount} {sessionCount === 1 ? "session" : "sessions"}. One warm-up.
        </Display>
      </div>

      {/* Build Day */}
      <div id="build-day" className="mt-12 border border-[#383838] lg:mt-16">
        <div className="flex flex-col gap-2 border-b border-[#383838] bg-[#f6f6f6] px-4 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-baseline gap-3">
            <span className="font-space-mono text-[13px] uppercase tracking-[-0.2px] text-[#6408cd]">
              Warm-up
            </span>
            <h3 className="font-jost text-[24px] leading-none font-normal tracking-[-0.6px]">
              Build Day
            </h3>
          </div>
          <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-black/75 lg:text-[13px]">
            {buildDayDate} · 2 hours ·{" "}
            {formatSessionTimes("10:00", "12:00", parsedDates.buildDayUtc)}
          </p>
        </div>
        <ul>
          {BUILD_DAY_ITEMS.map((item) => (
            <li
              key={item.code}
              className="grid gap-2 border-b border-black/10 px-4 py-5 last:border-b-0 sm:grid-cols-[190px_1fr] sm:gap-8 lg:px-8 lg:py-6"
            >
              <span className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#6408cd] lg:text-[13px]">
                {item.code}
              </span>
              <div>
                <h4 className="font-jost text-[21px] leading-[1.25] font-normal tracking-[-0.5px]">
                  {item.title}
                </h4>
                <p className="mt-1.5 max-w-[62ch] font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/75">
                  {item.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {renderSessionGroup("Day 1", day1DateLabel, day1)}
      {renderSessionGroup("Day 2", day2DateLabel, day2)}

      {/* After the summit */}
      <div id="after-summit" className="mt-14 bg-[#f4ebff] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-baseline gap-3 border-b border-black/15 pb-3">
          <span className="font-space-mono text-[13px] uppercase tracking-[-0.2px] text-[#6408cd]">
            After
          </span>
          <h3 className="font-jost text-[24px] leading-none font-normal tracking-[-0.6px]">
            After the summit
          </h3>
        </div>
        <div className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {AFTER_SUMMIT.map((item) => (
            <div key={item.label} className="border-b border-black/10 pb-3">
              <p className="font-switzer text-[16px] tracking-[-0.25px] text-black">
                {item.label}
              </p>
              <p className="mt-1 font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
                {item.note}
              </p>
            </div>
          ))}
        </div>
        <a
          href="#passes"
          className="mt-6 inline-flex items-center gap-1 font-jost text-[20px] leading-none tracking-[-0.5px] transition-opacity hover:opacity-60"
        >
          {configFlags.freeSummitMode ? "See free pass details" : "See what each pass unlocks"}
          <ArrowUpRight className="size-5" />
        </a>
      </div>
    </section>
  );
}
