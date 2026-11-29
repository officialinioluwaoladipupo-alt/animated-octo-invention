import { useRef, useState } from "react";
import { CONTACT_EMAIL } from "../config";
import { ArrowUpRight } from "./Icon";
import { SectionLabel } from "./ui";

type PanelProps = {
  title: string;
  cta: string;
  body: string;
  extra: string[];
  href: string;
  accent: string;
  shade: string;
  blobClass: string;
};

function Panel({
  title,
  cta,
  body,
  extra,
  href,
  accent,
  shade,
  blobClass,
}: PanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState(false);

  return (
    <div
      ref={ref}
      onMouseMove={(event) => {
        const rect = ref.current!.getBoundingClientRect();
        setPos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="group relative min-w-0 flex-1 cursor-pointer overflow-hidden bg-[#EEEEEE] px-4 pt-[13px] pb-[15px] lg:px-10 lg:py-7"
      style={{ ["--cta-bd-hover" as string]: accent }}
    >
      <div
        className="pointer-events-none absolute inset-0 select-none overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="absolute inset-0 transition-colors duration-[400ms] ease-out group-hover:bg-[var(--cta-bd-hover)]"
          style={{ background: "#EEEEEE" }}
        />
        <div
          className={`blob absolute ${blobClass} opacity-60`}
          style={{ background: "#F6F6F6" }}
        />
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
          transition:
            "transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), opacity 0.3s ease-out",
        }}
      >
        View More
      </div>

      <div className="relative flex min-h-[251px] flex-col justify-between border-y border-black pt-3.5 pb-5 lg:min-h-[420px] lg:border-black lg:py-8">
        <ArrowUpRight className="pointer-events-none absolute top-[27px] right-1.5 hidden size-[63px] text-black opacity-0 transition-opacity duration-300 group-hover:opacity-100 lg:block [&_path]:stroke-[6]" />
        <div className="flex flex-col items-start gap-[18px] lg:gap-5">
          <h2 className="font-jost text-[40px] leading-[1.05] font-medium tracking-[-0.8px] lg:text-[60px] lg:tracking-[-1.2px]">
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
        <div>
          <p className="max-w-[430px] font-switzer text-[16px] leading-[1.35] tracking-[-0.32px] text-black lg:text-[18px]">
            {body}
          </p>
          <ul className="mt-4 space-y-1 font-space-mono text-[10px] uppercase leading-[1.5] tracking-[-0.2px] text-black/50">
            {extra.map((line) => (
              <li key={line}>— {line}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function Partners() {
  return (
    <section id="partners" className="border-t border-black/10">
      <div className="px-4 pt-[48px] pb-8 md:px-8 lg:px-[30px] lg:pt-[72px]">
        <SectionLabel>05 / Partners & country leads</SectionLabel>
        <p className="mt-3 max-w-[52ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/70 lg:text-[18px]">
          Sponsorship funds the summit and keeps the free tier free. Every
          sponsored session is labelled, on the programme and on screen.
        </p>
      </div>
      <div className="flex flex-col items-stretch lg:flex-row">
        <Panel
          title="Founding Partners"
          cta="Apply as a partner"
          body="Each session has one founding partner with a labelled 10-minute product walkthrough. Every sponsored session is marked on the programme. Partners join the Builder Directory and the 2027 report."
          extra={[
            "One partner per session",
            "10-minute labelled walkthrough",
            "Directory + report inclusion",
          ]}
          href={`mailto:${CONTACT_EMAIL}?subject=Founding%20Session%20Partner%20%E2%80%94%20CTRL%20BUILD%202027`}
          accent="#e5b5ff"
          shade="#C79FF5"
          blobClass="-top-[18%] right-[2%] h-[72%] w-[86%] rotate-[-6deg]"
        />
        <Panel
          title="Country Leads"
          cta="Represent your country"
          body="Country Leads connect their local AEC community to one pan-African stage. Applications open in Wave 2."
          extra={[
            "Local meet-ups around the summit",
            "Speaker and session nominations",
            "A named lead per country",
          ]}
          href={`mailto:${CONTACT_EMAIL}?subject=Country%20Lead%20application%20%E2%80%94%20CTRL%20BUILD%202027`}
          accent="#e2ff51"
          shade="#BFED53"
          blobClass="-top-[14%] right-[-4%] h-[78%] w-[92%] rotate-[8deg]"
        />
      </div>
    </section>
  );
}
