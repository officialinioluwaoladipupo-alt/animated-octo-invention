import type { Phase, RefundStatus, UserStatus } from "../config";

export type AdminRoleName = "owner" | "editor" | "ops" | "finance" | "support";

export type AdminNavKey =
  | "dashboard"
  | "phase"
  | "pricing"
  | "content"
  | "programme"
  | "sponsors"
  | "attendees"
  | "orders"
  | "links"
  | "email"
  | "studios"
  | "polls"
  | "settings"
  | "audit";

export type Capability =
  | "dashboard_view"
  | "phase_control"
  | "kill_switches"
  | "pricing_edit"
  | "pricing_view"
  | "counter_adjust"
  | "content_edit"
  | "content_publish"
  | "programme_edit"
  | "programme_view"
  | "sponsors_public"
  | "sponsors_finance"
  | "attendees_view"
  | "attendees_edit"
  | "orders_view"
  | "orders_resolve"
  | "links_vault"
  | "email_templates"
  | "email_send_segment"
  | "email_resend_access"
  | "exports_csv"
  | "exports_orders"
  | "data_deletion"
  | "roles_settings"
  | "audit_all"
  | "audit_own";

export interface ExtendedSummitConfig {
  phase: Phase;
  topicsReleased: boolean;
  speakersReleased: boolean;
  freeSeatsRemaining: number;
  standardEbRemaining: number;
  proEbRemaining: number;
  buildDayDate: string;
  summitDate: string;
  refundCutoff: string;
  transferCutoff?: string;
  contactEmail: string;
  liveSessionN?: string;
  liveBreakTime?: string;
  maintenance?: boolean;
  maintenanceKeepAccess?: boolean;
  paymentsEnabled?: boolean;
  freeRegistrationEnabled?: boolean;
  waitlistEnabled?: boolean;
  showSponsorForm?: boolean;
  scheduledPhase?: string;
  scheduledPhaseAt?: string;
  scheduledTopicsAt?: string;
  standardEarlyPrice?: number;
  standardRegularPrice?: number;
  proEarlyPrice?: number;
  proRegularPrice?: number;
  freeCap?: number;
  standardCap?: number;
  proCap?: number;
  earlyBirdHours?: number;
  earlyBirdAudience?: string;
  environment?: "production" | "staging";
  termsVersion?: string;
  privacyVersion?: string;
  allowlistNote?: string;
  lastBackupAt?: string;
  lastWebhookAt?: string;
  lastCronRunAt?: string;
  version?: number;
  lastEditedBy?: string;
}

export type OrderStatus =
  | "pending"
  | "paid"
  | "verified"
  | "needs_review"
  | "abandoned"
  | "refunded";

export interface OrderRecord {
  id: string;
  reference: string;
  uid: string;
  email: string;
  tier: "standard" | "pro";
  priceType: "early" | "regular" | "upgrade" | "comp";
  amountNgn: number;
  status: OrderStatus;
  reviewReason?: string;
  refundReference?: string;
  adminNote?: string;
  paystackRaw?: string;
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SponsorStage =
  | "prospect"
  | "contacted"
  | "call_booked"
  | "proposal_sent"
  | "signed"
  | "paid";

export interface SponsorCrmRecord {
  id: string;
  company: string;
  contactName: string;
  email: string;
  phone?: string;
  country: string;
  notes?: string;
  stage: SponsorStage;
  sessionN?: string;
  agreementStatus?: string;
  paymentStatus?: string;
  assetsChecklist?: {
    logo?: boolean;
    bio50?: boolean;
    demoOutline?: boolean;
    demoDeck?: boolean;
    presenterName?: boolean;
    presenterRole?: boolean;
    compPasses?: boolean;
  };
  publicName?: string;
  publicLogoUrl?: string;
  publicTagline?: string;
  showPublic: boolean;
  nextAction?: string;
  nextDueDate?: string;
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SponsorFinanceRecord {
  id: string;
  sponsorId: string;
  amountNgn: number;
  depositNgn: number;
  balanceDueDate?: string;
  invoiceNumber: string;
  paymentRef?: string;
}

export interface ContentBlockRecord {
  id: string;
  key: string;
  section: string;
  label: string;
  draftValue: string;
  publishedValue: string;
  draftVariants?: Record<string, string>;
  publishedVariants?: Record<string, string>;
  charLimit?: number;
  allowedPlaceholders?: string[];
  version: number;
  lastChangeNote?: string;
  updatedBy?: string;
}

export interface ContentVersionRecord {
  id: string;
  blockKey: string;
  version: number;
  snapshot: string;
  variantsSnapshot?: Record<string, string>;
  changeNote: string;
  publishedBy: string;
  createdAt?: unknown;
}

export interface ModeratorRecord {
  id: string;
  session: string;
  name: string;
  role: string;
  firm: string;
  location: string;
  bio: string;
  photoUrl: string;
  cueSheetUrl: string;
  isPublished: boolean;
  order: number;
}

export interface EmailTemplateRecord {
  id: string;
  key: string;
  name: string;
  subject: string;
  body: string;
  paused: boolean;
  updatedBy?: string;
}

export interface EmailCampaignRecord {
  id: string;
  subject: string;
  body: string;
  segment: string;
  recipientCount: number;
  status: "queued" | "sent" | "failed" | "paused";
  sentBy: string;
  createdAt?: unknown;
}

export interface EmailSuppressionRecord {
  id: string;
  email: string;
  reason: "bounce" | "unsubscribe" | "gdpr_erase" | "manual";
  addedBy: string;
  createdAt?: unknown;
}

export interface PollAggregateRecord {
  id: string;
  title: string;
  sessionN: string;
  questionBankKey?: string;
  responsesCount: number;
  options: string[];
  counts: Record<string, number>;
  headlineFindings: string;
  uploadedBy: string;
  createdAt?: unknown;
}

export interface CounterAdjustmentRecord {
  id: string;
  counterKey: string;
  delta: number;
  previousValue: number;
  nextValue: number;
  reason: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: unknown;
}

export interface SavedViewRecord {
  id: string;
  name: string;
  scope: "attendees" | "orders" | "sponsors" | "segment";
  filters: Record<string, string>;
  createdBy: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  reason: string;
  beforeJson?: string;
  afterJson?: string;
  createdAt?: unknown;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  name?: string;
  role: AdminRoleName | "admin";
  twoFaRequired?: boolean;
  addedBy: string;
}

export interface AdminRegistrationExtended {
  uid: string;
  email: string;
  displayName: string;
  discipline: string;
  organization: string;
  city: string;
  status: Exclude<UserStatus, "unregistered">;
  isWaitlisted: boolean;
  amountPaidNgn: number;
  paymentReference: string;
  referralCode: string;
  referredByCode: string;
  refundStatus: RefundStatus;
  updatesOptIn?: boolean;
  partnerShareOptIn?: boolean;
  compType?: string;
  compReason?: string;
  adminNote?: string;
  anonymised?: boolean;
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}
