import type { PaidTier, Phase, Tier } from "../config";
import { nat } from "./text";

/** Where a hero/pass call to action sends the visitor. */
export type CtaKind =
  | "waitlist"
  | "passes"
  | "checkout"
  | "stream"
  | "room"
  | "vault";

export interface Cta {
  label: string;
  kind: CtaKind;
  tier?: Tier;
  note?: string;
}

export function heroCta(
  phase: Phase,
  status: string,
  tier: PaidTier | null,
): Cta {
  const paid = status === "paid_standard" || status === "paid_pro";
  const waitlisted = status === "waitlisted";
  const freeLive = status === "free_live";

  if (phase === "waitlist") {
    if (waitlisted) {
      return {
        label: "You're on the priority list — see the passes",
        kind: "passes",
        note: "Topics unlock to you first, then the lowest ticket prices.",
      };
    }
    return {
      label: "Join the Priority Waitlist",
      kind: "waitlist",
      note: "Free to join. No prices shown until tickets open.",
    };
  }

  if (phase === "open") {
    if (freeLive) {
      return {
        label: "✓ Free spot reserved — Upgrade to the Zoom room",
        kind: "passes",
      };
    }
    if (paid) {
      return {
        label: `✓ Pass confirmed (${tier === "pro" ? "Pro" : "Standard"}) — Room opens Sept 17`,
        kind: "passes",
      };
    }
    return {
      label: waitlisted
        ? "Claim Your Early-Bird Pass →"
        : "Get Your Summit Pass →",
      kind: "passes",
      note: waitlisted
        ? "Your early-bird price is held while stock lasts."
        : undefined,
    };
  }

  if (phase === "live") {
    if (freeLive) return { label: "Watch Live on YouTube →", kind: "stream" };
    if (paid) return { label: "Enter Interactive Zoom Room →", kind: "room" };
    return { label: "Get Instant Pass to Enter Live Room →", kind: "passes" };
  }

  if (freeLive) {
    return {
      label: "Upgrade to unlock workshops, replays & report →",
      kind: "passes",
    };
  }
  if (paid) {
    return {
      label: "Open Replays, Workshops & Downloads →",
      kind: "vault",
    };
  }
  return {
    label: "Unlock Replays, Workshops & Resource Vault →",
    kind: "passes",
  };
}

/** The line at the very top of the page. */
export function statusLine(
  phase: Phase,
  paid: boolean,
  totalSeats: number,
): string {
  if (phase === "waitlist") {
    return "PHASE 01 // WAITLIST OPEN — TOPICS & EARLY ACCESS UNLOCK SOON";
  }
  if (phase === "open") {
    return `PHASE 02 // REGISTRATION LIVE — ${nat(totalSeats)} EARLY SEATS LEFT`;
  }
  if (phase === "live") {
    return `PHASE 03 // WE ARE LIVE — ${paid ? "YOUR ROOM IS OPEN" : "JOIN STREAM"}`;
  }
  return "PHASE 04 // POST-SUMMIT VAULT — REPLAYS, WORKSHOPS & RESOURCES";
}
