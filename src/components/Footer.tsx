import { useState } from "react";
import { Instagram, Plus } from "./Icon";

const LINKS = [
  { label: "Next Art AI", href: "#about" },
  { label: "Hoban Cultural Foundation", href: "#about" },
  { label: "Overview", href: "#" },
  { label: "Apply", href: "#" },
  { label: "Notice", href: "#notice" },
  { label: "FAQ", href: "#" },
  { label: "VOTE", href: "#" },
  { label: "EXHIBITION", href: "#exhibition" },
  { label: "History", href: "#" },
  { label: "Winners", href: "#archive" },
];

const FAMILY = [
  { label: "HOBAN CULTURAL FOUNDATION", href: "https://hobancf.or.kr/" },
  { label: "HOBAN CONSTRUCTION", href: "https://www.ihoban.co.kr/web" },
  { label: "HOBAN SCHOLARSHIP FOUNDATION", href: "https://www.hobansf.or.kr/main.do" },
  { label: "HOBAN ARTRIUM", href: "https://hobanartrium.co.kr/" },
  { label: "HOBAN ARTIST AWARDS", href: "https://hobanartist.com/" },
  { label: "H ART LAB", href: "https://www.h-art-lab.co.kr/" },
];

function FamilySite() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative w-fit self-start">
      {open && (
        <div className="absolute bottom-full left-0 mb-2 flex w-max min-w-[120px] flex-col gap-3 border border-[#222222] bg-white p-2">
          {FAMILY.map((f) => (
            <a
              key={f.label}
              href={f.href}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit text-[15px] leading-[15px] font-medium tracking-[-0.5px] text-[#1a1a1a]"
            >
              {f.label}
            </a>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 font-switzer text-[17px] font-semibold tracking-[-0.24px]"
      >
        <span className="underline">FAMILY SITE</span>
        <Plus className={`size-4 transition-transform ${open ? "rotate-45" : ""}`} />
      </button>
    </div>
  );
}

export default function Footer() {
  return (
    <footer className="bg-[#121212] text-white">
      <div className="hidden min-h-[200px] lg:grid lg:grid-cols-4">
        <div className="flex flex-1 flex-col gap-4 border-r border-[#383838] px-10 py-6">
          <div className="font-switzer text-[24px] leading-[1.1] font-semibold tracking-[-0.72px]">
            <p>AI ART AWARD</p>
            <p>NEXT ART AI</p>
          </div>
          <p className="text-[15px] font-semibold tracking-[-0.3px]">HOBAN CULTURAL FOUNDATION</p>
        </div>

        <div className="flex flex-1 flex-col gap-[22px] border-r border-[#383838] p-6">
          <div className="flex flex-col gap-2.5 text-[15px] leading-[1.4] tracking-[-0.3px]">
            <p>943, Sangmu-daero, Seo-gu, Jeonnam-Gwangju Special Metropolitan City, Republic of Korea</p>
            <p>E. contact@next-art-ai.com</p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://www.instagram.com/next_art_ai/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white bg-[#0a0a0a] text-white transition-colors hover:bg-[#6408CD]"
            >
              <Instagram />
            </a>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-6 border-r border-[#383838] p-6">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {LINKS.map((l, i) => (
              <span key={l.label} className="flex items-center gap-x-2.5">
                <a
                  href={l.href}
                  className="text-[15px] tracking-[-0.3px] whitespace-nowrap uppercase transition-opacity hover:opacity-70"
                >
                  {l.label}
                </a>
                {i < LINKS.length - 1 && <span aria-hidden="true" className="h-3 w-px bg-white/40" />}
              </span>
            ))}
          </div>
          <FamilySite />
        </div>

        <div className="flex flex-1 flex-col gap-5 border-r border-[#383838] p-6">
          <p className="text-[15px] tracking-[-0.3px]">
            <a href="#" className="cursor-pointer transition-opacity hover:opacity-70">
              Terms of Use
            </a>
            <span aria-hidden="true" className="px-2 text-[#808080]">|</span>
            <a href="#" className="cursor-pointer transition-opacity hover:opacity-70">
              Privacy Policy
            </a>
          </p>
          <p className="text-[15px] tracking-[-0.3px] text-[#b3b3b3]">COPYRIGHT © 2026 HOBAN ALL RIGHTS RESERVED.</p>
        </div>
      </div>

      <div className="flex flex-col gap-6 px-4 py-8 lg:hidden">
        <div className="font-switzer text-[22px] leading-[1.1] font-semibold tracking-[-0.66px]">
          <p>AI ART AWARD</p>
          <p>NEXT ART AI</p>
        </div>
        <p className="text-[13px] font-semibold tracking-[-0.26px]">HOBAN CULTURAL FOUNDATION</p>
        <div className="flex flex-col gap-1.5 text-[13px] leading-[1.4] tracking-[-0.26px] text-[#ededed]">
          <p>943, Sangmu-daero, Seo-gu, Jeonnam-Gwangju Special Metropolitan City, Republic of Korea</p>
          <p>E. contact@next-art-ai.com</p>
        </div>
        <a
          href="https://www.instagram.com/next_art_ai/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Instagram"
          className="flex size-7 w-7 items-center justify-center rounded-full border border-white bg-[#0a0a0a]"
        >
          <Instagram />
        </a>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#383838] pt-5">
          {LINKS.map((l, i) => (
            <span key={l.label} className="flex items-center gap-x-2">
              <a href={l.href} className="text-[12px] tracking-[-0.24px] uppercase text-[#ededed]">
                {l.label}
              </a>
              {i < LINKS.length - 1 && <span aria-hidden="true" className="h-2.5 w-px bg-white/30" />}
            </span>
          ))}
        </div>
        <FamilySite />
        <div className="flex flex-col gap-2 border-t border-[#383838] pt-5 text-[12px] tracking-[-0.24px]">
          <p>
            <a href="#">Terms of Use</a>
            <span aria-hidden="true" className="px-2 text-[#808080]">|</span>
            <a href="#">Privacy Policy</a>
          </p>
          <p className="text-[#b3b3b3]">COPYRIGHT © 2026 HOBAN ALL RIGHTS RESERVED.</p>
        </div>
      </div>
    </footer>
  );
}
