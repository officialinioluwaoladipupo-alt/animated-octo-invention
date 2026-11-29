import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { reauthenticateWithPopup } from "firebase/auth";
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
import { DATES, CONTACT_EMAIL, PRIMARY_ADMIN_EMAIL, PRICES, SEAT_CAPS, type InquiryStatus } from "../config";
import { auth, db, googleProvider } from "../firebase";
import { useSummit, type InquiryDoc, type SessionDoc, type SpeakerDoc, type StudioDoc, type VaultFreeDoc, type VaultProDoc, type VaultStandardDoc } from "../store";
import { DEFAULT_CONTENT_BLOCKS, DEFAULT_EMAIL_TEMPLATES } from "./defaults";
import { can, normalizeRole } from "./rbac";
import type {
  AdminRegistrationExtended,
  AdminRoleName,
  AdminUserRecord,
  AuditLogRecord,
  ContentBlockRecord,
  ContentVersionRecord,
  CounterAdjustmentRecord,
  EmailCampaignRecord,
  EmailSuppressionRecord,
  EmailTemplateRecord,
  ExtendedSummitConfig,
  ModeratorRecord,
  OrderRecord,
  PollAggregateRecord,
  SavedViewRecord,
  SponsorCrmRecord,
  SponsorFinanceRecord,
} from "./types";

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
  freeRegistrationEnabled: true,
  waitlistEnabled: true,
  showSponsorForm: true,
  standardEarlyPrice: PRICES.standard.early,
  standardRegularPrice: PRICES.standard.regular,
  proEarlyPrice: PRICES.pro.early,
  proRegularPrice: PRICES.pro.regular,
  freeCap: SEAT_CAPS.free,
  standardCap: SEAT_CAPS.standard,
  proCap: SEAT_CAPS.pro,
  earlyBirdHours: 72,
  earlyBirdAudience: "waitlist_only",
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

export interface AdminConsoleContextValue {
  checkingAccess: boolean;
  accessDenied: boolean;
  sessionExpired: boolean;
  needsReauthForHighRisk: boolean;
  role: AdminRoleName | null;
  reauthPromptOpen: boolean;
  setReauthPromptOpen: (open: boolean) => void;
  performReauth: () => Promise<boolean>;
  requireRecentAuth: () => Promise<boolean>;
  serverHealth: {
    paystackConfigured: boolean;
    emailProviderConfigured: boolean;
    zoomConfigured: boolean;
    serverTime?: string;
  } | null;
  config: ExtendedSummitConfig;
  sessions: SessionDoc[];
  speakers: SpeakerDoc[];
  moderators: ModeratorRecord[];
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
  inquiries: InquiryDoc[];
  adminUsers: AdminUserRecord[];
  referralsList: { referredUid: string; referrerUid: string; code: string }[];
  nextEditionCount: number;
  vaultFree: VaultFreeDoc;
  vaultStandard: ExtendedVaultStandard;
  vaultPro: ExtendedVaultPro;
  conflict: ConflictState | null;
  dismissConflict: () => void;
  globalSearch: string;
  setGlobalSearch: (v: string) => void;
  liveModeOverride: boolean;
  setLiveModeOverride: (v: boolean) => void;
  // Audited Actions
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
  saveAdminUser: (uid: string, email: string, name: string, role: AdminRoleName, twoFaRequired: boolean) => Promise<boolean>;
  removeAdminUser: (uid: string) => Promise<boolean>;
  updateInquiryAdminAudited: (id: string, status: InquiryStatus, note: string, studio?: StudioDoc) => Promise<void>;
  saveStudioAudited: (studio: StudioDoc) => Promise<void>;
  refreshHealth: () => Promise<void>;
}

const AdminConsoleContext = createContext<AdminConsoleContextValue | null>(null);

export function AdminConsoleProvider({ children }: { children: ReactNode }) {
  const store = useSummit();
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [needsReauthForHighRisk, setNeedsReauthForHighRisk] = useState(false);
  const [reauthPromptOpen, setReauthPromptOpen] = useState(false);
  const [role, setRole] = useState<AdminRoleName | null>(null);

  const [serverHealth, setServerHealth] = useState<AdminConsoleContextValue["serverHealth"]>(null);
  const [config, setConfig] = useState<ExtendedSummitConfig>(DEFAULT_EXT_CONFIG);
  const [moderators, setModerators] = useState<ModeratorRecord[]>([]);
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
  const [referralsList, setReferralsList] = useState<{ referredUid: string; referrerUid: string; code: string }[]>([]);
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

  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [liveModeOverride, setLiveModeOverride] = useState(false);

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
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.status === 401) {
        setSessionExpired(true);
        setRole(null);
        setCheckingAccess(false);
        return;
      }
      if (!res.ok) {
        setAccessDenied(true);
        setRole(null);
        setCheckingAccess(false);
        // Log rejected sign-in attempt into immutable securityEvents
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
      const data = (await res.json()) as {
        authorized?: boolean;
        role?: AdminRoleName;
        reauthRequiredForHighRisk?: boolean;
      };
      const resolved = normalizeRole(data.role);
      if (!data.authorized || !resolved) {
        setAccessDenied(true);
        setRole(null);
      } else {
        setAccessDenied(false);
        setSessionExpired(false);
        setRole(resolved);
        setNeedsReauthForHighRisk(Boolean(data.reauthRequiredForHighRisk));
      }
    } catch {
      if (currentUser.email === PRIMARY_ADMIN_EMAIL && currentUser.emailVerified) {
        setRole("owner");
        setAccessDenied(false);
      } else {
        setAccessDenied(true);
        setRole(null);
      }
    } finally {
      setCheckingAccess(false);
    }
  }, [store.authReady]);

  useEffect(() => {
    void verifyAdminSession();
  }, [verifyAdminSession, store.user?.uid]);

  const performReauth = useCallback(async (): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return false;
    try {
      await reauthenticateWithPopup(currentUser, googleProvider);
      await currentUser.getIdToken(true);
      await verifyAdminSession();
      setReauthPromptOpen(false);
      store.toast("Re-authentication verified for 30 minutes.", "success");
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

  const refreshHealth = useCallback(async () => {
    if (!role) return;
    try {
      const token = await store.getIdToken();
      if (!token) return;
      const r = await fetch("/api/admin/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        setServerHealth(await r.json());
      }
    } catch {
      /* ignore */
    }
  }, [role, store]);

  useEffect(() => {
    if (role) void refreshHealth();
  }, [role, refreshHealth]);

  // Real-time listeners strictly scoped to current verified RBAC role
  useEffect(() => {
    if (!role || !auth.currentUser) return;
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(doc(db, "config", "summit"), (snap) => {
        if (snap.exists()) {
          setConfig({ ...DEFAULT_EXT_CONFIG, ...(snap.data() as Partial<ExtendedSummitConfig>) });
        }
      }),
    );

    if (can(role, "attendees_view")) {
      unsubs.push(
        onSnapshot(collection(db, "registrations"), (snap) => {
          setAttendees(snap.docs.map((d) => d.data() as AdminRegistrationExtended));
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
            setContentBlocks(
              DEFAULT_CONTENT_BLOCKS.map((def) => existingMap.get(def.key) || def),
            );
          }
        }),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, "contentVersions"), orderBy("createdAt", "desc"), limit(50)),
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
    }

    if (can(role, "email_templates")) {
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
            setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, "id">) })));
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
            setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, "id">) })));
          },
        ),
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [role]);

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
        await setDoc(ref, nextDoc);
        await writeAudit({
          action,
          targetCollection: "config",
          targetId: "summit",
          reason,
          before: { phase: live.phase, maintenance: live.maintenance, paymentsEnabled: live.paymentsEnabled },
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
      if (!can(role, "counter_adjust") || !auth.currentUser?.email) return false;
      if (!reason.trim()) {
        store.toast("Reason is required for counter adjustment.", "error");
        return false;
      }
      try {
        await runTransaction(db, async (tx) => {
          const cfgRef = doc(db, "config", "summit");
          const snap = await tx.get(cfgRef);
          const live = snap.exists()
            ? ({ ...DEFAULT_EXT_CONFIG, ...(snap.data() as Partial<ExtendedSummitConfig>) })
            : DEFAULT_EXT_CONFIG;
          const prev = Number(live[counterKey] ?? 0);
          const next = Math.max(0, prev + delta);
          tx.set(cfgRef, {
            ...live,
            [counterKey]: next,
            version: (live.version || 1) + 1,
            lastEditedBy: auth.currentUser!.email!,
            updatedAt: serverTimestamp(),
          });
          const adjId = `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          tx.set(doc(db, "counterAdjustments", adjId), {
            counterKey,
            delta,
            previousValue: prev,
            nextValue: next,
            reason: reason.slice(0, 300),
            actorUid: auth.currentUser!.uid,
            actorEmail: auth.currentUser!.email!.toLowerCase(),
            createdAt: serverTimestamp(),
          });
        });
        await writeAudit({
          action: `adjust_counter:${counterKey}`,
          targetCollection: "config",
          targetId: "summit",
          reason,
          after: { counterKey, delta },
        });
        store.toast("Counter adjusted cleanly.", "success");
        return true;
      } catch {
        store.toast("Failed to adjust counter.", "error");
        return false;
      }
    },
    [role, store, writeAudit],
  );

  const reconcileCounters = useCallback(async () => {
    if (!can(role, "counter_adjust")) return;
    const freeUsed = attendees.filter((a) => a.status === "free_live").length;
    const stdUsed = attendees.filter((a) => a.status === "paid_standard" || a.status === "paid_pro").length;
    const proUsed = attendees.filter((a) => a.status === "paid_pro").length;
    const nextFree = Math.max(0, (config.freeCap ?? SEAT_CAPS.free) - freeUsed);
    const nextStd = Math.max(0, (config.standardCap ?? SEAT_CAPS.standard) - stdUsed);
    const nextPro = Math.max(0, (config.proCap ?? SEAT_CAPS.pro) - proUsed);

    await updateSummitConfigAudited(
      {
        freeSeatsRemaining: nextFree,
        standardEbRemaining: nextStd,
        proEbRemaining: nextPro,
      },
      "reconcile_counters",
      "One-click counter reconciliation from active registrations & verified orders",
    );
  }, [attendees, config.freeCap, config.proCap, config.standardCap, role, updateSummitConfigAudited]);

  const saveContentDraft = useCallback(
    async (block: ContentBlockRecord): Promise<boolean> => {
      if (!can(role, "content_edit") || !auth.currentUser?.email) return false;
      try {
        await setDoc(doc(db, "contentBlocks", block.key), {
          key: block.key,
          section: block.section,
          label: block.label,
          draftValue: block.draftValue,
          publishedValue: block.publishedValue,
          draftVariants: block.draftVariants || {},
          publishedVariants: block.publishedVariants || {},
          charLimit: block.charLimit || 200,
          allowedPlaceholders: block.allowedPlaceholders || [],
          version: block.version || 1,
          lastChangeNote: block.lastChangeNote || "Draft autosave",
          updatedBy: auth.currentUser.email,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        store.toast("Could not save content draft.", "error");
        return false;
      }
    },
    [role, store],
  );

  const publishContentBlock = useCallback(
    async (block: ContentBlockRecord, changeNote: string): Promise<boolean> => {
      if (!can(role, "content_publish") || !auth.currentUser?.email) return false;
      const ref = doc(db, "contentBlocks", block.key);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const remote = existingSnap.data() as ContentBlockRecord;
        if ((remote.version || 1) !== block.version) {
          setConflict({
            entityLabel: `CMS Block: ${block.key}`,
            remoteJson: JSON.stringify(remote, null, 2),
            localJson: JSON.stringify(block, null, 2),
            onReload: () => setConflict(null),
          });
          return false;
        }
      }
      const nextVersion = (block.version || 1) + 1;
      const batch = writeBatch(db);
      batch.set(ref, {
        key: block.key,
        section: block.section,
        label: block.label,
        draftValue: block.draftValue,
        publishedValue: block.draftValue,
        draftVariants: block.draftVariants || {},
        publishedVariants: block.draftVariants || {},
        charLimit: block.charLimit || 200,
        allowedPlaceholders: block.allowedPlaceholders || [],
        version: nextVersion,
        lastChangeNote: changeNote.slice(0, 200),
        updatedBy: auth.currentUser.email,
        updatedAt: serverTimestamp(),
      });
      const verId = `ver_${block.key}_${Date.now()}`;
      batch.set(doc(db, "contentVersions", verId), {
        blockKey: block.key,
        version: nextVersion,
        snapshot: block.draftValue,
        variantsSnapshot: block.draftVariants || {},
        changeNote: changeNote.slice(0, 200),
        publishedBy: auth.currentUser.email,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await writeAudit({
        action: `publish_content:${block.key}`,
        targetCollection: "contentBlocks",
        targetId: block.key,
        reason: changeNote,
        before: block.publishedValue,
        after: block.draftValue,
      });
      store.toast(`Published ${block.key} (v${nextVersion}).`, "success");
      return true;
    },
    [role, store, writeAudit],
  );

  const restoreContentVersion = useCallback(
    async (blockKey: string, ver: ContentVersionRecord): Promise<boolean> => {
      const target = contentBlocks.find((b) => b.key === blockKey);
      if (!target) return false;
      const ok = await saveContentDraft({
        ...target,
        draftValue: ver.snapshot,
        draftVariants: ver.variantsSnapshot || {},
        lastChangeNote: `Restored draft from v${ver.version}`,
      });
      if (ok) {
        store.toast(`Loaded v${ver.version} into draft editor. Click Publish to push live.`, "info");
      }
      return ok;
    },
    [contentBlocks, saveContentDraft, store],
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

  const saveSessionAudited = useCallback(
    async (session: SessionDoc): Promise<boolean> => {
      if (!can(role, "programme_edit")) return false;
      await store.saveSession(session);
      await writeAudit({
        action: "save_session",
        targetCollection: "sessions",
        targetId: session.id,
        reason: `Updated session ${session.n} (${session.title})`,
      });
      return true;
    },
    [role, store, writeAudit],
  );

  const saveSpeakerAudited = useCallback(
    async (speaker: SpeakerDoc): Promise<boolean> => {
      if (!can(role, "programme_edit")) return false;
      await store.saveSpeaker(speaker);
      await writeAudit({
        action: "save_speaker",
        targetCollection: "speakers",
        targetId: speaker.id,
        reason: `Updated speaker ${speaker.name} (Session ${speaker.session})`,
      });
      return true;
    },
    [role, store, writeAudit],
  );

  const saveModeratorAudited = useCallback(
    async (mod: ModeratorRecord): Promise<boolean> => {
      if (!can(role, "programme_edit")) return false;
      const { id, ...rest } = mod;
      await setDoc(doc(db, "moderators", id), { ...rest, updatedAt: serverTimestamp() });
      await writeAudit({
        action: "save_moderator",
        targetCollection: "moderators",
        targetId: id,
        reason: `Updated moderator ${mod.name}`,
      });
      store.toast(`Moderator ${mod.name} saved.`, "success");
      return true;
    },
    [role, store, writeAudit],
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
        country: crm.country,
        notes: crm.notes || "",
        stage: crm.stage,
        sessionN: crm.sessionN || "",
        agreementStatus: crm.agreementStatus || "draft",
        paymentStatus: crm.paymentStatus || "unpaid",
        assetsChecklist: crm.assetsChecklist || {},
        publicName: crm.publicName || crm.company,
        publicLogoUrl: crm.publicLogoUrl || "",
        publicTagline: crm.publicTagline || "",
        showPublic: Boolean(crm.showPublic),
        nextAction: crm.nextAction || "",
        nextDueDate: crm.nextDueDate || "",
        version: ((existingData?.version || 1) + (isCreate ? 0 : 1)),
        createdAt: existingData?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(ref, payload);

      if (finance && can(role, "sponsors_finance")) {
        const currentFin = sponsorFinance[sponsorId];
        batch.set(doc(db, "sponsorFinance", sponsorId), {
          sponsorId,
          amountNgn: Math.max(0, Math.floor(finance.amountNgn ?? currentFin?.amountNgn ?? 0)),
          depositNgn: Math.max(0, Math.floor(finance.depositNgn ?? currentFin?.depositNgn ?? 0)),
          balanceDueDate: finance.balanceDueDate ?? currentFin?.balanceDueDate ?? "2027-08-10",
          invoiceNumber:
            finance.invoiceNumber ||
            currentFin?.invoiceNumber ||
            `CTRL-2027-SP${String(sponsors.length + 1).padStart(2, "0")}`,
          paymentRef: finance.paymentRef ?? currentFin?.paymentRef ?? "",
          updatedAt: serverTimestamp(),
        });
      }

      // Mirror public Founding Partner badge onto assigned session automatically
      if (crm.sessionN) {
        const targetSess = store.sessions.find((s) => s.n === crm.sessionN);
        if (targetSess) {
          const { id: sessId, ...restSess } = targetSess;
          batch.set(doc(db, "sessions", sessId), {
            ...restSess,
            partner: crm.showPublic ? crm.publicName || crm.company : "",
            updatedAt: serverTimestamp(),
          });
        }
      }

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
        version: ((prev?.version || 1) + 1),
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
    async (uid: string, patch: Partial<AdminRegistrationExtended>, reason: string): Promise<boolean> => {
      if (!can(role, "attendees_edit") && !can(role, "orders_resolve")) return false;
      const ref = doc(db, "registrations", uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) return false;
      const prev = snap.data() as AdminRegistrationExtended;
      await updateDoc(ref, {
        ...patch,
        version: ((prev.version || 1) + 1),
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
      const token = await store.getIdToken();
      if (!token) return { ok: false };
      const r = await fetch("/api/admin/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode, to, subject, text }),
      });
      const data = (await r.json()) as { ok?: boolean; deliveredCount?: number; error?: string };
      if (!r.ok || !data.ok) {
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
      store.toast(`Dispatched to ${data.deliveredCount || to.length} recipient(s).`, "success");
      return { ok: true, deliveredCount: data.deliveredCount };
    },
    [store, writeAudit],
  );

  const addSuppression = useCallback(
    async (email: string, reason: EmailSuppressionRecord["reason"]) => {
      if (!can(role, "kill_switches") || !auth.currentUser?.email) return;
      const supId = `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, "emailSuppression", supId), {
        email: email.trim().toLowerCase(),
        reason,
        addedBy: auth.currentUser.email.toLowerCase(),
        createdAt: serverTimestamp(),
      });
      store.toast("Added to email suppression list.", "success");
    },
    [role, store],
  );

  const savePoll = useCallback(
    async (poll: Omit<PollAggregateRecord, "id"> & { id?: string }) => {
      if (!can(role, "programme_view") || !auth.currentUser?.email) return;
      const pollId = poll.id || `poll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, "polls", pollId), {
        title: poll.title.slice(0, 160),
        sessionN: poll.sessionN.slice(0, 16),
        questionBankKey: poll.questionBankKey || "",
        responsesCount: poll.responsesCount,
        options: poll.options.slice(0, 20),
        counts: poll.counts,
        headlineFindings: poll.headlineFindings.slice(0, 1500),
        uploadedBy: auth.currentUser.email,
        createdAt: poll.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: "save_poll",
        targetCollection: "polls",
        targetId: pollId,
        reason: `Saved poll '${poll.title}'`,
      });
      store.toast("Poll data saved.", "success");
    },
    [role, store, writeAudit],
  );

  const toggleRunbookCheck = useCallback(
    async (id: string, checked: boolean) => {
      if (!can(role, "kill_switches") || !auth.currentUser?.email) return;
      const next = { ...runbookChecks, [id]: checked };
      setRunbookChecks(next);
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
      const id = `vw_${Date.now()}`;
      await setDoc(doc(db, "savedViews", id), {
        ...view,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
      store.toast(`Saved view '${view.name}'.`, "success");
    },
    [store],
  );

  const deleteView = useCallback(
    async (id: string) => {
      await deleteDoc(doc(db, "savedViews", id));
      store.toast("View deleted.", "info");
    },
    [store],
  );

  const saveAdminUser = useCallback(
    async (
      targetUid: string,
      targetEmail: string,
      name: string,
      targetRole: AdminRoleName,
      twoFaRequired: boolean,
    ): Promise<boolean> => {
      if (!can(role, "roles_settings") || !auth.currentUser) return false;
      const ok = await requireRecentAuth();
      if (!ok) return false;
      await setDoc(doc(db, "admins", targetUid.trim()), {
        uid: targetUid.trim(),
        email: targetEmail.trim().toLowerCase(),
        name: name.trim().slice(0, 120),
        role: targetRole,
        twoFaRequired,
        addedBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: "assign_admin_role",
        targetCollection: "admins",
        targetId: targetUid.trim(),
        reason: `Assigned role ${targetRole} to ${targetEmail}`,
      });
      store.toast(`Assigned ${targetRole} role to ${targetEmail}.`, "success");
      return true;
    },
    [requireRecentAuth, role, store, writeAudit],
  );

  const removeAdminUser = useCallback(
    async (targetUid: string): Promise<boolean> => {
      if (!can(role, "roles_settings")) return false;
      const ok = await requireRecentAuth();
      if (!ok) return false;
      const activeOwners = store.adminRoles.filter(
        (r) => r.role === "admin" || (r as unknown as AdminUserRecord).role === "owner",
      );
      const targetIsOwner = activeOwners.some((o) => o.uid === targetUid);
      if (targetIsOwner && activeOwners.length <= 1 && !store.isPrimaryAdmin) {
        store.toast("Cannot revoke the last active Owner.", "error");
        return false;
      }
      await deleteDoc(doc(db, "admins", targetUid));
      await writeAudit({
        action: "revoke_admin_role",
        targetCollection: "admins",
        targetId: targetUid,
        reason: "Level 3 confirmed admin role revocation",
      });
      store.toast("Admin access revoked.", "info");
      return true;
    },
    [requireRecentAuth, role, store, writeAudit],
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

  const value = useMemo<AdminConsoleContextValue>(
    () => ({
      checkingAccess,
      accessDenied,
      sessionExpired,
      needsReauthForHighRisk,
      role,
      reauthPromptOpen,
      setReauthPromptOpen,
      performReauth,
      requireRecentAuth,
      serverHealth,
      config,
      sessions: store.sessions,
      speakers: store.speakers,
      moderators,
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
      inquiries: store.adminInquiries,
      adminUsers: store.adminRoles as unknown as AdminUserRecord[],
      referralsList,
      nextEditionCount,
      vaultFree,
      vaultStandard,
      vaultPro,
      conflict,
      dismissConflict: () => setConflict(null),
      globalSearch,
      setGlobalSearch,
      liveModeOverride,
      setLiveModeOverride,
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
    }),
    [
      accessDenied,
      addSuppression,
      adjustCounterOwner,
      attendees,
      auditLogs,
      checkingAccess,
      config,
      conflict,
      contentBlocks,
      contentVersions,
      counterAdjustments,
      deleteView,
      emailCampaigns,
      emailSuppression,
      emailTemplates,
      gdprAnonymiseAttendee,
      globalSearch,
      liveModeOverride,
      moderators,
      needsReauthForHighRisk,
      nextEditionCount,
      orders,
      performReauth,
      polls,
      publishContentBlock,
      reauthPromptOpen,
      reconcileCounters,
      referralsList,
      refreshHealth,
      removeAdminUser,
      requireRecentAuth,
      restoreContentVersion,
      role,
      runbookChecks,
      saveAdminUser,
      saveContentDraft,
      saveEmailTemplate,
      saveLinksVault,
      saveModeratorAudited,
      savePoll,
      saveSessionAudited,
      saveSpeakerAudited,
      saveSponsorAudited,
      saveStudioAudited,
      saveView,
      savedViews,
      seedContentAndEmails,
      sendAdminEmail,
      serverHealth,
      sessionExpired,
      sponsorFinance,
      sponsors,
      store.adminInquiries,
      store.adminRoles,
      store.sessions,
      store.speakers,
      store.studios,
      updateAttendeeAudited,
      updateInquiryAdminAudited,
      updateOrderAudited,
      updateSummitConfigAudited,
      vaultFree,
      vaultPro,
      vaultStandard,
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
