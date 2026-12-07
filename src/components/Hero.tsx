import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AEC_LOCATIONS,
  CANONICAL_SHARE_HOST,
  DISCIPLINES,
  downloadSummitIcs,
  formatSessionTimes,
  tierName,
} from "../config";
import { BRAND_LOGOS, HERO_MEDIA } from "../data/media";
import { useFlow } from "../flow";
import { stateButtonCta, statusLine } from "../lib/cta";
import { resolveImageAssetUrl } from "../lib/media";
import { nat } from "../lib/text";
import { useSummit } from "../store";
import { ArrowUpRight, ChevronDown } from "./Icon";
import { BlackCta, Button, TickerBand } from "./ui";

const INPUT =
  "w-full border border-[#383838] bg-white px-3 py-2.5 font-space-mono text-[13px] text-black outline-none transition-colors focus:border-[#6408cd]";

function AutoPlayVideo({
  src,
  fallbackMp4,
  poster,
  className,
}: {
  src: string;
  fallbackMp4?: string;
  poster?: string;
  className: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    const play = () => {
      const p = el.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {});
      }
    };
    play();
    el.addEventListener("canplay", play);
    return () => el.removeEventListener("canplay", play);
  }, [src, fallbackMp4]);

  return (
    <video
      ref={ref}
      poster={poster}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      className={className}
    >
      <source src={src} type={src.endsWith(".webm") ? "video/webm" : "video/mp4"} />
      {fallbackMp4 ? <source src={fallbackMp4} type="video/mp4" /> : null}
    </video>
  );
}

function SummitLabel({ year }: { year: string }) {
  return (
    <span className="relative inline-flex self-start">
      <span className="bg-[#f4ebff] px-3 py-1.5 font-space-grotesk text-[16px] leading-none font-bold tracking-[-0.02em] text-[#1a1a1a] md:text-[22px]">
        PAN-AFRICAN AEC TECHNOLOGY SUMMIT · VIRTUAL · {year}
      </span>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[2px] bg-[#b98ee8]">
        <span className="absolute bottom-full -left-[2px] size-[6px] rounded-full bg-[#6408cd]" />
      </span>
      <span aria-hidden="true" className="absolute inset-y-0 right-0 w-[2px] bg-[#b98ee8]">
        <span className="absolute bottom-full -left-[2px] size-[6px] rounded-full bg-[#6408cd]" />
      </span>
    </span>
  );
}

function MarqueeBrandLogo({
  src,
  alt,
  fallbackText,
  subLabel,
  accentClass,
}: {
  src?: string;
  alt: string;
  fallbackText: string;
  subLabel: string;
  accentClass: string;
}) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = resolveImageAssetUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  return (
    <div className="flex h-[68px] min-w-[168px] shrink-0 flex-col items-center justify-center border-l border-black/15 px-5 lg:h-[112px] lg:min-w-[230px] lg:px-7">
      {resolvedSrc && !failed ? (
        <img
          key={resolvedSrc}
          src={resolvedSrc}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-h-[32px] max-w-[128px] object-contain grayscale contrast-125 lg:max-h-[48px] lg:max-w-[176px]"
        />
      ) : (
        <span className="max-w-[160px] truncate text-center font-jost text-[20px] leading-none font-medium tracking-[-0.4px] text-black lg:max-w-[210px] lg:text-[26px]">
          {fallbackText}
        </span>
      )}
      <span
        className={`mt-1.5 max-w-[160px] truncate font-space-mono text-[11px] leading-none uppercase tracking-[-0.2px] lg:max-w-[210px] lg:text-[12px] ${accentClass}`}
      >
        {subLabel}
      </span>
    </div>
  );
}

function Numbers() {
  const { seatCaps, sessions, configFlags, publicPartners, studios } = useSummit();
  const mainSessionsCount =
    sessions.filter((s) => s.day !== "Build Day" && s.n !== "BD").length || sessions.length;
  const numbers = configFlags.freeSummitMode
    ? [
        { value: "₦0", label: "All-Access Free" },
        { value: "Open", label: "Interactive Zoom" },
        { value: "Included", label: "Replays & Certificate" },
        { value: String(mainSessionsCount), label: "Sessions" },
      ]
    : [
        { value: seatCaps.free.toLocaleString("en-NG"), label: "Free live seats" },
        { value: seatCaps.standard.toLocaleString("en-NG"), label: "Standard Early Bird" },
        { value: seatCaps.pro.toLocaleString("en-NG"), label: "Pro Early Bird" },
        { value: String(mainSessionsCount), label: "Sessions" },
      ];

  const partnerSlides = useMemo(() => {
    const seen = new Set<string>();
    const list: { key: string; name: string; logoUrl?: string; subLabel: string }[] = [];
    for (const p of publicPartners) {
      const cleanName = (p.name || "").trim();
      if (!cleanName) continue;
      seen.add(cleanName.toLowerCase());
      list.push({
        key: `partner-${p.id || cleanName}`,
        name: cleanName,
        logoUrl: p.logoUrl || undefined,
        subLabel: p.logoUrl ? `${cleanName} · Partner` : p.sessionN ? `Partner · S${p.sessionN}` : "Founding Partner",
      });
    }
    for (const s of sessions) {
      if (!s.isPublished || !s.partner) continue;
      const pName = s.partner.trim();
      if (!pName || seen.has(pName.toLowerCase())) continue;
      seen.add(pName.toLowerCase());
      list.push({
        key: `sess-partner-${s.n}-${pName}`,
        name: pName,
        subLabel: `Partner · S${s.n}`,
      });
    }
    return list;
  }, [publicPartners, sessions]);

  const studioSlides = useMemo(
    () =>
      studios
        .filter((st) => st.approved && st.name)
        .map((st) => ({
          key: `studio-${st.id}`,
          name: st.name.trim(),
          logoUrl: st.logoUrl || undefined,
          subLabel: `${st.logoUrl ? `${st.name.trim()} · ` : "Studio · "}${st.seatCount} seats`,
        })),
    [studios],
  );

  const totalItemsPerLoop = numbers.length + partnerSlides.length + studioSlides.length;
  const repeatCount = Math.max(2, Math.min(6, Math.ceil(12 / Math.max(1, totalItemsPerLoop))));
  const hasBrandLogos = partnerSlides.length > 0 || studioSlides.length > 0;

  return (
    <div className="relative flex-1 pt-10 pb-6 lg:pt-14 lg:pb-8">
      <span className="absolute inset-x-0 top-0 h-px bg-black" />
      <span className="absolute inset-x-0 bottom-0 h-px bg-black" />
      <div className="absolute top-[14px] left-0 hidden font-space-mono text-[14px] leading-[1.3] tracking-[-0.3px] text-black/75 lg:block">
        {hasBrandLogos ? "By the numbers · Sponsors & Participating Studios" : "By the numbers"}
      </div>
      <div className="w-full overflow-hidden">
        <div className="ticker flex w-max">
          {[0, 1].map((i) => (
            <div key={i} aria-hidden={i === 1} className="flex shrink-0 items-center">
              {Array.from({ length: repeatCount }).map((_, j) => (
                <div key={j} className="flex shrink-0 items-center">
                  {numbers.map((item) => (
                    <div
                      key={`${j}-${item.label}`}
                      className="flex h-[68px] w-[156px] shrink-0 flex-col items-center justify-center px-3 lg:h-[112px] lg:w-[230px]"
                    >
                      <span className="font-jost text-[30px] leading-none font-medium tracking-[-0.6px] lg:text-[46px]">
                        {item.value}
                      </span>
                      <span className="mt-1.5 font-space-mono text-[12px] leading-none tracking-[-0.2px] text-black/75 lg:text-[13px]">
                        {item.label.toUpperCase()}
                      </span>
                    </div>
                  ))}
                  {partnerSlides.map((sp) => (
                    <MarqueeBrandLogo
                      key={`${j}-${sp.key}`}
                      src={sp.logoUrl}
                      alt={`${sp.name} — Founding Partner`}
                      fallbackText={sp.name}
                      subLabel={sp.subLabel}
                      accentClass="text-[#6408cd]"
                    />
                  ))}
                  {studioSlides.map((st) => (
                    <MarqueeBrandLogo
                      key={`${j}-${st.key}`}
                      src={st.logoUrl}
                      alt={`${st.name} — Participating Studio`}
                      fallbackText={st.name}
                      subLabel={st.subLabel}
                      accentClass="text-black/70"
                    />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScrollBadge({ target }: { target: string }) {
  return (
    <a
      href={target}
      aria-label="Scroll to next section"
      className="flex items-center justify-center rounded-[6px] bg-[#d5b6fa] transition-colors hover:bg-[#b67aff]"
      style={{ width: 44, height: 46 }}
    >
      <ChevronDown className="size-5 text-black/80" />
    </a>
  );
}

function WaitlistJoinCard() {
  const { user, signInWithGoogle, joinWaitlist, toast, configFlags } = useSummit();
  const [email, setEmail] = useState(user?.email ?? "");
  const [discipline, setDiscipline] = useState(DISCIPLINES[0]);
  const [country, setCountry] = useState(AEC_LOCATIONS[0]);
  const [localCity, setLocalCity] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (user?.email) setEmail(user.email);
  }, [user]);

  if (!configFlags.waitlistEnabled) {
    return (
      <div className="relative flex w-full flex-col gap-3 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-6">
        <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#6408cd]">
          Phase 01 // Waitlist Paused
        </p>
        <p className="font-space-grotesk text-[18px] font-bold text-black">
          Waitlist registration is paused right now.
        </p>
        <p className="font-switzer text-[14px] leading-[1.4] text-black/75">
          Check back soon or sign in via &ldquo;My pass&rdquo; if you already joined.
        </p>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      let currentUser = user;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) return;
      }
      const fallbackName =
        currentUser.displayName?.trim() ||
        email.split("@")[0]?.trim() ||
        "Summit Attendee";
      const ok = await joinWaitlist({
        displayName: fallbackName,
        discipline,
        organization: "",
        city: country,
        localCity: localCity.trim(),
      });
      if (!ok) toast("Could not save waitlist entry. Try again.", "error");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative flex w-full flex-col gap-3.5 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-6"
    >
      <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#6408cd]">
        Phase 01 // Join the waitlist
      </p>

      <label className="block">
        <span className="font-space-mono text-[12px] uppercase text-black/70">Email</span>
        <input
          type="email"
          required
          value={user?.email ?? email}
          readOnly={Boolean(user?.email)}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@studio.com"
          className={`${INPUT} mt-1 ${user?.email ? "bg-[#f6f6f6]" : ""}`}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/70">Your role</span>
          <select
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
            className={`${INPUT} mt-1`}
          >
            {DISCIPLINES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="font-space-mono text-[12px] uppercase text-black/70">Country</span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={`${INPUT} mt-1`}
          >
            {AEC_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="font-space-mono text-[12px] uppercase text-black/70">
          City (optional — puts your city on the live board)
        </span>
        <input
          type="text"
          maxLength={80}
          value={localCity}
          onChange={(e) => setLocalCity(e.target.value)}
          placeholder="e.g. Lagos, Nairobi, Accra, Kigali"
          className={`${INPUT} mt-1`}
        />
      </label>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Joining…" : user ? "Join the waitlist" : "Continue with Google & join"}
      </Button>

      <p className="font-switzer text-[13px] leading-[1.35] text-black/65">
        We&apos;ll only email you about this summit. Unsubscribe any time.
      </p>
    </form>
  );
}

function WaitlistConfirmedCard() {
  const { attendee, toast } = useSummit();
  const { open } = useFlow();
  const [copied, setCopied] = useState(false);
  const displayLink = `${CANONICAL_SHARE_HOST}/?ref=${attendee.referralCode}`;
  const shareUrl = `${window.location.origin}/?ref=${attendee.referralCode}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast("Referral link copied.", "success");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("Copy blocked by the browser — select the link and copy it.", "error");
    }
  }

  return (
    <div className="relative flex w-full flex-col gap-4 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-space-grotesk text-[19px] leading-[1.25] font-bold tracking-[-0.4px] text-black">
            ✓ You&apos;re on the list, {attendee.email}.
          </p>
          {attendee.referralUnlocked ? (
            <span className="border border-[#121212] bg-[#e2ff51] px-2 py-0.5 font-space-mono text-[11px] font-bold uppercase text-black">
              Ambassador 3/3 Unlocked
            </span>
          ) : null}
        </div>
        <p className="mt-2 font-switzer text-[14px] leading-[1.45] text-black/80">
          You&apos;ll be first to see the programme and speakers, and first in line when tickets
          open.
        </p>
      </div>

      <div className="border-t border-black/15 pt-3">
        {attendee.referralUnlocked ? (
          <p className="font-switzer text-[14px] leading-[1.4] text-black">
            <strong>Rewards unlocked ({attendee.referralCount}/3):</strong> Bonus AEC Tech Starter
            Kit, VIP Ambassador Share Card, and automatic <strong>25% off Pro</strong> when
            tickets open.
          </p>
        ) : (
          <p className="font-switzer text-[14px] leading-[1.4] text-black/85">
            Move up: share your link with 3 colleagues ({Math.min(3, attendee.referralCount)}/3) to
            unlock the VIP Ambassador badge, Bonus Starter Kit &amp; 25% off Pro.
          </p>
        )}
        <div className="mt-2 flex gap-1">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`h-[4px] flex-1 ${
                i < attendee.referralCount ? "bg-[#6408cd]" : "bg-black/15"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1 truncate border border-[#383838] bg-[#f6f6f6] px-2.5 py-2 font-space-mono text-[12px] text-black/80">
          {displayLink}
        </div>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 bg-[#2c2c2c] px-3 font-space-grotesk text-[13px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#e2ff51] hover:text-black"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <button
        type="button"
        onClick={() => open({ kind: "lookup" })}
        className="w-full border border-[#383838] bg-[#f4ebff] py-2 font-space-mono text-[12px] font-bold uppercase text-[#6408cd] transition-colors hover:bg-[#6408cd] hover:text-white"
      >
        {attendee.referralUnlocked
          ? "Claim Bonus Kit & Generate Share Card →"
          : "Generate “I’m Attending” Share Card →"}
      </button>
    </div>
  );
}

function LiveScheduleCard() {
  const {
    sessions,
    liveSessionN,
    liveBreakTime,
    attendee,
    vaultStandard,
    contactEmail,
    configFlags,
  } = useSummit();
  const { open } = useFlow();

  const isPaid =
    attendee.status === "paid_standard" ||
    attendee.status === "paid_pro" ||
    (configFlags.freeSummitMode && attendee.status === "free_live");
  const isBreak = liveSessionN === "break";
  const ordered = [...sessions].sort((a, b) => a.order - b.order);
  const currentIdx = ordered.findIndex((s) => s.n === liveSessionN);
  const current = currentIdx >= 0 ? ordered[currentIdx] : ordered[0];
  const next = currentIdx >= 0 ? ordered[currentIdx + 1] : ordered[1];

  return (
    <div className="flex w-full flex-col gap-4 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-6">
      <div className="flex items-center justify-between border-b border-black/15 pb-3">
        <span className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Now and next
        </span>
        <span className="font-space-mono text-[12px] uppercase text-black/70">
          {isBreak ? `BREAK · BACK AT ${liveBreakTime}` : "LIVE STAGE"}
        </span>
      </div>

      {isBreak ? (
        <div className="bg-[#f4ebff] p-3.5">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            BREAK · BACK AT {liveBreakTime}
          </p>
          {next ? (
            <p className="mt-1 font-jost text-[18px] leading-snug text-black">
              Up next: Session {next.n} — {next.title}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {current ? (
            <div className="border-l-4 border-[#6408cd] pl-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                NOW · Session {current.n}
              </p>
              <p className="mt-0.5 font-jost text-[19px] leading-snug text-black">
                {current.title}
              </p>
              <p className="mt-1 font-space-mono text-[12px] text-black/65">
                {formatSessionTimes(current.startTimeWat, current.endTimeWat)}
              </p>
            </div>
          ) : null}
          {next ? (
            <div className="border-t border-black/10 pt-2.5">
              <p className="font-space-mono text-[12px] uppercase text-black/60">
                UP NEXT · Session {next.n}
              </p>
              <p className="mt-0.5 font-switzer text-[15px] font-medium text-black">
                {next.title}
              </p>
            </div>
          ) : null}
        </div>
      )}

      {isPaid ? (
        <div className="border border-[#383838] bg-[#f6f6f6] p-3">
          <p className="font-space-mono text-[12px] font-bold uppercase text-black">
            Room help
          </p>
          {vaultStandard?.zoomPasscode ? (
            <p className="mt-1 font-space-mono text-[12px] text-black/80">
              Zoom passcode: <strong>{vaultStandard.zoomPasscode}</strong>
            </p>
          ) : null}
          <p className="mt-1 font-switzer text-[13px] text-black/75">
            Trouble joining? Open{" "}
            <button
              type="button"
              onClick={() => open({ kind: "lookup" })}
              className="font-bold underline"
            >
              My pass
            </button>{" "}
            or email{" "}
            <a href={`mailto:${contactEmail}`} className="underline">
              {contactEmail}
            </a>
            .
          </p>
        </div>
      ) : null}
    </div>
  );
}

function StatusNoticeCard({
  kicker,
  title,
  body,
  actionLabel,
  onAction,
}: {
  kicker: string;
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-5 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-6">
      <div>
        <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#6408cd]">
          {kicker}
        </p>
        <p className="mt-2 font-space-grotesk text-[21px] leading-[1.25] font-bold tracking-[-0.5px] text-black">
          {title}
        </p>
        <p className="mt-2 font-switzer text-[15px] leading-[1.45] text-black/80">{body}</p>
      </div>
      <BlackCta onClick={onAction}>{actionLabel}</BlackCta>
    </div>
  );
}

export function Hero() {
  const store = useSummit();
  const { run, open } = useFlow();

  const { phase, attendee, sessions, liveSessionN, totalSeats, topicsReleased, configFlags } = store;
  const freeMode = configFlags.freeSummitMode;
  const isPaid = attendee.status === "paid_standard" || attendee.status === "paid_pro";
  const isWaitlisted = attendee.status === "waitlisted";
  const isFree = attendee.status === "free_live";
  const hasAllAccess = isPaid || (freeMode && isFree);
  const tierLabel = attendee.status === "paid_pro" ? tierName("pro") : tierName("standard");
  const mainSessionsCount = useMemo(() => {
    const main = sessions.filter((s) => s.day !== "Build Day" && s.n !== "BD");
    return main.length > 0 ? main.length : sessions.length;
  }, [sessions]);

  const cta = stateButtonCta(phase, attendee.status, freeMode);

  const liveSession = sessions.find((s) => s.n === liveSessionN) || sessions[0];
  const isBreak = liveSessionN === "break";

  const heroCopy = useMemo(() => {
    if (phase === "waitlist") {
      return {
        headline: "See the tech reshaping African AEC, and who is making it work.",
        sub: freeMode
          ? "Candid conversations with the firms, engineers and founders using emerging tools across Africa. Join the waitlist for early access — attendance is 100% free (₦0)."
          : "Candid conversations with the firms, engineers and founders using emerging tools across Africa. Join the waitlist to be first to see what's on, and first in line for the lowest ticket prices.",
        primaryLabel: isWaitlisted ? "You're on the list ✓" : "Join the waitlist",
      };
    }

    if (phase === "open") {
      if (freeMode) {
        if (hasAllAccess) {
          return {
            headline: "Your free all-access pass is confirmed ✓",
            sub: `Interactive Zoom rooms, replays & certificate unlocked. Your room opens ${store.day1DateLabel}.`,
            primaryLabel: "Add to calendar",
          };
        }
        return {
          headline: "The entire summit is free to attend.",
          sub: "Payments are off — claim your free ₦0 pass for live sessions, interactive Zoom Q&A, replays & certificate.",
          primaryLabel: "Claim free pass",
        };
      }
      if (isPaid) {
        return {
          headline: `Your ${tierLabel} pass is confirmed ✓`,
          sub: `Your room opens ${store.day1DateLabel}. We'll email your access link 24 hours before.`,
          primaryLabel: "Add to calendar",
        };
      }
      if (isFree) {
        return {
          headline: "Your free spot is reserved ✓",
          sub: "Want to ask questions live and keep the replays? Upgrade to Standard.",
          primaryLabel: "Upgrade",
        };
      }
      if (isWaitlisted) {
        return {
          headline: "Your early-bird pass is open.",
          sub: "Waitlist members get the lowest prices for the first 72 hours.",
          primaryLabel: "Claim early bird",
        };
      }
      return {
        headline: "Registration is open.",
        sub: "Pick a pass for two days of live sessions, replays and a certificate.",
        primaryLabel: "Get a pass",
      };
    }

    if (phase === "live") {
      if (hasAllAccess) {
        return {
          headline: "Welcome in.",
          sub: "Your interactive room is open.",
          primaryLabel: "Enter room",
        };
      }
      if (freeMode) {
        return {
          headline: "CTRL + BUILD is live and free to attend.",
          sub: "Claim your free ₦0 pass for the livestream, interactive Zoom Q&A and full session replays.",
          primaryLabel: "Claim free pass",
        };
      }
      if (isFree) {
        return {
          headline: "The stream is live.",
          sub: "Watch on YouTube or upgrade to join Q&A and keep replays.",
          primaryLabel: "Watch live",
        };
      }
      return {
        headline: "CTRL + BUILD is live now.",
        sub: "Join on YouTube for free or unlock the interactive Zoom room.",
        primaryLabel: "Get a pass",
      };
    }

    // phase === "after"
    if (hasAllAccess) {
      return {
        headline: "Your vault is open.",
        sub: "Replays, workshop, downloadable resource packs and your certificate are ready below.",
        primaryLabel: "Open vault",
      };
    }
    if (freeMode) {
      return {
        headline: "Summit complete. The vault is free to unlock.",
        sub: `Claim your free ₦0 pass to unlock replays of all ${mainSessionsCount} sessions, the workshop, downloads and your certificate.`,
        primaryLabel: "Unlock free vault",
      };
    }
    if (isFree) {
      return {
        headline: "Thanks for watching live.",
        sub: "Upgrade to unlock full replays, the workshop, downloads and a certificate.",
        primaryLabel: "Upgrade",
      };
    }
    return {
      headline: "Summit complete. The vault is open.",
      sub: `Unlock full replays of all ${mainSessionsCount} sessions, the workflow workshop, downloadable packs and your certificate.`,
      primaryLabel: "Unlock replays",
    };
  }, [freeMode, hasAllAccess, isFree, isPaid, isWaitlisted, mainSessionsCount, phase, store.day1DateLabel, tierLabel]);

  function handlePrimaryClick() {
    if (phase === "open" && hasAllAccess) {
      downloadSummitIcs(freeMode && isFree ? "Free All-Access" : tierLabel, store.vaultStandard?.zoomJoinUrl, {
        buildDayDate: store.buildDayDate,
        summitDate: store.summitDate,
      });
      store.toast("Calendar invite (.ics) downloaded.", "success");
      return;
    }
    run(cta);
  }

  const rightCard = useMemo(() => {
    if (phase === "waitlist") {
      return isWaitlisted && attendee.referralCode ? (
        <WaitlistConfirmedCard />
      ) : (
        <WaitlistJoinCard />
      );
    }

    if (phase === "live") {
      return <LiveScheduleCard />;
    }

    if (phase === "open") {
      if (freeMode) {
        return (
          <StatusNoticeCard
            kicker="Phase 02 // Free Summit Mode (₦0)"
            title={hasAllAccess ? "Free All-Access Pass active" : "Free Admission Open"}
            body={
              hasAllAccess
                ? "Manage your pass details or download your calendar invite anytime in My pass."
                : "Payments are turned off — interactive Zoom rooms, replays, downloads and certificate are free to claim."
            }
            actionLabel={hasAllAccess ? "Manage pass" : "Claim free pass"}
            onAction={() => (hasAllAccess ? open({ kind: "lookup" }) : open({ kind: "free" }))}
          />
        );
      }
      return (
        <StatusNoticeCard
          kicker={`Phase 02 // ${nat(totalSeats)} early seats left`}
          title={
            isPaid
              ? `${tierLabel} pass active`
              : isFree
                ? "Free Live seat active"
                : "Early registration live"
          }
          body={
            isPaid
              ? "Manage your pass details or download your calendar invite anytime in My pass."
              : isFree
                ? `${nat(store.standardEbRemaining)} Standard early-bird passes left.`
                : `${nat(store.freeSeatsRemaining)} Free Live seats and ${nat(store.standardEbRemaining + store.proEbRemaining)} early-bird paid passes left.`
          }
          actionLabel={isPaid ? "Manage pass" : "See passes"}
          onAction={() => (isPaid ? open({ kind: "lookup" }) : run({ label: "", kind: "passes" }))}
        />
      );
    }

    return (
      <StatusNoticeCard
        kicker={freeMode ? "Phase 04 // Free Vault Open" : "Phase 04 // Vault open"}
        title={hasAllAccess ? "Replays & workshop ready" : `All ${mainSessionsCount} sessions on demand`}
        body={
          hasAllAccess
            ? "Scroll to Your Vault below for replays, slide packs, workshop links, downloads and your certificate."
            : freeMode
              ? "Claim a free ₦0 pass to unlock all session replays, downloads, the workshop and your certificate."
              : `Standard (${store.priceFor("standard")?.amount ? `₦${store.priceFor("standard")!.amount.toLocaleString("en-NG")}` : "₦3,500"}) unlocks all replays, downloads, the workshop and a certificate.`
        }
        actionLabel={hasAllAccess ? "Open vault" : freeMode ? "Claim free vault" : "Unlock vault"}
        onAction={() => (freeMode && !hasAllAccess ? open({ kind: "free" }) : run(cta))}
      />
    );
  }, [
    attendee.referralCode,
    cta,
    freeMode,
    hasAllAccess,
    isFree,
    isPaid,
    isWaitlisted,
    mainSessionsCount,
    open,
    phase,
    run,
    store,
    tierLabel,
    totalSeats,
  ]);

  return (
    <section id="top" className="w-full md:flex md:min-h-[100vh] md:flex-col">
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-black md:aspect-auto md:h-[62vh]">
        <AutoPlayVideo
          src={HERO_MEDIA.video3}
          poster={HERO_MEDIA.poster3}
          className="absolute inset-0 h-full w-full object-cover"
        />

        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[27%] overflow-hidden bg-[#B67AFF]/50 mix-blend-screen [mask-image:linear-gradient(to_right,transparent,black_38%)] xl:block">
          <AutoPlayVideo
            src={HERO_MEDIA.textureWebm}
            fallbackMp4={HERO_MEDIA.textureMp4}
            className="halftone-fine absolute inset-0 h-full w-full object-cover opacity-80 mix-blend-luminosity grayscale"
          />
          <div className="dot-field absolute inset-0 text-white/25" />
        </div>

        <div aria-hidden="true" className="absolute inset-0 bg-black/25 md:hidden" />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-black/90 via-black/45 to-transparent md:h-[66%] md:from-black/85 md:via-black/40"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[11%] bottom-[34%] hidden h-[64px] w-[74px] items-center justify-center border border-white/50 bg-[#111111]/75 md:flex"
        >
          <img
            src={BRAND_LOGOS.iconBoneOnBlack}
            alt=""
            className="size-8 object-contain opacity-95"
          />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[11%] bottom-[24%] hidden h-[52px] w-[74px] items-end justify-start border border-white/40 md:flex"
        >
          <span className="p-1.5 font-space-mono text-[12px] leading-none tracking-[0.02em] text-white/85">
            c.b_{store.summitYear}
          </span>
        </div>

        <div className="relative flex h-full flex-col justify-end p-4 md:p-10">
          <SummitLabel year={store.summitYear} />
          <h1 className="mt-4 w-[min(92vw,680px)] overflow-hidden md:mt-5 md:w-[min(76vw,1040px)]">
            <span className="sr-only">
              [CTRL] + BUILD — Pan-African AEC Technology Summit {store.summitYear}
            </span>
            <img
              src={BRAND_LOGOS.wordmarkHorizontalBone}
              alt="[CTRL] + BUILD"
              className="-my-[4.5%] block h-auto w-full object-contain object-left drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]"
            />
          </h1>
          <button
            type="button"
            onClick={handlePrimaryClick}
            className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-left font-jost text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] text-white transition-opacity hover:opacity-80 md:mt-6 md:text-[50px] lg:text-[58px]"
          >
            {heroCopy.primaryLabel}
            <ArrowUpRight className="size-7 shrink-0 md:size-11 [&_path]:stroke-[2]" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col bg-white">
        <div className="grid grid-cols-1 gap-6 px-4 pt-7 pb-9 md:grid-cols-[minmax(0,1fr)_360px] md:gap-8 md:px-8 md:pt-10 md:pb-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_430px]">
          <div className="flex flex-col gap-4 md:gap-5">
            <p className="font-space-mono text-[13px] font-medium uppercase tracking-[-0.01em] text-black/75 md:text-[14px]">
              {store.dateLine}
            </p>
            <h2 className="max-w-[24ch] font-jost text-[30px] leading-[1.15] font-medium tracking-[-0.03em] text-black md:text-[38px] lg:text-[44px]">
              {heroCopy.headline}
            </h2>
            <p className="max-w-[48ch] font-switzer text-[18px] leading-[1.42] tracking-[-0.02em] text-black/85 md:text-[20px]">
              {heroCopy.sub}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 md:mt-auto md:gap-4 md:pt-4">
              <BlackCta onClick={handlePrimaryClick}>{heroCopy.primaryLabel.toUpperCase()}</BlackCta>
              {phase === "live" && isFree && !freeMode ? (
                <BlackCta onClick={() => open({ kind: "checkout", tier: "standard" })}>
                  UPGRADE
                </BlackCta>
              ) : null}
              {topicsReleased ? <BlackCta href="#programme">PROGRAMME</BlackCta> : null}
              <BlackCta href="#passes">PASSES</BlackCta>
              <div className="hidden xl:block">
                <ScrollBadge target="#about" />
              </div>
            </div>
          </div>

          <div className="w-full">{rightCard}</div>
        </div>

        <TickerBand text={statusLine(phase, totalSeats, liveSession?.title, isBreak)} />

        <div className="flex flex-1 items-end">
          <div className="w-full px-4 pb-2 md:px-8">
            <Numbers />
          </div>
        </div>
      </div>
    </section>
  );
}
