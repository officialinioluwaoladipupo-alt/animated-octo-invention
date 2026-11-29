export type Phase = "waitlist" | "open" | "live" | "after";
export type Tier = "free" | "standard" | "pro";
export type PaidTier = Exclude<Tier, "free">;
export type UserStatus =
  | "unregistered"
  | "waitlisted"
  | "free_live"
  | "paid_standard"
  | "paid_pro";

export const SEAT_CAPS = { free: 100, standard: 150, pro: 75 } as const;

export const PRICES: Record<PaidTier, { early: number; regular: number }> = {
  standard: { early: 2500, regular: 3500 },
  pro: { early: 7500, regular: 10000 },
};

export const PHASES: { id: Phase; index: string; name: string }[] = [
  { id: "waitlist", index: "01", name: "Waitlist" },
  { id: "open", index: "02", name: "Registration" },
  { id: "live", index: "03", name: "Live" },
  { id: "after", index: "04", name: "Vault" },
];

export const DATES = {
  buildDay: "Sat 21 August 2027",
  buildDayShort: "Sat 21 Aug 2027",
  summit: "Fri 17 – Sat 18 September 2027",
  summitShort: "17–18 Sept 2027",
  refundCutoff: "3 September 2027",
};

export const CONTACT_EMAIL = "hello@thethinkingarchitects.com.ng";
export const SITE_ORIGIN = "https://ctrlbuild.thethinkingarchitects.com.ng";

export function naira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

export function tierName(tier: Tier): string {
  if (tier === "free") return "Free Live";
  if (tier === "standard") return "Standard";
  return "Pro";
}

export const AEC_LOCATIONS = [
  "Lagos",
  "Nairobi",
  "Accra",
  "Johannesburg",
  "Kigali",
  "Cairo",
  "Kampala",
  "Dar es Salaam",
  "Abuja",
  "Cape Town",
];
