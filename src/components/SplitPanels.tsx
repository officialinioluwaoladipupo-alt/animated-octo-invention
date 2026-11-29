import { useRef, useState } from "react";
import { ArrowUpRight } from "./Icon";

type PanelProps = {
  title: string;
  cta: string;
  body: string;
  href: string;
  accent: string;
  shade: string;
  blobClass: string;
};

function Panel({ title, cta, body, href, accent, shade, blobClass }: PanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState(false);

  return (
    <div
      ref={ref}
      data-cursor="view-more"
      onMouseMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        setPos({ x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="group relative min-w-0 flex-1 cursor-pointer overflow-hidden bg-[#EEEEEE] px-4 pt-[13px] pb-[15px] lg:px-10 lg:py-7"
      style={{ ["--cta-bd-hover" as string]: accent }}
    >
      <div className="pointer-events-none absolute inset-0 select-none overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 transition-colors duration-[400ms] ease-out group-hover:bg-[var(--cta-bd-hover)]"
          style={{ background: "#EEEEEE" }}
        />
        <div className={`blob absolute ${blobClass} opacity-60`} style={{ background: "#F6F6F6" }} />
        <div
          className={`dot-field blob absolute ${blobClass} opacity-70`}
          style={{
            color: shade,
            maskImage: "radial-gradient(closest-side, #000 45%, transparent 100%)",
            WebkitMaskImage: "radial-gradient(closest-side, #000 45%, transparent 100%)",
          }}
        />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 flex items-center justify-center rounded-full bg-black font-space-grotesk text-[18px] font-medium tracking-[-0.02em] whitespace-nowrap text-white"
        style={{
          width: 112,
          height: 112,
          left: pos.x,
          top: pos.y,
          marginLeft: -56,
          marginTop: -56,
          opacity: hover ? 1 : 0,
          transform: `scale(${hover ? 1 : 0})`,
          transition: "transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), opacity 0.3s ease-out",
        }}
      >
        View More
      </div>

      <div className="relative flex min-h-[251px] flex-col justify-between border-y border-black pt-3.5 pb-5 lg:min-h-[364px] lg:border-black lg:py-8">
        <ArrowUpRight className="pointer-events-none absolute top-[27px] right-1.5 hidden size-[63px] text-black opacity-0 transition-opacity duration-300 group-hover:opacity-100 lg:block [&_path]:stroke-[6]" />
        <div className="flex flex-col items-start gap-[18px] lg:gap-5">
          <h2 className="font-jost text-[40px] leading-[1.25] font-medium tracking-[-0.8px] whitespace-nowrap text-black lg:text-[60px] lg:tracking-[-1.2px]">
            {title}
          </h2>
          <a
            href={href}
            className="relative inline-flex items-center gap-3 overflow-hidden whitespace-nowrap bg-black pl-2.5 pr-1.5 font-space-grotesk text-[16px] font-bold tracking-[-0.22px] transition-colors duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] hover:text-black lg:h-[37px] lg:pl-3 lg:pr-2 lg:text-[22px]"
            style={{ color: accent, height: 30 }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-0 origin-left scale-x-0 bg-[var(--panel-accent)] transition-transform duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover/cta:scale-x-100"
              style={{ ["--panel-accent" as string]: accent }}
            />
            <span className="relative z-10">{cta}</span>
            <ArrowUpRight className="relative z-10 size-[18px]" />
          </a>
        </div>
        <p className="max-w-[430px] font-switzer text-[16px] leading-[1.35] tracking-[-0.32px] text-black lg:text-[18px]">
          {body}
        </p>
      </div>
    </div>
  );
}

export default function SplitPanels() {
  return (
    <section className="flex flex-col items-stretch lg:flex-row">
      <Panel
        title="About"
        cta="About the Award"
        body="The HOBAN AI Art Award discovers creative AI-based artworks and artists, and explores how far contemporary art can reach."
        href="#about"
        accent="#e5b5ff"
        shade="#C79FF5"
        blobClass="-top-[18%] right-[2%] h-[72%] w-[86%] rotate-[-6deg]"
      />
      <Panel
        title="Archive"
        cta="Explore the archive"
        body="Browse the records of past awards by year, along with their winning works and artists."
        href="#archive"
        accent="#e2ff51"
        shade="#BFED53"
        blobClass="-top-[14%] right-[-4%] h-[78%] w-[92%] rotate-[8deg]"
      />
    </section>
  );
}
