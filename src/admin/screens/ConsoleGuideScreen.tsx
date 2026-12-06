import { useMemo, useState } from "react";
import { canAccessNav, ROLE_LABELS } from "../rbac";
import { useAdminConsole } from "../store";
import type { AdminNavKey } from "../types";
import {
  ADMIN_BTN_OUTLINE,
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT,
  Card,
  SectionHeader,
  StatusPill,
} from "../components/AdminUi";

interface GuideModule {
  id: string;
  navKey: AdminNavKey;
  title: string;
  audience: string;
  category: "lifecycle" | "programme" | "money" | "comms" | "system";
  summary: string;
  steps: string[];
  tips: string[];
}

const GUIDE_MODULES: GuideModule[] = [
  {
    id: "phase",
    navKey: "phase",
    title: "Launch & Phase Control + Free Summit Mode",
    audience: "Owner (Phases & Releases) · Owner / Ops (Kill Switches & Free Mode)",
    category: "lifecycle",
    summary:
      "Controls what stage the summit is in (Waitlist -> Open -> Live -> After), when Programme and Speakers appear publicly, and whether the summit charges tickets or runs 100% Free to Attend.",
    steps: [
      "Waitlist (Phase 01): Collect early sign-ups and build referral priority while Naira prices remain hidden.",
      "Topics & Speakers Release: As soon as at least 1 session is published (or 1 speaker with bio), you can toggle Programme Topics and Speaker Line-up visible anytime — no fixed session or speaker minimum locks you out.",
      "Open (Phase 02): Opens registration to visitors. To run a completely free summit with zero payments, switch ON Free Summit Mode right in Launch & Phase (or Tickets & Seats).",
      "Live (Phase 03) & After (Phase 04): Switch to Live on event day to highlight live watch/Zoom CTAs and switch to After to unlock post-event replays & vault.",
    ],
    tips: [
      "Turning ON Free Summit Mode automatically turns Paystack checkout OFF and unlocks interactive room + replays for everyone claiming a Free Pass.",
      "Owner transitions require a fresh Google sign-in within the last 30 minutes (the console prompts you automatically when needed).",
    ],
  },
  {
    id: "pricing",
    navKey: "pricing",
    title: "Tickets, Seat Caps & Early-Bird Rules",
    audience: "Owner (Editable) · Finance (View-Only)",
    category: "money",
    summary:
      "Sets Early-Bird and Regular prices (in Naira), total seat caps per tier, early-bird window dates, and Standard -> Pro upgrade math.",
    steps: [
      "Use Free Summit Mode banner at the top of Tickets & Seats anytime you want to switch between Free Event (₦0) and Paid Tiers.",
      "When Paid mode is active, configure Standard and Pro early-bird/regular amounts (Paystack requires at least ₦100 per paid ticket).",
      "Use Counter Reconciliation if pending checkout holds expire or need re-syncing against confirmed registrations.",
    ],
    tips: [
      "Pro prices must stay higher than Standard prices, and Early-Bird must be lower than Regular.",
      "All active holds expire after 15 minutes or can be manually released under Holds & Counters.",
    ],
  },
  {
    id: "programme",
    navKey: "programme",
    title: "Programme, Sessions, Speakers & Moderators",
    audience: "Owner & Editor (Full Edit) · Ops (View)",
    category: "programme",
    summary:
      "Add any number of summit sessions, Build Day workshops, speakers, and moderators — nothing is locked to a fixed count.",
    steps: [
      "Click + Add Session to create Build Day workshops or Summit sessions with custom slot codes (BD, 01, 02, 07, etc.), times, formats, takeaways, and backup topics.",
      "Add any number of Speakers and assign them to any session slot (or Build Day). You can also generate 30-day self-service Speaker Intake Links so speakers upload their own bio & headshot.",
      "Add Moderators in the Moderators tab and link them to sessions with cue sheet URLs; delete any test or duplicate Session, Speaker, or Moderator right from its drawer.",
      "Switch to Run of Show on event day for a printable, minute-by-minute schedule with live session highlighting.",
    ],
    tips: [
      "Each Session card lets you mark Published so it shows up on the public landing page once Topics are released.",
      "Speaker bios and private phone/email contacts stay strictly separated: emails live in Talent Contacts, never public speaker docs.",
    ],
  },
  {
    id: "sponsors",
    navKey: "sponsors",
    title: "Sponsors & Dynamic Partnership Slots",
    audience: "Owner, Editor, Ops (Pipeline & Assets) · Owner & Finance (Invoices)",
    category: "programme",
    summary:
      "Track sponsor leads from Prospect to Paid, reserve any session slot or assign General Event Partner (ALL), and approve logos & taglines for the public site.",
    steps: [
      "Create sponsor records directly or review Partner Applications submitted from the public site.",
      "Assign any session slot from your active Programme (or choose ALL for a General Event Partner) and reserve it for up to 14 days.",
      "Log agreed Naira/USD amounts and bank/Paystack payment references before advancing a sponsor to Paid.",
      "Generate a 30-day Sponsor Asset Upload Link so partners upload their own SVG/PNG logo and tagline for your approval.",
    ],
    tips: [
      "Slot capacity scales automatically with the sessions in your Programme — adding 8 or 10 sessions immediately opens 8 or 10 exclusive session sponsor slots plus unlimited ALL partners.",
      "Setting Show Public = true displays approved Paid/Signed sponsors on the public Partners section.",
    ],
  },
  {
    id: "attendees",
    navKey: "attendees",
    title: "Attendees, Comps & Pass Management",
    audience: "Owner & Ops (Edit) · Support (View / Resend Access)",
    category: "money",
    summary:
      "Search attendees, grant complimentary Standard/Pro passes to speakers, country leads, or sponsors, change pass tiers, and send access details.",
    steps: [
      "Filter by pass status (Waitlisted, Free Live, Standard, Pro), country, or search by name/email.",
      "Grant Complimentary Passes with an audited reason and optional Sponsor/Country Lead link.",
      "Merge duplicate accounts if an attendee signed up with two different emails, or export CSVs when needed.",
    ],
    tips: [
      "Revealing masked attendee emails or running GDPR exports/deletions writes an immutable audit log entry automatically.",
    ],
  },
  {
    id: "orders",
    navKey: "orders",
    title: "Orders, Paystack Verify & Refunds",
    audience: "Owner & Finance (Resolve / Refund) · Ops & Support (View)",
    category: "money",
    summary:
      "Inspect every checkout attempt, manually verify delayed Paystack callbacks, reconcile settlement payouts, and process or sync refunds cleanly.",
    steps: [
      "Orders marked Needs Review can be re-checked live against Paystack with Verify with Paystack.",
      "In the Refunds tab, click Issue Paystack Refund (with optional partial amount & reason) — or use Sync Already-Refunded if you refunded directly inside the Paystack Dashboard and already have a PS_REF_* ID.",
    ],
    tips: [
      "Paystack webhooks require PAYSTACK_SECRET_KEY in your backend/Vercel environment variables.",
    ],
  },
  {
    id: "links",
    navKey: "links",
    title: "Access Links Vault & Email Communications",
    audience: "Owner & Ops (Links & Broadcasts) · Support (Resend Access)",
    category: "comms",
    summary:
      "Manage the YouTube live stream, Zoom rooms, passcodes, WhatsApp community link, replay playlists, and certificate templates delivered inside My Pass.",
    steps: [
      "Open Access Links and fill YouTube URL (Free tier), Zoom Join URL + Passcode + Replay URLs (Standard tier), and Full Report / Tool Matrix links (Pro tier).",
      "Click Preview Vault as Free / Standard / Pro to verify exactly what attendees see.",
      "When Free Summit Mode is ON, Free Pass attendees automatically unlock Standard interactive Zoom & Replay links too.",
    ],
    tips: [
      "Use Bulk Check URLs before summit day to catch broken links or placeholder values early.",
    ],
  },
  {
    id: "content",
    navKey: "content",
    title: "Site Content CMS & Previews",
    audience: "Owner & Editor",
    category: "programme",
    summary:
      "Edit landing page headlines, status bar copy, pass descriptions, and schedule future content publishes with real-time phase & currency linting.",
    steps: [
      "Edit draft copy for any content block and preview the public site using Preview Token (Waitlist, Open, Live, After) before publishing.",
      "The built-in linter prevents accidental Naira price leaks in Waitlist copy and catches unclosed placeholder braces.",
    ],
    tips: [
      "Every published change creates a version snapshot so you can restore previous copy in one click.",
    ],
  },
  {
    id: "settings",
    navKey: "settings",
    title: "Settings, Admin Roles & Clean Database Reset",
    audience: "Owner (Full Control) · Finance (Payout View)",
    category: "system",
    summary:
      "Add or deactivate staff admins, configure bank payout info, run health checks, download full JSON backups, and perform a Clean Database Reset before launch.",
    steps: [
      "Team & Roles: Invite team members by Google UID + email with scoped permissions (Editor, Ops, Finance, Support).",
      "Clean Database Reset (Danger Zone): Wipe test attendees, Paystack orders, referrals, inquiries, or optionally sponsors/programme/audit logs cleanly in one operation.",
      "Download Full JSON Backup anytime before running a destructive cleanup.",
    ],
    tips: [
      "Resetting Attendees & Payments automatically restores Free, Standard, and Pro remaining seat counters back to your configured caps.",
    ],
  },
];

const QUICK_LAUNCH_CHECKLIST = [
  {
    step: "01",
    title: "Clean any test records",
    detail: "Run Settings -> Danger Zone -> Reset Database Clean so old sandbox sign-ups don't skew counts.",
    nav: "settings" as AdminNavKey,
  },
  {
    step: "02",
    title: "Set up Programme & Speakers",
    detail: "Add your sessions, speakers, and moderators under Programme. Mark ready ones Published.",
    nav: "programme" as AdminNavKey,
  },
  {
    step: "03",
    title: "Choose Paid Passes vs Free Summit Mode",
    detail: "Toggle Free Summit Mode ON (₦0 all-access, payments off) or configure Naira prices in Tickets & Seats.",
    nav: "phase" as AdminNavKey,
  },
  {
    step: "04",
    title: "Add Access Links (YouTube, Zoom, Replays)",
    detail: "Fill in live links inside Access Links and click Preview Vault to verify the attendee experience.",
    nav: "links" as AdminNavKey,
  },
  {
    step: "05",
    title: "Open Registration & Share",
    detail: "Move Phase from Waitlist -> Open (or Live on summit day) in Launch & Phase.",
    nav: "phase" as AdminNavKey,
  },
];

export function ConsoleGuideScreen({
  onNavigate,
}: {
  onNavigate: (tab: AdminNavKey) => void;
}) {
  const { role, config } = useAdminConsole();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"all" | GuideModule["category"]>("all");

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_MODULES.filter((m) => {
      if (category !== "all" && m.category !== category) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.steps.some((s) => s.toLowerCase().includes(q)) ||
        m.tips.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [category, search]);

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Overview · Documentation"
        title="Admin Console Guide & Walkthrough"
        subtitle="Step-by-step operating manual for every module, role permission, Free Summit toggle, and launch workflow."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="purple">
              Signed in as {role ? ROLE_LABELS[role] : "Admin"}
            </StatusPill>
            <StatusPill tone={config.freeSummitMode ? "green" : "neutral"}>
              {config.freeSummitMode ? "Free Summit Mode ON" : `Phase: ${config.phase.toUpperCase()}`}
            </StatusPill>
          </div>
        }
      />

      {/* Quick Launch Walkthrough */}
      <Card
        kicker="5-Step Launch Walkthrough"
        title="From Setup to Live Summit Day"
        right={
          canAccessNav(role, "phase") ? (
            <button
              type="button"
              onClick={() => onNavigate("phase")}
              className={ADMIN_BTN_PRIMARY}
            >
              Open Launch &amp; Phase →
            </button>
          ) : null
        }
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {QUICK_LAUNCH_CHECKLIST.map((item) => {
            const allowed = canAccessNav(role, item.nav);
            return (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-lg border border-black/15 bg-[#fafafa] p-3.5"
              >
                <div>
                  <span className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                    Step {item.step}
                  </span>
                  <h3 className="mt-1 font-space-grotesk text-[14px] font-bold text-black">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 font-switzer text-[13px] leading-[1.45] text-black/75">
                    {item.detail}
                  </p>
                </div>
                {allowed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.nav)}
                    className="mt-3 w-fit cursor-pointer font-space-mono text-[11px] font-bold uppercase text-[#6408cd] underline underline-offset-4 hover:text-black"
                  >
                    Go there →
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Role Permissions Matrix Summary */}
      <Card kicker="Security & Access" title="Role Permissions & High-Risk Safeguards">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              r: "Owner",
              desc: "Full access: phase transitions, Free Summit Mode, pricing, clean DB reset, roles, refunds & exports.",
            },
            {
              r: "Editor",
              desc: "Programme (sessions, speakers, moderators), Site Content CMS, Sponsor public profiles & Email templates.",
            },
            {
              r: "Ops",
              desc: "Kill switches, Free Summit Mode toggle, Attendees, Comp passes, Studios, Access Links & Broadcast emails.",
            },
            {
              r: "Finance",
              desc: "Orders, Paystack verify, Refunds & PS_REF ledger sync, Settlements, Sponsor invoices & Finance exports.",
            },
            {
              r: "Support",
              desc: "Read attendees & orders, reset guest OTP locks, and resend individual access links via email.",
            },
          ].map((item) => (
            <div key={item.r} className="rounded-lg border border-black/10 bg-white p-3">
              <p className="font-space-grotesk text-[14px] font-bold text-black">{item.r}</p>
              <p className="mt-1 font-switzer text-[13px] leading-[1.4] text-black/70">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 font-switzer text-[13px] text-black/65">
          Tip: High-risk actions (phase transitions, toggling payments / Free Summit Mode, refunds, and database resets) require a Google sign-in within the last 30 minutes and record an entry in the immutable Audit Log.
        </p>
      </Card>

      {/* Search & Filter Module Guides */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All Modules"],
              ["lifecycle", "Lifecycle & Free Mode"],
              ["programme", "Programme & Sponsors"],
              ["money", "Tickets, Orders & Refunds"],
              ["comms", "Links & Emails"],
              ["system", "Settings & DB Reset"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`cursor-pointer rounded-md border px-3 py-1.5 font-space-grotesk text-[13px] font-medium transition-colors ${
                category === id
                  ? "border-black bg-[#121212] text-[#e2ff51]"
                  : "border-black/15 bg-white text-black/75 hover:border-black/40"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter guide (e.g. refund, free, sponsor, speaker)..."
          className={`${ADMIN_INPUT} max-w-[320px]`}
        />
      </div>

      {/* Detailed Module Cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        {filteredModules.map((mod) => {
          const allowed = canAccessNav(role, mod.navKey);
          return (
            <Card
              key={mod.id}
              kicker={mod.audience}
              title={mod.title}
              right={
                allowed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(mod.navKey)}
                    className={ADMIN_BTN_OUTLINE}
                  >
                    Open →
                  </button>
                ) : (
                  <StatusPill tone="neutral">Restricted to other roles</StatusPill>
                )
              }
            >
              <p className="font-switzer text-[14px] leading-[1.5] text-black/80">
                {mod.summary}
              </p>

              <div className="mt-4 space-y-2">
                <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                  How to use
                </p>
                <ul className="space-y-1.5">
                  {mod.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 font-switzer text-[13px] leading-[1.45] text-black/85"
                    >
                      <span className="mt-0.5 font-space-mono text-[11px] font-bold text-black/50">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {mod.tips.length > 0 ? (
                <div className="mt-4 rounded-lg border border-[#6408cd]/20 bg-[#f4ebff]/50 p-3">
                  <p className="font-space-mono text-[11px] font-bold uppercase text-[#6408cd]">
                    Operational Tips
                  </p>
                  <ul className="mt-1 space-y-1">
                    {mod.tips.map((tip, idx) => (
                      <li key={idx} className="font-switzer text-[13px] text-black/80">
                        • {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>

      {filteredModules.length === 0 ? (
        <Card title="No matching guide sections">
          <p className="font-switzer text-[14px] text-black/65">
            Try clearing your search filter to view all documentation modules.
          </p>
        </Card>
      ) : null}

      {/* Deployment & Troubleshooting Cheat Sheet */}
      <Card kicker="Troubleshooting" title="Deployment, Environment & Common Fixes">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-black/15 p-3.5">
            <p className="font-space-grotesk text-[14px] font-bold text-black">
              1. Admin Sign-in / 500 Errors on Vercel
            </p>
            <p className="mt-1 font-switzer text-[13px] leading-[1.45] text-black/75">
              Ensure <code className="font-space-mono text-[12px]">/api/*</code> routes resolve to the serverless bundle and that your Google Firebase domain is listed under Firebase Auth -&gt; Settings -&gt; Authorized domains.
            </p>
          </div>
          <div className="rounded-lg border border-black/15 p-3.5">
            <p className="font-space-grotesk text-[14px] font-bold text-black">
              2. Paystack &amp; Email Keys
            </p>
            <p className="mt-1 font-switzer text-[13px] leading-[1.45] text-black/75">
              Set <code className="font-space-mono text-[12px]">PAYSTACK_SECRET_KEY</code> and{" "}
              <code className="font-space-mono text-[12px]">RESEND_API_KEY</code> in your hosting environment variables. Without them, checkout runs in sandbox mode and emails stay in queue logs.
            </p>
          </div>
          <div className="rounded-lg border border-black/15 p-3.5">
            <p className="font-space-grotesk text-[14px] font-bold text-black">
              3. Refund Ledger Out of Sync?
            </p>
            <p className="mt-1 font-switzer text-[13px] leading-[1.45] text-black/75">
              If a refund was issued directly in Paystack, open <strong>Refunds</strong> and use{" "}
              <strong>Sync Already-Refunded (PS_REF_*)</strong> to reconcile the attendee pass and seat counters in one click.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
