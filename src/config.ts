export type Phase = "waitlist" | "open" | "live" | "after";
export type Tier = "free" | "standard" | "pro";
export type PaidTier = Exclude<Tier, "free">;
export type UserStatus =
  | "unregistered"
  | "waitlisted"
  | "free_live"
  | "paid_standard"
  | "paid_pro";

export type RefundStatus = "none" | "requested" | "refunded";
export type InquiryKind = "studio" | "partner" | "country_lead";
export type InquiryStatus = "new" | "reviewing" | "approved" | "declined";

export const PRIMARY_ADMIN_EMAIL = "officialinioluwaoladipupo@gmail.com";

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
  buildDay: "Sat 21 Aug 2027",
  buildDayShort: "SAT 21 AUG 2027",
  summit: "Fri–Sat 17–18 Sep 2027",
  summitShort: "FRI–SAT 17–18 SEP 2027",
  dateLine: "SAT 21 AUG 2027 · FRI–SAT 17–18 SEP 2027 · VIRTUAL",
  refundCutoff: "3 September 2027",
};

export const CONTACT_EMAIL = "hello@thethinkingarchitects.com.ng";
export const SITE_ORIGIN =
  typeof window !== "undefined"
    ? window.location.origin
    : "https://ctrlbuild.thethinkingarchitects.com.ng";
export const CANONICAL_SHARE_HOST = "ctrlbuild.thethinkingarchitects.com.ng";

export function naira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

export function tierName(tier: Tier): string {
  if (tier === "free") return "Free Live";
  if (tier === "standard") return "Standard";
  return "Pro";
}

/**
 * Formats a WAT ("HH:MM", UTC+1) session start time showing the viewer's local
 * timezone first, followed by WAT / EAT / GMT comparison times.
 */
export function formatSessionTimes(startWat = "10:00", endWat?: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(startWat.trim());
  if (!match) return startWat;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  // Base UTC instant for a summit date (17 Sep 2027) given WAT = UTC+1
  const utcStart = new Date(Date.UTC(2027, 8, 17, hour - 1, minute));

  const fmt = (tz: string) =>
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: tz,
    }).format(utcStart);

  const wat = fmt("Africa/Lagos");
  const eat = fmt("Africa/Nairobi");
  const gmt = fmt("UTC");

  let viewerStr = `${wat} WAT`;
  let viewerIsWat = false;
  try {
    const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const localTime = fmt(localTz);
    const localParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: localTz,
      timeZoneName: "short",
    }).formatToParts(utcStart);
    const tzAbbr = localParts.find((p) => p.type === "timeZoneName")?.value || "LOCAL";
    if (localTime === wat && (tzAbbr === "WAT" || tzAbbr === "GMT+1")) {
      viewerIsWat = true;
      viewerStr = `${wat} WAT`;
    } else {
      viewerStr = `${localTime} ${tzAbbr}`;
    }
  } catch {
    viewerIsWat = true;
  }

  const endSuffix = endWat ? `–${endWat}` : "";
  if (viewerIsWat) {
    return `${wat}${endSuffix} WAT (${eat} EAT · ${gmt} GMT)`;
  }
  return `${viewerStr} (${wat}${endSuffix} WAT · ${eat} EAT · ${gmt} GMT)`;
}

/** Downloads an .ics calendar file containing Build Day and both Main Summit days. */
export function downloadSummitIcs(tierLabel: string, joinUrl?: string): void {
  const location = joinUrl || `https://${CANONICAL_SHARE_HOST}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Thinking Architect LTD//CTRL+BUILD 2027//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:ctrlbuild-2027-buildday@thethinkingarchitects.com.ng",
    "DTSTAMP:20270101T000000Z",
    "DTSTART:20270821T090000Z",
    "DTEND:20270821T110000Z",
    `SUMMARY:[CTRL] + BUILD 2027 — Build Day Warm-Up (${tierLabel})`,
    `DESCRIPTION:2-hour pan-African AEC warm-up session. Access link emailed 24h before or via My pass on ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ctrlbuild-2027-day1@thethinkingarchitects.com.ng",
    "DTSTAMP:20270101T000000Z",
    "DTSTART:20270917T090000Z",
    "DTEND:20270917T143000Z",
    `SUMMARY:[CTRL] + BUILD 2027 — Main Summit Day 1 (${tierLabel})`,
    `DESCRIPTION:Sessions 01–03 live. Your pass: ${tierLabel}. Open My pass anytime at ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ctrlbuild-2027-day2@thethinkingarchitects.com.ng",
    "DTSTAMP:20270101T000000Z",
    "DTSTART:20270918T090000Z",
    "DTEND:20270918T143000Z",
    `SUMMARY:[CTRL] + BUILD 2027 — Main Summit Day 2 (${tierLabel})`,
    `DESCRIPTION:Sessions 04–06 live. Your pass: ${tierLabel}. Open My pass anytime at ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ctrl-build-2027.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const AEC_LOCATIONS = [
  "Nigeria",
  "Kenya",
  "Ghana",
  "South Africa",
  "Rwanda",
  "Egypt",
  "Uganda",
  "Tanzania",
  "Morocco",
  "Ethiopia",
  "Senegal",
  "Diaspora / Other",
];

export const DISCIPLINES = [
  "Architect",
  "BIM / Computational Lead",
  "Civil / Structural Engineer",
  "Quantity Surveyor",
  "Contractor / Site Lead",
  "AEC Founder / Technologist",
  "Student / Educator",
  "Other",
];

/** Synchronized volumetric limits matching firebase-blueprint.json */
export const LIMITS = {
  displayNameMax: 120,
  disciplineMax: 80,
  organizationMax: 120,
  inquiryOrgMax: 140,
  cityMax: 80,
  messageMax: 1200,
  urlMax: 500,
  bioMax: 500,
  sessionBodyMax: 600,
  sessionTitleMax: 160,
  referralCodePattern: /^[A-Z0-9]{4,16}$/,
  emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  httpsPattern: /^https:\/\/.+/,
} as const;
