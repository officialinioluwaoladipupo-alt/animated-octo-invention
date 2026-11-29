import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowUpRight } from "./Icon";

type Variant = "solid" | "outline" | "ghost";

const VARIANTS: Record<Variant, string> = {
  solid:
    "border border-[#2c2c2c] bg-[#2c2c2c] text-[#e2ff51] hover:bg-black hover:text-[#e2ff51]",
  outline:
    "border border-[#383838] bg-white text-black hover:bg-[#121212] hover:text-white",
  ghost: "border border-transparent text-black/60 hover:text-black",
};

const BASE =
  "inline-flex items-center justify-center gap-2 px-4 py-3 font-space-grotesk text-[15px] leading-none font-bold tracking-[-0.2px] transition-colors duration-300 disabled:cursor-not-allowed disabled:opacity-40";

export function Button({
  children,
  variant = "solid",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: Variant;
}) {
  return (
    <button className={`${BASE} ${VARIANTS[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  children,
  variant = "solid",
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  className?: string;
}) {
  return (
    <a href={href} className={`${BASE} ${VARIANTS[variant]} ${className}`}>
      {children}
    </a>
  );
}

/** The lime-on-black arrow button used all over the original. */
export function BlackCta({
  children,
  onClick,
  href,
  className = "",
  large = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  className?: string;
  large?: boolean;
}) {
  const classes = `group/cta relative inline-flex shrink-0 items-center gap-2 overflow-hidden border border-[#2c2c2c] bg-[#2c2c2c] font-space-grotesk font-bold tracking-[-0.22px] text-[#e2ff51] transition-colors duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] hover:text-black ${
    large
      ? "py-[3px] pr-[3px] pl-3 text-[22px]"
      : "py-1 pr-1.5 pl-3 text-[15px] lg:text-[18px]"
  } ${className}`;

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="absolute inset-0 origin-left scale-x-0 bg-[#e2ff51] transition-transform duration-[400ms] ease-[cubic-bezier(0.7,-0.01,0.56,1)] group-hover/cta:scale-x-100"
      />
      <span className="relative z-10">{children}</span>
      <ArrowUpRight className="relative z-10 size-[18px]" />
    </>
  );

  if (href) {
    return (
      <a href={href} className={classes}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={classes}>
      {inner}
    </button>
  );
}

/** Space Mono kicker, e.g. "01 / The thesis". */
export function SectionLabel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`font-space-mono text-[12px] leading-[1.3] tracking-[-0.36px] text-black lg:text-[13px] lg:tracking-[-0.39px] ${className}`}
    >
      {children}
    </p>
  );
}

/** Jost display headline. */
export function Display({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={`font-jost text-[36px] leading-[1.15] font-normal tracking-[-0.72px] text-[#121212] md:text-[56px] md:tracking-[-1.2px] lg:text-[80px] lg:leading-[1.25] lg:tracking-[-2px] ${className}`}
    >
      {children}
    </h2>
  );
}

export function TickerBand({ text }: { text: string }) {
  return (
    <div className="w-full overflow-hidden border-y border-[#303030] bg-[#e2ff52] py-[7.5px] text-[18px] font-semibold tracking-[-0.54px] text-[#1e1e1e]">
      <div className="ticker flex w-max">
        {[0, 1].map((i) => (
          <div
            key={i}
            aria-hidden={i === 1}
            className="flex shrink-0 items-center gap-6 pr-6"
          >
            {[0, 1, 2, 3].map((j) => (
              <div key={j} className="shrink-0 whitespace-nowrap">
                {text}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
