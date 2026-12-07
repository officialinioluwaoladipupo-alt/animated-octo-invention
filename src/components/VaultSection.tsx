import { useState, type FormEvent } from "react";
import { LIMITS } from "../config";
import { useFlow } from "../flow";
import { useSummit } from "../store";
import { downloadReferralBonusPackHtml } from "./ShareCardGenerator";
import { Button, Display, SectionLabel } from "./ui";

function safeUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function downloadCertificateHtml(
  displayName: string,
  discipline: string,
  organization: string,
  summitDate = "Fri–Sat 17–18 Sep 2027",
  summitYear = "2027",
) {
  const safeName = (displayName || "Summit Participant").replace(/[<>&"]/g, "");
  const safeRole = [discipline, organization].filter(Boolean).join(" · ").replace(/[<>&"]/g, "");
  const safeSummitDate = summitDate.replace(/[<>&"]/g, "");
  const safeYear = summitYear.replace(/[<>&"]/g, "");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Certificate of Attendance — [CTRL] + BUILD ${safeYear}</title>
<style>
  body { margin: 0; padding: 48px; background: #f6f6f6; font-family: system-ui, -apple-system, sans-serif; color: #121212; }
  .cert { max-width: 820px; margin: 0 auto; background: #ffffff; border: 2px solid #121212; padding: 56px; position: relative; }
  .bar { height: 10px; background: #e2ff52; border-bottom: 1px solid #121212; margin: -56px -56px 40px; }
  .kicker { font-family: monospace; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: #6408cd; }
  h1 { font-size: 42px; margin: 16px 0 8px; letter-spacing: -0.02em; }
  .name { font-size: 34px; font-weight: 700; margin: 28px 0 6px; border-bottom: 2px solid #121212; padding-bottom: 10px; }
  .meta { font-family: monospace; font-size: 13px; text-transform: uppercase; color: #555; }
  .body { margin-top: 24px; font-size: 16px; line-height: 1.6; max-width: 58ch; }
  .footer { margin-top: 48px; display: flex; justify-content: space-between; font-family: monospace; font-size: 12px; text-transform: uppercase; border-top: 1px solid #ddd; padding-top: 16px; }
  @media print { body { background: #fff; padding: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="cert">
    <div class="bar"></div>
    <p class="kicker">[CTRL] + BUILD ${safeYear} · CERTIFICATE OF ATTENDANCE</p>
    <h1>Pan-African AEC Technology Summit</h1>
    <p class="meta">Presented to</p>
    <p class="name">${safeName}</p>
    ${safeRole ? `<p class="meta">${safeRole}</p>` : ""}
    <p class="body">For attending the ${safeYear} [CTRL] + BUILD Virtual Summit (${safeSummitDate}) covering AI, BIM, site capture, digital twins, industrialised building and construction fintech across Africa.</p>
    <div class="footer">
      <span>The Thinking Architect LTD</span>
      <span>${safeSummitDate} · Virtual</span>
    </div>
  </div>
  <p class="no-print" style="text-align:center;margin-top:24px;">
    <button onclick="window.print()" style="background:#121212;color:#e2ff51;border:none;padding:12px 24px;font-weight:bold;cursor:pointer;">Save as PDF / Print</button>
  </p>
</body>
</html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ctrl-build-${safeYear}-certificate.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function VaultSection() {
  const store = useSummit();
  const { open } = useFlow();
  const [notifyEmail, setNotifyEmail] = useState(store.user?.email ?? "");
  const [savingNotify, setSavingNotify] = useState(false);
  const [notified, setNotified] = useState(false);

  if (store.phase !== "after") return null;

  const freeMode = store.configFlags.freeSummitMode;
  const isStandardOrPro =
    store.attendee.status === "paid_standard" ||
    store.attendee.status === "paid_pro" ||
    (freeMode && store.attendee.status === "free_live");
  const isPro = store.attendee.status === "paid_pro";
  const reportHref = safeUrl(store.vaultStandard?.reportUrl);
  const mainSessionsCount =
    store.sessions.filter((s) => s.day !== "Build Day" && s.n !== "BD").length ||
    store.sessions.length ||
    6;

  async function handleNotify(e: FormEvent) {
    e.preventDefault();
    if (!LIMITS.emailPattern.test(notifyEmail.trim())) {
      store.toast("Enter a valid email address.", "error");
      return;
    }
    setSavingNotify(true);
    try {
      const ok = await store.subscribeNextEdition(notifyEmail);
      if (ok) setNotified(true);
    } finally {
      setSavingNotify(false);
    }
  }

  const vaultRows: {
    item: string;
    detail: string;
    proOnly?: boolean;
    url?: string | null;
    onAction?: () => void;
    actionLabel?: string;
  }[] = [
    {
      item: `Replays (${mainSessionsCount} sessions)`,
      detail: "Full indexed recordings of Day 1 & Day 2",
      url: safeUrl(store.vaultStandard?.replayPlaylistUrl),
    },
    {
      item: "Tear-Down slide pack",
      detail: "Tool stacks, costs and firm notes from all sessions",
      url: safeUrl(store.vaultStandard?.resourcePackUrl),
    },
    {
      item: "Workshop",
      detail: store.vaultStandard?.certificateNote || "Post-summit workflow workshop access",
      url: safeUrl(store.vaultStandard?.workshopJoinUrl),
    },
    {
      item: "Downloads",
      detail: "Templates, checklists and starter files",
      url: safeUrl(store.vaultStandard?.resourcePackUrl),
    },
    {
      item: "Certificate",
      detail: `Personalised certificate for ${store.attendee.displayName || "attendee"}`,
      onAction: () => {
        downloadCertificateHtml(
          store.attendee.displayName || store.user?.displayName || "",
          store.attendee.discipline,
          store.attendee.organization,
          store.summitDate,
          store.summitYear,
        );
        store.toast("Certificate downloaded — open it to print or save as PDF.", "success");
      },
      actionLabel: "Download PDF",
    },
    ...(reportHref
      ? [
          {
            item: "Report",
            detail: `State of African AEC Tech (${store.summitYear})`,
            url: reportHref,
          },
        ]
      : []),
    {
      item: "Speaker & Founder Roundtable",
      detail: store.vaultPro?.roundtableSchedule || "Private live roundtable recording & notes",
      proOnly: true,
      url: isPro ? safeUrl(store.vaultPro?.roundtableUrl) : null,
    },
    {
      item: "Builder Directory",
      detail: "Verified directory of African AEC practitioners & founders",
      proOnly: true,
      url: isPro ? safeUrl(store.vaultPro?.directoryUrl) : null,
    },
    ...(store.attendee.referralUnlocked
      ? [
          {
            item: "Ambassador Bonus Starter Kit (3/3)",
            detail: "Practice Tech Audit, Low-Bandwidth BIM Protocol & AI Spec Prompts",
            onAction: () => {
              downloadReferralBonusPackHtml(
                store.attendee.displayName || store.user?.displayName || "",
                store.summitYear,
              );
              store.toast("Ambassador Bonus Kit downloaded.", "success");
            },
            actionLabel: "Download Kit",
          },
        ]
      : []),
  ];

  return (
    <section
      id="vault"
      className="border-t border-black/10 bg-[#f6f6f6] px-4 py-[56px] md:px-8 lg:px-[30px] lg:py-[88px]"
    >
      <div className="flex flex-col gap-5">
        <SectionLabel>PHASE 04 // YOUR VAULT</SectionLabel>
        <Display>Replays, packs and resources.</Display>
      </div>

      {isStandardOrPro ? (
        <div className="mt-10 overflow-x-auto border border-[#383838] bg-white">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#383838] bg-[#f4ebff] font-space-mono text-[12px] uppercase text-black">
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3 text-right">Status / Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/15">
              {vaultRows.map((row) => {
                const lockedForStandard = row.proOnly && !isPro;
                return (
                  <tr key={row.item} className="align-middle">
                    <td className="px-4 py-4 font-jost text-[20px] text-black">{row.item}</td>
                    <td className="px-4 py-4 font-switzer text-[15px] text-black/75">
                      {row.detail}
                    </td>
                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      {lockedForStandard ? (
                        <button
                          type="button"
                          onClick={() => open({ kind: "checkout", tier: "pro" })}
                          className="cursor-pointer border border-[#6408cd] bg-[#f4ebff] px-3 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#6408cd] transition-colors hover:bg-[#6408cd] hover:text-white"
                        >
                          PRO ONLY — UPGRADE
                        </button>
                      ) : row.onAction ? (
                        <button
                          type="button"
                          onClick={row.onAction}
                          className="cursor-pointer bg-[#121212] px-3.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white"
                        >
                          {row.actionLabel || "AVAILABLE"}
                        </button>
                      ) : row.url ? (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block bg-[#121212] px-3.5 py-1.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] transition-colors hover:bg-[#6408cd] hover:text-white"
                        >
                          AVAILABLE — OPEN →
                        </a>
                      ) : (
                        <span className="inline-block border border-black/20 px-3 py-1.5 font-space-mono text-[12px] uppercase text-black/70">
                          AVAILABLE · LINK IN MY PASS
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {store.attendee.referralUnlocked ? (
            <div className="flex flex-col gap-3 border border-[#121212] bg-[#e2ff51] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-space-mono text-[12px] font-bold uppercase text-black">
                  3/3 Ambassador Bonus Unlocked
                </p>
                <p className="mt-1 font-jost text-[22px] text-black">
                  Pan-African AEC Tech Stack &amp; BIM Readiness Starter Kit
                </p>
              </div>
              <Button
                type="button"
                onClick={() => {
                  downloadReferralBonusPackHtml(
                    store.attendee.displayName || store.user?.displayName || "",
                    store.summitYear,
                  );
                  store.toast("Ambassador Bonus Kit downloaded.", "success");
                }}
              >
                Download Bonus Kit →
              </Button>
            </div>
          ) : null}

          <div className="border border-[#383838] bg-white p-6">
            <p className="font-jost text-[26px] leading-snug text-black">
              {freeMode
                ? `Unlock the full ${store.summitYear} Vault free.`
                : `Unlock the full ${store.summitYear} Vault.`}
            </p>
            <p className="mt-2 max-w-[56ch] font-switzer text-[16px] leading-[1.45] text-black/80">
              Get instant access to all {mainSessionsCount} session replays, the Tear-Down slide
              pack, the post-summit workshop, downloadable templates and your certificate of
              attendance.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              {freeMode ? (
                <Button type="button" onClick={() => open({ kind: "free" })}>
                  Unlock vault free — ₦0
                </Button>
              ) : (
                <>
                  <Button type="button" onClick={() => open({ kind: "checkout", tier: "standard" })}>
                    Unlock replays — Standard ({store.priceFor("standard")?.amount ? `₦${store.priceFor("standard")!.amount.toLocaleString("en-NG")}` : "₦3,500"})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => open({ kind: "checkout", tier: "pro" })}
                  >
                    Get Pro —{" "}
                    {store.priceFor("pro")
                      ? `₦${(store.priceFor("pro")!.referralDiscountApplied ? store.priceFor("pro")!.referralDiscountedAmount : store.priceFor("pro")!.amount).toLocaleString("en-NG")}`
                      : "₦10,000"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Conditional State of African AEC Tech report block — shown only when real URL exists */}
      {reportHref ? (
        <div className="mt-8 border border-[#6408cd] bg-[#f4ebff] p-6">
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            {store.summitYear} Report
          </p>
          <h3 className="mt-2 font-jost text-[28px] leading-tight text-black">
            State of African AEC Tech ({store.summitYear})
          </h3>
          <p className="mt-2 max-w-[54ch] font-switzer text-[15px] text-black/80">
            Findings across participating studios, tool adoption benchmarks, and summit session
            notes.
          </p>
          <a
            href={reportHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-block bg-[#121212] px-4 py-2.5 font-space-grotesk text-[14px] font-bold uppercase text-[#e2ff51] hover:bg-black"
          >
            Read the {store.summitYear} report →
          </a>
        </div>
      ) : null}

      {/* Next edition notify block */}
      <div className="mt-10 border border-[#383838] bg-white p-6 lg:p-8">
        <div className="grid gap-6 md:grid-cols-2 md:items-center">
          <div>
            <p className="font-space-mono text-[12px] uppercase text-[#6408cd]">Next edition</p>
            <h3 className="mt-2 font-jost text-[28px] leading-tight text-black">
              Get notified when the next edition opens.
            </h3>
            <p className="mt-2 font-switzer text-[15px] text-black/75">
              One email when dates, programme and early-bird passes go live.
            </p>
          </div>
          {notified ? (
            <p className="border border-[#6408cd] bg-[#f4ebff] px-4 py-3 font-space-mono text-[13px] text-[#6408cd]">
              ✓ You&apos;re on the list ({notifyEmail}).
            </p>
          ) : (
            <form onSubmit={handleNotify} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="email"
                required
                value={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.value)}
                placeholder="you@studio.com"
                aria-label="Email for next edition notifications"
                className="flex-1 border border-[#383838] bg-white px-3 py-2.5 font-space-mono text-[13px] text-black outline-none focus:border-[#6408cd]"
              />
              <Button type="submit" disabled={savingNotify}>
                {savingNotify ? "Saving…" : "Notify me"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
