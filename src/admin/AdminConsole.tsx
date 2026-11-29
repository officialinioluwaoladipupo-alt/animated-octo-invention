import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BRAND_LOGOS } from "../data/media";
import { useSummit } from "../store";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ConfirmModal,
  ReauthModal,
  StatusPill,
  VersionConflictModal,
  type ConfirmSpec,
} from "./components/AdminUi";
import { ADMIN_NAV, canAccessNav, ROLE_LABELS } from "./rbac";
import { AttendeesScreen, OrdersScreen } from "./screens/AttendeesOrdersScreens";
import { ContentCmsScreen } from "./screens/ContentCmsScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { EmailCommsScreen, LinksVaultScreen } from "./screens/LinksEmailScreens";
import { PhaseFlagsScreen } from "./screens/PhaseFlagsScreen";
import { PricingSeatsScreen } from "./screens/PricingSeatsScreen";
import { ProgrammeScreen } from "./screens/ProgrammeScreen";
import { SponsorsScreen } from "./screens/SponsorsScreen";
import {
  AuditLogScreen,
  PollsScreen,
  SettingsScreen,
  StudiosLeadsScreen,
} from "./screens/StudiosPollsSettingsAuditScreens";
import { AdminConsoleProvider, useAdminConsole } from "./store";
import type { AdminNavKey } from "./types";

function useNoIndexMeta() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = "[CTRL] + BUILD // Admin Console";

    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !meta;
    const prevContent = meta?.getAttribute("content") ?? null;

    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "robots";
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", "noindex, nofollow, noarchive");

    return () => {
      document.title = prevTitle;
      if (!meta) return;
      if (created) {
        meta.remove();
      } else if (prevContent !== null) {
        meta.setAttribute("content", prevContent);
      } else {
        meta.removeAttribute("content");
      }
    };
  }, []);
}

function AdminConsoleInner() {
  const summit = useSummit();
  const admin = useAdminConsole();

  const [activeNav, setActiveNav] = useState<AdminNavKey>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmSpec, setConfirmSpec] = useState<ConfirmSpec | null>(null);
  const [searchDraft, setSearchDraft] = useState(admin.globalSearch);

  const permittedNav = useMemo(
    () => ADMIN_NAV.filter((item) => canAccessNav(admin.role, item.key)),
    [admin.role],
  );

  // Keep activeNav valid if role changes
  useEffect(() => {
    if (permittedNav.length > 0 && !permittedNav.some((n) => n.key === activeNav)) {
      setActiveNav(permittedNav[0].key);
    }
  }, [activeNav, permittedNav]);

  function navigateTo(key: AdminNavKey) {
    if (!canAccessNav(admin.role, key)) return;
    setActiveNav(key);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleGlobalSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = searchDraft.trim();
    admin.setGlobalSearch(q);
    if (!q) return;
    if (/pay|ref|ord|ctr/i.test(q) && canAccessNav(admin.role, "orders")) {
      navigateTo("orders");
    } else if (canAccessNav(admin.role, "attendees")) {
      navigateTo("attendees");
    } else if (canAccessNav(admin.role, "sponsors")) {
      navigateTo("sponsors");
    }
  }

  if (!summit.authReady || admin.checkingAccess) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f6f6] p-6">
        <div className="w-full max-w-[420px] border border-[#383838] bg-white p-6">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            [CTRL] + BUILD // ADMIN CONSOLE
          </p>
          <p className="mt-2 font-jost text-[24px] text-black">Verifying session…</p>
          <p className="mt-1 font-switzer text-[14px] text-black/70">
            Checking Google identity and server-side RBAC role.
          </p>
        </div>
      </div>
    );
  }

  if (!summit.user || admin.sessionExpired) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f6f6] p-6">
        <div className="w-full max-w-[440px] border-2 border-black bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3 border-b border-black/15 pb-4">
            <img
              src={BRAND_LOGOS.iconBoneOnBlack}
              alt=""
              aria-hidden="true"
              className="size-9 shrink-0"
            />
            <div>
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Restricted Console
              </p>
              <h1 className="font-jost text-[22px] font-medium leading-tight text-black">
                [CTRL] + BUILD Admin
              </h1>
            </div>
          </div>

          <p className="mt-4 font-switzer text-[14px] leading-relaxed text-black/80">
            {admin.sessionExpired
              ? "Your 8-hour admin session expired. Sign in again with an authorized Google account."
              : "Google sign-in only. Access is restricted to authorized accounts in adminUsers."}
          </p>

          <button
            type="button"
            onClick={() => summit.signInWithGoogle()}
            className={`${ADMIN_BTN_PRIMARY} mt-5 w-full`}
          >
            Sign in with Google
          </button>

          <a
            href="/"
            className="mt-4 inline-block font-space-mono text-[12px] uppercase text-black/65 underline underline-offset-4 hover:text-black"
          >
            ← Return to public site
          </a>
        </div>
      </div>
    );
  }

  if (admin.accessDenied || !admin.role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f6f6] p-6">
        <div className="w-full max-w-[440px] border-2 border-red-700 bg-white p-6 sm:p-8">
          <p className="font-space-mono text-[12px] font-bold uppercase text-red-700">
            403 // No access
          </p>
          <h1 className="mt-2 font-jost text-[28px] leading-tight text-black">No access</h1>
          <p className="mt-2 font-switzer text-[14px] leading-relaxed text-black/80">
            The account <strong>{summit.user.email}</strong> is not authorized for the [CTRL] +
            BUILD Admin Console. This attempt has been logged.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => summit.signOutUser()}
              className={ADMIN_BTN_PRIMARY}
            >
              Sign out &amp; switch account
            </button>
            <a href="/" className={ADMIN_BTN_OUTLINE}>
              Public site
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { config, role } = admin;
  const activeKillAlerts: string[] = [];
  if (config.maintenance) activeKillAlerts.push("MAINTENANCE ON");
  if (config.paymentsEnabled === false) activeKillAlerts.push("PAYMENTS PAUSED");
  if (config.freeRegistrationEnabled === false) activeKillAlerts.push("FREE PAUSED");
  if (config.waitlistEnabled === false) activeKillAlerts.push("WAITLIST PAUSED");
  if (config.showSponsorForm === false) activeKillAlerts.push("SPONSOR FORM OFF");

  const mobileCoreKeys: AdminNavKey[] = ["dashboard", "phase", "links", "attendees"];
  const mobileBarItems = permittedNav.filter((i) => mobileCoreKeys.includes(i.key));

  return (
    <div className="min-h-screen bg-[#f6f6f6] pb-16 text-black lg:pb-0">
      {/* Global Header */}
      <header className="sticky top-0 z-40 border-b border-black bg-[#121212] text-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <img
              src={BRAND_LOGOS.iconBoneOnBlack}
              alt=""
              aria-hidden="true"
              className="size-7 shrink-0 border border-white/25"
            />
            <span className="font-space-grotesk text-[15px] font-bold tracking-tight text-white">
              [CTRL] + BUILD // ADMIN
            </span>
            <span
              className={`border px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase ${
                config.environment === "staging"
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-[#e2ff51]/50 bg-[#e2ff51]/15 text-[#e2ff51]"
              }`}
            >
              {(config.environment || "production").toUpperCase()}
            </span>
            <span className="border border-white/30 bg-white/10 px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase text-white">
              PHASE: {config.phase.toUpperCase()}
            </span>
            {activeKillAlerts.map((alert) => (
              <button
                key={alert}
                type="button"
                onClick={() => navigateTo("phase")}
                className="cursor-pointer border border-red-400 bg-red-600 px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase text-white hover:bg-red-700"
              >
                {alert}
              </button>
            ))}
          </div>

          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
            <form onSubmit={handleGlobalSearchSubmit} className="hidden md:block">
              <input
                type="search"
                value={searchDraft}
                onChange={(e) => {
                  setSearchDraft(e.target.value);
                  admin.setGlobalSearch(e.target.value);
                }}
                placeholder="Search attendee, order, ref…"
                aria-label="Global admin search"
                className="w-56 border border-white/30 bg-black px-3 py-1.5 font-space-mono text-[12px] text-white placeholder:text-white/45 outline-none focus:border-[#e2ff51]"
              />
            </form>

            <a
              href="/?preview=1"
              target="_blank"
              rel="noopener noreferrer"
              className="border border-white/40 px-2.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-white hover:text-black whitespace-nowrap"
            >
              Preview site ↗
            </a>

            <span className="hidden border border-[#e5b5ff]/50 bg-[#6408cd]/40 px-2 py-1 font-space-mono text-[12px] font-bold uppercase text-[#e5b5ff] sm:inline-block">
              {ROLE_LABELS[role]}
            </span>

            <button
              type="button"
              onClick={() => summit.signOutUser()}
              className="cursor-pointer border border-white/30 px-2.5 py-1.5 font-space-mono text-[12px] uppercase text-white/85 hover:bg-white hover:text-black"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-60 shrink-0 border-r border-black/15 bg-white lg:block">
          <div className="sticky top-[53px] flex max-h-[calc(100vh-53px)] flex-col justify-between overflow-y-auto p-3">
            <nav aria-label="Admin sections" className="space-y-1">
              {permittedNav.map((item) => {
                const active = item.key === activeNav;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateTo(item.key)}
                    className={`flex w-full cursor-pointer items-center justify-between border px-3 py-2 text-left font-space-grotesk text-[14px] font-bold transition-colors ${
                      active
                        ? "border-black bg-[#121212] text-[#e2ff51]"
                        : "border-transparent text-black/80 hover:border-black/20 hover:bg-[#f6f6f6]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.key === "orders" &&
                    admin.orders.some((o) => o.status === "needs_review") ? (
                      <span className="bg-red-600 px-1.5 py-0.5 font-space-mono text-[12px] text-white">
                        {admin.orders.filter((o) => o.status === "needs_review").length}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 border-t border-black/15 pt-3">
              <p className="truncate font-space-mono text-[12px] text-black/65">
                {summit.user.email}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <StatusPill tone="purple">{ROLE_LABELS[role]}</StatusPill>
                {admin.needsReauthForHighRisk ? (
                  <button
                    type="button"
                    onClick={() => admin.setReauthPromptOpen(true)}
                    className="font-space-mono text-[12px] uppercase text-amber-800 underline"
                  >
                    Re-auth
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {activeNav === "dashboard" ? (
            <DashboardScreen
              onRequestConfirm={setConfirmSpec}
              onNavigate={(tab) => navigateTo(tab)}
            />
          ) : null}
          {activeNav === "phase" ? (
            <PhaseFlagsScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "pricing" ? (
            <PricingSeatsScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "content" ? <ContentCmsScreen /> : null}
          {activeNav === "programme" ? <ProgrammeScreen /> : null}
          {activeNav === "sponsors" ? <SponsorsScreen /> : null}
          {activeNav === "attendees" ? (
            <AttendeesScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "orders" ? (
            <OrdersScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "links" ? (
            <LinksVaultScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "email" ? (
            <EmailCommsScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "studios" ? <StudiosLeadsScreen /> : null}
          {activeNav === "polls" ? <PollsScreen /> : null}
          {activeNav === "settings" ? (
            <SettingsScreen onRequestConfirm={setConfirmSpec} />
          ) : null}
          {activeNav === "audit" ? <AuditLogScreen /> : null}
        </main>
      </div>

      {/* Mobile 375px Live-Day Bottom Navigation Bar + Drawer */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-black bg-[#121212] text-white lg:hidden"
      >
        {mobileBarItems.map((item) => {
          const active = item.key === activeNav;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigateTo(item.key)}
              className={`min-h-[54px] px-1 py-2 font-space-mono text-[12px] font-bold uppercase ${
                active ? "bg-[#e2ff51] text-black" : "text-white/85"
              }`}
            >
              {item.shortLabel}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className={`min-h-[54px] px-1 py-2 font-space-mono text-[12px] font-bold uppercase ${
            mobileMenuOpen ? "bg-[#6408cd] text-white" : "text-[#e5b5ff]"
          }`}
        >
          {mobileMenuOpen ? "Close" : "More"}
        </button>
      </nav>

      {mobileMenuOpen ? (
        <div className="fixed inset-x-0 bottom-[55px] z-30 max-h-[70vh] overflow-y-auto border-t-2 border-black bg-white p-4 shadow-2xl lg:hidden">
          <p className="mb-2 font-space-mono text-[12px] uppercase text-black/60">
            All Console Sections ({ROLE_LABELS[role]})
          </p>
          <div className="grid grid-cols-2 gap-2">
            {permittedNav.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateTo(item.key)}
                className={`border px-3 py-2.5 text-left font-space-grotesk text-[14px] font-bold ${
                  item.key === activeNav
                    ? "border-black bg-[#121212] text-[#e2ff51]"
                    : "border-black/25 bg-[#f6f6f6] text-black"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Global Confirmation, Concurrency & Re-auth Modals */}
      <ConfirmModal spec={confirmSpec} onClose={() => setConfirmSpec(null)} />
      {admin.conflict ? (
        <VersionConflictModal
          entityLabel={admin.conflict.entityLabel}
          remoteJson={admin.conflict.remoteJson}
          localJson={admin.conflict.localJson}
          onReload={admin.conflict.onReload}
          onClose={admin.dismissConflict}
        />
      ) : null}
      <ReauthModal
        open={admin.reauthPromptOpen}
        onReauth={admin.performReauth}
        onClose={() => admin.setReauthPromptOpen(false)}
      />
    </div>
  );
}

export function AdminConsole() {
  useNoIndexMeta();

  return (
    <AdminConsoleProvider>
      <AdminConsoleInner />
    </AdminConsoleProvider>
  );
}
