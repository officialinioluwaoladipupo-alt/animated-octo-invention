import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AEC_LOCATIONS,
  CANONICAL_SHARE_HOST,
  DISCIPLINES,
  LIMITS,
  PRICES,
  SEAT_CAPS,
  downloadSummitIcs,
  formatSessionTimes,
  naira,
  safeExternalUrl,
  tierName,
  type InquiryKind,
  type PaidTier,
} from "../config";
import { BRAND_LOGOS } from "../data/media";
import { useFlow } from "../flow";
import { resolveImageAssetUrl } from "../lib/media";
import { useSummit } from "../store";
import { ShareCardGenerator, downloadReferralBonusPackHtml } from "./ShareCardGenerator";
import { Button } from "./ui";

const INPUT =
  "w-full border border-[#383838] bg-white px-3 py-2.5 font-space-mono text-[13px] text-black outline-none transition-colors focus:border-[#6408cd]";

const TITLES = {
  waitlist: "Join the waitlist",
  free: "Free live seat",
  checkout: "Pass checkout",
  studio_checkout: "Studio team checkout",
  lookup: "My pass",
  inquiry: "Application",
  session: "Session details",
  speaker: "Speaker bio",
  legal: "Legal notice",
} as const;

export function FlowDialog() {
  const { dialog, close } = useFlow();
  const { configFlags } = useSummit();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!dialog) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const timer = window.setTimeout(() => {
      const firstInput = dialogRef.current?.querySelector<HTMLElement>(
        "input, select, button:not([aria-label='Close'])",
      );
      firstInput?.focus();
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [dialog, close]);

  if (!dialog) return null;

  const title =
    dialog.kind === "inquiry"
      ? dialog.inquiryKind === "studio"
        ? "Studio group registration"
        : dialog.inquiryKind === "partner"
          ? "Become a founding partner"
          : "Apply as a country lead"
      : dialog.kind === "legal"
        ? dialog.doc === "privacy"
          ? "Privacy Policy"
          : "Terms of Use"
        : (dialog.kind === "checkout" || dialog.kind === "free") && configFlags.freeSummitMode
          ? "Free all-access pass"
          : dialog.kind === "studio_checkout" && configFlags.freeSummitMode
            ? "Studio group registration"
            : TITLES[dialog.kind];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="flow-dialog-title"
        className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-t-[6px] border border-[#383838] bg-white sm:rounded-[4px]"
      >
        <div className="flex items-center justify-between border-b border-[#383838] px-5 py-2.5">
          <div className="flex items-center gap-2.5">
            <img
              src={BRAND_LOGOS.iconBlackOnBone}
              alt=""
              aria-hidden="true"
              className="size-6 shrink-0 border border-[#383838]/20 object-contain"
            />
            <p
              id="flow-dialog-title"
              className="font-space-mono text-[13px] uppercase tracking-[-0.2px] text-black/75"
            >
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="flex size-10 items-center justify-center font-space-grotesk text-[16px] text-black/60 transition-colors hover:text-black"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-6">
          {dialog.kind === "waitlist" ? <WaitlistForm /> : null}
          {dialog.kind === "free" ? <FreeForm /> : null}
          {dialog.kind === "checkout" ? (
            configFlags.freeSummitMode ? <FreeForm /> : <CheckoutForm tier={dialog.tier} />
          ) : null}
          {dialog.kind === "studio_checkout" ? (
            configFlags.freeSummitMode ? <InquiryForm kind="studio" /> : <StudioCheckoutForm />
          ) : null}
          {dialog.kind === "lookup" ? <PassPortal /> : null}
          {dialog.kind === "inquiry" ? <InquiryForm kind={dialog.inquiryKind} /> : null}
          {dialog.kind === "session" ? <SessionDetailModal sessionId={dialog.sessionId} /> : null}
          {dialog.kind === "speaker" ? <SpeakerBioModal speakerId={dialog.speakerId} /> : null}
          {dialog.kind === "legal" ? <LegalModal doc={dialog.doc} /> : null}
        </div>
      </div>
    </div>
  );
}

function ErrorNote({ children }: { children: string }) {
  return (
    <p
      role="alert"
      className="mt-4 border border-[#6408cd]/40 bg-[#f4ebff] px-3 py-2.5 font-switzer text-[13px] leading-[1.4] tracking-[-0.26px] text-black"
    >
      {children}
    </p>
  );
}

function GoogleAccountBar() {
  const { user, signInWithGoogle, signOutUser } = useSummit();

  if (!user) {
    return (
      <div className="border border-[#383838] bg-[#f6f6f6] p-4">
        <p className="font-switzer text-[14px] leading-[1.4] text-black/80">
          Sign in with your Google account so your pass, waitlist priority, and vault access stay
          synced across all devices.
        </p>
        <Button type="button" onClick={signInWithGoogle} className="mt-3 w-full">
          Continue with Google
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 border border-[#383838] bg-[#f4ebff]/60 px-3 py-2.5">
      <div className="min-w-0">
        <p className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-[#6408cd]">
          Verified account
        </p>
        <p className="truncate font-space-mono text-[12px] text-black">{user.email}</p>
      </div>
      <button
        type="button"
        onClick={signOutUser}
        className="shrink-0 font-space-mono text-[12px] uppercase text-black/70 underline underline-offset-4 hover:text-black"
      >
        Switch
      </button>
    </div>
  );
}

function ProfileFields({
  displayName,
  setDisplayName,
  discipline,
  setDiscipline,
  organization,
  setOrganization,
  city,
  setCity,
  localCity,
  setLocalCity,
}: {
  displayName: string;
  setDisplayName: (v: string) => void;
  discipline: string;
  setDiscipline: (v: string) => void;
  organization: string;
  setOrganization: (v: string) => void;
  city: string;
  setCity: (v: string) => void;
  localCity: string;
  setLocalCity: (v: string) => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      <label className="block">
        <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
          Full name
        </span>
        <input
          type="text"
          required
          maxLength={LIMITS.displayNameMax}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Adaeze Okonkwo"
          className={`${INPUT} mt-1.5`}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
            Your role
          </span>
          <select
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
            className={`${INPUT} mt-1.5`}
          >
            {DISCIPLINES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
            Country
          </span>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className={`${INPUT} mt-1.5`}
          >
            {AEC_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
            City (optional)
          </span>
          <input
            type="text"
            maxLength={LIMITS.cityMax}
            value={localCity}
            onChange={(e) => setLocalCity(e.target.value)}
            placeholder="e.g. Lagos, Nairobi, Accra"
            className={`${INPUT} mt-1.5`}
          />
        </label>

        <label className="block">
          <span className="font-space-mono text-[12px] uppercase tracking-[-0.15px] text-black/70">
            Studio / Firm (optional)
          </span>
          <input
            type="text"
            maxLength={LIMITS.organizationMax}
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            placeholder="Studio or organisation"
            className={`${INPUT} mt-1.5`}
          />
        </label>
      </div>
    </div>
  );
}

function useProfileState() {
  const { attendee, user } = useSummit();
  const [displayName, setDisplayName] = useState(
    attendee.displayName || user?.displayName || "",
  );
  const [discipline, setDiscipline] = useState(attendee.discipline || DISCIPLINES[0]);
  const [organization, setOrganization] = useState(attendee.organization || "");
  const [city, setCity] = useState(attendee.city || AEC_LOCATIONS[0]);
  const [localCity, setLocalCity] = useState(attendee.localCity || "");

  useEffect(() => {
    if (attendee.displayName || user?.displayName) {
      setDisplayName((prev) => prev || attendee.displayName || user?.displayName || "");
    }
    if (attendee.discipline) setDiscipline(attendee.discipline);
    if (attendee.organization) setOrganization(attendee.organization);
    if (attendee.city) setCity(attendee.city);
    if (attendee.localCity) setLocalCity(attendee.localCity);
  }, [attendee, user]);

  return {
    displayName,
    setDisplayName,
    discipline,
    setDiscipline,
    organization,
    setOrganization,
    city,
    setCity,
    localCity,
    setLocalCity,
  };
}

function WaitlistForm() {
  const { user, attendee, joinWaitlist, pendingRefCode } = useSummit();
  const { close } = useFlow();
  const profile = useProfileState();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) {
      setError("Sign in with Google above first.");
      return;
    }
    if (!profile.displayName.trim()) {
      setError("Enter your name.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const ok = await joinWaitlist({
        displayName: profile.displayName,
        discipline: profile.discipline,
        organization: profile.organization,
        city: profile.city,
        localCity: profile.localCity,
      });
      if (ok) close();
    } catch {
      setError("Could not save waitlist registration. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
        Join the waitlist to be first to see what&apos;s on, and first in line for the lowest
        ticket prices.
      </p>
      {pendingRefCode ? (
        <p className="mt-2 font-space-mono text-[12px] uppercase text-[#6408cd]">
          Referral code active: {pendingRefCode}
        </p>
      ) : null}

      <div className="mt-4">
        <GoogleAccountBar />
      </div>

      {user ? <ProfileFields {...profile} /> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      {user ? (
        <>
          <Button type="submit" disabled={pending} className="mt-5 w-full">
            {pending
              ? "Saving…"
              : attendee.status === "unregistered"
                ? "Join the waitlist"
                : "Update attendee details"}
          </Button>
          <p className="mt-3 font-switzer text-[13px] text-black/65">
            We&apos;ll only email you about this summit. Unsubscribe any time.
          </p>
        </>
      ) : null}
    </form>
  );
}

function FreeForm() {
  const store = useSummit();
  const { close, open } = useFlow();
  const profile = useProfileState();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [soldOut, setSoldOut] = useState(false);

  const standardFrom = store.priceFor("standard")?.amount ?? PRICES.standard.regular;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!store.user) {
      setError("Sign in with Google above first.");
      return;
    }
    if (!profile.displayName.trim()) {
      setError("Enter your name.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const result = await store.registerFree({
        displayName: profile.displayName,
        discipline: profile.discipline,
        organization: profile.organization,
        city: profile.city,
        localCity: profile.localCity,
      });
      if (result === "ok") close();
      else if (result === "sold_out") {
        setSoldOut(true);
        setError(
          `All ${store.seatCaps.free} free spots are taken. A Standard pass gets you into the interactive room, with replays and a certificate, from ${naira(standardFrom)}.`,
        );
      }
    } catch {
      setError("Could not reserve free seat. Please try again.");
    } finally {
      setPending(false);
    }
  }

  const freeMode = store.configFlags.freeSummitMode;

  return (
    <form onSubmit={submit} noValidate>
      {freeMode ? (
        <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
          Claim your free all-access summit pass (₦0). Includes live sessions, interactive Zoom
          Q&amp;A, full replays, downloads &amp; certificate.
        </p>
      ) : (
        <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
          Watch the live broadcast on YouTube.{" "}
          <span className="font-space-mono text-[13px] uppercase tracking-[-0.2px] text-[#6408cd]">
            {store.freeSeatsRemaining} of {store.seatCaps.free} left
          </span>
        </p>
      )}

      <div className="mt-4">
        <GoogleAccountBar />
      </div>

      {store.user ? <ProfileFields {...profile} /> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      {store.user ? (
        <Button type="submit" disabled={pending} className="mt-5 w-full">
          {pending
            ? freeMode
              ? "Confirming pass…"
              : "Reserving seat…"
            : freeMode
              ? "Claim free all-access pass (₦0)"
              : "Reserve my free seat"}
        </Button>
      ) : null}

      {soldOut && !freeMode ? (
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full"
          onClick={() => open({ kind: "checkout", tier: "standard" })}
        >
          Get Standard — {naira(standardFrom)}
        </Button>
      ) : null}
    </form>
  );
}

function CheckoutForm({ tier }: { tier: PaidTier }) {
  const store = useSummit();
  const { close, open } = useFlow();
  const profile = useProfileState();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [updatesOptIn, setUpdatesOptIn] = useState(false);
  const [partnerShareOptIn, setPartnerShareOptIn] = useState(false);
  const [pending, setPending] = useState(false);
  const [waitingPaystack, setWaitingPaystack] = useState(false);
  const [error, setError] = useState("");
  const [paystackMode, setPaystackMode] = useState<"paystack" | "sandbox" | null>(null);
  const [authUrl, setAuthUrl] = useState("");
  const [confirmedRef, setConfirmedRef] = useState("");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data: { mode?: "paystack" | "sandbox" }) => {
        if (data.mode) setPaystackMode(data.mode);
      })
      .catch(() => setPaystackMode("sandbox"));
  }, []);

  const price = store.priceFor(tier);
  const earlyLeft = store.earlySeatsLeft(tier);
  const regular = store.regularPriceFor(tier);
  const earlyGone =
    price !== null &&
    !price.earlyBird &&
    store.phase === "open" &&
    store.attendee.isWaitlisted &&
    earlyLeft === 0;

  if (!store.configFlags.paymentsEnabled) {
    return (
      <div>
        <p className="font-switzer text-[15px] leading-[1.45] text-black">
          Ticket sales are paused briefly while we update capacity or pricing. Please check back in
          a moment.
        </p>
        <Button type="button" variant="outline" className="mt-5 w-full" onClick={close}>
          Close
        </Button>
      </div>
    );
  }

  if (!price) {
    return (
      <div>
        <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
          Ticket prices are shown when tickets open. Join the waitlist to be first in line for the
          lowest prices.
        </p>
        <Button className="mt-6 w-full" onClick={() => open({ kind: "waitlist" })}>
          Join the waitlist
        </Button>
      </div>
    );
  }

  const isUpgrade = tier === "pro" && store.attendee.status === "paid_standard";
  const baseChargeAmount = isUpgrade ? price.upgradeDelta : price.amount;
  const chargeAmount = price.referralDiscountApplied
    ? isUpgrade
      ? price.referralDiscountedDelta
      : price.referralDiscountedAmount
    : baseChargeAmount;

  function goToStep2() {
    if (!store.user) {
      setError("Sign in with Google above first.");
      return;
    }
    if (!profile.displayName.trim()) {
      setError("Enter your name.");
      return;
    }
    setError("");
    setStep(2);
  }

  async function completeCheckout(event: FormEvent) {
    event.preventDefault();
    if (!store.user) {
      setError("Sign in with Google first.");
      return;
    }
    setError("");
    setPending(true);
    setWaitingPaystack(true);

    try {
      const idToken = await store.getIdToken();
      if (!idToken) {
        setError("Session expired. Sign in again.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      const initRes = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tier,
          earlyBird: price?.earlyBird ?? false,
          alreadyPaidNgn: isUpgrade ? store.attendee.amountPaidNgn || PRICES.standard.early : 0,
          callbackOrigin: window.location.origin,
        }),
      });
      const initData = (await initRes.json()) as {
        error?: string;
        mode?: "paystack" | "sandbox";
        authorizationUrl?: string;
        reference?: string;
        chargeNgn?: number;
        totalNgn?: number;
        referralDiscountApplied?: boolean;
        exp?: number;
        signature?: string;
      };

      if (!initRes.ok || !initData.reference) {
        setError(initData.error || "Unable to start payment.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      if (initData.mode === "paystack" && initData.authorizationUrl) {
        try {
          window.sessionStorage.setItem(
            "ctrlbuild.pendingProfile",
            JSON.stringify({
              tier,
              earlyBird: price?.earlyBird ?? false,
              profile: {
                displayName: profile.displayName,
                discipline: profile.discipline,
                organization: profile.organization,
                city: profile.city,
                localCity: profile.localCity,
                updatesOptIn,
                partnerShareOptIn,
              },
            }),
          );
        } catch {
          /* ignore */
        }
        setAuthUrl(initData.authorizationUrl);
        setPending(false);
        return;
      }

      // Server-signed sandbox verification
      const verifyRes = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tier,
          reference: initData.reference,
          chargeNgn: initData.chargeNgn,
          totalNgn: initData.totalNgn,
          referralDiscountApplied: Boolean(initData.referralDiscountApplied),
          exp: initData.exp,
          signature: initData.signature,
        }),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        mode?: "paystack" | "sandbox";
        reference?: string;
        chargeNgn?: number;
        totalNgn?: number;
        referralDiscountApplied?: boolean;
        feeKobo?: number;
        channel?: string;
        paidAt?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified || !verifyData.reference || !verifyData.totalNgn) {
        setError(verifyData.error || "Payment verification failed.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      const saved = await store.completeVerifiedPurchase({
        tier,
        chargeNgn: verifyData.chargeNgn,
        totalNgn: verifyData.totalNgn,
        referralDiscountApplied: Boolean(verifyData.referralDiscountApplied),
        feeKobo: verifyData.feeKobo,
        orderMode: verifyData.mode === "paystack" ? "live" : "sandbox",
        channel: verifyData.channel,
        paidAt: verifyData.paidAt,
        paymentReference: verifyData.reference,
        earlyBird: price?.earlyBird ?? false,
        profile: {
          displayName: profile.displayName,
          discipline: profile.discipline,
          organization: profile.organization,
          city: profile.city,
          localCity: profile.localCity,
          updatesOptIn,
          partnerShareOptIn,
        },
      });
      if (saved) {
        setConfirmedRef(verifyData.reference);
        setWaitingPaystack(false);
      }
    } catch {
      setError("Checkout could not complete. Please try again.");
      setWaitingPaystack(false);
    } finally {
      setPending(false);
    }
  }

  async function shareSummit() {
    const shareUrl = store.attendee.referralCode
      ? `https://${CANONICAL_SHARE_HOST}/?ref=${store.attendee.referralCode}`
      : `https://${CANONICAL_SHARE_HOST}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      store.toast("Share link copied.", "success");
    } catch {
      store.toast("Copy blocked — share ctrlbuild.thethinkingarchitects.com.ng", "info");
    }
  }

  // Success confirmation state
  if (confirmedRef) {
    return (
      <div className="space-y-5">
        <div className="border border-[#6408cd] bg-[#f4ebff] p-4">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            ✓ Pass confirmed
          </p>
          <p className="mt-1 font-jost text-[26px] leading-tight text-black">
            {tierName(tier)} pass active
          </p>
          <p className="mt-2 font-space-mono text-[13px] text-black/80">
            Reference: <strong>{confirmedRef}</strong>
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            type="button"
            onClick={() => {
              downloadSummitIcs(tierName(tier), store.vaultStandard?.zoomJoinUrl, {
                buildDayDate: store.buildDayDate,
                summitDate: store.summitDate,
              });
              store.toast("Calendar invite (.ics) downloaded.", "success");
            }}
          >
            Add to calendar
          </Button>
          <Button type="button" variant="outline" onClick={shareSummit}>
            Share the summit
          </Button>
        </div>

        {tier === "standard" ? (
          <div className="border border-black/15 p-4">
            <p className="font-switzer text-[14px] text-black/80">
              Want the live Speaker &amp; Founder Roundtable, priority Q&amp;A and Builder Directory?
            </p>
            <button
              type="button"
              onClick={() => {
                setConfirmedRef("");
                open({ kind: "checkout", tier: "pro" });
              }}
              className="mt-2 font-space-mono text-[12px] font-bold uppercase text-[#6408cd] underline underline-offset-4"
            >
              Upgrade to Pro (pay the difference) →
            </button>
          </div>
        ) : null}

        <Button type="button" variant="outline" onClick={close} className="w-full">
          Done
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={completeCheckout} noValidate>
      {/* Header summary */}
      <div className="flex items-baseline justify-between border-b border-black/15 pb-3">
        <div>
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            {step} OF 3
          </p>
          <p className="mt-0.5 font-space-grotesk text-[16px] font-bold text-black">
            {isUpgrade ? "Upgrade Standard → Pro" : `${tierName(tier)} pass`}
          </p>
        </div>
        <div className="text-right">
          {price.referralDiscountApplied ? (
            <span className="mr-2 font-space-mono text-[13px] text-black/50 line-through">
              {naira(baseChargeAmount)}
            </span>
          ) : null}
          <span className="font-jost text-[32px] leading-none tracking-[-0.9px]">
            {naira(chargeAmount)}
          </span>
        </div>
      </div>

      {price.referralDiscountApplied ? (
        <div className="mt-3 border border-[#121212] bg-[#e2ff51] px-3 py-2 font-space-mono text-[12px] font-bold uppercase text-black">
          3/3 Ambassador Reward: 25% off Pro applied automatically
        </div>
      ) : null}

      {earlyGone ? (
        <ErrorNote>{`Early-bird seats are gone. Regular price: ${naira(regular)}.`}</ErrorNote>
      ) : null}

      {step === 1 ? (
        <div className="mt-4">
          <GoogleAccountBar />
          {store.user ? <ProfileFields {...profile} /> : null}
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          {store.user ? (
            <Button type="button" onClick={goToStep2} className="mt-5 w-full">
              Continue →
            </Button>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-4 space-y-4">
          <div className="border border-black/15 bg-[#f6f6f6] p-3.5 font-space-mono text-[12px] uppercase text-black/75">
            <p>
              {price.earlyBird
                ? `Early bird · ${earlyLeft} of ${store.seatCaps[tier]} seats left`
                : "Regular price"}
            </p>
            {isUpgrade ? (
              <p className="mt-1">
                Credited {naira(store.attendee.amountPaidNgn || PRICES.standard.early)} already paid
              </p>
            ) : null}
            <p className="mt-1">Refundable until {store.refundCutoff}</p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 border border-black/20 p-3">
            <input
              type="checkbox"
              checked={updatesOptIn}
              onChange={(e) => setUpdatesOptIn(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[#6408cd]"
            />
            <span className="font-switzer text-[14px] leading-[1.4] text-black">
              Send me summit updates.
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 border border-black/20 p-3">
            <input
              type="checkbox"
              checked={partnerShareOptIn}
              onChange={(e) => setPartnerShareOptIn(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[#6408cd]"
            />
            <span className="font-switzer text-[14px] leading-[1.4] text-black">
              Share my details with session partners who ask for them.
            </span>
          </label>

          {error ? <ErrorNote>{error}</ErrorNote> : null}

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setStep(1)} className="w-1/3">
              ← Back
            </Button>
            <Button type="button" onClick={() => setStep(3)} className="flex-1">
              Continue to payment →
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mt-4 space-y-4">
          <div className="border border-[#6408cd]/40 bg-[#f4ebff] p-3.5">
            <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
              Your price is held for 15 minutes.
            </p>
            <p className="mt-1 font-switzer text-[14px] text-black/80">
              Total due: <strong>{naira(chargeAmount)}</strong> · Paystack card, transfer or USSD.
            </p>
          </div>

          {waitingPaystack ? (
            <p className="border border-black bg-[#e2ff52] px-3 py-2.5 font-space-mono text-[12px] font-bold uppercase text-black">
              Waiting for Paystack. Don&apos;t close this page.
            </p>
          ) : null}

          {error ? <ErrorNote>{error}</ErrorNote> : null}

          {authUrl ? (
            <div className="border border-[#6408cd] bg-[#f4ebff] p-4">
              <p className="font-switzer text-[14px] text-black">
                Paystack checkout initialized. Click below to finish paying:
              </p>
              <a
                href={authUrl}
                className="mt-3 inline-flex w-full items-center justify-center bg-[#2c2c2c] px-4 py-3 font-space-grotesk text-[15px] font-bold text-[#e2ff51] hover:bg-black"
              >
                Continue to Paystack ({naira(chargeAmount)}) →
              </a>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(2)}
                disabled={pending}
                className="w-1/3"
              >
                ← Back
              </Button>
              <Button type="submit" disabled={pending} className="flex-1">
                {pending
                  ? "Processing…"
                  : paystackMode === "sandbox"
                    ? `Pay ${naira(chargeAmount)} (Sandbox)`
                    : `Pay ${naira(chargeAmount)} with Paystack`}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </form>
  );
}

function VaultLinkRow({
  label,
  url,
  note,
}: {
  label: string;
  url?: string;
  note?: string;
}) {
  const safeUrl = url ? safeExternalUrl(url) : null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-black/10 py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="font-space-grotesk text-[14px] font-medium text-black">{label}</p>
        {note ? <p className="font-space-mono text-[12px] text-black/60">{note}</p> : null}
      </div>
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 whitespace-nowrap bg-[#121212] px-3 py-1.5 font-space-mono text-[12px] uppercase text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white"
        >
          Open →
        </a>
      ) : (
        <span className="shrink-0 whitespace-nowrap font-space-mono text-[11px] uppercase text-black/45">
          Upcoming
        </span>
      )}
    </div>
  );
}

function PassPortal() {
  const store = useSummit();
  const { open } = useFlow();
  const [tab, setTab] = useState<"access" | "details">("access");
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!store.user) {
    return (
      <div className="space-y-4">
        <p className="font-switzer text-[15px] leading-[1.45] text-black/85">
          Sign in with the Google account you used to register. Your pass, room links, and vault
          stay synced here across devices.
        </p>
        <Button type="button" onClick={store.signInWithGoogle} className="w-full">
          Continue with Google
        </Button>
      </div>
    );
  }

  const { attendee, configFlags } = store;
  const freeMode = configFlags.freeSummitMode;
  const isPaid = attendee.status === "paid_standard" || attendee.status === "paid_pro";
  const hasCalendarAccess = isPaid || (freeMode && attendee.status === "free_live");
  const statusLabel =
    attendee.status === "waitlisted"
      ? "Waitlist"
      : attendee.status === "free_live"
        ? freeMode
          ? "Free All-Access Pass"
          : "Free Live Seat"
        : attendee.status === "paid_standard"
          ? "Standard Pass"
          : attendee.status === "paid_pro"
            ? "Pro Pass"
            : "Not registered";

  const displayRefUrl = attendee.referralCode
    ? `${CANONICAL_SHARE_HOST}/?ref=${attendee.referralCode}`
    : "";
  const copyRefUrl = attendee.referralCode
    ? `${window.location.origin}/?ref=${attendee.referralCode}`
    : "";

  async function copyRef() {
    if (!copyRefUrl) return;
    try {
      await navigator.clipboard.writeText(copyRefUrl);
      setCopied(true);
      store.toast("Referral link copied.", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      store.toast("Copy blocked — select and copy the link manually.", "error");
    }
  }

  function handleCalendarDownload() {
    downloadSummitIcs(
      attendee.status === "paid_pro" ? "Pro" : attendee.status === "paid_standard" ? "Standard" : "Live",
      store.vaultStandard?.zoomJoinUrl,
      {
        buildDayDate: store.buildDayDate,
        summitDate: store.summitDate,
      },
    );
    store.toast("Calendar invite (.ics) downloaded.", "success");
  }

  const vaultItems: { label: string; url?: string; note?: string }[] = [];
  if (store.vaultFree) {
    vaultItems.push({
      label: "YouTube Live Stream",
      url: store.vaultFree.youtubeStreamUrl,
      note: store.vaultFree.streamNote,
    });
  }
  if (store.vaultStandard) {
    vaultItems.push(
      {
        label: "Interactive Zoom Room",
        url: store.vaultStandard.zoomJoinUrl,
        note: store.vaultStandard.zoomPasscode
          ? `Passcode: ${store.vaultStandard.zoomPasscode}`
          : undefined,
      },
      {
        label: "Session Replays",
        url: store.vaultStandard.replayPlaylistUrl,
      },
      {
        label: "Workflow Workshop",
        url: store.vaultStandard.workshopJoinUrl,
      },
      {
        label: "Downloads & Packs",
        url: store.vaultStandard.resourcePackUrl,
      },
    );
    if (store.vaultStandard.reportUrl) {
      vaultItems.push({
        label: `State of African AEC Tech (${store.summitYear})`,
        url: store.vaultStandard.reportUrl,
        note: store.vaultStandard.certificateNote,
      });
    }
  }
  if (store.vaultPro) {
    vaultItems.push(
      {
        label: "Speaker & Founder Roundtable",
        url: store.vaultPro.roundtableUrl,
        note: store.vaultPro.roundtableSchedule,
      },
      {
        label: "Builder Directory",
        url: store.vaultPro.directoryUrl,
      },
    );
  }

  const activeLinks = vaultItems.filter((item) => Boolean(item.url && safeExternalUrl(item.url)));
  const upcomingLinks = vaultItems.filter((item) => !item.url || !safeExternalUrl(item.url));

  const metaParts = [attendee.displayName, attendee.city].filter(Boolean);
  if (attendee.refundStatus !== "none") {
    metaParts.push(`Refund ${attendee.refundStatus}`);
  }

  return (
    <div className="space-y-4">
      {/* Slim signed-in account strip */}
      <div className="flex items-center justify-between gap-3 border-b border-black/10 pb-3">
        <p className="min-w-0 truncate font-space-mono text-[12px] text-black/70">
          {store.user.email}
        </p>
        <button
          type="button"
          onClick={store.signOutUser}
          className="shrink-0 whitespace-nowrap font-space-mono text-[12px] uppercase text-black/65 underline underline-offset-4 hover:text-black"
        >
          Switch account
        </button>
      </div>

      {attendee.status === "unregistered" ? (
        <div className="space-y-4">
          <p className="font-switzer text-[15px] leading-[1.45] text-black/85">
            No pass or waitlist spot is linked to <strong>{store.user.email}</strong> yet.
          </p>
          <div className="flex flex-wrap gap-2">
            {store.phase === "waitlist" ? (
              <Button onClick={() => open({ kind: "waitlist" })} className="w-full">
                Join the waitlist
              </Button>
            ) : freeMode ? (
              <Button onClick={() => open({ kind: "free" })} className="w-full">
                Claim Free All-Access Pass (₦0)
              </Button>
            ) : (
              <>
                <Button onClick={() => open({ kind: "free" })} className="flex-1">
                  Reserve Free Live
                </Button>
                <Button
                  variant="outline"
                  onClick={() => open({ kind: "checkout", tier: "standard" })}
                  className="flex-1"
                >
                  Get Standard Pass
                </Button>
              </>
            )}
          </div>
          {store.myInquiries.length > 0 ? (
            <div className="border-t border-black/10 pt-3">
              <p className="font-space-mono text-[12px] uppercase text-black/60">
                Your applications
              </p>
              <ul className="mt-2 divide-y divide-black/10">
                {store.myInquiries.map((inq) => (
                  <li
                    key={inq.id}
                    className="flex items-center justify-between py-2 font-switzer text-[13px]"
                  >
                    <span>
                      {inq.kind === "studio"
                        ? "Studio group"
                        : inq.kind === "partner"
                          ? "Founding partner"
                          : "Country lead"}{" "}
                      · {inq.organization}
                    </span>
                    <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                      {inq.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {/* Single Primary Pass Summary Card */}
          <div className="border border-[#383838] bg-[#f9f9f9] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-jost text-[26px] leading-tight text-black">{statusLabel}</p>
                  {attendee.referralUnlocked ? (
                    <span className="border border-[#121212] bg-[#e2ff51] px-2 py-0.5 font-space-mono text-[11px] font-bold uppercase text-black">
                      VIP Ambassador · 3/3
                    </span>
                  ) : null}
                </div>
                {metaParts.length > 0 ? (
                  <p className="mt-1 font-space-mono text-[12px] text-black/65">
                    {metaParts.join(" · ")}
                  </p>
                ) : null}
              </div>
              {attendee.amountPaidNgn > 0 ? (
                <span className="shrink-0 font-space-mono text-[13px] font-bold tabular-nums text-black/80">
                  {naira(attendee.amountPaidNgn)}
                </span>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {!freeMode && attendee.status === "paid_standard" ? (
                <Button
                  type="button"
                  onClick={() => open({ kind: "checkout", tier: "pro" })}
                  className="flex-1 whitespace-nowrap"
                >
                  {attendee.referralUnlocked ? "Upgrade to Pro (25% off) →" : "Upgrade to Pro →"}
                </Button>
              ) : !freeMode && attendee.status === "free_live" && store.phase !== "waitlist" ? (
                <Button
                  type="button"
                  onClick={() => open({ kind: "checkout", tier: "standard" })}
                  className="flex-1 whitespace-nowrap"
                >
                  Upgrade to Standard →
                </Button>
              ) : null}
              {hasCalendarAccess ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCalendarDownload}
                  className="whitespace-nowrap"
                >
                  Add to calendar
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                onClick={() => setTab("details")}
                className="whitespace-nowrap"
              >
                Share card →
              </Button>
            </div>
          </div>

          {/* 3/3 Referral Reward Progress / Unlocked Strip */}
          {attendee.referralUnlocked ? (
            <div className="border border-[#121212] bg-[#e2ff51] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                  ✓ 3/3 Ambassador Rewards Unlocked ({attendee.referralCount} referrals)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    downloadReferralBonusPackHtml(
                      attendee.displayName || store.user?.displayName || "",
                      store.summitYear,
                    );
                    store.toast("Bonus Starter Kit downloaded.", "success");
                  }}
                  className="cursor-pointer bg-[#121212] px-3 py-1.5 font-space-mono text-[11px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white"
                >
                  Download Bonus Starter Kit →
                </button>
              </div>
              <p className="mt-1.5 font-switzer text-[13px] leading-[1.35] text-black/85">
                VIP Ambassador badge active on your Share Card
                {!freeMode && attendee.status !== "paid_pro"
                  ? " · Automatic 25% Pro pass reward discount ready at checkout."
                  : "."}
              </p>
            </div>
          ) : (
            <div className="border border-black/15 bg-[#f4ebff]/55 p-3">
              <div className="flex items-center justify-between font-space-mono text-[11px] uppercase text-black/75">
                <span>Referral Reward Progress (VIP Badge · Starter Kit · 25% Off Pro)</span>
                <span className="font-bold tabular-nums text-[#6408cd]">
                  {Math.min(3, attendee.referralCount)}/3
                </span>
              </div>
              <div className="mt-1.5 flex gap-1">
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
          )}

          {/* Clean 2-tab workspace: Access vs. Share & Details */}
          <div
            role="tablist"
            aria-label="Pass sections"
            className="grid grid-cols-2 gap-1 bg-[#f2f2f2] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "access"}
              onClick={() => setTab("access")}
              className={`px-3 py-2 font-space-mono text-[12px] uppercase whitespace-nowrap transition-colors ${
                tab === "access"
                  ? "bg-white font-bold text-black shadow-xs"
                  : "text-black/65 hover:text-black"
              }`}
            >
              Access &amp; links
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "details"}
              onClick={() => setTab("details")}
              className={`px-3 py-2 font-space-mono text-[12px] uppercase whitespace-nowrap transition-colors ${
                tab === "details"
                  ? "bg-white font-bold text-black shadow-xs"
                  : "text-black/65 hover:text-black"
              }`}
            >
              Share card &amp; details
            </button>
          </div>

          {tab === "access" ? (
            <div className="space-y-3 pt-1">
              {activeLinks.length > 0 ? (
                <div className="border-t border-b border-black/10">
                  {activeLinks.map((item) => (
                    <VaultLinkRow
                      key={item.label}
                      label={item.label}
                      url={item.url}
                      note={item.note}
                    />
                  ))}
                </div>
              ) : (
                <p className="font-switzer text-[14px] leading-[1.45] text-black/75">
                  {attendee.status === "waitlisted"
                    ? "You are on the early-bird waitlist. Room links unlock once you claim a seat."
                    : "Your room and vault links will unlock here before the summit starts."}
                </p>
              )}

              {upcomingLinks.length > 0 ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowUpcoming((v) => !v)}
                    className="font-space-mono text-[12px] text-[#6408cd] underline underline-offset-4 hover:text-black"
                  >
                    {showUpcoming
                      ? "Hide upcoming links"
                      : `View ${upcomingLinks.length} upcoming link${upcomingLinks.length === 1 ? "" : "s"}`}
                  </button>
                  {showUpcoming ? (
                    <div className="mt-2 border-t border-black/10">
                      {upcomingLinks.map((item) => (
                        <VaultLinkRow
                          key={item.label}
                          label={item.label}
                          url={item.url}
                          note={item.note}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4 pt-1">
              <ShareCardGenerator />

              {displayRefUrl ? (
                <div>
                  <div className="flex items-center justify-between font-space-mono text-[12px] text-black/70">
                    <span className="uppercase">Invite colleagues</span>
                    <span className="tabular-nums">{attendee.referralCount}/3 joined</span>
                  </div>
                  <div className="mt-2 flex items-stretch gap-2">
                    <div className="min-w-0 flex-1 truncate border border-black/20 bg-[#f6f6f6] px-2.5 py-2 font-space-mono text-[12px] text-black/80">
                      {displayRefUrl}
                    </div>
                    <button
                      type="button"
                      onClick={copyRef}
                      className="shrink-0 whitespace-nowrap bg-[#121212] px-3 font-space-grotesk text-[13px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              ) : null}

              {store.myInquiries.length > 0 ? (
                <div className="border-t border-black/10 pt-3">
                  <p className="font-space-mono text-[12px] uppercase text-black/60">
                    Your applications
                  </p>
                  <ul className="mt-2 divide-y divide-black/10">
                    {store.myInquiries.map((inq) => (
                      <li
                        key={inq.id}
                        className="flex items-center justify-between py-2 font-switzer text-[13px]"
                      >
                        <span>
                          {inq.kind === "studio"
                            ? "Studio group"
                            : inq.kind === "partner"
                              ? "Founding partner"
                              : "Country lead"}{" "}
                          · {inq.organization}
                        </span>
                        <span className="font-space-mono text-[12px] uppercase text-[#6408cd]">
                          {inq.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {isPaid ? (
                <div className="space-y-2 border-t border-black/10 pt-3 font-space-mono text-[12px]">
                  {attendee.paymentReference ? (
                    <div className="flex items-center justify-between gap-2 text-black/70">
                      <span className="uppercase text-black/50">Reference</span>
                      <span className="truncate text-black">{attendee.paymentReference}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-2 text-black/70">
                    <span className="uppercase text-black/50">Refund status</span>
                    <div className="flex items-center gap-3">
                      <span className="uppercase text-black">{attendee.refundStatus}</span>
                      {attendee.refundStatus === "none" ? (
                        <button
                          type="button"
                          onClick={store.requestRefund}
                          className="uppercase text-[#6408cd] underline underline-offset-4 hover:text-black"
                        >
                          Request refund
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StudioCheckoutForm() {
  const store = useSummit();
  const { close, open } = useFlow();
  const profile = useProfileState();
  const [studioName, setStudioName] = useState(store.attendee.organization || "");
  const [studioCountry, setStudioCountry] = useState(store.attendee.city || AEC_LOCATIONS[0]);
  const [studioCity, setStudioCity] = useState(store.attendee.localCity || "");
  const [studioLogoUrl, setStudioLogoUrl] = useState("");
  const [tier, setTier] = useState<PaidTier>("standard");
  const [quantity, setQuantity] = useState(3);
  const [pending, setPending] = useState(false);
  const [waitingPaystack, setWaitingPaystack] = useState(false);
  const [error, setError] = useState("");
  const [paystackMode, setPaystackMode] = useState<"paystack" | "sandbox" | null>(null);
  const [authUrl, setAuthUrl] = useState("");
  const [confirmedRef, setConfirmedRef] = useState("");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data: { mode?: "paystack" | "sandbox" }) => {
        if (data.mode) setPaystackMode(data.mode);
      })
      .catch(() => setPaystackMode("sandbox"));
  }, []);

  if (!store.configFlags.paymentsEnabled || store.phase === "waitlist") {
    return (
      <div className="space-y-4">
        <p className="font-switzer text-[15px] leading-[1.45] text-black">
          Direct team checkout opens alongside general registration. You can submit a studio group
          inquiry below in the meantime.
        </p>
        <Button
          type="button"
          onClick={() => open({ kind: "inquiry", inquiryKind: "studio" })}
          className="w-full"
        >
          Open studio group inquiry →
        </Button>
      </div>
    );
  }

  const priceInfo = store.priceFor(tier);
  const earlyBirdActive = Boolean(priceInfo?.earlyBird);
  const ebAvail = earlyBirdActive ? Math.max(0, store.earlySeatsLeft(tier)) : 0;
  const ebSeats = earlyBirdActive ? Math.min(quantity, ebAvail) : 0;
  const regSeats = quantity - ebSeats;
  const earlyUnit = tier === "standard" ? PRICES.standard.early : PRICES.pro.early;
  const regUnit = store.regularPriceFor(tier);
  const estimatedTotal = ebSeats * earlyUnit + regSeats * regUnit;

  async function submitBulk(event: FormEvent) {
    event.preventDefault();
    if (!store.user) {
      setError("Sign in with Google above first.");
      return;
    }
    if (!profile.displayName.trim() || studioName.trim().length < 2) {
      setError("Enter your full name and studio / firm name.");
      return;
    }
    setError("");
    setPending(true);
    setWaitingPaystack(true);

    try {
      const idToken = await store.getIdToken();
      if (!idToken) {
        setError("Session expired. Sign in again.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      const cleanLogoUrl =
        studioLogoUrl.trim() && /^https:\/\/.+/i.test(studioLogoUrl.trim())
          ? studioLogoUrl.trim().slice(0, 500)
          : "";

      const initRes = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tier,
          quantity,
          earlyBird: earlyBirdActive,
          studioName: studioName.trim(),
          studioCountry,
          studioCity: studioCity.trim() || studioCountry,
          studioLogoUrl: cleanLogoUrl || undefined,
          callbackOrigin: window.location.origin,
        }),
      });
      const initData = (await initRes.json()) as {
        error?: string;
        mode?: "paystack" | "sandbox";
        authorizationUrl?: string;
        reference?: string;
        chargeNgn?: number;
        totalNgn?: number;
        quantity?: number;
        exp?: number;
        signature?: string;
      };

      if (!initRes.ok || !initData.reference) {
        setError(initData.error || "Unable to initialize studio bulk checkout.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      if (initData.mode === "paystack" && initData.authorizationUrl) {
        try {
          window.sessionStorage.setItem(
            "ctrlbuild.pendingProfile",
            JSON.stringify({
              tier,
              quantity,
              earlyBird: earlyBirdActive,
              studioName: studioName.trim(),
              studioCountry,
              studioCity: studioCity.trim() || studioCountry,
              studioLogoUrl: cleanLogoUrl || undefined,
              profile: {
                displayName: profile.displayName,
                discipline: profile.discipline,
                organization: studioName.trim(),
                city: studioCountry,
                localCity: studioCity.trim(),
              },
            }),
          );
        } catch {
          /* ignore */
        }
        setAuthUrl(initData.authorizationUrl);
        setPending(false);
        return;
      }

      const verifyRes = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tier,
          quantity,
          reference: initData.reference,
          chargeNgn: initData.chargeNgn,
          totalNgn: initData.totalNgn,
          exp: initData.exp,
          signature: initData.signature,
        }),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        mode?: "paystack" | "sandbox";
        reference?: string;
        chargeNgn?: number;
        totalNgn?: number;
        feeKobo?: number;
        channel?: string;
        paidAt?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified || !verifyData.reference || !verifyData.totalNgn) {
        setError(verifyData.error || "Payment verification failed.");
        setPending(false);
        setWaitingPaystack(false);
        return;
      }

      const saved = await store.completeVerifiedBulkPurchase({
        tier,
        quantity,
        studioName: studioName.trim(),
        studioCountry,
        studioCity: studioCity.trim() || studioCountry,
        studioLogoUrl: cleanLogoUrl || undefined,
        chargeNgn: verifyData.chargeNgn,
        totalNgn: verifyData.totalNgn,
        feeKobo: verifyData.feeKobo,
        orderMode: verifyData.mode === "paystack" ? "live" : "sandbox",
        channel: verifyData.channel,
        paidAt: verifyData.paidAt,
        paymentReference: verifyData.reference,
        earlyBird: earlyBirdActive,
        profile: {
          displayName: profile.displayName,
          discipline: profile.discipline,
          organization: studioName.trim(),
          city: studioCountry,
          localCity: studioCity.trim(),
        },
      });
      if (saved) {
        setConfirmedRef(verifyData.reference);
        setWaitingPaystack(false);
        store.toast(
          `${studioName.trim()} (${quantity} passes) published to Participating Studios Wall!`,
          "success",
        );
      }
    } catch {
      setError("Studio bulk checkout failed. Please try again.");
      setWaitingPaystack(false);
    } finally {
      setPending(false);
    }
  }

  if (confirmedRef) {
    return (
      <div className="space-y-4">
        <div className="border border-[#121212] bg-[#e2ff51] p-4">
          <p className="font-space-mono text-[12px] font-bold uppercase text-black">
            ✓ Participating Studio Listed
          </p>
          <p className="mt-1 font-jost text-[26px] leading-tight text-black">
            {studioName} · {quantity} {tierName(tier)} passes
          </p>
          <p className="mt-2 font-space-mono text-[12px] text-black/80">
            Reference: <strong>{confirmedRef}</strong> · Published to Participating Studios Wall
          </p>
        </div>
        <Button type="button" onClick={() => open({ kind: "lookup" })} className="w-full">
          Open My pass &amp; Share Card →
        </Button>
        <Button type="button" variant="outline" onClick={close} className="w-full">
          Done
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submitBulk} noValidate className="space-y-4">
      <div className="border border-[#6408cd]/35 bg-[#f4ebff] p-3.5">
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          3–10 Team Passes · Auto-Listed on Studios Wall
        </p>
        <p className="mt-1 font-switzer text-[14px] text-black/80">
          Pay once via Paystack for 3 to 10 passes and automatically publish{" "}
          <strong>your studio name, city &amp; pass count</strong> on the public Participating
          Studios Wall.
        </p>
      </div>

      <GoogleAccountBar />

      {store.user ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                Lead buyer name
              </span>
              <input
                type="text"
                required
                maxLength={LIMITS.displayNameMax}
                value={profile.displayName}
                onChange={(e) => profile.setDisplayName(e.target.value)}
                placeholder="Your full name"
                className={`${INPUT} mt-1`}
              />
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                Studio / Firm name
              </span>
              <input
                type="text"
                required
                maxLength={140}
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="e.g. Studio Forma Lagos"
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">Country</span>
              <select
                value={studioCountry}
                onChange={(e) => setStudioCountry(e.target.value)}
                className={`${INPUT} mt-1`}
              >
                {AEC_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">City</span>
              <input
                type="text"
                maxLength={80}
                value={studioCity}
                onChange={(e) => setStudioCity(e.target.value)}
                placeholder="e.g. Lagos, Nairobi, Accra"
                className={`${INPUT} mt-1`}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                Pass tier
              </span>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as PaidTier)}
                className={`${INPUT} mt-1`}
              >
                <option value="standard">Standard Pass</option>
                <option value="pro">Pro Pass</option>
              </select>
            </label>

            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                Team seats ({quantity})
              </span>
              <div className="mt-1 flex items-center border border-[#383838] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(3, q - 1))}
                  className="px-3 py-2 font-space-mono text-[15px] font-bold hover:bg-[#f6f6f6]"
                >
                  −
                </button>
                <span className="flex-1 text-center font-space-mono text-[14px] font-bold tabular-nums">
                  {quantity} seats
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  className="px-3 py-2 font-space-mono text-[15px] font-bold hover:bg-[#f6f6f6]"
                >
                  +
                </button>
              </div>
            </label>
          </div>

          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/70">
              Studio logo URL (optional, https:// or public Google Drive link — marquee &amp; wall)
            </span>
            <input
              type="url"
              maxLength={500}
              value={studioLogoUrl}
              onChange={(e) => setStudioLogoUrl(e.target.value)}
              placeholder="https://yourstudio.com/logo.png or https://drive.google.com/file/d/..."
              className={`${INPUT} mt-1`}
            />
            {resolveImageAssetUrl(studioLogoUrl) ? (
              <div className="mt-2 flex items-center gap-2.5 border border-black/15 bg-[#f9f9f9] px-3 py-1.5">
                <img
                  src={resolveImageAssetUrl(studioLogoUrl)}
                  alt="Studio logo preview"
                  referrerPolicy="no-referrer"
                  className="h-7 max-w-[100px] object-contain"
                />
                <span className="font-space-mono text-[11px] uppercase text-black/60">
                  Logo preview
                </span>
              </div>
            ) : null}
          </label>

          <div className="border border-[#383838] bg-[#f9f9f9] p-3.5">
            <div className="flex items-baseline justify-between">
              <span className="font-space-mono text-[12px] uppercase text-black/70">
                {quantity} × {tierName(tier)} passes
              </span>
              <span className="font-jost text-[28px] leading-none font-medium tabular-nums text-black">
                {naira(estimatedTotal)}
              </span>
            </div>
            <p className="mt-1 font-space-mono text-[11px] uppercase text-black/60">
              {ebSeats > 0 ? `${ebSeats} early-bird` : ""}
              {ebSeats > 0 && regSeats > 0 ? " + " : ""}
              {regSeats > 0 ? `${regSeats} regular` : ""} · Verified in 1 Paystack payment
            </p>
          </div>
        </div>
      ) : null}

      {waitingPaystack ? (
        <p className="border border-black bg-[#e2ff52] px-3 py-2.5 font-space-mono text-[12px] font-bold uppercase text-black">
          Waiting for Paystack. Don&apos;t close this page.
        </p>
      ) : null}

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      {store.user ? (
        authUrl ? (
          <a
            href={authUrl}
            className="inline-flex w-full items-center justify-center bg-[#2c2c2c] px-4 py-3 font-space-grotesk text-[15px] font-bold text-[#e2ff51] hover:bg-black"
          >
            Continue to Paystack ({naira(estimatedTotal)}) →
          </a>
        ) : (
          <Button type="submit" disabled={pending} className="w-full">
            {pending
              ? "Processing…"
              : paystackMode === "sandbox"
                ? `Pay ${naira(estimatedTotal)} for ${quantity} passes (Sandbox)`
                : `Pay ${naira(estimatedTotal)} with Paystack`}
          </Button>
        )
      ) : null}
    </form>
  );
}

function InquiryForm({ kind }: { kind: InquiryKind }) {
  const { user, attendee, submitInquiry } = useSummit();
  const { close } = useFlow();
  const [name, setName] = useState(attendee.displayName || user?.displayName || "");
  const [organization, setOrganization] = useState(attendee.organization || "");
  const [country, setCountry] = useState(attendee.city || AEC_LOCATIONS[0]);
  const [seatCount, setSeatCount] = useState(kind === "studio" ? 3 : 0);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) {
      setError("Sign in with Google above first.");
      return;
    }
    if (!name.trim() || !organization.trim() || !message.trim()) {
      setError("Complete all required fields.");
      return;
    }
    if (kind === "studio" && seatCount < 3) {
      setError("Studio group wall listing requires at least 3 passes.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const ok = await submitInquiry({
        kind,
        name,
        organization,
        country,
        seatCount,
        message,
      });
      if (ok) close();
    } catch {
      setError("Could not submit application. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="font-switzer text-[15px] leading-[1.45] text-black">
        {kind === "studio"
          ? "Register 3 or more passes for your studio to appear on the Participating Studios wall with a live shoutout."
          : kind === "partner"
            ? "Each session has one founding partner who shows a product for 10 minutes. Every sponsored session is labelled."
            : "Country Leads connect their local AEC community to one pan-African stage."}
      </p>

      <div className="mt-4">
        <GoogleAccountBar />
      </div>

      {user ? (
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/70">Your name</span>
            <input
              type="text"
              required
              maxLength={LIMITS.displayNameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${INPUT} mt-1.5`}
            />
          </label>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/70">
              {kind === "studio"
                ? "Studio / Firm name"
                : kind === "partner"
                  ? "Company / Product name"
                  : "Community / Practice name"}
            </span>
            <input
              type="text"
              required
              maxLength={LIMITS.inquiryOrgMax}
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className={`${INPUT} mt-1.5`}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-space-mono text-[12px] uppercase text-black/70">Country</span>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className={`${INPUT} mt-1.5`}
              >
                {AEC_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>
            {kind === "studio" ? (
              <label className="block">
                <span className="font-space-mono text-[12px] uppercase text-black/70">
                  Number of passes (3+)
                </span>
                <input
                  type="number"
                  min={3}
                  max={500}
                  value={seatCount}
                  onChange={(e) => setSeatCount(Math.max(3, Number(e.target.value) || 3))}
                  className={`${INPUT} mt-1.5`}
                />
              </label>
            ) : null}
          </div>
          <label className="block">
            <span className="font-space-mono text-[12px] uppercase text-black/70">Notes</span>
            <textarea
              required
              rows={3}
              maxLength={LIMITS.messageMax}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                kind === "studio"
                  ? "Team disciplines or pass emails…"
                  : kind === "partner"
                    ? "Which session focus fits your product?"
                    : "Tell us about your local AEC community…"
              }
              className={`${INPUT} mt-1.5`}
            />
          </label>
        </div>
      ) : null}

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      {user ? (
        <Button type="submit" disabled={pending} className="mt-5 w-full">
          {pending ? "Submitting…" : "Submit application"}
        </Button>
      ) : null}
    </form>
  );
}

function SessionDetailModal({ sessionId }: { sessionId: string }) {
  const { sessions, speakers, speakersReleased, phase, configFlags } = useSummit();
  const { open, close } = useFlow();

  const session = sessions.find((s) => s.id === sessionId);
  if (!session) {
    return <p className="font-switzer text-[15px] text-black">Session not found.</p>;
  }

  const sessionSpeakers = speakers.filter(
    (sp) => sp.session === session.n && (speakersReleased || sp.isPublished),
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
          Session {session.n} · {session.day || "Main Summit"} ·{" "}
          {formatSessionTimes(session.startTimeWat, session.endTimeWat)}
        </p>
        <h3 className="mt-2 font-jost text-[28px] leading-tight text-black">{session.title}</h3>
      </div>

      <div className="border-t border-black/15 pt-4">
        <p className="font-space-mono text-[12px] uppercase text-black/60">What it covers</p>
        <p className="mt-1.5 font-switzer text-[15px] leading-[1.5] text-black/85">
          {session.body}
        </p>
      </div>

      {session.africanAngle ? (
        <div className="border-l-4 border-[#6408cd] bg-[#f4ebff] p-4">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            African firm angle
          </p>
          <p className="mt-1.5 font-switzer text-[15px] leading-[1.5] text-black">
            {session.africanAngle}
          </p>
        </div>
      ) : null}

      <div>
        <p className="font-space-mono text-[12px] uppercase text-black/60">Tools discussed</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {session.stack.map((tool) => (
            <span
              key={tool}
              className="border border-black/25 px-2.5 py-1 font-space-mono text-[12px] uppercase text-black"
            >
              {tool}
            </span>
          ))}
        </div>
      </div>

      {speakersReleased && sessionSpeakers.length > 0 ? (
        <div className="border-t border-black/15 pt-4">
          <p className="font-space-mono text-[12px] uppercase text-black/60">Speakers</p>
          <ul className="mt-2 space-y-2">
            {sessionSpeakers.map((sp) => (
              <li key={sp.id} className="flex items-center justify-between gap-2">
                <div className="font-switzer text-[15px] text-black">
                  <strong>{sp.name}</strong> — {sp.role}, {sp.firm} ({sp.location})
                </div>
                <button
                  type="button"
                  onClick={() => open({ kind: "speaker", speakerId: sp.id })}
                  className="shrink-0 font-space-mono text-[12px] uppercase text-[#6408cd] underline"
                >
                  Bio →
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="border border-[#383838] bg-[#f6f6f6] p-3.5">
        <p className="font-space-mono text-[12px] font-bold uppercase text-black">
          Founding partner walkthrough (10 min · clearly labelled)
        </p>
        <p className="mt-1 font-switzer text-[14px] text-black/80">
          {session.partner
            ? `Session partner: ${session.partner}. `
            : "Founding session partner slot open. "}
          {session.walkthroughNote ||
            "10-minute labelled founding partner product walkthrough included."}
        </p>
      </div>

      {phase !== "waitlist" ? (
        configFlags.freeSummitMode ? (
          <Button
            type="button"
            onClick={() => open({ kind: "free" })}
            className="w-full"
          >
            Claim free pass for this session (₦0) →
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => open({ kind: "checkout", tier: "standard" })}
            className="w-full"
          >
            Get a pass for this session →
          </Button>
        )
      ) : (
        <Button type="button" variant="outline" onClick={close} className="w-full">
          Close
        </Button>
      )}
    </div>
  );
}

function SpeakerBioModal({ speakerId }: { speakerId: string }) {
  const { speakers } = useSummit();
  const { close } = useFlow();
  const sp = speakers.find((item) => item.id === speakerId);
  if (!sp) {
    return <p className="font-switzer text-[15px] text-black">Speaker not found.</p>;
  }

  return (
    <div className="space-y-4">
      <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">
        Session {sp.session} · {sp.focus}
      </p>
      <div>
        <h3 className="font-jost text-[30px] leading-tight text-black">{sp.name}</h3>
        <p className="mt-1 font-switzer text-[16px] text-black/80">
          {sp.role} · {sp.firm}
        </p>
        <p className="font-space-mono text-[12px] uppercase text-black/60">{sp.location}</p>
      </div>
      <p className="border-t border-black/15 pt-4 font-switzer text-[16px] leading-[1.55] text-black/85">
        {sp.bio || "Full bio publishes shortly."}
      </p>
      <Button type="button" variant="outline" onClick={close} className="w-full">
        Close
      </Button>
    </div>
  );
}

function LegalModal({ doc }: { doc: "privacy" | "terms" }) {
  const { contactEmail, refundCutoff, summitYear } = useSummit();
  const { close } = useFlow();

  return (
    <div className="space-y-4 font-switzer text-[15px] leading-[1.55] text-black/85">
      {doc === "privacy" ? (
        <>
          <p>
            <strong>The Thinking Architect LTD</strong> operates [CTRL] + BUILD {summitYear}. We
            collect your name, Google account email, role, country, and optional studio/organisation
            solely to issue your summit pass, deliver session &amp; vault links, and process Paystack
            transactions.
          </p>
          <p>
            <strong>Partner sharing:</strong> Your contact details are never shared with founding
            session partners unless you explicitly tick &ldquo;Share my details with session
            partners who ask for them&rdquo; during checkout.
          </p>
          <p>
            <strong>Cookies:</strong> We use only the cookies and local browser storage strictly
            needed to keep you signed in and remember cookie-notice dismissal. No advertising
            pixels or third-party trackers are used.
          </p>
          <p>
            To update or delete your data, email{" "}
            <a href={`mailto:${contactEmail}`} className="underline">
              {contactEmail}
            </a>
            .
          </p>
        </>
      ) : (
        <>
          <p>
            Passes to <strong>[CTRL] + BUILD {summitYear}</strong> (hosted by The Thinking
            Architect LTD) grant personal access to the corresponding tier: Free Live (YouTube live
            broadcast), Standard (interactive Zoom room, replays, workshop, downloads &amp;
            certificate), or Pro (plus speaker roundtable, priority Q&amp;A &amp; Builder
            Directory).
          </p>
          <p>
            <strong>Refunds &amp; Transfers:</strong> Paid passes are refundable up to 14 days
            before the main summit ({refundCutoff}). After {refundCutoff}, passes are non-refundable
            and continue to include full replays and downloadable resources. You may update your
            attendee name up to 48 hours before the summit inside My pass.
          </p>
          <p>
            Questions? Contact{" "}
            <a href={`mailto:${contactEmail}`} className="underline">
              {contactEmail}
            </a>
            .
          </p>
        </>
      )}
      <Button type="button" variant="outline" onClick={close} className="w-full">
        Close
      </Button>
    </div>
  );
}
