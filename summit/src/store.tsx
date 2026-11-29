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
  PRICES,
  SEAT_CAPS,
  type PaidTier,
  type Phase,
  type UserStatus,
} from "./config";

const STORAGE_KEY = "ctrlbuild.summit.doc6.v2";

export interface Attendee {
  email: string;
  status: UserStatus;
  isWaitlisted: boolean;
  referralCount: number;
  referralCode: string;
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error" | "success";
}

interface State {
  phase: Phase;
  topicsReleased: boolean;
  speakersReleased: boolean;
  freeSeatsRemaining: number;
  standardEbRemaining: number;
  proEbRemaining: number;
  attendee: Attendee;
  paidEmails: Record<string, PaidTier>;
}

const EMPTY_ATTENDEE: Attendee = {
  email: "",
  status: "unregistered",
  isWaitlisted: false,
  referralCount: 0,
  referralCode: "",
};

const INITIAL_STATE: State = {
  phase: "waitlist",
  topicsReleased: false,
  speakersReleased: false,
  freeSeatsRemaining: SEAT_CAPS.free,
  standardEbRemaining: SEAT_CAPS.standard,
  proEbRemaining: SEAT_CAPS.pro,
  attendee: EMPTY_ATTENDEE,
  paidEmails: {},
};

function makeReferralCode(email: string): string {
  let hash = 0;
  for (let i = 0; i < email.length; i += 1) {
    hash = (hash * 31 + email.charCodeAt(i)) % 100000;
  }
  const stem = email.split("@")[0]?.replace(/[^a-z0-9]/gi, "").slice(0, 5).toUpperCase();
  return `${stem || "CTRL"}${String(hash).padStart(4, "0").slice(-4)}`;
}

function readState(): State {
  if (typeof window === "undefined") return INITIAL_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<State>;
    return {
      ...INITIAL_STATE,
      ...parsed,
      attendee: { ...EMPTY_ATTENDEE, ...(parsed.attendee ?? {}) },
      paidEmails: parsed.paidEmails ?? {},
    };
  } catch {
    return INITIAL_STATE;
  }
}

export interface Store extends State {
  totalSeats: number;
  priceFor: (tier: PaidTier) => { amount: number; earlyBird: boolean } | null;
  earlySeatsLeft: (tier: PaidTier) => number;
  setPhase: (phase: Phase) => void;
  setTopicsReleased: (value: boolean) => void;
  setSpeakersReleased: (value: boolean) => void;
  setSeats: (patch: { free?: number; standardEb?: number; proEb?: number }) => void;
  joinWaitlist: (email: string) => void;
  registerFree: (email: string) => "ok" | "sold_out";
  purchase: (email: string, tier: PaidTier) => { amount: number; earlyBird: boolean };
  findPass: (email: string) => PaidTier | null;
  claimPass: (email: string) => PaidTier | null;
  addReferral: () => void;
  reset: () => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
}

const StoreContext = createContext<Store | null>(null);

export function SummitProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(readState);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToastId = useRef(1);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage can be unavailable; the demo still works in memory */
    }
  }, [state]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    (text: string, tone: Toast["tone"] = "info") => {
      const id = nextToastId.current;
      nextToastId.current += 1;
      setToasts((current) => [...current.slice(-2), { id, text, tone }]);
      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== id));
      }, 6000);
      timers.current.push(timer);
    },
    [],
  );

  const earlySeatsLeft = useCallback(
    (tier: PaidTier) =>
      tier === "standard" ? state.standardEbRemaining : state.proEbRemaining,
    [state.proEbRemaining, state.standardEbRemaining],
  );

  const priceFor = useCallback(
    (tier: PaidTier) => {
      if (state.phase === "waitlist") return null;
      const earlyBird =
        state.phase === "open" &&
        state.attendee.isWaitlisted &&
        earlySeatsLeft(tier) > 0;
      return earlyBird
        ? { amount: PRICES[tier].early, earlyBird: true }
        : { amount: PRICES[tier].regular, earlyBird: false };
    },
    [earlySeatsLeft, state.attendee.isWaitlisted, state.phase],
  );

  const joinWaitlist = useCallback(
    (email: string) => {
      const clean = email.trim().toLowerCase();
      setState((current) => ({
        ...current,
        attendee: {
          ...current.attendee,
          email: clean,
          status: "waitlisted",
          isWaitlisted: true,
          referralCode: current.attendee.referralCode || makeReferralCode(clean),
        },
      }));
      toast("You're on the priority list. Topics unlock to you first.", "success");
    },
    [toast],
  );

  const registerFree = useCallback(
    (email: string): "ok" | "sold_out" => {
      const clean = email.trim().toLowerCase();
      if (state.freeSeatsRemaining <= 0) {
        toast("All 100 free spots are taken. A Standard pass gets you into the room.", "error");
        return "sold_out";
      }
      setState((current) => ({
        ...current,
        freeSeatsRemaining: Math.max(0, current.freeSeatsRemaining - 1),
        attendee: {
          ...current.attendee,
          email: clean,
          status: "free_live",
          referralCode: current.attendee.referralCode || makeReferralCode(clean),
        },
      }));
      toast("Free seat reserved. The YouTube link arrives before we go live.", "success");
      return "ok";
    },
    [state.freeSeatsRemaining, toast],
  );

  const purchase = useCallback(
    (email: string, tier: PaidTier) => {
      const clean = email.trim().toLowerCase();
      const earlyBird =
        state.phase === "open" &&
        state.attendee.isWaitlisted &&
        earlySeatsLeft(tier) > 0;
      const amount = earlyBird ? PRICES[tier].early : PRICES[tier].regular;
      setState((current) => ({
        ...current,
        standardEbRemaining:
          tier === "standard" && earlyBird
            ? Math.max(0, current.standardEbRemaining - 1)
            : current.standardEbRemaining,
        proEbRemaining:
          tier === "pro" && earlyBird
            ? Math.max(0, current.proEbRemaining - 1)
            : current.proEbRemaining,
        attendee: {
          ...current.attendee,
          email: clean,
          isWaitlisted: true,
          status: tier === "standard" ? "paid_standard" : "paid_pro",
          referralCode: current.attendee.referralCode || makeReferralCode(clean),
        },
        paidEmails: { ...current.paidEmails, [clean]: tier },
      }));
      return { amount, earlyBird };
    },
    [earlySeatsLeft, state.attendee.isWaitlisted, state.phase],
  );

  const findPass = useCallback(
    (email: string) => state.paidEmails[email.trim().toLowerCase()] ?? null,
    [state.paidEmails],
  );

  const claimPass = useCallback(
    (email: string): PaidTier | null => {
      const clean = email.trim().toLowerCase();
      const tier = state.paidEmails[clean];
      if (!tier) return null;
      setState((current) => ({
        ...current,
        attendee: {
          ...current.attendee,
          email: clean,
          isWaitlisted: true,
          status: tier === "standard" ? "paid_standard" : "paid_pro",
          referralCode: current.attendee.referralCode || makeReferralCode(clean),
        },
      }));
      return tier;
    },
    [state.paidEmails],
  );

  const addReferral = useCallback(() => {
    setState((current) => ({
      ...current,
      attendee: {
        ...current.attendee,
        referralCount: current.attendee.referralCount + 1,
      },
    }));
  }, []);

  const setPhase = useCallback((phase: Phase) => {
    setState((current) => ({ ...current, phase }));
  }, []);

  const setTopicsReleased = useCallback((topicsReleased: boolean) => {
    setState((current) => ({ ...current, topicsReleased }));
  }, []);

  const setSpeakersReleased = useCallback((speakersReleased: boolean) => {
    setState((current) => ({ ...current, speakersReleased }));
  }, []);

  const setSeats = useCallback(
    (patch: { free?: number; standardEb?: number; proEb?: number }) => {
      setState((current) => ({
        ...current,
        freeSeatsRemaining:
          patch.free ?? current.freeSeatsRemaining,
        standardEbRemaining:
          patch.standardEb ?? current.standardEbRemaining,
        proEbRemaining: patch.proEb ?? current.proEbRemaining,
      }));
    },
    [],
  );

  const reset = useCallback(() => {
    setState(INITIAL_STATE);
    toast("Demo state reset to Phase 01.", "info");
  }, [toast]);

  const value = useMemo<Store>(
    () => ({
      ...state,
      totalSeats:
        state.freeSeatsRemaining +
        state.standardEbRemaining +
        state.proEbRemaining,
      priceFor,
      earlySeatsLeft,
      setPhase,
      setTopicsReleased,
      setSpeakersReleased,
      setSeats,
      joinWaitlist,
      registerFree,
      purchase,
      findPass,
      claimPass,
      addReferral,
      reset,
      toast,
      toasts,
      dismissToast,
    }),
    [
      addReferral,
      dismissToast,
      claimPass,
      earlySeatsLeft,
      findPass,
      joinWaitlist,
      priceFor,
      purchase,
      registerFree,
      reset,
      setPhase,
      setSeats,
      setSpeakersReleased,
      setTopicsReleased,
      state,
      toast,
      toasts,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useSummit(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useSummit must be used inside SummitProvider");
  return store;
}
