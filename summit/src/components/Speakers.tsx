import { SPEAKER_SLOTS } from "../data/programme";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { BlackCta, Display, SectionLabel } from "./ui";

export function Speakers() {
  const { speakersReleased, attendee } = useSummit();
  const { run } = useFlow();

  return (
    <section
      id="speakers"
      className="border-t border-black/10 px-4 pt-[56px] pb-[64px] md:px-8 lg:px-[30px] lg:pt-[88px] lg:pb-[96px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>04 / Speakers</SectionLabel>
        <Display>
          <span className="block">The people</span>
          <span className="block">on stage.</span>
        </Display>
      </div>
      <p className="mt-5 max-w-[52ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/70 lg:text-[18px]">
        Practitioners from African studios, engineering firms, sites and startups,
        each sharing one slide on the tools they actually use.
      </p>

      {speakersReleased ? (
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-3">
          {SPEAKER_SLOTS.map((slot) => (
            <article key={slot.session} className="border border-[#383838] bg-white">
              <div
                role="img"
                aria-label="Speaker photograph to be announced"
                className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#383838] bg-gradient-to-br from-[#d5b6fa] via-[#b67aff] to-[#6408cd]"
              >
                <div className="dot-field absolute inset-0 text-white/30" />
                <div className="absolute inset-0 flex items-end justify-between p-4">
                  <span className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-white/90">
                    Photo TBA
                  </span>
                  <span className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-white/90">
                    S/{slot.session}
                  </span>
                </div>
              </div>
              <div className="p-5">
                <h3 className="font-jost text-[24px] leading-none font-normal tracking-[-0.6px]">
                  To be announced
                </h3>
                <p className="mt-1.5 font-switzer text-[15px] leading-[1.3] tracking-[-0.3px] text-black/65">
                  Role · Firm
                </p>
                <p className="font-switzer text-[15px] leading-[1.3] tracking-[-0.3px] text-black/65">
                  City, Country
                </p>
                <p className="mt-4 font-space-mono text-[9px] uppercase tracking-[-0.18px] text-[#6408cd]">
                  Session {slot.session} · {slot.focus}
                </p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="relative mt-10 overflow-hidden border border-[#383838] bg-[#f4ebff] px-5 py-12 lg:mt-14 lg:px-10 lg:py-20">
          <div
            aria-hidden="true"
            className="halftone absolute -right-20 top-1/2 hidden size-[360px] -translate-y-1/2 rounded-full bg-[#b67aff] opacity-70 lg:block"
          />
          <div className="relative max-w-[54ch]">
            <p className="font-space-mono text-[11px] uppercase leading-[1.5] tracking-[-0.22px] text-[#6408cd]">
              [Locked — speakers revealed to waitlist first]
            </p>
            <h3 className="mt-4 font-jost text-[34px] leading-[1.1] font-normal tracking-[-0.9px] text-[#121212] lg:text-[48px] lg:tracking-[-1.2px]">
              Six practitioners.
              <br />
              One slide each.
            </h3>
            <p className="mt-4 max-w-[46ch] font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/70 lg:text-[17px]">
              The line-up goes to the priority list before it goes public, along
              with the session topics they&apos;ll be speaking to.
            </p>
            <div className="mt-7">
              {attendee.status === "unregistered" ? (
                <BlackCta onClick={() => run({ label: "", kind: "waitlist" })}>
                  JOIN THE PRIORITY LIST
                </BlackCta>
              ) : attendee.status === "waitlisted" ? (
                <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/55">
                  You&apos;re on the list — the line-up reaches you first.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
