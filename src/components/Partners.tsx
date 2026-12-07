import { useEffect, useRef, useState } from "react";
import type { InquiryKind } from "../config";
import { useFlow } from "../flow";
import { resolveImageAssetUrl } from "../lib/media";
import { useSummit } from "../store";
import { ArrowUpRight } from "./Icon";
import { Display, SectionLabel } from "./ui";

type PanelProps = {
  title: string;
  cta: string;
  body: string;
  extra: string[];
  inquiryKind: InquiryKind;
  accent: string;
  shade: string;
  blobClass: string;
};

function Panel({
  title,
  cta,
  body,
  extra,
  inquiryKind,
  accent,
  shade,
  blobClass,
}: PanelProps) {
  const { open } = useFlow();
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
      className="group relative min-w-0 flex-1 overflow-hidden bg-[#EEEEEE] px-4 pt-[13px] pb-[15px] lg:px-10 lg:py-7"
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
        className="pointer-events-none absolute z-20 hidden items-center justify-center rounded-full bg-black font-space-grotesk text-[18px] font-medium tracking-[-0.02em] whitespace-nowrap text-white lg:flex"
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
        Apply
      </div>

      <div className="relative flex min-h-[251px] flex-col justify-between border-y border-black pt-3.5 pb-5 lg:min-h-[420px] lg:border-black lg:py-8">
        <ArrowUpRight className="pointer-events-none absolute top-[27px] right-1.5 hidden size-[63px] text-black opacity-0 transition-opacity duration-300 group-hover:opacity-100 lg:block [&_path]:stroke-[6]" />
        <div className="flex flex-col items-start gap-[18px] lg:gap-5">
          <h3 className="font-jost text-[40px] leading-[1.05] font-medium tracking-[-0.8px] lg:text-[56px] lg:tracking-[-1.2px]">
            {title}
          </h3>
          <button
            type="button"
            onClick={() => open({ kind: "inquiry", inquiryKind })}
            className="group/cta relative inline-flex cursor-pointer items-center gap-3 overflow-hidden whitespace-nowrap bg-black pl-2.5 pr-1.5 font-space-grotesk text-[16px] font-bold tracking-[-0.22px] transition-colors duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] hover:text-black lg:h-[37px] lg:pl-3 lg:pr-2 lg:text-[20px]"
            style={{ color: accent, height: 34 }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-0 origin-left scale-x-0 bg-[var(--panel-accent)] transition-transform duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover/cta:scale-x-100"
              style={{ ["--panel-accent" as string]: accent }}
            />
            <span className="relative z-10">{cta}</span>
            <ArrowUpRight className="relative z-10 size-[18px]" />
          </button>
        </div>
        <div>
          <p className="max-w-[430px] font-switzer text-[16px] leading-[1.35] tracking-[-0.32px] text-black lg:text-[18px]">
            {body}
          </p>
          <ul className="mt-4 space-y-1.5 font-space-mono text-[13px] uppercase leading-[1.5] tracking-[-0.18px] text-black/75">
            {extra.map((line) => (
              <li key={line}>— {line}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function PartnerLogoCard({
  name,
  logoUrl,
  sessionN,
  tagline,
}: {
  name: string;
  logoUrl?: string;
  sessionN?: string;
  tagline?: string;
}) {
  const [imgErr, setImgErr] = useState(false);
  const resolvedLogo = resolveImageAssetUrl(logoUrl);

  useEffect(() => {
    setImgErr(false);
  }, [resolvedLogo]);

  return (
    <div className="flex items-center gap-3 border border-black/25 bg-white px-4 py-2.5">
      {resolvedLogo && !imgErr ? (
        <img
          key={resolvedLogo}
          src={resolvedLogo}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="h-8 max-w-[110px] object-contain"
        />
      ) : null}
      <div className="min-w-0">
        <p className="truncate font-space-mono text-[13px] font-bold uppercase text-black">
          {name}
          {sessionN ? ` · S${sessionN}` : ""}
        </p>
        {tagline ? (
          <p className="truncate font-switzer text-[12px] text-black/70">{tagline}</p>
        ) : null}
      </div>
    </div>
  );
}

export function Partners() {
  const { topicsReleased, speakersReleased, phase, sessions, publicPartners, configFlags } = useSummit();

  let num = 3;
  if (topicsReleased) num += 1;
  if (speakersReleased) num += 1;
  const sectionNum = String(num).padStart(2, "0");

  const activePartners = Array.from(
    new Set(sessions.map((s) => s.partner?.trim()).filter(Boolean)),
  ) as string[];

  return (
    <section id="partners" className="border-t border-black/10">
      <div className="px-4 pt-[48px] pb-8 md:px-8 lg:px-[30px] lg:pt-[72px]">
        <SectionLabel>{sectionNum} // PARTNERS</SectionLabel>
        <Display className="mt-4">
          {phase === "after" ? "Thank you to our founding partners." : "Founding session partners."}
        </Display>
        <p className="mt-4 max-w-[54ch] font-switzer text-[16px] leading-[1.45] tracking-[-0.32px] text-black/80 lg:text-[18px]">
          Each session has one founding partner who shows a product for 10 minutes. Every sponsored
          session is labelled.
        </p>

        {publicPartners.length > 0 ? (
          <div className="mt-6 flex flex-wrap gap-3">
            {publicPartners.map((p) => (
              <PartnerLogoCard
                key={p.id || p.name}
                name={p.name}
                logoUrl={p.logoUrl}
                sessionN={p.sessionN}
                tagline={p.tagline}
              />
            ))}
          </div>
        ) : phase === "after" && activePartners.length > 0 ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {activePartners.map((partner) => (
              <span
                key={partner}
                className="border border-black bg-[#f4ebff] px-3 py-1.5 font-space-mono text-[13px] font-bold uppercase text-black"
              >
                {partner}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {configFlags.showSponsorForm ? (
        <div className="flex flex-col items-stretch lg:flex-row">
          <Panel
            title="Founding Partners"
            cta="Become a founding partner"
            body="Each session has one founding partner who shows a product for 10 minutes. Every sponsored session is labelled on the programme and on screen."
            extra={[
              "One founding partner per session",
              "10-minute labelled walkthrough",
              "Builder Directory & post-summit inclusion",
            ]}
            inquiryKind="partner"
            accent="#e5b5ff"
            shade="#C79FF5"
            blobClass="-top-[18%] right-[2%] h-[72%] w-[86%] rotate-[-6deg]"
          />
          <Panel
            title="Country Leads"
            cta="Apply as a country lead"
            body="Country Leads connect their local AEC community to one pan-African stage across Africa."
            extra={[
              "Local meet-ups around the summit",
              "Speaker and session nominations",
              "A named lead per country",
            ]}
            inquiryKind="country_lead"
            accent="#e2ff51"
            shade="#BFED53"
            blobClass="-top-[14%] right-[-4%] h-[78%] w-[92%] rotate-[8deg]"
          />
        </div>
      ) : (
        <div className="border-t border-black/10 bg-[#f6f6f6] px-4 py-8 md:px-8 lg:px-[30px]">
          <p className="font-space-mono text-[13px] uppercase text-black/70">
            Partner and Country Lead applications are currently paused.
          </p>
        </div>
      )}
    </section>
  );
}
