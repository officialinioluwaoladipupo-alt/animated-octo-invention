import type { Phase, RefundStatus, UserStatus } from "../config";

export type AdminRoleName = "owner" | "editor" | "ops" | "finance" | "support";
export type UpgradeRule = "pro_minus_paid" | "pro_minus_current_std" | "full_pro";

export type AdminNavKey =
  | "dashboard"
  | "guide"
  | "phase"
  | "pricing"
  | "content"
  | "programme"
  | "sponsors"
  | "attendees"
  | "orders"
  | "refunds"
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
  freeSummitMode?: boolean;
  freeRegistrationEnabled?: boolean;
  waitlistEnabled?: boolean;
  showSponsorForm?: boolean;
  showCommunityPulse?: boolean;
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
  earlyBirdStartsAt?: string;
  earlyBirdEndsAt?: string;
  upgradeRule?: UpgradeRule;
  manualGuards?: Record<string, { checked: boolean; by: string; at: string }>;
  killSwitchChangedAt?: Record<string, string>;
  lastHealthCheckAt?: string;
  publishedContentVersion?: number;
  lastLinksTestAt?: string;
  lastLinksTestSummary?: string;
  reconciliationTime?: string;
  retentionReviewDate?: string;
  privacyEffectiveDate?: string;
  termsEffectiveDate?: string;
  reconsentRequired?: boolean;
  emailQueuePaused?: boolean;
  sessionSigningKeyVersion?: number;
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

export type OrderEventEntry = {
  type: string;
  detail: string;
  actor: string;
  at: string;
};

export interface OrderRecord {
  id: string;
  reference: string;
  uid: string;
  email: string;
  tier: "standard" | "pro";
  priceType: "early" | "regular" | "upgrade" | "comp";
  amountNgn: number;
  feeKobo?: number;
  channel?: string;
  paidAt?: string;
  holdExpiresAt?: string;
  smokeTest?: boolean;
  mode?: "live" | "sandbox";
  confirmationSource?: "webhook" | "manual" | "verify_return";
  webhookSignatureValid?: boolean;
  status: OrderStatus;
  reviewReason?: string;
  refundReference?: string;
  refundAmountNgn?: number;
  goodwillRefund?: boolean;
  adminNote?: string;
  paystackRaw?: string;
  events?: OrderEventEntry[];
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
  | "paid"
  | "declined"
  | "on_hold";

export interface SponsorContact {
  name: string;
  role?: string;
  email: string;
  phone?: string;
  isPrimary?: boolean;
}

export interface SponsorActivity {
  type: string;
  note: string;
  actor: string;
  at: string;
}

export interface SponsorAssetsData {
  bio50?: string;
  demoOutline?: string;
  demoDeckUrl?: string;
  compNames?: string;
  submittedAt?: string;
  reviewStatus?: "pending" | "approved" | "rejected";
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface SponsorCrmRecord {
  id: string;
  company: string;
  contactName: string;
  email: string;
  phone?: string;
  contacts?: SponsorContact[];
  country: string;
  source?: string;
  notes?: string;
  stage: SponsorStage;
  declineReason?: string;
  sessionN?: string;
  bundleSessionN?: string;
  reservedUntil?: string;
  reservedBy?: string;
  agreementStatus?: "draft" | "sent" | "signed" | string;
  agreementFileUrl?: string;
  paymentStatus?: string;
  presenterName?: string;
  presenterRole?: string;
  assetsChecklist?: {
    logo?: boolean;
    bio50?: boolean;
    demoOutline?: boolean;
    demoDeck?: boolean;
    presenterName?: boolean;
    presenterRole?: boolean;
    compPasses?: boolean;
  };
  assets?: SponsorAssetsData;
  publicName?: string;
  publicLogoUrl?: string;
  publicTagline?: string;
  showPublic: boolean;
  nextAction?: string;
  nextDueDate?: string;
  activities?: SponsorActivity[];
  uploadTokenRevoked?: boolean;
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SponsorPaymentEntry {
  id: string;
  amountNgn: number;
  date: string;
  reference: string;
  method: string;
  recordedBy: string;
}

export interface SponsorFinanceRecord {
  id: string;
  sponsorId: string;
  currency?: "NGN" | "USD";
  amountNgn: number;
  agreedAmountUsd?: number;
  fxRate?: number;
  discountNgn?: number;
  discountReason?: string;
  depositNgn: number;
  depositRequiredPct?: number;
  balanceDueDate?: string;
  invoiceNumber: string;
  invoiceStatus?: "draft" | "sent" | "part_paid" | "paid" | "overdue" | "cancelled";
  paymentRef?: string;
  payments?: SponsorPaymentEntry[];
}

export interface ContentBlockRecord {
  id?: string;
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
  lockedBy?: string;
  lockedAt?: string;
  scheduledAt?: string;
  scheduledBy?: string;
  scheduledValue?: string;
  scheduledVariants?: Record<string, string>;
  variantMode?: string;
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
  checklist?: {
    shortlisted?: boolean;
    invited?: boolean;
    confirmed?: boolean;
    bioPhoto?: boolean;
    briefingCall?: boolean;
    cueSheet?: boolean;
    techCheck?: boolean;
  };
  isPublished: boolean;
  order: number;
  version?: number;
}

export interface TalentContactRecord {
  id: string;
  talentId: string;
  email?: string;
  phone?: string;
  releaseFileUrl?: string;
  notes?: string;
  timeline?: { note: string; actor: string; at: string }[];
  updatedAt?: unknown;
}

export interface PendingSpeakerIntake {
  speakerId: string;
  name: string;
  role: string;
  firm: string;
  location: string;
  bio: string;
  photoUrl: string;
  socials: string;
  releaseSigned: boolean;
  releaseFileUrl: string;
  submittedAt: string;
}

export interface PendingSponsorUpload {
  sponsorId: string;
  publicName: string;
  publicLogoUrl: string;
  publicTagline: string;
  bio50: string;
  demoOutline: string;
  demoDeckUrl: string;
  presenterName: string;
  presenterRole: string;
  compNames: string;
  submittedAt: string;
}

export interface ReconciliationRunRecord {
  id: string;
  fromDate: string;
  toDate: string;
  paystackGrossNgn: number;
  paystackFeesNgn: number;
  paystackNetNgn: number;
  ordersGrossNgn: number;
  matchedCount: number;
  discrepancyCount: number;
  rowsJson: string;
  signedOffBy?: string;
  signedOffAt?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface SettlementRecord {
  id: string;
  settledDate: string;
  amountNgn: number;
  bankReference: string;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
}

export type EmailCategory = "transactional" | "marketing";

export interface EmailTemplateRecord {
  id: string;
  key: string;
  name: string;
  category?: EmailCategory;
  subject: string;
  preheader?: string;
  body: string;
  version?: number;
  lastChangeNote?: string;
  versionsJson?: string;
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
  reason:
    | "bounce"
    | "unsubscribe"
    | "unsubscribed"
    | "bounced"
    | "complaint"
    | "deleted"
    | "gdpr_erase"
    | "manual";
  note?: string;
  addedBy: string;
  createdAt?: unknown;
}

export type VaultLinkVisibleFrom = "open" | "live" | "after";

export interface VaultLinkMetaRecord {
  id?: string;
  key: string;
  label: string;
  tierMin: "free" | "standard" | "pro";
  url?: string;
  visibleFrom: VaultLinkVisibleFrom;
  visibleFromAt?: string;
  visibleTo?: string;
  lastChangedBy?: string;
  lastChangedAt?: string;
  lastCheckedOk?: boolean;
  lastCheckedStatus?: string;
  lastCheckedAt?: string;
  updatedAt?: unknown;
}

export interface VaultTestSimulationResult {
  testedAt: string;
  phase: string;
  tiers: {
    tier: "waitlist" | "free" | "standard" | "pro";
    allowedKeys: string[];
    blockedKeys: string[];
  }[];
  passedAssertions: boolean;
  notes: string[];
}

export interface EmailQueueRecord {
  id: string;
  templateKey: string;
  category: EmailCategory;
  subject: string;
  body?: string;
  recipientUid?: string;
  recipientEmail?: string;
  maskedEmail: string;
  status: "queued" | "sending" | "sent" | "failed" | "suppressed" | "skipped_no_consent";
  idempotencyKey: string;
  campaignId?: string;
  attempts: number;
  lastError?: string;
  scheduledFor?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailReminderRecord {
  id: string;
  eventKey: "build_day" | "day1" | "day2";
  offsetHours: 48 | 24 | 1;
  label: string;
  templateKey: string;
  sendAtIso: string;
  sendAtWat: string;
  paused: boolean;
  status: "scheduled" | "paused" | "sent";
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface CountryLeadNomination {
  id: string;
  kind: "speaker" | "studio" | "startup";
  name: string;
  organization?: string;
  note?: string;
  addedAt: string;
}

export interface CountryLeadRecord {
  id: string;
  uid: string;
  name: string;
  email: string;
  country: string;
  city?: string;
  refCode: string;
  status: "applied" | "active" | "inactive";
  agreementStatus: "pending" | "sent" | "accepted";
  compAttendeeUid?: string;
  compGranted?: boolean;
  nominations?: CountryLeadNomination[];
  checkInNotes?: string;
  certificateId?: string;
  certificateIssuedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayoutSettingsRecord {
  bankName: string;
  accountName: string;
  accountNumber: string;
  sortCode?: string;
  swiftCode?: string;
  invoiceNotes?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface DataRequestRecord {
  id: string;
  email: string;
  attendeeUid?: string;
  type: "access" | "correction" | "deletion";
  status: "open" | "in_progress" | "completed";
  dueDate: string;
  assignedTo?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PollAggregateRecord {
  id: string;
  title: string;
  sessionN: string;
  questionBankKey?: string;
  responsesCount: number;
  peakAttendance?: number;
  options: string[];
  counts: Record<string, number>;
  tierBreakdownJson?: string;
  isDuplicate?: boolean;
  duplicateOfId?: string;
  rawSourceName?: string;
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

export interface ReconcileRow {
  key: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining";
  label: string;
  cap: number;
  sold: number;
  held: number;
  expected: number;
  stored: number;
  drift: number;
}

export interface AdminNotificationRecord {
  id: string;
  title: string;
  body: string;
  severity: "info" | "warning" | "critical";
  targetScreen?: AdminNavKey;
  acknowledgedBy?: string[];
  acknowledgedAt?: string;
  createdAt?: unknown;
}

export interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  target: AdminNavKey;
}

export interface SearchResultsPayload {
  attendees: SearchHit[];
  orders: SearchHit[];
  sponsors: SearchHit[];
  speakers: SearchHit[];
  content: SearchHit[];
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
  severity?: "info" | "warning" | "high_risk";
  ip?: string;
  userAgent?: string;
  requestId?: string;
  createdAt?: unknown;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  name?: string;
  role: AdminRoleName | "admin";
  twoFaRequired?: boolean;
  active?: boolean;
  lastLoginAt?: string;
  addedBy: string;
}

export interface AdminRegistrationExtended {
  uid: string;
  email: string;
  emailAliases?: string[];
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
  compTier?: string;
  compLinkedId?: string;
  compLinkedLabel?: string;
  compReason?: string;
  otpFailedCount?: number;
  otpLockedUntil?: string;
  mergedIntoUid?: string;
  timeline?: { type: string; detail: string; actor: string; at: string }[];
  adminNote?: string;
  anonymised?: boolean;
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaystackRefundTxRecord {
  reference: string;
  paystackTxId?: string;
  email: string;
  customerName?: string;
  amountNgn: number;
  amountKobo: number;
  feeKobo?: number;
  currency: string;
  channel: string;
  gatewayResponse?: string;
  paidAt: string;
  domain?: "live" | "test" | "sandbox";
  orderId?: string;
  orderStatus?: OrderStatus;
  tier?: "standard" | "pro";
  priceType?: "early" | "regular" | "upgrade" | "comp";
  attendeeUid?: string;
  attendeeName?: string;
  attendeeStatus?: string;
  attendeeRefundStatus?: RefundStatus;
  refundReference?: string;
  refundAmountNgn?: number;
  paystackRefundId?: string;
  paystackRefundStatus?: string;
  paystackRefundedAt?: string;
  alreadyRefunded: boolean;
  ledgerSyncNeeded?: boolean;
}

