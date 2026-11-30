import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
import { ADMIN_NAV, canAccessNav, formatWatTimestamp, ROLE_LABELS } from "./rbac";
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
import type { AdminNavKey, SearchHit, SearchResultsPayload } from "./types";

const LAST_ADMIN_NAV_KEY = "ctrlbuild.admin.lastNav";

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

  const [activeNav, setActiveNav] = useState<AdminNavKey>(() => {
    try {
      const saved = window.sessionStorage.getItem(LAST_ADMIN_NAV_KEY) as AdminNavKey | null;
      return saved || "dashboard";
    } catch {
      return "dashboard";
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmSpec, setConfirmSpec] = useState<ConfirmSpec | null>(null);

  // Command Search (Ctrl/Cmd + K)
  const [searchDraft, setSearchDraft] = useState(admin.globalSearch);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultsPayload>({
    attendees: [],
    orders: [],
    sponsors: [],
    speakers: [],
    content: [],
  });
  const [activeHitIdx, setActiveHitIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Notification Bell Popover
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);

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

  // URL sync between /admin/login and /admin
  useEffect(() => {
    if (!summit.authReady || admin.checkingAccess) return;
    const isUnauth = !summit.user || admin.sessionExpired || admin.accessDenied || !admin.role;
    const pathname = window.location.pathname;
    if (isUnauth && pathname !== "/admin/login") {
      window.history.replaceState({}, "", "/admin/login");
    } else if (!isUnauth && pathname === "/admin/login") {
      window.history.replaceState({}, "", "/admin");
    }
  }, [
    admin.accessDenied,
    admin.checkingAccess,
    admin.role,
    admin.sessionExpired,
    summit.authReady,
    summit.user,
  ]);

  // Ctrl/Cmd + K shortcut & outside click handlers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setBellOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  // Debounced server global search
  useEffect(() => {
    if (!admin.role) return;
    const q = searchDraft.trim();
    if (!q) {
      setSearchResults({ attendees: [], orders: [], sponsors: [], speakers: [], content: [] });
      setActiveHitIdx(0);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      const data = await admin.searchAdminServer(q);
      setSearchResults(data);
      setActiveHitIdx(0);
      setSearchLoading(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [admin, searchDraft]);

  const flatHits = useMemo<SearchHit[]>(() => {
    return [
      ...searchResults.attendees,
      ...searchResults.orders,
      ...searchResults.sponsors,
      ...searchResults.speakers,
      ...searchResults.content,
    ];
  }, [searchResults]);

  function navigateTo(key: AdminNavKey) {
    if (!canAccessNav(admin.role, key)) return;
    setActiveNav(key);
    try {
      window.sessionStorage.setItem(LAST_ADMIN_NAV_KEY, key);
    } catch {
      /* ignore */
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectSearchHit(hit: SearchHit) {
    admin.setGlobalSearch(hit.title);
    setSearchDraft(hit.title);
    setSearchOpen(false);
    navigateTo(hit.target);
  }

  function handleGlobalSearchSubmit(e: FormEvent) {
    e.preventDefault();
    if (flatHits.length > 0) {
      selectSearchHit(flatHits[activeHitIdx] || flatHits[0]);
      return;
    }
    const q = searchDraft.trim();
    admin.setGlobalSearch(q);
    if (!q) return;
    if (/pay|ref|ord|ctr|cb_/i.test(q) && canAccessNav(admin.role, "orders")) {
      navigateTo("orders");
    } else if (canAccessNav(admin.role, "attendees")) {
      navigateTo("attendees");
    } else if (canAccessNav(admin.role, "sponsors")) {
      navigateTo("sponsors");
    }
    setSearchOpen(false);
  }

  // Loading state
  if (!summit.authReady || admin.checkingAccess) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f6f6] p-6">
        <div className="w-full max-w-[420px] border border-[#383838] bg-white p-6">
          <img src={BRAND_LOGOS.wordmarkHorizontalBlack} alt="[CTRL] + BUILD" className="h-6 w-auto" />
          <p className="mt-4 font-jost text-[24px] text-black">Verifying session…</p>
          <p className="mt-1 font-switzer text-[14px] text-black/70">
            Checking Google identity and server-side RBAC allowlist.
          </p>
        </div>
      </div>
    );
  }

  const envLabel = (admin.config.environment || "production").toUpperCase();

  // Dedicated Sign-In & Error States (/admin/login)
  if (!summit.user || admin.sessionExpired || admin.accessDenied || !admin.role) {
    const isNoAccess =
      admin.signInState === "no_access" || (Boolean(summit.user) && admin.accessDenied);
    const isRateLimited = admin.signInState === "rate_limited";
    const isExpired = admin.sessionExpired || admin.signInState === "session_expired";
    const isPopupBlocked = admin.signInState === "popup_blocked";
    const isFailed = admin.signInState === "signin_failed";

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f6f6] p-6">
        <div
          className={`w-full max-w-[420px] border-2 bg-white p-6 sm:p-8 ${
            isNoAccess || isRateLimited ? "border-red-700" : "border-black"
          }`}
        >
          <div className="border-b border-black/15 pb-5">
            <img
              src={BRAND_LOGOS.wordmarkHorizontalBlack}
              alt="[CTRL] + BUILD"
              className="h-7 w-auto"
            />
            <p className="mt-3 font-space-mono text-[13px] font-bold uppercase tracking-tight text-black">
              Admin access only
            </p>
          </div>

          {isExpired ? (
            <div className="mt-4 border border-amber-700/40 bg-amber-50 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-amber-900">
                Session expired
              </p>
              <p className="mt-1 font-switzer text-[14px] text-amber-950">
                Your session ended. Sign in again.
              </p>
            </div>
          ) : null}

          {isRateLimited ? (
            <div className="mt-4 border border-red-700 bg-red-50 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-red-800">
                IP temporarily blocked
              </p>
              <p className="mt-1 font-switzer text-[14px] text-red-950">
                {admin.signInErrorMessage}
              </p>
            </div>
          ) : isNoAccess ? (
            <div className="mt-4 border border-red-700 bg-red-50 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-red-800">
                No access
              </p>
              <p className="mt-1 font-switzer text-[14px] text-red-950">
                This Google account doesn&apos;t have admin access. Ask the owner.
              </p>
              {summit.user?.email ? (
                <p className="mt-1 font-space-mono text-[12px] text-red-900">
                  Signed in as: {summit.user.email}
                </p>
              ) : null}
            </div>
          ) : isPopupBlocked ? (
            <div className="mt-4 border border-amber-700 bg-amber-50 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-amber-900">
                Popup blocked
              </p>
              <p className="mt-1 font-switzer text-[14px] text-amber-950">
                Allow popups for this site in your browser address bar, then click Continue with
                Google again.
              </p>
            </div>
          ) : isFailed ? (
            <div className="mt-4 border border-red-700 bg-red-50 p-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-red-800">
                Sign-in failed
              </p>
              <p className="mt-1 font-switzer text-[14px] text-red-950">
                {admin.signInErrorMessage || "Could not complete Google authentication."}
              </p>
            </div>
          ) : (
            <p className="mt-4 font-switzer text-[14px] leading-relaxed text-black/75">
              Sign in with an allowlisted Google Workspace or Organizer account. Sessions expire
              after 8 hours.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            {isNoAccess && summit.user ? (
              <button
                type="button"
                onClick={() => void admin.signOutAdmin()}
                className={ADMIN_BTN_PRIMARY}
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                disabled={isRateLimited}
                onClick={() => void admin.signInWithGoogleAdmin()}
                className={`${ADMIN_BTN_PRIMARY} w-full py-3`}
              >
                {isFailed || isPopupBlocked ? "Retry — Continue with Google" : "Continue with Google"}
              </button>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-black/15 pt-4">
            <span
              className={`border px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase ${
                envLabel === "STAGING"
                  ? "border-amber-700 bg-amber-50 text-amber-900"
                  : "border-black/25 bg-[#f6f6f6] text-black"
              }`}
            >
              {envLabel}
            </span>
            <a
              href="/"
              className="font-space-mono text-[12px] uppercase text-black/65 underline underline-offset-4 hover:text-black"
            >
              Public site →
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { config, role } = admin;
  const userEmail = (summit.user.email || "").toLowerCase();
  const unreadNotifications = admin.notifications.filter(
    (n) => !(n.acknowledgedBy || []).includes(userEmail),
  );

  const activeKillAlerts: string[] = [];
  if (config.maintenance) activeKillAlerts.push("MAINTENANCE ON");
  if (config.paymentsEnabled === false) activeKillAlerts.push("PAYMENTS PAUSED");
  if (config.freeRegistrationEnabled === false) activeKillAlerts.push("FREE PAUSED");
  if (config.waitlistEnabled === false) activeKillAlerts.push("WAITLIST PAUSED");
  if (config.showSponsorForm === false) activeKillAlerts.push("SPONSOR FORM OFF");

  // Mobile 5-slot live bar: Dashboard, Attendees, Orders, Links, More (fall back to permitted tabs for non-Ops roles)
  const preferredMobileKeys: AdminNavKey[] = ["dashboard", "attendees", "orders", "links"];
  const mobileCore = permittedNav.filter((i) => preferredMobileKeys.includes(i.key));
  for (const candidate of permittedNav) {
    if (mobileCore.length >= 4) break;
    if (!mobileCore.some((m) => m.key === candidate.key)) {
      mobileCore.push(candidate);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f6f6] pb-16 text-black lg:pb-0">
      {/* Persistent Top Header (56px height) */}
      <header className="sticky top-0 z-40 border-b border-black bg-[#121212] text-white">
        <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
          {/* Left: Wordmark + Environment + Phase + Kill Switch Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <img
              src={BRAND_LOGOS.iconBoneOnBlack}
              alt=""
              aria-hidden="true"
              className="size-7 shrink-0 border border-white/25"
            />
            <span className="font-space-grotesk text-[15px] font-bold tracking-tight text-white">
              [CTRL] + BUILD
            </span>
            <span
              className={`border px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase ${
                config.environment === "staging"
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-[#e2ff51]/50 bg-[#e2ff51]/15 text-[#e2ff51]"
              }`}
            >
              {envLabel}
            </span>
            <button
              type="button"
              onClick={() => canAccessNav(role, "phase") && navigateTo("phase")}
              className="cursor-pointer border border-white/30 bg-white/10 px-2 py-0.5 font-space-mono text-[12px] font-bold uppercase text-white hover:border-[#e2ff51]"
            >
              PHASE: {config.phase.toUpperCase()}
            </button>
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

          {/* Right: Command Search (Ctrl/Cmd+K) + Bell + Preview + Role + Sign out */}
          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
            <div ref={searchBoxRef} className="relative hidden md:block">
              <form onSubmit={handleGlobalSearchSubmit}>
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchDraft}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={(e) => {
                    if (!searchOpen || flatHits.length === 0) return;
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setActiveHitIdx((i) => Math.min(flatHits.length - 1, i + 1));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setActiveHitIdx((i) => Math.max(0, i - 1));
                    }
                  }}
                  onChange={(e) => {
                    setSearchDraft(e.target.value);
                    admin.setGlobalSearch(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search… (Ctrl/⌘K)"
                  aria-label="Global admin search"
                  className="w-60 border border-white/30 bg-black px-3 py-1.5 font-space-mono text-[12px] text-white placeholder:text-white/45 outline-none focus:border-[#e2ff51]"
                />
              </form>

              {searchOpen && searchDraft.trim() ? (
                <div className="absolute right-0 mt-1 max-h-[70vh] w-[420px] overflow-y-auto border-2 border-black bg-white p-2 text-black shadow-2xl">
                  {searchLoading ? (
                    <p className="p-2 font-space-mono text-[12px] text-black/60">Searching…</p>
                  ) : flatHits.length === 0 ? (
                    <p className="p-2 font-space-mono text-[12px] text-black/60">
                      No matching attendees, orders, sponsors, speakers or content.
                    </p>
                  ) : (
                    (
                      [
                        { key: "attendees", label: "Attendees", items: searchResults.attendees },
                        { key: "orders", label: "Orders", items: searchResults.orders },
                        { key: "sponsors", label: "Sponsors", items: searchResults.sponsors },
                        { key: "speakers", label: "Speakers", items: searchResults.speakers },
                        { key: "content", label: "Content Keys", items: searchResults.content },
                      ] as const
                    ).map((grp) =>
                      grp.items.length > 0 ? (
                        <div key={grp.key} className="mb-2 last:mb-0">
                          <p className="bg-[#f6f6f6] px-2 py-1 font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                            {grp.label}
                          </p>
                          {grp.items.map((hit) => {
                            const idx = flatHits.findIndex(
                              (h) => h.id === hit.id && h.target === hit.target,
                            );
                            const isSelected = idx === activeHitIdx;
                            return (
                              <button
                                key={`${hit.target}_${hit.id}`}
                                type="button"
                                onClick={() => selectSearchHit(hit)}
                                className={`flex w-full cursor-pointer items-center justify-between border-b border-black/10 px-2.5 py-2 text-left last:border-b-0 ${
                                  isSelected ? "bg-[#f4ebff]" : "hover:bg-[#f8f8f8]"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-space-grotesk text-[13px] font-bold">
                                    {hit.title}
                                  </p>
                                  <p className="truncate font-space-mono text-[12px] text-black/65">
                                    {hit.subtitle}
                                  </p>
                                </div>
                                <span className="ml-2 shrink-0 font-space-mono text-[11px] uppercase text-black/60">
                                  {hit.meta}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null,
                    )
                  )}
                </div>
              ) : null}
            </div>

            {/* Notification Bell */}
            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label="Notifications"
                className="relative cursor-pointer border border-white/30 px-2.5 py-1.5 font-space-mono text-[12px] font-bold text-white hover:bg-white hover:text-black"
              >
                Alerts
                {unreadNotifications.length > 0 ? (
                  <span className="ml-1.5 bg-[#e2ff51] px-1.5 py-0.5 text-[11px] text-black">
                    {unreadNotifications.length}
                  </span>
                ) : null}
              </button>

              {bellOpen ? (
                <div className="absolute right-0 mt-1 max-h-[70vh] w-[360px] overflow-y-auto border-2 border-black bg-white p-3 text-black shadow-2xl">
                  <div className="flex items-center justify-between border-b border-black/15 pb-2">
                    <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                      Notifications ({unreadNotifications.length} unread)
                    </p>
                    {unreadNotifications.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => void admin.acknowledgeAllNotifications()}
                        className="cursor-pointer font-space-mono text-[12px] underline hover:text-[#6408cd]"
                      >
                        Acknowledge all
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-2 space-y-2">
                    {admin.notifications.length === 0 ? (
                      <p className="py-4 text-center font-switzer text-[13px] text-black/65">
                        All clear. Real-time system notifications appear here.
                      </p>
                    ) : (
                      admin.notifications.slice(0, 30).map((n) => {
                        const isRead = (n.acknowledgedBy || []).includes(userEmail);
                        return (
                          <div
                            key={n.id}
                            className={`border p-2.5 ${
                              isRead
                                ? "border-black/10 bg-[#fafafa] opacity-75"
                                : n.severity === "critical"
                                  ? "border-red-600 bg-red-50"
                                  : n.severity === "warning"
                                    ? "border-amber-600 bg-amber-50"
                                    : "border-[#6408cd]/40 bg-[#f4ebff]/50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-space-grotesk text-[13px] font-bold">{n.title}</p>
                              <span className="font-space-mono text-[11px] text-black/55">
                                {formatWatTimestamp(n.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 font-switzer text-[13px] text-black/80">{n.body}</p>
                            <div className="mt-2 flex items-center justify-between">
                              {n.targetScreen && canAccessNav(role, n.targetScreen) ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBellOpen(false);
                                    navigateTo(n.targetScreen!);
                                  }}
                                  className="cursor-pointer font-space-mono text-[12px] uppercase text-[#6408cd] underline"
                                >
                                  Open →
                                </button>
                              ) : (
                                <span />
                              )}
                              {!isRead ? (
                                <button
                                  type="button"
                                  onClick={() => void admin.acknowledgeNotification(n.id)}
                                  className="cursor-pointer font-space-mono text-[12px] uppercase text-black/75 underline hover:text-black"
                                >
                                  Acknowledge
                                </button>
                              ) : (
                                <span className="font-space-mono text-[11px] text-emerald-800">
                                  Acknowledged
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <a
              href="/?preview=1"
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap border border-white/40 px-2.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-white hover:text-black"
            >
              Preview site ↗
            </a>

            <span className="hidden border border-[#e5b5ff]/50 bg-[#6408cd]/40 px-2 py-1 font-space-mono text-[12px] font-bold uppercase text-[#e5b5ff] sm:inline-block">
              {ROLE_LABELS[role]}
            </span>

            <button
              type="button"
              onClick={() => void admin.signOutAdmin()}
              className="cursor-pointer border border-white/30 px-2.5 py-1.5 font-space-mono text-[12px] uppercase text-white/85 hover:bg-white hover:text-black"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Top System Banners (Offline / Staging / Version Skew) */}
      {!admin.isOnline ? (
        <div className="border-b border-black bg-red-700 px-4 py-2 text-center font-space-mono text-[12px] font-bold text-white">
          OFFLINE — You are disconnected from the network. Writes are paused until reconnected.
        </div>
      ) : null}
      {config.environment === "staging" ? (
        <div className="border-b border-amber-700 bg-amber-300 px-4 py-1.5 text-center font-space-mono text-[12px] font-bold text-black">
          STAGING ENVIRONMENT — Changes here do not affect live production attendees. Use test keys only.
        </div>
      ) : null}
      {admin.versionSkew ? (
        <div className="flex items-center justify-center gap-3 border-b border-black bg-[#e2ff51] px-4 py-2 font-space-mono text-[12px] font-bold text-black">
          <span>NEW CONSOLE VERSION AVAILABLE — Reload to load the latest build.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="cursor-pointer border border-black bg-black px-2.5 py-0.5 text-[#e2ff51]"
          >
            Reload
          </button>
        </div>
      ) : null}

      <div className="mx-auto flex max-w-[1540px]">
        {/* Desktop Sidebar (220px) */}
        <aside className="hidden w-[220px] shrink-0 border-r border-black/15 bg-white lg:block">
          <div className="sticky top-[56px] flex max-h-[calc(100vh-56px)] flex-col justify-between overflow-y-auto p-3">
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
                    className="cursor-pointer font-space-mono text-[12px] uppercase text-amber-800 underline"
                  >
                    Re-auth
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace (max-w-1280px) */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1280px]">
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
            {activeNav === "content" ? (
              <ContentCmsScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
            {activeNav === "programme" ? (
              <ProgrammeScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
            {activeNav === "sponsors" ? (
              <SponsorsScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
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
            {activeNav === "studios" ? (
              <StudiosLeadsScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
            {activeNav === "polls" ? (
              <PollsScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
            {activeNav === "settings" ? (
              <SettingsScreen onRequestConfirm={setConfirmSpec} />
            ) : null}
            {activeNav === "audit" ? <AuditLogScreen /> : null}
          </div>
        </main>
      </div>

      {/* Mobile 375px Live-Day 5-Slot Bottom Navigation Bar */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-black bg-[#121212] text-white lg:hidden"
      >
        {mobileCore.map((item) => {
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
