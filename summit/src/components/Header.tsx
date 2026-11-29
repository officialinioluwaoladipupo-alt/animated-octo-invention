import { useEffect, useState } from "react";
import { useFlow } from "../flow";
import { useSummit } from "../store";

const NAV: {
  label: string;
  href?: string;
  items?: { label: string; href: string }[];
}[] = [
  {
    label: "THESIS",
    items: [
      { label: "The thesis", href: "#thesis" },
      { label: "Who it's for", href: "#faq" },
    ],
  },
  {
    label: "PROGRAMME",
    items: [
      { label: "Build Day", href: "#sessions" },
      { label: "Main summit", href: "#sessions" },
      { label: "After the summit", href: "#sessions" },
    ],
  },
  {
    label: "PASSES",
    items: [
      { label: "Free Live", href: "#passes" },
      { label: "Standard", href: "#passes" },
      { label: "Pro", href: "#passes" },
    ],
  },
  { label: "SPEAKERS", href: "#speakers" },
  { label: "PARTNERS", href: "#partners" },
  { label: "FAQ", href: "#faq" },
];

function DesktopHeader() {
  const { open } = useFlow();
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 hidden p-[15px] pr-[32px] xl:block">
      <a
        href="#top"
        className="pointer-events-auto inline-flex h-11 items-center justify-center rounded-full border border-black bg-white px-[18px] font-space-grotesk text-[19px] font-medium tracking-[-0.4px] text-black transition-colors hover:bg-black hover:text-white"
      >
        HOME
      </a>

      <nav className="pointer-events-auto absolute top-[15px] left-1/2 flex h-[46px] -translate-x-1/2 items-center gap-2.5 rounded-full bg-white/90 px-3 backdrop-blur-sm">
        {NAV.map((item) => (
          <div key={item.label} className="group/nav relative">
            <a
              href={item.href ?? "#"}
              className="relative inline-flex h-full items-center justify-center overflow-hidden rounded-[50%] px-2.5 py-1.5 font-space-grotesk text-[19px] leading-none font-medium tracking-[-0.5px] text-[#1a1a1a]"
            >
              <span className="absolute inset-0 rounded-[50%] bg-white opacity-0 ring-[1.3px] ring-[#D5B6FA] ring-inset transition-opacity duration-200 group-hover:opacity-100 group-hover/nav:opacity-100" />
              <span className="relative">{item.label}</span>
            </a>
            {item.items && (
              <div className="invisible absolute top-full left-0 z-10 flex flex-col items-start gap-1 pt-2 opacity-0 transition-opacity group-hover/nav:visible group-hover/nav:opacity-100">
                {item.items.map((sub) => (
                  <a
                    key={sub.label}
                    href={sub.href}
                    className="block border border-[#222] bg-white px-[6px] pt-[3px] pb-[2px] text-left font-space-grotesk text-[16px] leading-[1.5] font-medium tracking-[-0.02em] whitespace-nowrap text-black transition-colors duration-300 ease-out hover:bg-black hover:text-white"
                  >
                    {sub.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="pointer-events-auto absolute top-[15px] right-[32px] flex h-[46px] items-center gap-6 rounded-full bg-white/90 px-4 font-space-grotesk text-[17px] tracking-[-0.34px] text-[#1e1e1e] backdrop-blur-sm">
        <span className="inline-flex items-center uppercase leading-none">en</span>
        <span aria-hidden="true" className="h-5 w-px bg-current opacity-50" />
        <button
          type="button"
          onClick={() => open({ kind: "lookup" })}
          className="cursor-pointer leading-[25.5px] font-bold tracking-[-0.34px] whitespace-nowrap uppercase transition-opacity hover:opacity-60"
        >
          My pass
        </button>
      </div>
    </header>
  );
}

function MobileHeader() {
  const { open } = useFlow();
  const { phase } = useSummit();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-0 z-50 flex h-[41px] items-center justify-between border-b border-black bg-white px-3 xl:hidden">
        <a
          href="#top"
          className="font-space-grotesk text-[19px] font-medium tracking-[-0.28px] text-black"
        >
          HOME
        </a>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center font-dm-sans text-[14px] tracking-[-0.28px] text-black uppercase">
            en
          </span>
          <button
            type="button"
            aria-label="Menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
            className="relative h-[14px] w-[50px]"
          >
            <span
              className="absolute top-px right-0 h-[2px] w-[50px] origin-right bg-black transition-transform"
              style={{ transform: menuOpen ? "rotate(-20deg)" : "none" }}
            />
            <span
              className="absolute right-0 bottom-px h-[2px] w-[50px] origin-right bg-black transition-transform"
              style={{ transform: menuOpen ? "rotate(20deg)" : "none" }}
            />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-x-0 top-[41px] bottom-0 z-40 overflow-y-auto bg-white px-4 pt-6 pb-10 xl:hidden">
          {NAV.map((item) => (
            <a
              key={item.label}
              href={item.href ?? "#sessions"}
              onClick={() => setMenuOpen(false)}
              className="block border-b border-black/10 py-4 font-jost text-[32px] tracking-[-0.6px]"
            >
              {item.label}
            </a>
          ))}
          <div className="mt-6 flex flex-col gap-4">
            <button
              type="button"
              onClick={() => {
                open({ kind: "lookup" });
                setMenuOpen(false);
              }}
              className="text-left font-space-grotesk text-[17px] font-bold uppercase"
            >
              My pass
            </button>
            <p className="font-space-mono text-[11px] text-black/40">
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
