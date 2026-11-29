import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { PaidTier } from "./config";
import type { Cta } from "./lib/cta";
import { useSummit } from "./store";

export type DialogState =
  | { kind: "waitlist" }
  | { kind: "free" }
  | { kind: "checkout"; tier: PaidTier }
  | { kind: "lookup" }
  | null;

interface Flow {
  dialog: DialogState;
  open: (dialog: NonNullable<DialogState>) => void;
  close: () => void;
  run: (cta: Cta) => void;
}

const FlowContext = createContext<Flow | null>(null);

export function FlowProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const { toast } = useSummit();

  const open = useCallback((next: NonNullable<DialogState>) => {
    setDialog(next);
  }, []);

  const close = useCallback(() => setDialog(null), []);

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
        case "stream":
          toast(
            "The YouTube stream link goes to every free registrant before we go live.",
            "info",
          );
          break;
        case "room":
          toast(
            "Your Zoom room link is in your confirmation email. Doors open 15 minutes early.",
            "info",
          );
          break;
        case "vault":
          toast(
            "The vault holds every replay, the workshop and the downloadable packs for paid passes.",
            "info",
          );
          break;
      }
    },
    [open, toast],
  );

  const value = useMemo<Flow>(
    () => ({ dialog, open, close, run }),
    [close, dialog, open, run],
  );

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): Flow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error("useFlow must be used inside FlowProvider");
  return flow;
}
