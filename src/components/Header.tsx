import { useEffect, useMemo, useState } from "react";
import { BRAND_LOGOS } from "../data/media";
import { useFlow } from "../flow";
import { stateButtonCta } from "../lib/cta";
import { useSummit } from "../store";

type NavItem = {
  label: string;
  href: string;
};

function DesktopHeader() {
  const { open, openAdmin, run } = useFlow();
  const { user, isAdmin, attendee, phase, topicsReleased, speakersReleased } = useSummit();
  const stateCta = stateButtonCta(phase, attendee.status);

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [{ label: "About", href: "#about" }];
    if (topicsReleased) items.push({ label: "Programme", href: "#programme" });
    items.push({ label: "Passes", href: "#passes" });
    if (speakersReleased) items.push({ label: "Speakers", href: "#speakers" });
    items.push({ label: "Partners", href: "#partners" });
    items.push({ label: "FAQ", href: "#faq" });
    return items;
  }, [topicsReleased, speakersReleased]);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 hidden p-[15px] pr-[32px] xl:block">
      <a
        href="#top"
        aria-label="[CTRL] + BUILD home"
        className="group pointer-events-auto inline-flex h-11 items-center justify-center rounded-full border border-black bg-white px-4 transition-colors hover:bg-[#111111]"
      >
        <img
          src={BRAND_LOGOS.wordmarkHorizontalBlack}
          alt="[CTRL] + BUILD"
          className="h-[22px] w-auto group-hover:hidden"
        />
        <img
          src={BRAND_LOGOS.wordmarkHorizontalBone}
          alt=""
          aria-hidden="true"
          className="hidden h-[22px] w-auto group-hover:block"
        />
      </a>

      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto absolute top-[15px] left-1/2 flex h-[46px] -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-4 shadow-sm backdrop-blur-sm"
      >
        {navItems.map((item) => (
          <a
            key={item.label}
            href={item.href}
            className="group relative inline-flex h-full items-center justify-center overflow-hidden rounded-[50%] px-2.5 py-1.5 font-space-grotesk text-[18px] leading-none font-medium tracking-[-0.4px] text-[#1a1a1a] whitespace-nowrap"
          >
            <span className="absolute inset-0 rounded-[50%] bg-white opacity-0 ring-[1.3px] ring-[#D5B6FA] ring-inset transition-opacity duration-200 group-hover:opacity-100" />
            <span className="relative">{item.label}</span>
          </a>
        ))}
      </nav>

      <div className="pointer-events-auto absolute top-[15px] right-[32px] flex h-[46px] items-center gap-3 rounded-full bg-white/95 px-3 font-space-grotesk text-[15px] tracking-[-0.25px] text-[#1e1e1e] shadow-sm backdrop-blur-sm">
        {isAdmin ? (
          <>
            <button
              type="button"
              onClick={openAdmin}
              className="cursor-pointer rounded-full bg-[#6408cd] px-3 py-1 font-space-mono text-[12px] font-bold uppercase tracking-[-0.2px] text-white transition-colors hover:bg-black"
            >
              Admin CMS
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-black/25" />
          </>
        ) : null}

        <button
          type="button"
          onClick={() => open({ kind: "lookup" })}
          className="cursor-pointer px-1.5 font-space-mono text-[12px] font-bold uppercase tracking-[-0.2px] text-black/75 transition-colors hover:text-black"
        >
          {user ? "My pass" : "Sign in"}
        </button>

        <button
          type="button"
          onClick={() => run(stateCta)}
          className="cursor-pointer rounded-full bg-[#121212] px-4 py-1.5 font-space-grotesk text-[14px] font-bold tracking-[-0.2px] text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white whitespace-nowrap"
        >
          {stateCta.label}
        </button>
      </div>
    </header>
  );
}

function MobileHeader() {
  const { open, openAdmin, run } = useFlow();
  const { phase, isAdmin, user, attendee, topicsReleased, speakersReleased } = useSummit();
  const [menuOpen, setMenuOpen] = useState(false);
  const stateCta = stateButtonCta(phase, attendee.status);

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [{ label: "About", href: "#about" }];
    if (topicsReleased) items.push({ label: "Programme", href: "#programme" });
    items.push({ label: "Passes", href: "#passes" });
    if (speakersReleased) items.push({ label: "Speakers", href: "#speakers" });
    items.push({ label: "Partners", href: "#partners" });
    items.push({ label: "FAQ", href: "#faq" });
    return items;
  }, [topicsReleased, speakersReleased]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    if (menuOpen) document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    if (menuOpen) document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-0 z-50 flex h-[52px] items-center justify-between border-b border-black bg-white px-3 xl:hidden">
        <a
          href="#top"
          aria-label="[CTRL] + BUILD home"
          className="inline-flex min-h-[44px] items-center gap-2"
        >
          <img
            src={BRAND_LOGOS.iconBoneOnBlack}
            alt=""
            aria-hidden="true"
            className="size-7 shrink-0"
          />
          <img
            src={BRAND_LOGOS.wordmarkHorizontalBlack}
            alt="[CTRL] + BUILD"
            className="h-[20px] w-auto"
          />
        </a>

        <div className="flex items-center gap-2">
          {isAdmin ? (
            <button
              type="button"
              onClick={openAdmin}
              className="rounded-full bg-[#6408cd] px-2.5 py-1 font-space-mono text-[12px] font-bold uppercase text-white"
            >
              CMS
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => run(stateCta)}
            className="rounded-full bg-[#121212] px-3 py-1.5 font-space-grotesk text-[12px] font-bold text-[#e2ff51] whitespace-nowrap"
          >
            {stateCta.label}
          </button>
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
            className="relative flex min-h-[44px] w-[44px] items-center justify-center"
          >
            <span className="relative block h-[14px] w-[34px]">
              <span
                className="absolute top-px right-0 h-[2px] w-[34px] origin-right bg-black transition-transform"
                style={{ transform: menuOpen ? "rotate(-20deg)" : "none" }}
              />
              <span
                className="absolute right-0 bottom-px h-[2px] w-[34px] origin-right bg-black transition-transform"
                style={{ transform: menuOpen ? "rotate(20deg)" : "none" }}
              />
            </span>
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-x-0 top-[52px] bottom-0 z-40 overflow-y-auto bg-white px-4 pt-4 pb-10 xl:hidden">
          {navItems.map((item) => (
            <div key={item.label} className="border-b border-black/15 py-3">
              <a
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="block font-jost text-[30px] tracking-[-0.6px] text-black"
              >
                {item.label}
              </a>
            </div>
          ))}
          <div className="mt-6 flex flex-col gap-4">
            <button
              type="button"
              onClick={() => {
                open({ kind: "lookup" });
                setMenuOpen(false);
              }}
              className="text-left font-space-grotesk text-[17px] font-bold uppercase text-black"
            >
              {user ? "My pass & vault" : "Already registered or paid? Sign in"}
            </button>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  openAdmin();
                  setMenuOpen(false);
                }}
                className="w-fit bg-[#6408cd] px-3.5 py-2 font-space-mono text-[13px] font-bold uppercase text-white"
              >
                Open Admin CMS
              </button>
            ) : null}
            <p className="font-space-mono text-[13px] text-black/70">
              PHASE {phase === "waitlist" ? "01" : phase === "open" ? "02" : phase === "live" ? "03" : "04"}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

export function Header() {
  return (
    <>
      <DesktopHeader />
      <MobileHeader />
    </>
  );
}
