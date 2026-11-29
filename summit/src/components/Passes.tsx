import {
  CONTACT_EMAIL,
  PRICES,
  SEAT_CAPS,
  naira,
  type PaidTier,
  type Tier,
} from "../config";
import { nat } from "../lib/text";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { ArrowUpRight } from "./Icon";
import { Button, Display, SectionLabel } from "./ui";

const TIERS: {
  id: Tier;
  n: string;
  name: string;
  tag: string;
  blurb: string;
  features: string[];
}[] = [
  {
    id: "free",
    n: "01",
    name: "Free Live",
    tag: "Watch only",
    blurb: "The live broadcast, open to the first 100 registrants.",
    features: [
      "Both summit days, streamed live on YouTube",
      "Live chat during sessions",
      "No card required",
    ],
  },
  {
    id: "standard",
    n: "02",
    name: "Standard",
    tag: "Interactive",
    blurb: "The Zoom room, the replays and everything that follows.",
    features: [
      "Everything in Free Live",
      "Interactive Zoom room and live Q&A",
      "Session replays",
      "Post-summit workflow workshop",
      "Downloadable resource packs",
      "Certificate of attendance",
    ],
  },
  {
    id: "pro",
    n: "03",
    name: "Pro",
    tag: "Most complete",
    blurb: "For the people who want the room after the room.",
    features: [
      "Everything in Standard",
      "Speaker & Founder Roundtable · date TBC, seats limited",
      "Priority Q&A",
      "Builder Directory listing",
    ],
  },
];

export function Passes() {
  const store = useSummit();
  const { run, open } = useFlow();
  const { phase, freeSeatsRemaining, attendee } = store;

  const freeSoldOut = freeSeatsRemaining === 0;
  const standardFrom = store.priceFor("standard")?.amount ?? PRICES.standard.regular;

  return (
    <section
      id="passes"
      className="px-4 pb-[64px] md:px-8 lg:px-[30px] lg:pb-[96px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>03 / Passes</SectionLabel>
        <Display>
          <span className="block">Three ways in.</span>
          <span className="block">One room.</span>
        </Display>
      </div>
      <p className="mt-5 max-w-[52ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/70 lg:text-[18px]">
        {phase === "waitlist"
          ? "Ticket prices open with registration. Waitlist members are first in line for the lowest prices and the first 150 early-bird seats."
          : "Free to watch, or pay to be in the room and keep everything afterwards. Prices in Nigerian Naira."}
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-3">
        {TIERS.map((tier) => {
          const isPro = tier.id === "pro";
          const paidTier = tier.id === "free" ? null : (tier.id as PaidTier);
          const price = paidTier ? store.priceFor(paidTier) : null;
          const seatsLeft = paidTier ? store.earlySeatsLeft(paidTier) : 0;
          const seatsCap = paidTier ? SEAT_CAPS[paidTier] : SEAT_CAPS.free;
          const owned =
            paidTier === "standard"
              ? attendee.status === "paid_standard"
              : paidTier === "pro"
                ? attendee.status === "paid_pro"
                : attendee.status === "free_live";

          return (
            <article
              key={tier.id}
              className={`flex flex-col rounded-[4px] border p-5 lg:p-7 ${
                isPro
                  ? "border-[#6408cd]/35 bg-[#f4ebff]"
                  : "border-[#383838] bg-white"
              }`}
            >
              <div className="flex items-baseline justify-between font-space-mono text-[10px] uppercase tracking-[-0.2px]">
                <span className="text-black/45">Tier {tier.n}</span>
                <span className={isPro ? "text-[#6408cd]" : "text-black/35"}>
                  {tier.tag}
                </span>
              </div>

              <h3 className="mt-4 font-jost text-[34px] leading-none font-normal tracking-[-0.9px]">
                {tier.name}
              </h3>
              <p className="mt-2 min-h-[42px] font-switzer text-[15px] leading-[1.35] tracking-[-0.3px] text-black/65">
                {tier.blurb}
              </p>

              <div className="mt-5 border-t border-black/15 pt-4">
                {tier.id === "free" ? (
                  <>
                    <p className="font-space-mono text-[11px] uppercase tracking-[-0.22px] text-black">
                      No card · registered access
                    </p>
                    <p className="mt-1.5 font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45">
                      {freeSoldOut
                        ? "All 100 free spots claimed"
                        : `${nat(freeSeatsRemaining)} of ${SEAT_CAPS.free} spots left`}
                    </p>
                  </>
                ) : price ? (
                  <>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="font-jost text-[40px] leading-none tracking-[-1.2px]">
                        {naira(price.amount)}
                      </span>
                      {price.earlyBird ? (
                        <span className="font-space-mono text-[11px] text-black/35 line-through">
                          {naira(PRICES[paidTier!].regular)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 font-space-mono text-[10px] uppercase tracking-[-0.2px] text-[#6408cd]">
                      {price.earlyBird
                        ? `Early bird · ${nat(seatsLeft)} of ${seatsCap} left`
                        : "Regular price"}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-space-mono text-[11px] uppercase tracking-[-0.22px] text-black">
                      Price at launch
                    </p>
                    <p className="mt-1.5 font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45">
                      First {nat(seatsCap)} waitlist early-bird seats
                    </p>
                  </>
                )}
              </div>

              <ul className="mt-5 flex-1 space-y-2">
                {tier.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex gap-2.5 font-switzer text-[15px] leading-[1.35] tracking-[-0.3px] text-black/80"
                  >
                    <span className="mt-[7px] inline-block size-[5px] shrink-0 bg-[#6408cd]/60" />
                    {feature}
                  </li>
                ))}
              </ul>

              <div className="mt-6">
                <PassCta
                  tier={tier.id}
                  name={tier.name}
                  freeSoldOut={freeSoldOut}
                  owned={owned}
                  priceLabel={price ? naira(price.amount) : naira(standardFrom)}
                  onWaitlist={() => run({ label: "", kind: "waitlist" })}
                  onFree={() => open({ kind: "free" })}
                  onCheckout={(tierId) => open({ kind: "checkout", tier: tierId })}
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-space-mono text-[10px] uppercase leading-[1.5] tracking-[-0.22px] text-black/45">
          {phase === "waitlist"
            ? "Waitlist members get first access to the lowest prices."
            : phase === "open"
              ? "Early-bird pricing is held for waitlist members while stock lasts."
              : "Paystack checkout. Replays and resources stay with you."}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={() => open({ kind: "lookup" })}
            className="font-space-mono text-[10px] uppercase tracking-[-0.22px] text-black/55 underline underline-offset-4 transition-colors hover:text-black"
          >
            Already paid? Enter email
          </button>
          <span className="font-space-mono text-[10px] uppercase tracking-[-0.22px] text-black/45">
            14-day refund window
          </span>
        </div>
      </div>

      <div className="mt-12 flex flex-col gap-5 bg-[#121212] px-5 py-6 text-white sm:flex-row sm:items-center sm:justify-between lg:px-8">
        <div>
          <p className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-[#e2ff51]">
            Studios
          </p>
          <p className="mt-2 max-w-[58ch] font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-white/85 lg:text-[17px]">
            Register 3 or more individual passes from your studio to appear on the
            Participating Studios wall with a live shoutout.
          </p>
        </div>
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=Studio%20passes%20%E2%80%94%20CTRL%20BUILD%202027`}
          className="inline-flex shrink-0 items-center gap-2 border border-white/40 px-4 py-3 font-space-grotesk text-[15px] font-bold tracking-[-0.2px] text-white transition-colors hover:bg-white hover:text-black"
        >
          Register a studio
          <ArrowUpRight className="size-4" />
        </a>
      </div>
    </section>
  );
}

function PassCta({
  tier,
  name,
  freeSoldOut,
  owned,
  priceLabel,
  onWaitlist,
  onFree,
  onCheckout,
}: {
  tier: Tier;
  name: string;
  freeSoldOut: boolean;
  owned: boolean;
  priceLabel: string;
  onWaitlist: () => void;
  onFree: () => void;
  onCheckout: (tier: PaidTier) => void;
}) {
  const { phase } = useSummit();

  if (owned) {
    return (
      <Button variant="outline" disabled className="w-full">
        ✓ Your pass
      </Button>
    );
  }

  if (phase === "waitlist") {
    return (
      <Button onClick={onWaitlist} className="w-full">
        Join the priority waitlist
      </Button>
    );
  }

  if (tier === "free") {
    if (freeSoldOut) {
      return (
        <div>
          <p className="mb-3 font-switzer text-[14px] leading-[1.4] tracking-[-0.28px] text-black/65">
            All 100 free spots are taken. A Standard pass gets you into the
            interactive room, with replays and a certificate, from {priceLabel}.
          </p>
          <Button onClick={() => onCheckout("standard")} className="w-full">
            Get a Standard pass
          </Button>
        </div>
      );
    }
    if (phase === "after") {
      return (
        <Button variant="outline" disabled className="w-full">
          Registration closed
        </Button>
      );
    }
    return (
      <Button onClick={onFree} className="w-full">
        Reserve a free seat
      </Button>
    );
  }

  const paidTier = tier as PaidTier;
  return (
    <Button
      onClick={() => onCheckout(paidTier)}
      variant={paidTier === "pro" ? "solid" : "outline"}
      className="w-full"
    >
      {phase === "open" ? `Get ${name} — ${priceLabel}` : `Get ${name} pass — ${priceLabel}`}
    </Button>
  );
}
