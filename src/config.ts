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

const MONTH_LOOKUP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function formatUtcDisplayDate(d: Date): string {
  return `${WEEKDAYS_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function isoDateFromUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatIsoDateToDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? "" : formatUtcDisplayDate(d);
}

export function formatCutoffFromIso(iso: string, daysBefore: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() - daysBefore);
  return `${d.getUTCDate()} ${MONTHS_FULL[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function formatSummitRangeFromIsos(iso1: string, iso2?: string): string {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso1.trim());
  if (!m1) return "";
  const d1 = new Date(Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3])));
  if (Number.isNaN(d1.getTime())) return "";

  const m2 = iso2 ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso2.trim()) : null;
  if (!m2) {
    return formatUtcDisplayDate(d1);
  }
  const d2 = new Date(Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3])));
  if (Number.isNaN(d2.getTime()) || d2.getTime() === d1.getTime()) {
    return formatUtcDisplayDate(d1);
  }

  const wd1 = WEEKDAYS_SHORT[d1.getUTCDay()];
  const wd2 = WEEKDAYS_SHORT[d2.getUTCDay()];
  const mon1 = MONTHS_SHORT[d1.getUTCMonth()];
  const mon2 = MONTHS_SHORT[d2.getUTCMonth()];
  const y1 = d1.getUTCFullYear();
  const y2 = d2.getUTCFullYear();

  if (y1 === y2 && d1.getUTCMonth() === d2.getUTCMonth()) {
    return `${wd1}–${wd2} ${d1.getUTCDate()}–${d2.getUTCDate()} ${mon1} ${y1}`;
  }
  if (y1 === y2) {
    return `${wd1} ${d1.getUTCDate()} ${mon1} – ${wd2} ${d2.getUTCDate()} ${mon2} ${y1}`;
  }
  return `${formatUtcDisplayDate(d1)} – ${formatUtcDisplayDate(d2)}`;
}

export function parseSingleDateLabel(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const d = new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // e.g. "Sat 21 Aug 2027" or "21 August 2027"
  const dmy = /(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/.exec(trimmed);
  if (dmy) {
    const mon = MONTH_LOOKUP[dmy[2].toLowerCase()];
    if (mon !== undefined) {
      const d = new Date(Date.UTC(Number(dmy[3]), mon, Number(dmy[1])));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // e.g. "Aug 21, 2027"
  const mdy = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(trimmed);
  if (mdy) {
    const mon = MONTH_LOOKUP[mdy[1].toLowerCase()];
    if (mon !== undefined) {
      const d = new Date(Date.UTC(Number(mdy[3]), mon, Number(mdy[2])));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  return null;
}

export function parseSummitDateRange(summitDate?: string, buildDayDate?: string): {
  year: string;
  buildDayUtc: Date;
  day1Utc: Date;
  day2Utc: Date;
  day1Label: string;
  day2Label: string;
} {
  const defaultBuildDay = new Date(Date.UTC(2027, 7, 21));
  const defaultDay1 = new Date(Date.UTC(2027, 8, 17));
  const defaultDay2 = new Date(Date.UTC(2027, 8, 18));

  const buildDayUtc = parseSingleDateLabel(buildDayDate) || defaultBuildDay;
  const s = (summitDate || DATES.summit).trim();

  // Case 1: Same-month range like "Fri–Sat 17–18 Sep 2027" or "17-18 September 2027"
  const sameMonthRange = /(\d{1,2})\s*[–-]\s*(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/.exec(s);
  if (sameMonthRange) {
    const mon = MONTH_LOOKUP[sameMonthRange[3].toLowerCase()];
    const yr = Number(sameMonthRange[4]);
    if (mon !== undefined) {
      const d1 = new Date(Date.UTC(yr, mon, Number(sameMonthRange[1])));
      const d2 = new Date(Date.UTC(yr, mon, Number(sameMonthRange[2])));
      if (!Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
        return {
          year: String(yr),
          buildDayUtc,
          day1Utc: d1,
          day2Utc: d2,
          day1Label: formatUtcDisplayDate(d1),
          day2Label: formatUtcDisplayDate(d2),
        };
      }
    }
  }

  // Case 2: Cross-month range like "Fri 31 Oct – Sat 1 Nov 2026" or "30 Sep – 1 Oct 2027"
  const crossMonthRange =
    /(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?\s*[–-]\s*(?:[A-Za-z]+\s+)?(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/.exec(
      s,
    );
  if (crossMonthRange) {
    const mon1 = MONTH_LOOKUP[crossMonthRange[2].toLowerCase()];
    const mon2 = MONTH_LOOKUP[crossMonthRange[5].toLowerCase()];
    const yr2 = Number(crossMonthRange[6]);
    const yr1 = crossMonthRange[3] ? Number(crossMonthRange[3]) : yr2;
    if (mon1 !== undefined && mon2 !== undefined) {
      const d1 = new Date(Date.UTC(yr1, mon1, Number(crossMonthRange[1])));
      const d2 = new Date(Date.UTC(yr2, mon2, Number(crossMonthRange[4])));
      if (!Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
        return {
          year: String(yr2),
          buildDayUtc,
          day1Utc: d1,
          day2Utc: d2,
          day1Label: formatUtcDisplayDate(d1),
          day2Label: formatUtcDisplayDate(d2),
        };
      }
    }
  }

  // Case 3: Single full date like "Sat 21 Nov 2026"
  const single = parseSingleDateLabel(s);
  if (single) {
    const d2 = new Date(single.getTime());
    d2.setUTCDate(d2.getUTCDate() + 1);
    return {
      year: String(single.getUTCFullYear()),
      buildDayUtc,
      day1Utc: single,
      day2Utc: d2,
      day1Label: formatUtcDisplayDate(single),
      day2Label: formatUtcDisplayDate(d2),
    };
  }

  // Fallback for custom free-text labels: extract year if present, preserve label verbatim
  const yearMatch = /\b(20\d{2})\b/.exec(s) || /\b(20\d{2})\b/.exec(buildDayDate || "");
  return {
    year: yearMatch ? yearMatch[1] : String(buildDayUtc.getUTCFullYear() || 2027),
    buildDayUtc,
    day1Utc: defaultDay1,
    day2Utc: defaultDay2,
    day1Label: s || "Day 1",
    day2Label: s || "Day 2",
  };
}

export function formatSummitDateLine(buildDayDate?: string, summitDate?: string): string {
  const b = (buildDayDate || DATES.buildDay).trim();
  const s = (summitDate || DATES.summit).trim();
  return `${b.toUpperCase()} · ${s.toUpperCase()} · VIRTUAL`;
}

function icsUtcStamp(dateUtc: Date, utcHour: number, utcMinute: number): string {
  const d = new Date(
    Date.UTC(dateUtc.getUTCFullYear(), dateUtc.getUTCMonth(), dateUtc.getUTCDate(), utcHour, utcMinute),
  );
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${y}${m}${day}T${hh}${mm}00Z`;
}

/**
 * Formats a WAT ("HH:MM", UTC+1) session start time showing the viewer's local
 * timezone first, followed by WAT / EAT / GMT comparison times.
 */
export function formatSessionTimes(startWat = "10:00", endWat?: string, refDateUtc?: Date): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(startWat.trim());
  if (!match) return startWat;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const baseDate = refDateUtc || new Date(Date.UTC(2027, 8, 17));
  // Base UTC instant for the configured summit date given WAT = UTC+1
  const utcStart = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate(), hour - 1, minute),
  );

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
export function downloadSummitIcs(
  tierLabel: string,
  joinUrl?: string,
  dates?: { buildDayDate?: string; summitDate?: string },
): void {
  const location = joinUrl || `https://${CANONICAL_SHARE_HOST}`;
  const parsed = parseSummitDateRange(dates?.summitDate, dates?.buildDayDate);
  const year = parsed.year;
  const bdStart = icsUtcStamp(parsed.buildDayUtc, 9, 0);
  const bdEnd = icsUtcStamp(parsed.buildDayUtc, 11, 0);
  const d1Start = icsUtcStamp(parsed.day1Utc, 9, 0);
  const d1End = icsUtcStamp(parsed.day1Utc, 14, 30);
  const d2Start = icsUtcStamp(parsed.day2Utc, 9, 0);
  const d2End = icsUtcStamp(parsed.day2Utc, 14, 30);

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//The Thinking Architect LTD//CTRL+BUILD ${year}//EN`,
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:ctrlbuild-${year}-buildday@thethinkingarchitects.com.ng`,
    `DTSTAMP:${year}0101T000000Z`,
    `DTSTART:${bdStart}`,
    `DTEND:${bdEnd}`,
    `SUMMARY:[CTRL] + BUILD ${year} — Build Day Warm-Up (${tierLabel})`,
    `DESCRIPTION:2-hour pan-African AEC warm-up session. Access link emailed 24h before or via My pass on ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "BEGIN:VEVENT",
    `UID:ctrlbuild-${year}-day1@thethinkingarchitects.com.ng`,
    `DTSTAMP:${year}0101T000000Z`,
    `DTSTART:${d1Start}`,
    `DTEND:${d1End}`,
    `SUMMARY:[CTRL] + BUILD ${year} — Main Summit Day 1 (${tierLabel})`,
    `DESCRIPTION:Sessions 01–03 live. Your pass: ${tierLabel}. Open My pass anytime at ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "BEGIN:VEVENT",
    `UID:ctrlbuild-${year}-day2@thethinkingarchitects.com.ng`,
    `DTSTAMP:${year}0101T000000Z`,
    `DTSTART:${d2Start}`,
    `DTEND:${d2End}`,
    `SUMMARY:[CTRL] + BUILD ${year} — Main Summit Day 2 (${tierLabel})`,
    `DESCRIPTION:Sessions 04–06 live. Your pass: ${tierLabel}. Open My pass anytime at ${CANONICAL_SHARE_HOST}.`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ctrl-build-${year}.ics`;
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

export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
