import { Component, useEffect, useRef, type ReactNode } from "react";
import { AdminConsole } from "./admin/AdminConsole";
import { PRICES, tierName, type PaidTier } from "./config";
import { FlowProvider, useFlow } from "./flow";
import { SummitProvider, useSummit } from "./store";
import { CommunityPulse } from "./components/CommunityPulse";
import { Faq } from "./components/Faq";
import { FlowDialog } from "./components/FlowDialog";
import { CookieNotice, Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Partners } from "./components/Partners";
import { Passes } from "./components/Passes";
import { Programme } from "./components/Programme";
import { ProgrammeShowcase } from "./components/ProgrammeShowcase";
import { PublicIntakePortal } from "./components/PublicIntakePortal";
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
    const rawQty = Number(params.get("qty") || 1);
    const urlQuantity = Number.isInteger(rawQty) && rawQty >= 3 && rawQty <= 10 ? rawQty : 1;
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
          body: JSON.stringify({ tier, reference: ref, quantity: urlQuantity }),
        });
        const data = (await res.json()) as {
          verified?: boolean;
          mode?: "paystack" | "sandbox";
          reference?: string;
          chargeNgn?: number;
          totalNgn?: number;
          quantity?: number;
          referralDiscountApplied?: boolean;
          studioName?: string;
          studioCountry?: string;
          studioCity?: string;
          studioLogoUrl?: string;
          feeKobo?: number;
          channel?: string;
          paidAt?: string;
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
          localCity: store.attendee.localCity || "",
          updatesOptIn: store.attendee.updatesOptIn,
          partnerShareOptIn: store.attendee.partnerShareOptIn,
        };
        let earlyBird = data.totalNgn === PRICES[tier].early;
        let studioMeta: {
          quantity?: number;
          studioName?: string;
          studioCountry?: string;
          studioCity?: string;
          studioLogoUrl?: string;
        } = {};
        try {
          const raw = window.sessionStorage.getItem("ctrlbuild.pendingProfile");
          if (raw) {
            const parsed = JSON.parse(raw) as {
              earlyBird?: boolean;
              quantity?: number;
              studioName?: string;
              studioCountry?: string;
              studioCity?: string;
              studioLogoUrl?: string;
              profile?: typeof storedProfile;
            };
            if (parsed.profile) {
              storedProfile = { ...parsed.profile, localCity: parsed.profile.localCity || "" };
            }
            if (typeof parsed.earlyBird === "boolean") earlyBird = parsed.earlyBird;
            studioMeta = {
              quantity: parsed.quantity,
              studioName: parsed.studioName,
              studioCountry: parsed.studioCountry,
              studioCity: parsed.studioCity,
              studioLogoUrl: parsed.studioLogoUrl,
            };
            window.sessionStorage.removeItem("ctrlbuild.pendingProfile");
          }
        } catch {
          /* ignore */
        }

        const resolvedQty =
          data.quantity && data.quantity >= 3
            ? data.quantity
            : studioMeta.quantity && studioMeta.quantity >= 3
              ? studioMeta.quantity
              : urlQuantity;

        if (resolvedQty >= 3) {
          const studioName =
            data.studioName ||
            studioMeta.studioName ||
            storedProfile.organization ||
            "Participating Studio";
          const studioCountry =
            data.studioCountry || studioMeta.studioCountry || storedProfile.city || "Nigeria";
          const studioCity =
            data.studioCity || studioMeta.studioCity || storedProfile.localCity || studioCountry;
          const studioLogoUrl = data.studioLogoUrl || studioMeta.studioLogoUrl;

          const ok = await store.completeVerifiedBulkPurchase({
            tier,
            quantity: resolvedQty,
            studioName,
            studioCountry,
            studioCity,
            studioLogoUrl,
            chargeNgn: data.chargeNgn,
            totalNgn: data.totalNgn,
            feeKobo: data.feeKobo,
            orderMode: data.mode === "paystack" ? "live" : "sandbox",
            channel: data.channel,
            paidAt: data.paidAt,
            paymentReference: data.reference,
            earlyBird,
            profile: storedProfile,
          });
          if (ok) {
            store.toast(
              `${studioName} (${resolvedQty} ${tierName(tier)} passes) listed on Participating Studios Wall!`,
              "success",
            );
          }
        } else {
          const ok = await store.completeVerifiedPurchase({
            tier,
            chargeNgn: data.chargeNgn,
            totalNgn: data.totalNgn,
            referralDiscountApplied: Boolean(data.referralDiscountApplied),
            feeKobo: data.feeKobo,
            orderMode: data.mode === "paystack" ? "live" : "sandbox",
            channel: data.channel,
            paidAt: data.paidAt,
            paymentReference: data.reference,
            earlyBird,
            profile: storedProfile,
          });
          if (ok) {
            store.toast(`${tierName(tier)} pass confirmed (${data.reference}).`, "success");
          }
        }
      } finally {
        const url = new URL(window.location.href);
        url.searchParams.delete("paystack_ref");
        url.searchParams.delete("tier");
        url.searchParams.delete("qty");
        url.searchParams.delete("trxref");
        url.searchParams.delete("reference");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    })();
  }, [store]);

  return null;
}

function PublicSite() {
  const store = useSummit();
  const { open } = useFlow();
  const hasPreviewQuery =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("preview") === "1";
  const isPreview = hasPreviewQuery || Boolean(store.previewInfo);

  if (store.configFlags.maintenance && !isPreview) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#121212] p-6 text-white">
        <div className="w-full max-w-[520px] border border-[#383838] bg-white p-7 text-black">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            [CTRL] + BUILD // MAINTENANCE
          </p>
          <h1 className="mt-2 font-jost text-[32px] leading-tight font-medium">
            We&apos;re updating [CTRL] + BUILD right now.
          </h1>
          <p className="mt-3 font-switzer text-[15px] leading-relaxed text-black/80">
            The public site is temporarily paused for live updates. Please check back in a few
            minutes or email{" "}
            <a href={`mailto:${store.contactEmail}`} className="underline">
              {store.contactEmail}
            </a>
            .
          </p>
          {store.configFlags.maintenanceKeepAccess ? (
            <Button
              type="button"
              onClick={() => open({ kind: "lookup" })}
              className="mt-5 w-full"
            >
              My pass &amp; vault access
            </Button>
          ) : null}
        </div>
        <FlowDialog />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      {isPreview ? (
        <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-between gap-2 border-b border-black bg-[#6408cd] px-4 py-2 text-white">
          <span className="font-space-mono text-[12px] font-bold uppercase">
            ADMIN PREVIEW MODE ({store.phase.toUpperCase()}
            {store.previewInfo ? ` · VISITOR: ${store.previewInfo.status.toUpperCase()}` : ""})
          </span>
          <a
            href="/admin"
            className="bg-black px-3 py-1 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51]"
          >
            Back to Console
          </a>
        </div>
      ) : null}
      <Header />
      <div className="flex flex-1 flex-col">
        <main>
          <Hero />
          <Thesis />
          <ProgrammeShowcase />
          <Programme />
          <VaultSection />
          <Passes />
          <CommunityPulse />
          <Speakers />
          <Partners />
          <Faq />
        </main>
        <Footer />
      </div>
      <CookieNotice />
      <FlowDialog />
    </div>
  );
}

export default function App() {
  const hostname =
    typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
  const isAdminSubdomain = hostname.startsWith("admin.");
  const isAdminRoute =
    isAdminSubdomain ||
    (typeof window !== "undefined" && window.location.pathname.startsWith("/admin"));
  const searchParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const speakerIntakeToken = searchParams?.get("speakerIntake")?.trim() || "";
  const sponsorUploadToken = searchParams?.get("sponsorUpload")?.trim() || "";

  if (speakerIntakeToken) {
    return <PublicIntakePortal mode="speaker" token={speakerIntakeToken} />;
  }
  if (sponsorUploadToken) {
    return <PublicIntakePortal mode="sponsor" token={sponsorUploadToken} />;
  }

  return (
    <ErrorBoundary>
      <SummitProvider>
        <FlowProvider>
          {isAdminRoute ? (
            <AdminConsole />
          ) : (
            <>
              <PaystackReturnHandler />
              <PublicSite />
            </>
          )}
          <Toasts />
        </FlowProvider>
      </SummitProvider>
    </ErrorBoundary>
  );
}
