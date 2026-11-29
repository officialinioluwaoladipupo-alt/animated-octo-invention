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

export interface NavItemDef {
  key: AdminNavKey;
  label: string;
  shortLabel: string;
  requiredCap: Capability;
}

export const ADMIN_NAV: NavItemDef[] = [
  { key: "dashboard", label: "Dashboard", shortLabel: "Home", requiredCap: "dashboard_view" },
  { key: "phase", label: "Phase & Flags", shortLabel: "Phase", requiredCap: "kill_switches" },
  { key: "pricing", label: "Pricing & Seats", shortLabel: "Pricing", requiredCap: "pricing_view" },
  { key: "content", label: "Content", shortLabel: "CMS", requiredCap: "content_edit" },
  { key: "programme", label: "Programme", shortLabel: "Prog", requiredCap: "programme_view" },
  { key: "sponsors", label: "Sponsors", shortLabel: "Spon", requiredCap: "sponsors_public" },
  { key: "attendees", label: "Attendees", shortLabel: "Peeps", requiredCap: "attendees_view" },
  { key: "orders", label: "Orders", shortLabel: "Orders", requiredCap: "orders_view" },
  { key: "links", label: "Links", shortLabel: "Links", requiredCap: "links_vault" },
  { key: "email", label: "Email", shortLabel: "Email", requiredCap: "email_resend_access" },
  { key: "studios", label: "Studios & Leads", shortLabel: "Leads", requiredCap: "attendees_view" },
  { key: "polls", label: "Polls", shortLabel: "Polls", requiredCap: "programme_view" },
  { key: "settings", label: "Settings", shortLabel: "Set", requiredCap: "roles_settings" },
  { key: "audit", label: "Audit", shortLabel: "Audit", requiredCap: "audit_own" },
];

export function canAccessNav(role: AdminRoleName | null, key: AdminNavKey): boolean {
  if (!role) return false;
  if (key === "email") {
    return can(role, "email_templates") || can(role, "email_resend_access") || can(role, "email_send_segment");
  }
  if (key === "phase") {
    return can(role, "phase_control") || can(role, "kill_switches");
  }
  const item = ADMIN_NAV.find((i) => i.key === key);
  return item ? can(role, item.requiredCap) : false;
}

/** Lint helpers mandated by Document 7B Section 4.4 */
export function findBracketPlaceholders(text: string): string[] {
  const matches = text.match(/\[[A-Z0-9_\s-]{2,}\]/g) || [];
  // Allow literal brand "[CTRL]" only
  return matches.filter((m) => m !== "[CTRL]");
}

export function findUnknownPlaceholders(text: string, allowed: string[]): string[] {
  const found = text.match(/\{([a-zA-Z0-9_]+)\}/g) || [];
  const allowSet = new Set(allowed);
  return found.filter((token) => !allowSet.has(token));
}

export function hasWaitlistPriceLeak(section: string, variantKey: string, text: string): boolean {
  const isWaitlistScope =
    variantKey.includes("waitlist") || section === "waitlist_hero" || section === "statusBar_waitlist";
  if (!isWaitlistScope) return false;
  return /₦|\bNGN\b|\b2,?500\b|\b3,?500\b|\b7,?500\b|\b10,?000\b/i.test(text);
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
