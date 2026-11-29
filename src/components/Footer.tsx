import { useMemo, useState } from "react";
import { DATES } from "../config";
import { BRAND_LOGOS } from "../data/media";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { ArrowUpRight } from "./Icon";

const COOKIE_DISMISSED_KEY = "ctrlbuild.cookieDismissed.v3";

export function CookieNotice() {
  const { open } = useFlow();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(COOKIE_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(COOKIE_DISMISSED_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed right-3 bottom-3 left-3 z-40 mx-auto flex max-w-[680px] flex-wrap items-center justify-between gap-3 border border-[#383838] bg-[#121212] px-4 py-3 text-white shadow-lg"
    >
      <p className="font-switzer text-[13px] leading-[1.4] text-white/90">
        We use only the cookies we need to run the site. No ads, no tracking.{" "}
        <button
          type="button"
          onClick={() => open({ kind: "legal", doc: "privacy" })}
          className="cursor-pointer underline underline-offset-4 hover:text-[#e2ff51]"
        >
          Privacy policy
        </button>
        .
      </p>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 cursor-pointer bg-[#e2ff51] px-3 py-1 font-space-mono text-[12px] font-bold uppercase text-black transition-colors hover:bg-white"
      >
        Okay
      </button>
    </div>
  );
}

export function Footer() {
  const { contactEmail, isAdmin, topicsReleased, speakersReleased } = useSummit();
  const { open, openAdmin } = useFlow();

  const navLinks = useMemo(() => {
    const items = [{ label: "About", href: "#about" }];
    if (topicsReleased) items.push({ label: "Programme", href: "#programme" });
    items.push({ label: "Passes", href: "#passes" });
    if (speakersReleased) items.push({ label: "Speakers", href: "#speakers" });
    items.push({ label: "Partners", href: "#partners" });
    items.push({ label: "FAQ", href: "#faq" });
    return items;
  }, [topicsReleased, speakersReleased]);

  return (
    <footer className="bg-[#121212] text-white">
      <div className="mx-auto grid gap-8 px-4 py-10 md:px-8 lg:grid-cols-4 lg:px-10 lg:py-12">
        <div className="flex flex-col justify-between gap-4 border-b border-[#383838] pb-6 lg:border-r lg:border-b-0 lg:pr-8 lg:pb-0">
          <div>
            <img
              src={BRAND_LOGOS.wordmarkStackedBone}
              alt="[CTRL] + BUILD"
              className="h-[52px] w-auto object-contain object-left"
            />
            <p className="mt-3 font-switzer text-[14px] text-white/85">
              An initiative by <strong>The Thinking Architect LTD</strong>
            </p>
          </div>
          <p className="font-space-mono text-[12px] uppercase tracking-[-0.18px] text-white/70">
            {DATES.dateLine}
          </p>
        </div>

        <div className="flex flex-col gap-3 border-b border-[#383838] pb-6 lg:border-r lg:border-b-0 lg:pr-8 lg:pb-0">
          <p className="font-space-mono text-[12px] uppercase text-white/60">Contact</p>
          <a
            href={`mailto:${contactEmail}`}
            className="inline-flex w-fit items-center gap-1.5 font-switzer text-[15px] text-white underline underline-offset-4 hover:text-[#e2ff51]"
          >
            {contactEmail}
            <ArrowUpRight className="size-4" />
          </a>
          <div className="mt-2 flex flex-col items-start gap-2">
            <button
              type="button"
              onClick={() => open({ kind: "inquiry", inquiryKind: "partner" })}
              className="cursor-pointer font-switzer text-[14px] text-white/85 underline underline-offset-4 hover:text-[#e2ff51]"
            >
              Sponsor enquiries
            </button>
            <button
              type="button"
              onClick={() => open({ kind: "inquiry", inquiryKind: "country_lead" })}
              className="cursor-pointer font-switzer text-[14px] text-white/85 underline underline-offset-4 hover:text-[#e2ff51]"
            >
              Country Lead applications
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-[#383838] pb-6 lg:border-r lg:border-b-0 lg:pr-8 lg:pb-0">
          <p className="font-space-mono text-[12px] uppercase text-white/60">Navigate</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="font-switzer text-[14px] uppercase text-white/85 hover:text-[#e2ff51]"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => open({ kind: "lookup" })}
              className="cursor-pointer font-space-mono text-[12px] uppercase text-[#e2ff51] underline underline-offset-4 hover:text-white"
            >
              My pass &amp; vault
            </button>
            {isAdmin ? (
              <button
                type="button"
                onClick={openAdmin}
                className="cursor-pointer font-space-mono text-[12px] uppercase text-[#e5b5ff] underline underline-offset-4 hover:text-white"
              >
                Admin CMS
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 font-switzer text-[14px]">
            <button
              type="button"
              onClick={() => open({ kind: "legal", doc: "privacy" })}
              className="cursor-pointer text-white underline underline-offset-4 hover:text-[#e2ff51]"
            >
              Privacy
            </button>
            <span aria-hidden="true" className="text-white/40">
              ·
            </span>
            <button
              type="button"
              onClick={() => open({ kind: "legal", doc: "terms" })}
              className="cursor-pointer text-white underline underline-offset-4 hover:text-[#e2ff51]"
            >
              Terms
            </button>
          </div>
          <p className="font-space-mono text-[12px] uppercase tracking-[-0.18px] text-white/65">
            COPYRIGHT © 2027 THE THINKING ARCHITECT LTD. ALL RIGHTS RESERVED.
          </p>
        </div>
      </div>
    </footer>
  );
}
