import { useEffect, useRef, useState } from "react";
import { CANONICAL_SHARE_HOST } from "../config";
import { useSummit } from "../store";
import { Button } from "./ui";

export function downloadReferralBonusPackHtml(displayName: string, summitYear = "2027") {
  const safeName = (displayName || "AEC Ambassador").replace(/[<>&"]/g, "");
  const safeYear = (summitYear || "2027").replace(/[<>&"]/g, "");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Bonus Starter Kit — [CTRL] + BUILD ${safeYear} Ambassador</title>
<style>
  body { margin: 0; padding: 40px; background: #f6f6f6; font-family: system-ui, -apple-system, sans-serif; color: #121212; }
  .sheet { max-width: 840px; margin: 0 auto; background: #fff; border: 2px solid #121212; padding: 48px; }
  .bar { height: 10px; background: #e2ff51; border-bottom: 1px solid #121212; margin: -48px -48px 32px; }
  .kicker { font-family: monospace; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #6408cd; letter-spacing: 0.06em; }
  h1 { font-size: 34px; margin: 12px 0 8px; letter-spacing: -0.02em; }
  h2 { font-size: 20px; margin: 28px 0 10px; border-bottom: 1px solid #ddd; padding-bottom: 6px; }
  p, li { font-size: 15px; line-height: 1.55; color: #222; }
  ul { padding-left: 20px; }
  .box { background: #f4ebff; border-left: 4px solid #6408cd; padding: 14px 18px; margin: 20px 0; font-size: 14px; }
  @media print { body { background: #fff; padding: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="bar"></div>
    <p class="kicker">[CTRL] + BUILD ${safeYear} · 3/3 AMBASSADOR BONUS RESOURCE PACK</p>
    <h1>Pan-African AEC Tech Stack &amp; BIM Readiness Kit</h1>
    <p>Unlocked exclusively for <strong>${safeName}</strong> for bringing 3+ colleagues into [CTRL] + BUILD.</p>
    <div class="box">
      <strong>Includes:</strong> Practice Tool Audit Matrix, Low-Bandwidth BIM Collaboration Checklist, AI Concept &amp; Spec Workflow Prompts, and Site Capture ROI Estimator.
    </div>
    <h2>1. 30-Day Practice Tech Audit</h2>
    <ul>
      <li>Map every stage from brief &amp; concept to tender, construction admin, and handover.</li>
      <li>Measure per-seat software cost in local currency vs. hours saved weekly per project team.</li>
      <li>Flag file-handoff bottlenecks between architects, structural engineers, QS, and contractors.</li>
    </ul>
    <h2>2. Low-Bandwidth BIM &amp; CDE Field Protocol</h2>
    <ul>
      <li>Standardise lightweight federated NWD / IFC views synced offline before site visits.</li>
      <li>Separate sheet-publishing branches from heavy model authoring files over mobile data.</li>
      <li>Use timestamped WhatsApp-compatible photo logs mapped back to gridlines &amp; RFIs.</li>
    </ul>
    <h2>3. Practical AI Prompts for African AEC Teams</h2>
    <ul>
      <li><strong>Spec Review:</strong> Cross-check BOQ line items against architectural drawings for missing schedules.</li>
      <li><strong>Site Report Synthesis:</strong> Turn raw voice notes from site engineers into structured weekly client minutes.</li>
      <li><strong>Regulatory Pre-Check:</strong> Summarise setback, parking, and fire-egress compliance notes per municipality.</li>
    </ul>
    <p style="margin-top:32px;font-family:monospace;font-size:12px;color:#555;">Published by The Thinking Architect LTD · [CTRL] + BUILD ${safeYear}</p>
  </div>
  <p class="no-print" style="text-align:center;margin-top:20px;">
    <button onclick="window.print()" style="background:#121212;color:#e2ff51;border:none;padding:12px 24px;font-weight:bold;cursor:pointer;">Save as PDF / Print</button>
  </p>
</body>
</html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ctrl-build-${safeYear}-ambassador-starter-kit.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function ShareCardGenerator() {
  const { attendee, summitYear, summitDate, toast } = useSummit();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aspect, setAspect] = useState<"square" | "landscape">("landscape");

  const passLabel =
    attendee.status === "paid_pro"
      ? "PRO PASS"
      : attendee.status === "paid_standard"
        ? "STANDARD PASS"
        : attendee.status === "free_live"
          ? "FREE PASS"
          : "EARLY ACCESS LIST";

  const locationLabel = [attendee.localCity, attendee.city].filter(Boolean).join(", ") || "Pan-African";
  const roleLabel = [attendee.discipline || "AEC Builder", attendee.organization]
    .filter(Boolean)
    .join(" · ");
  const refUrl = attendee.referralCode
    ? `${CANONICAL_SHARE_HOST}/?ref=${attendee.referralCode}`
    : CANONICAL_SHARE_HOST;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = aspect === "square" ? 1080 : 1200;
    const height = aspect === "square" ? 1080 : 630;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Background
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, width, height);

    // Subtle architectural drafting grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    const step = aspect === "square" ? 90 : 75;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Outer double accent bar
    ctx.fillStyle = "#e2ff51";
    ctx.fillRect(0, 0, width, 16);
    ctx.fillStyle = "#6408cd";
    ctx.fillRect(0, height - 12, width, 12);

    const pad = aspect === "square" ? 72 : 64;

    // Top row: wordmark + date
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px monospace";
    ctx.fillText(`[CTRL] + BUILD ${summitYear}`, pad, pad + 34);

    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.font = "20px monospace";
    const dateText = `${summitDate.toUpperCase()} · VIRTUAL`;
    const dateW = ctx.measureText(dateText).width;
    ctx.fillText(dateText, width - pad - dateW, pad + 32);

    // Divider line
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, pad + 64);
    ctx.lineTo(width - pad, pad + 64);
    ctx.stroke();

    // Status & Ambassador badges (sharp rectangular structural tags)
    let badgeX = pad;
    const badgeY = pad + 92;

    ctx.fillStyle = "#6408cd";
    ctx.font = "bold 18px monospace";
    const passW = ctx.measureText(passLabel).width + 36;
    ctx.fillRect(badgeX, badgeY, passW, 40);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(passLabel, badgeX + 18, badgeY + 26);
    badgeX += passW + 16;

    if (attendee.referralUnlocked) {
      const vipLabel = "VIP AMBASSADOR · 3/3";
      ctx.font = "bold 18px monospace";
      const vipW = ctx.measureText(vipLabel).width + 36;
      ctx.fillStyle = "#e2ff51";
      ctx.fillRect(badgeX, badgeY, vipW, 40);
      ctx.fillStyle = "#121212";
      ctx.fillText(vipLabel, badgeX + 18, badgeY + 26);
    }

    // Hero declaration: I'M ATTENDING
    const heroY = badgeY + (aspect === "square" ? 132 : 106);
    ctx.fillStyle = "#e2ff51";
    ctx.font = aspect === "square" ? "bold 84px sans-serif" : "bold 62px sans-serif";
    ctx.fillText("I'M ATTENDING.", pad, heroY);

    // Attendee Name
    const nameFontSize = aspect === "square" ? 64 : 52;
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${nameFontSize}px sans-serif`;
    const nameLines = wrapText(
      ctx,
      attendee.displayName || "Pan-African AEC Builder",
      width - pad * 2,
    ).slice(0, 2);
    let cursorY = heroY + (aspect === "square" ? 110 : 82);
    for (const line of nameLines) {
      ctx.fillText(line, pad, cursorY);
      cursorY += nameFontSize + 10;
    }

    // Discipline & Org
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = aspect === "square" ? "30px sans-serif" : "24px sans-serif";
    const roleLines = wrapText(ctx, roleLabel, width - pad * 2).slice(0, 2);
    cursorY += 8;
    for (const line of roleLines) {
      ctx.fillText(line, pad, cursorY);
      cursorY += aspect === "square" ? 40 : 32;
    }

    // Location tag
    ctx.fillStyle = "#d5b6fa";
    ctx.font = aspect === "square" ? "bold 24px monospace" : "bold 20px monospace";
    ctx.fillText(`FROM ${locationLabel.toUpperCase()}`, pad, cursorY + 18);

    // Bottom footer box with referral CTA
    const footerH = aspect === "square" ? 148 : 112;
    const footerY = height - pad - footerH;
    ctx.fillStyle = "#1c1c1c";
    ctx.fillRect(pad, footerY, width - pad * 2, footerH);
    ctx.strokeStyle = "#e2ff51";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, footerY, width - pad * 2, footerH);

    ctx.fillStyle = "#e2ff51";
    ctx.font = "bold 18px monospace";
    ctx.fillText("PAN-AFRICAN AEC TECHNOLOGY SUMMIT · JOIN ME AT:", pad + 26, footerY + 38);

    ctx.fillStyle = "#ffffff";
    ctx.font = aspect === "square" ? "bold 26px monospace" : "bold 22px monospace";
    ctx.fillText(refUrl, pad + 26, footerY + (aspect === "square" ? 94 : 80));

    // Corner CB block on right side of footer
    const boxSize = footerH - 28;
    const bx = width - pad - boxSize - 14;
    const by = footerY + 14;
    ctx.fillStyle = "#e2ff51";
    ctx.fillRect(bx, by, boxSize, boxSize);
    ctx.fillStyle = "#121212";
    ctx.font = "bold 26px monospace";
    const monogram = "C+B";
    const mw = ctx.measureText(monogram).width;
    ctx.fillText(monogram, bx + (boxSize - mw) / 2, by + boxSize / 2 + 9);
  }, [
    aspect,
    attendee.city,
    attendee.discipline,
    attendee.displayName,
    attendee.localCity,
    attendee.organization,
    attendee.referralUnlocked,
    locationLabel,
    passLabel,
    refUrl,
    roleLabel,
    summitDate,
    summitYear,
  ]);

  function downloadCard() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `ctrl-build-${summitYear}-attending-${aspect}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("Share badge PNG downloaded — ready for LinkedIn or X!", "success");
  }

  async function copySocialCaption() {
    const text = `I'm attending [CTRL] + BUILD ${summitYear} — the Pan-African AEC Technology Summit (${summitDate}, Virtual).${
      attendee.localCity || attendee.city
        ? ` Joining from ${locationLabel}!`
        : ""
    }\n\nJoin architects, BIM leads, engineers & AEC founders across the continent: https://${refUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      toast("Post caption & referral link copied.", "success");
    } catch {
      toast("Copy blocked by browser.", "error");
    }
  }

  return (
    <div className="space-y-3 border border-[#383838] bg-[#fafafa] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            “I&apos;m Attending” Share Card
          </p>
          <p className="font-switzer text-[13px] text-black/75">
            Download a branded badge with your name, role &amp; referral link.
          </p>
        </div>
        <div className="flex border border-[#383838] bg-white">
          <button
            type="button"
            onClick={() => setAspect("landscape")}
            className={`px-2.5 py-1 font-space-mono text-[11px] uppercase ${
              aspect === "landscape"
                ? "bg-[#121212] font-bold text-[#e2ff51]"
                : "text-black/70 hover:text-black"
            }`}
          >
            LinkedIn (16:9)
          </button>
          <button
            type="button"
            onClick={() => setAspect("square")}
            className={`px-2.5 py-1 font-space-mono text-[11px] uppercase ${
              aspect === "square"
                ? "bg-[#121212] font-bold text-[#e2ff51]"
                : "text-black/70 hover:text-black"
            }`}
          >
            X / Square (1:1)
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="block h-auto w-full border border-[#383838] bg-[#121212]"
      />

      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" onClick={downloadCard} className="w-full whitespace-nowrap">
          Download PNG Badge
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={copySocialCaption}
          className="w-full whitespace-nowrap"
        >
          Copy LinkedIn / X Post
        </Button>
      </div>
    </div>
  );
}
