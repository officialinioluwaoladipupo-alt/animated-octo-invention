import { useFlow } from "../flow";
import { resolveImageAssetUrl } from "../lib/media";
import { useSummit } from "../store";
import { Display, SectionLabel } from "./ui";

export function Speakers() {
  const { speakersReleased, topicsReleased, speakers, isPrimaryAdmin } = useSummit();
  const { open } = useFlow();

  // v3 rule: Speakers show only when speakersReleased is true
  if (!speakersReleased) return null;

  const visibleSpeakers = speakers
    .filter((s) => s.isPublished || isPrimaryAdmin)
    .sort((a, b) => a.order - b.order);

  const sectionNum = topicsReleased ? "04" : "03";

  return (
    <section
      id="speakers"
      className="border-t border-black/10 px-4 pt-[56px] pb-[64px] md:px-8 lg:px-[30px] lg:pt-[88px] lg:pb-[96px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>{sectionNum} // SPEAKERS</SectionLabel>
        <Display>
          <span className="block">The people</span>
          <span className="block">on stage.</span>
        </Display>
      </div>
      <p className="mt-5 max-w-[52ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/75 lg:text-[18px]">
        Practitioners from African studios, engineering firms, sites and startups. Tap any speaker
        for their full bio.
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-3">
        {visibleSpeakers.map((sp) => {
          const resolvedPhoto = resolveImageAssetUrl(sp.photoUrl);
          return (
            <article key={sp.id} className="flex flex-col border border-[#383838] bg-white">
              {resolvedPhoto ? (
                <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#383838] bg-black">
                  <img
                    src={resolvedPhoto}
                    alt={`${sp.name} — ${sp.firm}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover grayscale"
                  />
                  <span className="absolute right-3 bottom-3 bg-black/80 px-2.5 py-1 font-space-mono text-[12px] uppercase text-white">
                    S/{sp.session}
                  </span>
                </div>
              ) : (
                <div
                  role="img"
                  aria-label={`${sp.name}`}
                  className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#383838] bg-gradient-to-br from-[#d5b6fa] via-[#b67aff] to-[#6408cd]"
                >
                  <div className="dot-field absolute inset-0 text-white/30" />
                  <div className="absolute inset-0 flex items-end justify-between p-4">
                    <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-white">
                      {sp.name}
                    </span>
                    <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-white">
                      S/{sp.session}
                    </span>
                  </div>
                </div>
              )}
              <div className="flex flex-1 flex-col p-5">
                <h3 className="font-jost text-[24px] leading-tight font-normal tracking-[-0.6px]">
                  {sp.name}
                </h3>
                <p className="mt-1.5 font-switzer text-[15px] leading-[1.3] tracking-[-0.3px] text-black/80">
                  {sp.role} · {sp.firm}
                </p>
                <p className="font-switzer text-[14px] leading-[1.3] tracking-[-0.28px] text-black/65">
                  {sp.location}
                </p>
                {sp.bio ? (
                  <p className="mt-3 line-clamp-3 flex-1 font-switzer text-[14px] leading-[1.45] text-black/75">
                    {sp.bio}
                  </p>
                ) : null}
                <div className="mt-4 flex items-center justify-between gap-2 pt-2">
                  <p className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-[#6408cd]">
                    Session {sp.session} · {sp.focus}
                  </p>
                  <button
                    type="button"
                    onClick={() => open({ kind: "speaker", speakerId: sp.id })}
                    className="shrink-0 font-space-mono text-[12px] uppercase text-black/80 underline underline-offset-4 hover:text-[#6408cd]"
                  >
                    Full bio →
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
