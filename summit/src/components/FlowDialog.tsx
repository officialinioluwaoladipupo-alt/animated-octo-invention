import { useEffect, useState, type FormEvent } from "react";
import { PRICES, SEAT_CAPS, naira, tierName, type PaidTier } from "../config";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { Button } from "./ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INPUT =
  "w-full border border-[#383838] bg-white px-3 py-2.5 font-space-mono text-[12px] text-black outline-none transition-colors focus:border-[#6408cd]";

const TITLES = {
  waitlist: "Priority waitlist",
  free: "Free live seat",
  checkout: "Pass checkout",
  lookup: "Find your pass",
} as const;

export function FlowDialog() {
  const { dialog, close } = useFlow();

  useEffect(() => {
    if (!dialog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [dialog, close]);

  if (!dialog) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="flow-dialog-title"
        className="max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-[6px] border border-[#383838] bg-white sm:rounded-[4px]"
      >
        <div className="flex items-center justify-between border-b border-[#383838] px-5 py-3">
          <p
            id="flow-dialog-title"
            className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45"
          >
            {TITLES[dialog.kind]}
          </p>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="font-space-grotesk text-[14px] text-black/40 transition-colors hover:text-black"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-6">
          {dialog.kind === "waitlist" ? <WaitlistForm /> : null}
          {dialog.kind === "free" ? <FreeForm /> : null}
          {dialog.kind === "checkout" ? <CheckoutForm tier={dialog.tier} /> : null}
          {dialog.kind === "lookup" ? <LookupForm /> : null}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/45">
        {label}
      </span>
      <input
        type="email"
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="you@studio.com"
        className={`${INPUT} mt-2`}
      />
    </label>
  );
}

function ErrorNote({ children }: { children: string }) {
  return (
    <p
      role="alert"
      className="mt-4 border border-[#6408cd]/30 bg-[#f4ebff] px-3 py-2.5 font-switzer text-[13px] leading-[1.4] tracking-[-0.26px] text-black"
    >
      {children}
    </p>
  );
}

function WaitlistForm() {
  const { joinWaitlist } = useSummit();
  const { close } = useFlow();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    joinWaitlist(email);
    close();
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
        Get first look at session topics, the speaker line-up and the lowest
        ticket prices when registration opens.
      </p>
      <div className="mt-5">
        <Field label="Email" value={email} onChange={setEmail} autoFocus />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" className="mt-5 w-full">
        Join the priority waitlist
      </Button>
      <p className="mt-4 font-space-mono text-[9px] uppercase leading-[1.6] tracking-[-0.18px] text-black/40">
        One short email when topics unlock. No card, no spam.
      </p>
    </form>
  );
}

function FreeForm() {
  const store = useSummit();
  const { close, open } = useFlow();
  const [email, setEmail] = useState(store.attendee.email);
  const [error, setError] = useState("");

  const standardFrom = store.priceFor("standard")?.amount ?? PRICES.standard.regular;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    const result = store.registerFree(email);
    if (result === "ok") close();
    else
      setError(
        `All ${SEAT_CAPS.free} free spots are taken. A Standard pass gets you into the interactive room, with replays and a certificate, from ${naira(standardFrom)}.`,
      );
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
        Watch both summit days live on YouTube.{" "}
        <span className="font-space-mono text-[11px] uppercase tracking-[-0.2px] text-[#6408cd]">
          {store.freeSeatsRemaining} of {SEAT_CAPS.free} left
        </span>
      </p>
      <div className="mt-5">
        <Field label="Email" value={email} onChange={setEmail} autoFocus />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" className="mt-5 w-full">
        Reserve my free seat
      </Button>
      {error ? (
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full"
          onClick={() => open({ kind: "checkout", tier: "standard" })}
        >
          Get a Standard pass →
        </Button>
      ) : null}
      <p className="mt-4 font-space-mono text-[9px] uppercase leading-[1.6] tracking-[-0.18px] text-black/40">
        No card required. The stream link arrives by email.
      </p>
    </form>
  );
}

function CheckoutForm({ tier }: { tier: PaidTier }) {
  const store = useSummit();
  const { close } = useFlow();
  const [email, setEmail] = useState(store.attendee.email);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);

  const price = store.priceFor(tier);
  const earlyLeft = store.earlySeatsLeft(tier);
  const regular = PRICES[tier].regular;
  const earlyGone =
    price !== null &&
    !price.earlyBird &&
    store.phase === "open" &&
    store.attendee.isWaitlisted &&
    earlyLeft === 0;
  const amount = price?.amount ?? regular;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError("");
    setFailed(false);
    setPending(true);
    window.setTimeout(() => {
      const result = store.purchase(email, tier);
      setPending(false);
      store.toast(
        `Pass confirmed — ${tierName(tier)}, ${naira(result.amount)}. Room opens 17 September.`,
        "success",
      );
      close();
    }, 900);
  }

  if (!price) {
    return (
      <div>
        <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
          Prices open with registration. Join the priority list and you&apos;ll get
          first access to the lowest prices.
        </p>
        <Button className="mt-6 w-full" onClick={() => close()}>
          Close
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="flex items-baseline justify-between border-b border-black/15 pb-4">
        <span className="font-space-mono text-[10px] uppercase tracking-[-0.2px] text-black/45">
          {tierName(tier)} pass
        </span>
        <span className="font-jost text-[32px] leading-none tracking-[-0.9px]">
          {naira(amount)}
        </span>
      </div>

      <ul className="mt-4 space-y-1.5 font-space-mono text-[9px] uppercase leading-[1.6] tracking-[-0.18px] text-black/45">
        <li>
          {price.earlyBird
            ? `Early bird · ${earlyLeft} of ${SEAT_CAPS[tier]} seats left`
            : "Regular price"}
        </li>
        <li>Paystack · card, transfer or USSD</li>
        <li>Refundable until 3 September 2027</li>
      </ul>

      {earlyGone ? (
        <ErrorNote>
          {`Early-bird seats are gone. Regular price: ${naira(regular)}.`}
        </ErrorNote>
      ) : null}

      <div className="mt-5">
        <Field label="Email" value={email} onChange={setEmail} autoFocus />
      </div>

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <Button type="submit" disabled={pending} className="mt-5 w-full">
        {pending ? "Confirming payment…" : `Pay ${naira(amount)} with Paystack`}
      </Button>
      {pending ? (
        <p className="mt-3 font-space-mono text-[9px] uppercase tracking-[-0.18px] text-black/45">
          We&apos;re confirming your payment. This can take a minute.
        </p>
      ) : null}
      {failed ? (
        <ErrorNote>
          Your payment didn&apos;t go through. You haven&apos;t been charged. Try
          again.
        </ErrorNote>
      ) : null}
      <p className="mt-4 font-space-mono text-[9px] uppercase leading-[1.6] tracking-[-0.18px] text-black/40">
        Demo checkout — no card is charged and no email is sent.
      </p>
      <button
        type="button"
        onClick={() => {
          setFailed(true);
          setError("");
        }}
        className="mt-3 w-full text-center font-space-mono text-[8px] uppercase tracking-[-0.16px] text-black/35 underline underline-offset-4 transition-colors hover:text-black"
      >
        Simulate a failed payment (demo)
      </button>
    </form>
  );
}

function LookupForm() {
  const store = useSummit();
  const { close } = useFlow();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    const tier = store.claimPass(email);
    if (!tier) {
      setError(
        "We couldn't find that email. Check the spelling or use the one you paid with.",
      );
      return;
    }
    store.toast(`Pass restored — ${tierName(tier)}. Welcome back.`, "success");
    close();
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="font-switzer text-[15px] leading-[1.45] tracking-[-0.3px] text-black">
        Use the email you paid with to reopen your pass and your room link.
      </p>
      <div className="mt-5">
        <Field label="Email" value={email} onChange={setEmail} autoFocus />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" className="mt-5 w-full">
        Enter
      </Button>
    </form>
  );
}
