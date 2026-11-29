import { ArrowUpRight, ChevronDown } from "./Icon";
import { partners, winnerSrc, winners } from "../data/site";

function AwardLabel() {
  return (
    <span className="relative inline-flex self-start">
      <span className="bg-[#f4ebff] px-2 py-1 font-space-grotesk text-[25px] leading-[0.9] font-medium tracking-[-1.25px] text-[#1a1a1a]">
        HOBAN AI ART AWARD
      </span>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[2px] bg-[#b98ee8]">
        <span className="absolute bottom-full -left-[2px] size-[6px] rounded-full bg-[#6408cd]" />
      </span>
      <span aria-hidden="true" className="absolute inset-y-0 right-0 w-[2px] bg-[#b98ee8]">
        <span className="absolute bottom-full -left-[2px] size-[6px] rounded-full bg-[#6408cd]" />
      </span>
    </span>
  );
}

function NoticeCard({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative flex flex-col gap-6 rounded-[4px] border border-[#383838] bg-white p-4 lg:gap-8 lg:p-8 ${className}`}
    >
      <div className="flex w-full flex-col items-end gap-5 lg:gap-8">
        <div className="flex w-full flex-col gap-2 break-keep text-[#1e1e1e] lg:gap-3">
          <p className="font-pretendard text-[16px] leading-[1.4] font-bold tracking-[-0.48px] lg:text-[20px] lg:leading-[1.35] lg:tracking-[-0.6px]">
            AI ART AWARD ‘NEXT ART AI’ – Winners Announcement
          </p>
          <p className="font-pretendard text-[14px] leading-[1.4] tracking-[-0.28px] whitespace-pre-line lg:text-[15px] lg:tracking-[-0.3px]">
            2026 AI ART AWARD ‘NEXT ART AI’ – Winners Announcement
          </p>
        </div>
        <div className="flex w-full items-center justify-end gap-4">
          <a
            href="#notice"
            className="group/cta relative inline-flex shrink-0 items-center gap-2 overflow-hidden border border-[#2c2c2c] bg-[#2c2c2c] py-0.5 pr-0.5 pl-2.5 font-space-grotesk text-[15px] font-bold text-[#e2ff51] transition-colors duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] hover:text-black lg:py-1 lg:pr-1.5 lg:pl-3 lg:text-[18px]"
          >
            <span
              aria-hidden="true"
              className="absolute inset-0 origin-left scale-x-0 bg-[#e2ff51] transition-transform duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover/cta:scale-x-100"
            />
            <span className="relative z-10">View More</span>
            <ArrowUpRight className="relative z-10 size-5" />
          </a>
        </div>
      </div>
    </div>
  );
}

function HeroCta({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="group/cta relative inline-flex shrink-0 items-center gap-2 overflow-hidden border border-[#2c2c2c] bg-[#2c2c2c] py-[3px] pr-[3px] pl-3 font-space-grotesk text-[22px] font-bold tracking-[-0.22px] text-[#e2ff51] transition-colors duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] hover:text-black"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 origin-left scale-x-0 bg-[#e2ff51] transition-transform duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover/cta:scale-x-100"
      />
      <span className="relative z-10">{children}</span>
      <ArrowUpRight className="relative z-10 size-[18px]" />
    </a>
  );
}

function ScrollBadge() {
  return (
    <div className="flex items-center justify-center rounded-[6px] bg-[#d5b6fa]" style={{ width: 44, height: 46 }}>
      <ChevronDown className="size-5 text-black/60" />
    </div>
  );
}

function Ticker({ reverse = false }: { reverse?: boolean }) {
  return (
    <div className="w-full overflow-hidden border-y border-[#303030] bg-[#e2ff52] py-[7.5px] text-[18px] font-semibold tracking-[-0.54px] text-[#1e1e1e]">
      <div className={`flex w-max ${reverse ? "ticker-reverse" : "ticker"}`}>
        {[0, 1].map((i) => (
          <div key={i} aria-hidden={i === 1} className="flex shrink-0 items-center gap-6 pr-6">
            {[0, 1, 2, 3].map((j) => (
              <div key={j} className="shrink-0 whitespace-nowrap">
                Now on view: The 2026 Winners
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Partners() {
  return (
    <div className="relative flex-1 py-6 lg:py-8">
      <span className="absolute inset-x-0 top-0 h-px bg-black" />
      <span className="absolute inset-x-0 bottom-0 h-px bg-black" />
      <div className="absolute top-[70px] left-0 font-space-mono text-[13px] leading-[1.3] tracking-[-0.39px] text-black/25">
        Supported by
      </div>
      <div className="w-full overflow-hidden">
        <div className="ticker flex w-max">
          {[0, 1].map((i) => (
            <div key={i} aria-hidden={i === 1} className="flex shrink-0 items-center gap-4 pr-4">
              {[0, 1, 2, 3, 4, 5].map((j) =>
                partners.map((p) => (
                  <div key={`${j}-${p.alt}`} className="flex h-[56px] w-[118px] items-center justify-center lg:h-[105px] lg:w-[220px]">
                    <img
                      src={p.src}
                      alt={p.alt}
                      draggable={false}
                      className="max-h-[25px] max-w-[90px] object-contain lg:max-h-[46px] lg:max-w-[123px]"
                    />
                  </div>
                )),
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Hero() {
  return (
    <section id="top" className="w-full">
      {/* Desktop */}
      <div className="hidden min-h-[133.6vh] items-stretch overflow-x-clip lg:flex">
        <div className="flex w-2/5 flex-col">
          <div className="flex h-[44.5vh]">
            <div className="h-full w-[43.75%] overflow-hidden bg-black">
              <video
                poster="/images/landing/hero-poster-1.webp"
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
                className="block h-full w-full object-cover"
              >
                <source src="/videos/landing/herocard-1.webm" type="video/webm" />
              </video>
            </div>
            <div className="relative h-full w-[56.25%] overflow-hidden bg-[#B67AFF]">
              <video
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
                className="halftone-fine absolute inset-0 h-full w-full object-cover opacity-80 mix-blend-luminosity grayscale"
              >
                <source src="/media/exhibition/card-image.mp4" type="video/mp4" />
              </video>
              <div className="dot-field pointer-events-none absolute inset-0 text-white/25" />
            </div>
          </div>
          <div className="relative w-full flex-1 overflow-hidden bg-black">
            <video
              poster="/images/landing/hero-poster-3.webp"
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover"
            >
              <source src="/videos/landing/herocard-3.mp4" type="video/mp4" />
            </video>
            <div className="pointer-events-none absolute right-[13%] bottom-[26%] h-[58px] w-[38px] border border-white/50" />
            <div className="pointer-events-none absolute right-[13%] bottom-[19%] flex h-[58px] w-[38px] items-end justify-start border border-white/40">
              <span className="p-[3px] font-space-mono text-[7px] leading-none tracking-[0.09em] text-white/80">
                a.i_0624
              </span>
            </div>
          </div>
        </div>

        <div className="flex w-3/5 flex-col">
          <div className="flex h-screen flex-col">
            <div className="flex h-[44.5vh] shrink-0 flex-col justify-end overflow-hidden">
              <div className="p-10">
                <AwardLabel />
                <h1 className="mt-2 font-jost text-[clamp(56px,8vw,155px)] leading-none font-normal tracking-[-0.015em]">
                  Next Art AI
                </h1>
                <a
                  href="#exhibition"
                  className="mt-8 flex w-fit items-start gap-0.5 font-jost text-[40px] leading-[1.25] font-normal tracking-[-1.6px] text-black transition-opacity hover:opacity-70"
                >
                  Meet the 20 winning works of 2026
                  <ArrowUpRight className="size-8 [&_path]:stroke-[1.5]" />
                </a>
              </div>
            </div>

            <div className="flex-1" />

            <div className="relative">
              <div className="px-8 pb-10">
                <div className="flex justify-end">
                  <NoticeCard className="w-full max-w-[400px]" />
                </div>
                <div className="mt-[34px] flex items-end justify-between gap-6">
                  <div className="flex items-center gap-6">
                    <HeroCta href="#archive">ARCHIVE</HeroCta>
                    <HeroCta href="#exhibition">EXHIBITION</HeroCta>
                  </div>
                  <p className="w-[266px] font-switzer text-[16px] leading-[1.35] tracking-[-0.34px] text-black">
                    Discovering the next generation of visual language where art meets AI. From image to video, we're
                    waiting for your imagination.
                  </p>
                  <ScrollBadge />
                </div>
              </div>
            </div>
          </div>

          <Ticker />
          <div className="flex flex-1 items-end">
            <div className="w-full px-8">
              <Partners />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile */}
      <div className="lg:hidden">
        <div className="grid grid-cols-2">
          <div className="relative aspect-[3/4] overflow-hidden bg-black">
            <video autoPlay loop muted playsInline className="h-full w-full object-cover">
              <source src="/videos/landing/herocard-1.webm" type="video/webm" />
            </video>
          </div>
          <div className="relative aspect-[3/4] overflow-hidden bg-[#B67AFF]">
            <video autoPlay loop muted playsInline className="halftone-fine h-full w-full object-cover opacity-80 mix-blend-luminosity grayscale">
              <source src="/media/exhibition/card-image.mp4" type="video/mp4" />
            </video>
            <div className="dot-field pointer-events-none absolute inset-0 text-white/25" />
          </div>
        </div>
        <div className="relative aspect-[4/3] overflow-hidden bg-black">
          <video poster="/images/landing/hero-poster-3.webp" autoPlay loop muted playsInline className="h-full w-full object-cover">
            <source src="/videos/landing/herocard-3.mp4" type="video/mp4" />
          </video>
        </div>

        <div className="px-4 pt-6">
          <AwardLabel />
          <h1 className="mt-2 font-jost text-[56px] leading-none font-normal tracking-[-0.84px]">Next Art AI</h1>
          <a href="#exhibition" className="mt-4 flex w-fit items-start gap-0.5 font-jost text-[26px] leading-[1.2] tracking-[-1px]">
            Meet the 20 winning works of 2026
            <ArrowUpRight className="size-6" />
          </a>
        </div>

        <div className="mt-6 px-4">
          <div className="flex gap-3">
            <HeroCta href="#archive">ARCHIVE</HeroCta>
            <HeroCta href="#exhibition">EXHIBITION</HeroCta>
          </div>
          <p className="mt-5 font-switzer text-[15px] leading-[1.35] tracking-[-0.3px]">
            Discovering the next generation of visual language where art meets AI. From image to video, we're waiting
            for your imagination.
          </p>
          <NoticeCard className="mt-6" />
        </div>

        <div className="mt-8 pb-2">
          <Ticker />
          <div className="px-4">
            <Partners />
          </div>
        </div>
      </div>
      {/* keep winners data referenced for the collage elsewhere */}
      <span className="hidden">{winnerSrc(winners[0])}</span>
    </section>
  );
}
