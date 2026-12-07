import { useEffect, useState } from "react";
import {
  PRICES,
  SEAT_CAPS,
  naira,
  type PaidTier,
  type Tier,
} from "../config";
import { resolveImageAssetUrl } from "../lib/media";
import { nat } from "../lib/text";
import { useFlow } from "../flow";
import { useSummit, type StudioDoc } from "../store";
import { ArrowUpRight } from "./Icon";
import { Button, Display, SectionLabel } from "./ui";

function StudioWallCard({ studio }: { studio: StudioDoc }) {
  const [logoErr, setLogoErr] = useState(false);
  const resolvedLogo = resolveImageAssetUrl(studio.logoUrl);

  useEffect(() => {
    setLogoErr(false);
  }, [resolvedLogo]);

  return (
    <div className="flex items-center gap-3 border border-black/20 bg-white px-3.5 py-2.5">
      {resolvedLogo && !logoErr ? (
        <img
          key={resolvedLogo}
          src={resolvedLogo}
          alt={studio.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setLogoErr(true)}
          className="size-10 shrink-0 border border-black/10 bg-white object-contain p-1"
        />
      ) : null}
      <div className="min-w-0">
        <p className="truncate font-jost text-[18px] leading-tight text-black">{studio.name}</p>
        <p className="mt-1 truncate font-space-mono text-[12px] uppercase text-black/70">
          {studio.city}, {studio.country} · {studio.seatCount} passes
        </p>
      </div>
    </div>
  );
}

const TIERS: {
  id: Tier;
  n: string;
  name: string;
  tag: string;
  waitlistBlurb: string;
  blurb: string;
  features: string[];
}[] = [
  {
    id: "free",
    n: "01",
    name: "Free Live",
    tag: "Watch only",
    waitlistBlurb: "Watch the live broadcast. First 100 registrants.",
    blurb: "Watch the live broadcast on YouTube. Open to the first 100 registrants.",
    features: [
      "Both summit days streamed live on YouTube",
      "Live stream chat",
      "No card required",
    ],
  },
  {
    id: "standard",
    n: "02",
    name: "Standard",
    tag: "Interactive",
    waitlistBlurb:
      "Join the interactive room, ask questions, and get replays, a workshop, downloads and a certificate.",
    blurb: "Interactive Zoom room, Q&A, all replays, workshop, downloads and a certificate.",
    features: [
      "Everything in Free Live",
      "Interactive Zoom room and live Q&A",
      "Session replays & Tear-Down slide pack",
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
    waitlistBlurb:
      "Everything in Standard, plus a live roundtable with speakers and founders, priority questions and the Builder Directory.",
    blurb: "Everything in Standard, plus speaker roundtable, priority Q&A and Builder Directory.",
    features: [
      "Everything in Standard",
      "Live roundtable with speakers and founders",
      "Priority questions in every session",
      "Builder Directory listing & access",
    ],
  },
];

export function Passes() {
  const store = useSummit();
  const { run, open } = useFlow();
  const { phase, freeSeatsRemaining, attendee, studios, refundCutoff, topicsReleased, seatCaps, configFlags, sessions } = store;

  const freeMode = configFlags.freeSummitMode;
  const freeSoldOut = !freeMode && freeSeatsRemaining === 0;
  const standardFrom = store.priceFor("standard")?.amount ?? store.regularPriceFor("standard");
  const approvedStudios = studios.filter((s) => s.approved);
  const sectionNum = topicsReleased ? "03" : "02";
  const mainSessionsCount =
    sessions.filter((s) => s.day !== "Build Day" && s.n !== "BD").length || sessions.length || 6;

  // In Phase 4 (after), show post-summit vault passes (Standard, Pro) cleanly
  const displayedTiers = phase === "after" ? TIERS.filter((t) => t.id !== "free") : TIERS;

  return (
    <section
      id="passes"
      className="border-t border-black/10 px-4 pt-[56px] pb-[64px] md:px-8 lg:px-[30px] lg:pt-[88px] lg:pb-[96px]"
    >
      <div className="flex flex-col gap-6 lg:gap-8">
        <SectionLabel>{sectionNum} // PASSES</SectionLabel>
        <Display>
          {freeMode
            ? phase === "after"
              ? "Unlock the vault free."
              : "Free all-access pass."
            : phase === "after"
              ? "Unlock the vault."
              : "Three ways to attend."}
        </Display>
      </div>
      {freeMode ? (
        <div className="mt-5 border border-[#121212] bg-[#e2ff51] px-4 py-3 font-space-mono text-[12px] font-bold uppercase tracking-[-0.15px] text-black">
          FREE SUMMIT MODE ACTIVE — PAYMENTS ARE OFF (₦0). LIVE INTERACTIVE ROOMS, REPLAYS &amp; CERTIFICATE ARE OPEN TO EVERYONE.
        </div>
      ) : null}
      <p className="mt-5 max-w-[56ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/75 lg:text-[18px]">
        {freeMode
          ? `This edition is 100% free to attend (₦0) — claim your pass below for live sessions, interactive Zoom Q&A, all ${mainSessionsCount} session replays, downloads and your certificate.`
          : phase === "waitlist"
            ? "Waitlist members get first access to the lowest prices. Prices are shown when tickets open."
            : phase === "after"
              ? `Post-summit vault access includes all ${mainSessionsCount} session replays, the Tear-Down slide pack, workshop access, downloads and your certificate.`
              : "Free to watch, or pick a pass for the interactive room, replays, workshop, downloads and certificate."}
      </p>

      <div
        className={`mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 ${
          displayedTiers.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3"
        }`}
      >
        {displayedTiers.map((tier) => {
          const isPro = tier.id === "pro";
          const paidTier = tier.id === "free" ? null : (tier.id as PaidTier);
          const price = paidTier ? store.priceFor(paidTier) : null;
          const seatsLeft = paidTier ? store.earlySeatsLeft(paidTier) : 0;
          const seatsCap = paidTier ? seatCaps[paidTier] : seatCaps.free;
          const owned =
            paidTier === "standard"
              ? attendee.status === "paid_standard" ||
                attendee.status === "paid_pro" ||
                (freeMode && attendee.status === "free_live")
              : paidTier === "pro"
                ? attendee.status === "paid_pro" || (freeMode && attendee.status === "free_live")
                : attendee.status === "free_live";
          const isUpgradeToPro = !freeMode && paidTier === "pro" && attendee.status === "paid_standard";

          return (
            <article
              key={tier.id}
              className={`flex flex-col rounded-[4px] border p-5 lg:p-7 ${
                isPro ? "border-[#6408cd]/35 bg-[#f4ebff]" : "border-[#383838] bg-white"
              }`}
            >
              <div className="flex items-baseline justify-between font-space-mono text-[12px] uppercase tracking-[-0.2px]">
                <span className="text-black/70">Tier {tier.n}</span>
                <span className={isPro ? "text-[#6408cd]" : "text-black/65"}>{tier.tag}</span>
              </div>

              <h3 className="mt-4 font-jost text-[34px] leading-none font-normal tracking-[-0.9px]">
                {tier.name}
              </h3>
              <p className="mt-2 min-h-[48px] font-switzer text-[15px] leading-[1.4] tracking-[-0.3px] text-black/80">
                {freeMode && tier.id === "free"
                  ? "Open admission — interactive access and replays included free."
                  : phase === "waitlist"
                    ? tier.waitlistBlurb
                    : tier.blurb}
              </p>

              {/* Prices hidden during waitlist phase per v3 rule */}
              {phase !== "waitlist" ? (
                <div className="mt-5 border-t border-black/15 pt-4">
                  {freeMode ? (
                    <>
                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="font-jost text-[40px] leading-none tracking-[-1.2px]">
                          ₦0
                        </span>
                        {paidTier ? (
                          <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                            Free to attend
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 font-space-mono text-[12px] uppercase tracking-[-0.18px] text-black/70">
                        {tier.id === "pro"
                          ? "Community & roundtable access included"
                          : "Full live + interactive & replay access"}
                      </p>
                    </>
                  ) : tier.id === "free" ? (
                    <>
                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="font-jost text-[40px] leading-none tracking-[-1.2px]">
                          ₦0
                        </span>
                      </div>
                      <p className="mt-1.5 font-space-mono text-[12px] uppercase tracking-[-0.18px] text-black/70">
                        {freeSoldOut
                          ? `All ${seatCaps.free} free spots claimed`
                          : `${nat(freeSeatsRemaining)} of ${seatCaps.free} spots left`}
                      </p>
                    </>
                  ) : price ? (
                    <>
                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="font-jost text-[40px] leading-none tracking-[-1.2px]">
                          {naira(
                            isUpgradeToPro
                              ? price.referralDiscountApplied
                                ? price.referralDiscountedDelta
                                : price.upgradeDelta
                              : price.referralDiscountApplied
                                ? price.referralDiscountedAmount
                                : price.amount,
                          )}
                        </span>
                        {isUpgradeToPro ? (
                          <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                            {price.referralDiscountApplied ? "25% Ambassador discount" : "Upgrade difference"}
                          </span>
                        ) : price.referralDiscountApplied ? (
                          <span className="font-space-mono text-[13px] text-black/55 line-through">
                            {naira(price.amount)}
                          </span>
                        ) : price.earlyBird ? (
                          <span className="font-space-mono text-[13px] text-black/55 line-through">
                            {naira(store.regularPriceFor(paidTier!))}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 font-space-mono text-[12px] uppercase tracking-[-0.18px] text-[#6408cd]">
                        {price.referralDiscountApplied
                          ? "3/3 Ambassador 25% reward applied"
                          : phase === "after"
                            ? "Full replay & vault access"
                            : price.earlyBird
                              ? `Early bird · ${nat(seatsLeft)} of ${seatsCap} left`
                              : "Regular price"}
                      </p>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className="mt-5 border-t border-black/15 pt-4">
                  <p className="font-space-mono text-[12px] uppercase tracking-[-0.18px] text-black/70">
                    {freeMode
                      ? "Free admission (₦0)"
                      : tier.id === "free"
                        ? `First ${nat(seatCaps.free)} registrants`
                        : `First ${nat(seatsCap)} early-bird seats to waitlist`}
                  </p>
                </div>
              )}

              <ul className="mt-5 flex-1 space-y-2">
                {tier.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex gap-2.5 font-switzer text-[15px] leading-[1.35] tracking-[-0.3px] text-black/85"
                  >
                    <span className="mt-[7px] inline-block size-[5px] shrink-0 bg-[#6408cd]/70" />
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
                  isUpgrade={isUpgradeToPro}
                  priceLabel={
                    price
                      ? naira(
                          isUpgradeToPro
                            ? price.referralDiscountApplied
                              ? price.referralDiscountedDelta
                              : price.upgradeDelta
                            : price.referralDiscountApplied
                              ? price.referralDiscountedAmount
                              : price.amount,
                        )
                      : naira(standardFrom)
                  }
                  onWaitlist={() => run({ label: "", kind: "waitlist" })}
                  onFree={() => open({ kind: "free" })}
                  onCheckout={(tierId) => open({ kind: "checkout", tier: tierId })}
                  onPortal={() => open({ kind: "lookup" })}
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-space-mono text-[12px] uppercase leading-[1.5] tracking-[-0.18px] text-black/70">
          {freeMode
            ? "Free admission enabled (₦0). No payment required."
            : phase === "waitlist"
              ? "Waitlist members get first access to the lowest prices. Prices are shown when tickets open."
              : phase === "open"
                ? "Early-bird pricing is held for waitlist members while stock lasts."
                : "Paystack checkout. Replays and resources stay with you."}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={() => open({ kind: "lookup" })}
            className="font-space-mono text-[12px] uppercase tracking-[-0.18px] text-black/80 underline underline-offset-4 transition-colors hover:text-black"
          >
            Already registered or paid? Sign in.
          </button>
          {phase !== "after" && !freeMode ? (
            <span className="font-space-mono text-[12px] uppercase tracking-[-0.18px] text-black/70">
              Refundable until {refundCutoff}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-12 flex flex-col gap-5 bg-[#121212] px-5 py-6 text-white lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div>
          <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#e2ff51]">
            Studios · 3 to 10 Team Passes
          </p>
          <p className="mt-2 max-w-[58ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.28px] text-white/90 lg:text-[18px]">
            {phase !== "waitlist" && configFlags.paymentsEnabled
              ? "Buy 3–10 Standard or Pro passes in one checkout and publish your practice automatically on the Participating Studios Wall."
              : "Register 3 or more passes from your studio to appear on the Participating Studios wall with a live shoutout."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {phase !== "waitlist" && configFlags.paymentsEnabled ? (
            <button
              type="button"
              onClick={() => open({ kind: "studio_checkout" })}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 bg-[#e2ff51] px-4 py-3 font-space-grotesk text-[15px] font-bold tracking-[-0.2px] text-black transition-colors hover:bg-white"
            >
              Buy 3–10 studio passes
              <ArrowUpRight className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => open({ kind: "inquiry", inquiryKind: "studio" })}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 border border-white/50 px-4 py-3 font-space-grotesk text-[15px] font-bold tracking-[-0.2px] text-white transition-colors hover:bg-white hover:text-black"
          >
            {phase !== "waitlist" && configFlags.paymentsEnabled ? "Custom 11+ / invoice" : "Register a studio"}
            <ArrowUpRight className="size-4" />
          </button>
        </div>
      </div>

      {approvedStudios.length > 0 ? (
        <div className="mt-4 border border-[#383838] bg-[#f6f6f6] p-5 lg:p-6">
          <p className="font-space-mono text-[12px] uppercase tracking-[-0.2px] text-[#6408cd]">
            Participating Studios Wall ({approvedStudios.length})
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {approvedStudios.map((st) => (
              <StudioWallCard key={st.id} studio={st} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function PassCta({
  tier,
  name,
  freeSoldOut,
  owned,
  isUpgrade,
  priceLabel,
  onWaitlist,
  onFree,
  onCheckout,
  onPortal,
}: {
  tier: Tier;
  name: string;
  freeSoldOut: boolean;
  owned: boolean;
  isUpgrade: boolean;
  priceLabel: string;
  onWaitlist: () => void;
  onFree: () => void;
  onCheckout: (tier: PaidTier) => void;
  onPortal: () => void;
}) {
  const { phase, configFlags, seatCaps } = useSummit();

  if (owned) {
    return (
      <Button variant="outline" onClick={onPortal} className="w-full">
        ✓ Pass confirmed — open My pass
      </Button>
    );
  }

  if (phase === "waitlist") {
    return (
      <Button onClick={onWaitlist} disabled={!configFlags.waitlistEnabled} className="w-full">
        {configFlags.waitlistEnabled ? "Join the waitlist" : "Waitlist paused"}
      </Button>
    );
  }

  if (configFlags.freeSummitMode) {
    return (
      <Button onClick={onFree} className="w-full">
        Claim free pass — ₦0
      </Button>
    );
  }

  if (tier === "free") {
    if (!configFlags.freeRegistrationEnabled) {
      return (
        <Button disabled variant="outline" className="w-full">
          Free registration paused
        </Button>
      );
    }
    if (freeSoldOut) {
      return (
        <div>
          <p className="mb-3 font-switzer text-[14px] leading-[1.4] tracking-[-0.28px] text-black/75">
            All {seatCaps.free} free spots are taken. A Standard pass gets you into the interactive room, with
            replays and a certificate, from {priceLabel}.
          </p>
          <Button
            onClick={() => onCheckout("standard")}
            disabled={!configFlags.paymentsEnabled}
            className="w-full"
          >
            {configFlags.paymentsEnabled ? `Get Standard — ${priceLabel}` : "Ticket sales paused"}
          </Button>
        </div>
      );
    }
    return (
      <Button onClick={onFree} className="w-full">
        Reserve a free seat
      </Button>
    );
  }

  const paidTier = tier as PaidTier;
  if (!configFlags.paymentsEnabled) {
    return (
      <Button disabled variant="outline" className="w-full">
        Ticket sales paused
      </Button>
    );
  }

  return (
    <Button
      onClick={() => onCheckout(paidTier)}
      variant={paidTier === "pro" ? "solid" : "outline"}
      className="w-full"
    >
      {isUpgrade
        ? `Upgrade to Pro — ${priceLabel}`
        : `Get ${name} — ${priceLabel}`}
    </Button>
  );
}
