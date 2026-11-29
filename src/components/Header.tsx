import { useEffect, useState } from "react";

const NAV = [
  {
    label: "ABOUT",
    items: [
      { label: "Next Art AI", href: "#about" },
      { label: "Hoban Cultural Foundation", href: "#about" },
    ],
  },
  {
    label: "APPLY",
    items: [
      { label: "Overview", href: "#" },
      { label: "Apply", href: "#" },
    ],
  },
  {
    label: "NOTICE",
    items: [
      { label: "Notice", href: "#notice" },
      { label: "FAQ", href: "#" },
    ],
  },
  { label: "VOTE" },
  { label: "EXHIBITION", href: "#exhibition" },
  {
    label: "ARCHIVE",
    items: [
      { label: "History", href: "#" },
      { label: "Winners", href: "#archive" },
    ],
  },
];

function DesktopHeader() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 hidden p-[15px] pr-[32px] lg:block">
      <a
        href="#top"
        className="pointer-events-auto inline-flex h-11 items-center justify-center rounded-full border border-black bg-white px-[18px] font-space-grotesk text-[19px] font-medium tracking-[-0.4px] text-black transition-colors hover:bg-black hover:text-white"
      >
        HOME
      </a>

      <nav className="pointer-events-auto absolute top-0 left-[calc(40%+40px)] flex h-[56px] items-center gap-2.5">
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

      <div className="pointer-events-auto absolute top-0 right-[32px] flex h-[56px] items-center gap-6 font-space-grotesk text-[17px] tracking-[-0.34px] text-[#1e1e1e]">
        <div className="inline-flex items-center">
          <button type="button" className="cursor-pointer uppercase leading-none transition-opacity hover:opacity-60">
            ko
          </button>
          <span aria-hidden="true" className="mx-[5px] h-5 w-px bg-[#ccc] opacity-30" />
          <button type="button" className="cursor-pointer uppercase leading-none transition-opacity hover:opacity-60">
            en
          </button>
        </div>
        <span aria-hidden="true" className="h-5 w-px bg-current opacity-50" />
        <a
          href="#"
          className="cursor-pointer leading-[25.5px] font-bold tracking-[-0.34px] whitespace-nowrap transition-opacity hover:opacity-60"
        >
          LOGIN
        </a>
      </div>
    </header>
  );
}

function MobileHeader() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-50 flex h-[41px] items-center justify-between border-b border-black bg-white px-3 lg:hidden">
        <a href="#top" className="font-space-grotesk text-[19px] font-medium tracking-[-0.28px] text-black">
          HOME
        </a>
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center font-dm-sans text-[14px] tracking-[-0.28px] text-black">
            <button type="button" className="cursor-pointer uppercase leading-none">
              ko
            </button>
            <span aria-hidden="true" className="mx-[5px] h-5 w-px bg-[#ccc] opacity-30" />
            <button type="button" className="cursor-pointer uppercase leading-none">
              en
            </button>
          </div>
          <button
            type="button"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="relative h-[14px] w-[50px]"
          >
            <span
              className="absolute top-px right-0 h-[2px] w-[50px] origin-right bg-black transition-transform"
              style={{ transform: open ? "rotate(-20deg)" : "none" }}
            />
            <span
              className="absolute right-0 bottom-px h-[2px] w-[50px] origin-right bg-black transition-transform"
              style={{ transform: open ? "rotate(20deg)" : "none" }}
            />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-x-0 top-[41px] bottom-0 z-40 overflow-y-auto bg-white px-4 pt-6 pb-10 lg:hidden">
          {["ABOUT", "APPLY", "NOTICE", "VOTE", "EXHIBITION", "ARCHIVE"].map((label) => (
            <a
              key={label}
              href="#"
              className="block border-b border-black/10 py-4 font-jost text-[32px] tracking-[-0.6px]"
              onClick={() => setOpen(false)}
            >
              {label}
            </a>
          ))}
          <a href="#" className="mt-6 block font-space-grotesk text-[17px] font-bold">
            LOGIN
          </a>
        </div>
      )}
    </>
  );
}

export default function Header() {
  return (
    <>
      <DesktopHeader />
      <MobileHeader />
    </>
  );
}
