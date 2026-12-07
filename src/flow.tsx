import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { InquiryKind, PaidTier } from "./config";
import type { Cta } from "./lib/cta";

export type DialogState =
  | { kind: "waitlist" }
  | { kind: "free" }
  | { kind: "checkout"; tier: PaidTier }
  | { kind: "studio_checkout" }
  | { kind: "lookup" }
  | { kind: "inquiry"; inquiryKind: InquiryKind }
  | { kind: "session"; sessionId: string }
  | { kind: "speaker"; speakerId: string }
  | { kind: "legal"; doc: "privacy" | "terms" }
  | null;

interface Flow {
  dialog: DialogState;
  adminOpen: boolean;
  open: (dialog: NonNullable<DialogState>) => void;
  close: () => void;
  openAdmin: () => void;
  closeAdmin: () => void;
  run: (cta: Cta) => void;
}

const FlowContext = createContext<Flow | null>(null);

export function FlowProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const [adminOpen, setAdminOpen] = useState(false);

  const open = useCallback((next: NonNullable<DialogState>) => {
    setDialog(next);
  }, []);

  const close = useCallback(() => setDialog(null), []);
  const openAdmin = useCallback(() => {
    setDialog(null);
    setAdminOpen(true);
  }, []);
  const closeAdmin = useCallback(() => setAdminOpen(false), []);

  const run = useCallback(
    (cta: Cta) => {
      switch (cta.kind) {
        case "waitlist":
          open({ kind: "waitlist" });
          break;
        case "checkout":
          open({ kind: "checkout", tier: (cta.tier ?? "standard") as PaidTier });
          break;
        case "passes":
          document
            .getElementById("passes")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
          break;
        case "vault": {
          const vaultEl = document.getElementById("vault");
          if (vaultEl) {
            vaultEl.scrollIntoView({ behavior: "smooth", block: "start" });
          } else {
            open({ kind: "lookup" });
          }
          break;
        }
        case "stream":
        case "room":
        case "portal":
        case "calendar":
          open({ kind: "lookup" });
          break;
      }
    },
    [open],
  );

  const value = useMemo<Flow>(
    () => ({ dialog, adminOpen, open, close, openAdmin, closeAdmin, run }),
    [adminOpen, close, closeAdmin, dialog, open, openAdmin, run],
  );

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): Flow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error("useFlow must be used inside FlowProvider");
  return flow;
}
