import type { PaidTier, Phase, Tier, UserStatus } from "../config";
import { nat } from "./text";

/** Where a hero/state call to action sends the visitor. */
export type CtaKind =
  | "waitlist"
  | "passes"
  | "checkout"
  | "stream"
  | "room"
  | "vault"
  | "portal"
  | "calendar";

export interface Cta {
  label: string;
  kind: CtaKind;
  tier?: Tier;
  note?: string;
}

/** Exact v3 top-bar & hero State Button label table. */
export function stateButtonCta(
  phase: Phase,
  status: UserStatus,
  freeSummitMode = false,
): Cta {
  const paid = status === "paid_standard" || status === "paid_pro";
  const waitlisted = status === "waitlisted";
  const freeLive = status === "free_live";
  const hasFullFreeAccess = freeSummitMode && (freeLive || paid);

  if (phase === "waitlist") {
    if (freeLive || paid) {
      return { label: "My pass", kind: "portal" };
    }
    if (waitlisted) {
      return { label: "You're on the list ✓", kind: "portal" };
    }
    return { label: "Join the waitlist", kind: "waitlist" };
  }

  if (phase === "open") {
    if (paid || hasFullFreeAccess) return { label: "Pass confirmed ✓", kind: "portal" };
    if (freeSummitMode) return { label: "Claim free pass", kind: "passes" };
    if (freeLive) return { label: "Upgrade", kind: "passes" };
    if (waitlisted) return { label: "Claim early bird", kind: "passes" };
    return { label: "Get a pass", kind: "passes" };
  }

  if (phase === "live") {
    if (paid || hasFullFreeAccess) return { label: "Enter room", kind: "room" };
    if (freeSummitMode) return { label: "Claim free pass", kind: "passes" };
    if (freeLive) return { label: "Watch live", kind: "stream" };
    return { label: "Get a pass", kind: "passes" };
  }

  // phase === "after"
  if (paid || hasFullFreeAccess) return { label: "Open vault", kind: "vault" };
  if (freeSummitMode) return { label: "Unlock free vault", kind: "passes" };
  if (freeLive) return { label: "Upgrade", kind: "passes" };
  return { label: "Unlock replays", kind: "passes" };
}

export function heroCta(
  phase: Phase,
  status: UserStatus,
  _tier: PaidTier | null,
): Cta {
  if (phase === "open" && (status === "paid_standard" || status === "paid_pro")) {
    return { label: "Add to calendar", kind: "calendar" };
  }
  return stateButtonCta(phase, status);
}

/** Exact v3 Status Bar copy. */
export function statusLine(
  phase: Phase,
  totalSeats: number,
  liveSessionTitle?: string,
  isBreak?: boolean,
): string {
  if (phase === "waitlist") {
    return "PHASE 01 // WAITLIST OPEN";
  }
  if (phase === "open") {
    return `PHASE 02 // REGISTRATION OPEN · ${nat(totalSeats)} EARLY SEATS LEFT`;
  }
  if (phase === "live") {
    if (isBreak) return "PHASE 03 // LIVE NOW · BREAK";
    return `PHASE 03 // LIVE NOW · ${liveSessionTitle || "MAIN STAGE"}`;
  }
  return "PHASE 04 // VAULT OPEN";
}
