import { useEffect, useRef } from "react";
import { COLLAGE, HERO_MEDIA, collageSrc } from "../data/media";
import { SUMMIT_SESSIONS } from "../data/programme";
import { useSummit } from "../store";
import { ArrowUpRight } from "./Icon";

function Tile({
  image,
  index,
  title,
}: {
  image: string;
  index?: string;
  title?: string;
}) {
  return (
    <div className="relative mr-3 h-[240px] shrink-0 overflow-hidden bg-[#151515] lg:h-[356px]">
      <img
        src={image}
        alt=""
        draggable={false}
        className="block h-full w-auto object-cover grayscale brightness-[0.55]"
      />
      {index ? (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/85 to-transparent p-3">
          <span className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-white/90">
            S/{index}
          </span>
          {title ? (
            <span className="max-w-[18ch] text-right font-space-mono text-[12px] uppercase leading-[1.25] tracking-[-0.15px] text-white/85">
              {title}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CollageRow({
  reverse = false,
  tiles,
}: {
  reverse?: boolean;
  tiles: { file: string; n: string; title: string }[];
}) {
  const list = reverse ? [...tiles].reverse() : tiles;
  return (
    <div className="w-full overflow-hidden">
      <div className={`flex w-max ${reverse ? "ticker-slow-reverse" : "ticker-slow"}`}>
        {[0, 1].map((copy) => (
          <div key={copy} aria-hidden={copy === 1} className="flex shrink-0">
            {list.map(({ file, n, title }) => (
              <Tile
                key={`${copy}-${file}`}
                image={collageSrc(file)}
                index={n}
                title={title.split(":")[0]}
              />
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
  primarySrc,
  fallbackMp4,
}: {
  side: "left" | "right";
  pill: string;
  pillColor: string;
  primarySrc: string;
  fallbackMp4: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    const play = () => {
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    };
    play();
    el.addEventListener("canplay", play);
    return () => el.removeEventListener("canplay", play);
  }, []);

  return (
    <div
      className={`pointer-events-none absolute top-[43%] hidden size-[420px] xl:block ${
        side === "left" ? "left-[1.4%]" : "right-[1.5%]"
      }`}
    >
      <div className="relative size-full overflow-hidden rounded-full bg-[#9b9b9b]">
        <div className="halftone absolute inset-0 scale-110 opacity-90">
          <video
            ref={videoRef}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="h-full w-full object-cover grayscale contrast-[1.9] brightness-[0.8]"
          >
            <source src={primarySrc} type={primarySrc.endsWith(".webm") ? "video/webm" : "video/mp4"} />
            <source src={fallbackMp4} type="video/mp4" />
          </video>
        </div>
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

export function ProgrammeShowcase() {
  const { topicsReleased, phase, totalSeats, sessions, configFlags } = useSummit();

  // v3 rule: Programme shows only when topicsReleased is true
  if (!topicsReleased) return null;

  const sourceSessions = sessions.length > 0 ? sessions : SUMMIT_SESSIONS;
  const mainCount =
    sourceSessions.filter((s) => s.day !== "Build Day" && s.n !== "BD").length ||
    sourceSessions.length;
  const sessionWord = mainCount === 1 ? "session" : "sessions";

  const tiles = COLLAGE.map((file, i) => {
    const sess = sourceSessions[i % sourceSessions.length];
    return { file, n: sess.n, title: sess.title };
  });

  const paragraph =
    phase === "live"
      ? `We are live across all ${mainCount} ${sessionWord}.\nReplays land in the vault after we close.`
      : phase === "after"
        ? "Every replay, workshop and resource pack\nnow lives in the vault."
        : configFlags.freeSummitMode
          ? `Two days. ${mainCount} ${sessionWord}. One warm-up.\nFree to attend (₦0).`
          : `Two days. ${mainCount} ${sessionWord}. One warm-up.\n${totalSeats.toLocaleString("en-NG")} early seats open.`;

  return (
    <section
      aria-label="Programme overview"
      className="relative h-[76vh] w-full overflow-hidden bg-black lg:h-[92vh]"
    >
      <div className="absolute inset-0 flex flex-col justify-center gap-3">
        <CollageRow tiles={tiles} />
        <CollageRow reverse tiles={tiles} />
      </div>
      <div className="absolute inset-0 bg-black/70" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 120% 120% at 50% 50%, #000000 0%, rgba(0,0,0,0) 100%)",
          opacity: 0.55,
        }}
      />

      <HalftoneCircle
        side="left"
        pill="BUILD DAY"
        pillColor="#e5b5ff"
        primarySrc={HERO_MEDIA.textureMp4}
        fallbackMp4={HERO_MEDIA.textureMp4}
      />
      <HalftoneCircle
        side="right"
        pill="MAIN SUMMIT"
        pillColor="#e2ff51"
        primarySrc={HERO_MEDIA.textureWebm}
        fallbackMp4={HERO_MEDIA.textureMp4}
      />

      <div className="relative flex h-full flex-col items-center justify-center">
        <div className="flex w-full flex-col items-center gap-3 px-4 text-center">
          <h2 className="font-jost text-[44px] leading-[1.05] font-normal tracking-[-0.03em] whitespace-pre-line text-white lg:text-[72px]">
            {"ENTER\nTHE\nPROGRAMME"}
          </h2>
          <p className="max-w-[36ch] font-switzer text-[16px] leading-[1.35] tracking-[-0.02em] whitespace-normal text-[#ededed] lg:max-w-none lg:text-[20px] lg:whitespace-pre-line">
            {paragraph}
          </p>
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 400 140"
          className="mt-[3vh] w-[196px] shrink-0 lg:mt-[5vh] lg:w-[220px]"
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

        <a
          href="#programme"
          className="group relative mt-[3vh] flex h-11 w-[376px] max-w-[90%] shrink-0 items-center justify-center gap-2 overflow-hidden font-space-grotesk text-[20px] leading-6 font-bold tracking-[-0.2px] text-black transition-colors duration-300 hover:text-white lg:mt-[5vh]"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 origin-right bg-white transition-[scale,opacity] duration-300 ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover:scale-x-0 group-hover:opacity-20"
          />
          <span className="relative">SEE THE SESSIONS</span>
          <ArrowUpRight className="relative size-6" />
        </a>
      </div>
    </section>
  );
}
