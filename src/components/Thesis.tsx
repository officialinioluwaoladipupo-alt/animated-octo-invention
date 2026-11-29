import { useSummit } from "../store";
import { Display, SectionLabel } from "./ui";

const PILLARS = [
  {
    tag: "Awareness",
    title: "Awareness",
    body: "Cut through the noise on AI, BIM, site capture, digital twins and construction fintech.",
  },
  {
    tag: "Real adoption",
    title: "Real adoption",
    body: "Hear how African firms handle licence costs, training and weak connectivity.",
  },
  {
    tag: "The doers",
    title: "The doers",
    body: "A pan-African stage for studios, engineers, educators and founders.",
  },
];

export function Thesis() {
  const { phase } = useSummit();

  return (
    <section
      id="about"
      className="px-4 pt-[72px] pb-[56px] md:px-8 lg:px-[30px] lg:pt-[112px] lg:pb-[88px]"
    >
      <div id="thesis" className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>01 // WHAT THIS IS</SectionLabel>
        <Display className="max-w-[20ch]">
          Emerging tech in African architecture, engineering and construction, straight from the
          people using it.
        </Display>
        <p className="max-w-[54ch] font-switzer text-[18px] leading-[1.45] tracking-[-0.32px] text-black/80 lg:text-[21px]">
          Two days of live conversations. Real firms explain what they use, what they dropped and
          what it cost. No jargon, no sales stage.
        </p>
      </div>

      <div className="mt-12 grid gap-10 border-t border-black/15 pt-8 md:grid-cols-3 lg:mt-16 lg:gap-16 lg:pt-10">
        {PILLARS.map((pillar, index) => (
          <article key={pillar.title}>
            <p className="font-space-mono text-[13px] uppercase tracking-[-0.2px] text-black/70">
              {String(index + 1).padStart(2, "0")} // {pillar.tag}
            </p>
            <h3 className="mt-4 font-jost text-[30px] leading-[1.2] font-normal tracking-[-0.6px] lg:text-[36px] lg:tracking-[-0.9px]">
              {pillar.title}
            </h3>
            <p className="mt-3 max-w-[38ch] font-switzer text-[16px] leading-[1.45] tracking-[-0.3px] text-black/80 lg:text-[18px]">
              {pillar.body}
            </p>
          </article>
        ))}
      </div>

      {phase === "waitlist" ? (
        <div className="mt-10 border-l-4 border-[#6408cd] bg-[#f4ebff] px-5 py-4">
          <p className="font-space-mono text-[13px] font-bold uppercase tracking-[-0.18px] text-[#6408cd]">
            WHAT&apos;S COMING: the programme and speakers, released to the waitlist first.
          </p>
        </div>
      ) : null}
    </section>
  );
}
