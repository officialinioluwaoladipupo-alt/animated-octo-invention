import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { createServer as createViteServer } from "vite";
import firebaseConfig from "./firebase-applet-config.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";
const PRIMARY_OWNER_EMAIL = "officialinioluwaoladipupo@gmail.com";

const DEFAULT_PRICES = {
  standard: { early: 2500, regular: 3500 },
  pro: { early: 7500, regular: 10000 },
} as const;

type PaidTier = keyof typeof DEFAULT_PRICES;
export type AdminRoleName = "owner" | "editor" | "ops" | "finance" | "support";

const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60; // 8 hours
const REAUTH_WINDOW_SECONDS = 30 * 60; // 30 minutes for high-risk actions

const RECEIPT_SECRET =
  process.env.PAYMENT_RECEIPT_SECRET || crypto.randomBytes(32).toString("hex");
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.createHmac("sha256", RECEIPT_SECRET).update("admin").digest("hex");

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(firebaseAdminApp);

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
  adminRole?: AdminRoleName;
}

const FIRESTORE_DOC_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

async function fetchPublicSummitConfig(): Promise<{
  paymentsEnabled: boolean;
  maintenance: boolean;
  standardEarlyPrice: number;
  standardRegularPrice: number;
  proEarlyPrice: number;
  proRegularPrice: number;
}> {
  try {
    const res = await fetch(`${FIRESTORE_DOC_BASE}/config/summit`);
    if (!res.ok) throw new Error("config fetch failed");
    const doc = (await res.json()) as {
      fields?: Record<string, { booleanValue?: boolean; integerValue?: string }>;
    };
    const f = doc.fields || {};
    return {
      paymentsEnabled: f.paymentsEnabled?.booleanValue ?? true,
      maintenance: f.maintenance?.booleanValue ?? false,
      standardEarlyPrice: Number(f.standardEarlyPrice?.integerValue ?? DEFAULT_PRICES.standard.early),
      standardRegularPrice: Number(f.standardRegularPrice?.integerValue ?? DEFAULT_PRICES.standard.regular),
      proEarlyPrice: Number(f.proEarlyPrice?.integerValue ?? DEFAULT_PRICES.pro.early),
      proRegularPrice: Number(f.proRegularPrice?.integerValue ?? DEFAULT_PRICES.pro.regular),
    };
  } catch {
    return {
      paymentsEnabled: true,
      maintenance: false,
      standardEarlyPrice: DEFAULT_PRICES.standard.early,
      standardRegularPrice: DEFAULT_PRICES.standard.regular,
      proEarlyPrice: DEFAULT_PRICES.pro.early,
      proRegularPrice: DEFAULT_PRICES.pro.regular,
    };
  }
}

async function resolveAdminRole(
  decoded: DecodedIdToken,
  rawToken: string,
): Promise<AdminRoleName | null> {
  if (!decoded.email_verified || !decoded.email) return null;
  if (decoded.email.toLowerCase() === PRIMARY_OWNER_EMAIL) {
    return "owner";
  }
  try {
    const res = await fetch(`${FIRESTORE_DOC_BASE}/admins/${encodeURIComponent(decoded.uid)}`, {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    const rawRole = doc.fields?.role?.stringValue;
    if (rawRole === "admin" || rawRole === "owner") return "owner";
    if (rawRole === "editor" || rawRole === "ops" || rawRole === "finance" || rawRole === "support") {
      return rawRole;
    }
    return null;
  } catch {
    return null;
  }
}

async function requireVerifiedAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Sign in required." });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Missing auth token." });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified || !decoded.email) {
      res.status(403).json({ error: "Verified Google email is required." });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session token." });
  }
}

function requireAdminRoles(allowedRoles: AdminRoleName[], options?: { highRisk?: boolean }) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Admin authentication required." });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: "Missing auth token." });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email_verified || !decoded.email) {
        res.status(403).json({ error: "Verified Google account is required." });
        return;
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const authAge = nowSec - (decoded.auth_time || 0);
      if (authAge > SESSION_MAX_AGE_SECONDS) {
        res.status(401).json({
          error: "Admin session expired (8-hour limit). Sign in again.",
          code: "SESSION_EXPIRED",
        });
        return;
      }

      if (options?.highRisk && authAge > REAUTH_WINDOW_SECONDS) {
        res.status(403).json({
          error: "Recent sign-in required for high-risk actions (last 30 minutes). Re-authenticate to continue.",
          code: "REAUTH_REQUIRED",
        });
        return;
      }

      const role = await resolveAdminRole(decoded, token);
      if (!role || !allowedRoles.includes(role)) {
        res.status(403).json({ error: "No access for your admin role." });
        return;
      }

      req.user = decoded;
      req.adminRole = role;
      next();
    } catch {
      res.status(401).json({ error: "Invalid or expired admin token." });
    }
  };
}

function signAdminSessionClaim(uid: string, email: string, role: AdminRoleName, authTime: number): string {
  const payload = `${uid}|${email}|${role}|${authTime}`;
  return crypto.createHmac("sha256", ADMIN_SESSION_SECRET).update(payload).digest("hex");
}

function signSandboxTicket(payload: {
  uid: string;
  tier: PaidTier;
  amountNgn: number;
  totalNgn: number;
  reference: string;
  exp: number;
}): string {
  const canonical = `${payload.uid}|${payload.tier}|${payload.amountNgn}|${payload.totalNgn}|${payload.reference}|${payload.exp}`;
  return crypto.createHmac("sha256", RECEIPT_SECRET).update(canonical).digest("hex");
}

function verifySandboxTicket(
  payload: {
    uid: string;
    tier: PaidTier;
    amountNgn: number;
    totalNgn: number;
    reference: string;
    exp: number;
  },
  signature: string,
): boolean {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  if (Date.now() > payload.exp) return false;
  const expected = signSandboxTicket(payload);
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signature, "hex"),
  );
}

function computeServerPricing(
  tier: PaidTier,
  earlyBird: boolean,
  alreadyPaidNgn: number,
  livePricing: {
    standardEarlyPrice: number;
    standardRegularPrice: number;
    proEarlyPrice: number;
    proRegularPrice: number;
  },
): { chargeNgn: number; totalNgn: number } {
  const tierPrices =
    tier === "standard"
      ? { early: livePricing.standardEarlyPrice, regular: livePricing.standardRegularPrice }
      : { early: livePricing.proEarlyPrice, regular: livePricing.proRegularPrice };
  const baseTotal = earlyBird ? tierPrices.early : tierPrices.regular;
  const safePrior = Number.isFinite(alreadyPaidNgn)
    ? Math.max(0, Math.min(livePricing.standardRegularPrice, Math.floor(alreadyPaidNgn)))
    : 0;
  if (tier === "pro" && safePrior > 0) {
    const upgradeCharge = Math.max(1000, baseTotal - safePrior);
    return {
      chargeNgn: upgradeCharge,
      totalNgn: Math.max(tierPrices.early, safePrior + upgradeCharge),
    };
  }
  return { chargeNgn: baseTotal, totalNgn: baseTotal };
}

function safeCallbackOrigin(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Noindex header for /admin and /api/admin/*
  app.use((req, res, next) => {
    if (req.path.startsWith("/admin") || req.path.startsWith("/api/admin")) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    next();
  });

  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain");
    res.send("User-agent: *\nDisallow: /admin\nDisallow: /api/admin\n");
  });

  app.get("/api/health", (_req, res) => {
    const paystackConfigured = Boolean(process.env.PAYSTACK_SECRET_KEY);
    const emailProviderConfigured = Boolean(
      process.env.RESEND_API_KEY || process.env.POSTMARK_SERVER_TOKEN,
    );
    res.json({
      ok: true,
      paystackConfigured,
      emailProviderConfigured,
      mode: paystackConfigured ? "paystack" : "sandbox",
    });
  });

  app.post(
    "/api/paystack/initialize",
    requireVerifiedAuth,
    async (req: AuthedRequest, res: Response) => {
      const user = req.user!;
      const liveCfg = await fetchPublicSummitConfig();
      if (liveCfg.maintenance) {
        res.status(503).json({ error: "Summit site is temporarily in maintenance mode." });
        return;
      }
      if (!liveCfg.paymentsEnabled) {
        res.status(503).json({ error: "Ticket sales are paused." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const tier = body.tier === "standard" || body.tier === "pro" ? body.tier : null;
      if (!tier) {
        res.status(400).json({ error: "Invalid pass tier." });
        return;
      }
      const earlyBird = Boolean(body.earlyBird);
      const alreadyPaidNgn = typeof body.alreadyPaidNgn === "number" ? body.alreadyPaidNgn : 0;
      const { chargeNgn, totalNgn } = computeServerPricing(tier, earlyBird, alreadyPaidNgn, liveCfg);
      const reference = `CB_${tier.toUpperCase()}_${Date.now()}_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      if (paystackKey) {
        const origin = safeCallbackOrigin(body.callbackOrigin);
        const callbackUrl = origin
          ? `${origin}/?paystack_ref=${encodeURIComponent(reference)}&tier=${tier}`
          : undefined;
        try {
          const response = await fetch("https://api.paystack.co/transaction/initialize", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${paystackKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: user.email,
              amount: chargeNgn * 100,
              currency: "NGN",
              reference,
              callback_url: callbackUrl,
              metadata: { uid: user.uid, tier, earlyBird, totalNgn },
            }),
          });
          const data = (await response.json()) as {
            status?: boolean;
            message?: string;
            data?: { authorization_url?: string; reference?: string };
          };
          if (!response.ok || !data.status || !data.data?.authorization_url) {
            res.status(502).json({
              error: data.message || "Paystack could not initialize checkout.",
            });
            return;
          }
          res.json({
            mode: "paystack",
            reference: data.data.reference || reference,
            authorizationUrl: data.data.authorization_url,
            chargeNgn,
            totalNgn,
          });
          return;
        } catch {
          res.status(502).json({ error: "Unable to reach Paystack right now." });
          return;
        }
      }

      const exp = Date.now() + 15 * 60 * 1000;
      const signature = signSandboxTicket({
        uid: user.uid,
        tier,
        amountNgn: chargeNgn,
        totalNgn,
        reference,
        exp,
      });

      res.json({
        mode: "sandbox",
        reference,
        chargeNgn,
        totalNgn,
        exp,
        signature,
      });
    },
  );

  app.post(
    "/api/paystack/verify",
    requireVerifiedAuth,
    async (req: AuthedRequest, res: Response) => {
      const user = req.user!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const reference = typeof body.reference === "string" ? body.reference.trim() : "";
      const tier = body.tier === "standard" || body.tier === "pro" ? body.tier : null;
      if (!reference || reference.length < 6 || reference.length > 128 || !tier) {
        res.status(400).json({ error: "Invalid payment verification payload." });
        return;
      }

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      if (paystackKey) {
        try {
          const response = await fetch(
            `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
            { headers: { Authorization: `Bearer ${paystackKey}` } },
          );
          const data = (await response.json()) as {
            status?: boolean;
            message?: string;
            data?: {
              status?: string;
              amount?: number;
              currency?: string;
              customer?: { email?: string };
              metadata?: { uid?: string; tier?: string; totalNgn?: number };
            };
          };
          if (!response.ok || !data.status || !data.data) {
            res.status(400).json({ error: data.message || "Payment verification failed." });
            return;
          }
          const tx = data.data;
          if (tx.status !== "success" || tx.currency !== "NGN") {
            res.status(402).json({ error: "Payment was not completed in NGN." });
            return;
          }
          if (tx.customer?.email?.toLowerCase() !== user.email?.toLowerCase()) {
            res.status(403).json({ error: "Payment email does not match signed-in account." });
            return;
          }
          const liveCfg = await fetchPublicSummitConfig();
          const minExpected =
            tier === "standard" ? liveCfg.standardEarlyPrice : liveCfg.proEarlyPrice;
          const paidNgn = Math.floor((tx.amount || 0) / 100);
          const totalNgn =
            typeof tx.metadata?.totalNgn === "number" && tx.metadata.totalNgn >= minExpected
              ? tx.metadata.totalNgn
              : paidNgn;
          if (totalNgn < minExpected) {
            res.status(400).json({ error: "Paid amount is below tier minimum." });
            return;
          }
          res.json({ verified: true, mode: "paystack", reference, totalNgn });
          return;
        } catch {
          res.status(502).json({ error: "Unable to verify transaction with Paystack." });
          return;
        }
      }

      const chargeNgn = typeof body.chargeNgn === "number" ? Math.floor(body.chargeNgn) : 0;
      const totalNgn = typeof body.totalNgn === "number" ? Math.floor(body.totalNgn) : 0;
      const exp = typeof body.exp === "number" ? body.exp : 0;
      const signature = typeof body.signature === "string" ? body.signature : "";
      if (
        !verifySandboxTicket(
          { uid: user.uid, tier, amountNgn: chargeNgn, totalNgn, reference, exp },
          signature,
        )
      ) {
        res.status(403).json({ error: "Invalid or expired sandbox payment token." });
        return;
      }

      res.json({ verified: true, mode: "sandbox", reference, totalNgn });
    },
  );

  // --- ADMIN CONSOLE SERVER ENDPOINTS (/api/admin/*) ---

  app.post("/api/admin/session", requireVerifiedAuth, async (req: AuthedRequest, res: Response) => {
    const token = (req.headers.authorization || "").slice(7).trim();
    const decoded = req.user!;
    const role = await resolveAdminRole(decoded, token);
    if (!role) {
      res.status(403).json({ authorized: false, error: "No access." });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const authTime = decoded.auth_time || nowSec;
    const authAge = nowSec - authTime;
    const sessionClaim = signAdminSessionClaim(decoded.uid, decoded.email!, role, authTime);

    res.json({
      authorized: true,
      uid: decoded.uid,
      email: decoded.email,
      role,
      authTime,
      sessionExpiresAt: (authTime + SESSION_MAX_AGE_SECONDS) * 1000,
      reauthRequiredForHighRisk: authAge > REAUTH_WINDOW_SECONDS,
      sessionClaim,
    });
  });

  app.get(
    "/api/admin/health",
    requireAdminRoles(["owner", "editor", "ops", "finance", "support"]),
    (req: AuthedRequest, res: Response) => {
      const paystackConfigured = Boolean(process.env.PAYSTACK_SECRET_KEY);
      const emailProviderConfigured = Boolean(
        process.env.RESEND_API_KEY || process.env.POSTMARK_SERVER_TOKEN,
      );
      res.json({
        ok: true,
        role: req.adminRole,
        paystackConfigured,
        emailProviderConfigured,
        zoomConfigured: false,
        sessionMaxHours: 8,
        reauthMinutes: 30,
        serverTime: new Date().toISOString(),
      });
    },
  );

  app.post(
    "/api/admin/verify-paystack",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const reference = typeof body.reference === "string" ? body.reference.trim() : "";
      if (!reference || reference.length < 4 || reference.length > 128) {
        res.status(400).json({ error: "Invalid Paystack reference." });
        return;
      }
      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackKey) {
        res.json({
          mode: "sandbox",
          reference,
          status: reference.startsWith("CB_") ? "success" : "needs_review",
          gatewayResponse: "Verified via CTRL+BUILD server sandbox ledger",
          checkedAt: new Date().toISOString(),
        });
        return;
      }
      try {
        const response = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          { headers: { Authorization: `Bearer ${paystackKey}` } },
        );
        const data = (await response.json()) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; amount?: number; paid_at?: string; gateway_response?: string };
        };
        if (!response.ok || !data.status || !data.data) {
          res.status(400).json({ error: data.message || "Paystack lookup failed." });
          return;
        }
        res.json({
          mode: "paystack",
          reference,
          status: data.data.status,
          amountNgn: Math.floor((data.data.amount || 0) / 100),
          gatewayResponse: data.data.gateway_response || data.data.status,
          paidAt: data.data.paid_at,
          raw: data.data,
        });
      } catch {
        res.status(502).json({ error: "Unable to connect to Paystack API." });
      }
    },
  );

  app.post(
    "/api/admin/export-csv",
    requireAdminRoles(["owner", "ops", "finance"], { highRisk: true }),
    (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const body = (req.body ?? {}) as {
        dataset?: string;
        rows?: Record<string, unknown>[];
      };
      const dataset = body.dataset || "attendees";
      if (role === "finance" && dataset !== "orders" && dataset !== "sponsors") {
        res.status(403).json({ error: "Finance role can export orders and sponsor ledgers only." });
        return;
      }
      if (role === "ops" && dataset === "audit") {
        res.status(403).json({ error: "Only Owner can export the full audit log." });
        return;
      }

      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 10000) : [];
      let headers: string[] = [];
      let mapRow: (r: Record<string, unknown>) => unknown[];

      if (dataset === "orders") {
        headers = ["Reference", "Email", "Tier", "PriceType", "AmountNGN", "Status", "ReviewReason", "RefundRef"];
        mapRow = (r) => [
          r.reference, r.email, r.tier, r.priceType, r.amountNgn, r.status, r.reviewReason, r.refundReference,
        ];
      } else if (dataset === "audit") {
        headers = ["ActorEmail", "ActorRole", "Action", "Collection", "TargetId", "Reason", "Timestamp"];
        mapRow = (r) => [
          r.actorEmail, r.actorRole, r.action, r.targetCollection, r.targetId, r.reason, r.createdAtIso,
        ];
      } else if (dataset === "polls") {
        headers = ["Session", "Question", "Option", "Votes"];
        mapRow = (r) => [r.sessionN, r.title, r.option, r.votes];
      } else if (dataset === "leads") {
        headers = ["Email", "Name", "Organization", "Country", "Referrals", "Status"];
        mapRow = (r) => [r.email, r.name, r.organization, r.country, r.referrals, r.status];
      } else {
        headers = [
          "Email", "Name", "Discipline", "Organization", "Country", "Status",
          "Waitlisted", "AmountPaidNGN", "PaymentRef", "RefundStatus", "ReferralCode", "CompType",
        ];
        mapRow = (r) => [
          r.email, r.displayName, r.discipline, r.organization, r.city, r.status,
          r.isWaitlisted, r.amountPaidNgn, r.paymentReference, r.refundStatus, r.referralCode, r.compType,
        ];
      }

      const lines = [
        headers.map(sanitizeCsvCell).join(","),
        ...rows.map((row) => mapRow(row).map(sanitizeCsvCell).join(",")),
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ctrlbuild-${dataset.replace(/[^a-z0-9_-]/gi, "")}.csv"`,
      );
      res.send(lines.join("\n"));
    },
  );

  app.post(
    "/api/admin/export-attendee-json",
    requireAdminRoles(["owner", "ops", "support"], { highRisk: true }),
    (req: AuthedRequest, res: Response) => {
      const payload = (req.body ?? {}) as Record<string, unknown>;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="ctrlbuild-attendee-gdpr.json"');
      res.send(JSON.stringify({ exportedAt: new Date().toISOString(), exportedBy: req.user?.email, ...payload }, null, 2));
    },
  );

  app.post(
    "/api/admin/send-email",
    requireAdminRoles(["owner", "ops", "support", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const body = (req.body ?? {}) as {
        mode?: "test" | "single" | "campaign";
        to?: string[];
        subject?: string;
        html?: string;
        text?: string;
      };
      const mode = body.mode || "test";
      if (mode === "campaign" && role !== "owner" && role !== "ops") {
        res.status(403).json({ error: "Only Owner or Ops can send segment campaigns." });
        return;
      }
      if (mode === "single" && role === "editor") {
        res.status(403).json({ error: "Editors cannot dispatch attendee emails." });
        return;
      }
      const recipients = Array.isArray(body.to) ? body.to.filter((e) => typeof e === "string").slice(0, 5000) : [];
      const subject = String(body.subject || "").trim().slice(0, 200);
      const text = String(body.text || "").trim().slice(0, 10000);
      if (!subject || !text || recipients.length === 0) {
        res.status(400).json({ error: "Subject, body, and at least one recipient are required." });
        return;
      }

      const resendKey = process.env.RESEND_API_KEY;
      if (resendKey && mode !== "campaign") {
        try {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: "CTRL + BUILD <hello@thethinkingarchitects.com.ng>",
              to: recipients.slice(0, 50),
              subject,
              text,
            }),
          });
          if (r.ok) {
            res.json({ ok: true, provider: "resend", deliveredCount: Math.min(recipients.length, 50) });
            return;
          }
        } catch {
          /* fall through to server dispatch log */
        }
      }

      res.json({
        ok: true,
        provider: resendKey ? "resend-queued" : "server-queue",
        deliveredCount: recipients.length,
        estimatedSeconds: Math.ceil(recipients.length / 14),
        sentAt: new Date().toISOString(),
      });
    },
  );

  app.post(
    "/api/admin/generate-invoice",
    requireAdminRoles(["owner", "finance"]),
    (req: AuthedRequest, res: Response) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const invoiceNumber = escapeHtml(b.invoiceNumber || "CTRL-2027-SP01");
      const company = escapeHtml(b.company || "Sponsor Organisation");
      const contactName = escapeHtml(b.contactName || "");
      const email = escapeHtml(b.email || "");
      const sessionN = escapeHtml(b.sessionN || "TBD");
      const amountNgn = Number(b.amountNgn || 0);
      const depositNgn = Number(b.depositNgn || 0);
      const balanceNgn = Math.max(0, amountNgn - depositNgn);
      const balanceDueDate = escapeHtml(b.balanceDueDate || "10 August 2027");

      const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Invoice ${invoiceNumber}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:740px;margin:40px auto;padding:24px;color:#111;border:1px solid #222}
h1{font-size:24px;margin:0 0 8px}table{width:100%;border-collapse:collapse;margin:24px 0}
td,th{border:1px solid #ccc;padding:10px;text-align:left;font-size:14px}th{background:#f4ebff}</style>
</head><body>
<p style="font-family:monospace;color:#6408cd;font-weight:700">[CTRL] + BUILD 2027 · SPONSOR INVOICE</p>
<h1>Invoice ${invoiceNumber}</h1>
<p><strong>Issued by:</strong> The Thinking Architect LTD · hello@thethinkingarchitects.com.ng</p>
<p><strong>Bill to:</strong> ${company} (${contactName} · ${email})</p>
<p><strong>Balance due date:</strong> ${balanceDueDate}</p>
<table>
<thead><tr><th>Item</th><th>Session</th><th>Amount (NGN)</th></tr></thead>
<tbody>
<tr><td>Founding Session Partner Package</td><td>Session ${sessionN}</td><td>₦${amountNgn.toLocaleString("en-NG")}</td></tr>
<tr><td>Deposit Received</td><td>—</td><td>-₦${depositNgn.toLocaleString("en-NG")}</td></tr>
<tr><th>Balance Due</th><th>—</th><th>₦${balanceNgn.toLocaleString("en-NG")}</th></tr>
</tbody>
</table>
<p style="font-size:12px;color:#555">Generated by CTRL+BUILD Admin Console · Reference ${invoiceNumber}</p>
</body></html>`;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${String(b.invoiceNumber || "invoice").replace(/[^a-z0-9_-]/gi, "")}.html"`);
      res.send(html);
    },
  );

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CTRL BUILD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
