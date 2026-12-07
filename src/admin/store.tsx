import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getRedirectResult,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  DATES,
  CONTACT_EMAIL,
  PRIMARY_ADMIN_EMAIL,
  PRICES,
  SEAT_CAPS,
  type InquiryStatus,
  type Phase,
} from "../config";
import { auth, db, googleProvider } from "../firebase";
import {
  useSummit,
  type InquiryDoc,
  type SessionDoc,
  type SpeakerDoc,
  type StudioDoc,
  type VaultFreeDoc,
  type VaultProDoc,
  type VaultStandardDoc,
} from "../store";
import { DEFAULT_CONTENT_BLOCKS, DEFAULT_EMAIL_TEMPLATES } from "./defaults";
import { can, normalizeRole } from "./rbac";
import type {
  AdminNotificationRecord,
  AdminRegistrationExtended,
  AdminRoleName,
  AdminUserRecord,
  AuditLogRecord,
  ContentBlockRecord,
  ContentVersionRecord,
  CounterAdjustmentRecord,
  CountryLeadRecord,
  DataRequestRecord,
  EmailCampaignRecord,
  EmailQueueRecord,
  EmailReminderRecord,
  EmailSuppressionRecord,
  EmailTemplateRecord,
  ExtendedSummitConfig,
  ModeratorRecord,
  OrderRecord,
  PayoutSettingsRecord,
  PaystackRefundTxRecord,
  PendingSpeakerIntake,
  PendingSponsorUpload,
  PollAggregateRecord,
  ReconcileRow,
  ReconciliationRunRecord,
  SavedViewRecord,
  SearchResultsPayload,
  SettlementRecord,
  SponsorCrmRecord,
  SponsorFinanceRecord,
  TalentContactRecord,
  UpgradeRule,
  VaultLinkMetaRecord,
  VaultTestSimulationResult,
} from "./types";

export const ADMIN_CLIENT_BUILD_VERSION = "2027.3.0-b3";

export type AdminSignInState =
  | "idle"
  | "ok"
  | "no_access"
  | "session_expired"
  | "signin_failed"
  | "popup_blocked"
  | "unauthorized_domain"
  | "rate_limited";

const DEFAULT_EXT_CONFIG: ExtendedSummitConfig = {
  phase: "waitlist",
  topicsReleased: false,
  speakersReleased: false,
  freeSeatsRemaining: SEAT_CAPS.free,
  standardEbRemaining: SEAT_CAPS.standard,
  proEbRemaining: SEAT_CAPS.pro,
  buildDayDate: DATES.buildDay,
  summitDate: DATES.summit,
  refundCutoff: DATES.refundCutoff,
  transferCutoff: "10 September 2027",
  contactEmail: CONTACT_EMAIL,
  liveSessionN: "01",
  liveBreakTime: "13:30 WAT",
  maintenance: false,
  maintenanceKeepAccess: true,
  paymentsEnabled: true,
  freeSummitMode: false,
  freeRegistrationEnabled: true,
  waitlistEnabled: true,
  showSponsorForm: true,
  showCommunityPulse: true,
  standardEarlyPrice: PRICES.standard.early,
  standardRegularPrice: PRICES.standard.regular,
  proEarlyPrice: PRICES.pro.early,
  proRegularPrice: PRICES.pro.regular,
  freeCap: SEAT_CAPS.free,
  standardCap: SEAT_CAPS.standard,
  proCap: SEAT_CAPS.pro,
  earlyBirdHours: 72,
  earlyBirdAudience: "waitlist_only",
  upgradeRule: "pro_minus_paid",
  environment: "production",
  termsVersion: "v3.0 (2027)",
  privacyVersion: "v3.0 (2027)",
  allowlistNote: "Google 2-Step Verification required for Owner & Finance",
  version: 1,
};

export interface ConflictState {
  entityLabel: string;
  remoteJson: string;
  localJson: string;
  onReload: () => void;
}

export interface ExtendedVaultStandard extends VaultStandardDoc {
  zoomBuildDayUrl?: string;
  zoomDay2Url?: string;
  buildDayReplayUrl?: string;
  sessionReplays?: Record<string, string>;
  certificateTemplateUrl?: string;
}

export interface ExtendedVaultPro extends VaultProDoc {
  reportFullUrl?: string;
}

export interface AdminServerHealth {
  ok?: boolean;
  role?: AdminRoleName;
  buildVersion?: string;
  paystackConfigured: boolean;
  emailProviderConfigured: boolean;
  zoomConfigured: boolean;
  firestoreOk?: boolean;
  sessionMaxHours?: number;
  reauthMinutes?: number;
  lastHealthCheckAt?: string;
  lastCronRunAt?: string | null;
  lastWebhookAt?: string | null;
  lastBackupAt?: string | null;
  failedSigninAttemptsRecent?: { email: string; ip: string; reason: string; at: string }[];
  serverTime?: string;
}

export interface AdminConsoleContextValue {
  checkingAccess: boolean;
  accessDenied: boolean;
  sessionExpired: boolean;
  signInState: AdminSignInState;
  signInErrorMessage: string;
  needsReauthForHighRisk: boolean;
  role: AdminRoleName | null;
  reauthPromptOpen: boolean;
  setReauthPromptOpen: (open: boolean) => void;
  performReauth: () => Promise<boolean>;
  requireRecentAuth: () => Promise<boolean>;
  signInWithGoogleAdmin: () => Promise<void>;
  signInWithGoogleRedirectAdmin: () => Promise<void>;
  signOutAdmin: () => Promise<void>;
  serverHealth: AdminServerHealth | null;
  versionSkew: boolean;
  isOnline: boolean;
  lastUpdatedAt: number;
  refreshDashboard: () => Promise<void>;
  config: ExtendedSummitConfig;
  sessions: SessionDoc[];
  speakers: SpeakerDoc[];
  moderators: ModeratorRecord[];
  talentContacts: Record<string, TalentContactRecord>;
  pendingSpeakerIntakes: Record<string, PendingSpeakerIntake>;
  pendingSponsorUploads: Record<string, PendingSponsorUpload>;
  reconciliationRuns: ReconciliationRunRecord[];
  settlements: SettlementRecord[];
  studios: StudioDoc[];
  attendees: AdminRegistrationExtended[];
  orders: OrderRecord[];
  sponsors: SponsorCrmRecord[];
  sponsorFinance: Record<string, SponsorFinanceRecord>;
  contentBlocks: ContentBlockRecord[];
  contentVersions: ContentVersionRecord[];
  emailTemplates: EmailTemplateRecord[];
  emailCampaigns: EmailCampaignRecord[];
  emailSuppression: EmailSuppressionRecord[];
  polls: PollAggregateRecord[];
  counterAdjustments: CounterAdjustmentRecord[];
  savedViews: SavedViewRecord[];
  runbookChecks: Record<string, boolean>;
  auditLogs: AuditLogRecord[];
  notifications: AdminNotificationRecord[];
  inquiries: InquiryDoc[];
  adminUsers: AdminUserRecord[];
  referralsList: { referredUid: string; referrerUid: string; code: string }[];
  nextEditionCount: number;
  vaultFree: VaultFreeDoc;
  vaultStandard: ExtendedVaultStandard;
  vaultPro: ExtendedVaultPro;
  vaultLinkMeta: VaultLinkMetaRecord[];
  emailQueue: EmailQueueRecord[];
  emailReminders: EmailReminderRecord[];
  countryLeads: CountryLeadRecord[];
  payoutSettings: PayoutSettingsRecord | null;
  dataRequests: DataRequestRecord[];
  conflict: ConflictState | null;
  dismissConflict: () => void;
  globalSearch: string;
  setGlobalSearch: (v: string) => void;
  liveModeOverride: boolean;
  setLiveModeOverride: (v: boolean) => void;
  // Notifications
  acknowledgeNotification: (id: string) => Promise<void>;
  acknowledgeAllNotifications: () => Promise<void>;
  createNotification: (n: {
    title: string;
    body: string;
    severity: "info" | "warning" | "critical";
    targetScreen?: AdminNotificationRecord["targetScreen"];
  }) => Promise<void>;
  // Server-backed Batch 1 endpoints (auto-step-up reauth retry)
  searchAdminServer: (q: string) => Promise<SearchResultsPayload>;
  transitionPhaseServer: (params: {
    nextPhase: Phase;
    confirmWord: string;
    reason?: string;
    overrideReason?: string;
  }) => Promise<boolean>;
  schedulePhaseServer: (params: {
    scheduledPhase: Phase;
    scheduledPhaseAt: string;
    scheduledTopicsAt: string;
    cancel?: boolean;
  }) => Promise<boolean>;
  toggleManualGuardServer: (guardId: string, checked: boolean) => Promise<boolean>;
  toggleFlagServer: (
    flag:
      | "maintenance"
      | "maintenanceKeepAccess"
      | "paymentsEnabled"
      | "freeSummitMode"
      | "freeRegistrationEnabled"
      | "waitlistEnabled"
      | "showSponsorForm"
      | "showCommunityPulse",
    value: boolean,
    reason?: string,
  ) => Promise<boolean>;
  releaseSectionServer: (
    target: "topics" | "speakers",
    value: boolean,
    emailWaitlist?: boolean,
    reason?: string,
  ) => Promise<boolean>;
  savePricingServer: (payload: {
    standardEarlyPrice: number;
    standardRegularPrice: number;
    proEarlyPrice: number;
    proRegularPrice: number;
    freeCap: number;
    standardCap: number;
    proCap: number;
    earlyBirdHours: number;
    earlyBirdAudience: string;
    earlyBirdStartsAt: string;
    earlyBirdEndsAt: string;
    upgradeRule: UpgradeRule;
    reason: string;
  }) => Promise<boolean>;
  adjustCounterServer: (
    counterKey: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining",
    delta: number,
    reason: string,
  ) => Promise<{ ok: boolean; previousValue?: number; nextValue?: number }>;
  reconcileCountersServer: (
    apply: boolean,
    confirmWord?: string,
  ) => Promise<{ ok: boolean; report?: ReconcileRow[] }>;
  releaseHoldServer: (orderId: string) => Promise<boolean>;
  saveContentDraftServer: (
    block: ContentBlockRecord,
    takeOverLock?: boolean,
  ) => Promise<{ ok: boolean; savedAt?: string; version?: number; softLockedBy?: string }>;
  publishContentServer: (block: ContentBlockRecord, changeNote: string) => Promise<boolean>;
  scheduleContentServer: (
    key: string,
    scheduledAt: string,
    cancel?: boolean,
    draftValue?: string,
    draftVariants?: Record<string, string>,
  ) => Promise<boolean>;
  discardContentDraftServer: (block: ContentBlockRecord) => Promise<boolean>;
  createPreviewTokenServer: (params: {
    phase: Phase;
    status: string;
    simEarlyRemaining?: number;
    includeDrafts?: boolean;
  }) => Promise<string | null>;
  // Audited Actions (shared + Batch 2/3)
  writeAudit: (entry: {
    action: string;
    targetCollection: string;
    targetId: string;
    reason: string;
    before?: unknown;
    after?: unknown;
  }) => Promise<void>;
  updateSummitConfigAudited: (
    patch: Partial<ExtendedSummitConfig>,
    action: string,
    reason: string,
    expectedVersion?: number,
  ) => Promise<boolean>;
  adjustCounterOwner: (
    counterKey: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining",
    delta: number,
    reason: string,
  ) => Promise<boolean>;
  reconcileCounters: () => Promise<void>;
  saveContentDraft: (block: ContentBlockRecord) => Promise<boolean>;
  publishContentBlock: (block: ContentBlockRecord, changeNote: string) => Promise<boolean>;
  restoreContentVersion: (blockKey: string, ver: ContentVersionRecord) => Promise<boolean>;
  seedContentAndEmails: () => Promise<void>;
  saveSessionAudited: (session: SessionDoc, isNew?: boolean) => Promise<boolean>;
  saveSpeakerAudited: (speaker: SpeakerDoc) => Promise<boolean>;
  saveModeratorAudited: (mod: ModeratorRecord) => Promise<boolean>;
  // Batch 2 Server Actions: Programme (Screen 5)
  fetchProgrammeContextServer: () => Promise<void>;
  saveSessionServer: (session: SessionDoc, reason?: string) => Promise<{ ok: boolean; warnings?: string[] }>;
  deleteSessionServer: (sessionId: string) => Promise<boolean>;
  swapSessionBackupServer: (sessionId: string, reason: string) => Promise<boolean>;
  saveSpeakerServer: (speaker: SpeakerDoc) => Promise<boolean>;
  deleteSpeakerServer: (speakerId: string) => Promise<boolean>;
  withdrawSpeakerServer: (speakerId: string, reason: string) => Promise<boolean>;
  createSpeakerIntakeLinkServer: (
    speakerId: string,
    revoke?: boolean,
  ) => Promise<{ ok: boolean; intakeToken?: string; expiresAt?: string; revoked?: boolean }>;
  applySpeakerIntakeServer: (speakerId: string) => Promise<boolean>;
  saveTalentContactServer: (
    talentId: string,
    payload: { email?: string; phone?: string; releaseFileUrl?: string; notes?: string },
  ) => Promise<boolean>;
  saveModeratorServer: (mod: ModeratorRecord) => Promise<boolean>;
  deleteModeratorServer: (modId: string) => Promise<boolean>;
  logRunOfShowPrintServer: () => Promise<void>;
  // Batch 2 Server Actions: Sponsors (Screen 6)
  fetchSponsorsServer: () => Promise<void>;
  reserveSponsorSlotServer: (
    sponsorId: string,
    sessionN: string,
    days?: number,
  ) => Promise<{ ok: boolean; reservedUntil?: string }>;
  moveSponsorStageServer: (
    sponsorId: string,
    payload: {
      stage: SponsorCrmRecord["stage"];
      sessionN?: string;
      bundleSessionN?: string;
      agreementStatus?: string;
      declineReason?: string;
      expectedVersion?: number;
    },
  ) => Promise<{ ok: boolean; warning?: string }>;
  logSponsorPaymentServer: (
    sponsorId: string,
    payload: {
      amountNgn: number;
      paymentRef: string;
      method: string;
      date: string;
      agreedAmountNgn?: number;
    },
  ) => Promise<boolean>;
  cancelSponsorServer: (
    sponsorId: string,
    reason: string,
  ) => Promise<{ ok: boolean; daysUntilSummit?: number; refundableNgn?: number }>;
  createSponsorUploadLinkServer: (
    sponsorId: string,
    revoke?: boolean,
  ) => Promise<{ ok: boolean; uploadToken?: string; expiresAt?: string; revoked?: boolean }>;
  reviewSponsorAssetsServer: (
    sponsorId: string,
    decision: "approved" | "rejected",
    note?: string,
  ) => Promise<boolean>;
  // Batch 2 Server Actions: Attendees (Screen 7)
  fetchAttendeesServer: (params?: {
    q?: string;
    status?: string;
    country?: string;
    compOnly?: boolean;
    page?: number;
  }) => Promise<{ total: number; rows: AdminRegistrationExtended[] }>;
  revealAttendeeEmailServer: (uid: string, reason?: string) => Promise<string | null>;
  grantCompPassServer: (
    uid: string,
    payload: {
      compType: string;
      compTier: "paid_standard" | "paid_pro";
      compLinkedId?: string;
      compLinkedLabel?: string;
      reason: string;
      overrideCap?: boolean;
    },
  ) => Promise<{ ok: boolean; capExceeded?: boolean }>;
  revokeCompPassServer: (uid: string, reason: string) => Promise<boolean>;
  changeAttendeeEmailServer: (uid: string, newEmail: string, reason?: string) => Promise<boolean>;
  manualChangeTierServer: (
    uid: string,
    status: "waitlisted" | "free_live" | "paid_standard" | "paid_pro",
    reason: string,
  ) => Promise<boolean>;
  withdrawConsentServer: (
    uid: string,
    payload: { updatesOptIn?: boolean; partnerShareOptIn?: boolean },
  ) => Promise<boolean>;
  clearOtpLockServer: (uid: string) => Promise<boolean>;
  mergeAttendeesServer: (sourceUid: string, targetUid: string, reason: string) => Promise<boolean>;
  gdprDeleteAttendeeServer: (uid: string, confirmWord: string, reason?: string) => Promise<boolean>;
  // Batch 2 Server Actions: Orders & Reconciliation (Screen 8)
  fetchOrdersServer: (includeTest?: boolean) => Promise<OrderRecord[]>;
  verifyOrderPaystackServer: (
    orderId: string,
  ) => Promise<{
    ok: boolean;
    status?: string;
    checks?: Record<string, boolean>;
    gatewayResponse?: string;
    feeKobo?: number;
  }>;
  resolveOrderServer: (
    orderId: string,
    payload: {
      reasonCode: string;
      resolutionAction: "accept_confirm" | "mark_abandoned" | "mark_duplicate_void" | "keep_review";
      note: string;
    },
  ) => Promise<boolean>;
  markOrderRefundedServer: (
    orderId: string,
    payload: {
      refundReference: string;
      refundAmountNgn?: number;
      restoreEarlyBird?: boolean;
      reason: string;
      confirmWord: string;
    },
  ) => Promise<{ ok: boolean; goodwillRefund?: boolean }>;
  fetchPaystackRefundTransactionsServer: (params?: {
    page?: number;
    perPage?: number;
  }) => Promise<{
    ok: boolean;
    mode: "live" | "sandbox";
    transactions: PaystackRefundTxRecord[];
    total: number;
    error?: string;
  }>;
  initiatePaystackRefundServer: (payload: {
    reference: string;
    amountNgn?: number;
    reason: string;
    confirmWord: string;
    restoreEarlyBird?: boolean;
  }) => Promise<{
    ok: boolean;
    refundReference?: string;
    paystackRefundStatus?: string;
    refundAmountNgn?: number;
    goodwillRefund?: boolean;
    mode?: "live" | "sandbox";
    error?: string;
  }>;
  syncPaystackRefundToLedgerServer: (payload: {
    reference: string;
    attendeeUid?: string;
    reason: string;
    confirmWord: string;
    restoreEarlyBird?: boolean;
  }) => Promise<{
    ok: boolean;
    refundReference?: string;
    paystackRefundStatus?: string;
    refundAmountNgn?: number;
    error?: string;
  }>;
  runReconciliationServer: (
    fromDate: string,
    toDate: string,
  ) => Promise<{ ok: boolean; run?: ReconciliationRunRecord; rows?: unknown[] }>;
  signOffReconciliationServer: (runId: string) => Promise<boolean>;
  recordSettlementServer: (payload: {
    settledDate: string;
    amountNgn: number;
    bankReference: string;
    notes?: string;
  }) => Promise<boolean>;
  saveSponsorAudited: (
    crm: Omit<SponsorCrmRecord, "id"> & { id?: string },
    finance?: Partial<SponsorFinanceRecord>,
    reason?: string,
  ) => Promise<boolean>;
  updateOrderAudited: (orderId: string, patch: Partial<OrderRecord>, reason: string) => Promise<boolean>;
  updateAttendeeAudited: (
    uid: string,
    patch: Partial<AdminRegistrationExtended>,
    reason: string,
  ) => Promise<boolean>;
  gdprAnonymiseAttendee: (uid: string, email: string) => Promise<boolean>;
  saveLinksVault: (
    tier: "free" | "standard" | "pro",
    payload: VaultFreeDoc | ExtendedVaultStandard | ExtendedVaultPro,
    reason: string,
  ) => Promise<boolean>;
  saveEmailTemplate: (tpl: EmailTemplateRecord) => Promise<boolean>;
  sendAdminEmail: (params: {
    mode: "test" | "single" | "campaign";
    to: string[];
    subject: string;
    text: string;
    segment?: string;
  }) => Promise<{ ok: boolean; deliveredCount?: number }>;
  addSuppression: (email: string, reason: EmailSuppressionRecord["reason"]) => Promise<void>;
  savePoll: (poll: Omit<PollAggregateRecord, "id"> & { id?: string }) => Promise<void>;
  toggleRunbookCheck: (id: string, checked: boolean) => Promise<void>;
  saveView: (view: Omit<SavedViewRecord, "id" | "createdBy">) => Promise<void>;
  deleteView: (id: string) => Promise<void>;
  saveAdminUser: (
    uid: string,
    email: string,
    name: string,
    role: AdminRoleName,
    twoFaRequired: boolean,
  ) => Promise<boolean>;
  removeAdminUser: (uid: string) => Promise<boolean>;
  updateInquiryAdminAudited: (
    id: string,
    status: InquiryStatus,
    note: string,
    studio?: StudioDoc,
  ) => Promise<void>;
  saveStudioAudited: (studio: StudioDoc) => Promise<void>;
  refreshHealth: () => Promise<void>;
  // Batch 3 Server Actions: Links, Email, Studios & Leads, Polls, Settings, Audit
  saveVaultAllServer: (payload: {
    links: Record<string, { url?: string; visibleFrom?: string; visibleFromAt?: string }>;
    streamNote: string;
    zoomPasscode: string;
    roundtableSchedule: string;
    certificateNote: string;
    notifyPaidOnRotate?: boolean;
    reason?: string;
  }) => Promise<{ ok: boolean; notifiedCount?: number }>;
  revealZoomPasscodeServer: () => Promise<string | null>;
  testVaultAsTierServer: (phaseOverride?: string) => Promise<VaultTestSimulationResult | null>;
  bulkCheckVaultLinksServer: () => Promise<
    { key: string; url: string; ok: boolean; status: string }[] | null
  >;
  saveEmailTemplateServer: (tpl: EmailTemplateRecord) => Promise<boolean>;
  enqueueEmailServer: (payload: {
    mode: "test" | "single" | "campaign";
    templateKey: string;
    category: "transactional" | "marketing";
    subject: string;
    body: string;
    segment?: string;
    recipients?: {
      uid?: string;
      email: string;
      displayName?: string;
      tier?: string;
      updatesOptIn?: boolean;
      anonymised?: boolean;
    }[];
    scheduledFor?: string;
    stagedWarmup?: boolean;
    reason?: string;
  }) => Promise<{ ok: boolean; queuedCount?: number; suppressedCount?: number; skippedConsentCount?: number }>;
  processEmailQueueServer: () => Promise<{ ok: boolean; processed?: number; sent?: number; failed?: number }>;
  retryEmailQueueServer: (id: string) => Promise<boolean>;
  regenerateRemindersServer: () => Promise<boolean>;
  toggleReminderServer: (id: string, paused: boolean) => Promise<boolean>;
  addSuppressionServer: (
    email: string,
    reason: EmailSuppressionRecord["reason"],
    note?: string,
  ) => Promise<boolean>;
  removeSuppressionServer: (id: string, reason: string) => Promise<boolean>;
  mergeStudiosServer: (targetName: string, variantNames: string[]) => Promise<boolean>;
  approveStudioServer: (payload: {
    studioId?: string;
    name: string;
    city: string;
    country: string;
    logoUrl?: string;
    wallOrder?: number;
    variantNames?: string[];
  }) => Promise<boolean>;
  rejectStudioServer: (payload: {
    studioId?: string;
    name: string;
    city: string;
    country: string;
    seatCount: number;
    rejectionReason: string;
  }) => Promise<boolean>;
  reorderStudiosServer: (orderedIds: string[]) => Promise<boolean>;
  rebuildCommunityStatsServer: () => Promise<boolean>;
  approveCountryLeadServer: (payload: {
    inquiryId?: string;
    uid?: string;
    name: string;
    email: string;
    country: string;
    city?: string;
  }) => Promise<{ ok: boolean; refCode?: string; compGranted?: boolean }>;
  updateCountryLeadServer: (
    id: string,
    payload: {
      status?: "applied" | "active" | "inactive";
      agreementStatus?: "pending" | "sent" | "accepted";
      nominations?: CountryLeadRecord["nominations"];
      checkInNotes?: string;
      reason?: string;
    },
  ) => Promise<boolean>;
  issueLeadCertificateServer: (id: string) => Promise<boolean>;
  importPollAggregateServer: (payload: {
    title: string;
    sessionN: string;
    questionBankKey?: string;
    options: string[];
    counts: Record<string, number>;
    peakAttendance?: number;
    tierBreakdown?: Record<string, Record<string, number>>;
    headlineFindings: string;
    rawSourceName?: string;
    allowDuplicate?: boolean;
  }) => Promise<{ ok: boolean; duplicateOfId?: string }>;
  updatePollFindingsServer: (
    id: string,
    payload: { headlineFindings?: string; questionBankKey?: string; peakAttendance?: number },
  ) => Promise<boolean>;
  deletePollServer: (id: string) => Promise<boolean>;
  savePayoutSettingsServer: (payload: PayoutSettingsRecord) => Promise<boolean>;
  testIntegrationsServer: () => Promise<
    { name: string; configured: boolean; ok: boolean; detail: string }[] | null
  >;
  runCronTickServer: (
    silent?: boolean,
  ) => Promise<{ ok: boolean; ranAt?: string; actionsTaken?: string[]; summary?: string }>;
  saveDataRequestServer: (
    payload: Partial<DataRequestRecord> & { email: string },
  ) => Promise<boolean>;
  rotateSigningSecretServer: () => Promise<boolean>;
  clearStagingDataServer: () => Promise<boolean>;
  resetAttendeeDatabaseServer: (reason?: string) => Promise<boolean>;
  resetDatabaseCleanServer: (
    scopes: {
      attendeesAndPayments: boolean;
      inquiriesAndPartners: boolean;
      logsAndComms: boolean;
      sponsors: boolean;
      programmeAndPolls: boolean;
      auditTrail: boolean;
      resetPhaseToWaitlist: boolean;
    },
    reason?: string,
  ) => Promise<boolean>;
  exportFullBackupServer: () => Promise<boolean>;
  exportAuditCsvServer: (filters: {
    actor?: string;
    action?: string;
    targetCollection?: string;
    severity?: string;
    fromDate?: string;
    toDate?: string;
  }) => Promise<boolean>;
}

const AdminConsoleContext = createContext<AdminConsoleContextValue | null>(null);

export function AdminConsoleProvider({ children }: { children: ReactNode }) {
  const store = useSummit();
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [signInState, setSignInState] = useState<AdminSignInState>("idle");
  const [signInErrorMessage, setSignInErrorMessage] = useState("");
  const [needsReauthForHighRisk, setNeedsReauthForHighRisk] = useState(false);
  const [reauthPromptOpen, setReauthPromptOpen] = useState(false);
  const [role, setRole] = useState<AdminRoleName | null>(null);

  const [serverHealth, setServerHealth] = useState<AdminServerHealth | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(() => Date.now());
  const [config, setConfig] = useState<ExtendedSummitConfig>(DEFAULT_EXT_CONFIG);
  const [moderators, setModerators] = useState<ModeratorRecord[]>([]);
  const [talentContacts, setTalentContacts] = useState<Record<string, TalentContactRecord>>({});
  const [pendingSpeakerIntakes, setPendingSpeakerIntakes] = useState<
    Record<string, PendingSpeakerIntake>
  >({});
  const [pendingSponsorUploads, setPendingSponsorUploads] = useState<
    Record<string, PendingSponsorUpload>
  >({});
  const [reconciliationRuns, setReconciliationRuns] = useState<ReconciliationRunRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [attendees, setAttendees] = useState<AdminRegistrationExtended[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [sponsors, setSponsors] = useState<SponsorCrmRecord[]>([]);
  const [sponsorFinance, setSponsorFinance] = useState<Record<string, SponsorFinanceRecord>>({});
  const [contentBlocks, setContentBlocks] = useState<ContentBlockRecord[]>(DEFAULT_CONTENT_BLOCKS);
  const [contentVersions, setContentVersions] = useState<ContentVersionRecord[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateRecord[]>(DEFAULT_EMAIL_TEMPLATES);
  const [emailCampaigns, setEmailCampaigns] = useState<EmailCampaignRecord[]>([]);
  const [emailSuppression, setEmailSuppression] = useState<EmailSuppressionRecord[]>([]);
  const [polls, setPolls] = useState<PollAggregateRecord[]>([]);
  const [counterAdjustments, setCounterAdjustments] = useState<CounterAdjustmentRecord[]>([]);
  const [savedViews, setSavedViews] = useState<SavedViewRecord[]>([]);
  const [runbookChecks, setRunbookChecks] = useState<Record<string, boolean>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [notifications, setNotifications] = useState<AdminNotificationRecord[]>([]);
  const [referralsList, setReferralsList] = useState<
    { referredUid: string; referrerUid: string; code: string }[]
  >([]);
  const [nextEditionCount, setNextEditionCount] = useState(0);

  const [vaultFree, setVaultFree] = useState<VaultFreeDoc>({ youtubeStreamUrl: "", streamNote: "" });
  const [vaultStandard, setVaultStandard] = useState<ExtendedVaultStandard>({
    zoomJoinUrl: "",
    zoomPasscode: "",
    replayPlaylistUrl: "",
    workshopJoinUrl: "",
    resourcePackUrl: "",
    reportUrl: "",
    certificateNote: "",
  });
  const [vaultPro, setVaultPro] = useState<ExtendedVaultPro>({
    roundtableUrl: "",
    roundtableSchedule: "",
    directoryUrl: "",
    reportFullUrl: "",
  });
  const [vaultLinkMeta, setVaultLinkMeta] = useState<VaultLinkMetaRecord[]>([]);
  const [emailQueue, setEmailQueue] = useState<EmailQueueRecord[]>([]);
  const [emailReminders, setEmailReminders] = useState<EmailReminderRecord[]>([]);
  const [countryLeads, setCountryLeads] = useState<CountryLeadRecord[]>([]);
  const [payoutSettings, setPayoutSettings] = useState<PayoutSettingsRecord | null>(null);
  const [dataRequests, setDataRequests] = useState<DataRequestRecord[]>([]);

  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [liveModeOverride, setLiveModeOverride] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Track online/offline status
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const verifyAdminSession = useCallback(async () => {
    if (!store.authReady) return;
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setCheckingAccess(false);
      setAccessDenied(false);
      setRole(null);
      return;
    }

    setCheckingAccess(true);
    try {
      const idToken = await currentUser.getIdToken();
      let res: Response | null = null;
      let lastFetchErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          res = await fetch("/api/admin/session", {
            method: "POST",
            credentials: "include",
            headers: {
              Authorization: `Bearer ${idToken}`,
              "X-Requested-With": "XMLHttpRequest",
            },
          });
          if (res.status !== 502 && res.status !== 503 && res.status !== 504) break;
        } catch (err) {
          lastFetchErr = err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
      if (!res) {
        throw lastFetchErr || new Error("Network request failed");
      }
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (!contentType.includes("application/json")) {
        const rawSnippet = (await res.text().catch(() => "")).trim().slice(0, 140);
        setAccessDenied(false);
        setSignInState("signin_failed");
        setSignInErrorMessage(
          res.status >= 500
            ? `Backend /api/admin/session failed (HTTP ${res.status}). ${rawSnippet ? rawSnippet.replace(/<[^>]+>/g, " ").trim() : "Please retry in a moment."}`
            : `Backend /api/admin/session returned HTML instead of JSON (HTTP ${res.status}). Ensure /api/* traffic reaches the Express/Vercel serverless backend.`,
        );
        setRole(null);
        setCheckingAccess(false);
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as {
        authorized?: boolean;
        role?: AdminRoleName;
        reauthRequiredForHighRisk?: boolean;
        code?: string;
        error?: string;
      };

      if (res.status === 429 || payload.code === "IP_RATE_LIMITED") {
        setAccessDenied(true);
        setSignInState("rate_limited");
        setSignInErrorMessage(
          payload.error || "Too many failed sign-in attempts. Please wait 30 minutes.",
        );
        setRole(null);
        setCheckingAccess(false);
        return;
      }

      if (res.status === 401) {
        setSessionExpired(true);
        setSignInState("session_expired");
        setSignInErrorMessage(payload.error || "Your session ended. Sign in again.");
        setRole(null);
        setCheckingAccess(false);
        return;
      }

      if (!res.ok) {
        setAccessDenied(true);
        setSignInState("no_access");
        setSignInErrorMessage(
          payload.error || "This Google account doesn't have admin access. Ask the owner.",
        );
        setRole(null);
        setCheckingAccess(false);
        if (currentUser.emailVerified && currentUser.email) {
          const evId = `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          setDoc(doc(db, "securityEvents", evId), {
            uid: currentUser.uid,
            email: currentUser.email.toLowerCase(),
            event: "failed_admin_signin",
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        return;
      }

      const resolved = normalizeRole(payload.role);
      if (!payload.authorized || !resolved) {
        setAccessDenied(true);
        setSignInState("no_access");
        setSignInErrorMessage("This Google account doesn't have admin access. Ask the owner.");
        setRole(null);
      } else {
        setAccessDenied(false);
        setSessionExpired(false);
        setSignInState("ok");
        setSignInErrorMessage("");
        setRole(resolved);
        setNeedsReauthForHighRisk(Boolean(payload.reauthRequiredForHighRisk));
        setLastUpdatedAt(Date.now());
      }
    } catch {
      setAccessDenied(false);
      setSignInState("signin_failed");
      setSignInErrorMessage("Could not reach admin session server (/api/admin/session).");
      setRole(null);
    } finally {
      setCheckingAccess(false);
    }
  }, [store.authReady]);

  useEffect(() => {
    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          void verifyAdminSession();
        }
      })
      .catch((err) => {
        const code = (err as { code?: string })?.code || "";
        const host = typeof window !== "undefined" ? window.location.hostname : "this subdomain";
        if (code === "auth/unauthorized-domain") {
          setSignInState("unauthorized_domain");
          setSignInErrorMessage(
            `Subdomain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`,
          );
        } else if (code) {
          setSignInState("signin_failed");
          setSignInErrorMessage(`Google redirect sign-in failed (${code}).`);
        }
      });
  }, [verifyAdminSession]);

  useEffect(() => {
    void verifyAdminSession();
  }, [verifyAdminSession, store.user?.uid]);

  const mapAuthError = useCallback((err: unknown) => {
    const code = (err as { code?: string })?.code || "";
    const host = typeof window !== "undefined" ? window.location.hostname : "this subdomain";
    if (code === "auth/unauthorized-domain") {
      setSignInState("unauthorized_domain");
      setSignInErrorMessage(
        `Subdomain "${host}" is not listed in Firebase Authentication Authorized domains.`,
      );
    } else if (code === "auth/popup-blocked") {
      setSignInState("popup_blocked");
      setSignInErrorMessage(
        "Your browser blocked the Google sign-in popup. Allow popups for this domain or use redirect sign-in below.",
      );
    } else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      setSignInState("signin_failed");
      setSignInErrorMessage("Sign-in popup was closed before completing.");
    } else {
      setSignInState("signin_failed");
      setSignInErrorMessage(
        code
          ? `Google sign-in failed (${code}). Try redirect sign-in below.`
          : "Google sign-in failed. Please try again.",
      );
    }
  }, []);

  const signInWithGoogleAdmin = useCallback(async () => {
    setSignInErrorMessage("");
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        setSignInState("signin_failed");
        setSignInErrorMessage("A verified Google email address is required.");
        return;
      }
      await verifyAdminSession();
    } catch (err) {
      mapAuthError(err);
    }
  }, [mapAuthError, verifyAdminSession]);

  const signInWithGoogleRedirectAdmin = useCallback(async () => {
    setSignInErrorMessage("");
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      mapAuthError(err);
    }
  }, [mapAuthError]);

  const signOutAdmin = useCallback(async () => {
    try {
      await fetch("/api/admin/logout", {
        method: "POST",
        credentials: "include",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
    } catch {
      /* ignore */
    }
    try {
      channelRef.current?.postMessage({ type: "SIGN_OUT" });
    } catch {
      /* ignore */
    }
    setRole(null);
    setSessionExpired(false);
    setAccessDenied(false);
    setSignInState("idle");
    await store.signOutUser();
  }, [store]);

  // Cross-tab sign-out sync via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("ctrlbuild-admin-auth");
    channelRef.current = ch;
    ch.onmessage = (ev) => {
      if (ev.data?.type === "SIGN_OUT") {
        setRole(null);
        setSessionExpired(true);
        setSignInState("session_expired");
        setSignInErrorMessage("You signed out in another tab.");
      }
    };
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  const performReauth = useCallback(async (): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return false;
    try {
      await reauthenticateWithPopup(currentUser, googleProvider);
      await currentUser.getIdToken(true);
      await verifyAdminSession();
      setReauthPromptOpen(false);
      store.toast("Google re-authentication verified for 30 minutes.", "success");
      return true;
    } catch {
      store.toast("Google re-authentication was cancelled or failed.", "error");
      return false;
    }
  }, [store, verifyAdminSession]);

  const requireRecentAuth = useCallback(async (): Promise<boolean> => {
    const tokenResult = await auth.currentUser?.getIdTokenResult();
    const authTimeSec = tokenResult?.claims?.auth_time ? Number(tokenResult.claims.auth_time) : 0;
    const ageSec = authTimeSec ? Math.floor(Date.now() / 1000) - authTimeSec : 0;
    if (ageSec > 30 * 60) {
      setNeedsReauthForHighRisk(true);
      setReauthPromptOpen(true);
      return false;
    }
    return true;
  }, []);

  // Unified server fetch with automatic step-up reauth popup & retry without losing form state
  const adminFetch = useCallback(
    async <T,>(
      url: string,
      init: RequestInit = {},
      allowRetry = true,
    ): Promise<{ ok: boolean; status: number; data: T & { error?: string; code?: string; lockedBy?: string; remote?: unknown } }> => {
      const exec = async () => {
        const token = auth.currentUser ? await auth.currentUser.getIdToken(!allowRetry) : null;
        const headers: Record<string, string> = {
          "X-Requested-With": "XMLHttpRequest",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...((init.headers as Record<string, string>) || {}),
        };
        let res: Response | null = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            res = await fetch(url, {
              ...init,
              credentials: "include",
              headers,
            });
            if (res.status !== 502 && res.status !== 503 && res.status !== 504) break;
          } catch {
            res = null;
          }
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 900));
          }
        }
        if (!res) {
          return {
            res: { ok: false, status: 0 } as Response,
            data: {
              error: "Could not reach backend API. Check your connection or retry in a moment.",
            } as T & {
              error?: string;
              code?: string;
              lockedBy?: string;
              remote?: unknown;
            },
          };
        }
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("application/json")) {
          const rawSnippet = (await res.text().catch(() => "")).trim().slice(0, 120);
          return {
            res: { ok: false, status: res.status || 502 } as Response,
            data: {
              error:
                res.status >= 500
                  ? `Backend error (HTTP ${res.status}). ${rawSnippet.replace(/<[^>]+>/g, " ").trim() || "Please retry."}`
                  : `API route returned HTML instead of JSON (HTTP ${res.status}). Check Vercel /api serverless deployment.`,
            } as T & {
              error?: string;
              code?: string;
              lockedBy?: string;
              remote?: unknown;
            },
          };
        }
        const data = (await res.json().catch(() => ({}))) as T & {
          error?: string;
          code?: string;
          lockedBy?: string;
          remote?: unknown;
        };
        return { res, data };
      };

      const { res, data } = await exec();

      if (res.status === 401 && data.code === "REAUTH_REQUIRED" && allowRetry) {
        setNeedsReauthForHighRisk(true);
        const ok = await performReauth();
        if (ok) {
          return adminFetch<T>(url, init, false);
        }
        return { ok: false, status: 401, data };
      }

      if (res.status === 401 && data.code === "SESSION_EXPIRED") {
        setSessionExpired(true);
        setSignInState("session_expired");
        setSignInErrorMessage(data.error || "Your session ended. Sign in again.");
      }

      if (res.status === 409 && data.code === "VERSION_CONFLICT" && data.remote) {
        setConflict({
          entityLabel: "Record Conflict",
          remoteJson: JSON.stringify(data.remote, null, 2),
          localJson: typeof init.body === "string" ? init.body : "{}",
          onReload: () => {
            setConflict(null);
            setLastUpdatedAt(Date.now());
          },
        });
      }

      if (res.ok) {
        setLastUpdatedAt(Date.now());
      }

      return { ok: res.ok, status: res.status, data };
    },
    [performReauth],
  );

  const refreshHealth = useCallback(async () => {
    if (!role) return;
    try {
      const token = await store.getIdToken();
      if (!token) return;
      const r = await fetch("/api/admin/health", {
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        setServerHealth(await r.json());
        setLastUpdatedAt(Date.now());
      }
    } catch {
      /* ignore */
    }
  }, [role, store]);

  const refreshDashboard = useCallback(async () => {
    await refreshHealth();
    setLastUpdatedAt(Date.now());
  }, [refreshHealth]);

  // 60-second visibility-aware health, status & automated cron tick
  useEffect(() => {
    if (!role) return;
    const canRunCron = role === "owner" || role === "ops";
    const runCycle = async () => {
      if (canRunCron) {
        try {
          const token = await store.getIdToken();
          if (token) {
            const r = await fetch("/api/admin/cron/tick", {
              method: "POST",
              credentials: "include",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            });
            if (r.ok) {
              const data = (await r.json()) as {
                actionsTaken?: string[];
                summary?: string;
              };
              if (data.actionsTaken && data.actionsTaken.length > 0) {
                store.toast(`Auto-cron: ${data.summary}`, "info");
              }
            }
          }
        } catch {
          /* ignore background tick error */
        }
      }
      await refreshHealth();
    };

    void runCycle();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void runCycle();
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [role, refreshHealth, store]);

  const versionSkew = Boolean(
    serverHealth?.buildVersion && serverHealth.buildVersion !== ADMIN_CLIENT_BUILD_VERSION,
  );

  // Real-time listeners strictly scoped to current verified RBAC role
  useEffect(() => {
    if (!role || !auth.currentUser) return;
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(doc(db, "config", "summit"), (snap) => {
        if (snap.exists()) {
          setConfig({ ...DEFAULT_EXT_CONFIG, ...(snap.data() as Partial<ExtendedSummitConfig>) });
          setLastUpdatedAt(Date.now());
        }
      }),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "notifications"), orderBy("createdAt", "desc"), limit(30)),
        (snap) => {
          setNotifications(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AdminNotificationRecord, "id">),
            })),
          );
        },
      ),
    );

    if (can(role, "attendees_view")) {
      unsubs.push(
        onSnapshot(collection(db, "registrations"), (snap) => {
          setAttendees(snap.docs.map((d) => d.data() as AdminRegistrationExtended));
          setLastUpdatedAt(Date.now());
        }),
      );
      unsubs.push(
        onSnapshot(collection(db, "referrals"), (snap) => {
          setReferralsList(
            snap.docs.map((d) => d.data() as { referredUid: string; referrerUid: string; code: string }),
          );
        }),
      );
    }

    if (can(role, "orders_view")) {
      unsubs.push(
        onSnapshot(collection(db, "orders"), (snap) => {
          setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, "id">) })));
          setLastUpdatedAt(Date.now());
        }),
      );
    }

    if (can(role, "sponsors_public")) {
      unsubs.push(
        onSnapshot(collection(db, "sponsors"), (snap) => {
          setSponsors(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SponsorCrmRecord, "id">) })));
        }),
      );
    }

    if (can(role, "sponsors_finance")) {
      unsubs.push(
        onSnapshot(collection(db, "sponsorFinance"), (snap) => {
          const map: Record<string, SponsorFinanceRecord> = {};
          snap.docs.forEach((d) => {
            map[d.id] = { id: d.id, ...(d.data() as Omit<SponsorFinanceRecord, "id">) };
          });
          setSponsorFinance(map);
        }),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, "reconciliationRuns"), orderBy("createdAt", "desc"), limit(30)),
          (snap) => {
            setReconciliationRuns(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReconciliationRunRecord, "id">) })),
            );
          },
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, "settlements"), orderBy("settledDate", "desc"), limit(60)),
          (snap) => {
            setSettlements(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SettlementRecord, "id">) })),
            );
          },
        ),
      );
    }

    if (role === "owner" || role === "ops") {
      unsubs.push(
        onSnapshot(collection(db, "talentContacts"), (snap) => {
          const map: Record<string, TalentContactRecord> = {};
          snap.docs.forEach((d) => {
            map[d.id] = { id: d.id, ...(d.data() as Omit<TalentContactRecord, "id">) };
          });
          setTalentContacts(map);
        }),
      );
    }

    if (can(role, "programme_view")) {
      unsubs.push(
        onSnapshot(collection(db, "moderators"), (snap) => {
          setModerators(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ModeratorRecord, "id">) }))
              .sort((a, b) => a.order - b.order),
          );
        }),
      );
      unsubs.push(
        onSnapshot(collection(db, "polls"), (snap) => {
          setPolls(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PollAggregateRecord, "id">) })));
        }),
      );
    }

    if (can(role, "content_edit")) {
      unsubs.push(
        onSnapshot(collection(db, "contentBlocks"), (snap) => {
          if (!snap.empty) {
            const existingMap = new Map(
              snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<ContentBlockRecord, "id">) }]),
            );
            setContentBlocks(DEFAULT_CONTENT_BLOCKS.map((def) => existingMap.get(def.key) || def));
          }
        }),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, "contentVersions"), orderBy("createdAt", "desc"), limit(80)),
          (snap) => {
            setContentVersions(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContentVersionRecord, "id">) })),
            );
          },
        ),
      );
    }

    if (can(role, "links_vault")) {
      unsubs.push(
        onSnapshot(doc(db, "vault", "free"), (snap) => {
          if (snap.exists()) setVaultFree(snap.data() as VaultFreeDoc);
        }),
      );
      unsubs.push(
        onSnapshot(doc(db, "vault", "standard"), (snap) => {
          if (snap.exists()) setVaultStandard(snap.data() as ExtendedVaultStandard);
        }),
      );
      unsubs.push(
        onSnapshot(doc(db, "vault", "pro"), (snap) => {
          if (snap.exists()) setVaultPro(snap.data() as ExtendedVaultPro);
        }),
      );
      unsubs.push(
        onSnapshot(collection(db, "vaultLinkMeta"), (snap) => {
          setVaultLinkMeta(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VaultLinkMetaRecord, "id">) })),
          );
        }),
      );
    }

    if (can(role, "email_templates") || can(role, "email_send_segment")) {
      unsubs.push(
        onSnapshot(collection(db, "emailTemplates"), (snap) => {
          if (!snap.empty) {
            const map = new Map(
              snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<EmailTemplateRecord, "id">) }]),
            );
            setEmailTemplates(DEFAULT_EMAIL_TEMPLATES.map((d) => map.get(d.key) || d));
          }
        }),
      );
      unsubs.push(
        onSnapshot(collection(db, "emailReminders"), (snap) => {
          setEmailReminders(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmailReminderRecord, "id">) })),
          );
        }),
      );
    }

    if (can(role, "email_resend_access") || can(role, "email_send_segment")) {
      unsubs.push(
        onSnapshot(
          query(collection(db, "emailCampaigns"), orderBy("createdAt", "desc"), limit(40)),
          (snap) => {
            setEmailCampaigns(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmailCampaignRecord, "id">) })),
            );
          },
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, "emailQueue"), orderBy("createdAt", "desc"), limit(150)),
          (snap) => {
            setEmailQueue(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmailQueueRecord, "id">) })),
            );
          },
        ),
      );
    }

    if (can(role, "attendees_view")) {
      unsubs.push(
        onSnapshot(collection(db, "countryLeads"), (snap) => {
          setCountryLeads(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CountryLeadRecord, "id">) })),
          );
        }),
      );
    }

    if (role === "owner" || role === "ops") {
      unsubs.push(
        onSnapshot(
          query(collection(db, "dataRequests"), orderBy("createdAt", "desc"), limit(100)),
          (snap) => {
            setDataRequests(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DataRequestRecord, "id">) })),
            );
          },
        ),
      );
    }

    if (role === "owner" || role === "finance") {
      unsubs.push(
        onSnapshot(doc(db, "settings", "payout"), (snap) => {
          if (snap.exists()) setPayoutSettings(snap.data() as PayoutSettingsRecord);
        }),
      );
    }

    if (can(role, "kill_switches")) {
      unsubs.push(
        onSnapshot(collection(db, "emailSuppression"), (snap) => {
          setEmailSuppression(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmailSuppressionRecord, "id">) })),
          );
        }),
      );
      unsubs.push(
        onSnapshot(doc(db, "runbooks", "live"), (snap) => {
          if (snap.exists()) {
            const d = snap.data() as { checks?: Record<string, boolean> };
            setRunbookChecks(d.checks || {});
          }
        }),
      );
      unsubs.push(
        onSnapshot(collection(db, "nextEdition"), (snap) => setNextEditionCount(snap.size)),
      );
    }

    if (can(role, "pricing_view")) {
      unsubs.push(
        onSnapshot(
          query(collection(db, "counterAdjustments"), orderBy("createdAt", "desc"), limit(30)),
          (snap) => {
            setCounterAdjustments(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CounterAdjustmentRecord, "id">) })),
            );
          },
        ),
      );
    }

    unsubs.push(
      onSnapshot(collection(db, "savedViews"), (snap) => {
        setSavedViews(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedViewRecord, "id">) })),
        );
      }),
    );

    if (can(role, "audit_all")) {
      unsubs.push(
        onSnapshot(
          query(collection(db, "auditLogs"), orderBy("createdAt", "desc"), limit(150)),
          (snap) => {
            setAuditLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, "id">) })),
            );
          },
        ),
      );
    } else if (can(role, "audit_own")) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, "auditLogs"),
            where("actorUid", "==", auth.currentUser.uid),
            orderBy("createdAt", "desc"),
            limit(60),
          ),
          (snap) => {
            setAuditLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, "id">) })),
            );
          },
        ),
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [role]);

  // Notifications
  const acknowledgeNotification = useCallback(async (id: string) => {
    const email = auth.currentUser?.email?.toLowerCase();
    if (!email) return;
    const item = notifications.find((n) => n.id === id);
    const existingAck = item?.acknowledgedBy || [];
    if (existingAck.includes(email)) return;
    await updateDoc(doc(db, "notifications", id), {
      acknowledgedBy: [...existingAck.slice(-18), email],
      acknowledgedAt: new Date().toISOString(),
    });
  }, [notifications]);

  const acknowledgeAllNotifications = useCallback(async () => {
    const email = auth.currentUser?.email?.toLowerCase();
    if (!email) return;
    const batch = writeBatch(db);
    let count = 0;
    for (const n of notifications) {
      const acks = n.acknowledgedBy || [];
      if (!acks.includes(email)) {
        batch.update(doc(db, "notifications", n.id), {
          acknowledgedBy: [...acks.slice(-18), email],
          acknowledgedAt: new Date().toISOString(),
        });
        count += 1;
      }
    }
    if (count > 0) await batch.commit();
  }, [notifications]);

  const createNotification = useCallback(
    async (n: {
      title: string;
      body: string;
      severity: "info" | "warning" | "critical";
      targetScreen?: AdminNotificationRecord["targetScreen"];
    }) => {
      if (!role) return;
      const nid = `not_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, "notifications", nid), {
        title: n.title.slice(0, 140),
        body: n.body.slice(0, 400),
        severity: n.severity,
        ...(n.targetScreen ? { targetScreen: n.targetScreen } : {}),
        acknowledgedBy: [],
        createdAt: serverTimestamp(),
      });
    },
    [role],
  );

  // Batch 1 Server Actions
  const searchAdminServer = useCallback(
    async (q: string): Promise<SearchResultsPayload> => {
      const empty: SearchResultsPayload = {
        attendees: [],
        orders: [],
        sponsors: [],
        speakers: [],
        content: [],
      };
      if (!q.trim()) return empty;
      const { ok, data } = await adminFetch<SearchResultsPayload>(
        `/api/admin/search?q=${encodeURIComponent(q.trim())}`,
      );
      return ok ? data : empty;
    },
    [adminFetch],
  );

  const transitionPhaseServer = useCallback(
    async (params: {
      nextPhase: Phase;
      confirmWord: string;
      reason?: string;
      overrideReason?: string;
    }): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/phase/transition", {
        method: "POST",
        body: JSON.stringify({
          ...params,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Phase transition blocked.", "error");
        return false;
      }
      store.toast(`Summit transitioned to ${params.nextPhase.toUpperCase()}.`, "success");
      return true;
    },
    [adminFetch, config.version, store],
  );

  const schedulePhaseServer = useCallback(
    async (params: {
      scheduledPhase: Phase;
      scheduledPhaseAt: string;
      scheduledTopicsAt: string;
      cancel?: boolean;
    }): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/phase/schedule", {
        method: "POST",
        body: JSON.stringify({
          ...params,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Could not update schedule.", "error");
        return false;
      }
      store.toast(params.cancel ? "Scheduled transition cancelled." : "Transition schedule saved.", "success");
      return true;
    },
    [adminFetch, config.version, store],
  );

  const toggleManualGuardServer = useCallback(
    async (guardId: string, checked: boolean): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/phase/manual-guard", {
        method: "POST",
        body: JSON.stringify({ guardId, checked }),
      });
      if (!ok) {
        store.toast(data.error || "Could not save manual checklist state.", "error");
        return false;
      }
      return true;
    },
    [adminFetch, store],
  );

  const toggleFlagServer = useCallback(
    async (
      flag:
        | "maintenance"
        | "maintenanceKeepAccess"
        | "paymentsEnabled"
        | "freeSummitMode"
        | "freeRegistrationEnabled"
        | "waitlistEnabled"
        | "showSponsorForm"
        | "showCommunityPulse",
      value: boolean,
      reason = "",
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/flags", {
        method: "POST",
        body: JSON.stringify({
          flag,
          value,
          reason,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Could not toggle flag.", "error");
        return false;
      }
      store.toast(`Updated ${flag} and logged to audit trail.`, "success");
      return true;
    },
    [adminFetch, config.version, store],
  );

  const releaseSectionServer = useCallback(
    async (
      target: "topics" | "speakers",
      value: boolean,
      emailWaitlist = false,
      reason = "",
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/releases", {
        method: "POST",
        body: JSON.stringify({
          target,
          value,
          emailWaitlist,
          reason,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Release guard blocked this action.", "error");
        return false;
      }
      store.toast(
        value
          ? `${target === "topics" ? "Programme" : "Speakers"} released publicly.`
          : `${target === "topics" ? "Programme" : "Speakers"} hidden.`,
        "success",
      );
      return true;
    },
    [adminFetch, config.version, store],
  );

  const savePricingServer = useCallback(
    async (payload: {
      standardEarlyPrice: number;
      standardRegularPrice: number;
      proEarlyPrice: number;
      proRegularPrice: number;
      freeCap: number;
      standardCap: number;
      proCap: number;
      earlyBirdHours: number;
      earlyBirdAudience: string;
      earlyBirdStartsAt: string;
      earlyBirdEndsAt: string;
      upgradeRule: UpgradeRule;
      reason: string;
    }): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/pricing", {
        method: "PUT",
        body: JSON.stringify({
          ...payload,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Failed to update pricing.", "error");
        return false;
      }
      store.toast("Pricing & seat inventory saved and audited.", "success");
      return true;
    },
    [adminFetch, config.version, store],
  );

  const adjustCounterServer = useCallback(
    async (
      counterKey: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining",
      delta: number,
      reason: string,
    ): Promise<{ ok: boolean; previousValue?: number; nextValue?: number }> => {
      const { ok, data } = await adminFetch<{
        ok: boolean;
        previousValue?: number;
        nextValue?: number;
      }>("/api/admin/counters/adjust", {
        method: "POST",
        body: JSON.stringify({
          counterKey,
          delta,
          reason,
          expectedVersion: config.version,
        }),
      });
      if (!ok) {
        store.toast(data.error || "Failed to adjust counter.", "error");
        return { ok: false };
      }
      store.toast(
        `Counter ${counterKey}: ${data.previousValue} -> ${data.nextValue}.`,
        "success",
      );
      return { ok: true, previousValue: data.previousValue, nextValue: data.nextValue };
    },
    [adminFetch, config.version, store],
  );

  const reconcileCountersServer = useCallback(
    async (apply: boolean, confirmWord?: string): Promise<{ ok: boolean; report?: ReconcileRow[] }> => {
      const { ok, data } = await adminFetch<{ ok: boolean; report?: ReconcileRow[] }>(
        "/api/admin/counters/reconcile",
        {
          method: "POST",
          body: JSON.stringify({ apply, confirmWord }),
        },
      );
      if (!ok) {
        store.toast(data.error || "Reconciliation check failed.", "error");
        return { ok: false };
      }
      if (apply) {
        store.toast("Counters reconciled to active registrations & holds.", "success");
      }
      return { ok: true, report: data.report };
    },
    [adminFetch, store],
  );

  const releaseHoldServer = useCallback(
    async (orderId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>("/api/admin/holds/release", {
        method: "POST",
        body: JSON.stringify({ orderId }),
      });
      if (!ok) {
        store.toast(data.error || "Could not release hold.", "error");
        return false;
      }
      store.toast("Pending seat hold released.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const saveContentDraftServer = useCallback(
    async (
      block: ContentBlockRecord,
      takeOverLock = false,
    ): Promise<{ ok: boolean; savedAt?: string; version?: number; softLockedBy?: string }> => {
      const { ok, status, data } = await adminFetch<{
        ok: boolean;
        savedAt?: string;
        version?: number;
      }>(`/api/admin/content/${encodeURIComponent(block.key)}/draft`, {
        method: "PUT",
        body: JSON.stringify({
          section: block.section,
          label: block.label,
          draftValue: block.draftValue,
          publishedValue: block.publishedValue,
          draftVariants: block.draftVariants || {},
          publishedVariants: block.publishedVariants || {},
          charLimit: block.charLimit || 200,
          allowedPlaceholders: block.allowedPlaceholders || [],
          version: block.version || 1,
          expectedVersion: block.version,
          lastChangeNote: block.lastChangeNote || "Draft autosave",
          takeOverLock,
        }),
      });
      if (status === 409 && data.code === "SOFT_LOCKED") {
        return { ok: false, softLockedBy: data.lockedBy || "another editor" };
      }
      if (!ok) {
        store.toast(data.error || "Could not save draft.", "error");
        return { ok: false };
      }
      return { ok: true, savedAt: data.savedAt, version: data.version };
    },
    [adminFetch, store],
  );

  const publishContentServer = useCallback(
    async (block: ContentBlockRecord, changeNote: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean; version?: number }>(
        `/api/admin/content/${encodeURIComponent(block.key)}/publish`,
        {
          method: "POST",
          body: JSON.stringify({
            section: block.section,
            label: block.label,
            draftValue: block.draftValue,
            draftVariants: block.draftVariants || {},
            charLimit: block.charLimit || 200,
            allowedPlaceholders: block.allowedPlaceholders || [],
            version: block.version || 1,
            expectedVersion: block.version,
            changeNote,
          }),
        },
      );
      if (!ok) {
        store.toast(data.error || "Publish failed.", "error");
        return false;
      }
      store.toast(`Published ${block.key} (v${data.version || block.version + 1}).`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const scheduleContentServer = useCallback(
    async (
      key: string,
      scheduledAt: string,
      cancel = false,
      draftValue?: string,
      draftVariants?: Record<string, string>,
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok: boolean }>(
        `/api/admin/content/${encodeURIComponent(key)}/schedule`,
        {
          method: "POST",
          body: JSON.stringify({ scheduledAt, cancel, draftValue, draftVariants }),
        },
      );
      if (!ok) {
        store.toast(data.error || "Could not schedule publish.", "error");
        return false;
      }
      store.toast(cancel ? "Scheduled publish cancelled." : "Publish scheduled.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const discardContentDraftServer = useCallback(
    async (block: ContentBlockRecord): Promise<boolean> => {
      const reverted: ContentBlockRecord = {
        ...block,
        draftValue: block.publishedValue,
        draftVariants: { ...(block.publishedVariants || {}) },
        lastChangeNote: "Discarded unpublished draft edits",
      };
      const r = await saveContentDraftServer(reverted, true);
      if (r.ok) {
        store.toast("Reverted draft to published copy.", "info");
      }
      return r.ok;
    },
    [saveContentDraftServer, store],
  );

  const createPreviewTokenServer = useCallback(
    async (params: {
      phase: Phase;
      status: string;
      simEarlyRemaining?: number;
      includeDrafts?: boolean;
    }): Promise<string | null> => {
      const { ok, data } = await adminFetch<{ ok: boolean; previewToken?: string }>(
        "/api/admin/preview-token",
        {
          method: "POST",
          body: JSON.stringify(params),
        },
      );
      if (!ok || !data.previewToken) {
        store.toast(data.error || "Could not create preview token.", "error");
        return null;
      }
      return data.previewToken;
    },
    [adminFetch, store],
  );

  const writeAudit = useCallback(
    async ({
      action,
      targetCollection,
      targetId,
      reason,
      before,
      after,
    }: {
      action: string;
      targetCollection: string;
      targetId: string;
      reason: string;
      before?: unknown;
      after?: unknown;
    }) => {
      const currentUser = auth.currentUser;
      if (!currentUser?.email || !role) return;
      const logId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, "auditLogs", logId), {
        actorUid: currentUser.uid,
        actorEmail: currentUser.email.toLowerCase(),
        actorRole: role,
        action: action.slice(0, 80),
        targetCollection: targetCollection.slice(0, 80),
        targetId: targetId.slice(0, 128),
        reason: (reason || "Updated in Admin Console").slice(0, 400),
        ...(before !== undefined ? { beforeJson: JSON.stringify(before).slice(0, 3900) } : {}),
        ...(after !== undefined ? { afterJson: JSON.stringify(after).slice(0, 3900) } : {}),
        createdAt: serverTimestamp(),
      });
    },
    [role],
  );

  const updateSummitConfigAudited = useCallback(
    async (
      patch: Partial<ExtendedSummitConfig>,
      action: string,
      reason: string,
      expectedVersion?: number,
    ): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !role) return false;
      const ref = doc(db, "config", "summit");
      try {
        const snap = await getDoc(ref);
        const live = snap.exists()
          ? ({ ...DEFAULT_EXT_CONFIG, ...(snap.data() as Partial<ExtendedSummitConfig>) })
          : DEFAULT_EXT_CONFIG;
        if (expectedVersion !== undefined && (live.version || 1) !== expectedVersion) {
          setConflict({
            entityLabel: "Summit Configuration",
            remoteJson: JSON.stringify(live, null, 2),
            localJson: JSON.stringify(patch, null, 2),
            onReload: () => {
              setConfig(live);
              setConflict(null);
            },
          });
          return false;
        }

        const nextDoc = {
          ...live,
          ...patch,
          version: (live.version || 1) + 1,
          lastEditedBy: currentUser.email || "admin",
          updatedAt: serverTimestamp(),
        };
        const beforeSnap: Record<string, unknown> = {
          phase: live.phase,
          maintenance: live.maintenance,
          paymentsEnabled: live.paymentsEnabled,
        };
        for (const key of Object.keys(patch) as (keyof ExtendedSummitConfig)[]) {
          beforeSnap[key] = live[key];
        }
        await setDoc(ref, nextDoc);
        await writeAudit({
          action,
          targetCollection: "config",
          targetId: "summit",
          reason,
          before: beforeSnap,
          after: patch,
        });
        store.toast("Saved and audited.", "success");
        return true;
      } catch {
        store.toast("Permission denied or network error saving config.", "error");
        return false;
      }
    },
    [role, store, writeAudit],
  );

  const adjustCounterOwner = useCallback(
    async (
      counterKey: "freeSeatsRemaining" | "standardEbRemaining" | "proEbRemaining",
      delta: number,
      reason: string,
    ): Promise<boolean> => {
      const res = await adjustCounterServer(counterKey, delta, reason);
      return res.ok;
    },
    [adjustCounterServer],
  );

  const reconcileCounters = useCallback(async () => {
    await reconcileCountersServer(true, "APPLY");
  }, [reconcileCountersServer]);

  const saveContentDraft = useCallback(
    async (block: ContentBlockRecord): Promise<boolean> => {
      const r = await saveContentDraftServer(block, false);
      return r.ok;
    },
    [saveContentDraftServer],
  );

  const publishContentBlock = useCallback(
    async (block: ContentBlockRecord, changeNote: string): Promise<boolean> => {
      return publishContentServer(block, changeNote);
    },
    [publishContentServer],
  );

  const restoreContentVersion = useCallback(
    async (blockKey: string, ver: ContentVersionRecord): Promise<boolean> => {
      const target = contentBlocks.find((b) => b.key === blockKey);
      if (!target) return false;
      const r = await saveContentDraftServer(
        {
          ...target,
          draftValue: ver.snapshot,
          draftVariants: ver.variantsSnapshot || {},
          lastChangeNote: `Restored draft from v${ver.version}`,
        },
        true,
      );
      if (r.ok) {
        store.toast(`Loaded v${ver.version} into draft editor. Click Publish to push live.`, "info");
      }
      return r.ok;
    },
    [contentBlocks, saveContentDraftServer, store],
  );

  const seedContentAndEmails = useCallback(async () => {
    if (!auth.currentUser?.email) return;
    const batch = writeBatch(db);
    for (const blk of DEFAULT_CONTENT_BLOCKS) {
      batch.set(doc(db, "contentBlocks", blk.key), {
        ...blk,
        updatedBy: auth.currentUser.email,
        updatedAt: serverTimestamp(),
      });
    }
    for (const tpl of DEFAULT_EMAIL_TEMPLATES) {
      batch.set(doc(db, "emailTemplates", tpl.key), {
        ...tpl,
        updatedBy: auth.currentUser.email,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    store.toast("Seeded default CMS blocks and email templates.", "success");
  }, [store]);

  // --- BATCH 2 SERVER ACTIONS: PROGRAMME, SPONSORS, ATTENDEES, ORDERS ---
  const fetchProgrammeContextServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{
      pendingIntakes?: Record<string, PendingSpeakerIntake>;
    }>("/api/admin/programme/context");
    if (ok && data.pendingIntakes) {
      setPendingSpeakerIntakes(data.pendingIntakes);
    }
  }, [adminFetch]);

  const saveSessionServer = useCallback(
    async (
      session: SessionDoc,
      reason?: string,
    ): Promise<{ ok: boolean; warnings?: string[] }> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; warnings?: string[] }>(
        "/api/admin/sessions",
        {
          method: "POST",
          body: JSON.stringify({
            ...session,
            expectedVersion: session.version,
            reason,
          }),
        },
      );
      if (!ok) {
        store.toast(data.error || "Could not save session.", "error");
        return { ok: false };
      }
      if (data.warnings && data.warnings.length > 0) {
        store.toast(`Session ${session.n} saved (${data.warnings[0]}).`, "info");
      } else {
        store.toast(`Session ${session.n} saved & audited.`, "success");
      }
      return { ok: true, warnings: data.warnings };
    },
    [adminFetch, store],
  );

  const deleteSessionServer = useCallback(
    async (sessionId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/sessions/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" },
      );
      if (!ok) {
        store.toast(data.error || "Could not delete session.", "error");
        return false;
      }
      store.toast("Session deleted.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const swapSessionBackupServer = useCallback(
    async (sessionId: string, reason: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; newTitle?: string }>(
        `/api/admin/sessions/${encodeURIComponent(sessionId)}/swap-backup`,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
      if (!ok) {
        store.toast(data.error || "Backup swap failed.", "error");
        return false;
      }
      store.toast(`Swapped session to backup: "${data.newTitle}".`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const saveSpeakerServer = useCallback(
    async (speaker: SpeakerDoc): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>("/api/admin/speakers", {
        method: "POST",
        body: JSON.stringify({ ...speaker, expectedVersion: speaker.version }),
      });
      if (!ok) {
        store.toast(data.error || "Could not save speaker.", "error");
        return false;
      }
      store.toast(`Speaker ${speaker.name} saved.`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const deleteSpeakerServer = useCallback(
    async (speakerId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/speakers/${encodeURIComponent(speakerId)}`,
        { method: "DELETE" },
      );
      if (!ok) {
        store.toast(data.error || "Could not delete speaker.", "error");
        return false;
      }
      store.toast("Speaker deleted.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const withdrawSpeakerServer = useCallback(
    async (speakerId: string, reason: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/speakers/${encodeURIComponent(speakerId)}/withdraw`,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
      if (!ok) {
        store.toast(data.error || "Could not withdraw speaker.", "error");
        return false;
      }
      store.toast("Speaker marked withdrawn and unpublished from public site.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const createSpeakerIntakeLinkServer = useCallback(
    async (
      speakerId: string,
      revoke = false,
    ): Promise<{ ok: boolean; intakeToken?: string; expiresAt?: string; revoked?: boolean }> => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        intakeToken?: string;
        expiresAt?: string;
        revoked?: boolean;
      }>(`/api/admin/speakers/${encodeURIComponent(speakerId)}/intake-link`, {
        method: "POST",
        body: JSON.stringify({ revoke }),
      });
      if (!ok) {
        store.toast(data.error || "Could not generate intake link.", "error");
        return { ok: false };
      }
      store.toast(
        revoke ? "Speaker intake link revoked." : "30-day Speaker Intake link ready.",
        revoke ? "info" : "success",
      );
      return { ok: true, intakeToken: data.intakeToken, expiresAt: data.expiresAt, revoked: data.revoked };
    },
    [adminFetch, store],
  );

  const applySpeakerIntakeServer = useCallback(
    async (speakerId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/speakers/${encodeURIComponent(speakerId)}/apply-intake`,
        { method: "POST" },
      );
      if (!ok) {
        store.toast(data.error || "Could not apply speaker intake.", "error");
        return false;
      }
      setPendingSpeakerIntakes((prev) => {
        const next = { ...prev };
        delete next[speakerId];
        return next;
      });
      store.toast("Applied speaker intake submission to profile.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const saveTalentContactServer = useCallback(
    async (
      talentId: string,
      payload: { email?: string; phone?: string; releaseFileUrl?: string; notes?: string },
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/talent-contacts/${encodeURIComponent(talentId)}`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Could not save private contact.", "error");
        return false;
      }
      store.toast("Private talent contact saved.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const saveModeratorServer = useCallback(
    async (mod: ModeratorRecord): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>("/api/admin/moderators", {
        method: "POST",
        body: JSON.stringify(mod),
      });
      if (!ok) {
        store.toast(data.error || "Could not save moderator.", "error");
        return false;
      }
      store.toast(`Moderator ${mod.name} saved.`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const deleteModeratorServer = useCallback(
    async (modId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/moderators/${encodeURIComponent(modId)}`,
        { method: "DELETE" },
      );
      if (!ok) {
        store.toast(data.error || "Could not delete moderator.", "error");
        return false;
      }
      store.toast("Moderator deleted.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const logRunOfShowPrintServer = useCallback(async () => {
    await adminFetch("/api/admin/run-of-show/print-log", { method: "POST" });
  }, [adminFetch]);

  const fetchSponsorsServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{
      pendingUploads?: Record<string, PendingSponsorUpload>;
    }>("/api/admin/sponsors");
    if (ok && data.pendingUploads) {
      setPendingSponsorUploads(data.pendingUploads);
    }
  }, [adminFetch]);

  const reserveSponsorSlotServer = useCallback(
    async (
      sponsorId: string,
      sessionN: string,
      days = 14,
    ): Promise<{ ok: boolean; reservedUntil?: string }> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; reservedUntil?: string }>(
        `/api/admin/sponsors/${encodeURIComponent(sponsorId)}/reserve`,
        { method: "POST", body: JSON.stringify({ sessionN, days }) },
      );
      if (!ok) {
        store.toast(data.error || "Could not reserve session slot.", "error");
        return { ok: false };
      }
      store.toast(`Reserved Session ${sessionN} for ${days} days.`, "success");
      return { ok: true, reservedUntil: data.reservedUntil };
    },
    [adminFetch, store],
  );

  const moveSponsorStageServer = useCallback(
    async (
      sponsorId: string,
      payload: {
        stage: SponsorCrmRecord["stage"];
        sessionN?: string;
        bundleSessionN?: string;
        agreementStatus?: string;
        declineReason?: string;
        expectedVersion?: number;
      },
    ): Promise<{ ok: boolean; warning?: string }> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; warning?: string }>(
        `/api/admin/sponsors/${encodeURIComponent(sponsorId)}/stage`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Stage gate blocked transition.", "error");
        return { ok: false };
      }
      if (data.warning) {
        store.toast(data.warning, "info");
      } else {
        store.toast(`Sponsor moved to ${payload.stage}.`, "success");
      }
      return { ok: true, warning: data.warning };
    },
    [adminFetch, store],
  );

  const logSponsorPaymentServer = useCallback(
    async (
      sponsorId: string,
      payload: {
        amountNgn: number;
        paymentRef: string;
        method: string;
        date: string;
        agreedAmountNgn?: number;
      },
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/sponsors/${encodeURIComponent(sponsorId)}/payment`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Could not log sponsor payment.", "error");
        return false;
      }
      store.toast("Sponsor payment logged & audited.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const cancelSponsorServer = useCallback(
    async (
      sponsorId: string,
      reason: string,
    ): Promise<{ ok: boolean; daysUntilSummit?: number; refundableNgn?: number }> => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        daysUntilSummit?: number;
        refundableNgn?: number;
      }>(`/api/admin/sponsors/${encodeURIComponent(sponsorId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      if (!ok) {
        store.toast(data.error || "Sponsor cancellation failed.", "error");
        return { ok: false };
      }
      store.toast("Sponsor contract cancelled and session slot cleared.", "info");
      return { ok: true, daysUntilSummit: data.daysUntilSummit, refundableNgn: data.refundableNgn };
    },
    [adminFetch, store],
  );

  const createSponsorUploadLinkServer = useCallback(
    async (
      sponsorId: string,
      revoke = false,
    ): Promise<{ ok: boolean; uploadToken?: string; expiresAt?: string; revoked?: boolean }> => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        uploadToken?: string;
        expiresAt?: string;
        revoked?: boolean;
      }>(`/api/admin/sponsors/${encodeURIComponent(sponsorId)}/upload-link`, {
        method: "POST",
        body: JSON.stringify({ revoke }),
      });
      if (!ok) {
        store.toast(data.error || "Could not create sponsor upload link.", "error");
        return { ok: false };
      }
      store.toast(
        revoke ? "Sponsor upload link revoked." : "30-day Sponsor Asset Upload link ready.",
        revoke ? "info" : "success",
      );
      return { ok: true, uploadToken: data.uploadToken, expiresAt: data.expiresAt, revoked: data.revoked };
    },
    [adminFetch, store],
  );

  const reviewSponsorAssetsServer = useCallback(
    async (
      sponsorId: string,
      decision: "approved" | "rejected",
      note?: string,
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/sponsors/${encodeURIComponent(sponsorId)}/assets-review`,
        { method: "POST", body: JSON.stringify({ decision, note }) },
      );
      if (!ok) {
        store.toast(data.error || "Asset review failed.", "error");
        return false;
      }
      if (decision === "approved") {
        setPendingSponsorUploads((prev) => {
          const next = { ...prev };
          delete next[sponsorId];
          return next;
        });
      }
      store.toast(`Sponsor assets ${decision}.`, decision === "approved" ? "success" : "info");
      return true;
    },
    [adminFetch, store],
  );

  const fetchAttendeesServer = useCallback(
    async (params?: {
      q?: string;
      status?: string;
      country?: string;
      compOnly?: boolean;
      page?: number;
    }): Promise<{ total: number; rows: AdminRegistrationExtended[] }> => {
      const qs = new URLSearchParams();
      if (params?.q) qs.set("q", params.q);
      if (params?.status) qs.set("status", params.status);
      if (params?.country) qs.set("country", params.country);
      if (params?.compOnly) qs.set("compOnly", "1");
      if (params?.page) qs.set("page", String(params.page));
      const { ok, data } = await adminFetch<{
        total?: number;
        rows?: AdminRegistrationExtended[];
      }>(`/api/admin/attendees?${qs.toString()}`);
      return ok ? { total: data.total || 0, rows: data.rows || [] } : { total: 0, rows: [] };
    },
    [adminFetch],
  );

  const revealAttendeeEmailServer = useCallback(
    async (uid: string, reason = "Support lookup"): Promise<string | null> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; email?: string }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/reveal-email`,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
      if (!ok || !data.email) {
        store.toast(data.error || "Could not reveal email.", "error");
        return null;
      }
      return data.email;
    },
    [adminFetch, store],
  );

  const grantCompPassServer = useCallback(
    async (
      uid: string,
      payload: {
        compType: string;
        compTier: "paid_standard" | "paid_pro";
        compLinkedId?: string;
        compLinkedLabel?: string;
        reason: string;
        overrideCap?: boolean;
      },
    ): Promise<{ ok: boolean; capExceeded?: boolean }> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; capExceeded?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/comp`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Could not grant comp pass.", "error");
        return { ok: false, capExceeded: Boolean(data.capExceeded) };
      }
      store.toast("Comp pass granted (zero Early Bird seat impact).", "success");
      return { ok: true };
    },
    [adminFetch, store],
  );

  const revokeCompPassServer = useCallback(
    async (uid: string, reason: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/revoke-comp`,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
      if (!ok) {
        store.toast(data.error || "Could not revoke comp pass.", "error");
        return false;
      }
      store.toast("Comp pass revoked.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const changeAttendeeEmailServer = useCallback(
    async (uid: string, newEmail: string, reason?: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/change-email`,
        { method: "POST", body: JSON.stringify({ newEmail, reason }) },
      );
      if (!ok) {
        store.toast(data.error || "Email change failed.", "error");
        return false;
      }
      store.toast(`Email updated to ${newEmail} (previous saved in aliases).`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const manualChangeTierServer = useCallback(
    async (
      uid: string,
      status: "waitlisted" | "free_live" | "paid_standard" | "paid_pro",
      reason: string,
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/change-tier`,
        { method: "POST", body: JSON.stringify({ status, reason }) },
      );
      if (!ok) {
        store.toast(data.error || "Manual tier change failed.", "error");
        return false;
      }
      store.toast(`Attendee tier manually changed to ${status}.`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const withdrawConsentServer = useCallback(
    async (
      uid: string,
      payload: { updatesOptIn?: boolean; partnerShareOptIn?: boolean },
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/consent-withdraw`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Could not update consent preferences.", "error");
        return false;
      }
      store.toast("Attendee consent preferences updated.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const clearOtpLockServer = useCallback(
    async (uid: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/clear-otp-lock`,
        { method: "POST" },
      );
      if (!ok) {
        store.toast(data.error || "Could not clear OTP lock.", "error");
        return false;
      }
      store.toast("Cleared sign-in / OTP failure lock.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const mergeAttendeesServer = useCallback(
    async (sourceUid: string, targetUid: string, reason: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>("/api/admin/attendees/merge", {
        method: "POST",
        body: JSON.stringify({ sourceUid, targetUid, reason }),
      });
      if (!ok) {
        store.toast(data.error || "Could not merge accounts.", "error");
        return false;
      }
      store.toast("Duplicate accounts merged cleanly.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const gdprDeleteAttendeeServer = useCallback(
    async (uid: string, confirmWord: string, reason?: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/attendees/${encodeURIComponent(uid)}/delete`,
        { method: "POST", body: JSON.stringify({ confirmWord, reason }) },
      );
      if (!ok) {
        store.toast(data.error || "GDPR erasure failed.", "error");
        return false;
      }
      store.toast("Attendee anonymised, orders scrubbed, and email suppressed.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const fetchOrdersServer = useCallback(
    async (includeTest = false): Promise<OrderRecord[]> => {
      const { ok, data } = await adminFetch<{ orders?: OrderRecord[] }>(
        `/api/admin/orders?includeTest=${includeTest ? "1" : "0"}`,
      );
      return ok && data.orders ? data.orders : [];
    },
    [adminFetch],
  );

  const verifyOrderPaystackServer = useCallback(
    async (orderId: string) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        status?: string;
        checks?: Record<string, boolean>;
        gatewayResponse?: string;
        feeKobo?: number;
      }>(`/api/admin/orders/${encodeURIComponent(orderId)}/verify`, { method: "POST" });
      if (!ok) {
        store.toast(data.error || "Paystack verification failed.", "error");
        return { ok: false };
      }
      store.toast(`Paystack verification: ${data.status} (${data.gatewayResponse}).`, "info");
      return {
        ok: true,
        status: data.status,
        checks: data.checks,
        gatewayResponse: data.gatewayResponse,
        feeKobo: data.feeKobo,
      };
    },
    [adminFetch, store],
  );

  const resolveOrderServer = useCallback(
    async (
      orderId: string,
      payload: {
        reasonCode: string;
        resolutionAction: "accept_confirm" | "mark_abandoned" | "mark_duplicate_void" | "keep_review";
        note: string;
      },
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/orders/${encodeURIComponent(orderId)}/resolve`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Could not resolve order exception.", "error");
        return false;
      }
      store.toast("Order exception resolved & audited.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const markOrderRefundedServer = useCallback(
    async (
      orderId: string,
      payload: {
        refundReference: string;
        refundAmountNgn?: number;
        restoreEarlyBird?: boolean;
        reason: string;
        confirmWord: string;
      },
    ): Promise<{ ok: boolean; goodwillRefund?: boolean }> => {
      const { ok, data } = await adminFetch<{ ok?: boolean; goodwillRefund?: boolean }>(
        `/api/admin/orders/${encodeURIComponent(orderId)}/refund-mark`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok) {
        store.toast(data.error || "Refund marking failed.", "error");
        return { ok: false };
      }
      store.toast(
        data.goodwillRefund
          ? "Order marked refunded (post-Sept 3 goodwill refund)."
          : "Order marked refunded & audited.",
        "success",
      );
      return { ok: true, goodwillRefund: data.goodwillRefund };
    },
    [adminFetch, store],
  );

  const fetchPaystackRefundTransactionsServer = useCallback(
    async (params?: { page?: number; perPage?: number }) => {
      const qs = new URLSearchParams();
      if (params?.page) qs.set("page", String(params.page));
      if (params?.perPage) qs.set("perPage", String(params.perPage));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        mode?: "live" | "sandbox";
        transactions?: PaystackRefundTxRecord[];
        meta?: { total?: number };
        error?: string;
      }>(`/api/admin/refunds/transactions${suffix}`);
      if (!ok || !data.ok) {
        const errMsg = data.error || "Could not load recent Paystack transactions.";
        store.toast(errMsg, "error");
        return {
          ok: false,
          mode: "sandbox" as const,
          transactions: [] as PaystackRefundTxRecord[],
          total: 0,
          error: errMsg,
        };
      }
      return {
        ok: true,
        mode: data.mode || "live",
        transactions: data.transactions || [],
        total: Number(data.meta?.total ?? (data.transactions || []).length),
      };
    },
    [adminFetch, store],
  );

  const initiatePaystackRefundServer = useCallback(
    async (payload: {
      reference: string;
      amountNgn?: number;
      reason: string;
      confirmWord: string;
      restoreEarlyBird?: boolean;
    }) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        mode?: "live" | "sandbox";
        refundReference?: string;
        paystackRefundStatus?: string;
        refundAmountNgn?: number;
        goodwillRefund?: boolean;
        error?: string;
      }>("/api/admin/refunds/initiate", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!ok || !data.ok) {
        const errMsg = data.error || "Paystack refund initiation failed.";
        store.toast(errMsg, "error");
        return { ok: false, error: errMsg, refundReference: data.refundReference };
      }
      await refreshDashboard();
      store.toast(
        `Refund initiated (${data.refundReference || payload.reference}) · ${data.paystackRefundStatus || "queued"}.`,
        "success",
      );
      return {
        ok: true,
        mode: data.mode,
        refundReference: data.refundReference,
        paystackRefundStatus: data.paystackRefundStatus,
        refundAmountNgn: data.refundAmountNgn,
        goodwillRefund: data.goodwillRefund,
      };
    },
    [adminFetch, refreshDashboard, store],
  );

  const syncPaystackRefundToLedgerServer = useCallback(
    async (payload: {
      reference: string;
      attendeeUid?: string;
      reason: string;
      confirmWord: string;
      restoreEarlyBird?: boolean;
    }) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        refundReference?: string;
        paystackRefundStatus?: string;
        refundAmountNgn?: number;
        error?: string;
      }>("/api/admin/refunds/sync", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!ok || !data.ok) {
        const errMsg = data.error || "Failed to sync Paystack refund to local ledger.";
        store.toast(errMsg, "error");
        return { ok: false, error: errMsg };
      }
      await refreshDashboard();
      store.toast(
        `Synced Paystack refund (${data.refundReference || payload.reference}) to local ledger.`,
        "success",
      );
      return {
        ok: true,
        refundReference: data.refundReference,
        paystackRefundStatus: data.paystackRefundStatus,
        refundAmountNgn: data.refundAmountNgn,
      };
    },
    [adminFetch, refreshDashboard, store],
  );

  const runReconciliationServer = useCallback(
    async (
      fromDate: string,
      toDate: string,
    ): Promise<{ ok: boolean; run?: ReconciliationRunRecord; rows?: unknown[] }> => {
      const { ok, data } = await adminFetch<ReconciliationRunRecord & { ok?: boolean; rows?: unknown[] }>(
        "/api/admin/reconciliation/run",
        { method: "POST", body: JSON.stringify({ fromDate, toDate }) },
      );
      if (!ok) {
        store.toast(data.error || "Reconciliation failed.", "error");
        return { ok: false };
      }
      store.toast(
        `Reconciliation complete: ${data.matchedCount ?? 0} matched, ${data.discrepancyCount ?? 0} discrepancies.`,
        (data.discrepancyCount || 0) > 0 ? "info" : "success",
      );
      return { ok: true, run: data, rows: data.rows };
    },
    [adminFetch, store],
  );

  const signOffReconciliationServer = useCallback(
    async (runId: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/reconciliation/${encodeURIComponent(runId)}/signoff`,
        { method: "POST" },
      );
      if (!ok) {
        store.toast(data.error || "Sign-off failed.", "error");
        return false;
      }
      store.toast("Reconciliation signed off.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const recordSettlementServer = useCallback(
    async (payload: {
      settledDate: string;
      amountNgn: number;
      bankReference: string;
      notes?: string;
    }): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>("/api/admin/settlements", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!ok) {
        store.toast(data.error || "Failed to record bank settlement.", "error");
        return false;
      }
      store.toast("Bank payout recorded & audited.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const saveSessionAudited = useCallback(
    async (session: SessionDoc): Promise<boolean> => {
      const r = await saveSessionServer(session);
      return r.ok;
    },
    [saveSessionServer],
  );

  const saveSpeakerAudited = useCallback(
    async (speaker: SpeakerDoc): Promise<boolean> => {
      return saveSpeakerServer(speaker);
    },
    [saveSpeakerServer],
  );

  const saveModeratorAudited = useCallback(
    async (mod: ModeratorRecord): Promise<boolean> => {
      return saveModeratorServer(mod);
    },
    [saveModeratorServer],
  );

  const saveSponsorAudited = useCallback(
    async (
      crm: Omit<SponsorCrmRecord, "id"> & { id?: string },
      finance?: Partial<SponsorFinanceRecord>,
      reason = "Updated sponsor record",
    ): Promise<boolean> => {
      const sponsorId = crm.id || `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const isCreate = !crm.id;
      const ref = doc(db, "sponsors", sponsorId);
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? (existingSnap.data() as SponsorCrmRecord) : null;

      if (existingData && crm.version !== undefined && (existingData.version || 1) !== crm.version) {
        setConflict({
          entityLabel: `Sponsor: ${crm.company}`,
          remoteJson: JSON.stringify(existingData, null, 2),
          localJson: JSON.stringify(crm, null, 2),
          onReload: () => setConflict(null),
        });
        return false;
      }

      const payload: Record<string, unknown> = {
        company: crm.company,
        contactName: crm.contactName,
        email: crm.email.toLowerCase(),
        phone: crm.phone || "",
        contacts: crm.contacts || existingData?.contacts || [],
        country: crm.country,
        source: crm.source || existingData?.source || "inbound",
        notes: crm.notes || "",
        stage: crm.stage,
        declineReason: crm.declineReason || existingData?.declineReason || "",
        sessionN: crm.sessionN || "",
        bundleSessionN: crm.bundleSessionN || "",
        reservedUntil: crm.reservedUntil || existingData?.reservedUntil || "",
        agreementStatus: crm.agreementStatus || "draft",
        agreementFileUrl: crm.agreementFileUrl || existingData?.agreementFileUrl || "",
        paymentStatus: crm.paymentStatus || "unpaid",
        presenterName: crm.presenterName || existingData?.presenterName || "",
        presenterRole: crm.presenterRole || existingData?.presenterRole || "",
        assetsChecklist: crm.assetsChecklist || {},
        assets: crm.assets || existingData?.assets || {},
        publicName: crm.publicName || crm.company,
        publicLogoUrl: crm.publicLogoUrl || "",
        publicTagline: crm.publicTagline || "",
        showPublic: Boolean(crm.showPublic) && (crm.stage === "signed" || crm.stage === "paid" || Boolean(crm.showPublic)),
        nextAction: crm.nextAction || "",
        nextDueDate: crm.nextDueDate || "",
        activities: crm.activities || existingData?.activities || [],
        version: (existingData?.version || 1) + (isCreate ? 0 : 1),
        createdAt: existingData?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(ref, payload);

      if (finance && can(role, "sponsors_finance")) {
        const currentFin = sponsorFinance[sponsorId];
        batch.set(doc(db, "sponsorFinance", sponsorId), {
          sponsorId,
          currency: finance.currency ?? currentFin?.currency ?? "NGN",
          amountNgn: Math.max(0, Math.floor(finance.amountNgn ?? currentFin?.amountNgn ?? 0)),
          ...(finance.agreedAmountUsd !== undefined ? { agreedAmountUsd: finance.agreedAmountUsd } : currentFin?.agreedAmountUsd !== undefined ? { agreedAmountUsd: currentFin.agreedAmountUsd } : {}),
          ...(finance.fxRate !== undefined ? { fxRate: finance.fxRate } : currentFin?.fxRate !== undefined ? { fxRate: currentFin.fxRate } : {}),
          discountNgn: Math.max(0, Math.floor(finance.discountNgn ?? currentFin?.discountNgn ?? 0)),
          discountReason: finance.discountReason ?? currentFin?.discountReason ?? "",
          depositNgn: Math.max(0, Math.floor(finance.depositNgn ?? currentFin?.depositNgn ?? 0)),
          depositRequiredPct: finance.depositRequiredPct ?? currentFin?.depositRequiredPct ?? 50,
          balanceDueDate: finance.balanceDueDate ?? currentFin?.balanceDueDate ?? "2027-08-10",
          invoiceNumber:
            finance.invoiceNumber ||
            currentFin?.invoiceNumber ||
            `CTRL-2027-SP${String(sponsors.length + 1).padStart(2, "0")}`,
          invoiceStatus: finance.invoiceStatus ?? currentFin?.invoiceStatus ?? "draft",
          paymentRef: finance.paymentRef ?? currentFin?.paymentRef ?? "",
          payments: finance.payments ?? currentFin?.payments ?? [],
          updatedAt: serverTimestamp(),
        });
      }

      if (crm.sessionN) {
        const targetSess = store.sessions.find((s) => s.n === crm.sessionN);
        if (targetSess) {
          const { id: sessId, ...restSess } = targetSess;
          batch.set(doc(db, "sessions", sessId), {
            ...restSess,
            sponsorId: crm.stage === "declined" ? "" : sponsorId,
            partner: crm.showPublic && crm.stage !== "declined" ? crm.publicName || crm.company : "",
            updatedAt: serverTimestamp(),
          });
        }
      }

      const updatedSponsorsList = [
        ...sponsors.filter((s) => s.id !== sponsorId),
        {
          id: sponsorId,
          stage: crm.stage,
          showPublic: Boolean(payload.showPublic),
          publicName: String(payload.publicName || crm.company || ""),
          company: crm.company,
          publicLogoUrl: String(payload.publicLogoUrl || ""),
          sessionN: crm.sessionN || "",
          publicTagline: crm.publicTagline || "",
        },
      ];
      const publicPartnerRows = updatedSponsorsList
        .filter((sp) => sp.showPublic && sp.stage !== "declined")
        .map((sp) => {
          const cleanName = (sp.publicName || sp.company || "").replace(/@/g, "").trim().slice(0, 140);
          const rawLogo = (sp.publicLogoUrl || "").trim();
          const safeLogo = /^https:\/\/.+/i.test(rawLogo) ? rawLogo.slice(0, 500) : "";
          return {
            id: sp.id.replace(/[^a-zA-Z0-9_.\-]/g, "_").slice(0, 128) || "partner",
            name: cleanName,
            logoUrl: safeLogo,
            sessionN: (sp.sessionN || "").trim().slice(0, 16),
            tagline: (sp.publicTagline || "").replace(/@/g, "").trim().slice(0, 160),
          };
        })
        .filter((row) => Boolean(row.name))
        .slice(0, 40);

      batch.set(doc(db, "publicStats", "partners"), {
        partners: publicPartnerRows,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      await writeAudit({
        action: isCreate ? "create_sponsor" : "update_sponsor",
        targetCollection: "sponsors",
        targetId: sponsorId,
        reason,
        after: { company: crm.company, stage: crm.stage, sessionN: crm.sessionN },
      });
      store.toast(`Sponsor ${crm.company} saved.`, "success");
      return true;
    },
    [role, sponsorFinance, sponsors.length, store, writeAudit],
  );

  const updateOrderAudited = useCallback(
    async (orderId: string, patch: Partial<OrderRecord>, reason: string): Promise<boolean> => {
      if (!can(role, "orders_resolve")) return false;
      const ref = doc(db, "orders", orderId);
      const snap = await getDoc(ref);
      const prev = snap.exists() ? (snap.data() as OrderRecord) : null;
      await setDoc(ref, {
        ...(prev || {}),
        ...patch,
        version: (prev?.version || 1) + 1,
        createdAt: prev?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: `order_${patch.status || "update"}`,
        targetCollection: "orders",
        targetId: orderId,
        reason,
        before: prev,
        after: patch,
      });
      store.toast("Order updated.", "success");
      return true;
    },
    [role, store, writeAudit],
  );

  const updateAttendeeAudited = useCallback(
    async (
      uid: string,
      patch: Partial<AdminRegistrationExtended>,
      reason: string,
    ): Promise<boolean> => {
      if (!can(role, "attendees_edit") && !can(role, "orders_resolve")) return false;
      const ref = doc(db, "registrations", uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) return false;
      const prev = snap.data() as AdminRegistrationExtended;
      await updateDoc(ref, {
        ...patch,
        version: (prev.version || 1) + 1,
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: "update_attendee",
        targetCollection: "registrations",
        targetId: uid,
        reason,
        before: { status: prev.status, refundStatus: prev.refundStatus },
        after: patch,
      });
      store.toast("Attendee record updated.", "success");
      return true;
    },
    [role, store, writeAudit],
  );

  const gdprAnonymiseAttendee = useCallback(
    async (uid: string, email: string): Promise<boolean> => {
      if (!can(role, "data_deletion") || !auth.currentUser?.email) return false;
      const ok = await requireRecentAuth();
      if (!ok) return false;
      const batch = writeBatch(db);
      const anonEmail = `erased-${uid.slice(0, 8).toLowerCase()}@anonymised.invalid`;
      batch.update(doc(db, "registrations", uid), {
        email: anonEmail,
        displayName: "Erased User",
        organization: "",
        city: "Erased",
        adminNote: "GDPR data deletion executed",
        anonymised: true,
        updatedAt: serverTimestamp(),
      });
      const supId = `sup_${uid.slice(0, 10)}_${Date.now()}`;
      batch.set(doc(db, "emailSuppression", supId), {
        email: email.toLowerCase(),
        reason: "gdpr_erase",
        addedBy: auth.currentUser.email.toLowerCase(),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await writeAudit({
        action: "gdpr_delete_anonymise",
        targetCollection: "registrations",
        targetId: uid,
        reason: "Level 3 confirmed GDPR erasure & suppression",
        before: { email },
        after: { anonymised: true },
      });
      store.toast("Attendee anonymised and added to email suppression.", "success");
      return true;
    },
    [requireRecentAuth, role, store, writeAudit],
  );

  const saveLinksVault = useCallback(
    async (
      tier: "free" | "standard" | "pro",
      payload: VaultFreeDoc | ExtendedVaultStandard | ExtendedVaultPro,
      reason: string,
    ): Promise<boolean> => {
      if (!can(role, "links_vault")) return false;
      await setDoc(doc(db, "vault", tier), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: `update_vault_${tier}`,
        targetCollection: "vault",
        targetId: tier,
        reason,
      });
      store.toast(`Saved ${tier} links vault.`, "success");
      return true;
    },
    [role, store, writeAudit],
  );

  const saveEmailTemplate = useCallback(
    async (tpl: EmailTemplateRecord): Promise<boolean> => {
      if (!can(role, "email_templates") || !auth.currentUser?.email) return false;
      await setDoc(doc(db, "emailTemplates", tpl.key), {
        key: tpl.key,
        name: tpl.name,
        subject: tpl.subject,
        body: tpl.body,
        paused: tpl.paused,
        updatedBy: auth.currentUser.email,
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: "save_email_template",
        targetCollection: "emailTemplates",
        targetId: tpl.key,
        reason: `Updated email template ${tpl.name}`,
      });
      store.toast(`Email template '${tpl.name}' saved.`, "success");
      return true;
    },
    [role, store, writeAudit],
  );

  const sendAdminEmail = useCallback(
    async ({
      mode,
      to,
      subject,
      text,
      segment,
    }: {
      mode: "test" | "single" | "campaign";
      to: string[];
      subject: string;
      text: string;
      segment?: string;
    }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean; deliveredCount?: number }>(
        "/api/admin/send-email",
        {
          method: "POST",
          body: JSON.stringify({ mode, to, subject, text }),
        },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Email dispatch failed.", "error");
        return { ok: false };
      }
      if (auth.currentUser?.email) {
        const cmpId = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, "emailCampaigns", cmpId), {
          subject: subject.slice(0, 200),
          body: text.slice(0, 5000),
          segment: segment || mode,
          recipientCount: data.deliveredCount || to.length,
          status: "sent",
          sentBy: auth.currentUser.email.toLowerCase(),
          createdAt: serverTimestamp(),
        });
      }
      await writeAudit({
        action: `send_email_${mode}`,
        targetCollection: "emailCampaigns",
        targetId: segment || mode,
        reason: `${mode} email to ${data.deliveredCount || to.length} recipients: ${subject}`,
      });
      store.toast(`Dispatched email (${data.deliveredCount || to.length} recipient(s)).`, "success");
      return { ok: true, deliveredCount: data.deliveredCount };
    },
    [adminFetch, store, writeAudit],
  );

  const addSuppression = useCallback(
    async (email: string, reason: EmailSuppressionRecord["reason"]) => {
      if (!can(role, "kill_switches") || !auth.currentUser?.email) return;
      const id = `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, "emailSuppression", id), {
        email: email.trim().toLowerCase(),
        reason,
        addedBy: auth.currentUser.email.toLowerCase(),
        createdAt: serverTimestamp(),
      });
      await writeAudit({
        action: "add_suppression",
        targetCollection: "emailSuppression",
        targetId: id,
        reason: `Suppressed ${email} (${reason})`,
      });
      store.toast(`${email} added to suppression list.`, "info");
    },
    [role, store, writeAudit],
  );

  const savePoll = useCallback(
    async (poll: Omit<PollAggregateRecord, "id"> & { id?: string }) => {
      if (!can(role, "programme_edit") && !can(role, "kill_switches")) return;
      const id = poll.id || `poll_${Date.now()}`;
      await setDoc(doc(db, "polls", id), {
        title: poll.title,
        sessionN: poll.sessionN,
        questionBankKey: poll.questionBankKey || "",
        responsesCount: poll.responsesCount,
        options: poll.options,
        counts: poll.counts,
        headlineFindings: poll.headlineFindings,
        uploadedBy: auth.currentUser?.email || "admin",
        createdAt: poll.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: "save_poll_aggregate",
        targetCollection: "polls",
        targetId: id,
        reason: `Saved poll '${poll.title}' (S${poll.sessionN})`,
      });
      store.toast("Poll results saved.", "success");
    },
    [role, store, writeAudit],
  );

  const toggleRunbookCheck = useCallback(
    async (id: string, checked: boolean) => {
      if (!can(role, "kill_switches") || !auth.currentUser?.email) return;
      const next = { ...runbookChecks, [id]: checked };
      await setDoc(doc(db, "runbooks", "live"), {
        checks: next,
        updatedBy: auth.currentUser.email,
        updatedAt: serverTimestamp(),
      });
    },
    [role, runbookChecks],
  );

  const saveView = useCallback(
    async (view: Omit<SavedViewRecord, "id" | "createdBy">) => {
      if (!auth.currentUser) return;
      const id = `view_${Date.now()}`;
      await setDoc(doc(db, "savedViews", id), {
        name: view.name.slice(0, 80),
        scope: view.scope,
        filters: view.filters,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
      store.toast(`Saved view '${view.name}'.`, "success");
    },
    [store],
  );

  const deleteView = useCallback(async (id: string) => {
    await deleteDoc(doc(db, "savedViews", id));
  }, []);

  const saveAdminUser = useCallback(
    async (
      targetUid: string,
      targetEmail: string,
      name: string,
      targetRole: AdminRoleName,
      twoFaRequired: boolean,
      active = true,
    ): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/settings/admin-users/save",
        {
          method: "POST",
          body: JSON.stringify({
            uid: targetUid.trim(),
            email: targetEmail.trim().toLowerCase(),
            name: name.trim(),
            role: targetRole,
            twoFaRequired,
            active,
          }),
        },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to update admin user.", "error");
        return false;
      }
      store.toast(`Saved ${targetEmail} (${targetRole}).`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const removeAdminUser = useCallback(
    async (targetUid: string): Promise<boolean> => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/settings/admin-users/${encodeURIComponent(targetUid)}`,
        { method: "DELETE" },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to remove admin user.", "error");
        return false;
      }
      store.toast("Admin access revoked.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const updateInquiryAdminAudited = useCallback(
    async (id: string, nextStatus: InquiryStatus, note: string, studio?: StudioDoc) => {
      await store.updateInquiryAdmin(id, nextStatus, note, studio);
      await writeAudit({
        action: `inquiry_${nextStatus}`,
        targetCollection: "inquiries",
        targetId: id,
        reason: note || `Marked inquiry as ${nextStatus}`,
      });
    },
    [store, writeAudit],
  );

  const saveStudioAudited = useCallback(
    async (studio: StudioDoc) => {
      await store.saveStudio(studio);
      await writeAudit({
        action: "save_studio",
        targetCollection: "studios",
        targetId: studio.id,
        reason: `Updated studio ${studio.name} (approved=${studio.approved})`,
      });
    },
    [store, writeAudit],
  );

  // --- Batch 3 Server Actions ---
  const saveVaultAllServer = useCallback(
    async (payload: {
      links: Record<string, { url?: string; visibleFrom?: string; visibleFromAt?: string }>;
      streamNote: string;
      zoomPasscode: string;
      roundtableSchedule: string;
      certificateNote: string;
      notifyPaidOnRotate?: boolean;
      reason?: string;
    }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean; notifiedCount?: number }>(
        "/api/admin/vault/save",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to save Links Vault.", "error");
        return { ok: false };
      }
      store.toast(
        data.notifiedCount
          ? `Links Vault saved and ${data.notifiedCount} paid attendees queued.`
          : "Links Vault saved.",
        "success",
      );
      return { ok: true, notifiedCount: data.notifiedCount };
    },
    [adminFetch, store],
  );

  const revealZoomPasscodeServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{ ok?: boolean; zoomPasscode?: string }>(
      "/api/admin/vault/reveal-passcode",
      { method: "POST" },
    );
    if (!ok || !data.ok) {
      store.toast(data.error || "Could not reveal passcode.", "error");
      return null;
    }
    return data.zoomPasscode ?? "";
  }, [adminFetch, store]);

  const testVaultAsTierServer = useCallback(
    async (phaseOverride?: string) => {
      const { ok, data } = await adminFetch<VaultTestSimulationResult & { ok?: boolean }>(
        "/api/admin/vault/test-tier",
        { method: "POST", body: JSON.stringify({ phaseOverride }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Entitlement simulation failed.", "error");
        return null;
      }
      store.toast(
        data.passedAssertions
          ? "Tier link simulation passed all entitlement assertions."
          : "Entitlement assertion warning detected.",
        data.passedAssertions ? "success" : "error",
      );
      return data;
    },
    [adminFetch, store],
  );

  const bulkCheckVaultLinksServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{
      ok?: boolean;
      results?: { key: string; url: string; ok: boolean; status: string }[];
    }>("/api/admin/vault/check-links", { method: "POST" });
    if (!ok || !data.ok) {
      store.toast(data.error || "Bulk link check failed.", "error");
      return null;
    }
    store.toast("Advisory link check complete.", "info");
    return data.results || [];
  }, [adminFetch, store]);

  const saveEmailTemplateServer = useCallback(
    async (tpl: EmailTemplateRecord) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/email/templates/save",
        { method: "POST", body: JSON.stringify(tpl) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to save email template.", "error");
        return false;
      }
      store.toast(`Template '${tpl.name}' saved.`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const enqueueEmailServer = useCallback(
    async (payload: {
      mode: "test" | "single" | "campaign";
      templateKey: string;
      category: "transactional" | "marketing";
      subject: string;
      body: string;
      segment?: string;
      recipients?: {
        uid?: string;
        email: string;
        displayName?: string;
        tier?: string;
        updatesOptIn?: boolean;
        anonymised?: boolean;
      }[];
      scheduledFor?: string;
      stagedWarmup?: boolean;
      reason?: string;
    }) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        queuedCount?: number;
        suppressedCount?: number;
        skippedConsentCount?: number;
      }>("/api/admin/email/queue/enqueue", { method: "POST", body: JSON.stringify(payload) });
      if (!ok || !data.ok) {
        store.toast(data.error || "Email queue failed.", "error");
        return { ok: false };
      }
      store.toast(
        `Queued ${data.queuedCount ?? 0} email(s) (${data.suppressedCount ?? 0} suppressed, ${data.skippedConsentCount ?? 0} skipped no-consent).`,
        "success",
      );
      return { ok: true, ...data };
    },
    [adminFetch, store],
  );

  const processEmailQueueServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{
      ok?: boolean;
      processed?: number;
      sent?: number;
      failed?: number;
    }>("/api/admin/email/queue/process", { method: "POST" });
    if (!ok || !data.ok) {
      store.toast(data.error || "Queue processor failed.", "error");
      return { ok: false };
    }
    store.toast(`Processed ${data.processed ?? 0} item(s): ${data.sent ?? 0} sent, ${data.failed ?? 0} failed.`, "info");
    return { ok: true, ...data };
  }, [adminFetch, store]);

  const retryEmailQueueServer = useCallback(
    async (id: string) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/email/queue/${encodeURIComponent(id)}/retry`,
        { method: "POST" },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Retry failed.", "error");
        return false;
      }
      store.toast("Email re-queued for immediate delivery.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const regenerateRemindersServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{ ok?: boolean }>(
      "/api/admin/email/reminders/regenerate",
      { method: "POST" },
    );
    if (!ok || !data.ok) {
      store.toast(data.error || "Failed to regenerate reminders.", "error");
      return false;
    }
    store.toast("Generated 9 reminder schedules (48h/24h/1h for Build Day, Day 1 & Day 2).", "success");
    return true;
  }, [adminFetch, store]);

  const toggleReminderServer = useCallback(
    async (id: string, paused: boolean) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/email/reminders/${encodeURIComponent(id)}/toggle`,
        { method: "POST", body: JSON.stringify({ paused }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to toggle reminder.", "error");
        return false;
      }
      store.toast(paused ? "Reminder paused." : "Reminder scheduled.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const addSuppressionServer = useCallback(
    async (email: string, reason: EmailSuppressionRecord["reason"], note?: string) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/email/suppression/add",
        { method: "POST", body: JSON.stringify({ email, reason, note }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to add suppression.", "error");
        return false;
      }
      store.toast("Address added to suppression list.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const removeSuppressionServer = useCallback(
    async (id: string, reason: string) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/email/suppression/remove",
        { method: "POST", body: JSON.stringify({ id, reason }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to remove suppression.", "error");
        return false;
      }
      store.toast("Address removed from suppression list.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const mergeStudiosServer = useCallback(
    async (targetName: string, variantNames: string[]) => {
      const { ok, data } = await adminFetch<{ ok?: boolean; updatedCount?: number }>(
        "/api/admin/studios/merge",
        { method: "POST", body: JSON.stringify({ targetName, variantNames }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to merge studio variants.", "error");
        return false;
      }
      store.toast(`Merged into '${targetName}' (${data.updatedCount ?? 0} passes updated).`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const approveStudioServer = useCallback(
    async (payload: {
      studioId?: string;
      name: string;
      city: string;
      country: string;
      logoUrl?: string;
      wallOrder?: number;
      variantNames?: string[];
    }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/studios/approve",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Studio approval blocked.", "error");
        return false;
      }
      store.toast(`Studio '${payload.name}' approved for the Participating Studios wall.`, "success");
      return true;
    },
    [adminFetch, store],
  );

  const rejectStudioServer = useCallback(
    async (payload: {
      studioId?: string;
      name: string;
      city: string;
      country: string;
      seatCount: number;
      rejectionReason: string;
    }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/studios/reject",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to reject studio.", "error");
        return false;
      }
      store.toast(`Studio '${payload.name}' marked rejected.`, "info");
      return true;
    },
    [adminFetch, store],
  );

  const reorderStudiosServer = useCallback(
    async (orderedIds: string[]) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/studios/reorder",
        { method: "POST", body: JSON.stringify({ orderedIds }) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to save studio wall order.", "error");
        return false;
      }
      store.toast("Studio wall order updated.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const rebuildCommunityStatsServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{ ok?: boolean; totalRegistrations?: number }>(
      "/api/admin/community/rebuild",
      { method: "POST" },
    );
    if (!ok || !data.ok) {
      store.toast(data.error || "Failed to sync public community stats.", "error");
      return false;
    }
    store.toast(
      `Public pulse synced (${data.totalRegistrations ?? 0} registrations).`,
      "success",
    );
    return true;
  }, [adminFetch, store]);

  const approveCountryLeadServer = useCallback(
    async (payload: {
      inquiryId?: string;
      uid?: string;
      name: string;
      email: string;
      country: string;
      city?: string;
    }) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        refCode?: string;
        compGranted?: boolean;
      }>("/api/admin/country-leads/approve", { method: "POST", body: JSON.stringify(payload) });
      if (!ok || !data.ok) {
        store.toast(data.error || "Could not approve Country Lead.", "error");
        return { ok: false };
      }
      store.toast(
        `Approved ${payload.name} (${payload.country}) · Code: ${data.refCode}${data.compGranted ? " · Pro Comp Pass active" : ""}`,
        "success",
      );
      return { ok: true, refCode: data.refCode, compGranted: data.compGranted };
    },
    [adminFetch, store],
  );

  const updateCountryLeadServer = useCallback(
    async (
      id: string,
      payload: {
        status?: "applied" | "active" | "inactive";
        agreementStatus?: "pending" | "sent" | "accepted";
        nominations?: CountryLeadRecord["nominations"];
        checkInNotes?: string;
        reason?: string;
      },
    ) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/country-leads/${encodeURIComponent(id)}/update`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to update Country Lead.", "error");
        return false;
      }
      store.toast("Country Lead updated.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const issueLeadCertificateServer = useCallback(
    async (id: string) => {
      const token = await store.getIdToken();
      const res = await fetch(`/api/admin/country-leads/${encodeURIComponent(id)}/certificate`, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-Requested-With": "XMLHttpRequest",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        store.toast(err.error || "Certificate issuance blocked.", "error");
        return false;
      }
      const html = await res.text();
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `country-lead-certificate-${id}.html`;
      a.click();
      URL.revokeObjectURL(url);
      store.toast("Verifiable Country Lead certificate generated & downloaded.", "success");
      return true;
    },
    [store],
  );

  const importPollAggregateServer = useCallback(
    async (payload: {
      title: string;
      sessionN: string;
      questionBankKey?: string;
      options: string[];
      counts: Record<string, number>;
      peakAttendance?: number;
      tierBreakdown?: Record<string, Record<string, number>>;
      headlineFindings: string;
      rawSourceName?: string;
      allowDuplicate?: boolean;
    }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean; duplicateOfId?: string }>(
        "/api/admin/polls/import",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to import poll.", "error");
        return { ok: false, duplicateOfId: data.duplicateOfId };
      }
      store.toast("Aggregated poll saved (participant PII discarded).", "success");
      return { ok: true };
    },
    [adminFetch, store],
  );

  const updatePollFindingsServer = useCallback(
    async (
      id: string,
      payload: { headlineFindings?: string; questionBankKey?: string; peakAttendance?: number },
    ) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/polls/${encodeURIComponent(id)}/update`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to update poll.", "error");
        return false;
      }
      store.toast("Poll findings updated.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const deletePollServer = useCallback(
    async (id: string) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        `/api/admin/polls/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to delete poll.", "error");
        return false;
      }
      store.toast("Poll entry deleted.", "info");
      return true;
    },
    [adminFetch, store],
  );

  const savePayoutSettingsServer = useCallback(
    async (payload: PayoutSettingsRecord) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/settings/payout",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to save payout details.", "error");
        return false;
      }
      store.toast("Payout & invoicing bank details updated.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const testIntegrationsServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{
      ok?: boolean;
      checks?: { name: string; configured: boolean; ok: boolean; detail: string }[];
    }>("/api/admin/settings/integrations/test", { method: "POST" });
    if (!ok || !data.ok) {
      store.toast(data.error || "Integration check failed.", "error");
      return null;
    }
    store.toast("Live integration diagnostics completed.", "info");
    return data.checks || [];
  }, [adminFetch, store]);

  const runCronTickServer = useCallback(
    async (silent = false) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        ranAt?: string;
        actionsTaken?: string[];
        summary?: string;
      }>("/api/admin/cron/tick", { method: "POST" });
      if (!ok || !data.ok) {
        if (!silent) store.toast(data.error || "Cron tick failed.", "error");
        return { ok: false };
      }
      await refreshHealth();
      if (!silent || (data.actionsTaken && data.actionsTaken.length > 0)) {
        store.toast(`Cron tick: ${data.summary || "Completed"}`, "success");
      }
      return {
        ok: true,
        ranAt: data.ranAt,
        actionsTaken: data.actionsTaken || [],
        summary: data.summary,
      };
    },
    [adminFetch, refreshHealth, store],
  );

  const saveDataRequestServer = useCallback(
    async (payload: Partial<DataRequestRecord> & { email: string }) => {
      const { ok, data } = await adminFetch<{ ok?: boolean }>(
        "/api/admin/settings/data-requests/save",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to save data request.", "error");
        return false;
      }
      store.toast("Data request saved.", "success");
      return true;
    },
    [adminFetch, store],
  );

  const rotateSigningSecretServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{ ok?: boolean; sessionSigningKeyVersion?: number }>(
      "/api/admin/settings/danger/rotate-secret",
      { method: "POST" },
    );
    if (!ok || !data.ok) {
      store.toast(data.error || "Secret rotation failed.", "error");
      return false;
    }
    store.toast(
      `Session signing key rotated to v${data.sessionSigningKeyVersion}. Other sessions invalidated.`,
      "success",
    );
    return true;
  }, [adminFetch, store]);

  const clearStagingDataServer = useCallback(async () => {
    const { ok, data } = await adminFetch<{ ok?: boolean; deletedCount?: number }>(
      "/api/admin/settings/danger/clear-staging",
      { method: "POST" },
    );
    if (!ok || !data.ok) {
      store.toast(data.error || "Failed to clear staging data.", "error");
      return false;
    }
    store.toast(`Cleared ${data.deletedCount ?? 0} staging test record(s).`, "info");
    return true;
  }, [adminFetch, store]);

  const resetAttendeeDatabaseServer = useCallback(
    async (reason?: string) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        deletedCounts?: {
          registrations: number;
          orders: number;
          referrals: number;
          referralCodes: number;
        };
      }>("/api/admin/settings/danger/reset-attendees", {
        method: "POST",
        body: JSON.stringify({ confirmWord: "RESET", reason }),
      });
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to reset attendee database.", "error");
        return false;
      }
      const c = data.deletedCounts;
      store.toast(
        c
          ? `Attendee DB reset: removed ${c.registrations} registrations, ${c.orders} orders, ${c.referrals} referrals, and ${c.referralCodes} codes.`
          : "Attendee database and seat counters reset.",
        "success",
      );
      await refreshDashboard();
      return true;
    },
    [adminFetch, refreshDashboard, store],
  );

  const resetDatabaseCleanServer = useCallback(
    async (
      scopes: {
        attendeesAndPayments: boolean;
        inquiriesAndPartners: boolean;
        logsAndComms: boolean;
        sponsors: boolean;
        programmeAndPolls: boolean;
        auditTrail: boolean;
        resetPhaseToWaitlist: boolean;
      },
      reason?: string,
    ) => {
      const { ok, data } = await adminFetch<{
        ok?: boolean;
        totalDeleted?: number;
        deletedByCollection?: Record<string, number>;
      }>("/api/admin/settings/danger/reset-clean", {
        method: "POST",
        body: JSON.stringify({ confirmWord: "RESET CLEAN", scopes, reason }),
      });
      if (!ok || !data.ok) {
        store.toast(data.error || "Failed to run clean database reset.", "error");
        return false;
      }
      store.toast(
        `Clean DB reset complete: deleted ${data.totalDeleted ?? 0} document(s) and refreshed console.`,
        "success",
      );
      await refreshDashboard();
      return true;
    },
    [adminFetch, refreshDashboard, store],
  );

  const exportFullBackupServer = useCallback(async () => {
    const token = await store.getIdToken();
    const res = await fetch("/api/admin/settings/danger/backup", {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Requested-With": "XMLHttpRequest",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401 && err && (err as { code?: string }).code === "REAUTH_REQUIRED") {
        setReauthPromptOpen(true);
      }
      store.toast(err.error || "Full JSON backup export failed.", "error");
      return false;
    }
    const jsonText = await res.text();
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ctrlbuild-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    store.toast("Full JSON backup downloaded and timestamped.", "success");
    return true;
  }, [store]);

  const exportAuditCsvServer = useCallback(
    async (filters: {
      actor?: string;
      action?: string;
      targetCollection?: string;
      severity?: string;
      fromDate?: string;
      toDate?: string;
    }) => {
      const token = await store.getIdToken();
      const res = await fetch("/api/admin/audit/export", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(filters),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        store.toast(err.error || "Audit export failed.", "error");
        return false;
      }
      const csv = await res.text();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ctrlbuild-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      store.toast("Audit log CSV exported.", "success");
      return true;
    },
    [store],
  );

  const value = useMemo<AdminConsoleContextValue>(
    () => ({
      checkingAccess,
      accessDenied,
      sessionExpired,
      signInState,
      signInErrorMessage,
      needsReauthForHighRisk,
      role,
      reauthPromptOpen,
      setReauthPromptOpen,
      performReauth,
      requireRecentAuth,
      signInWithGoogleAdmin,
      signInWithGoogleRedirectAdmin,
      signOutAdmin,
      serverHealth,
      versionSkew,
      isOnline,
      lastUpdatedAt,
      refreshDashboard,
      config,
      sessions: store.sessions,
      speakers: store.speakers,
      moderators,
      talentContacts,
      pendingSpeakerIntakes,
      pendingSponsorUploads,
      reconciliationRuns,
      settlements,
      studios: store.studios,
      attendees,
      orders,
      sponsors,
      sponsorFinance,
      contentBlocks,
      contentVersions,
      emailTemplates,
      emailCampaigns,
      emailSuppression,
      polls,
      counterAdjustments,
      savedViews,
      runbookChecks,
      auditLogs,
      notifications,
      inquiries: store.adminInquiries,
      adminUsers: store.adminRoles as unknown as AdminUserRecord[],
      referralsList,
      nextEditionCount,
      vaultFree,
      vaultStandard,
      vaultPro,
      vaultLinkMeta,
      emailQueue,
      emailReminders,
      countryLeads,
      payoutSettings,
      dataRequests,
      conflict,
      dismissConflict: () => setConflict(null),
      globalSearch,
      setGlobalSearch,
      liveModeOverride,
      setLiveModeOverride,
      acknowledgeNotification,
      acknowledgeAllNotifications,
      createNotification,
      searchAdminServer,
      transitionPhaseServer,
      schedulePhaseServer,
      toggleManualGuardServer,
      toggleFlagServer,
      releaseSectionServer,
      savePricingServer,
      adjustCounterServer,
      reconcileCountersServer,
      releaseHoldServer,
      saveContentDraftServer,
      publishContentServer,
      scheduleContentServer,
      discardContentDraftServer,
      createPreviewTokenServer,
      writeAudit,
      updateSummitConfigAudited,
      adjustCounterOwner,
      reconcileCounters,
      saveContentDraft,
      publishContentBlock,
      restoreContentVersion,
      seedContentAndEmails,
      saveSessionAudited,
      saveSpeakerAudited,
      saveModeratorAudited,
      fetchProgrammeContextServer,
      saveSessionServer,
      deleteSessionServer,
      swapSessionBackupServer,
      saveSpeakerServer,
      deleteSpeakerServer,
      withdrawSpeakerServer,
      createSpeakerIntakeLinkServer,
      applySpeakerIntakeServer,
      saveTalentContactServer,
      saveModeratorServer,
      deleteModeratorServer,
      logRunOfShowPrintServer,
      fetchSponsorsServer,
      reserveSponsorSlotServer,
      moveSponsorStageServer,
      logSponsorPaymentServer,
      cancelSponsorServer,
      createSponsorUploadLinkServer,
      reviewSponsorAssetsServer,
      fetchAttendeesServer,
      revealAttendeeEmailServer,
      grantCompPassServer,
      revokeCompPassServer,
      changeAttendeeEmailServer,
      manualChangeTierServer,
      withdrawConsentServer,
      clearOtpLockServer,
      mergeAttendeesServer,
      gdprDeleteAttendeeServer,
      fetchOrdersServer,
      verifyOrderPaystackServer,
      resolveOrderServer,
      markOrderRefundedServer,
      fetchPaystackRefundTransactionsServer,
      initiatePaystackRefundServer,
      syncPaystackRefundToLedgerServer,
      runReconciliationServer,
      signOffReconciliationServer,
      recordSettlementServer,
      saveSponsorAudited,
      updateOrderAudited,
      updateAttendeeAudited,
      gdprAnonymiseAttendee,
      saveLinksVault,
      saveEmailTemplate,
      sendAdminEmail,
      addSuppression,
      savePoll,
      toggleRunbookCheck,
      saveView,
      deleteView,
      saveAdminUser,
      removeAdminUser,
      updateInquiryAdminAudited,
      saveStudioAudited,
      refreshHealth,
      saveVaultAllServer,
      revealZoomPasscodeServer,
      testVaultAsTierServer,
      bulkCheckVaultLinksServer,
      saveEmailTemplateServer,
      enqueueEmailServer,
      processEmailQueueServer,
      retryEmailQueueServer,
      regenerateRemindersServer,
      toggleReminderServer,
      addSuppressionServer,
      removeSuppressionServer,
      mergeStudiosServer,
      approveStudioServer,
      rejectStudioServer,
      reorderStudiosServer,
      rebuildCommunityStatsServer,
      approveCountryLeadServer,
      updateCountryLeadServer,
      issueLeadCertificateServer,
      importPollAggregateServer,
      updatePollFindingsServer,
      deletePollServer,
      savePayoutSettingsServer,
      testIntegrationsServer,
      runCronTickServer,
      saveDataRequestServer,
      rotateSigningSecretServer,
      clearStagingDataServer,
      resetAttendeeDatabaseServer,
      resetDatabaseCleanServer,
      exportFullBackupServer,
      exportAuditCsvServer,
    }),
    [
      accessDenied,
      acknowledgeAllNotifications,
      acknowledgeNotification,
      addSuppression,
      addSuppressionServer,
      adjustCounterOwner,
      adjustCounterServer,
      applySpeakerIntakeServer,
      approveCountryLeadServer,
      approveStudioServer,
      attendees,
      auditLogs,
      bulkCheckVaultLinksServer,
      cancelSponsorServer,
      changeAttendeeEmailServer,
      checkingAccess,
      clearOtpLockServer,
      clearStagingDataServer,
      config,
      conflict,
      contentBlocks,
      contentVersions,
      counterAdjustments,
      countryLeads,
      createNotification,
      createPreviewTokenServer,
      createSpeakerIntakeLinkServer,
      createSponsorUploadLinkServer,
      dataRequests,
      deleteModeratorServer,
      deletePollServer,
      deleteSessionServer,
      deleteSpeakerServer,
      deleteView,
      discardContentDraftServer,
      emailCampaigns,
      emailQueue,
      emailReminders,
      emailSuppression,
      emailTemplates,
      enqueueEmailServer,
      exportAuditCsvServer,
      exportFullBackupServer,
      fetchAttendeesServer,
      fetchOrdersServer,
      fetchPaystackRefundTransactionsServer,
      fetchProgrammeContextServer,
      fetchSponsorsServer,
      gdprAnonymiseAttendee,
      gdprDeleteAttendeeServer,
      globalSearch,
      grantCompPassServer,
      importPollAggregateServer,
      initiatePaystackRefundServer,
      isOnline,
      issueLeadCertificateServer,
      lastUpdatedAt,
      liveModeOverride,
      logRunOfShowPrintServer,
      logSponsorPaymentServer,
      manualChangeTierServer,
      markOrderRefundedServer,
      mergeAttendeesServer,
      mergeStudiosServer,
      moderators,
      moveSponsorStageServer,
      needsReauthForHighRisk,
      nextEditionCount,
      notifications,
      orders,
      payoutSettings,
      pendingSpeakerIntakes,
      pendingSponsorUploads,
      performReauth,
      polls,
      processEmailQueueServer,
      publishContentBlock,
      publishContentServer,
      reauthPromptOpen,
      reconcileCounters,
      reconcileCountersServer,
      reconciliationRuns,
      recordSettlementServer,
      referralsList,
      refreshDashboard,
      refreshHealth,
      regenerateRemindersServer,
      rejectStudioServer,
      releaseHoldServer,
      releaseSectionServer,
      removeAdminUser,
      removeSuppressionServer,
      reorderStudiosServer,
      rebuildCommunityStatsServer,
      requireRecentAuth,
      reserveSponsorSlotServer,
      resetAttendeeDatabaseServer,
      resetDatabaseCleanServer,
      resolveOrderServer,
      restoreContentVersion,
      retryEmailQueueServer,
      revealAttendeeEmailServer,
      revealZoomPasscodeServer,
      reviewSponsorAssetsServer,
      revokeCompPassServer,
      role,
      rotateSigningSecretServer,
      runCronTickServer,
      runReconciliationServer,
      runbookChecks,
      saveAdminUser,
      saveContentDraft,
      saveContentDraftServer,
      saveDataRequestServer,
      saveEmailTemplate,
      saveEmailTemplateServer,
      saveLinksVault,
      saveModeratorAudited,
      saveModeratorServer,
      savePayoutSettingsServer,
      savePoll,
      savePricingServer,
      saveSessionAudited,
      saveSessionServer,
      saveSpeakerAudited,
      saveSpeakerServer,
      saveSponsorAudited,
      saveStudioAudited,
      saveTalentContactServer,
      saveVaultAllServer,
      saveView,
      savedViews,
      scheduleContentServer,
      schedulePhaseServer,
      searchAdminServer,
      seedContentAndEmails,
      sendAdminEmail,
      serverHealth,
      sessionExpired,
      settlements,
      signInErrorMessage,
      signInState,
      signInWithGoogleAdmin,
      signOffReconciliationServer,
      signOutAdmin,
      sponsorFinance,
      sponsors,
      store.adminInquiries,
      store.adminRoles,
      store.sessions,
      store.speakers,
      store.studios,
      swapSessionBackupServer,
      syncPaystackRefundToLedgerServer,
      talentContacts,
      testIntegrationsServer,
      testVaultAsTierServer,
      toggleFlagServer,
      toggleManualGuardServer,
      toggleReminderServer,
      toggleRunbookCheck,
      transitionPhaseServer,
      updateAttendeeAudited,
      updateCountryLeadServer,
      updateInquiryAdminAudited,
      updateOrderAudited,
      updatePollFindingsServer,
      updateSummitConfigAudited,
      vaultFree,
      vaultLinkMeta,
      vaultPro,
      vaultStandard,
      verifyOrderPaystackServer,
      versionSkew,
      withdrawConsentServer,
      withdrawSpeakerServer,
      writeAudit,
    ],
  );

  return <AdminConsoleContext.Provider value={value}>{children}</AdminConsoleContext.Provider>;
}

export function useAdminConsole(): AdminConsoleContextValue {
  const ctx = useContext(AdminConsoleContext);
  if (!ctx) throw new Error("useAdminConsole must be used inside AdminConsoleProvider");
  return ctx;
}
