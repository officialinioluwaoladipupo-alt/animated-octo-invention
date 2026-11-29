import { Component, useEffect, useRef, type ReactNode } from "react";
import { PRICES, tierName, type PaidTier } from "./config";
import { FlowProvider } from "./flow";
import { SummitProvider, useSummit } from "./store";
import { AdminCms } from "./components/AdminCms";
import { Faq } from "./components/Faq";
import { FlowDialog } from "./components/FlowDialog";
import { CookieNotice, Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Partners } from "./components/Partners";
import { Passes } from "./components/Passes";
import { Programme } from "./components/Programme";
import { ProgrammeShowcase } from "./components/ProgrammeShowcase";
import { Speakers } from "./components/Speakers";
import { Thesis } from "./components/Thesis";
import { Toasts } from "./components/Toasts";
import { VaultSection } from "./components/VaultSection";
import { Button } from "./components/ui";

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    let displayMessage = "Something went wrong while syncing summit data.";
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string };
      if (parsed.error) displayMessage = parsed.error;
    } catch {
      /* ignore non-JSON errors */
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6">
        <div className="max-w-[460px] border border-[#383838] bg-white p-6">
          <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">Session notice</p>
          <h1 className="mt-2 font-jost text-[28px] leading-tight">Unable to complete action</h1>
          <p className="mt-2 font-switzer text-[15px] text-black/75">{displayMessage}</p>
          <Button
            type="button"
            className="mt-5"
            onClick={() => window.location.reload()}
          >
            Reload page
          </Button>
        </div>
      </div>
    );
  }
}

function PaystackReturnHandler() {
  const store = useSummit();
  const handledRef = useRef(false);

  useEffect(() => {
    if (!store.authReady || !store.user || handledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("paystack_ref")?.trim();
    const rawTier = params.get("tier");
    const tier: PaidTier | null =
      rawTier === "standard" || rawTier === "pro" ? rawTier : null;
    if (!ref || !tier) return;

    handledRef.current = true;
    (async () => {
      try {
        const token = await store.getIdToken();
        if (!token) return;
        const res = await fetch("/api/paystack/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ tier, reference: ref }),
        });
        const data = (await res.json()) as {
          verified?: boolean;
          reference?: string;
          totalNgn?: number;
          error?: string;
        };
        if (!res.ok || !data.verified || !data.reference || !data.totalNgn) {
          store.toast(data.error || "Could not verify Paystack payment.", "error");
          return;
        }

        let storedProfile = {
          displayName: store.attendee.displayName || store.user?.displayName || "",
          discipline: store.attendee.discipline || "Architect",
          organization: store.attendee.organization || "",
          city: store.attendee.city || "Nigeria",
          updatesOptIn: store.attendee.updatesOptIn,
          partnerShareOptIn: store.attendee.partnerShareOptIn,
        };
        let earlyBird = data.totalNgn === PRICES[tier].early;
        try {
          const raw = window.sessionStorage.getItem("ctrlbuild.pendingProfile");
          if (raw) {
            const parsed = JSON.parse(raw) as {
              earlyBird?: boolean;
              profile?: typeof storedProfile;
            };
            if (parsed.profile) storedProfile = parsed.profile;
            if (typeof parsed.earlyBird === "boolean") earlyBird = parsed.earlyBird;
            window.sessionStorage.removeItem("ctrlbuild.pendingProfile");
          }
        } catch {
          /* ignore */
        }

        const ok = await store.completeVerifiedPurchase({
          tier,
          totalNgn: data.totalNgn,
          paymentReference: data.reference,
          earlyBird,
          profile: storedProfile,
        });
        if (ok) {
          store.toast(`${tierName(tier)} pass confirmed (${data.reference}).`, "success");
        }
      } finally {
        const url = new URL(window.location.href);
        url.searchParams.delete("paystack_ref");
        url.searchParams.delete("tier");
        url.searchParams.delete("trxref");
        url.searchParams.delete("reference");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    })();
  }, [store]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <SummitProvider>
        <FlowProvider>
          <PaystackReturnHandler />
          <div className="flex min-h-screen flex-col bg-white">
            <Header />
            <div className="flex flex-1 flex-col">
              <main>
                <Hero />
                <Thesis />
                <ProgrammeShowcase />
                <Programme />
                <VaultSection />
                <Passes />
                <Speakers />
                <Partners />
                <Faq />
              </main>
              <Footer />
            </div>
            <CookieNotice />
            <FlowDialog />
            <AdminCms />
            <Toasts />
          </div>
        </FlowProvider>
      </SummitProvider>
    </ErrorBoundary>
  );
}
