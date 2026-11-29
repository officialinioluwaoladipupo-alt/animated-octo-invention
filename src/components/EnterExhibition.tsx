import { ArrowUpRight } from "./Icon";
import { winnerSrc, winners } from "../data/site";

function CollageRow({ reverse = false, offset = 0 }: { reverse?: boolean; offset?: number }) {
  const list = reverse ? [...winners].reverse() : winners;
  return (
    <div className="w-full overflow-hidden">
      <div
        className={`flex w-max ${reverse ? "ticker-reverse" : "ticker"}`}
        style={{ animationDuration: "80s", marginLeft: offset }}
      >
        {[0, 1].map((i) => (
          <div key={i} aria-hidden={i === 1} className="flex shrink-0">
            {list.map((file) => (
              <div key={`${i}-${file}`} className="mr-3 h-[356px] shrink-0 overflow-hidden bg-[#151515]">
                <img
                  src={winnerSrc(file)}
                  alt=""
                  draggable={false}
                  className="block h-full w-auto object-cover grayscale brightness-[0.65]"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function HalftoneCircle({
  side,
  pill,
  pillColor,
  children,
}: {
  side: "left" | "right";
  pill: string;
  pillColor: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`pointer-events-none absolute top-[43%] hidden size-[420px] xl:block ${
        side === "left" ? "left-[1.4%]" : "right-[1.5%]"
      }`}
    >
      <div className="relative size-full overflow-hidden rounded-full bg-[#9b9b9b]">
        <div className="halftone absolute inset-0 scale-110 opacity-90">{children}</div>
      </div>
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
        <span
          className="rounded-full px-8 py-[6px] font-jost text-[26px] font-medium tracking-[-0.5px] whitespace-nowrap text-black"
          style={{ background: pillColor }}
        >
          {pill}
        </span>
      </div>
    </div>
  );
}

export default function EnterExhibition() {
  return (
    <section id="exhibition" className="relative h-[115vh] w-full overflow-hidden bg-black">
      <div className="absolute inset-0 flex flex-col justify-center gap-3">
        <CollageRow />
        <CollageRow reverse offset={-200} />
      </div>
      <div className="absolute inset-0 bg-black/85" />
      <div
        className="absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 120% 120% at 50% 50%, #000000 0%, rgba(0,0,0,0) 100%)",
          opacity: 0.8,
        }}
      />

      <HalftoneCircle side="left" pill="AI IMAGE ART" pillColor="#e5b5ff">
        <video autoPlay loop muted playsInline className="h-full w-full object-cover grayscale contrast-[1.9] brightness-[0.8]">
          <source src="/media/exhibition/card-image.mp4" type="video/mp4" />
        </video>
      </HalftoneCircle>

      <HalftoneCircle side="right" pill="AI VIDEO ART" pillColor="#e2ff51">
        <video autoPlay loop muted playsInline className="h-full w-full object-cover grayscale contrast-[1.9] brightness-[0.8]">
          <source src="/media/exhibition/card-video.webm" type="video/webm" />
        </video>
      </HalftoneCircle>

      <div className="relative flex h-full flex-col items-center pt-[26vh]">
        <div className="flex w-full flex-col items-center gap-3 px-4 text-center">
          <h2 className="font-jost text-[44px] leading-[1.05] font-normal tracking-[-0.03em] whitespace-pre-line text-white lg:text-[72px]">
            {"ENTER\nTHE\nEXHIBITION"}
          </h2>
          <p className="font-switzer text-[14px] leading-[1.3] tracking-[-0.02em] whitespace-pre-line text-[#ededed] lg:text-[17px]">
            {"Meet the winners of NEXT ART AI 2026,\nnow on view."}
          </p>
        </div>

        <a
          href="#exhibition"
          className="group relative mt-[16vh] flex h-11 w-[376px] max-w-[90%] items-center justify-center gap-2 overflow-hidden font-space-grotesk text-[20px] leading-6 font-bold tracking-[-0.2px] text-black transition-colors duration-300 hover:text-white"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 origin-right bg-white transition-[scale,opacity] duration-300 ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover:scale-x-0 group-hover:opacity-20"
          />
          <span className="relative">EXHIBITION MAIN</span>
          <ArrowUpRight className="relative size-6" />
        </a>

        <svg
          aria-hidden="true"
          viewBox="0 0 400 140"
          className="mt-[12vh] w-[268px]"
          fill="none"
          stroke="#b67aff"
          strokeWidth="2"
        >
          <path d="M14 128 84 44l54 62 46-92 62 96 54-56 66 74" />
          <path d="M84 44 138 106l46-92 62 96 54-56" strokeWidth="1.2" opacity="0.75" />
          <path d="M14 128 84 44 138 106 14 128Z" opacity="0.5" />
          <path d="M184 14 246 110 138 106 184 14Z" opacity="0.5" />
          <path d="M184 14 246 110 300 54 184 14Z" opacity="0.35" />
          <path d="M366 128 300 54 246 110 366 128Z" opacity="0.5" />
          <path d="M246 110 300 54" opacity="0.9" />
        </svg>
      </div>
    </section>
  );
}
