import type { AdminNavKey, AdminRoleName, Capability } from "./types";

export const ROLE_LABELS: Record<AdminRoleName, string> = {
  owner: "Owner",
  editor: "Editor",
  ops: "Ops",
  finance: "Finance",
  support: "Support",
};

const MATRIX: Record<AdminRoleName, Capability[]> = {
  owner: [
    "dashboard_view",
    "phase_control",
    "kill_switches",
    "pricing_edit",
    "pricing_view",
    "counter_adjust",
    "content_edit",
    "content_publish",
    "programme_edit",
    "programme_view",
    "sponsors_public",
    "sponsors_finance",
    "attendees_view",
    "attendees_edit",
    "orders_view",
    "orders_resolve",
    "links_vault",
    "email_templates",
    "email_send_segment",
    "email_resend_access",
    "exports_csv",
    "exports_orders",
    "data_deletion",
    "roles_settings",
    "audit_all",
    "audit_own",
  ],
  editor: [
    "dashboard_view",
    "content_edit",
    "content_publish",
    "programme_edit",
    "programme_view",
    "sponsors_public",
    "email_templates",
  ],
  ops: [
    "dashboard_view",
    "kill_switches",
    "programme_view",
    "sponsors_public",
    "attendees_view",
    "attendees_edit",
    "orders_view",
    "links_vault",
    "email_templates",
    "email_send_segment",
    "email_resend_access",
    "exports_csv",
    "audit_own",
  ],
  finance: [
    "dashboard_view",
    "pricing_view",
    "sponsors_public",
    "sponsors_finance",
    "orders_view",
    "orders_resolve",
    "exports_orders",
  ],
  support: [
    "dashboard_view",
    "attendees_view",
    "orders_view",
    "email_resend_access",
  ],
};

export function normalizeRole(raw?: string | null): AdminRoleName | null {
  if (!raw) return null;
  if (raw === "admin" || raw === "owner") return "owner";
  if (raw === "editor" || raw === "ops" || raw === "finance" || raw === "support") {
    return raw;
  }
  return null;
}

export function can(role: AdminRoleName | null, cap: Capability): boolean {
  if (!role) return false;
  return MATRIX[role]?.includes(cap) ?? false;
}

export type NavGroupKey = "overview" | "event" | "audience" | "system";

export const NAV_GROUP_LABELS: Record<NavGroupKey, string> = {
  overview: "Overview",
  event: "Event & Site",
  audience: "Guests & Revenue",
  system: "Comms & Settings",
};

export interface NavItemDef {
  key: AdminNavKey;
  group: NavGroupKey;
  label: string;
  shortLabel: string;
  requiredCap: Capability;
}

export const ADMIN_NAV: NavItemDef[] = [
  { key: "dashboard", group: "overview", label: "Dashboard", shortLabel: "Home", requiredCap: "dashboard_view" },
  { key: "guide", group: "overview", label: "Console Guide", shortLabel: "Guide", requiredCap: "dashboard_view" },
  { key: "phase", group: "overview", label: "Launch & Phase", shortLabel: "Phase", requiredCap: "kill_switches" },

  { key: "programme", group: "event", label: "Programme", shortLabel: "Prog", requiredCap: "programme_view" },
  { key: "content", group: "event", label: "Site Content", shortLabel: "Content", requiredCap: "content_edit" },
  { key: "sponsors", group: "event", label: "Sponsors", shortLabel: "Spon", requiredCap: "sponsors_public" },
  { key: "polls", group: "event", label: "Polls & Report", shortLabel: "Polls", requiredCap: "programme_view" },

  { key: "attendees", group: "audience", label: "Attendees", shortLabel: "Guests", requiredCap: "attendees_view" },
  { key: "orders", group: "audience", label: "Orders", shortLabel: "Orders", requiredCap: "orders_view" },
  { key: "refunds", group: "audience", label: "Refunds", shortLabel: "Refunds", requiredCap: "orders_resolve" },
  { key: "pricing", group: "audience", label: "Tickets & Seats", shortLabel: "Tickets", requiredCap: "pricing_view" },
  { key: "studios", group: "audience", label: "Studios & Leads", shortLabel: "Studios", requiredCap: "attendees_view" },

  { key: "links", group: "system", label: "Access Links", shortLabel: "Links", requiredCap: "links_vault" },
  { key: "email", group: "system", label: "Emails", shortLabel: "Email", requiredCap: "email_resend_access" },
  { key: "settings", group: "system", label: "Settings", shortLabel: "Settings", requiredCap: "roles_settings" },
  { key: "audit", group: "system", label: "Audit Log", shortLabel: "Audit", requiredCap: "audit_own" },
];

export function canAccessNav(role: AdminRoleName | null, key: AdminNavKey): boolean {
  if (!role) return false;
  if (key === "guide") return true;
  if (key === "email") {
    return (
      can(role, "email_templates") ||
      can(role, "email_resend_access") ||
      can(role, "email_send_segment")
    );
  }
  if (key === "phase") {
    return can(role, "phase_control") || can(role, "kill_switches");
  }
  if (key === "settings") {
    return can(role, "roles_settings") || role === "finance";
  }
  const item = ADMIN_NAV.find((i) => i.key === key);
  return item ? can(role, item.requiredCap) : false;
}

export interface ContentLintIssue {
  severity: "blocker" | "warning" | "info";
  scope: string;
  rule: string;
  message: string;
}

/** Lint helpers mandated by Document 7B Section 4.4 & Part 2 Screen 4 */
export function findBracketPlaceholders(text: string): string[] {
  const matches = text.match(/\[[A-Z0-9_\s-]{2,}\]/g) || [];
  return matches.filter((m) => m !== "[CTRL]");
}

export function findUnknownPlaceholders(text: string, allowed: string[]): string[] {
  const found = text.match(/\{([a-zA-Z0-9_]+)\}/g) || [];
  const allowSet = new Set(allowed);
  return found.filter((token) => !allowSet.has(token));
}

export function hasWaitlistPriceLeak(section: string, variantKey: string, text: string): boolean {
  const isWaitlistScope =
    variantKey.startsWith("waitlist") ||
    variantKey.includes("_waitlist") ||
    section === "waitlist_hero" ||
    section === "statusBar_waitlist";
  if (!isWaitlistScope) return false;
  return /₦|\bNGN\b|\b2,?500\b|\b3,?500\b|\b7,?500\b|\b10,?000\b/i.test(text);
}

export function runContentLint(params: {
  key: string;
  section: string;
  draftValue: string;
  draftVariants?: Record<string, string>;
  allowedPlaceholders?: string[];
  charLimit?: number;
  allBlocks?: { key: string; draftValue: string; draftVariants?: Record<string, string> }[];
}): ContentLintIssue[] {
  const {
    key,
    section,
    draftValue,
    draftVariants = {},
    allowedPlaceholders = [],
    charLimit = 200,
    allBlocks = [],
  } = params;
  const issues: ContentLintIssue[] = [];
  const entries: [string, string][] = [["default", draftValue || ""], ...Object.entries(draftVariants)];

  for (const [vKey, raw] of entries) {
    const text = String(raw || "");
    const scope = vKey === "default" ? "Main / global.default" : vKey;

    // 1. Waitlist price leak
    if (hasWaitlistPriceLeak(section, vKey === "default" ? key : `${key}_${vKey}`, text)) {
      issues.push({
        severity: "blocker",
        scope,
        rule: "waitlist_price_leak",
        message: "Waitlist copy cannot contain currency symbols or ticket prices (₦ / NGN / amounts).",
      });
    }

    // 2. Unreplaced [BRACKETS]
    const brackets = findBracketPlaceholders(text);
    if (brackets.length > 0) {
      issues.push({
        severity: "blocker",
        scope,
        rule: "unreplaced_brackets",
        message: `Unreplaced [BRACKET] placeholders found: ${brackets.join(", ")}`,
      });
    }

    // 3. Unclosed '{' or '}'
    const openCount = (text.match(/\{/g) || []).length;
    const closeCount = (text.match(/\}/g) || []).length;
    if (openCount !== closeCount) {
      issues.push({
        severity: "blocker",
        scope,
        rule: "unclosed_brace",
        message: "Unclosed placeholder brace '{' or '}'.",
      });
    }

    // 4. Unknown {placeholder}
    const unknown = findUnknownPlaceholders(text, allowedPlaceholders);
    if (unknown.length > 0) {
      issues.push({
        severity: "blocker",
        scope,
        rule: "unknown_placeholder",
        message: `Unknown placeholders: ${unknown.join(", ")} (Allowed: ${allowedPlaceholders.join(", ") || "none"})`,
      });
    }

    // 5. Disallowed / non-HTTPS links in markdown
    const linkMatches = [...text.matchAll(/\]\(([^)]+)\)/g)];
    for (const m of linkMatches) {
      const href = m[1].trim();
      if (href.startsWith("/admin") || /^http:\/\//i.test(href) || /^javascript:/i.test(href)) {
        issues.push({
          severity: "blocker",
          scope,
          rule: "unsafe_link",
          message: `Links must use HTTPS or mailto/public hash (found: ${href}).`,
        });
      }
    }

    // 6. Hard character limit on headlines / buttons
    const isHeadlineOrCta = vKey === "default" || vKey.includes("headline") || vKey === "cta";
    if (isHeadlineOrCta && charLimit && text.length > charLimit) {
      issues.push({
        severity: "blocker",
        scope,
        rule: "hard_char_limit",
        message: `Exceeds hard character limit (${text.length} / ${charLimit} chars).`,
      });
    } else if (text.length > Math.max(charLimit, 420)) {
      issues.push({
        severity: "warning",
        scope,
        rule: "long_mobile_wrap",
        message: `Copy is ${text.length} chars and may wrap heavily on 375px screens.`,
      });
    }

    // 7. Avoid-list hype words
    if (/\b(cutting-edge|world-class|disruptive|synergy|unlock your potential|revolutionary)\b/i.test(text)) {
      issues.push({
        severity: "warning",
        scope,
        rule: "avoid_list_words",
        message: "Avoid-list marketing jargon found; keep copy direct and practical.",
      });
    }

    // 8. Exclamation marks
    if (text.includes("!")) {
      issues.push({
        severity: "warning",
        scope,
        rule: "exclamation_tone",
        message: "Contains '!' — [CTRL] + BUILD tone avoids exclamation marks on landing copy.",
      });
    }

    // 9. Founding session partner naming check
    if (section === "partners" && /\b(exclusive\s+sponsor|main\s+sponsor|headline\s+sponsor)\b/i.test(text)) {
      issues.push({
        severity: "warning",
        scope,
        rule: "partner_terminology",
        message: "Use 'Founding session partner' instead of sponsor exclusivity wording.",
      });
    }

    // 10. Double spaces / trailing whitespace
    if (/ {2,}/.test(text) || /[ \t]+$/m.test(text)) {
      issues.push({
        severity: "warning",
        scope,
        rule: "whitespace",
        message: "Double spaces or trailing whitespace detected (click Clean spaces).",
      });
    }
  }

  // 11. Duplicate across blocks/variants info note
  if (allBlocks.length > 0 && draftValue.trim().length > 15) {
    const dup = allBlocks.find(
      (b) => b.key !== key && b.draftValue.trim().toLowerCase() === draftValue.trim().toLowerCase(),
    );
    if (dup) {
      issues.push({
        severity: "info",
        scope: "Main / global.default",
        rule: "duplicate_copy",
        message: `Identical headline copy also used in '${dup.key}'.`,
      });
    }
  }

  return issues;
}

export function cleanCopySpaces(text: string): string {
  return text
    .replace(/[ \t]+$/gm, "")
    .replace(/ {2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function stripRichTextPaste(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ");
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function formatWatTimestamp(ts: unknown): string {
  if (!ts) return "—";
  let date: Date | null = null;
  if (ts instanceof Date) date = ts;
  else if (typeof ts === "string" || typeof ts === "number") date = new Date(ts);
  else if (typeof (ts as { toDate?: () => Date }).toDate === "function") {
    date = (ts as { toDate: () => Date }).toDate();
  }
  if (!date || Number.isNaN(date.getTime())) return "—";
  return `${new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)} WAT`;
}

export function formatMultiTzTimestamp(rawIso?: string): string {
  if (!rawIso) return "Not scheduled";
  const d = new Date(rawIso);
  if (Number.isNaN(d.getTime())) return "Invalid date";
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  return `${fmt("Africa/Lagos")} WAT · ${fmt("Africa/Nairobi")} EAT · ${fmt("UTC")} GMT`;
}

export const EMAIL_ALLOWED_PLACEHOLDERS = [
  "{displayName}",
  "{email}",
  "{tier}",
  "{reference}",
  "{refCode}",
  "{referralCount}",
  "{accessUrl}",
  "{zoomPasscode}",
  "{unsubscribeUrl}",
];

export function runEmailLint(params: {
  key: string;
  category: "transactional" | "marketing";
  subject: string;
  preheader?: string;
  body: string;
  phase: string;
}): ContentLintIssue[] {
  const { key, category, subject, preheader = "", body, phase } = params;
  const issues: ContentLintIssue[] = [];

  if (!subject.trim()) {
    issues.push({
      severity: "blocker",
      scope: "Subject",
      rule: "empty_subject",
      message: "Email subject cannot be blank.",
    });
  } else if (subject.length > 70) {
    issues.push({
      severity: "blocker",
      scope: "Subject",
      rule: "subject_length",
      message: `Subject exceeds 70 characters (${subject.length}/70).`,
    });
  }

  if (preheader.length > 110) {
    issues.push({
      severity: "blocker",
      scope: "Preheader",
      rule: "preheader_length",
      message: `Preheader exceeds 110 characters (${preheader.length}/110).`,
    });
  }

  if (!body.trim()) {
    issues.push({
      severity: "blocker",
      scope: "Body",
      rule: "empty_body",
      message: "Email body cannot be blank.",
    });
  }

  const combined = `${subject}\n${preheader}\n${body}`;
  const brackets = findBracketPlaceholders(combined);
  if (brackets.length > 0) {
    issues.push({
      severity: "blocker",
      scope: "Template",
      rule: "unreplaced_brackets",
      message: `Unreplaced [BRACKET] placeholders found: ${brackets.join(", ")}`,
    });
  }

  const unknown = findUnknownPlaceholders(combined, EMAIL_ALLOWED_PLACEHOLDERS);
  if (unknown.length > 0) {
    issues.push({
      severity: "blocker",
      scope: "Template",
      rule: "unknown_placeholder",
      message: `Unknown placeholders found: ${unknown.join(", ")}`,
    });
  }

  if (
    phase === "waitlist" &&
    (key === "waitlist_confirm" || key === "topics_released" || category === "marketing") &&
    /₦|\bNGN\b|\b2,?500\b|\b3,?500\b|\b7,?500\b|\b10,?000\b/i.test(combined)
  ) {
    issues.push({
      severity: "blocker",
      scope: "Phase Guard",
      rule: "waitlist_price_leak",
      message: "Emails cannot include Naira prices before the registration Open phase.",
    });
  }

  if (
    category === "marketing" &&
    !/unsubscribe|opt.?out/i.test(body)
  ) {
    issues.push({
      severity: "warning",
      scope: "Compliance",
      rule: "marketing_unsubscribe_note",
      message: "Marketing template has no unsubscribe line — server will auto-append unsubscribe footer on send.",
    });
  }

  return issues;
}

export function normalizeStudioName(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\b(ltd|limited|llc|inc|plc|studio|studios|architects|architect|associates|consult|consulting|group|partners|nigeria|kenya|ghana)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

