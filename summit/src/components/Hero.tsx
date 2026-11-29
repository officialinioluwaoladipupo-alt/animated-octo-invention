import { useMemo, useState } from "react";
import {
  DATES,
  SEAT_CAPS,
  SITE_ORIGIN,
  naira,
  type Phase,
} from "../config";
import { HERO_MEDIA } from "../data/media";
import { heroCta } from "../lib/cta";
import { nat } from "../lib/text";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { ArrowUpRight, ChevronDown } from "./Icon";
import { BlackCta, TickerBand } from "./ui";

const SUBHEAD =
  "Two days of AI, BIM, reality capture and construction fintech across Africa — with workshops and resources.";

function SummitLabel() {
  return (
    <span className="relative inline-flex self-start">
      <span className="bg-[#f4ebff] px-2 py-1 font-space-grotesk text-[25px] leading-[0.9] font-medium tracking-[-1.25px] text-[#1a1a1a]">
        PAN-AFRICAN AEC SUMMIT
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

function bigLink(phase: Phase, status: string): string {
  const paid = status === "paid_standard" || status === "paid_pro";
  if (phase === "waitlist") {
    return status === "waitlisted"
      ? "You're on the priority list"
      : "Join the priority waitlist";
  }
  if (phase === "open") {
    if (status === "free_live") return "Upgrade to the Zoom room";
    if (paid) return "Your pass is confirmed";
    if (status === "waitlisted") return "Claim your early-bird pass";
    return "Get your summit pass";
  }
  if (phase === "live") {
    if (status === "free_live") return "Watch live on YouTube";
    if (paid) return "Enter the Zoom room";
    return "Get an instant pass";
  }
  if (status === "free_live") return "Upgrade for replays and workshops";
  if (paid) return "Open the replay vault";
  return "Unlock the replay vault";
}

function noticeCopy(
  phase: Phase,
  status: string,
  totalSeats: number,
  freeSeats: number,
): { kicker: string; title: string; body: string; action: string } {
  const paid = status === "paid_standard" || status === "paid_pro";
  if (phase === "waitlist") {
    return {
      kicker: "Phase 01 / waitlist",
      title: "The priority waitlist is open",
      body: "Topics, speakers and the lowest prices unlock to the list first.",
      action: status === "waitlisted" ? "See the passes" : "Join the list",
    };
  }
  if (phase === "open") {
    return {
      kicker: "Phase 02 / registration live",
      title: `${nat(totalSeats)} early seats left`,
      body: paid
        ? "Your pass is confirmed. We email your room link the week before."
        : `${nat(freeSeats)} free seats remain. Standard and Pro open the Zoom room and replays.`,
      action: paid ? "Manage pass" : "Get a pass",
    };
  }
  if (phase === "live") {
    return {
      kicker: "Phase 03 / we are live",
      title: paid ? "Your room is open" : "We are live",
      body: paid
        ? "Your Zoom room and the Q&A queue are open."
        : "The free stream is live on YouTube. A pass puts you in the room and the Q&A.",
      action: paid ? "Enter room" : "Join stream",
    };
  }
  return {
    kicker: "Phase 04 / post-summit vault",
    title: "The vault is open",
    body: "Replays, the workshop, resource packs and the 2027 report.",
    action: paid ? "Open vault" : "Unlock the vault",
  };
}

const NUMBERS = [
  { value: "100", label: "Free live seats" },
  { value: "150", label: "Standard EB" },
  { value: "75", label: "Pro EB" },
  { value: "6", label: "Sessions" },
];

function Numbers() {
  return (
    <div className="relative flex-1 pt-9 pb-6 lg:pt-14 lg:pb-8">
      <span className="absolute inset-x-0 top-0 h-px bg-black" />
      <span className="absolute inset-x-0 bottom-0 h-px bg-black" />
      <div className="absolute top-[15px] left-0 hidden font-space-mono text-[13px] leading-[1.3] tracking-[-0.39px] text-black/25 lg:block">
        By the numbers
      </div>
      <div className="w-full overflow-hidden">
        <div className="ticker flex w-max">
          {[0, 1].map((i) => (
            <div key={i} aria-hidden={i === 1} className="flex shrink-0 items-center gap-4 pr-4">
              {[0, 1, 2, 3, 4, 5].map((j) =>
                NUMBERS.map((item) => (
                  <div
                    key={`${j}-${item.label}`}
                    className="flex h-[56px] w-[118px] flex-col items-center justify-center lg:h-[105px] lg:w-[220px]"
                  >
                    <span className="font-jost text-[24px] leading-none tracking-[-0.6px] lg:text-[38px]">
                      {item.value}
                    </span>
                    <span className="mt-1 font-space-mono text-[8px] leading-none tracking-[-0.2px] text-black/50 lg:text-[10px]">
                      {item.label.toUpperCase()}
                    </span>
                  </div>
                )),
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScrollBadge() {
  return (
    <div
      className="flex items-center justify-center rounded-[6px] bg-[#d5b6fa]"
      style={{ width: 44, height: 46 }}
    >
      <ChevronDown className="size-5 text-black/60" />
    </div>
  );
}

export function Hero() {
  const store = useSummit();
  const { run } = useFlow();

  const paidTier =
    store.attendee.status === "paid_pro"
      ? "pro"
      : store.attendee.status === "paid_standard"
        ? "standard"
        : null;
  const cta = heroCta(store.phase, store.attendee.status, paidTier);
  const link = bigLink(store.phase, store.attendee.status);
  const notice = noticeCopy(
    store.phase,
    store.attendee.status,
    store.totalSeats,
    store.freeSeatsRemaining,
  );
  const tickerText = useMemo(() => {
    if (store.phase === "waitlist") {
      return "Priority waitlist open";
    }
    if (store.phase === "open") {
      return `Registration live · ${nat(store.totalSeats)} early seats left`;
    }
    if (store.phase === "live") {
      return "We are live · replays in the vault";
    }
    return "Replays, workshops and resource packs";
  }, [store.phase, store.totalSeats]);

  const waitlisted = store.attendee.status === "waitlisted";

  return (
    <section id="top" className="w-full">
      {/* Desktop — the footage is the background, the type sits on it */}
      <div className="hidden min-h-[110vh] flex-col bg-white md:flex">
        <div className="relative h-[68vh] w-full shrink-0 overflow-hidden bg-black">
          <video
            poster={HERO_MEDIA.poster3}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
          >
            <source src={HERO_MEDIA.video3} type="video/mp4" />
          </video>

          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[27%] overflow-hidden bg-[#B67AFF]/50 mix-blend-screen [mask-image:linear-gradient(to_right,transparent,black_38%)] xl:block">
            <video
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
              className="halftone-fine absolute inset-0 h-full w-full object-cover opacity-80 mix-blend-luminosity grayscale"
            >
              <source src={HERO_MEDIA.textureImage} type="video/mp4" />
            </video>
            <div className="dot-field absolute inset-0 text-white/25" />
          </div>

          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[64%] bg-gradient-to-t from-black/85 via-black/40 to-transparent"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-[13%] bottom-[31%] h-[58px] w-[38px] border border-white/50"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-[13%] bottom-[24%] flex h-[58px] w-[38px] items-end justify-start border border-white/40"
          >
            <span className="p-[3px] font-space-mono text-[7px] leading-none tracking-[0.09em] text-white/80">
              c.b_0227
            </span>
          </div>

          <div className="relative flex h-full flex-col justify-end p-10">
            <SummitLabel />
            <h1 className="mt-2 font-jost text-[clamp(56px,8vw,155px)] leading-none font-normal tracking-[-0.015em] text-white">
              Ctrl Build
            </h1>
            <button
              type="button"
              onClick={() => run(cta)}
              className="mt-6 flex w-fit items-start gap-0.5 text-left font-jost text-[40px] leading-[1.25] font-normal tracking-[-1.6px] text-white transition-opacity hover:opacity-70"
            >
              {link}
              <ArrowUpRight className="mt-1 size-8 [&_path]:stroke-[1.5]" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col bg-white">
          <div className="grid grid-cols-1 gap-8 px-6 pt-10 pb-10 md:grid-cols-[minmax(0,1fr)_340px] md:gap-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex flex-col gap-5">
              <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45 lg:hidden">
                {DATES.summitShort} · build day {DATES.buildDayShort}
              </p>
              <p className="hidden font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45 lg:block">
                {DATES.summit} · build day {DATES.buildDay}
              </p>
              <p className="max-w-[46ch] font-switzer text-[18px] leading-[1.45] tracking-[-0.36px] text-black xl:max-w-[62ch] xl:text-[21px] xl:leading-[1.4]">
                {SUBHEAD}
              </p>
              <div className="mt-auto flex items-center gap-6 pt-4">
                <BlackCta href="#sessions">PROGRAMME</BlackCta>
                <BlackCta href="#passes">PASSES</BlackCta>
                <div className="hidden xl:block">
                  <ScrollBadge />
                </div>
              </div>
            </div>

            <div className="w-full">
              {waitlisted ? (
                <WaitlistCard />
              ) : (
                <NoticeCard
                  kicker={notice.kicker}
                  title={notice.title}
                  body={notice.body}
                  actionLabel={notice.action}
                  onAction={() => run(cta)}
                  freeSeats={store.freeSeatsRemaining}
                  showPrices={store.phase === "open" && store.attendee.isWaitlisted}
                />
              )}
            </div>
          </div>

          <TickerBand text={tickerText} />
          <div className="flex flex-1 items-end">
            <div className="w-full px-8 pb-2">
              <Numbers />
            </div>
          </div>
        </div>
      </div>

      {/* Small screens — same idea, type over the footage */}
      <div className="md:hidden">
        <div className="relative aspect-[4/3] overflow-hidden bg-black">
          <video
            poster={HERO_MEDIA.poster3}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
          >
            <source src={HERO_MEDIA.video3} type="video/mp4" />
          </video>
          <div aria-hidden="true" className="absolute inset-0 bg-black/25" />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-black/90 via-black/45 to-transparent"
          />
          <div className="relative flex h-full flex-col justify-end p-4">
            <SummitLabel />
            <h1 className="mt-2 font-jost text-[56px] leading-none font-normal tracking-[-0.84px] text-white">
              Ctrl Build
            </h1>
            <button
              type="button"
              onClick={() => run(cta)}
              className="mt-3 flex w-fit items-start gap-0.5 text-left font-jost text-[26px] leading-[1.2] tracking-[-1px] text-white transition-opacity hover:opacity-70"
            >
              {link}
              <ArrowUpRight className="mt-1 size-6" />
            </button>
          </div>
        </div>

        <div className="mt-6 px-4">
          <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45">
            {DATES.summitShort} · build day {DATES.buildDayShort}
          </p>
          <p className="mt-3 font-switzer text-[15px] leading-[1.4] tracking-[-0.3px]">
            {SUBHEAD}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <BlackCta href="#sessions">PROGRAMME</BlackCta>
            <BlackCta href="#passes">PASSES</BlackCta>
          </div>
          <div className="mt-6">
            {waitlisted ? (
              <WaitlistCard />
            ) : (
              <NoticeCard
                kicker={notice.kicker}
                title={notice.title}
                body={notice.body}
                actionLabel={notice.action}
                onAction={() => run(cta)}
                freeSeats={store.freeSeatsRemaining}
                showPrices={store.phase === "open" && store.attendee.isWaitlisted}
              />
            )}
          </div>
        </div>

        <div className="mt-8 pb-2">
          <TickerBand text={tickerText} />
          <div className="px-4">
            <Numbers />
          </div>
        </div>
      </div>
    </section>
  );
}

function NoticeCard({
  kicker,
  title,
  body,
  actionLabel,
  onAction,
  freeSeats,
  showPrices,
}: {
  kicker: string;
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
  freeSeats: number;
  showPrices: boolean;
}) {
  const claimed = SEAT_CAPS.free - freeSeats;
  return (
    <div className="relative flex w-full flex-col gap-6 rounded-[4px] border border-[#383838] bg-white p-5 lg:gap-7 lg:p-8">
      <div className="flex w-full flex-col gap-2 break-keep text-[#1e1e1e] lg:gap-3">
        <p className="font-space-mono text-[10px] uppercase leading-[1.3] tracking-[-0.2px] text-black/45">
          {kicker}
        </p>
        <p className="font-pretendard text-[19px] leading-[1.3] font-bold tracking-[-0.57px] lg:text-[21px] lg:tracking-[-0.63px]">
          {title}
        </p>
        <p className="font-pretendard text-[13px] leading-[1.4] tracking-[-0.26px] lg:text-[14px]">
          {body}
        </p>
        {showPrices ? (
          <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-[#6408cd]">
            Standard {naira(2500)} · Pro {naira(7500)} early bird
          </p>
        ) : null}
      </div>

      <div className="flex w-full flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/45">
            Free live · {claimed} of {SEAT_CAPS.free} claimed
          </p>
          <div className="mt-2 flex gap-[3px]">
            {Array.from({ length: 10 }).map((_, i) => (
              <span
                key={i}
                className={`h-[4px] w-[9px] ${
                  i < Math.round((claimed / SEAT_CAPS.free) * 10)
                    ? "bg-[#6408cd]"
                    : "bg-black/15"
                }`}
              />
            ))}
          </div>
        </div>
        <BlackCta onClick={onAction}>{actionLabel.toUpperCase()}</BlackCta>
      </div>
    </div>
  );
}

function WaitlistCard() {
  const { attendee, addReferral, toast } = useSummit();
  const [copied, setCopied] = useState(false);
  const link = `${SITE_ORIGIN}/?ref=${attendee.referralCode}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast("Referral link copied.", "success");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("Copy blocked by the browser — select the link and copy it.", "error");
    }
  }

  return (
    <div className="relative flex w-full max-w-[400px] flex-col gap-4 rounded-[4px] border border-[#383838] bg-white p-5 lg:p-7">
      <div>
        <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-[#6408cd]">
          ✓ Priority list
        </p>
        <p className="mt-2 font-pretendard text-[19px] leading-[1.3] font-bold tracking-[-0.57px]">
          You&apos;re on the list.
        </p>
        <p className="mt-1 truncate font-space-mono text-[10px] text-black/50">
          {attendee.email}
        </p>
      </div>

      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1 truncate border border-[#383838] bg-[#f6f6f6] px-2.5 py-2 font-space-mono text-[9px] text-black/60">
          {link}
        </div>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 bg-[#2c2c2c] px-3 font-space-grotesk text-[11px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#e2ff51] hover:text-black"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/45">
            Refer 3 colleagues · bonus pack
          </p>
          <div className="mt-2 flex gap-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-[4px] w-[26px] ${
                  i < attendee.referralCount ? "bg-[#6408cd]" : "bg-black/15"
                }`}
              />
            ))}
          </div>
        </div>
        <p className="font-space-mono text-[11px] text-black">
          {attendee.referralCount}/3
        </p>
      </div>

      <button
        type="button"
        onClick={addReferral}
        className="self-start font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/40 underline underline-offset-4 transition-colors hover:text-black"
      >
        Simulate a referral (demo)
      </button>
    </div>
  );
}
