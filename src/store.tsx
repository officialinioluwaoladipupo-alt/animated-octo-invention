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
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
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
  formatSummitDateLine,
  LIMITS,
  parseSummitDateRange,
  PRICES,
  PRIMARY_ADMIN_EMAIL,
  SEAT_CAPS,
  type InquiryKind,
  type InquiryStatus,
  type PaidTier,
  type Phase,
  type RefundStatus,
  type UserStatus,
} from "./config";
import { SPEAKER_SLOTS, SUMMIT_SESSIONS } from "./data/programme";
import { auth, db, googleProvider, handleFirestoreError, OperationType } from "./firebase";

export interface SummitConfigDoc {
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
  standardEarlyPrice?: number;
  standardRegularPrice?: number;
  proEarlyPrice?: number;
  proRegularPrice?: number;
  freeCap?: number;
  standardCap?: number;
  proCap?: number;
}

export interface VaultFreeDoc {
  youtubeStreamUrl: string;
  streamNote: string;
}

export interface VaultStandardDoc {
  zoomJoinUrl: string;
  zoomPasscode: string;
  replayPlaylistUrl: string;
  workshopJoinUrl: string;
  resourcePackUrl: string;
  reportUrl: string;
  certificateNote: string;
}

export interface VaultProDoc {
  roundtableUrl: string;
  roundtableSchedule: string;
  directoryUrl: string;
}

export interface SessionDoc {
  id: string;
  n: string;
  title: string;
  body: string;
  shortDescription?: string;
  longDescription?: string;
  track?: string;
  stack: string[];
  partner?: string;
  sponsorId?: string;
  sponsorWalkthroughStart?: number;
  day?: "Build Day" | "Day 1" | "Day 2";
  startTimeWat?: string;
  endTimeWat?: string;
  durationMin?: number;
  speakerIds?: string[];
  moderatorId?: string;
  africanAngle?: string;
  walkthroughNote?: string;
  backupTopic?: string;
  backupDescription?: string;
  moderatorName?: string;
  notes?: string;
  segments?: { title: string; minutes: number; track: string; speakerName?: string }[];
  dayOfChecklist?: Record<string, boolean>;
  topicHistory?: {
    previousTitle: string;
    previousDescription: string;
    newTitle: string;
    reason: string;
    swappedBy: string;
    swappedAt: string;
  }[];
  isPublished: boolean;
  order: number;
  version?: number;
}

export interface SpeakerDoc {
  id: string;
  session: string;
  focus: string;
  name: string;
  role: string;
  firm: string;
  location: string;
  bio: string;
  photoUrl: string;
  socials?: string;
  roles?: string[];
  status?:
    | "shortlisted"
    | "invited"
    | "confirmed"
    | "details_received"
    | "ready"
    | "declined"
    | "reserve"
    | "withdrawn"
    | "slides_received"
    | "release_signed";
  isReserve?: boolean;
  withdrawnReason?: string;
  intakeTokenRevoked?: boolean;
  checklist?: {
    invited?: boolean;
    confirmed?: boolean;
    bio?: boolean;
    headshot?: boolean;
    releaseForm?: boolean;
    tearDownSlide?: boolean;
    techCheck?: boolean;
    compSent?: boolean;
  };
  isPublished: boolean;
  order: number;
  version?: number;
}

export interface StudioDoc {
  id: string;
  name: string;
  city: string;
  country: string;
  seatCount: number;
  approved: boolean;
  logoUrl?: string;
}

export interface PublicPartnerItem {
  id: string;
  name: string;
  logoUrl: string;
  sessionN: string;
  tagline: string;
}

export interface LeaderboardEntry {
  code: string;
  alias: string;
  discipline: string;
  country: string;
  referralCount: number;
}

export interface PublicCommunityStats {
  totalRegistrations: number;
  countryCounts: Record<string, number>;
  cityCounts: Record<string, number>;
  leaderboard: LeaderboardEntry[];
}

const EMPTY_COMMUNITY_STATS: PublicCommunityStats = {
  totalRegistrations: 0,
  countryCounts: {},
  cityCounts: {},
  leaderboard: [],
};

export interface RegistrationDoc {
  uid: string;
  email: string;
  displayName: string;
  discipline: string;
  organization: string;
  city: string;
  localCity?: string;
  referralDiscountApplied?: boolean;
  status: Exclude<UserStatus, "unregistered">;
  isWaitlisted: boolean;
  amountPaidNgn: number;
  paymentReference: string;
  referralCode: string;
  referredByCode: string;
  refundStatus: RefundStatus;
  updatesOptIn?: boolean;
  partnerShareOptIn?: boolean;
}

export interface InquiryDoc {
  id: string;
  uid: string;
  email: string;
  kind: InquiryKind;
  name: string;
  organization: string;
  country: string;
  seatCount: number;
  message: string;
  status: InquiryStatus;
  adminNote: string;
}

export interface AdminRoleDoc {
  uid: string;
  email: string;
  role: "admin";
  addedBy: string;
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error" | "success";
}

export interface AttendeeProfileInput {
  displayName: string;
  discipline: string;
  organization: string;
  city: string;
  localCity?: string;
  updatesOptIn?: boolean;
  partnerShareOptIn?: boolean;
}

const DEFAULT_CONFIG: SummitConfigDoc = {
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
};

const DEFAULT_VAULT_FREE: VaultFreeDoc = {
  youtubeStreamUrl: "",
  streamNote: "YouTube livestream opens 15 minutes before the first session.",
};

const DEFAULT_VAULT_STANDARD: VaultStandardDoc = {
  zoomJoinUrl: "",
  zoomPasscode: "",
  replayPlaylistUrl: "",
  workshopJoinUrl: "",
  resourcePackUrl: "",
  reportUrl: "",
  certificateNote: "Issued within 7 days of the summit close.",
};

const DEFAULT_VAULT_PRO: VaultProDoc = {
  roundtableUrl: "",
  roundtableSchedule: "Speaker & Founder Roundtable — date TBC",
  directoryUrl: "",
};

const DEFAULT_SESSIONS: SessionDoc[] = SUMMIT_SESSIONS.map((s, idx) => ({
  id: `session-${s.n}`,
  n: s.n,
  title: s.title,
  body: s.body,
  stack: s.stack,
  ...(s.partner ? { partner: s.partner } : {}),
  day: s.day,
  startTimeWat: s.startTimeWat,
  endTimeWat: s.endTimeWat,
  africanAngle: s.africanAngle,
  walkthroughNote: s.walkthroughNote,
  isPublished: false,
  order: idx + 1,
}));

const DEFAULT_SPEAKERS: SpeakerDoc[] = SPEAKER_SLOTS.map((slot, idx) => ({
  id: `speaker-${slot.session}`,
  session: slot.session,
  focus: slot.focus,
  name: "Speaker to be announced",
  role: "Practitioner",
  firm: "Line-up in progress",
  location: "Pan-African",
  bio: "Confirmed speaker bio publishes alongside topic release.",
  photoUrl: "",
  isPublished: false,
  order: idx + 1,
}));

function makeReferralCode(email: string, uid: string): string {
  const stem = email
    .split("@")[0]
    ?.replace(/[^a-z0-9]/gi, "")
    .slice(0, 5)
    .toUpperCase();
  const suffix = uid.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase();
  return `${stem || "CTRL"}${suffix || "2027"}`.slice(0, 12);
}

const PENDING_REF_KEY = "ctrlbuild.pendingRef";

function captureUrlRef(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("ref")?.trim().toUpperCase() || "";
    if (LIMITS.referralCodePattern.test(raw)) {
      window.sessionStorage.setItem(PENDING_REF_KEY, raw);
      return raw;
    }
    return window.sessionStorage.getItem(PENDING_REF_KEY) || "";
  } catch {
    return "";
  }
}

function formatPublicAlias(displayName: string): string {
  const clean = (displayName || "").replace(/@/g, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AEC Builder";
  if (parts.length === 1) return parts[0].slice(0, 20);
  return `${parts[0].slice(0, 18)} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

function makeCanonicalStudioKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(ltd|limited|llc|inc|plc|architects|studio|studios|partners|group|ng|africa)\b/gi, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 80) || "studio";
}

function buildIncrementedStatsPayload(
  prev: PublicCommunityStats | null,
  country: string,
  localCity?: string,
): Record<string, unknown> {
  const base: PublicCommunityStats = prev
    ? {
        totalRegistrations: Number(prev.totalRegistrations || 0),
        countryCounts: { ...(prev.countryCounts || {}) },
        cityCounts: { ...(prev.cityCounts || {}) },
        leaderboard: Array.isArray(prev.leaderboard) ? prev.leaderboard.slice(0, 15) : [],
      }
    : { totalRegistrations: 0, countryCounts: {}, cityCounts: {}, leaderboard: [] };

  const cleanCountry = (country || "Nigeria").trim().slice(0, 80) || "Nigeria";
  const cleanCity = (localCity || cleanCountry).trim().slice(0, 80) || cleanCountry;
  base.totalRegistrations += 1;
  base.countryCounts[cleanCountry] = Number(base.countryCounts[cleanCountry] || 0) + 1;
  base.cityCounts[cleanCity] = Number(base.cityCounts[cleanCity] || 0) + 1;
  return {
    totalRegistrations: base.totalRegistrations,
    countryCounts: base.countryCounts,
    cityCounts: base.cityCounts,
    leaderboard: base.leaderboard,
    updatedAt: serverTimestamp(),
  };
}

export interface AttendeeView {
  email: string;
  displayName: string;
  discipline: string;
  organization: string;
  city: string;
  localCity: string;
  status: UserStatus;
  isWaitlisted: boolean;
  amountPaidNgn: number;
  paymentReference: string;
  referralCount: number;
  referralUnlocked: boolean;
  referralCode: string;
  referredByCode: string;
  refundStatus: RefundStatus;
  updatesOptIn: boolean;
  partnerShareOptIn: boolean;
}

const EMPTY_ATTENDEE: AttendeeView = {
  email: "",
  displayName: "",
  discipline: "",
  organization: "",
  city: "",
  localCity: "",
  status: "unregistered",
  isWaitlisted: false,
  amountPaidNgn: 0,
  paymentReference: "",
  referralCount: 0,
  referralUnlocked: false,
  referralCode: "",
  referredByCode: "",
  refundStatus: "none",
  updatesOptIn: false,
  partnerShareOptIn: false,
};

export interface Store {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  configExists: boolean;
  previewInfo: {
    phase: Phase;
    status: string;
    simEarlyRemaining?: number;
    exp?: number;
  } | null;
  phase: Phase;
  topicsReleased: boolean;
  speakersReleased: boolean;
  freeSeatsRemaining: number;
  standardEbRemaining: number;
  proEbRemaining: number;
  buildDayDate: string;
  summitDate: string;
  dateLine: string;
  day1DateLabel: string;
  day2DateLabel: string;
  summitYear: string;
  refundCutoff: string;
  contactEmail: string;
  liveSessionN: string;
  liveBreakTime: string;
  totalSeats: number;
  configFlags: {
    maintenance: boolean;
    maintenanceKeepAccess: boolean;
    freeSummitMode: boolean;
    paymentsEnabled: boolean;
    freeRegistrationEnabled: boolean;
    waitlistEnabled: boolean;
    showSponsorForm: boolean;
    showCommunityPulse: boolean;
  };
  seatCaps: {
    free: number;
    standard: number;
    pro: number;
  };
  regularPriceFor: (tier: PaidTier) => number;
  attendee: AttendeeView;
  communityStats: PublicCommunityStats;
  sessions: SessionDoc[];
  speakers: SpeakerDoc[];
  studios: StudioDoc[];
  publicPartners: PublicPartnerItem[];
  vaultFree: VaultFreeDoc | null;
  vaultStandard: VaultStandardDoc | null;
  vaultPro: VaultProDoc | null;
  myInquiries: InquiryDoc[];
  adminRegistrations: RegistrationDoc[];
  adminInquiries: InquiryDoc[];
  adminRoles: AdminRoleDoc[];
  pendingRefCode: string;
  priceFor: (tier: PaidTier) => {
    amount: number;
    upgradeDelta: number;
    earlyBird: boolean;
    referralDiscountApplied: boolean;
    referralDiscountedAmount: number;
    referralDiscountedDelta: number;
  } | null;
  earlySeatsLeft: (tier: PaidTier) => number;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  joinWaitlist: (profile: AttendeeProfileInput) => Promise<boolean>;
  registerFree: (profile: AttendeeProfileInput) => Promise<"ok" | "sold_out" | "error">;
  completeVerifiedPurchase: (params: {
    tier: PaidTier;
    chargeNgn?: number;
    totalNgn: number;
    referralDiscountApplied?: boolean;
    feeKobo?: number;
    orderMode?: "live" | "sandbox";
    channel?: string;
    paidAt?: string;
    paymentReference: string;
    earlyBird: boolean;
    profile: AttendeeProfileInput;
  }) => Promise<boolean>;
  completeVerifiedBulkPurchase: (params: {
    tier: PaidTier;
    quantity: number;
    studioName: string;
    studioCountry: string;
    studioCity: string;
    studioLogoUrl?: string;
    chargeNgn?: number;
    totalNgn: number;
    feeKobo?: number;
    orderMode?: "live" | "sandbox";
    channel?: string;
    paidAt?: string;
    paymentReference: string;
    earlyBird: boolean;
    profile: AttendeeProfileInput;
  }) => Promise<boolean>;
  requestRefund: () => Promise<boolean>;
  subscribeNextEdition: (email: string) => Promise<boolean>;
  submitInquiry: (input: {
    kind: InquiryKind;
    name: string;
    organization: string;
    country: string;
    seatCount: number;
    message: string;
  }) => Promise<boolean>;
  seedCmsDefaults: () => Promise<void>;
  updateConfig: (patch: Partial<SummitConfigDoc>) => Promise<void>;
  saveVaultFree: (data: VaultFreeDoc) => Promise<void>;
  saveVaultStandard: (data: VaultStandardDoc) => Promise<void>;
  saveVaultPro: (data: VaultProDoc) => Promise<void>;
  saveSession: (session: SessionDoc) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  saveSpeaker: (speaker: SpeakerDoc) => Promise<void>;
  deleteSpeaker: (id: string) => Promise<void>;
  saveStudio: (studio: StudioDoc) => Promise<void>;
  deleteStudio: (id: string) => Promise<void>;
  updateRegistrationAdmin: (
    uid: string,
    patch: Partial<Pick<RegistrationDoc, "status" | "refundStatus" | "isWaitlisted" | "amountPaidNgn">>,
  ) => Promise<void>;
  updateInquiryAdmin: (
    id: string,
    status: InquiryStatus,
    adminNote: string,
    alsoPublishStudio?: StudioDoc,
  ) => Promise<void>;
  addAdminRole: (uid: string, email: string) => Promise<void>;
  removeAdminRole: (uid: string) => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
}

const StoreContext = createContext<Store | null>(null);

export function SummitProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [hasDelegatedAdmin, setHasDelegatedAdmin] = useState(false);
  const [delegatedRole, setDelegatedRole] = useState<string | null>(null);

  const [config, setConfig] = useState<SummitConfigDoc>(DEFAULT_CONFIG);
  const [configExists, setConfigExists] = useState(false);
  const [previewInfo, setPreviewInfo] = useState<{
    phase: Phase;
    status: string;
    simEarlyRemaining?: number;
    exp?: number;
  } | null>(null);
  const [sessions, setSessions] = useState<SessionDoc[]>(DEFAULT_SESSIONS);
  const [speakers, setSpeakers] = useState<SpeakerDoc[]>(DEFAULT_SPEAKERS);
  const [studios, setStudios] = useState<StudioDoc[]>([]);
  const [publicPartners, setPublicPartners] = useState<PublicPartnerItem[]>([]);
  const [communityStats, setCommunityStats] = useState<PublicCommunityStats>(EMPTY_COMMUNITY_STATS);

  const [registration, setRegistration] = useState<RegistrationDoc | null>(null);
  const [referralCount, setReferralCount] = useState(0);
  const [myInquiries, setMyInquiries] = useState<InquiryDoc[]>([]);

  const [vaultFree, setVaultFree] = useState<VaultFreeDoc | null>(null);
  const [vaultStandard, setVaultStandard] = useState<VaultStandardDoc | null>(null);
  const [vaultPro, setVaultPro] = useState<VaultProDoc | null>(null);

  const [adminRegistrations, setAdminRegistrations] = useState<RegistrationDoc[]>([]);
  const [adminInquiries, setAdminInquiries] = useState<InquiryDoc[]>([]);
  const [adminRoles, setAdminRoles] = useState<AdminRoleDoc[]>([]);

  const [pendingRefCode, setPendingRefCode] = useState<string>(captureUrlRef);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToastId = useRef(1);
  const timers = useRef<number[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = nextToastId.current;
    nextToastId.current += 1;
    setToasts((current) => [...current.slice(-2), { id, text, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 6000);
    timers.current.push(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setHasDelegatedAdmin(false);
        setDelegatedRole(null);
        setRegistration(null);
        setReferralCount(0);
        setMyInquiries([]);
        setVaultFree(null);
        setVaultStandard(null);
        setVaultPro(null);
        setAdminRegistrations([]);
        setAdminInquiries([]);
        setAdminRoles([]);
      }
    });
    return unsub;
  }, []);

  const isPrimaryAdmin = Boolean(
    user && user.emailVerified && user.email === PRIMARY_ADMIN_EMAIL,
  );
  const isAdmin = isPrimaryAdmin || hasDelegatedAdmin;
  const effectiveRole = isPrimaryAdmin ? "owner" : delegatedRole === "admin" ? "owner" : delegatedRole;
  const canReadDraftProgramme =
    effectiveRole === "owner" || effectiveRole === "editor" || effectiveRole === "ops";
  const canReadOpsInquiries = effectiveRole === "owner" || effectiveRole === "ops";

  // Check delegated admin record
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || isPrimaryAdmin) {
      setHasDelegatedAdmin(false);
      setDelegatedRole(null);
      return;
    }
    const adminRef = doc(db, "admins", user.uid);
    getDoc(adminRef)
      .then((snap) => {
        setHasDelegatedAdmin(snap.exists());
        setDelegatedRole(snap.exists() ? ((snap.data() as { role?: string }).role || "owner") : null);
      })
      .catch(() => {
        setHasDelegatedAdmin(false);
        setDelegatedRole(null);
      });
  }, [authReady, isPrimaryAdmin, user]);

  // Public /config/summit listener
  useEffect(() => {
    if (!authReady) return;
    const ref = doc(db, "config", "summit");
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setConfigExists(true);
          const data = snap.data() as Partial<SummitConfigDoc>;
          setConfig({ ...DEFAULT_CONFIG, ...data });
        } else {
          setConfigExists(false);
          setConfig(DEFAULT_CONFIG);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, "config/summit"),
    );
  }, [authReady]);

  // Signed admin preview token support (?previewToken=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const token = new URLSearchParams(window.location.search).get("previewToken")?.trim();
    if (!token) return;
    let active = true;
    fetch(`/api/public/content?previewToken=${encodeURIComponent(token)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {
        preview?: {
          phase?: string;
          status?: string;
          simEarlyRemaining?: number;
          exp?: number;
        } | null;
      } | null) => {
        if (!active || !data?.preview?.phase) return;
        const p = data.preview.phase;
        if (p === "waitlist" || p === "open" || p === "live" || p === "after") {
          setPreviewInfo({
            phase: p,
            status: data.preview.status || "new",
            simEarlyRemaining: data.preview.simEarlyRemaining,
            exp: data.preview.exp,
          });
        }
      })
      .catch(() => {
        /* ignore invalid preview token */
      });
    return () => {
      active = false;
    };
  }, []);

  // Sessions listener (all for owner/editor/ops, published only for public)
  useEffect(() => {
    if (!authReady) return;
    const q = canReadDraftProgramme
      ? query(collection(db, "sessions"))
      : query(collection(db, "sessions"), where("isPublished", "==", true));
    return onSnapshot(
      q,
      (snap) => {
        if (snap.empty && !configExists) {
          setSessions(DEFAULT_SESSIONS);
          return;
        }
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SessionDoc, "id">) }))
          .sort((a, b) => a.order - b.order);
        setSessions(items.length > 0 || configExists ? items : DEFAULT_SESSIONS);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "sessions"),
    );
  }, [authReady, canReadDraftProgramme, configExists]);

  // Speakers listener
  useEffect(() => {
    if (!authReady) return;
    const q = canReadDraftProgramme
      ? query(collection(db, "speakers"))
      : query(collection(db, "speakers"), where("isPublished", "==", true));
    return onSnapshot(
      q,
      (snap) => {
        if (snap.empty && !configExists) {
          setSpeakers(DEFAULT_SPEAKERS);
          return;
        }
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SpeakerDoc, "id">) }))
          .sort((a, b) => a.order - b.order);
        setSpeakers(items.length > 0 || configExists ? items : DEFAULT_SPEAKERS);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "speakers"),
    );
  }, [authReady, canReadDraftProgramme, configExists]);

  // Participating Studios wall listener
  useEffect(() => {
    if (!authReady) return;
    const q = canReadDraftProgramme
      ? query(collection(db, "studios"))
      : query(collection(db, "studios"), where("approved", "==", true));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StudioDoc, "id">) }))
          .sort((a, b) => b.seatCount - a.seatCount);
        setStudios(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "studios"),
    );
  }, [authReady, canReadDraftProgramme]);

  // Public community stats listener (non-PII country/city counts + leaderboard)
  useEffect(() => {
    if (!authReady) return;
    const u1 = onSnapshot(
      doc(db, "publicStats", "community"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PublicCommunityStats>;
          setCommunityStats({
            totalRegistrations: Number(data.totalRegistrations || 0),
            countryCounts: data.countryCounts || {},
            cityCounts: data.cityCounts || {},
            leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
          });
        } else {
          setCommunityStats(EMPTY_COMMUNITY_STATS);
        }
      },
      () => {
        /* ignore if doc does not exist yet */
      },
    );
    const u2 = onSnapshot(
      doc(db, "publicStats", "partners"),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as { partners?: PublicPartnerItem[] };
          setPublicPartners(Array.isArray(raw.partners) ? raw.partners : []);
        } else {
          setPublicPartners([]);
        }
      },
      () => {
        /* ignore if doc does not exist yet */
      },
    );
    return () => {
      u1();
      u2();
    };
  }, [authReady]);

  // Authenticated user's own registration, referrals, and inquiries
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const regRef = doc(db, "registrations", user.uid);
    const unsubReg = onSnapshot(
      regRef,
      (snap) => {
        if (snap.exists()) {
          setRegistration(snap.data() as RegistrationDoc);
        } else {
          setRegistration(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `registrations/${user.uid}`),
    );

    const refQuery = query(collection(db, "referrals"), where("referrerUid", "==", user.uid));
    const unsubRefs = onSnapshot(
      refQuery,
      (snap) => setReferralCount(snap.size),
      (err) => handleFirestoreError(err, OperationType.LIST, "referrals"),
    );

    const inqQuery = query(collection(db, "inquiries"), where("uid", "==", user.uid));
    const unsubInq = onSnapshot(
      inqQuery,
      (snap) => {
        setMyInquiries(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryDoc, "id">) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "inquiries"),
    );

    return () => {
      unsubReg();
      unsubRefs();
      unsubInq();
    };
  }, [authReady, user]);

  // Keep caller's anonymized referral leaderboard entry synced when referralCount > 0
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !registration || referralCount <= 0) return;
    const code = registration.referralCode;
    if (!code) return;
    const currentEntry = communityStats.leaderboard.find((item) => item.code === code);
    if (currentEntry && currentEntry.referralCount === referralCount) return;

    const statsRef = doc(db, "publicStats", "community");
    runTransaction(db, async (tx) => {
      const snap = await tx.get(statsRef);
      const existing = snap.exists() ? (snap.data() as PublicCommunityStats) : EMPTY_COMMUNITY_STATS;
      const list = Array.isArray(existing.leaderboard) ? [...existing.leaderboard] : [];
      const nextEntry: LeaderboardEntry = {
        code,
        alias: formatPublicAlias(registration.displayName),
        discipline: (registration.discipline || "AEC Builder").slice(0, 48),
        country: (registration.city || "Nigeria").slice(0, 60),
        referralCount,
      };
      const idx = list.findIndex((x) => x.code === code);
      if (idx >= 0) list[idx] = nextEntry;
      else list.push(nextEntry);
      list.sort((a, b) => b.referralCount - a.referralCount);
      tx.set(statsRef, {
        totalRegistrations: Number(existing.totalRegistrations || 0),
        countryCounts: existing.countryCounts || {},
        cityCounts: existing.cityCounts || {},
        leaderboard: list.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
    }).catch(() => {
      /* ignore background leaderboard sync contention */
    });
  }, [authReady, communityStats.leaderboard, referralCount, registration, user]);

  // Tiered Vault listeners
  const status: UserStatus = registration?.status ?? "unregistered";

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const canFree =
      isAdmin || status === "free_live" || status === "paid_standard" || status === "paid_pro";
    const canStd =
      isAdmin ||
      status === "paid_standard" ||
      status === "paid_pro" ||
      (Boolean(config.freeSummitMode) && status === "free_live");
    const canPro = isAdmin || status === "paid_pro";

    const unsubs: (() => void)[] = [];
    if (canFree) {
      unsubs.push(
        onSnapshot(
          doc(db, "vault", "free"),
          (snap) => setVaultFree(snap.exists() ? (snap.data() as VaultFreeDoc) : DEFAULT_VAULT_FREE),
          (err) => handleFirestoreError(err, OperationType.GET, "vault/free"),
        ),
      );
    } else {
      setVaultFree(null);
    }

    if (canStd) {
      unsubs.push(
        onSnapshot(
          doc(db, "vault", "standard"),
          (snap) =>
            setVaultStandard(
              snap.exists() ? (snap.data() as VaultStandardDoc) : DEFAULT_VAULT_STANDARD,
            ),
          (err) => handleFirestoreError(err, OperationType.GET, "vault/standard"),
        ),
      );
    } else {
      setVaultStandard(null);
    }

    if (canPro) {
      unsubs.push(
        onSnapshot(
          doc(db, "vault", "pro"),
          (snap) => setVaultPro(snap.exists() ? (snap.data() as VaultProDoc) : DEFAULT_VAULT_PRO),
          (err) => handleFirestoreError(err, OperationType.GET, "vault/pro"),
        ),
      );
    } else {
      setVaultPro(null);
    }

    return () => unsubs.forEach((u) => u());
  }, [authReady, config.freeSummitMode, isAdmin, status, user]);

  // Admin inquiries listener for owner & ops
  useEffect(() => {
    if (!authReady || !canReadOpsInquiries) {
      setAdminInquiries([]);
      return;
    }
    return onSnapshot(
      collection(db, "inquiries"),
      (snap) =>
        setAdminInquiries(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryDoc, "id">) })),
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, "inquiries"),
    );
  }, [authReady, canReadOpsInquiries]);

  // Primary Owner CMS collection listeners
  useEffect(() => {
    if (!authReady || !isPrimaryAdmin) {
      setAdminRegistrations([]);
      setAdminRoles([]);
      return;
    }

    const u1 = onSnapshot(
      collection(db, "registrations"),
      (snap) => setAdminRegistrations(snap.docs.map((d) => d.data() as RegistrationDoc)),
      (err) => handleFirestoreError(err, OperationType.LIST, "registrations"),
    );
    const u3 = onSnapshot(
      collection(db, "admins"),
      (snap) => setAdminRoles(snap.docs.map((d) => d.data() as AdminRoleDoc)),
      (err) => handleFirestoreError(err, OperationType.LIST, "admins"),
    );

    return () => {
      u1();
      u3();
    };
  }, [authReady, isPrimaryAdmin]);

  const effectivePhase: Phase = previewInfo ? previewInfo.phase : config.phase;
  const previewMappedStatus: UserStatus | null = useMemo(() => {
    if (!previewInfo) return null;
    if (previewInfo.status === "waitlisted") return "waitlisted";
    if (previewInfo.status === "free") return "free_live";
    if (previewInfo.status === "paid") return "paid_standard";
    return "unregistered";
  }, [previewInfo]);

  const attendee = useMemo<AttendeeView>(() => {
    if (previewMappedStatus) {
      return {
        ...EMPTY_ATTENDEE,
        email: user?.email || "preview@ctrlbuild.ng",
        displayName: user?.displayName || "Preview Visitor",
        status: previewMappedStatus,
        isWaitlisted: previewMappedStatus === "waitlisted" || previewMappedStatus === "paid_standard",
        amountPaidNgn: previewMappedStatus === "paid_standard" ? (config.standardEarlyPrice ?? PRICES.standard.early) : 0,
      };
    }
    if (!user) return EMPTY_ATTENDEE;
    if (!registration) {
      return {
        ...EMPTY_ATTENDEE,
        email: user.email || "",
        displayName: user.displayName || "",
      };
    }
    return {
      email: registration.email,
      displayName: registration.displayName,
      discipline: registration.discipline,
      organization: registration.organization,
      city: registration.city,
      localCity: registration.localCity || "",
      status: registration.status,
      isWaitlisted: registration.isWaitlisted,
      amountPaidNgn: registration.amountPaidNgn,
      paymentReference: registration.paymentReference,
      referralCount,
      referralUnlocked: referralCount >= 3 || isAdmin,
      referralCode: registration.referralCode,
      referredByCode: registration.referredByCode,
      refundStatus: registration.refundStatus,
      updatesOptIn: Boolean(registration.updatesOptIn),
      partnerShareOptIn: Boolean(registration.partnerShareOptIn),
    };
  }, [config.standardEarlyPrice, isAdmin, previewMappedStatus, referralCount, registration, user]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        toast("Please use a Google account with a verified email address.", "error");
        return null;
      }
      return cred.user;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return null;
      }
      if (code === "auth/unauthorized-domain") {
        const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
        toast(
          `Sign-in blocked: add "${host}" to Firebase Authentication Authorized domains.`,
          "error",
        );
        return null;
      }
      toast("Google sign-in could not complete. Allow popups for this site and try again.", "error");
      return null;
    }
  }, [toast]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    toast("Signed out.", "info");
  }, [toast]);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const earlySeatsLeft = useCallback(
    (tier: PaidTier) =>
      tier === "standard" ? config.standardEbRemaining : config.proEbRemaining,
    [config.proEbRemaining, config.standardEbRemaining],
  );

  const regularPriceFor = useCallback(
    (tier: PaidTier) =>
      tier === "standard"
        ? (config.standardRegularPrice ?? PRICES.standard.regular)
        : (config.proRegularPrice ?? PRICES.pro.regular),
    [config.proRegularPrice, config.standardRegularPrice],
  );

  const priceFor = useCallback(
    (tier: PaidTier) => {
      if (effectivePhase === "waitlist") return null;
      const earlyBird =
        effectivePhase === "open" &&
        attendee.isWaitlisted &&
        earlySeatsLeft(tier) > 0;
      const earlyPrice =
        tier === "standard"
          ? (config.standardEarlyPrice ?? PRICES.standard.early)
          : (config.proEarlyPrice ?? PRICES.pro.early);
      const regPrice = regularPriceFor(tier);
      const amount = earlyBird ? earlyPrice : regPrice;
      const priorPaid =
        tier === "pro" && attendee.status === "paid_standard"
          ? Math.max(config.standardEarlyPrice ?? PRICES.standard.early, attendee.amountPaidNgn)
          : 0;
      const upgradeDelta = priorPaid > 0 ? Math.max(1000, amount - priorPaid) : amount;
      const referralDiscountApplied = tier === "pro" && referralCount >= 3;
      const referralDiscountedAmount = referralDiscountApplied
        ? Math.max(100, Math.round(amount * 0.75))
        : amount;
      const referralDiscountedDelta = referralDiscountApplied
        ? Math.max(100, Math.round(upgradeDelta * 0.75))
        : upgradeDelta;
      return {
        amount,
        upgradeDelta,
        earlyBird,
        referralDiscountApplied,
        referralDiscountedAmount,
        referralDiscountedDelta,
      };
    },
    [
      attendee.amountPaidNgn,
      attendee.isWaitlisted,
      attendee.status,
      config.proEarlyPrice,
      config.standardEarlyPrice,
      earlySeatsLeft,
      effectivePhase,
      referralCount,
      regularPriceFor,
    ],
  );

  const resolveReferrerUid = useCallback(
    async (uid: string): Promise<{ code: string; referrerUid: string } | null> => {
      if (!pendingRefCode || !LIMITS.referralCodePattern.test(pendingRefCode)) return null;
      try {
        const snap = await getDoc(doc(db, "referralCodes", pendingRefCode));
        if (!snap.exists()) return null;
        const data = snap.data() as { uid: string; code: string };
        if (!data.uid || data.uid === uid) return null;
        return { code: data.code, referrerUid: data.uid };
      } catch {
        return null;
      }
    },
    [pendingRefCode],
  );

  const joinWaitlist = useCallback(
    async (profile: AttendeeProfileInput): Promise<boolean> => {
      if (config.waitlistEnabled === false) {
        toast("Waitlist registration is currently paused.", "error");
        return false;
      }
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        toast("Please sign in with Google first.", "error");
        return false;
      }
      const uid = currentUser.uid;
      const cleanEmail = currentUser.email.toLowerCase();
      const displayName = profile.displayName.trim().slice(0, LIMITS.displayNameMax);
      const discipline = profile.discipline.trim().slice(0, LIMITS.disciplineMax);
      const organization = profile.organization.trim().slice(0, LIMITS.organizationMax);
      const city = profile.city.trim().slice(0, LIMITS.cityMax);
      const localCity = (profile.localCity || "").trim().slice(0, LIMITS.cityMax);
      const updatesOptIn = Boolean(profile.updatesOptIn);
      const partnerShareOptIn = Boolean(profile.partnerShareOptIn);

      try {
        const myCode = makeReferralCode(cleanEmail, uid);
        const refMatch = await resolveReferrerUid(uid);

        const wasExisting = await runTransaction(db, async (tx) => {
          const regRef = doc(db, "registrations", uid);
          const statsRef = doc(db, "publicStats", "community");
          const [existingSnap, statsSnap] = await Promise.all([tx.get(regRef), tx.get(statsRef)]);

          if (existingSnap.exists()) {
            tx.update(regRef, {
              displayName,
              discipline,
              organization,
              city,
              ...(localCity ? { localCity } : {}),
              updatesOptIn,
              partnerShareOptIn,
              updatedAt: serverTimestamp(),
            });
            return true;
          }

          tx.set(regRef, {
            uid,
            email: cleanEmail,
            displayName,
            discipline,
            organization,
            city,
            ...(localCity ? { localCity } : {}),
            status: "waitlisted",
            isWaitlisted: true,
            amountPaidNgn: 0,
            paymentReference: "",
            referralCode: myCode,
            referredByCode: refMatch ? refMatch.code : "",
            refundStatus: "none",
            updatesOptIn,
            partnerShareOptIn,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, "referralCodes", myCode), {
            code: myCode,
            uid,
            createdAt: serverTimestamp(),
          });
          if (refMatch) {
            tx.set(doc(db, "referrals", uid), {
              referredUid: uid,
              referrerUid: refMatch.referrerUid,
              code: refMatch.code,
              createdAt: serverTimestamp(),
            });
          }
          const prevStats = statsSnap.exists() ? (statsSnap.data() as PublicCommunityStats) : null;
          tx.set(statsRef, buildIncrementedStatsPayload(prevStats, city, localCity));
          return false;
        });

        if (wasExisting) {
          toast("Your profile has been updated.", "success");
          return true;
        }
        try {
          window.sessionStorage.removeItem(PENDING_REF_KEY);
          setPendingRefCode("");
        } catch {
          /* ignore */
        }
        toast("You're on the priority list. Topics unlock to you first.", "success");
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `registrations/${uid}`);
      }
    },
    [config.waitlistEnabled, resolveReferrerUid, toast],
  );

  const registerFree = useCallback(
    async (profile: AttendeeProfileInput): Promise<"ok" | "sold_out" | "error"> => {
      if (!config.freeSummitMode && config.freeRegistrationEnabled === false) {
        toast("Free live seat registration is currently paused.", "error");
        return "error";
      }
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        toast("Please sign in with Google first.", "error");
        return "error";
      }
      const uid = currentUser.uid;
      const cleanEmail = currentUser.email.toLowerCase();
      const displayName = profile.displayName.trim().slice(0, LIMITS.displayNameMax);
      const discipline = profile.discipline.trim().slice(0, LIMITS.disciplineMax);
      const organization = profile.organization.trim().slice(0, LIMITS.organizationMax);
      const city = profile.city.trim().slice(0, LIMITS.cityMax);
      const localCity = (profile.localCity || "").trim().slice(0, LIMITS.cityMax);
      const refMatch = await resolveReferrerUid(uid);

      try {
        let usedFreeSummitMode = Boolean(config.freeSummitMode);
        const result = await runTransaction(db, async (tx) => {
          const configRef = doc(db, "config", "summit");
          const regRef = doc(db, "registrations", uid);
          const statsRef = doc(db, "publicStats", "community");
          const [configSnap, regSnap, statsSnap] = await Promise.all([
            tx.get(configRef),
            tx.get(regRef),
            tx.get(statsRef),
          ]);

          const currentReg = regSnap.exists() ? (regSnap.data() as RegistrationDoc) : null;
          if (currentReg && currentReg.status !== "waitlisted") {
            return "already_registered" as const;
          }

          if (configSnap.exists()) {
            const cfg = configSnap.data() as SummitConfigDoc;
            usedFreeSummitMode = Boolean(cfg.freeSummitMode);
            if (!usedFreeSummitMode) {
              if (cfg.freeSeatsRemaining <= 0) {
                return "sold_out" as const;
              }
              tx.update(configRef, {
                freeSeatsRemaining: cfg.freeSeatsRemaining - 1,
                updatedAt: serverTimestamp(),
              });
            }
          } else if (!usedFreeSummitMode && config.freeSeatsRemaining <= 0) {
            return "sold_out" as const;
          }

          if (currentReg) {
            tx.update(regRef, {
              status: "free_live",
              displayName,
              discipline,
              organization,
              city,
              ...(localCity ? { localCity } : {}),
              updatedAt: serverTimestamp(),
            });
          } else {
            const myCode = makeReferralCode(cleanEmail, uid);
            tx.set(regRef, {
              uid,
              email: cleanEmail,
              displayName,
              discipline,
              organization,
              city,
              ...(localCity ? { localCity } : {}),
              status: "free_live",
              isWaitlisted: false,
              amountPaidNgn: 0,
              paymentReference: "",
              referralCode: myCode,
              referredByCode: refMatch ? refMatch.code : "",
              refundStatus: "none",
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, "referralCodes", myCode), {
              code: myCode,
              uid,
              createdAt: serverTimestamp(),
            });
            if (refMatch) {
              tx.set(doc(db, "referrals", uid), {
                referredUid: uid,
                referrerUid: refMatch.referrerUid,
                code: refMatch.code,
                createdAt: serverTimestamp(),
              });
            }
            const prevStats = statsSnap.exists() ? (statsSnap.data() as PublicCommunityStats) : null;
            tx.set(statsRef, buildIncrementedStatsPayload(prevStats, city, localCity));
          }
          return "ok" as const;
        });

        if (result === "sold_out") {
          toast("All free spots are taken. A Standard pass gets you into the room.", "error");
          return "sold_out";
        }
        if (result === "already_registered") {
          toast("You already hold an active seat or pass for this account.", "info");
          return "ok";
        }
        toast(
          usedFreeSummitMode
            ? "All-access free pass confirmed. Open 'My pass' anytime for room and replay links."
            : "Free seat reserved. Open 'My pass' anytime for your stream access.",
          "success",
        );
        return "ok";
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `registrations/${uid}`);
      }
    },
    [config.freeRegistrationEnabled, config.freeSeatsRemaining, config.freeSummitMode, resolveReferrerUid, toast],
  );

  const completeVerifiedPurchase = useCallback(
    async ({
      tier,
      chargeNgn,
      totalNgn,
      referralDiscountApplied,
      feeKobo,
      orderMode,
      channel,
      paidAt,
      paymentReference,
      earlyBird,
      profile,
    }: {
      tier: PaidTier;
      chargeNgn?: number;
      totalNgn: number;
      referralDiscountApplied?: boolean;
      feeKobo?: number;
      orderMode?: "live" | "sandbox";
      channel?: string;
      paidAt?: string;
      paymentReference: string;
      earlyBird: boolean;
      profile: AttendeeProfileInput;
    }): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        toast("Please sign in with Google first.", "error");
        return false;
      }
      const uid = currentUser.uid;
      const cleanEmail = currentUser.email.toLowerCase();
      const displayName = profile.displayName.trim().slice(0, LIMITS.displayNameMax);
      const discipline = profile.discipline.trim().slice(0, LIMITS.disciplineMax);
      const organization = profile.organization.trim().slice(0, LIMITS.organizationMax);
      const city = profile.city.trim().slice(0, LIMITS.cityMax);
      const localCity = (profile.localCity || "").trim().slice(0, LIMITS.cityMax);
      const updatesOptIn = Boolean(profile.updatesOptIn);
      const partnerShareOptIn = Boolean(profile.partnerShareOptIn);
      const refMatch = await resolveReferrerUid(uid);
      const nextStatus = tier === "standard" ? "paid_standard" : "paid_pro";
      const txChargeNgn = Math.max(0, Math.floor(chargeNgn ?? totalNgn));
      const cleanTotalNgn = Math.max(txChargeNgn, Math.floor(totalNgn));

      try {
        await runTransaction(db, async (tx) => {
          const configRef = doc(db, "config", "summit");
          const regRef = doc(db, "registrations", uid);
          const statsRef = doc(db, "publicStats", "community");
          const orderId = paymentReference.replace(/[^a-zA-Z0-9_.\-]/g, "_").slice(0, 128);
          const orderRef = doc(db, "orders", orderId);
          const [configSnap, regSnap, statsSnap] = await Promise.all([
            tx.get(configRef),
            tx.get(regRef),
            tx.get(statsRef),
          ]);

          const existingReg = regSnap.exists() ? (regSnap.data() as RegistrationDoc) : null;
          if (existingReg?.paymentReference === paymentReference) {
            return;
          }
          const isUpgradeOrder = tier === "pro" && existingReg?.status === "paid_standard";
          const nextCumulativePaidNgn = isUpgradeOrder
            ? Math.max(cleanTotalNgn, Number(existingReg?.amountPaidNgn || 0) + txChargeNgn)
            : cleanTotalNgn;

          if (configSnap.exists() && earlyBird) {
            const cfg = configSnap.data() as SummitConfigDoc;
            if (cfg.phase === "open") {
              if (tier === "standard" && cfg.standardEbRemaining > 0) {
                tx.update(configRef, {
                  standardEbRemaining: cfg.standardEbRemaining - 1,
                  updatedAt: serverTimestamp(),
                });
              } else if (tier === "pro" && cfg.proEbRemaining > 0) {
                tx.update(configRef, {
                  proEbRemaining: cfg.proEbRemaining - 1,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }

          if (existingReg) {
            tx.update(regRef, {
              status: nextStatus,
              isWaitlisted: true,
              amountPaidNgn: nextCumulativePaidNgn,
              paymentReference,
              displayName,
              discipline,
              organization,
              city,
              ...(localCity ? { localCity } : {}),
              ...(referralDiscountApplied ? { referralDiscountApplied: true } : {}),
              updatesOptIn,
              partnerShareOptIn,
              updatedAt: serverTimestamp(),
            });
          } else {
            const myCode = makeReferralCode(cleanEmail, uid);
            tx.set(regRef, {
              uid,
              email: cleanEmail,
              displayName,
              discipline,
              organization,
              city,
              ...(localCity ? { localCity } : {}),
              ...(referralDiscountApplied ? { referralDiscountApplied: true } : {}),
              status: nextStatus,
              isWaitlisted: true,
              amountPaidNgn: nextCumulativePaidNgn,
              paymentReference,
              referralCode: myCode,
              referredByCode: refMatch ? refMatch.code : "",
              refundStatus: "none",
              updatesOptIn,
              partnerShareOptIn,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, "referralCodes", myCode), {
              code: myCode,
              uid,
              createdAt: serverTimestamp(),
            });
            if (refMatch) {
              tx.set(doc(db, "referrals", uid), {
                referredUid: uid,
                referrerUid: refMatch.referrerUid,
                code: refMatch.code,
                createdAt: serverTimestamp(),
              });
            }
            const prevStats = statsSnap.exists() ? (statsSnap.data() as PublicCommunityStats) : null;
            tx.set(statsRef, buildIncrementedStatsPayload(prevStats, city, localCity));
          }

          const safeFeeKobo =
            typeof feeKobo === "number" && Number.isFinite(feeKobo) && feeKobo >= 0
              ? Math.min(10000000, Math.round(feeKobo))
              : undefined;
          tx.set(orderRef, {
            reference: paymentReference.slice(0, 128),
            uid,
            email: cleanEmail,
            tier,
            priceType: isUpgradeOrder ? "upgrade" : earlyBird ? "early" : "regular",
            amountNgn: txChargeNgn,
            ...(referralDiscountApplied ? { referralDiscountApplied: true } : {}),
            status: "paid",
            confirmationSource: "return_page",
            ...(safeFeeKobo !== undefined ? { feeKobo: safeFeeKobo } : {}),
            ...(orderMode ? { mode: orderMode } : {}),
            ...(channel ? { channel: channel.slice(0, 40) } : {}),
            ...(paidAt ? { paidAt: paidAt.slice(0, 64) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `registrations/${uid}`);
      }
    },
    [resolveReferrerUid, toast],
  );

  const completeVerifiedBulkPurchase = useCallback(
    async ({
      tier,
      quantity,
      studioName,
      studioCountry,
      studioCity,
      studioLogoUrl,
      chargeNgn,
      totalNgn,
      feeKobo,
      orderMode,
      channel,
      paidAt,
      paymentReference,
      earlyBird,
      profile,
    }: {
      tier: PaidTier;
      quantity: number;
      studioName: string;
      studioCountry: string;
      studioCity: string;
      studioLogoUrl?: string;
      chargeNgn?: number;
      totalNgn: number;
      feeKobo?: number;
      orderMode?: "live" | "sandbox";
      channel?: string;
      paidAt?: string;
      paymentReference: string;
      earlyBird: boolean;
      profile: AttendeeProfileInput;
    }): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        toast("Please sign in with Google first.", "error");
        return false;
      }
      const uid = currentUser.uid;
      const cleanEmail = currentUser.email.toLowerCase();
      const seatCount = Math.max(3, Math.min(10, Math.floor(quantity)));
      const cleanStudioName = studioName.trim().slice(0, 140);
      const cleanCountry = (studioCountry || profile.city || "Nigeria").trim().slice(0, 80);
      const cleanLocalCity = (studioCity || profile.localCity || cleanCountry).trim().slice(0, 80);
      const rawLogo = (studioLogoUrl || "").trim();
      const cleanLogoUrl = /^https:\/\/.+/i.test(rawLogo) ? rawLogo.slice(0, 500) : "";
      const displayName = profile.displayName.trim().slice(0, LIMITS.displayNameMax) || cleanStudioName;
      const discipline = profile.discipline.trim().slice(0, LIMITS.disciplineMax);
      const organization = cleanStudioName.slice(0, LIMITS.organizationMax);
      const updatesOptIn = Boolean(profile.updatesOptIn);
      const partnerShareOptIn = Boolean(profile.partnerShareOptIn);
      const refMatch = await resolveReferrerUid(uid);
      const purchasedStatus = tier === "standard" ? "paid_standard" : "paid_pro";
      const txChargeNgn = Math.max(0, Math.floor(chargeNgn ?? totalNgn));
      const cleanTotalNgn = Math.max(txChargeNgn, Math.floor(totalNgn));

      try {
        await runTransaction(db, async (tx) => {
          const configRef = doc(db, "config", "summit");
          const regRef = doc(db, "registrations", uid);
          const statsRef = doc(db, "publicStats", "community");
          const orderId = paymentReference.replace(/[^a-zA-Z0-9_.\-]/g, "_").slice(0, 128);
          const orderRef = doc(db, "orders", orderId);
          const studioRef = doc(db, "studios", orderId);
          const inqId = `inq_bulk_${orderId}`.slice(0, 128);
          const inqRef = doc(db, "inquiries", inqId);

          const [configSnap, regSnap, orderSnap, statsSnap] = await Promise.all([
            tx.get(configRef),
            tx.get(regRef),
            tx.get(orderRef),
            tx.get(statsRef),
          ]);

          if (orderSnap.exists()) return;

          const existingReg = regSnap.exists() ? (regSnap.data() as RegistrationDoc) : null;
          const nextStatus =
            existingReg?.status === "paid_pro" ? "paid_pro" : purchasedStatus;
          const nextCumulativePaidNgn = existingReg
            ? Math.max(cleanTotalNgn, Number(existingReg.amountPaidNgn || 0) + txChargeNgn)
            : cleanTotalNgn;

          if (configSnap.exists() && earlyBird) {
            const cfg = configSnap.data() as SummitConfigDoc;
            if (cfg.phase === "open") {
              if (tier === "standard" && cfg.standardEbRemaining > 0) {
                const dec = Math.min(seatCount, cfg.standardEbRemaining);
                tx.update(configRef, {
                  standardEbRemaining: cfg.standardEbRemaining - dec,
                  updatedAt: serverTimestamp(),
                });
              } else if (tier === "pro" && cfg.proEbRemaining > 0) {
                const dec = Math.min(seatCount, cfg.proEbRemaining);
                tx.update(configRef, {
                  proEbRemaining: cfg.proEbRemaining - dec,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }

          if (existingReg) {
            tx.update(regRef, {
              status: nextStatus,
              isWaitlisted: true,
              amountPaidNgn: nextCumulativePaidNgn,
              paymentReference,
              displayName,
              discipline,
              organization,
              city: cleanCountry,
              localCity: cleanLocalCity,
              updatesOptIn,
              partnerShareOptIn,
              updatedAt: serverTimestamp(),
            });
          } else {
            const myCode = makeReferralCode(cleanEmail, uid);
            tx.set(regRef, {
              uid,
              email: cleanEmail,
              displayName,
              discipline,
              organization,
              city: cleanCountry,
              localCity: cleanLocalCity,
              status: nextStatus,
              isWaitlisted: true,
              amountPaidNgn: nextCumulativePaidNgn,
              paymentReference,
              referralCode: myCode,
              referredByCode: refMatch ? refMatch.code : "",
              refundStatus: "none",
              updatesOptIn,
              partnerShareOptIn,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, "referralCodes", myCode), {
              code: myCode,
              uid,
              createdAt: serverTimestamp(),
            });
            if (refMatch) {
              tx.set(doc(db, "referrals", uid), {
                referredUid: uid,
                referrerUid: refMatch.referrerUid,
                code: refMatch.code,
                createdAt: serverTimestamp(),
              });
            }
            const prevStats = statsSnap.exists() ? (statsSnap.data() as PublicCommunityStats) : null;
            tx.set(statsRef, buildIncrementedStatsPayload(prevStats, cleanCountry, cleanLocalCity));
          }

          const safeFeeKobo =
            typeof feeKobo === "number" && Number.isFinite(feeKobo) && feeKobo >= 0
              ? Math.min(10000000, Math.round(feeKobo))
              : undefined;
          tx.set(orderRef, {
            reference: paymentReference.slice(0, 128),
            uid,
            email: cleanEmail,
            tier,
            priceType: "bulk",
            amountNgn: txChargeNgn,
            seatCount,
            studioName: cleanStudioName,
            studioCountry: cleanCountry,
            studioCity: cleanLocalCity,
            status: "paid",
            confirmationSource: "return_page",
            ...(safeFeeKobo !== undefined ? { feeKobo: safeFeeKobo } : {}),
            ...(orderMode ? { mode: orderMode } : {}),
            ...(channel ? { channel: channel.slice(0, 40) } : {}),
            ...(paidAt ? { paidAt: paidAt.slice(0, 64) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.set(studioRef, {
            name: cleanStudioName.slice(0, 120),
            canonicalKey: makeCanonicalStudioKey(cleanStudioName),
            city: cleanLocalCity,
            country: cleanCountry,
            seatCount,
            approved: true,
            status: "approved",
            ...(cleanLogoUrl ? { logoUrl: cleanLogoUrl } : {}),
            buyerUid: uid,
            orderReference: paymentReference.slice(0, 128),
            updatedAt: serverTimestamp(),
          });

          tx.set(inqRef, {
            uid,
            email: cleanEmail,
            kind: "studio",
            name: displayName,
            organization: cleanStudioName,
            country: cleanCountry,
            seatCount,
            message: `Studio bulk checkout (${seatCount} ${tier} passes, Ref: ${paymentReference})`,
            status: "new",
            adminNote: "",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${paymentReference}`);
      }
    },
    [resolveReferrerUid, toast],
  );

  const requestRefund = useCallback(async (): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return false;
    try {
      await updateDoc(doc(db, "registrations", currentUser.uid), {
        refundStatus: "requested",
        updatedAt: serverTimestamp(),
      });
      toast("Refund request logged. The organizer team will review and process it.", "success");
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${currentUser.uid}`);
    }
  }, [toast]);

  const subscribeNextEdition = useCallback(
    async (rawEmail: string): Promise<boolean> => {
      const cleanEmail = rawEmail.trim().toLowerCase();
      if (!LIMITS.emailPattern.test(cleanEmail)) {
        toast("Enter a valid email address.", "error");
        return false;
      }
      const docId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      try {
        await setDoc(doc(db, "nextEdition", docId), {
          email: cleanEmail,
          createdAt: serverTimestamp(),
        });
        toast("You're on the list for the next edition.", "success");
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `nextEdition/${docId}`);
      }
    },
    [toast],
  );

  const submitInquiry = useCallback(
    async (input: {
      kind: InquiryKind;
      name: string;
      organization: string;
      country: string;
      seatCount: number;
      message: string;
    }): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        toast("Sign in with Google to submit your application.", "error");
        return false;
      }
      const id = `inq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      try {
        await setDoc(doc(db, "inquiries", id), {
          uid: currentUser.uid,
          email: currentUser.email.toLowerCase(),
          kind: input.kind,
          name: input.name.trim().slice(0, LIMITS.displayNameMax),
          organization: input.organization.trim().slice(0, LIMITS.inquiryOrgMax),
          country: input.country.trim().slice(0, LIMITS.cityMax),
          seatCount: Math.max(0, Math.min(500, Math.floor(input.seatCount))),
          message: input.message.trim().slice(0, LIMITS.messageMax),
          status: "new",
          adminNote: "",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        toast("Application received. Track its status anytime in 'My pass'.", "success");
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `inquiries/${id}`);
      }
    },
    [toast],
  );

  // --- Admin CMS Operations ---
  const seedCmsDefaults = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "config", "summit"), {
        ...DEFAULT_CONFIG,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, "vault", "free"), {
        ...DEFAULT_VAULT_FREE,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, "vault", "standard"), {
        ...DEFAULT_VAULT_STANDARD,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, "vault", "pro"), {
        ...DEFAULT_VAULT_PRO,
        updatedAt: serverTimestamp(),
      });
      for (const s of DEFAULT_SESSIONS) {
        const { id, ...rest } = s;
        batch.set(doc(db, "sessions", id), { ...rest, updatedAt: serverTimestamp() });
      }
      for (const sp of DEFAULT_SPEAKERS) {
        const { id, ...rest } = sp;
        batch.set(doc(db, "speakers", id), { ...rest, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      toast("CMS initialized in Firestore.", "success");
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "config/summit");
    }
  }, [isAdmin, toast]);

  const updateConfig = useCallback(
    async (patch: Partial<SummitConfigDoc>) => {
      if (!isAdmin) return;
      try {
        const next: SummitConfigDoc = { ...config, ...patch };
        await setDoc(doc(db, "config", "summit"), {
          ...next,
          updatedAt: serverTimestamp(),
        });
        toast("Summit configuration saved.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, "config/summit");
      }
    },
    [config, isAdmin, toast],
  );

  const saveVaultFree = useCallback(
    async (data: VaultFreeDoc) => {
      if (!isAdmin) return;
      try {
        await setDoc(doc(db, "vault", "free"), { ...data, updatedAt: serverTimestamp() });
        toast("Free stream link saved.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, "vault/free");
      }
    },
    [isAdmin, toast],
  );

  const saveVaultStandard = useCallback(
    async (data: VaultStandardDoc) => {
      if (!isAdmin) return;
      try {
        await setDoc(doc(db, "vault", "standard"), { ...data, updatedAt: serverTimestamp() });
        toast("Standard vault links saved.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, "vault/standard");
      }
    },
    [isAdmin, toast],
  );

  const saveVaultPro = useCallback(
    async (data: VaultProDoc) => {
      if (!isAdmin) return;
      try {
        await setDoc(doc(db, "vault", "pro"), { ...data, updatedAt: serverTimestamp() });
        toast("Pro vault links saved.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, "vault/pro");
      }
    },
    [isAdmin, toast],
  );

  const saveSession = useCallback(
    async (session: SessionDoc) => {
      if (!isAdmin) return;
      const { id, ...rest } = session;
      const payload: Record<string, unknown> = {
        n: rest.n,
        title: rest.title,
        body: rest.body,
        stack: rest.stack,
        isPublished: rest.isPublished,
        order: rest.order,
        updatedAt: serverTimestamp(),
      };
      if (rest.partner && rest.partner.trim()) {
        payload.partner = rest.partner.trim();
      }
      if (rest.day === "Day 1" || rest.day === "Day 2") {
        payload.day = rest.day;
      }
      if (rest.startTimeWat && rest.startTimeWat.trim()) {
        payload.startTimeWat = rest.startTimeWat.trim().slice(0, 16);
      }
      if (rest.endTimeWat && rest.endTimeWat.trim()) {
        payload.endTimeWat = rest.endTimeWat.trim().slice(0, 16);
      }
      if (rest.africanAngle && rest.africanAngle.trim()) {
        payload.africanAngle = rest.africanAngle.trim().slice(0, 600);
      }
      if (rest.walkthroughNote && rest.walkthroughNote.trim()) {
        payload.walkthroughNote = rest.walkthroughNote.trim().slice(0, 200);
      }
      if (rest.backupTopic && rest.backupTopic.trim()) {
        payload.backupTopic = rest.backupTopic.trim().slice(0, 200);
      }
      if (rest.moderatorName && rest.moderatorName.trim()) {
        payload.moderatorName = rest.moderatorName.trim().slice(0, 120);
      }
      try {
        await setDoc(doc(db, "sessions", id), payload);
        toast(`Session ${rest.n} saved.`, "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `sessions/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, "sessions", id));
        toast("Session deleted.", "info");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `sessions/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const saveSpeaker = useCallback(
    async (speaker: SpeakerDoc) => {
      if (!isAdmin) return;
      const { id, ...rest } = speaker;
      const payload: Record<string, unknown> = {
        session: rest.session,
        focus: rest.focus,
        name: rest.name,
        role: rest.role,
        firm: rest.firm,
        location: rest.location,
        bio: rest.bio,
        photoUrl: rest.photoUrl,
        isPublished: rest.isPublished,
        order: rest.order,
        updatedAt: serverTimestamp(),
      };
      if (rest.status) payload.status = rest.status;
      if (typeof rest.isReserve === "boolean") payload.isReserve = rest.isReserve;
      if (rest.checklist) payload.checklist = rest.checklist;
      try {
        await setDoc(doc(db, "speakers", id), payload);
        toast(`Speaker ${rest.name} saved.`, "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `speakers/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const deleteSpeaker = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, "speakers", id));
        toast("Speaker deleted.", "info");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `speakers/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const saveStudio = useCallback(
    async (studio: StudioDoc) => {
      if (!isAdmin) return;
      const { id, ...rest } = studio;
      try {
        await setDoc(doc(db, "studios", id), {
          ...rest,
          updatedAt: serverTimestamp(),
        });
        toast(`Studio ${rest.name} saved.`, "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `studios/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const deleteStudio = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, "studios", id));
        toast("Studio removed.", "info");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `studios/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const updateRegistrationAdmin = useCallback(
    async (
      uid: string,
      patch: Partial<Pick<RegistrationDoc, "status" | "refundStatus" | "isWaitlisted" | "amountPaidNgn">>,
    ) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, "registrations", uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        toast("Attendee record updated.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${uid}`);
      }
    },
    [isAdmin, toast],
  );

  const updateInquiryAdmin = useCallback(
    async (
      id: string,
      nextStatus: InquiryStatus,
      adminNote: string,
      alsoPublishStudio?: StudioDoc,
    ) => {
      if (!isAdmin) return;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, "inquiries", id), {
          status: nextStatus,
          adminNote: adminNote.slice(0, 400),
          updatedAt: serverTimestamp(),
        });
        if (alsoPublishStudio) {
          const { id: studioId, ...rest } = alsoPublishStudio;
          batch.set(doc(db, "studios", studioId), {
            ...rest,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        toast("Application updated.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `inquiries/${id}`);
      }
    },
    [isAdmin, toast],
  );

  const addAdminRole = useCallback(
    async (targetUid: string, targetEmail: string) => {
      if (!isAdmin || !auth.currentUser) return;
      const cleanUid = targetUid.trim();
      const cleanEmail = targetEmail.trim().toLowerCase();
      try {
        await setDoc(doc(db, "admins", cleanUid), {
          uid: cleanUid,
          email: cleanEmail,
          role: "admin",
          addedBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        toast(`Admin role granted to ${cleanEmail}.`, "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
      }
    },
    [isAdmin, toast],
  );

  const removeAdminRole = useCallback(
    async (targetUid: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, "admins", targetUid));
        toast("Admin role revoked.", "info");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
      }
    },
    [isAdmin, toast],
  );

  const parsedDates = useMemo(
    () => parseSummitDateRange(config.summitDate, config.buildDayDate),
    [config.summitDate, config.buildDayDate],
  );

  const value = useMemo<Store>(
    () => ({
      authReady,
      user,
      isAdmin,
      isPrimaryAdmin,
      configExists,
      previewInfo,
      phase: effectivePhase,
      topicsReleased: config.topicsReleased,
      speakersReleased: config.speakersReleased,
      freeSeatsRemaining: config.freeSeatsRemaining,
      standardEbRemaining: config.standardEbRemaining,
      proEbRemaining: config.proEbRemaining,
      buildDayDate: config.buildDayDate,
      summitDate: config.summitDate,
      dateLine: formatSummitDateLine(config.buildDayDate, config.summitDate),
      day1DateLabel: parsedDates.day1Label,
      day2DateLabel: parsedDates.day2Label,
      summitYear: parsedDates.year,
      refundCutoff: config.refundCutoff,
      contactEmail: config.contactEmail,
      liveSessionN: config.liveSessionN || "01",
      liveBreakTime: config.liveBreakTime || "13:30 WAT",
      totalSeats:
        previewInfo && typeof previewInfo.simEarlyRemaining === "number"
          ? previewInfo.simEarlyRemaining
          : config.freeSeatsRemaining + config.standardEbRemaining + config.proEbRemaining,
      configFlags: {
        maintenance: Boolean(config.maintenance),
        maintenanceKeepAccess: config.maintenanceKeepAccess !== false,
        freeSummitMode: Boolean(config.freeSummitMode),
        paymentsEnabled: !Boolean(config.freeSummitMode) && config.paymentsEnabled !== false,
        freeRegistrationEnabled: Boolean(config.freeSummitMode) || config.freeRegistrationEnabled !== false,
        waitlistEnabled: config.waitlistEnabled !== false,
        showSponsorForm: config.showSponsorForm !== false,
        showCommunityPulse: config.showCommunityPulse !== false,
      },
      seatCaps: {
        free: config.freeCap ?? SEAT_CAPS.free,
        standard: config.standardCap ?? SEAT_CAPS.standard,
        pro: config.proCap ?? SEAT_CAPS.pro,
      },
      regularPriceFor,
      attendee,
      communityStats,
      sessions,
      speakers,
      studios,
      publicPartners,
      vaultFree,
      vaultStandard,
      vaultPro,
      myInquiries,
      adminRegistrations,
      adminInquiries,
      adminRoles,
      pendingRefCode,
      priceFor,
      earlySeatsLeft,
      signInWithGoogle,
      signOutUser,
      getIdToken,
      joinWaitlist,
      registerFree,
      completeVerifiedPurchase,
      completeVerifiedBulkPurchase,
      requestRefund,
      subscribeNextEdition,
      submitInquiry,
      seedCmsDefaults,
      updateConfig,
      saveVaultFree,
      saveVaultStandard,
      saveVaultPro,
      saveSession,
      deleteSession,
      saveSpeaker,
      deleteSpeaker,
      saveStudio,
      deleteStudio,
      updateRegistrationAdmin,
      updateInquiryAdmin,
      addAdminRole,
      removeAdminRole,
      toast,
      toasts,
      dismissToast,
    }),
    [
      addAdminRole,
      adminInquiries,
      adminRegistrations,
      adminRoles,
      attendee,
      authReady,
      communityStats,
      completeVerifiedBulkPurchase,
      completeVerifiedPurchase,
      config,
      configExists,
      deleteSession,
      deleteSpeaker,
      deleteStudio,
      dismissToast,
      earlySeatsLeft,
      effectivePhase,
      getIdToken,
      isAdmin,
      isPrimaryAdmin,
      joinWaitlist,
      myInquiries,
      pendingRefCode,
      previewInfo,
      priceFor,
      publicPartners,
      registerFree,
      regularPriceFor,
      removeAdminRole,
      requestRefund,
      saveSession,
      saveSpeaker,
      saveStudio,
      saveVaultFree,
      saveVaultPro,
      saveVaultStandard,
      seedCmsDefaults,
      sessions,
      signInWithGoogle,
      signOutUser,
      speakers,
      studios,
      submitInquiry,
      toast,
      toasts,
      updateConfig,
      updateInquiryAdmin,
      updateRegistrationAdmin,
      user,
      vaultFree,
      vaultPro,
      vaultStandard,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useSummit(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useSummit must be used inside SummitProvider");
  return store;
}
