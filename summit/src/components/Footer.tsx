import { useState } from "react";
import { CONTACT_EMAIL, DATES } from "../config";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { ArrowUpRight, Plus } from "./Icon";

const LINKS = [
  { label: "Thesis", href: "#thesis" },
  { label: "Programme", href: "#sessions" },
  { label: "Passes", href: "#passes" },
  { label: "Speakers", href: "#speakers" },
  { label: "Partners", href: "#partners" },
  { label: "FAQ", href: "#faq" },
];

const EVENT = [
  { label: "BUILD DAY · 21 AUG 2027", href: "#sessions" },
  { label: "MAIN SUMMIT · 17–18 SEPT 2027", href: "#sessions" },
  { label: "PASSES & PRICES", href: "#passes" },
  { label: "FOUNDING PARTNERS", href: "#partners" },
];

function EventMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative w-fit self-start">
      {open && (
        <div className="absolute bottom-full left-0 mb-2 flex w-max min-w-[120px] flex-col gap-3 border border-[#222222] bg-white p-2">
          {EVENT.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="w-fit text-[15px] leading-[15px] font-medium tracking-[-0.5px] text-[#1a1a1a]"
            >
              {item.label}
            </a>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-1.5 font-switzer text-[17px] font-semibold tracking-[-0.24px]"
      >
        <span className="underline">EVENT</span>
        <Plus className={`size-4 transition-transform ${open ? "rotate-45" : ""}`} />
      </button>
    </div>
  );
}

export function Footer() {
  const { toast, phase } = useSummit();
  const { open } = useFlow();

  const policy = (name: string) =>
    toast(`${name} publishes before tickets open. Email us and we'll send a copy.`, "info");

  return (
    <footer className="bg-[#121212] text-white">
      <div className="hidden min-h-[200px] lg:grid lg:grid-cols-4">
        <div className="flex flex-1 flex-col gap-4 border-r border-[#383838] px-10 py-6">
          <div className="font-switzer text-[24px] leading-[1.1] font-semibold tracking-[-0.72px]">
            <p>CTRL BUILD</p>
            <p>SUMMIT 2027</p>
          </div>
          <p className="text-[15px] font-semibold tracking-[-0.3px]">
            THE THINKING ARCHITECT LTD
          </p>
          <p className="mt-auto font-space-mono text-[10px] uppercase tracking-[-0.2px] text-white/35">
            Phase {phase === "waitlist" ? "01" : phase === "open" ? "02" : phase === "live" ? "03" : "04"} / 04
          </p>
        </div>

        <div className="flex flex-1 flex-col gap-[22px] border-r border-[#383838] p-6">
          <div className="flex flex-col gap-2.5 text-[15px] leading-[1.4] tracking-[-0.3px]">
            <p>Virtual · YouTube + Zoom</p>
            <p>{DATES.buildDay}</p>
            <p>{DATES.summit}</p>
            <p>E. {CONTACT_EMAIL}</p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              aria-label="Email the summit team"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white bg-[#0a0a0a] text-white transition-colors hover:bg-[#6408CD]"
            >
              <ArrowUpRight className="size-4" />
            </a>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-6 border-r border-[#383838] p-6">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {LINKS.map((link, index) => (
              <span key={link.label} className="flex items-center gap-x-2.5">
                <a
                  href={link.href}
                  className="text-[15px] tracking-[-0.3px] whitespace-nowrap uppercase transition-opacity hover:opacity-70"
                >
                  {link.label}
                </a>
                {index < LINKS.length - 1 && (
                  <span aria-hidden="true" className="h-3 w-px bg-white/40" />
                )}
              </span>
            ))}
          </div>
          <EventMenu />
          <button
            type="button"
            onClick={() => open({ kind: "lookup" })}
            className="w-fit text-left text-[15px] tracking-[-0.3px] uppercase transition-opacity hover:opacity-70"
          >
            Already paid? Enter email
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-5 p-6">
          <p className="text-[15px] tracking-[-0.3px]">
            <button
              type="button"
              onClick={() => policy("Terms of use")}
              className="cursor-pointer transition-opacity hover:opacity-70"
            >
              Terms of Use
            </button>
            <span aria-hidden="true" className="px-2 text-[#808080]">
              |
            </span>
            <button
              type="button"
              onClick={() => policy("Privacy policy")}
              className="cursor-pointer transition-opacity hover:opacity-70"
            >
              Privacy Policy
            </button>
          </p>
          <p className="text-[15px] tracking-[-0.3px] text-[#b3b3b3]">
            COPYRIGHT © 2027 THE THINKING ARCHITECT LTD. ALL RIGHTS RESERVED.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6 px-4 py-8 lg:hidden">
        <div className="font-switzer text-[22px] leading-[1.1] font-semibold tracking-[-0.66px]">
          <p>CTRL BUILD</p>
          <p>SUMMIT 2027</p>
        </div>
        <p className="text-[13px] font-semibold tracking-[-0.26px]">
          THE THINKING ARCHITECT LTD
        </p>
        <div className="flex flex-col gap-1.5 text-[13px] leading-[1.4] tracking-[-0.26px] text-[#ededed]">
          <p>Virtual · YouTube + Zoom</p>
          <p>{DATES.buildDay}</p>
          <p>{DATES.summit}</p>
          <p>E. {CONTACT_EMAIL}</p>
        </div>
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          aria-label="Email the summit team"
          className="flex size-7 w-7 items-center justify-center rounded-full border border-white bg-[#0a0a0a]"
        >
          <ArrowUpRight className="size-3.5" />
        </a>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#383838] pt-5">
          {LINKS.map((link, index) => (
            <span key={link.label} className="flex items-center gap-x-2">
              <a
                href={link.href}
                className="text-[12px] tracking-[-0.24px] uppercase text-[#ededed]"
              >
                {link.label}
              </a>
              {index < LINKS.length - 1 && (
                <span aria-hidden="true" className="h-2.5 w-px bg-white/30" />
              )}
            </span>
          ))}
        </div>
        <EventMenu />
        <button
          type="button"
          onClick={() => open({ kind: "lookup" })}
          className="w-fit text-left text-[13px] tracking-[-0.26px] uppercase"
        >
          Already paid? Enter email
        </button>
        <div className="flex flex-col gap-2 border-t border-[#383838] pt-5 text-[12px] tracking-[-0.24px]">
          <p>
            <button type="button" onClick={() => policy("Terms of use")}>
              Terms of Use
            </button>
            <span aria-hidden="true" className="px-2 text-[#808080]">
              |
            </span>
            <button type="button" onClick={() => policy("Privacy policy")}>
              Privacy Policy
            </button>
          </p>
          <p className="text-[#b3b3b3]">
            COPYRIGHT © 2027 THE THINKING ARCHITECT LTD. ALL RIGHTS RESERVED.
          </p>
        </div>
      </div>
    </footer>
  );
}
