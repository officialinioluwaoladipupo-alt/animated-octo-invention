import { Display, SectionLabel } from "./ui";

const PILLARS = [
  {
    tag: "Signal",
    title: "Create awareness",
    body: "Cut through the noise on AI, 4D/5D BIM, drones, reality capture, digital twins, industrialised building and construction fintech.",
  },
  {
    tag: "Adoption",
    title: "Show real adoption",
    body: "Hear how principals, BIM leads, engineers and contractors retrain teams, handle USD licence costs and connect fragmented workflows.",
  },
  {
    tag: "Stage",
    title: "Spotlight the builders",
    body: "A pan-African stage for the practitioners, educators and startups doing the work on the ground.",
  },
];

export function Thesis() {
  return (
    <section
      id="thesis"
      className="px-4 pt-[72px] pb-[56px] md:px-8 lg:px-[30px] lg:pt-[120px] lg:pb-[88px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>01 / The thesis</SectionLabel>
        <Display className="max-w-[16ch]">
          <span className="block">Awareness. Real adoption.</span>
          <span className="block">The people doing the work.</span>
        </Display>
      </div>

      <div className="mt-14 grid gap-10 border-t border-black/15 pt-8 md:grid-cols-3 lg:mt-20 lg:gap-16 lg:pt-10">
        {PILLARS.map((pillar, index) => (
          <article key={pillar.title}>
            <p className="font-space-mono text-[11px] uppercase tracking-[-0.3px] text-black/45">
              {String(index + 1).padStart(2, "0")} / {pillar.tag}
            </p>
            <h3 className="mt-4 font-jost text-[30px] leading-[1.2] font-normal tracking-[-0.6px] lg:text-[36px] lg:tracking-[-0.9px]">
              {pillar.title}
            </h3>
            <p className="mt-3 max-w-[38ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/80 lg:text-[18px]">
              {pillar.body}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
