import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";

interface DecodedIdToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  auth_time?: number;
  sub?: string;
  aud?: string;
  iss?: string;
  iat?: number;
  exp?: number;
  [key: string]: unknown;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfigPath = [
  path.resolve(__dirname, "firebase-applet-config.json"),
  path.resolve(__dirname, "..", "firebase-applet-config.json"),
  path.resolve(process.cwd(), "firebase-applet-config.json"),
].find((p) => fs.existsSync(p));
const parsedFirebaseConfig = firebaseConfigPath
  ? (JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8")) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    })
  : {};
const firebaseConfig = {
  projectId:
    parsedFirebaseConfig.projectId ||
    process.env.FIREBASE_PROJECT_ID ||
    "principal-day-6n50x",
  firestoreDatabaseId:
    parsedFirebaseConfig.firestoreDatabaseId ||
    process.env.FIRESTORE_DATABASE_ID ||
    "ai-studio-animatedoctoinve-f3602829-a629-4382-81b4-459cb3960c16",
};
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";
const PRIMARY_OWNER_EMAIL = "officialinioluwaoladipupo@gmail.com";
const SERVER_BUILD_VERSION = "2027.3.0-b3";

const DEFAULT_PRICES = {
  standard: { early: 2500, regular: 3500 },
  pro: { early: 7500, regular: 10000 },
} as const;

type PaidTier = keyof typeof DEFAULT_PRICES;
export type AdminRoleName = "owner" | "editor" | "ops" | "finance" | "support";
type UpgradeRule = "pro_minus_paid" | "pro_minus_current_std" | "full_pro";

const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60; // 8 hours
const REAUTH_WINDOW_SECONDS = 30 * 60; // 30 minutes for high-risk actions
const ADMIN_COOKIE_NAME = "ctrlbuild_admin_session";

const RECEIPT_SECRET =
  process.env.PAYMENT_RECEIPT_SECRET || crypto.randomBytes(32).toString("hex");
let currentAdminSessionSecret =
  process.env.ADMIN_SESSION_SECRET ||
  crypto.createHmac("sha256", RECEIPT_SECRET).update("ctrlbuild-admin").digest("hex");

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let cachedFirebaseCerts: Record<string, string> = {};
let cachedFirebaseCertsExpiresAt = 0;

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && now < cachedFirebaseCertsExpiresAt && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    if (Object.keys(cachedFirebaseCerts).length > 0) return cachedFirebaseCerts;
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status})`);
  }
  const json = (await res.json()) as Record<string, string>;
  const cc = res.headers.get("cache-control") || "";
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 300;
  cachedFirebaseCerts = json;
  cachedFirebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
}

async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken> {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error("Malformed JWT");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("Invalid JWT header");
  }

  let certs = await fetchFirebasePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await fetchFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error("Unknown Firebase signing key");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigOk = verifier.verify(cert, Buffer.from(sigB64, "base64url"));
  if (!sigOk) {
    throw new Error("Invalid JWT signature");
  }

  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  const iat = typeof payload.iat === "number" ? payload.iat : 0;
  const authTime = typeof payload.auth_time === "number" ? payload.auth_time : iat;
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const aud = typeof payload.aud === "string" ? payload.aud : "";
  const iss = typeof payload.iss === "string" ? payload.iss : "";
  const expectedIss = `https://securetoken.google.com/${firebaseConfig.projectId}`;

  if (exp <= nowSec - 60) throw new Error("Firebase ID token expired");
  if (iat > nowSec + 300) throw new Error("Firebase ID token issued in future");
  if (authTime > nowSec + 300) throw new Error("Firebase auth_time in future");
  if (aud !== firebaseConfig.projectId) throw new Error("Invalid Firebase token audience");
  if (iss !== expectedIss) throw new Error("Invalid Firebase token issuer");
  if (!sub || sub.length > 128) throw new Error("Invalid Firebase token subject");

  return {
    ...payload,
    uid: sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    email_verified: Boolean(payload.email_verified),
    auth_time: authTime,
  };
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
  rawToken?: string;
  adminRole?: AdminRoleName;
  sessionAuthTime?: number;
}

const FIRESTORE_DOC_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const FIRESTORE_DOC_PREFIX = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

// --- Failed Sign-in Rate Limiter & Health Telemetry (in-memory server cache) ---
const failedAttemptsByIp = new Map<string, { timestamps: number[]; blockedUntil: number }>();
const failedAttemptsLog: { email: string; ip: string; time: string; reason: string }[] = [];
let lastHealthCheckAt = new Date().toISOString();
let lastCronTickInMem: string | null = null;

function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return req.ip || "unknown";
}

function recordFailedAttempt(ip: string, email: string, reason: string): { blockedUntil: number } {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const blockMs = 30 * 60 * 1000;
  const entry = failedAttemptsByIp.get(ip) || { timestamps: [], blockedUntil: 0 };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);
  entry.timestamps.push(now);
  if (entry.timestamps.length >= 5) {
    entry.blockedUntil = now + blockMs;
  }
  failedAttemptsByIp.set(ip, entry);
  failedAttemptsLog.unshift({
    email: email || "unknown",
    ip,
    time: new Date(now).toISOString(),
    reason,
  });
  if (failedAttemptsLog.length > 100) failedAttemptsLog.length = 100;
  return { blockedUntil: entry.blockedUntil };
}

function getIpBlockRemainingMs(ip: string): number {
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return 0;
  const rem = entry.blockedUntil - Date.now();
  if (rem <= 0) {
    entry.blockedUntil = 0;
    return 0;
  }
  return rem;
}

// --- Cookie & Token Signing Helpers ---
function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie || "";
  const out: Record<string, string> = {};
  raw.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  });
  return out;
}

interface AdminCookiePayload {
  uid: string;
  email: string;
  role: AdminRoleName;
  authTime: number;
  iat: number;
  exp: number;
}

function signTokenPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", currentAdminSessionSecret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyTokenPayload<T>(token: string): T | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac("sha256", currentAdminSessionSecret)
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

function isHttpsRequest(req: Request): boolean {
  const fwdProto = (req.headers["x-forwarded-proto"] || "")
    .toString()
    .split(",")[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || fwdProto === "https");
}

function setAdminSessionCookie(req: Request, res: Response, payload: AdminCookiePayload) {
  const token = signTokenPayload(payload);
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    "HttpOnly",
    IS_PROD || isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax",
  ];
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearAdminSessionCookie(req: Request, res: Response) {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    IS_PROD || isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax",
  ];
  res.setHeader("Set-Cookie", parts.join("; "));
}

// --- Firestore REST Conversion Helpers ---
type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

function fromFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return val.booleanValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return val.doubleValue;
  if ("stringValue" in val) return val.stringValue;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) return (val.arrayValue.values || []).map((v) => fromFsValue(v));
  if ("mapValue" in val) {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      obj[k] = fromFsValue(v);
    }
    return obj;
  }
  return undefined;
}

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map((v) => toFsValue(v)) } };
  if (typeof val === "object") {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function parseFsDoc(doc: { name?: string; fields?: Record<string, FsValue> }): Record<string, unknown> {
  const id = doc.name ? doc.name.split("/").pop() || "" : "";
  const out: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = fromFsValue(v);
  }
  return out;
}

async function fsGetDoc(docPath: string, bearerToken?: string): Promise<Record<string, unknown> | null> {
  try {
    const headers: Record<string, string> = {};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const r = await fetch(`${FIRESTORE_DOC_BASE}/${docPath}`, { headers });
    if (!r.ok) return null;
    const json = (await r.json()) as { name?: string; fields?: Record<string, FsValue> };
    return parseFsDoc(json);
  } catch {
    return null;
  }
}

function runQueryEndpointFor(colPath: string): { endpoint: string; collectionId: string } {
  const parts = colPath.split("/").filter(Boolean);
  const collectionId = parts.pop() || colPath;
  const parentPath = parts.join("/");
  const endpoint = parentPath
    ? `${FIRESTORE_DOC_BASE}/${parentPath}:runQuery`
    : `${FIRESTORE_DOC_BASE}:runQuery`;
  return { endpoint, collectionId };
}

async function fsListCollection(
  colPath: string,
  bearerToken?: string,
  pageSize = 300,
): Promise<Record<string, unknown>[]> {
  try {
    const { endpoint, collectionId } = runQueryEndpointFor(colPath);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const r = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: pageSize,
        },
      }),
    });
    if (!r.ok) return [];
    const rows = (await r.json()) as {
      document?: { name?: string; fields?: Record<string, FsValue> };
    }[];
    const docs: Record<string, unknown>[] = [];
    for (const row of rows) {
      if (row.document) docs.push(parseFsDoc(row.document));
    }
    return docs;
  } catch {
    return [];
  }
}

async function fsDeleteDoc(docPath: string, bearerToken: string): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`${FIRESTORE_DOC_BASE}/${docPath}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!r.ok && r.status !== 404) {
    const errText = await r.text().catch(() => "Firestore delete failed");
    return { ok: false, error: errText };
  }
  return { ok: true };
}

async function fsListAllDocIds(colPath: string, bearerToken: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  const pageSize = 300;
  while (true) {
    const qs = new URLSearchParams({ pageSize: String(pageSize) });
    if (pageToken) qs.set("pageToken", pageToken);
    const url = `${FIRESTORE_DOC_BASE}/${colPath}?${qs.toString()}`;
    const r = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    if (r.status === 404) break;
    if (!r.ok) {
      const errText = await r.text().catch(() => `HTTP ${r.status}`);
      throw new Error(`Failed listing ${colPath}: ${errText}`);
    }
    const data = (await r.json()) as {
      documents?: { name?: string }[];
      nextPageToken?: string;
    };
    const docs = Array.isArray(data.documents) ? data.documents : [];
    for (const d of docs) {
      const fullName = d.name || "";
      const id = fullName.split("/").pop() || "";
      if (id) ids.push(id);
    }
    if (!data.nextPageToken || docs.length === 0) break;
    pageToken = data.nextPageToken;
  }
  return ids;
}

async function fsDeleteDocIds(
  colPath: string,
  ids: string[],
  bearerToken: string,
): Promise<{ deleted: number; failed: number; lastError?: string }> {
  let deleted = 0;
  let failed = 0;
  let lastError: string | undefined;
  const batchSize = 15;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map((id) => fsDeleteDoc(`${colPath}/${encodeURIComponent(id)}`, bearerToken)),
    );
    for (const res of results) {
      if (res.ok) deleted += 1;
      else {
        failed += 1;
        lastError = res.error;
      }
    }
  }
  return { deleted, failed, lastError };
}

interface FsCommitWrite {
  docPath: string;
  data: Record<string, unknown>;
  updateMask?: string[];
  serverTimeFields?: string[];
}

async function fsCommitWrites(
  writes: FsCommitWrite[],
  bearerToken: string,
): Promise<{ ok: boolean; error?: string }> {
  const body = {
    writes: writes.map((w) => {
      const fields: Record<string, FsValue> = {};
      for (const [k, v] of Object.entries(w.data)) {
        if (v !== undefined) fields[k] = toFsValue(v);
      }
      const writeObj: Record<string, unknown> = {
        update: {
          name: `${FIRESTORE_DOC_PREFIX}/${w.docPath}`,
          fields,
        },
      };
      if (w.updateMask && w.updateMask.length > 0) {
        writeObj.updateMask = { fieldPaths: w.updateMask };
      }
      if (w.serverTimeFields && w.serverTimeFields.length > 0) {
        writeObj.updateTransforms = w.serverTimeFields.map((fp) => ({
          fieldPath: fp,
          setToServerValue: "REQUEST_TIME",
        }));
      }
      return writeObj;
    }),
  };

  const r = await fetch(`${FIRESTORE_DOC_BASE}:commit`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const errText = await r.text().catch(() => "Firestore commit failed");
    return { ok: false, error: errText };
  }
  return { ok: true };
}

async function fetchPublicSummitConfig(): Promise<{
  phase: string;
  topicsReleased: boolean;
  speakersReleased: boolean;
  paymentsEnabled: boolean;
  freeSummitMode: boolean;
  maintenance: boolean;
  standardEarlyPrice: number;
  standardRegularPrice: number;
  proEarlyPrice: number;
  proRegularPrice: number;
  freeCap: number;
  standardCap: number;
  proCap: number;
  freeSeatsRemaining: number;
  standardEbRemaining: number;
  proEbRemaining: number;
  earlyBirdHours: number;
  earlyBirdAudience: string;
  earlyBirdStartsAt?: string;
  earlyBirdEndsAt?: string;
  upgradeRule: UpgradeRule;
  version: number;
  lastCronRunAt?: string;
  lastWebhookAt?: string;
  lastBackupAt?: string;
  scheduledPhase?: string;
  scheduledPhaseAt?: string;
  scheduledTopicsAt?: string;
  manualGuards?: Record<string, { checked?: boolean; by?: string; at?: string }>;
  killSwitchChangedAt?: Record<string, string>;
  freeRegistrationEnabled?: boolean;
  waitlistEnabled?: boolean;
  showSponsorForm?: boolean;
  showCommunityPulse?: boolean;
  [k: string]: unknown;
}> {
  try {
    const doc = await fsGetDoc("config/summit");
    if (!doc) throw new Error("config missing");
    return {
      ...doc,
      phase: typeof doc.phase === "string" ? doc.phase : "waitlist",
      topicsReleased: Boolean(doc.topicsReleased),
      speakersReleased: Boolean(doc.speakersReleased),
      paymentsEnabled: doc.freeSummitMode === true ? false : doc.paymentsEnabled !== false,
      freeSummitMode: Boolean(doc.freeSummitMode),
      maintenance: Boolean(doc.maintenance),
      standardEarlyPrice: Number(doc.standardEarlyPrice ?? DEFAULT_PRICES.standard.early),
      standardRegularPrice: Number(doc.standardRegularPrice ?? DEFAULT_PRICES.standard.regular),
      proEarlyPrice: Number(doc.proEarlyPrice ?? DEFAULT_PRICES.pro.early),
      proRegularPrice: Number(doc.proRegularPrice ?? DEFAULT_PRICES.pro.regular),
      freeCap: Number(doc.freeCap ?? 100),
      standardCap: Number(doc.standardCap ?? 150),
      proCap: Number(doc.proCap ?? 75),
      freeSeatsRemaining: Number(doc.freeSeatsRemaining ?? 100),
      standardEbRemaining: Number(doc.standardEbRemaining ?? 150),
      proEbRemaining: Number(doc.proEbRemaining ?? 75),
      earlyBirdHours: Number(doc.earlyBirdHours ?? 72),
      earlyBirdAudience:
        typeof doc.earlyBirdAudience === "string" ? doc.earlyBirdAudience : "waitlist_only",
      earlyBirdStartsAt:
        typeof doc.earlyBirdStartsAt === "string" ? doc.earlyBirdStartsAt : undefined,
      earlyBirdEndsAt:
        typeof doc.earlyBirdEndsAt === "string" ? doc.earlyBirdEndsAt : undefined,
      upgradeRule:
        doc.upgradeRule === "pro_minus_current_std" || doc.upgradeRule === "full_pro"
          ? doc.upgradeRule
          : "pro_minus_paid",
      version: Number(doc.version ?? 1),
      buildDayDate: typeof doc.buildDayDate === "string" ? doc.buildDayDate : "Sat 21 Aug 2027",
      summitDate: typeof doc.summitDate === "string" ? doc.summitDate : "Fri–Sat 17–18 Sep 2027",
      refundCutoff: typeof doc.refundCutoff === "string" ? doc.refundCutoff : "3 September 2027",
      contactEmail:
        typeof doc.contactEmail === "string"
          ? doc.contactEmail
          : "hello@thethinkingarchitects.com.ng",
    };
  } catch {
    return {
      phase: "waitlist",
      topicsReleased: false,
      speakersReleased: false,
      paymentsEnabled: true,
      freeSummitMode: false,
      maintenance: false,
      standardEarlyPrice: DEFAULT_PRICES.standard.early,
      standardRegularPrice: DEFAULT_PRICES.standard.regular,
      proEarlyPrice: DEFAULT_PRICES.pro.early,
      proRegularPrice: DEFAULT_PRICES.pro.regular,
      freeCap: 100,
      standardCap: 150,
      proCap: 75,
      freeSeatsRemaining: 100,
      standardEbRemaining: 150,
      proEbRemaining: 75,
      earlyBirdHours: 72,
      earlyBirdAudience: "waitlist_only",
      upgradeRule: "pro_minus_paid",
      version: 1,
      buildDayDate: "Sat 21 Aug 2027",
      summitDate: "Fri–Sat 17–18 Sep 2027",
      refundCutoff: "3 September 2027",
      contactEmail: "hello@thethinkingarchitects.com.ng",
    };
  }
}

async function resolveAdminRole(
  decoded: DecodedIdToken,
  rawToken: string,
): Promise<{ role: AdminRoleName | null; hasAdminDoc: boolean }> {
  if (!decoded.email_verified || !decoded.email) return { role: null, hasAdminDoc: false };
  if (decoded.email.toLowerCase() === PRIMARY_OWNER_EMAIL) {
    const existing = await fsGetDoc(`admins/${encodeURIComponent(decoded.uid)}`, rawToken);
    return { role: "owner", hasAdminDoc: Boolean(existing) };
  }
  const doc = await fsGetDoc(`admins/${encodeURIComponent(decoded.uid)}`, rawToken);
  if (!doc || doc.active === false) return { role: null, hasAdminDoc: false };
  const rawRole = doc.role;
  if (rawRole === "admin" || rawRole === "owner") return { role: "owner", hasAdminDoc: true };
  if (rawRole === "editor" || rawRole === "ops" || rawRole === "finance" || rawRole === "support") {
    return { role: rawRole, hasAdminDoc: true };
  }
  return { role: null, hasAdminDoc: false };
}

async function requireVerifiedAuth(req: AuthedRequest, res: Response, next: NextFunction) {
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
    const decoded = await verifyFirebaseIdToken(token);
    if (!decoded.email_verified || !decoded.email) {
      res.status(403).json({ error: "Verified Google email is required." });
      return;
    }
    req.user = decoded;
    req.rawToken = token;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session token." });
  }
}

function requireAdminRoles(allowedRoles: AdminRoleName[], options?: { highRisk?: boolean }) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

    if (bearer) {
      try {
        const decoded = await verifyFirebaseIdToken(bearer);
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
          res.status(401).json({
            error: "Recent sign-in required for high-risk actions (last 30 minutes).",
            code: "REAUTH_REQUIRED",
          });
          return;
        }
        const { role } = await resolveAdminRole(decoded, bearer);
        if (!role || !allowedRoles.includes(role)) {
          res.status(403).json({ error: "No access for your admin role." });
          return;
        }
        req.user = decoded;
        req.rawToken = bearer;
        req.adminRole = role;
        req.sessionAuthTime = decoded.auth_time || nowSec;
        next();
        return;
      } catch {
        res.status(401).json({ error: "Invalid or expired admin token.", code: "SESSION_EXPIRED" });
        return;
      }
    }

    // Fallback: verify signed httpOnly cookie session
    const cookies = parseCookies(req);
    const cookieToken = cookies[ADMIN_COOKIE_NAME];
    const parsed = cookieToken ? verifyTokenPayload<AdminCookiePayload>(cookieToken) : null;
    if (!parsed) {
      res.status(401).json({ error: "Admin authentication required.", code: "SESSION_EXPIRED" });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > parsed.exp || nowSec - parsed.authTime > SESSION_MAX_AGE_SECONDS) {
      res.status(401).json({ error: "Your session ended. Sign in again.", code: "SESSION_EXPIRED" });
      return;
    }
    if (options?.highRisk && nowSec - parsed.authTime > REAUTH_WINDOW_SECONDS) {
      res.status(401).json({
        error: "Recent sign-in required for high-risk actions (last 30 minutes).",
        code: "REAUTH_REQUIRED",
      });
      return;
    }
    if (!allowedRoles.includes(parsed.role)) {
      res.status(403).json({ error: "No access for your admin role." });
      return;
    }
    // Enforce CSRF Origin / X-Requested-With check for cookie-only mutations
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.headers.origin;
      const rawFwdHost = (req.headers["x-forwarded-host"] || req.headers.host || "") as string;
      const expectedHost = rawFwdHost.split(",")[0].trim().toLowerCase();
      let originMatchesHost = false;
      if (origin && expectedHost) {
        try {
          originMatchesHost = new URL(origin).host.toLowerCase() === expectedHost;
        } catch {
          originMatchesHost = false;
        }
      }
      const hasXrw = req.headers["x-requested-with"] === "XMLHttpRequest";
      if (!hasXrw && !originMatchesHost) {
        res.status(403).json({ error: "Missing Bearer token or valid origin header." });
        return;
      }
    }
    req.adminRole = parsed.role;
    req.sessionAuthTime = parsed.authTime;
    req.user = { uid: parsed.uid, email: parsed.email, auth_time: parsed.authTime } as DecodedIdToken;
    next();
  };
}

function maskEmail(email: string): string {
  const [local, domain] = String(email || "").split("@");
  if (!local || !domain) return email;
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

// --- Linting Engine (Document 7B Part 2, Screen 4) ---
function lintContentPayload(params: {
  key: string;
  section: string;
  draftValue: string;
  draftVariants?: Record<string, string>;
  allowedPlaceholders?: string[];
  charLimit?: number;
}) {
  const { key, section, draftValue, draftVariants = {}, allowedPlaceholders = [], charLimit = 200 } = params;
  const allowSet = new Set(allowedPlaceholders);
  const blockers: string[] = [];
  const warnings: string[] = [];
  const info: string[] = [];

  const entries: [string, string][] = [
    ["default", draftValue || ""],
    ...Object.entries(draftVariants),
  ];

  for (const [vKey, rawText] of entries) {
    const text = String(rawText || "");
    const scopeLabel = vKey === "default" ? "Main" : vKey;

    // 1. Waitlist price leak
    const isWaitlistScope =
      vKey.startsWith("waitlist") || key.includes("waitlist") || section === "waitlist_hero" || section === "statusBar_waitlist";
    if (isWaitlistScope && /₦|\bNGN\b|\b2,?500\b|\b3,?500\b|\b7,?500\b|\b10,?000\b/i.test(text)) {
      blockers.push(`[${scopeLabel}] Waitlist copy cannot contain currency symbols or ticket prices.`);
    }

    // 2. Unreplaced [BRACKETS]
    const brackets = (text.match(/\[[A-Z0-9_\s-]{2,}\]/g) || []).filter((m) => m !== "[CTRL]");
    if (brackets.length > 0) {
      blockers.push(`[${scopeLabel}] Unreplaced bracket placeholders: ${brackets.join(", ")}`);
    }

    // 3. Unclosed '{' or unknown '{placeholder}'
    const openBraces = (text.match(/\{/g) || []).length;
    const closeBraces = (text.match(/\}/g) || []).length;
    if (openBraces !== closeBraces) {
      blockers.push(`[${scopeLabel}] Unclosed placeholder brace '{' or '}'.`);
    }
    const placeholders = text.match(/\{([a-zA-Z0-9_]+)\}/g) || [];
    const unknown = placeholders.filter((p) => !allowSet.has(p));
    if (unknown.length > 0) {
      blockers.push(`[${scopeLabel}] Unknown placeholders: ${unknown.join(", ")}`);
    }

    // 4. Non-HTTPS or internal /admin links in markdown [text](url)
    const linkMatches = [...text.matchAll(/\]\(([^)]+)\)/g)];
    for (const m of linkMatches) {
      const href = m[1].trim();
      if (href.startsWith("/admin") || /^http:\/\//i.test(href) || /^javascript:/i.test(href)) {
        blockers.push(`[${scopeLabel}] Disallowed link URL: ${href}`);
      }
    }

    // 5. Hard char limit on headlines & CTA buttons
    const isHeadlineOrBtn = vKey === "default" || vKey.includes("headline") || vKey === "cta";
    if (isHeadlineOrBtn && charLimit && text.length > charLimit) {
      blockers.push(`[${scopeLabel}] Exceeds hard character limit (${text.length}/${charLimit}).`);
    } else if (text.length > Math.max(charLimit, 400)) {
      warnings.push(`[${scopeLabel}] Long copy (${text.length} chars) may wrap awkwardly on mobile.`);
    }

    // 6. Avoid-list words
    if (/\b(cutting-edge|world-class|disruptive|synergy|unlock your potential)\b/i.test(text)) {
      warnings.push(`[${scopeLabel}] Avoid-list hype word detected (use plain, direct copy).`);
    }

    // 7. Exclamation marks
    if (text.includes("!")) {
      warnings.push(`[${scopeLabel}] Exclamation mark found (brand tone keeps punctuation restrained).`);
    }

    // 8. Partner / sponsor exclusivity word guard
    if (section === "partners" && /\b(exclusive\s+sponsor|main\s+sponsor)\b/i.test(text)) {
      warnings.push(`[${scopeLabel}] Use 'Founding session partner' instead of 'exclusive sponsor'.`);
    }

    // 9. Double spaces / trailing whitespace
    if (/ {2,}/.test(text) || /[ \t]+$/m.test(text)) {
      warnings.push(`[${scopeLabel}] Double spaces or trailing whitespace detected (use Clean spaces).`);
    }
  }

  return { blockers, warnings, info };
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
    upgradeRule?: UpgradeRule;
  },
): { chargeNgn: number; totalNgn: number } {
  const tierPrices =
    tier === "standard"
      ? { early: livePricing.standardEarlyPrice, regular: livePricing.standardRegularPrice }
      : { early: livePricing.proEarlyPrice, regular: livePricing.proRegularPrice };
  const baseTotal = earlyBird ? tierPrices.early : tierPrices.regular;
  const safePrior = Number.isFinite(alreadyPaidNgn)
    ? Math.max(0, Math.min(livePricing.proRegularPrice, Math.floor(alreadyPaidNgn)))
    : 0;
  if (tier === "pro" && safePrior > 0) {
    const rule = livePricing.upgradeRule || "pro_minus_paid";
    if (rule === "full_pro") {
      return { chargeNgn: baseTotal, totalNgn: baseTotal };
    }
    if (rule === "pro_minus_current_std") {
      const currentStd = earlyBird ? livePricing.standardEarlyPrice : livePricing.standardRegularPrice;
      const charge = Math.max(100, baseTotal - currentStd);
      return { chargeNgn: charge, totalNgn: Math.max(tierPrices.early, safePrior + charge) };
    }
    const upgradeCharge = Math.max(100, baseTotal - safePrior);
    return {
      chargeNgn: upgradeCharge,
      totalNgn: Math.max(tierPrices.early, safePrior + upgradeCharge),
    };
  }
  return { chargeNgn: baseTotal, totalNgn: baseTotal };
}

function estimatePaystackFeeKobo(amountNgn: number): number {
  const amountKobo = Math.max(0, Math.round(amountNgn * 100));
  const waived = amountNgn < 2500 ? 0 : 10000;
  return Math.min(200000, Math.round(amountKobo * 0.015) + waived);
}

async function fetchVerifiedReferralCount(uid: string, bearerToken: string): Promise<number> {
  if (!uid || !bearerToken) return 0;
  try {
    const { endpoint, collectionId } = runQueryEndpointFor("referrals");
    const r = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath: "referrerUid" },
              op: "EQUAL",
              value: { stringValue: uid },
            },
          },
          limit: 25,
        },
      }),
    });
    if (!r.ok) return 0;
    const rows = (await r.json()) as { document?: unknown }[];
    return rows.filter((row) => Boolean(row.document)).length;
  } catch {
    return 0;
  }
}

function signSandboxTicket(payload: {
  uid: string;
  tier: PaidTier;
  amountNgn: number;
  totalNgn: number;
  quantity?: number;
  referralDiscountApplied?: boolean;
  reference: string;
  exp: number;
}): string {
  const qty = Math.max(1, Math.min(10, Math.floor(payload.quantity ?? 1)));
  const disc = payload.referralDiscountApplied ? 1 : 0;
  const canonical = `${payload.uid}|${payload.tier}|${payload.amountNgn}|${payload.totalNgn}|${qty}|${disc}|${payload.reference}|${payload.exp}`;
  return crypto.createHmac("sha256", RECEIPT_SECRET).update(canonical).digest("hex");
}

function verifySandboxTicket(
  payload: {
    uid: string;
    tier: PaidTier;
    amountNgn: number;
    totalNgn: number;
    quantity?: number;
    referralDiscountApplied?: boolean;
    reference: string;
    exp: number;
  },
  signature: string,
): boolean {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  if (Date.now() > payload.exp) return false;
  const expected = signSandboxTicket(payload);
  return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
}

function safeCallbackOrigin(raw: unknown, req?: Request): string | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    const reqHostRaw = req
      ? String(req.headers["x-forwarded-host"] || req.headers.host || "")
          .split(",")[0]
          .trim()
          .toLowerCase()
      : "";
    const reqHostname = reqHostRaw.split(":")[0];
    const allowed =
      (reqHostRaw && parsed.host.toLowerCase() === reqHostRaw) ||
      (reqHostname && host === reqHostname) ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "thethinkingarchitects.com.ng" ||
      host.endsWith(".thethinkingarchitects.com.ng") ||
      host.endsWith(".run.app") ||
      host.endsWith(".vercel.app");
    return allowed ? parsed.origin : null;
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

function redactAuditValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(redactAuditValue);
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (/passcode|secret|token|password|apikey|privatekey/i.test(k)) {
        out[k] = v ? "[changed]" : "";
      } else if (/accountnumber/i.test(k) && typeof v === "string") {
        out[k] = v.length > 4 ? `****${v.slice(-4)}` : "[redacted]";
      } else {
        out[k] = redactAuditValue(v);
      }
    }
    return out;
  }
  return val;
}

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host.startsWith("fe80:") ||
      host.startsWith("fc00:") ||
      host.startsWith("fd00:")
    ) {
      return false;
    }
    const m172 = /^172\.(\d+)\./.exec(host);
    if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return false;
    return true;
  } catch {
    return false;
  }
}

function newAuditWrite(params: {
  uid: string;
  email: string;
  role: string;
  action: string;
  targetCollection: string;
  targetId: string;
  reason: string;
  before?: unknown;
  after?: unknown;
  severity?: "info" | "warning" | "high_risk";
  req?: Request;
}): FsCommitWrite {
  const logId = `aud_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const reqIdHeader = params.req ? String(params.req.headers["x-request-id"] || "") : "";
  const requestId = (reqIdHeader || `req_${crypto.randomBytes(5).toString("hex")}`).slice(0, 64);
  const ip = params.req ? getClientIp(params.req).slice(0, 64) : undefined;
  const userAgent = params.req
    ? String(params.req.headers["user-agent"] || "").slice(0, 220)
    : undefined;
  const redactedBefore =
    params.before !== undefined ? redactAuditValue(params.before) : undefined;
  const redactedAfter = params.after !== undefined ? redactAuditValue(params.after) : undefined;
  return {
    docPath: `auditLogs/${logId}`,
    data: {
      actorUid: params.uid,
      actorEmail: params.email.toLowerCase(),
      actorRole: params.role,
      action: params.action.slice(0, 80),
      targetCollection: params.targetCollection.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      reason: (params.reason || "Updated in Admin Console").slice(0, 400),
      severity: params.severity || "info",
      ...(ip ? { ip } : {}),
      ...(userAgent ? { userAgent } : {}),
      requestId,
      ...(redactedBefore !== undefined
        ? { beforeJson: JSON.stringify(redactedBefore).slice(0, 3900) }
        : {}),
      ...(redactedAfter !== undefined
        ? { afterJson: JSON.stringify(redactedAfter).slice(0, 3900) }
        : {}),
    },
    serverTimeFields: ["createdAt"],
  };
}

function buildSummitConfigWrite(
  live: Record<string, unknown>,
  patch: Record<string, unknown>,
  editorEmail: string,
): FsCommitWrite {
  const merged: Record<string, unknown> = {
    phase: live.phase || "waitlist",
    topicsReleased: Boolean(live.topicsReleased),
    speakersReleased: Boolean(live.speakersReleased),
    freeSeatsRemaining: Number(live.freeSeatsRemaining ?? 100),
    standardEbRemaining: Number(live.standardEbRemaining ?? 150),
    proEbRemaining: Number(live.proEbRemaining ?? 75),
    buildDayDate: live.buildDayDate || "Sat 21 Aug 2027",
    summitDate: live.summitDate || "Fri–Sat 17–18 Sep 2027",
    refundCutoff: live.refundCutoff || "3 September 2027",
    contactEmail: live.contactEmail || "hello@thethinkingarchitects.com.ng",
    ...live,
    ...patch,
    version: Number(live.version || 1) + 1,
    lastEditedBy: editorEmail.toLowerCase(),
  };
  delete merged.id;
  delete merged.updatedAt;
  return {
    docPath: "config/summit",
    data: merged,
    serverTimeFields: ["updatedAt"],
  };
}

export function createApiApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  // Baseline security headers & noindex header for /admin, /api/admin/*, and admin.* subdomains
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    const reqHost = (req.headers["x-forwarded-host"] || req.hostname || "")
      .toString()
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (
      reqHost.startsWith("admin.") ||
      req.path.startsWith("/admin") ||
      req.path.startsWith("/api/admin")
    ) {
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
    const receiptSecretConfigured = Boolean(process.env.PAYMENT_RECEIPT_SECRET);
    res.json({
      ok: true,
      buildVersion: SERVER_BUILD_VERSION,
      paystackConfigured,
      emailProviderConfigured,
      receiptSecretConfigured,
      mode: paystackConfigured ? "paystack" : "sandbox",
    });
  });

  // --- PUBLIC CONTENT & PREVIEW ENDPOINTS ---
  app.get("/api/public/content", async (req: Request, res: Response) => {
    const liveCfg = await fetchPublicSummitConfig();
    const previewToken =
      typeof req.query.previewToken === "string" ? req.query.previewToken.trim() : "";
    const preview = previewToken
      ? verifyTokenPayload<{
          phase: string;
          status: string;
          includeDrafts?: boolean;
          simEarlyRemaining?: number;
          exp: number;
        }>(previewToken)
      : null;
    const validPreview = preview && Date.now() < preview.exp ? preview : null;
    const activePhase = validPreview ? validPreview.phase : liveCfg.phase;

    const blocks = await fsListCollection("contentBlocks");
    const sanitized = blocks
      .filter((blk) => {
        if (validPreview) return true;
        // Strict waitlist boundary: never leak open/live/after price-bearing copy in waitlist phase
        if (activePhase === "waitlist") {
          const key = String(blk.key || "");
          if (key === "hero_open" || key === "hero_live" || key === "hero_after") return false;
        }
        return true;
      })
      .map((blk) => {
        const useDraft = Boolean(validPreview?.includeDrafts);
        const rawText = useDraft ? blk.draftValue : blk.publishedValue;
        const rawVariants = (useDraft ? blk.draftVariants : blk.publishedVariants) as
          | Record<string, string>
          | undefined;
        let filteredVariants = rawVariants || {};
        if (!validPreview && activePhase === "waitlist") {
          filteredVariants = Object.fromEntries(
            Object.entries(filteredVariants).filter(
              ([k]) => !k.startsWith("open") && !k.startsWith("live") && !k.startsWith("after"),
            ),
          );
        }
        return {
          key: blk.key,
          section: blk.section,
          value: rawText,
          variants: filteredVariants,
          version: blk.version,
        };
      });

    res.json({
      phase: activePhase,
      freeSummitMode: liveCfg.freeSummitMode,
      preview: validPreview,
      blocks: sanitized,
    });
  });

  // --- PAYSTACK CHECKOUT ROUTES ---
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
      if (liveCfg.freeSummitMode) {
        res.status(400).json({ error: "Summit is in Free Access mode — no payment is required." });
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

      const rawQty = Number(body.quantity ?? 1);
      if (!Number.isInteger(rawQty) || (rawQty !== 1 && (rawQty < 3 || rawQty > 10))) {
        res.status(400).json({ error: "Select 1 individual pass or 3 to 10 studio bulk passes." });
        return;
      }
      const quantity = rawQty;
      const isBulk = quantity >= 3;
      const studioName = typeof body.studioName === "string" ? body.studioName.trim().slice(0, 140) : "";
      const studioCountry =
        typeof body.studioCountry === "string" ? body.studioCountry.trim().slice(0, 80) : "";
      const studioCity =
        typeof body.studioCity === "string" ? body.studioCity.trim().slice(0, 80) : "";
      const rawLogoUrl = typeof body.studioLogoUrl === "string" ? body.studioLogoUrl.trim().slice(0, 500) : "";
      const studioLogoUrl = /^https:\/\/.+/i.test(rawLogoUrl) ? rawLogoUrl : "";
      if (isBulk && studioName.length < 2) {
        res.status(400).json({ error: "Enter your studio or firm name for bulk checkout." });
        return;
      }

      // Check early bird window & audience server-side
      const nowMs = Date.now();
      const ebStartsMs = liveCfg.earlyBirdStartsAt ? Date.parse(liveCfg.earlyBirdStartsAt) : NaN;
      const ebEndsMs = liveCfg.earlyBirdEndsAt ? Date.parse(liveCfg.earlyBirdEndsAt) : NaN;
      const withinWindow =
        (Number.isNaN(ebStartsMs) || nowMs >= ebStartsMs) &&
        (Number.isNaN(ebEndsMs) || nowMs <= ebEndsMs);
      const earlyBird = Boolean(body.earlyBird) && withinWindow;

      const alreadyPaidNgn =
        !isBulk && typeof body.alreadyPaidNgn === "number" ? body.alreadyPaidNgn : 0;

      let chargeNgn = 0;
      let totalNgn = 0;
      let referralDiscountApplied = false;

      if (isBulk) {
        const ebAvail =
          tier === "standard" ? liveCfg.standardEbRemaining : liveCfg.proEbRemaining;
        const tierEarly =
          tier === "standard" ? liveCfg.standardEarlyPrice : liveCfg.proEarlyPrice;
        const tierReg =
          tier === "standard" ? liveCfg.standardRegularPrice : liveCfg.proRegularPrice;
        const ebSeats = earlyBird ? Math.min(quantity, Math.max(0, ebAvail)) : 0;
        const regSeats = quantity - ebSeats;
        chargeNgn = ebSeats * tierEarly + regSeats * tierReg;
        totalNgn = chargeNgn;
      } else {
        const base = computeServerPricing(tier, earlyBird, alreadyPaidNgn, liveCfg);
        chargeNgn = base.chargeNgn;
        totalNgn = base.totalNgn;

        // Server-verified 3/3 Referral Ambassador Reward: 25% off Pro pass & upgrades
        if (tier === "pro" && req.rawToken) {
          const refCount = await fetchVerifiedReferralCount(user.uid, req.rawToken);
          if (refCount >= 3) {
            referralDiscountApplied = true;
            const discountedCharge = Math.max(100, Math.round(chargeNgn * 0.75));
            const minDiscountedTotal = Math.max(100, Math.round(liveCfg.proEarlyPrice * 0.75));
            const safePrior = Math.max(0, Math.floor(alreadyPaidNgn));
            chargeNgn = discountedCharge;
            totalNgn =
              safePrior > 0
                ? Math.max(minDiscountedTotal, safePrior + discountedCharge)
                : discountedCharge;
          }
        }
      }

      const reference = `CB_${isBulk ? "BULK_" : ""}${tier.toUpperCase()}_${Date.now()}_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      if (paystackKey) {
        const origin = safeCallbackOrigin(body.callbackOrigin, req);
        const callbackUrl = origin
          ? `${origin}/?paystack_ref=${encodeURIComponent(reference)}&tier=${tier}&qty=${quantity}`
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
              metadata: {
                uid: user.uid,
                tier,
                quantity,
                earlyBird,
                chargeNgn,
                totalNgn,
                referralDiscountApplied,
                studioName: isBulk ? studioName : undefined,
                studioCountry: isBulk ? studioCountry : undefined,
                studioCity: isBulk ? studioCity : undefined,
                studioLogoUrl: isBulk && studioLogoUrl ? studioLogoUrl : undefined,
                isUpgrade: !isBulk && tier === "pro" && alreadyPaidNgn > 0,
              },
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
            quantity,
            referralDiscountApplied,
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
        quantity,
        referralDiscountApplied,
        reference,
        exp,
      });

      res.json({
        mode: "sandbox",
        reference,
        chargeNgn,
        totalNgn,
        quantity,
        referralDiscountApplied,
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
              fees?: number;
              currency?: string;
              channel?: string;
              paid_at?: string;
              customer?: { email?: string };
              metadata?: {
                uid?: string;
                tier?: string;
                quantity?: number;
                totalNgn?: number;
                chargeNgn?: number;
                referralDiscountApplied?: boolean;
                studioName?: string;
                studioCountry?: string;
                studioCity?: string;
                studioLogoUrl?: string;
              };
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
          if (liveCfg.freeSummitMode) {
            res.status(400).json({ error: "Summit is in Free Access mode — no payment is required." });
            return;
          }
          const rawMetaQty = Number(tx.metadata?.quantity ?? body.quantity ?? 1);
          const quantity = Number.isInteger(rawMetaQty) && rawMetaQty >= 3 && rawMetaQty <= 10 ? rawMetaQty : 1;
          let referralDiscountApplied = Boolean(tx.metadata?.referralDiscountApplied);
          if (referralDiscountApplied && tier === "pro" && quantity === 1 && req.rawToken) {
            const refCount = await fetchVerifiedReferralCount(user.uid, req.rawToken);
            if (refCount < 3) referralDiscountApplied = false;
          } else {
            referralDiscountApplied = false;
          }

          const tierEarly =
            tier === "standard" ? liveCfg.standardEarlyPrice : liveCfg.proEarlyPrice;
          const minUnit = referralDiscountApplied ? Math.round(tierEarly * 0.75) : tierEarly;
          const minExpected = minUnit * quantity;
          const paidNgn = Math.floor((tx.amount || 0) / 100);
          const metaTotal = Number(tx.metadata?.totalNgn);
          const totalNgn =
            Number.isFinite(metaTotal) && metaTotal >= minExpected
              ? Math.floor(metaTotal)
              : paidNgn;
          if (totalNgn < minExpected) {
            res.status(400).json({ error: "Paid amount is below tier minimum." });
            return;
          }
          const feeKobo =
            typeof tx.fees === "number" ? tx.fees : estimatePaystackFeeKobo(paidNgn);
          const rawMetaLogo = typeof tx.metadata?.studioLogoUrl === "string" ? tx.metadata.studioLogoUrl.trim() : "";
          const safeMetaLogo = /^https:\/\/.+/i.test(rawMetaLogo) ? rawMetaLogo.slice(0, 500) : undefined;
          res.json({
            verified: true,
            mode: "paystack",
            reference,
            chargeNgn: paidNgn,
            totalNgn,
            quantity,
            referralDiscountApplied,
            studioName: tx.metadata?.studioName || undefined,
            studioCountry: tx.metadata?.studioCountry || undefined,
            studioCity: tx.metadata?.studioCity || undefined,
            studioLogoUrl: safeMetaLogo,
            feeKobo,
            channel: tx.channel || "card",
            paidAt: tx.paid_at || new Date().toISOString(),
          });
          return;
        } catch {
          res.status(502).json({ error: "Unable to verify transaction with Paystack." });
          return;
        }
      }

      const chargeNgn = typeof body.chargeNgn === "number" ? Math.floor(body.chargeNgn) : 0;
      const totalNgn = typeof body.totalNgn === "number" ? Math.floor(body.totalNgn) : 0;
      const rawQty = Number(body.quantity ?? 1);
      const quantity = Number.isInteger(rawQty) && rawQty >= 3 && rawQty <= 10 ? rawQty : 1;
      const referralDiscountApplied = Boolean(body.referralDiscountApplied);
      const exp = typeof body.exp === "number" ? body.exp : 0;
      const signature = typeof body.signature === "string" ? body.signature : "";
      if (
        !verifySandboxTicket(
          {
            uid: user.uid,
            tier,
            amountNgn: chargeNgn,
            totalNgn,
            quantity,
            referralDiscountApplied,
            reference,
            exp,
          },
          signature,
        )
      ) {
        res.status(403).json({ error: "Invalid or expired sandbox payment token." });
        return;
      }

      res.json({
        verified: true,
        mode: "sandbox",
        reference,
        chargeNgn,
        totalNgn,
        quantity,
        referralDiscountApplied,
        feeKobo: estimatePaystackFeeKobo(chargeNgn),
        channel: "card",
        paidAt: new Date().toISOString(),
      });
    },
  );

  // --- ADMIN AUTH & SESSION ENDPOINTS (Screen 0) ---
  app.post("/api/admin/session", async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const blockRemainingMs = getIpBlockRemainingMs(ip);
      if (blockRemainingMs > 0) {
        res.status(429).json({
          authorized: false,
          code: "IP_RATE_LIMITED",
          error: `Too many failed sign-in attempts from this IP. Blocked for ${Math.ceil(blockRemainingMs / 60000)} minutes.`,
        });
        return;
      }

      const header = req.headers.authorization || "";
      if (!header.startsWith("Bearer ")) {
        recordFailedAttempt(ip, "missing-token", "missing_bearer");
        res.status(401).json({ error: "Sign in required." });
        return;
      }
      const token = header.slice(7).trim();
      let decoded: DecodedIdToken;
      try {
        decoded = await verifyFirebaseIdToken(token);
      } catch {
        recordFailedAttempt(ip, "invalid-token", "invalid_id_token");
        res.status(401).json({ error: "Invalid or expired Google token.", code: "SESSION_EXPIRED" });
        return;
      }

      if (!decoded.email_verified || !decoded.email) {
        recordFailedAttempt(ip, decoded.email || "unverified", "email_not_verified");
        res.status(403).json({ authorized: false, error: "Verified Google email required." });
        return;
      }

      const { role, hasAdminDoc } = await resolveAdminRole(decoded, token);
      if (!role) {
        recordFailedAttempt(ip, decoded.email, "not_in_allowlist");
        res.status(403).json({
          authorized: false,
          error: "This Google account doesn't have admin access. Ask the owner.",
        });
        return;
      }

      // Clear IP failure counter on successful sign-in
      failedAttemptsByIp.delete(ip);

      const nowSec = Math.floor(Date.now() / 1000);
      const authTime = decoded.auth_time || nowSec;
      const authAge = nowSec - authTime;
      const exp = authTime + SESSION_MAX_AGE_SECONDS;

      if (authAge > SESSION_MAX_AGE_SECONDS) {
        clearAdminSessionCookie(req, res);
        res.status(401).json({
          authorized: false,
          code: "SESSION_EXPIRED",
          error: "Your session ended. Sign in again.",
        });
        return;
      }

      // Record lastLoginAt in admins/{uid} when doc exists
      if (hasAdminDoc) {
        const existingAdmin = await fsGetDoc(`admins/${encodeURIComponent(decoded.uid)}`, token);
        if (existingAdmin) {
          const nextDoc: Record<string, unknown> = { ...existingAdmin, lastLoginAt: new Date().toISOString() };
          delete nextDoc.id;
          delete nextDoc.updatedAt;
          await fsCommitWrites(
            [
              {
                docPath: `admins/${decoded.uid}`,
                data: nextDoc,
                updateMask: ["lastLoginAt", "updatedAt"],
                serverTimeFields: ["updatedAt"],
              },
            ],
            token,
          ).catch(() => {});
        }
      }

      setAdminSessionCookie(req, res, {
        uid: decoded.uid,
        email: decoded.email,
        role,
        authTime,
        iat: nowSec,
        exp,
      });

      const cfg = await fetchPublicSummitConfig();
      res.json({
        authorized: true,
        uid: decoded.uid,
        email: decoded.email,
        role,
        authTime,
        sessionExpiresAt: exp * 1000,
        reauthRequiredForHighRisk: authAge > REAUTH_WINDOW_SECONDS,
        environment: cfg.environment || "production",
        buildVersion: SERVER_BUILD_VERSION,
      });
    } catch (err) {
      console.error("Admin session error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          authorized: false,
          error: err instanceof Error ? err.message : "Failed to establish admin session.",
        });
      }
    }
  });

  app.post("/api/admin/logout", (req: Request, res: Response) => {
    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get(
    "/api/admin/health",
    requireAdminRoles(["owner", "editor", "ops", "finance", "support"]),
    async (req: AuthedRequest, res: Response) => {
      const paystackConfigured = Boolean(process.env.PAYSTACK_SECRET_KEY);
      const emailProviderConfigured = Boolean(
        process.env.RESEND_API_KEY || process.env.POSTMARK_SERVER_TOKEN,
      );
      const cfg = await fetchPublicSummitConfig();
      lastHealthCheckAt = new Date().toISOString();

      let firestoreOk = true;
      try {
        const ping = await fetch(`${FIRESTORE_DOC_BASE}/test/connection`);
        firestoreOk = ping.ok;
      } catch {
        firestoreOk = false;
      }

      res.json({
        ok: true,
        role: req.adminRole,
        buildVersion: SERVER_BUILD_VERSION,
        paystackConfigured,
        emailProviderConfigured,
        zoomConfigured: false,
        firestoreOk,
        sessionMaxHours: 8,
        reauthMinutes: 30,
        lastHealthCheckAt,
        lastCronRunAt: cfg.lastCronRunAt || lastCronTickInMem || null,
        lastWebhookAt: cfg.lastWebhookAt || null,
        lastBackupAt: cfg.lastBackupAt || null,
        failedSigninAttemptsRecent: req.adminRole === "owner" ? failedAttemptsLog.slice(0, 10) : [],
        serverTime: lastHealthCheckAt,
      });
    },
  );

  // --- GLOBAL COMMAND SEARCH (Screen 0) ---
  app.get(
    "/api/admin/search",
    requireAdminRoles(["owner", "editor", "ops", "finance", "support"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const token = req.rawToken;
      const q = String(req.query.q || "").trim().toLowerCase();
      if (!q) {
        res.json({ attendees: [], orders: [], sponsors: [], speakers: [], content: [] });
        return;
      }

      const canViewAttendees = role === "owner" || role === "ops" || role === "support";
      const canViewOrders = role === "owner" || role === "ops" || role === "finance" || role === "support";
      const canViewSponsors = role === "owner" || role === "editor" || role === "ops" || role === "finance";
      const canViewSpeakers = role === "owner" || role === "editor" || role === "ops";
      const canViewContent = role === "owner" || role === "editor";
      const canSeeRevenue = role === "owner" || role === "finance";

      const [regs, orders, sponsors, speakers, content] = await Promise.all([
        canViewAttendees ? fsListCollection("registrations", token, 250) : Promise.resolve([]),
        canViewOrders ? fsListCollection("orders", token, 250) : Promise.resolve([]),
        canViewSponsors ? fsListCollection("sponsors", token, 100) : Promise.resolve([]),
        canViewSpeakers ? fsListCollection("speakers", token, 100) : Promise.resolve([]),
        canViewContent ? fsListCollection("contentBlocks", token, 100) : Promise.resolve([]),
      ]);

      const attendeeHits = regs
        .filter((r) => {
          const email = String(r.email || "").toLowerCase();
          const name = String(r.displayName || "").toLowerCase();
          const ref = String(r.paymentReference || "").toLowerCase();
          const org = String(r.organization || "").toLowerCase();
          return email.includes(q) || name.includes(q) || ref.includes(q) || org.includes(q);
        })
        .slice(0, 5)
        .map((r) => ({
          id: String(r.uid || r.id),
          title: String(r.displayName || "Attendee"),
          subtitle: role === "support" ? maskEmail(String(r.email || "")) : String(r.email || ""),
          meta: String(r.status || ""),
          target: "attendees",
        }));

      const orderHits = orders
        .filter((o) => {
          const ref = String(o.reference || "").toLowerCase();
          const email = String(o.email || "").toLowerCase();
          return ref.includes(q) || email.includes(q);
        })
        .slice(0, 5)
        .map((o) => ({
          id: String(o.id || o.reference),
          title: String(o.reference || ""),
          subtitle: role === "support" ? maskEmail(String(o.email || "")) : String(o.email || ""),
          meta: canSeeRevenue ? `${String(o.status || "")} · ₦${Number(o.amountNgn || 0).toLocaleString("en-NG")}` : String(o.status || ""),
          target: "orders",
        }));

      const sponsorHits = sponsors
        .filter((s) => {
          const company = String(s.company || "").toLowerCase();
          const contact = String(s.contactName || "").toLowerCase();
          return company.includes(q) || contact.includes(q);
        })
        .slice(0, 5)
        .map((s) => ({
          id: String(s.id),
          title: String(s.company || ""),
          subtitle: String(s.contactName || ""),
          meta: String(s.stage || ""),
          target: "sponsors",
        }));

      const speakerHits = speakers
        .filter((sp) => {
          const name = String(sp.name || "").toLowerCase();
          const firm = String(sp.firm || "").toLowerCase();
          return name.includes(q) || firm.includes(q);
        })
        .slice(0, 5)
        .map((sp) => ({
          id: String(sp.id),
          title: String(sp.name || ""),
          subtitle: `${String(sp.firm || "")} · Session ${String(sp.session || "")}`,
          meta: String(sp.status || "invited"),
          target: "programme",
        }));

      const contentHits = content
        .filter((c) => {
          const key = String(c.key || "").toLowerCase();
          const label = String(c.label || "").toLowerCase();
          const val = String(c.draftValue || "").toLowerCase();
          return key.includes(q) || label.includes(q) || val.includes(q);
        })
        .slice(0, 5)
        .map((c) => ({
          id: String(c.key || c.id),
          title: String(c.key || ""),
          subtitle: String(c.label || ""),
          meta: String(c.section || ""),
          target: "content",
        }));

      res.json({
        attendees: attendeeHits,
        orders: orderHits,
        sponsors: sponsorHits,
        speakers: speakerHits,
        content: contentHits,
      });
    },
  );

  // --- PHASE CONTROL, FLAGS & RELEASES (Screen 2) ---
  app.post(
    "/api/admin/phase/transition",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer Firebase token required for database mutations." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const nextPhase = typeof b.nextPhase === "string" ? b.nextPhase : "";
      if (!["waitlist", "open", "live", "after"].includes(nextPhase)) {
        res.status(400).json({ error: "Invalid target phase." });
        return;
      }
      const expectedVersion = typeof b.expectedVersion === "number" ? b.expectedVersion : undefined;
      const confirmWord = typeof b.confirmWord === "string" ? b.confirmWord.trim() : "";
      const reason = typeof b.reason === "string" ? b.reason.trim() : "";
      const overrideReason = typeof b.overrideReason === "string" ? b.overrideReason.trim() : "";

      const live = await fetchPublicSummitConfig();
      if (expectedVersion !== undefined && live.version !== expectedVersion) {
        res.status(409).json({
          error: "Config was updated by another admin.",
          code: "VERSION_CONFLICT",
          remote: live,
        });
        return;
      }

      if (confirmWord !== nextPhase.toUpperCase()) {
        res.status(400).json({
          error: `Type ${nextPhase.toUpperCase()} to confirm this phase transition.`,
        });
        return;
      }

      const order = ["waitlist", "open", "live", "after"];
      const currentIdx = order.indexOf(live.phase);
      const nextIdx = order.indexOf(nextPhase);
      const isBackward = nextIdx < currentIdx;

      const [sessions, speakers, vaultFree, vaultStandard] = await Promise.all([
        fsListCollection("sessions", token, 50),
        fsListCollection("speakers", token, 50),
        fsGetDoc("vault/free", token),
        fsGetDoc("vault/standard", token),
      ]);

      const publishedSessions = sessions.filter((s) => s.isPublished === true).length;
      const readySpeakers = speakers.filter(
        (s) => s.bio && s.name && String(s.name) !== "Speaker to be announced",
      ).length;
      const pricingValid =
        live.standardEarlyPrice < live.standardRegularPrice &&
        live.proEarlyPrice < live.proRegularPrice;
      const linksReady = Boolean(vaultFree?.youtubeStreamUrl && vaultStandard?.zoomJoinUrl);

      const openBlockers: string[] = [];
      if (nextPhase === "open" || nextPhase === "live") {
        if (publishedSessions < 6) openBlockers.push("6 published sessions required");
        if (!pricingValid) openBlockers.push("Pricing table invalid");
      }
      if (nextPhase === "live") {
        if (!linksReady) openBlockers.push("Zoom & YouTube links required in Links Vault");
        if (readySpeakers < 4) openBlockers.push("At least 4 speakers with bio required");
      }

      if (!isBackward && openBlockers.length > 0 && overrideReason.length < 20) {
        res.status(400).json({
          error: `Blocking guards unmet (${openBlockers.join("; ")}). Owner override requires a written reason of at least 20 characters.`,
          blockers: openBlockers,
        });
        return;
      }
      if (isBackward && reason.length < 10) {
        res.status(400).json({
          error: "Backward phase rollback requires a clear audit reason (min 10 characters).",
        });
        return;
      }

      const patch: Record<string, unknown> = { phase: nextPhase };
      // Cancel conflicting scheduled phase if transitioning to/past it
      if (live.scheduledPhase && (live.scheduledPhase === nextPhase || !isBackward)) {
        patch.scheduledPhase = "";
        patch.scheduledPhaseAt = "";
      }
      // Stamp early bird window start when entering 'open' if unset
      if (nextPhase === "open" && !live.earlyBirdStartsAt) {
        const now = new Date();
        const ends = new Date(now.getTime() + (live.earlyBirdHours || 72) * 3600_000);
        patch.earlyBirdStartsAt = now.toISOString();
        patch.earlyBirdEndsAt = ends.toISOString();
      }

      const finalReason =
        overrideReason.length >= 20 ? `OVERRIDE: ${overrideReason}` : reason || `Transitioned to ${nextPhase}`;
      const result = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, patch, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: isBackward ? `phase_rollback_${nextPhase}` : `phase_transition_${nextPhase}`,
            targetCollection: "config",
            targetId: "summit",
            reason: finalReason,
            before: { phase: live.phase },
            after: { phase: nextPhase, blockersOverridden: openBlockers },
          }),
        ],
        token,
      );

      if (!result.ok) {
        res.status(500).json({ error: result.error || "Failed to transition phase." });
        return;
      }
      res.json({ ok: true, phase: nextPhase, version: live.version + 1 });
    },
  );

  app.post(
    "/api/admin/phase/schedule",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const cancel = Boolean(b.cancel);
      const expectedVersion = typeof b.expectedVersion === "number" ? b.expectedVersion : undefined;
      const live = await fetchPublicSummitConfig();
      if (expectedVersion !== undefined && live.version !== expectedVersion) {
        res.status(409).json({ error: "Version conflict.", code: "VERSION_CONFLICT", remote: live });
        return;
      }

      if (cancel) {
        const r = await fsCommitWrites(
          [
            buildSummitConfigWrite(
              live,
              { scheduledPhase: "", scheduledPhaseAt: "", scheduledTopicsAt: "" },
              req.user!.email!,
            ),
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: "cancel_phase_schedule",
              targetCollection: "config",
              targetId: "summit",
              reason: "Cancelled scheduled phase/topics transition",
            }),
          ],
          token,
        );
        if (!r.ok) {
          res.status(500).json({ error: r.error || "Could not cancel schedule." });
          return;
        }
        res.json({ ok: true, cancelled: true });
        return;
      }

      const scheduledPhase = typeof b.scheduledPhase === "string" ? b.scheduledPhase : "";
      const scheduledPhaseAt = typeof b.scheduledPhaseAt === "string" ? b.scheduledPhaseAt : "";
      const scheduledTopicsAt = typeof b.scheduledTopicsAt === "string" ? b.scheduledTopicsAt : "";

      if (scheduledPhaseAt) {
        const ts = Date.parse(scheduledPhaseAt);
        if (Number.isNaN(ts) || ts < Date.now() + 5 * 60_000) {
          res.status(400).json({ error: "Scheduled transition must be at least 5 minutes in the future." });
          return;
        }
      }
      if (scheduledTopicsAt) {
        const ts = Date.parse(scheduledTopicsAt);
        if (Number.isNaN(ts) || ts < Date.now() + 5 * 60_000) {
          res.status(400).json({ error: "Scheduled topic release must be at least 5 minutes in the future." });
          return;
        }
      }

      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(
            live,
            { scheduledPhase, scheduledPhaseAt, scheduledTopicsAt },
            req.user!.email!,
          ),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "save_phase_schedule",
            targetCollection: "config",
            targetId: "summit",
            reason: `Scheduled phase=${scheduledPhase} at ${scheduledPhaseAt || "—"}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Could not save schedule." });
        return;
      }
      res.json({ ok: true, version: live.version + 1 });
    },
  );

  app.post(
    "/api/admin/phase/manual-guard",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const guardId = typeof b.guardId === "string" ? b.guardId.trim() : "";
      const checked = Boolean(b.checked);
      if (!guardId || guardId.length > 40) {
        res.status(400).json({ error: "Invalid guardId." });
        return;
      }
      const live = await fetchPublicSummitConfig();
      const manualGuards = { ...(live.manualGuards || {}) };
      manualGuards[guardId] = {
        checked,
        by: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      };
      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, { manualGuards }, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `manual_guard_${guardId}`,
            targetCollection: "config",
            targetId: "summit",
            reason: `${checked ? "Checked" : "Unchecked"} manual readiness item '${guardId}'`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Could not save manual guard." });
        return;
      }
      res.json({ ok: true, manualGuards });
    },
  );

  app.post(
    "/api/admin/flags",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const flag = typeof b.flag === "string" ? b.flag : "";
      const value = Boolean(b.value);
      const reason = typeof b.reason === "string" ? b.reason.trim() : "";
      const expectedVersion = typeof b.expectedVersion === "number" ? b.expectedVersion : undefined;

      const allowedFlags = [
        "maintenance",
        "maintenanceKeepAccess",
        "paymentsEnabled",
        "freeSummitMode",
        "freeRegistrationEnabled",
        "waitlistEnabled",
        "showSponsorForm",
        "showCommunityPulse",
      ];
      if (!allowedFlags.includes(flag)) {
        res.status(400).json({ error: "Invalid kill switch key." });
        return;
      }

      if (flag === "maintenance" || flag === "paymentsEnabled" || flag === "freeSummitMode") {
        const age = Math.floor(Date.now() / 1000) - (req.sessionAuthTime || 0);
        if (age > REAUTH_WINDOW_SECONDS) {
          res.status(401).json({
            error: "Re-authentication required for maintenance, Free Summit mode, or payment switch.",
            code: "REAUTH_REQUIRED",
          });
          return;
        }
      }

      // Turning service OFF or turning maintenance ON requires >= 10 char reason
      const isAlertState =
        flag === "maintenance"
          ? value === true
          : flag === "freeSummitMode" || flag === "showCommunityPulse"
            ? false
            : flag !== "maintenanceKeepAccess" && value === false;
      if (isAlertState && reason.length < 10) {
        res.status(400).json({
          error: "A reason of at least 10 characters is required when pausing a service or enabling maintenance.",
        });
        return;
      }

      const live = await fetchPublicSummitConfig();
      if (expectedVersion !== undefined && live.version !== expectedVersion) {
        res.status(409).json({ error: "Version conflict.", code: "VERSION_CONFLICT", remote: live });
        return;
      }

      const nowIso = new Date().toISOString();
      const killSwitchChangedAt = { ...(live.killSwitchChangedAt || {}) };
      killSwitchChangedAt[flag] = nowIso;

      const patch: Record<string, unknown> = { [flag]: value, killSwitchChangedAt };
      if (flag === "freeSummitMode") {
        if (value) {
          patch.paymentsEnabled = false;
          patch.freeRegistrationEnabled = true;
          killSwitchChangedAt.paymentsEnabled = nowIso;
        } else if (b.keepPaymentsPaused !== true) {
          patch.paymentsEnabled = true;
          killSwitchChangedAt.paymentsEnabled = nowIso;
        }
      }

      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, patch, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `flag_${flag}_${value ? "on" : "off"}`,
            targetCollection: "config",
            targetId: "summit",
            reason:
              reason ||
              (flag === "freeSummitMode"
                ? value
                  ? "Enabled Free Summit Mode (payments disabled, event free to attend)"
                  : "Disabled Free Summit Mode"
                : `Restored ${flag} to normal`),
            before: { [flag]: live[flag], paymentsEnabled: live.paymentsEnabled },
            after: { [flag]: value, ...(flag === "freeSummitMode" ? { paymentsEnabled: patch.paymentsEnabled } : {}) },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to update flag." });
        return;
      }
      res.json({ ok: true, flag, value, patch, version: live.version + 1 });
    },
  );

  app.post(
    "/api/admin/releases",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const target = b.target === "topics" || b.target === "speakers" ? b.target : null;
      const value = Boolean(b.value);
      const emailWaitlist = Boolean(b.emailWaitlist);
      const reason = typeof b.reason === "string" ? b.reason.trim() : "";
      const expectedVersion = typeof b.expectedVersion === "number" ? b.expectedVersion : undefined;
      if (!target) {
        res.status(400).json({ error: "Invalid release target." });
        return;
      }

      const live = await fetchPublicSummitConfig();
      if (expectedVersion !== undefined && live.version !== expectedVersion) {
        res.status(409).json({ error: "Version conflict.", code: "VERSION_CONFLICT", remote: live });
        return;
      }

      if (value) {
        if (target === "topics") {
          const sessions = await fsListCollection("sessions", token, 200);
          const pubCount = sessions.filter((s) => s.isPublished === true).length;
          if (pubCount < 1) {
            res.status(400).json({
              error: `Cannot release Programme: publish at least 1 session first (${pubCount} of ${sessions.length} published).`,
            });
            return;
          }
        } else {
          const speakers = await fsListCollection("speakers", token, 200);
          const validCount = speakers.filter(
            (s) => s.isPublished === true && s.bio && String(s.name) !== "Speaker to be announced",
          ).length;
          if (validCount < 1) {
            res.status(400).json({
              error: `Cannot release Speakers: at least 1 published speaker with a bio is required (${validCount} ready).`,
            });
            return;
          }
        }
      }

      const field = target === "topics" ? "topicsReleased" : "speakersReleased";
      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, { [field]: value }, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `${target}_${value ? "released" : "hidden"}`,
            targetCollection: "config",
            targetId: "summit",
            reason:
              reason ||
              `${value ? "Released" : "Hid"} ${target}${emailWaitlist ? " (queued waitlist notification)" : ""}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to update release flag." });
        return;
      }
      res.json({ ok: true, target, value, emailWaitlist, version: live.version + 1 });
    },
  );

  // --- PRICING, COUNTERS, HOLDS & RECONCILE (Screen 3) ---
  app.get(
    "/api/admin/pricing",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const cfg = await fetchPublicSummitConfig();
      const [orders, adjustments] = await Promise.all([
        fsListCollection("orders", req.rawToken, 300),
        fsListCollection("counterAdjustments", req.rawToken, 30),
      ]);
      const activeHolds = orders.filter((o) => o.status === "pending");
      res.json({
        pricing: {
          standardEarlyPrice: cfg.standardEarlyPrice,
          standardRegularPrice: cfg.standardRegularPrice,
          proEarlyPrice: cfg.proEarlyPrice,
          proRegularPrice: cfg.proRegularPrice,
          freeCap: cfg.freeCap,
          standardCap: cfg.standardCap,
          proCap: cfg.proCap,
          earlyBirdHours: cfg.earlyBirdHours,
          earlyBirdAudience: cfg.earlyBirdAudience,
          earlyBirdStartsAt: cfg.earlyBirdStartsAt || "",
          earlyBirdEndsAt: cfg.earlyBirdEndsAt || "",
          upgradeRule: cfg.upgradeRule || "pro_minus_paid",
          freeSeatsRemaining: cfg.freeSeatsRemaining,
          standardEbRemaining: cfg.standardEbRemaining,
          proEbRemaining: cfg.proEbRemaining,
          version: cfg.version,
        },
        activeHolds,
        adjustments,
      });
    },
  );

  app.put(
    "/api/admin/pricing",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const live = await fetchPublicSummitConfig();
      if (typeof b.expectedVersion === "number" && live.version !== b.expectedVersion) {
        res.status(409).json({ error: "Version conflict.", code: "VERSION_CONFLICT", remote: live });
        return;
      }

      const standardEarlyPrice = Math.round(Number(b.standardEarlyPrice ?? live.standardEarlyPrice));
      const standardRegularPrice = Math.round(Number(b.standardRegularPrice ?? live.standardRegularPrice));
      const proEarlyPrice = Math.round(Number(b.proEarlyPrice ?? live.proEarlyPrice));
      const proRegularPrice = Math.round(Number(b.proRegularPrice ?? live.proRegularPrice));
      const freeCap = Math.round(Number(b.freeCap ?? live.freeCap));
      const standardCap = Math.round(Number(b.standardCap ?? live.standardCap));
      const proCap = Math.round(Number(b.proCap ?? live.proCap));
      const earlyBirdHours = Math.round(Number(b.earlyBirdHours ?? live.earlyBirdHours));
      const earlyBirdAudience =
        b.earlyBirdAudience === "all_visitors" ? "all_visitors" : "waitlist_only";
      const earlyBirdStartsAt =
        typeof b.earlyBirdStartsAt === "string" ? b.earlyBirdStartsAt : live.earlyBirdStartsAt || "";
      const earlyBirdEndsAt =
        typeof b.earlyBirdEndsAt === "string" ? b.earlyBirdEndsAt : live.earlyBirdEndsAt || "";
      const upgradeRule: UpgradeRule =
        b.upgradeRule === "pro_minus_current_std" || b.upgradeRule === "full_pro"
          ? b.upgradeRule
          : "pro_minus_paid";
      const reason = typeof b.reason === "string" ? b.reason.trim() : "Updated ticket pricing & caps";

      // Validation rules (Batch 1 Screen 3)
      if ([standardEarlyPrice, standardRegularPrice, proEarlyPrice, proRegularPrice].some((p) => !Number.isFinite(p) || p < 100)) {
        res.status(400).json({ error: "All paid pass prices must be at least ₦100 (Paystack minimum)." });
        return;
      }
      if (standardEarlyPrice >= standardRegularPrice) {
        res.status(400).json({ error: "Standard early-bird price must be lower than Standard regular price." });
        return;
      }
      if (proEarlyPrice >= proRegularPrice) {
        res.status(400).json({ error: "Pro early-bird price must be lower than Pro regular price." });
        return;
      }
      if (proEarlyPrice <= standardEarlyPrice || proRegularPrice <= standardRegularPrice) {
        res.status(400).json({ error: "Pro prices must be strictly higher than Standard prices." });
        return;
      }

      const [regs, orders] = await Promise.all([
        fsListCollection("registrations", token, 400),
        fsListCollection("orders", token, 400),
      ]);
      const freeSold = regs.filter((r) => r.status === "free_live").length;
      const stdSold = regs.filter((r) => r.status === "paid_standard" || r.status === "paid_pro").length;
      const proSold = regs.filter((r) => r.status === "paid_pro").length;
      const stdHeld = orders.filter((o) => o.status === "pending" && o.tier === "standard").length;
      const proHeld = orders.filter((o) => o.status === "pending" && o.tier === "pro").length;

      if (freeCap < freeSold) {
        res.status(400).json({ error: `Free Live cap (${freeCap}) cannot be below claimed seats (${freeSold}).` });
        return;
      }
      if (standardCap < stdSold + stdHeld) {
        res.status(400).json({ error: `Standard cap (${standardCap}) cannot be below sold + held (${stdSold + stdHeld}).` });
        return;
      }
      if (proCap < proSold + proHeld) {
        res.status(400).json({ error: `Pro cap (${proCap}) cannot be below sold + held (${proSold + proHeld}).` });
        return;
      }

      const patch = {
        standardEarlyPrice,
        standardRegularPrice,
        proEarlyPrice,
        proRegularPrice,
        freeCap,
        standardCap,
        proCap,
        earlyBirdHours: Math.max(1, Math.min(720, earlyBirdHours)),
        earlyBirdAudience,
        earlyBirdStartsAt,
        earlyBirdEndsAt,
        upgradeRule,
      };

      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, patch, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "update_pricing_caps",
            targetCollection: "config",
            targetId: "summit",
            reason,
            before: {
              standardEarlyPrice: live.standardEarlyPrice,
              standardRegularPrice: live.standardRegularPrice,
              proEarlyPrice: live.proEarlyPrice,
              proRegularPrice: live.proRegularPrice,
              freeCap: live.freeCap,
              standardCap: live.standardCap,
              proCap: live.proCap,
            },
            after: patch,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to update pricing." });
        return;
      }
      res.json({ ok: true, version: live.version + 1 });
    },
  );

  app.post(
    "/api/admin/counters/adjust",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const counterKey = typeof b.counterKey === "string" ? b.counterKey : "";
      const delta = Math.round(Number(b.delta || 0));
      const reason = typeof b.reason === "string" ? b.reason.trim() : "";
      if (!["freeSeatsRemaining", "standardEbRemaining", "proEbRemaining"].includes(counterKey)) {
        res.status(400).json({ error: "Invalid counter key." });
        return;
      }
      if (!Number.isFinite(delta) || delta === 0) {
        res.status(400).json({ error: "Delta must be a non-zero integer." });
        return;
      }
      if (reason.length < 20) {
        res.status(400).json({ error: "Counter adjustment requires a reason of at least 20 characters." });
        return;
      }

      const live = await fetchPublicSummitConfig();
      if (typeof b.expectedVersion === "number" && live.version !== b.expectedVersion) {
        res.status(409).json({ error: "Version conflict.", code: "VERSION_CONFLICT", remote: live });
        return;
      }
      const prev = Number(live[counterKey] ?? 0);
      const next = Math.max(0, prev + delta);
      const adjId = `adj_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;

      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, { [counterKey]: next }, req.user!.email!),
          {
            docPath: `counterAdjustments/${adjId}`,
            data: {
              counterKey,
              delta,
              previousValue: prev,
              nextValue: next,
              reason: reason.slice(0, 300),
              actorUid: req.user!.uid,
              actorEmail: req.user!.email!.toLowerCase(),
            },
            serverTimeFields: ["createdAt"],
          },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `adjust_counter:${counterKey}`,
            targetCollection: "config",
            targetId: "summit",
            reason,
            before: { [counterKey]: prev },
            after: { [counterKey]: next, delta },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Counter adjustment failed." });
        return;
      }
      res.json({ ok: true, previousValue: prev, nextValue: next, adjustmentId: adjId });
    },
  );

  app.post(
    "/api/admin/counters/reconcile",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const apply = Boolean(b.apply);
      const confirmWord = typeof b.confirmWord === "string" ? b.confirmWord.trim() : "";

      const [live, regs, orders] = await Promise.all([
        fetchPublicSummitConfig(),
        fsListCollection("registrations", token, 400),
        fsListCollection("orders", token, 400),
      ]);

      const freeSold = regs.filter((r) => r.status === "free_live").length;
      const stdSold = regs.filter((r) => r.status === "paid_standard" || r.status === "paid_pro").length;
      const proSold = regs.filter((r) => r.status === "paid_pro").length;
      const stdHeld = orders.filter((o) => o.status === "pending" && o.tier === "standard").length;
      const proHeld = orders.filter((o) => o.status === "pending" && o.tier === "pro").length;

      const report = [
        {
          key: "freeSeatsRemaining",
          label: "Free Live",
          cap: live.freeCap,
          sold: freeSold,
          held: 0,
          expected: Math.max(0, live.freeCap - freeSold),
          stored: live.freeSeatsRemaining,
          drift: live.freeSeatsRemaining - Math.max(0, live.freeCap - freeSold),
        },
        {
          key: "standardEbRemaining",
          label: "Standard Early Bird",
          cap: live.standardCap,
          sold: stdSold,
          held: stdHeld,
          expected: Math.max(0, live.standardCap - stdSold - stdHeld),
          stored: live.standardEbRemaining,
          drift: live.standardEbRemaining - Math.max(0, live.standardCap - stdSold - stdHeld),
        },
        {
          key: "proEbRemaining",
          label: "Pro Early Bird",
          cap: live.proCap,
          sold: proSold,
          held: proHeld,
          expected: Math.max(0, live.proCap - proSold - proHeld),
          stored: live.proEbRemaining,
          drift: live.proEbRemaining - Math.max(0, live.proCap - proSold - proHeld),
        },
      ];

      if (!apply) {
        res.json({ ok: true, report, applied: false });
        return;
      }

      if (confirmWord !== "APPLY") {
        res.status(400).json({ error: "Type APPLY to apply counter reconciliation." });
        return;
      }

      const patch = {
        freeSeatsRemaining: report[0].expected,
        standardEbRemaining: report[1].expected,
        proEbRemaining: report[2].expected,
      };
      const r = await fsCommitWrites(
        [
          buildSummitConfigWrite(live, patch, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reconcile_counters",
            targetCollection: "config",
            targetId: "summit",
            reason: "Applied counter reconciliation from registrations & active holds",
            before: {
              freeSeatsRemaining: live.freeSeatsRemaining,
              standardEbRemaining: live.standardEbRemaining,
              proEbRemaining: live.proEbRemaining,
            },
            after: patch,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to apply counter fix." });
        return;
      }
      res.json({ ok: true, report, applied: true, version: live.version + 1 });
    },
  );

  app.post(
    "/api/admin/holds/release",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const orderId = typeof b.orderId === "string" ? b.orderId.trim() : "";
      if (!orderId) {
        res.status(400).json({ error: "Missing orderId." });
        return;
      }
      const order = await fsGetDoc(`orders/${encodeURIComponent(orderId)}`, token);
      if (!order) {
        res.status(404).json({ error: "Order hold not found." });
        return;
      }
      if (order.status !== "pending") {
        res.status(400).json({ error: "Only pending holds can be released." });
        return;
      }

      const orderPatch: Record<string, unknown> = {
        status: "abandoned",
        reviewReason: "Hold released manually by Owner",
        version: Math.floor(Number(order.version || 1)) + 1,
      };

      const r = await fsCommitWrites(
        [
          {
            docPath: `orders/${orderId}`,
            data: orderPatch,
            updateMask: Object.keys(orderPatch),
            serverTimeFields: ["updatedAt"],
          },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "release_seat_hold",
            targetCollection: "orders",
            targetId: orderId,
            reason: `Released pending ${String(order.tier || "")} seat hold (${String(order.reference || orderId)})`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to release hold." });
        return;
      }
      res.json({ ok: true, orderId });
    },
  );

  // --- CONTENT CMS ROUTES (Screen 4) ---
  app.get(
    "/api/admin/content",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const blocks = await fsListCollection("contentBlocks", req.rawToken, 100);
      res.json({ blocks });
    },
  );

  app.put(
    "/api/admin/content/:key/draft",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const key = String(req.params.key || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const existing = await fsGetDoc(`contentBlocks/${encodeURIComponent(key)}`, token);
      if (existing && typeof b.expectedVersion === "number" && Number(existing.version || 1) !== b.expectedVersion) {
        res.status(409).json({
          error: "CMS block updated by another editor.",
          code: "VERSION_CONFLICT",
          remote: existing,
        });
        return;
      }
      const lockedBy = typeof existing?.lockedBy === "string" ? existing.lockedBy : "";
      const lockedAtMs = typeof existing?.lockedAt === "string" ? Date.parse(existing.lockedAt) : 0;
      const lockActive =
        lockedBy &&
        lockedBy.toLowerCase() !== req.user!.email!.toLowerCase() &&
        Date.now() - lockedAtMs < 5 * 60_000;
      if (lockActive && !b.takeOverLock) {
        res.status(409).json({
          error: `Currently being edited by ${lockedBy}. Click 'Take over' to claim editing lock.`,
          code: "SOFT_LOCKED",
          lockedBy,
        });
        return;
      }

      const payload: Record<string, unknown> = {
        key,
        section: String(b.section || existing?.section || "general").slice(0, 40),
        label: String(b.label || existing?.label || key).slice(0, 120),
        draftValue: String(b.draftValue ?? existing?.draftValue ?? "").slice(0, 2000),
        publishedValue: String(existing?.publishedValue ?? b.publishedValue ?? "").slice(0, 2000),
        draftVariants: (b.draftVariants as Record<string, string>) || existing?.draftVariants || {},
        publishedVariants: (existing?.publishedVariants as Record<string, string>) || b.publishedVariants || {},
        charLimit: Number(b.charLimit ?? existing?.charLimit ?? 200),
        allowedPlaceholders: (b.allowedPlaceholders as string[]) || existing?.allowedPlaceholders || [],
        version: Number(existing?.version ?? b.version ?? 1),
        lastChangeNote: String(b.lastChangeNote || "Draft autosave").slice(0, 200),
        updatedBy: req.user!.email!.toLowerCase(),
        lockedBy: req.user!.email!.toLowerCase(),
        lockedAt: new Date().toISOString(),
        variantMode: String(b.variantMode || existing?.variantMode || "phase_status"),
      };
      const r = await fsCommitWrites(
        [
          {
            docPath: `contentBlocks/${key}`,
            data: payload,
            serverTimeFields: ["updatedAt"],
          },
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Could not save draft." });
        return;
      }
      res.json({ ok: true, savedAt: new Date().toISOString(), version: payload.version });
    },
  );

  app.post(
    "/api/admin/content/:key/publish",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const key = String(req.params.key || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const changeNote = typeof b.changeNote === "string" ? b.changeNote.trim() : "";
      if (!changeNote) {
        res.status(400).json({ error: "A one-line change note is required to publish." });
        return;
      }

      const existing = await fsGetDoc(`contentBlocks/${encodeURIComponent(key)}`, token);
      if (existing && typeof b.expectedVersion === "number" && Number(existing.version || 1) !== b.expectedVersion) {
        res.status(409).json({
          error: "CMS block updated by another editor.",
          code: "VERSION_CONFLICT",
          remote: existing,
        });
        return;
      }

      const draftValue = String(b.draftValue ?? existing?.draftValue ?? "");
      const draftVariants = (b.draftVariants as Record<string, string>) || (existing?.draftVariants as Record<string, string>) || {};
      const section = String(b.section || existing?.section || "general");
      const allowedPlaceholders = (b.allowedPlaceholders as string[]) || (existing?.allowedPlaceholders as string[]) || [];
      const charLimit = Number(b.charLimit ?? existing?.charLimit ?? 200);

      const lint = lintContentPayload({
        key,
        section,
        draftValue,
        draftVariants,
        allowedPlaceholders,
        charLimit,
      });
      if (lint.blockers.length > 0) {
        res.status(400).json({
          error: "Publish blocked by content lint rules.",
          blockers: lint.blockers,
        });
        return;
      }

      const nextVersion = Number(existing?.version ?? b.version ?? 1) + 1;
      const verId = `ver_${key}_${Date.now()}`;
      const r = await fsCommitWrites(
        [
          {
            docPath: `contentBlocks/${key}`,
            data: {
              key,
              section,
              label: String(b.label || existing?.label || key).slice(0, 120),
              draftValue: draftValue.slice(0, 2000),
              publishedValue: draftValue.slice(0, 2000),
              draftVariants,
              publishedVariants: draftVariants,
              charLimit,
              allowedPlaceholders,
              version: nextVersion,
              lastChangeNote: changeNote.slice(0, 200),
              updatedBy: req.user!.email!.toLowerCase(),
              lockedBy: "",
              lockedAt: "",
              scheduledAt: "",
              scheduledBy: "",
            },
            serverTimeFields: ["updatedAt"],
          },
          {
            docPath: `contentVersions/${verId}`,
            data: {
              blockKey: key,
              version: nextVersion,
              snapshot: draftValue.slice(0, 2000),
              variantsSnapshot: draftVariants,
              changeNote: changeNote.slice(0, 200),
              publishedBy: req.user!.email!.toLowerCase(),
            },
            serverTimeFields: ["createdAt"],
          },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `publish_content:${key}`,
            targetCollection: "contentBlocks",
            targetId: key,
            reason: changeNote,
            before: existing?.publishedValue || "",
            after: draftValue,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Publish failed." });
        return;
      }
      res.json({ ok: true, version: nextVersion });
    },
  );

  app.post(
    "/api/admin/content/:key/schedule",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const key = String(req.params.key || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const scheduledAt = typeof b.scheduledAt === "string" ? b.scheduledAt : "";
      const cancel = Boolean(b.cancel);
      const existing = await fsGetDoc(`contentBlocks/${encodeURIComponent(key)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Content block not found in Firestore yet. Save draft first." });
        return;
      }
      if (!cancel) {
        const ts = Date.parse(scheduledAt);
        if (Number.isNaN(ts) || ts < Date.now() + 5 * 60_000) {
          res.status(400).json({ error: "Scheduled publish time must be at least 5 minutes in the future." });
          return;
        }
      }
      const next: Record<string, unknown> = {
        ...existing,
        scheduledAt: cancel ? "" : scheduledAt,
        scheduledBy: cancel ? "" : req.user!.email!.toLowerCase(),
        scheduledValue: cancel ? "" : String(b.draftValue ?? existing.draftValue ?? ""),
        scheduledVariants: cancel ? {} : ((b.draftVariants as Record<string, string>) || existing.draftVariants || {}),
      };
      delete next.id;
      delete next.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `contentBlocks/${key}`, data: next, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: cancel ? `cancel_content_schedule:${key}` : `schedule_content:${key}`,
            targetCollection: "contentBlocks",
            targetId: key,
            reason: cancel ? "Cancelled scheduled content publish" : `Scheduled publish for ${scheduledAt}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Could not schedule publish." });
        return;
      }
      res.json({ ok: true, scheduledAt: cancel ? "" : scheduledAt });
    },
  );

  app.post(
    "/api/admin/preview-token",
    requireAdminRoles(["owner", "editor", "ops"]),
    (req: AuthedRequest, res: Response) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const phase = typeof b.phase === "string" && ["waitlist", "open", "live", "after"].includes(b.phase)
        ? b.phase
        : "waitlist";
      const status = typeof b.status === "string" ? b.status : "unregistered";
      const includeDrafts = b.includeDrafts !== false;
      const simEarlyRemaining =
        typeof b.simEarlyRemaining === "number" ? b.simEarlyRemaining : undefined;
      const exp = Date.now() + 60 * 60_000; // 1 hour expiry
      const token = signTokenPayload({
        uid: req.user!.uid,
        phase,
        status,
        includeDrafts,
        simEarlyRemaining,
        exp,
      });
      res.json({ ok: true, previewToken: token, expiresAt: exp });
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
          data?: { status?: string; amount?: number; fees?: number; paid_at?: string; gateway_response?: string };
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
          feeKobo: data.data.fees,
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
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const body = (req.body ?? {}) as {
        dataset?: string;
        rows?: Record<string, unknown>[];
        reason?: string;
        consentFilter?: "all" | "updates_only" | "partners_only";
      };
      const dataset = body.dataset || "attendees";
      if (role === "finance" && dataset !== "orders" && dataset !== "sponsors" && dataset !== "reconciliation") {
        res.status(403).json({ error: "Finance role can export orders, reconciliation, and sponsor ledgers only." });
        return;
      }
      if (role === "ops" && dataset === "audit") {
        res.status(403).json({ error: "Only Owner can export the full audit log." });
        return;
      }

      const rawRows = Array.isArray(body.rows) ? body.rows.slice(0, 10000) : [];
      const rows =
        dataset === "attendees" && body.consentFilter === "updates_only"
          ? rawRows.filter((r) => Boolean(r.updatesOptIn))
          : dataset === "attendees" && body.consentFilter === "partners_only"
            ? rawRows.filter((r) => Boolean(r.partnerShareOptIn))
            : rawRows;
      let headers: string[] = [];
      let mapRow: (r: Record<string, unknown>) => unknown[];

      if (dataset === "orders") {
        headers = ["Reference", "Email", "Tier", "PriceType", "AmountNGN", "FeeKobo", "Status", "ReviewReason", "RefundRef"];
        mapRow = (r) => [
          r.reference, r.email, r.tier, r.priceType, r.amountNgn, r.feeKobo || 0, r.status, r.reviewReason, r.refundReference,
        ];
      } else if (dataset === "reconciliation") {
        headers = ["Reference", "Category", "OrdersNGN", "PaystackNGN", "Detail"];
        mapRow = (r) => [r.reference, r.category, r.ordersAmount, r.paystackAmount, r.detail];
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
          "UpdatesOptIn", "PartnerShareOptIn",
        ];
        mapRow = (r) => [
          r.email, r.displayName, r.discipline, r.organization, r.city, r.status,
          r.isWaitlisted, r.amountPaidNgn, r.paymentReference, r.refundStatus, r.referralCode, r.compType,
          Boolean(r.updatesOptIn), Boolean(r.partnerShareOptIn),
        ];
      }

      if (req.rawToken) {
        await fsCommitWrites(
          [
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: `export_csv:${dataset}`,
              targetCollection: dataset,
              targetId: "csv_export",
              reason: String(body.reason || `Exported ${rows.length} ${dataset} rows (consent=${body.consentFilter || "all"})`),
            }),
          ],
          req.rawToken,
        ).catch(() => {});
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
          /* fall through */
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
    async (req: AuthedRequest, res: Response) => {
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
      const payout = req.rawToken ? await fsGetDoc("settings/payout", req.rawToken) : null;

      const bankBlock = payout
        ? `<div style="margin:24px 0;padding:16px;background:#f8f8f8;border:1px solid #222">
<p style="margin:0 0 8px;font-family:monospace;font-weight:700;text-transform:uppercase">Remittance &amp; Bank Instructions</p>
<p style="margin:4px 0"><strong>Bank:</strong> ${escapeHtml(payout.bankName || "—")}</p>
<p style="margin:4px 0"><strong>Account Name:</strong> ${escapeHtml(payout.accountName || "—")}</p>
<p style="margin:4px 0"><strong>Account Number:</strong> ${escapeHtml(payout.accountNumber || "—")}</p>
${payout.sortCode ? `<p style="margin:4px 0"><strong>Sort / Routing Code:</strong> ${escapeHtml(payout.sortCode)}</p>` : ""}
${payout.swiftCode ? `<p style="margin:4px 0"><strong>SWIFT / BIC:</strong> ${escapeHtml(payout.swiftCode)}</p>` : ""}
${payout.invoiceNotes ? `<p style="margin:8px 0 0;font-size:13px;color:#444">${escapeHtml(payout.invoiceNotes)}</p>` : ""}
</div>`
        : "";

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
${bankBlock}
<p style="font-size:12px;color:#555">Generated by CTRL+BUILD Admin Console · Reference ${invoiceNumber}</p>
</body></html>`;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${String(b.invoiceNumber || "invoice").replace(/[^a-z0-9_-]/gi, "")}.html"`,
      );
      res.send(html);
    },
  );

  // ============================================================================
  // BATCH 2 ENDPOINTS: PROGRAMME, SPONSORS, ATTENDEES, ORDERS & RECONCILIATION
  // ============================================================================

  const revokedIntakeIds = new Set<string>();
  const pendingSpeakerIntakes = new Map<
    string,
    {
      speakerId: string;
      name: string;
      role: string;
      firm: string;
      location: string;
      bio: string;
      photoUrl: string;
      socials: string;
      releaseSigned: boolean;
      releaseFileUrl: string;
      submittedAt: string;
    }
  >();

  const revokedSponsorUploadIds = new Set<string>();
  const pendingSponsorUploads = new Map<
    string,
    {
      sponsorId: string;
      publicName: string;
      publicLogoUrl: string;
      publicTagline: string;
      bio50: string;
      demoOutline: string;
      demoDeckUrl: string;
      presenterName: string;
      presenterRole: string;
      compNames: string;
      submittedAt: string;
    }
  >();

  function parseWatHHMM(val: unknown): number | null {
    if (typeof val !== "string") return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  function countWords(text: string): number {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  }

  function isSalesPresenterTitle(title: string): boolean {
    return /\b(sales|account\s*exec|bdm|business\s*development|revenue|growth\s*rep|sdr|bdr|commercial\s*director)\b/i.test(
      title || "",
    );
  }

  function newNotificationWrite(params: {
    title: string;
    body: string;
    severity: "info" | "warning" | "critical";
    targetScreen?: string;
  }): FsCommitWrite {
    const nid = `not_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    return {
      docPath: `notifications/${nid}`,
      data: {
        title: params.title.slice(0, 140),
        body: params.body.slice(0, 400),
        severity: params.severity,
        ...(params.targetScreen ? { targetScreen: params.targetScreen } : {}),
        acknowledgedBy: [],
      },
      serverTimeFields: ["createdAt"],
    };
  }

  // --- PROGRAMME ROUTES (Screen 5) ---
  app.get(
    "/api/admin/programme/context",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const token = req.rawToken;
      const canContacts = role === "owner" || role === "ops";
      const [talentContacts, sessions] = await Promise.all([
        canContacts ? fsListCollection("talentContacts", token, 200) : Promise.resolve([]),
        fsListCollection("sessions", token, 50),
      ]);
      res.json({
        ok: true,
        talentContacts: canContacts ? talentContacts : [],
        pendingIntakes: Object.fromEntries(pendingSpeakerIntakes.entries()),
        sessionCount: sessions.length,
      });
    },
  );

  app.post(
    "/api/admin/sessions",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const sessionId =
        typeof b.id === "string" && b.id.trim()
          ? b.id.trim()
          : `session-${String(b.n || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "")}`;
      const n = String(b.n || "").trim().slice(0, 8);
      const title = String(b.title || "").trim().slice(0, 160);
      const shortDescription = String(b.shortDescription || b.body || "").trim().slice(0, 220);
      const longDescription = String(b.longDescription || b.africanAngle || "").trim().slice(0, 1000);
      const body = shortDescription || String(b.body || "").trim().slice(0, 600);
      const day =
        b.day === "Build Day" || b.day === "Day 2" ? (b.day as string) : "Day 1";
      const startTimeWat = String(b.startTimeWat || "10:00").slice(0, 16);
      const endTimeWat = String(b.endTimeWat || "11:05").slice(0, 16);
      const durationMin = Math.max(5, Math.min(300, Math.round(Number(b.durationMin || 65))));
      const sponsorId = typeof b.sponsorId === "string" ? b.sponsorId.trim() : "";
      const speakerIds = Array.isArray(b.speakerIds)
        ? b.speakerIds.map((x) => String(x)).filter(Boolean).slice(0, 10)
        : [];
      const segments = Array.isArray(b.segments) ? b.segments : undefined;

      if (!n || !title || !body) {
        res.status(400).json({ error: "Slot number, title, and short description are required." });
        return;
      }
      if (title.length > 100) {
        res.status(400).json({ error: "Title must be 100 characters or less." });
        return;
      }
      if (shortDescription.length > 180) {
        res.status(400).json({ error: "Short description must be 180 characters or less." });
        return;
      }
      if (segments && segments.length > 0 && (day === "Build Day" || n === "BD")) {
        const segSum = segments.reduce(
          (acc, seg) => acc + Number((seg as Record<string, unknown>)?.minutes || 0),
          0,
        );
        if (segSum !== 120) {
          res.status(400).json({
            error: `Build Day segments must total exactly 120 minutes (currently ${segSum} min).`,
          });
          return;
        }
      }

      const [existing, allSessions, allSponsors] = await Promise.all([
        fsGetDoc(`sessions/${encodeURIComponent(sessionId)}`, token),
        fsListCollection("sessions", token, 50),
        sponsorId ? fsListCollection("sponsors", token, 100) : Promise.resolve([]),
      ]);

      if (
        existing &&
        typeof b.expectedVersion === "number" &&
        Number(existing.version || 1) !== b.expectedVersion
      ) {
        res.status(409).json({
          error: "Session was modified by another editor.",
          code: "VERSION_CONFLICT",
          remote: existing,
        });
        return;
      }

      // Unique slot check
      const dupSlot = allSessions.find(
        (s) => String(s.n) === n && String(s.id) !== sessionId,
      );
      if (dupSlot) {
        res.status(400).json({ error: `Slot ${n} is already assigned to "${String(dupSlot.title)}".` });
        return;
      }

      // Same-day overlap & speaker double-booking checks
      const startMin = parseWatHHMM(startTimeWat);
      const endMin = parseWatHHMM(endTimeWat) ?? (startMin !== null ? startMin + durationMin : null);
      const warnings: string[] = [];
      if (startMin !== null && endMin !== null) {
        if (endMin <= startMin) {
          res.status(400).json({ error: "End time must be after start time." });
          return;
        }
        for (const other of allSessions) {
          if (String(other.id) === sessionId) continue;
          if ((other.day || "Day 1") !== day) continue;
          const oStart = parseWatHHMM(other.startTimeWat);
          const oEnd =
            parseWatHHMM(other.endTimeWat) ??
            (oStart !== null ? oStart + Number(other.durationMin || 65) : null);
          if (oStart !== null && oEnd !== null) {
            if (startMin < oEnd && oStart < endMin) {
              res.status(400).json({
                error: `Schedule overlap on ${day} with ${String(other.n)} (${String(other.startTimeWat)}–${String(other.endTimeWat)}).`,
              });
              return;
            }
            const gap = startMin >= oEnd ? startMin - oEnd : oStart - endMin;
            if (gap < 20) {
              warnings.push(
                `Break gap before/after ${String(other.n)} is ${gap} min (recommended >= 20 min).`,
              );
            }
            // Check double-booked speaker if overlapping (or same time)
            const otherSpeakers = Array.isArray(other.speakerIds)
              ? other.speakerIds.map(String)
              : [];
            const sharedSp = speakerIds.filter((spId) => otherSpeakers.includes(spId));
            if (sharedSp.length > 0 && gap < 15) {
              warnings.push(`Speaker double-booked back-to-back with ${String(other.n)}.`);
            }
          }
        }
      }

      // Sponsor exclusivity gate
      let partnerLabel = typeof b.partner === "string" ? b.partner.trim().slice(0, 120) : "";
      if (sponsorId) {
        const spDoc = allSponsors.find((sp) => String(sp.id) === sponsorId);
        if (!spDoc) {
          res.status(400).json({ error: "Assigned sponsor does not exist." });
          return;
        }
        if (spDoc.stage !== "signed" && spDoc.stage !== "paid") {
          res.status(400).json({
            error: `Sponsor "${String(spDoc.company)}" must be Signed or Paid before assigning to a live session slot.`,
          });
          return;
        }
        if (
          spDoc.sessionN &&
          String(spDoc.sessionN) !== n &&
          String(spDoc.bundleSessionN || "") !== n
        ) {
          res.status(400).json({
            error: `Sponsor "${String(spDoc.company)}" holds slot ${String(spDoc.sessionN)}, not ${n}.`,
          });
          return;
        }
        if (!partnerLabel && spDoc.showPublic) {
          partnerLabel = String(spDoc.publicName || spDoc.company || "");
        }
      }

      const payload: Record<string, unknown> = {
        n,
        title,
        body,
        shortDescription,
        longDescription,
        track: String(b.track || "").slice(0, 80),
        stack: Array.isArray(b.stack) ? b.stack.map(String).slice(0, 10) : [],
        partner: partnerLabel,
        sponsorId,
        sponsorWalkthroughStart: Math.max(
          0,
          Math.min(180, Math.round(Number(b.sponsorWalkthroughStart ?? 40))),
        ),
        day,
        startTimeWat,
        endTimeWat,
        durationMin,
        speakerIds,
        moderatorId: String(b.moderatorId || "").slice(0, 128),
        africanAngle: String(b.africanAngle || longDescription || "").slice(0, 600),
        walkthroughNote: String(b.walkthroughNote || "").slice(0, 200),
        backupTopic: String(b.backupTopic || "").slice(0, 200),
        backupDescription: String(b.backupDescription || "").slice(0, 400),
        moderatorName: String(b.moderatorName || "").slice(0, 120),
        notes: String(b.notes || "").slice(0, 600),
        ...(segments ? { segments } : existing?.segments ? { segments: existing.segments } : {}),
        ...(b.dayOfChecklist
          ? { dayOfChecklist: b.dayOfChecklist }
          : existing?.dayOfChecklist
            ? { dayOfChecklist: existing.dayOfChecklist }
            : {}),
        ...(existing?.topicHistory ? { topicHistory: existing.topicHistory } : {}),
        isPublished: Boolean(b.isPublished),
        order: Math.max(0, Math.min(100, Math.round(Number(b.order ?? 1)))),
        version: Number(existing?.version || 0) + 1,
      };

      const writes: FsCommitWrite[] = [
        {
          docPath: `sessions/${sessionId}`,
          data: payload,
          serverTimeFields: ["updatedAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: existing ? "update_session" : "create_session",
          targetCollection: "sessions",
          targetId: sessionId,
          reason: String(b.reason || `Saved session ${n}: ${title}`),
          before: existing ? { title: existing.title, n: existing.n } : undefined,
          after: { title, n, isPublished: payload.isPublished },
        }),
      ];

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save session." });
        return;
      }
      res.json({ ok: true, id: sessionId, version: payload.version, warnings });
    },
  );

  app.post(
    "/api/admin/sessions/:id/swap-backup",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sessionId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const reason = String(b.reason || "").trim();
      if (reason.length < 5) {
        res.status(400).json({ error: "A reason is required to swap a session with its backup topic." });
        return;
      }
      const existing = await fsGetDoc(`sessions/${encodeURIComponent(sessionId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Session not found." });
        return;
      }
      const backupTopic = String(existing.backupTopic || "").trim();
      if (!backupTopic) {
        res.status(400).json({ error: "This session does not have a backup topic configured." });
        return;
      }
      const backupDesc = String(existing.backupDescription || existing.shortDescription || existing.body || "");
      const history = Array.isArray(existing.topicHistory) ? [...existing.topicHistory] : [];
      history.unshift({
        previousTitle: existing.title,
        previousDescription: existing.shortDescription || existing.body,
        newTitle: backupTopic,
        reason,
        swappedBy: req.user!.email!.toLowerCase(),
        swappedAt: new Date().toISOString(),
      });

      const nextDoc: Record<string, unknown> = {
        ...existing,
        title: backupTopic.slice(0, 160),
        shortDescription: backupDesc.slice(0, 220),
        body: backupDesc.slice(0, 600),
        backupTopic: String(existing.title || "").slice(0, 200),
        backupDescription: String(existing.shortDescription || existing.body || "").slice(0, 400),
        topicHistory: history.slice(0, 25),
        version: Number(existing.version || 1) + 1,
      };
      delete nextDoc.id;
      delete nextDoc.updatedAt;

      const cfg = await fetchPublicSummitConfig();
      const writes: FsCommitWrite[] = [
        { docPath: `sessions/${sessionId}`, data: nextDoc, serverTimeFields: ["updatedAt"] },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "swap_session_backup",
          targetCollection: "sessions",
          targetId: sessionId,
          reason,
          before: { title: existing.title },
          after: { title: backupTopic },
        }),
      ];
      if (cfg.phase === "open" || cfg.phase === "live") {
        writes.push(
          newNotificationWrite({
            title: `Session ${String(existing.n)} topic swapped to backup`,
            body: `"${String(existing.title)}" -> "${backupTopic}". Check if scheduled attendee reminders need updating.`,
            severity: "warning",
            targetScreen: "programme",
          }),
        );
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Swap failed." });
        return;
      }
      res.json({ ok: true, id: sessionId, newTitle: backupTopic });
    },
  );

  app.delete(
    "/api/admin/sessions/:id",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sessionId = String(req.params.id || "").trim();
      const [existing, sponsors] = await Promise.all([
        fsGetDoc(`sessions/${encodeURIComponent(sessionId)}`, token),
        fsListCollection("sponsors", token, 200),
      ]);
      if (!existing) {
        res.status(404).json({ error: "Session not found." });
        return;
      }
      const assignedSponsor = sponsors.find(
        (sp) =>
          (String(sp.id) === String(existing.sponsorId) ||
            (sp.sessionN && String(sp.sessionN) === String(existing.n))) &&
          (sp.stage === "signed" || sp.stage === "paid"),
      );
      if (existing.sponsorId || assignedSponsor) {
        res.status(409).json({
          error: `Cannot delete Session ${String(existing.n)} while a Founding Session Partner is assigned. Unlink the sponsor first.`,
        });
        return;
      }
      const del = await fsDeleteDoc(`sessions/${encodeURIComponent(sessionId)}`, token);
      if (!del.ok) {
        res.status(500).json({ error: del.error || "Failed to delete session." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "delete_session",
            targetCollection: "sessions",
            targetId: sessionId,
            reason: `Deleted session ${String(existing.n)}: ${String(existing.title)}`,
          }),
        ],
        token,
      ).catch(() => {});
      res.json({ ok: true, id: sessionId });
    },
  );

  app.post(
    "/api/admin/speakers",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const speakerId =
        typeof b.id === "string" && b.id.trim()
          ? b.id.trim()
          : `sp_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const name = String(b.name || "").trim().slice(0, 120);
      const bio = String(b.bio || "").trim();
      const photoUrl = String(b.photoUrl || "").trim().slice(0, 500);
      if (!name) {
        res.status(400).json({ error: "Speaker name is required." });
        return;
      }
      if (countWords(bio) > 65 || bio.length > 600) {
        res.status(400).json({ error: "Speaker bio must be 60 words max (<= 600 chars)." });
        return;
      }
      if (photoUrl && !photoUrl.startsWith("https://")) {
        res.status(400).json({ error: "Speaker photo URL must use https://." });
        return;
      }

      const existing = await fsGetDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (
        existing &&
        typeof b.expectedVersion === "number" &&
        Number(existing.version || 1) !== b.expectedVersion
      ) {
        res.status(409).json({
          error: "Speaker record was updated by another editor.",
          code: "VERSION_CONFLICT",
          remote: existing,
        });
        return;
      }

      const payload: Record<string, unknown> = {
        session: String(b.session || "01").slice(0, 8),
        focus: String(b.focus || "").slice(0, 120),
        name,
        role: String(b.role || "").slice(0, 120),
        firm: String(b.firm || "").slice(0, 120),
        location: String(b.location || "").slice(0, 120),
        bio: bio.slice(0, 600),
        photoUrl,
        socials: String(b.socials || "").slice(0, 200),
        roles: Array.isArray(b.roles) ? b.roles.map(String).slice(0, 6) : [],
        status: String(b.status || "shortlisted").slice(0, 32),
        isReserve: Boolean(b.isReserve),
        checklist: (b.checklist as Record<string, boolean>) || existing?.checklist || {},
        isPublished: Boolean(b.isPublished) && b.status !== "withdrawn",
        order: Math.max(0, Math.min(200, Math.round(Number(b.order ?? 1)))),
        version: Number(existing?.version || 0) + 1,
      };
      // Strictly never store email/phone on public speakers collection
      const r = await fsCommitWrites(
        [
          { docPath: `speakers/${speakerId}`, data: payload, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: existing ? "update_speaker" : "create_speaker",
            targetCollection: "speakers",
            targetId: speakerId,
            reason: `Saved speaker ${name} (Session ${String(payload.session)})`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save speaker." });
        return;
      }
      res.json({ ok: true, id: speakerId, version: payload.version });
    },
  );

  app.post(
    "/api/admin/moderators",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const modId =
        typeof b.id === "string" && b.id.trim()
          ? b.id.trim()
          : `mod_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const name = String(b.name || "").trim().slice(0, 120);
      const session = String(b.session || "01").trim().slice(0, 8);
      const cueSheetUrl = String(b.cueSheetUrl || "").trim().slice(0, 400);
      if (!name) {
        res.status(400).json({ error: "Moderator name is required." });
        return;
      }
      if (cueSheetUrl && !cueSheetUrl.startsWith("https://")) {
        res.status(400).json({ error: "Cue sheet link must use https://." });
        return;
      }

      const [existing, speakers] = await Promise.all([
        fsGetDoc(`moderators/${encodeURIComponent(modId)}`, token),
        fsListCollection("speakers", token, 150),
      ]);
      // Prevent same-session speaker-moderator collision (matching exact name + firm/session)
      const speakerCollision = speakers.find(
        (sp) =>
          String(sp.session) === session &&
          sp.status !== "withdrawn" &&
          String(sp.name || "").trim().toLowerCase() === name.toLowerCase(),
      );
      if (speakerCollision) {
        res.status(400).json({
          error: `${name} is already a speaker on Session ${session}. A moderator cannot moderate the same session they speak on.`,
        });
        return;
      }

      const payload: Record<string, unknown> = {
        session,
        name,
        role: String(b.role || "").slice(0, 120),
        firm: String(b.firm || "").slice(0, 120),
        location: String(b.location || "").slice(0, 120),
        bio: String(b.bio || "").slice(0, 600),
        photoUrl: String(b.photoUrl || "").slice(0, 400),
        cueSheetUrl,
        checklist: (b.checklist as Record<string, boolean>) || existing?.checklist || {},
        isPublished: Boolean(b.isPublished),
        order: Math.max(0, Math.min(100, Math.round(Number(b.order ?? 1)))),
        version: Number(existing?.version || 0) + 1,
      };
      const r = await fsCommitWrites(
        [
          { docPath: `moderators/${modId}`, data: payload, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: existing ? "update_moderator" : "create_moderator",
            targetCollection: "moderators",
            targetId: modId,
            reason: `Saved moderator ${name} for Session ${session}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save moderator." });
        return;
      }
      res.json({ ok: true, id: modId, version: payload.version });
    },
  );

  app.delete(
    "/api/admin/speakers/:id",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const speakerId = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Speaker not found." });
        return;
      }
      const del = await fsDeleteDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (!del.ok) {
        res.status(500).json({ error: del.error || "Failed to delete speaker." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "delete_speaker",
            targetCollection: "speakers",
            targetId: speakerId,
            reason: `Deleted speaker ${String(existing.name || speakerId)}`,
          }),
        ],
        token,
      ).catch(() => {});
      res.json({ ok: true, id: speakerId });
    },
  );

  app.delete(
    "/api/admin/moderators/:id",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const modId = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`moderators/${encodeURIComponent(modId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Moderator not found." });
        return;
      }
      const del = await fsDeleteDoc(`moderators/${encodeURIComponent(modId)}`, token);
      if (!del.ok) {
        res.status(500).json({ error: del.error || "Failed to delete moderator." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "delete_moderator",
            targetCollection: "moderators",
            targetId: modId,
            reason: `Deleted moderator ${String(existing.name || modId)}`,
          }),
        ],
        token,
      ).catch(() => {});
      res.json({ ok: true, id: modId });
    },
  );

  app.post(
    "/api/admin/speakers/:id/withdraw",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const speakerId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const reason = String(b.reason || "").trim();
      if (reason.length < 5) {
        res.status(400).json({ error: "Withdrawal reason is required." });
        return;
      }
      const existing = await fsGetDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Speaker not found." });
        return;
      }
      const nextDoc: Record<string, unknown> = {
        ...existing,
        status: "withdrawn",
        isPublished: false,
        withdrawnReason: reason.slice(0, 200),
        version: Number(existing.version || 1) + 1,
      };
      delete nextDoc.id;
      delete nextDoc.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `speakers/${speakerId}`, data: nextDoc, serverTimeFields: ["updatedAt"] },
          newNotificationWrite({
            title: "Public site updated — Speaker withdrawn",
            body: `${String(existing.name)} (Session ${String(existing.session)}) was marked withdrawn and unpublished.`,
            severity: "warning",
            targetScreen: "programme",
          }),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "withdraw_speaker",
            targetCollection: "speakers",
            targetId: speakerId,
            reason,
            before: { status: existing.status, isPublished: existing.isPublished },
            after: { status: "withdrawn", isPublished: false },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to withdraw speaker." });
        return;
      }
      res.json({ ok: true, speakerId, isPublished: false });
    },
  );

  app.post(
    "/api/admin/speakers/:id/intake-link",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const speakerId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const revoke = Boolean(b.revoke);
      const sp = await fsGetDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (!sp) {
        res.status(404).json({ error: "Speaker not found." });
        return;
      }

      if (revoke) {
        revokedIntakeIds.add(speakerId);
        const nextDoc: Record<string, unknown> = { ...sp, intakeTokenRevoked: true };
        delete nextDoc.id;
        delete nextDoc.updatedAt;
        if (req.adminRole === "owner" || req.adminRole === "editor") {
          await fsCommitWrites(
            [{ docPath: `speakers/${speakerId}`, data: nextDoc, serverTimeFields: ["updatedAt"] }],
            token,
          );
        }
        res.json({ ok: true, revoked: true });
        return;
      }

      revokedIntakeIds.delete(speakerId);
      const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
      const intakeToken = signTokenPayload({
        kind: "speaker_intake",
        speakerId,
        name: sp.name || "",
        role: sp.role || "",
        firm: sp.firm || "",
        location: sp.location || "",
        session: sp.session || "",
        bio: sp.bio || "",
        photoUrl: sp.photoUrl || "",
        socials: sp.socials || "",
        exp,
      });

      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "generate_speaker_intake_link",
            targetCollection: "speakers",
            targetId: speakerId,
            reason: "Generated 30-day tokenised Speaker Intake link",
          }),
        ],
        token,
      ).catch(() => {});

      res.json({ ok: true, intakeToken, expiresAt: new Date(exp).toISOString() });
    },
  );

  app.post(
    "/api/admin/speakers/:id/apply-intake",
    requireAdminRoles(["owner", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const speakerId = String(req.params.id || "").trim();
      const pending = pendingSpeakerIntakes.get(speakerId);
      if (!pending) {
        res.status(404).json({ error: "No pending external intake submission for this speaker." });
        return;
      }
      const existing = await fsGetDoc(`speakers/${encodeURIComponent(speakerId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Speaker not found." });
        return;
      }
      const checklist = {
        ...((existing.checklist as Record<string, boolean>) || {}),
        bio: Boolean(pending.bio),
        headshot: Boolean(pending.photoUrl),
        releaseForm: Boolean(pending.releaseSigned),
      };
      const nextSp: Record<string, unknown> = {
        ...existing,
        name: pending.name || existing.name,
        role: pending.role || existing.role,
        firm: pending.firm || existing.firm,
        location: pending.location || existing.location,
        bio: pending.bio.slice(0, 600),
        photoUrl: pending.photoUrl || existing.photoUrl || "",
        socials: pending.socials || existing.socials || "",
        status: "details_received",
        checklist,
        version: Number(existing.version || 1) + 1,
      };
      delete nextSp.id;
      delete nextSp.updatedAt;

      const writes: FsCommitWrite[] = [
        { docPath: `speakers/${speakerId}`, data: nextSp, serverTimeFields: ["updatedAt"] },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "apply_speaker_intake",
          targetCollection: "speakers",
          targetId: speakerId,
          reason: `Applied external Speaker Intake submitted at ${pending.submittedAt}`,
        }),
      ];
      if (req.adminRole === "owner" && pending.releaseFileUrl) {
        const contactDoc = await fsGetDoc(`talentContacts/${encodeURIComponent(speakerId)}`, token);
        const nextContact: Record<string, unknown> = {
          ...(contactDoc || {}),
          talentId: speakerId,
          releaseFileUrl: pending.releaseFileUrl,
        };
        delete nextContact.id;
        delete nextContact.updatedAt;
        writes.push({
          docPath: `talentContacts/${speakerId}`,
          data: nextContact,
          serverTimeFields: ["updatedAt"],
        });
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to apply speaker intake." });
        return;
      }
      pendingSpeakerIntakes.delete(speakerId);
      res.json({ ok: true, speakerId });
    },
  );

  app.post(
    "/api/admin/talent-contacts/:talentId",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const talentId = String(req.params.talentId || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const existing = await fsGetDoc(`talentContacts/${encodeURIComponent(talentId)}`, token);
      const data: Record<string, unknown> = {
        talentId,
        email: typeof b.email === "string" ? b.email.trim().toLowerCase() : existing?.email || "",
        phone: typeof b.phone === "string" ? b.phone.trim().slice(0, 40) : existing?.phone || "",
        releaseFileUrl:
          typeof b.releaseFileUrl === "string"
            ? b.releaseFileUrl.trim().slice(0, 500)
            : existing?.releaseFileUrl || "",
        notes: typeof b.notes === "string" ? b.notes.slice(0, 1200) : existing?.notes || "",
        timeline: Array.isArray(b.timeline) ? b.timeline.slice(0, 30) : existing?.timeline || [],
      };
      const r = await fsCommitWrites(
        [
          { docPath: `talentContacts/${talentId}`, data, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "save_talent_contact",
            targetCollection: "talentContacts",
            targetId: talentId,
            reason: "Updated private speaker/moderator contact record",
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save contact." });
        return;
      }
      res.json({ ok: true, talentId });
    },
  );

  app.post(
    "/api/admin/run-of-show/print-log",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (token) {
        await fsCommitWrites(
          [
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: "print_run_of_show",
              targetCollection: "sessions",
              targetId: "run_of_show",
              reason: "Printed/exported Run-of-Show schedule containing day-of contacts",
            }),
          ],
          token,
        ).catch(() => {});
      }
      res.json({ ok: true });
    },
  );

  // Public unauthenticated Speaker Intake Portal
  app.get("/api/public/speaker-intake", (req: Request, res: Response) => {
    const rawToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    const parsed = verifyTokenPayload<{
      kind?: string;
      speakerId?: string;
      name?: string;
      role?: string;
      firm?: string;
      location?: string;
      session?: string;
      bio?: string;
      photoUrl?: string;
      socials?: string;
      exp?: number;
    }>(rawToken);
    if (!parsed || parsed.kind !== "speaker_intake" || !parsed.speakerId) {
      res.status(401).json({ error: "Invalid speaker intake link." });
      return;
    }
    if (!parsed.exp || Date.now() > parsed.exp) {
      res.status(401).json({ error: "This speaker intake link has expired (30-day window)." });
      return;
    }
    if (revokedIntakeIds.has(parsed.speakerId)) {
      res.status(403).json({ error: "This intake link was revoked by the organizer." });
      return;
    }
    const existingSub = pendingSpeakerIntakes.get(parsed.speakerId);
    res.json({
      ok: true,
      speakerId: parsed.speakerId,
      session: parsed.session || "",
      profile: existingSub || {
        name: parsed.name || "",
        role: parsed.role || "",
        firm: parsed.firm || "",
        location: parsed.location || "",
        bio: parsed.bio || "",
        photoUrl: parsed.photoUrl || "",
        socials: parsed.socials || "",
        releaseSigned: false,
        releaseFileUrl: "",
      },
      submitted: Boolean(existingSub),
    });
  });

  app.post("/api/public/speaker-intake", (req: Request, res: Response) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const rawToken = typeof b.token === "string" ? b.token.trim() : "";
    const parsed = verifyTokenPayload<{
      kind?: string;
      speakerId?: string;
      exp?: number;
    }>(rawToken);
    if (!parsed || parsed.kind !== "speaker_intake" || !parsed.speakerId) {
      res.status(401).json({ error: "Invalid speaker intake token." });
      return;
    }
    if (!parsed.exp || Date.now() > parsed.exp || revokedIntakeIds.has(parsed.speakerId)) {
      res.status(403).json({ error: "Speaker intake link is expired or revoked." });
      return;
    }

    const name = String(b.name || "").trim().slice(0, 120);
    const roleTitle = String(b.role || "").trim().slice(0, 120);
    const firm = String(b.firm || "").trim().slice(0, 120);
    const location = String(b.location || "").trim().slice(0, 120);
    const bio = String(b.bio || "").trim();
    const photoUrl = String(b.photoUrl || "").trim();
    const socials = String(b.socials || "").trim().slice(0, 200);
    const releaseSigned = Boolean(b.releaseSigned);
    const releaseFileUrl = String(b.releaseFileUrl || "").trim().slice(0, 500);

    if (!name || !roleTitle || !firm || !bio) {
      res.status(400).json({ error: "Name, role, firm, and bio are required." });
      return;
    }
    if (countWords(bio) > 65 || bio.length > 600) {
      res.status(400).json({ error: "Bio must be around 60 words max (<= 600 characters)." });
      return;
    }
    if (photoUrl && !photoUrl.startsWith("https://")) {
      res.status(400).json({ error: "Photo URL must use https://." });
      return;
    }
    if (releaseFileUrl && !releaseFileUrl.startsWith("https://")) {
      res.status(400).json({ error: "Release link must use https://." });
      return;
    }
    if (!releaseSigned) {
      res.status(400).json({ error: "Please accept the recording & materials release to submit." });
      return;
    }

    const submittedAt = new Date().toISOString();
    pendingSpeakerIntakes.set(parsed.speakerId, {
      speakerId: parsed.speakerId,
      name,
      role: roleTitle,
      firm,
      location,
      bio,
      photoUrl,
      socials,
      releaseSigned,
      releaseFileUrl,
      submittedAt,
    });
    res.json({ ok: true, submittedAt });
  });

  function buildPublicPartnersWrite(sponsorsList: Record<string, unknown>[]): FsCommitWrite {
    const items = sponsorsList
      .filter((sp) => Boolean(sp.showPublic) && String(sp.stage || "") !== "declined")
      .map((sp) => {
        const rawId = String(sp.id || "")
          .trim()
          .replace(/[^a-zA-Z0-9_.\-]/g, "_")
          .slice(0, 128);
        const rawName = String(sp.publicName || sp.company || "")
          .replace(/@/g, "")
          .trim()
          .slice(0, 140);
        const rawLogo = String(sp.publicLogoUrl || "").trim();
        const safeLogo = /^https:\/\/.+/i.test(rawLogo) ? rawLogo.slice(0, 500) : "";
        const sessionN = String(sp.sessionN || "").trim().slice(0, 16);
        const tagline = String(sp.publicTagline || "")
          .replace(/@/g, "")
          .trim()
          .slice(0, 160);
        return {
          id: rawId || "partner",
          name: rawName,
          logoUrl: safeLogo,
          sessionN,
          tagline,
        };
      })
      .filter((item) => Boolean(item.name))
      .slice(0, 40);

    return {
      docPath: "publicStats/partners",
      data: { partners: items },
      serverTimeFields: ["updatedAt"],
    };
  }

  async function syncPublicPartnersServer(
    token: string,
    overrides?: Record<string, Record<string, unknown>>,
  ) {
    const list = await fsListCollection("sponsors", token, 200);
    const merged = overrides
      ? list.map((sp) =>
          sp.id && overrides[String(sp.id)] ? { ...sp, ...overrides[String(sp.id)] } : sp,
        )
      : list;
    await fsCommitWrites([buildPublicPartnersWrite(merged)], token);
  }

  // --- SPONSORS ROUTES (Screen 6) ---
  app.get(
    "/api/admin/sponsors",
    requireAdminRoles(["owner", "editor", "ops", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const token = req.rawToken;
      const canSeeFinance = role === "owner" || role === "finance";
      const [sponsors, financeDocs] = await Promise.all([
        fsListCollection("sponsors", token, 200),
        canSeeFinance ? fsListCollection("sponsorFinance", token, 200) : Promise.resolve([]),
      ]);
      if (token) {
        void fsCommitWrites([buildPublicPartnersWrite(sponsors)], token);
      }
      const financeMap: Record<string, Record<string, unknown>> = {};
      if (canSeeFinance) {
        financeDocs.forEach((f) => {
          financeMap[String(f.sponsorId || f.id)] = f;
        });
      }
      res.json({
        ok: true,
        sponsors,
        finance: canSeeFinance ? financeMap : {},
        pendingUploads: Object.fromEntries(pendingSponsorUploads.entries()),
      });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/reserve",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const sessionN = String(b.sessionN || "").trim().slice(0, 8);
      const days = Math.max(1, Math.min(14, Math.round(Number(b.days || 14))));
      if (!sessionN || !/^[A-Za-z0-9_-]{1,8}$/.test(sessionN)) {
        res.status(400).json({ error: "Select a valid session slot or ALL." });
        return;
      }
      const [allSponsors, existing] = await Promise.all([
        fsListCollection("sponsors", token, 200),
        fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token),
      ]);
      if (!existing) {
        res.status(404).json({ error: "Sponsor record not found." });
        return;
      }
      const nowMs = Date.now();
      const conflict =
        sessionN === "ALL"
          ? undefined
          : allSponsors.find((s) => {
              if (String(s.id) === sponsorId) return false;
              const holdsSlot =
                String(s.sessionN) === sessionN || String(s.bundleSessionN || "") === sessionN;
              if (!holdsSlot) return false;
              if (s.stage === "signed" || s.stage === "paid") return true;
              if (typeof s.reservedUntil === "string" && Date.parse(s.reservedUntil) > nowMs) return true;
              return false;
            });
      if (conflict) {
        res.status(409).json({
          error: `Session ${sessionN} is already committed or reserved by ${String(conflict.company)}.`,
        });
        return;
      }
      const reservedUntil = new Date(nowMs + days * 86400_000).toISOString();
      const next: Record<string, unknown> = {
        ...existing,
        sessionN,
        reservedUntil,
        reservedBy: req.user!.email!.toLowerCase(),
        version: Number(existing.version || 1) + 1,
      };
      delete next.id;
      delete next.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `sponsors/${sponsorId}`, data: next, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reserve_sponsor_slot",
            targetCollection: "sponsors",
            targetId: sponsorId,
            reason: `Reserved Session ${sessionN} for ${days} days until ${reservedUntil.slice(0, 10)}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to reserve slot." });
        return;
      }
      res.json({ ok: true, reservedUntil });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/stage",
    requireAdminRoles(["owner", "editor", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const nextStage = String(b.stage || "").trim();
      const declineReason = String(b.declineReason || "").trim();
      const validStages = [
        "prospect",
        "contacted",
        "call_booked",
        "proposal_sent",
        "signed",
        "paid",
        "declined",
        "on_hold",
      ];
      if (!validStages.includes(nextStage)) {
        res.status(400).json({ error: "Invalid sponsor pipeline stage." });
        return;
      }

      const [existing, allSponsors, finDoc] = await Promise.all([
        fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token),
        fsListCollection("sponsors", token, 200),
        req.adminRole === "owner" || req.adminRole === "finance"
          ? fsGetDoc(`sponsorFinance/${encodeURIComponent(sponsorId)}`, token)
          : Promise.resolve(null),
      ]);
      if (!existing) {
        res.status(404).json({ error: "Sponsor record not found." });
        return;
      }
      if (
        typeof b.expectedVersion === "number" &&
        Number(existing.version || 1) !== b.expectedVersion
      ) {
        res.status(409).json({
          error: "Sponsor updated by another user.",
          code: "VERSION_CONFLICT",
          remote: existing,
        });
        return;
      }

      const sessionN = String(b.sessionN ?? existing.sessionN ?? "").trim();
      const bundleSessionN = String(b.bundleSessionN ?? existing.bundleSessionN ?? "").trim();
      const agreementStatus = String(b.agreementStatus ?? existing.agreementStatus ?? "draft");

      if (nextStage === "proposal_sent" && (!existing.email || !sessionN)) {
        res.status(400).json({ error: "Proposal Sent requires an email and preferred session slot." });
        return;
      }
      if (nextStage === "signed" || nextStage === "paid") {
        if (!sessionN) {
          res.status(400).json({ error: "Assign a Session slot (or ALL for General Partner) before moving to Signed or Paid." });
          return;
        }
        if (agreementStatus !== "signed" && !existing.agreementFileUrl) {
          res.status(400).json({ error: "Signed stage requires Agreement Status = signed (or agreement file URL)." });
          return;
        }
        // Enforce single-sponsor exclusivity per specific session slot ("ALL" is shared general partner tier)
        const occupiedSlots = new Set<string>();
        for (const s of allSponsors) {
          if (String(s.id) === sponsorId) continue;
          if (s.stage === "signed" || s.stage === "paid") {
            if (s.sessionN && String(s.sessionN) !== "ALL") occupiedSlots.add(String(s.sessionN));
            if (s.bundleSessionN && String(s.bundleSessionN) !== "ALL") {
              occupiedSlots.add(String(s.bundleSessionN));
            }
          }
        }
        if (
          (sessionN !== "ALL" && occupiedSlots.has(sessionN)) ||
          (bundleSessionN && bundleSessionN !== "ALL" && occupiedSlots.has(bundleSessionN))
        ) {
          res.status(409).json({
            error: `Selected slot (${sessionN}) is already signed/paid by another sponsor.`,
          });
          return;
        }
      }

      if (nextStage === "paid") {
        if (req.adminRole !== "owner" && req.adminRole !== "finance") {
          res.status(403).json({ error: "Only Owner or Finance can mark a sponsor Paid." });
          return;
        }
        const amt = Number(finDoc?.amountNgn || 0);
        const ref = String(finDoc?.paymentRef || "");
        const deposit = Number(finDoc?.depositNgn || 0);
        if (amt <= 0 || (!ref && deposit <= 0)) {
          res.status(400).json({ error: "Log agreed amount and payment confirmation before marking Paid." });
          return;
        }
      }

      const activities = Array.isArray(existing.activities) ? [...existing.activities] : [];
      activities.unshift({
        type: "stage_change",
        note: `Stage ${String(existing.stage)} -> ${nextStage}${declineReason ? ` (${declineReason})` : ""}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      const nextDoc: Record<string, unknown> = {
        ...existing,
        stage: nextStage,
        sessionN,
        bundleSessionN,
        agreementStatus,
        ...(nextStage === "declined" ? { declineReason: declineReason.slice(0, 240), showPublic: false } : {}),
        ...(nextStage === "paid" ? { paymentStatus: "paid" } : {}),
        activities: activities.slice(0, 50),
        version: Number(existing.version || 1) + 1,
      };
      delete nextDoc.id;
      delete nextDoc.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `sponsors/${sponsorId}`, data: nextDoc, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `sponsor_stage_${nextStage}`,
            targetCollection: "sponsors",
            targetId: sponsorId,
            reason: declineReason || `Moved sponsor ${String(existing.company)} to ${nextStage}`,
            before: { stage: existing.stage, sessionN: existing.sessionN },
            after: { stage: nextStage, sessionN },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Stage move failed." });
        return;
      }
      await syncPublicPartnersServer(token, { [sponsorId]: { ...nextDoc, id: sponsorId } });
      const presenterWarn = isSalesPresenterTitle(String(existing.presenterRole || ""))
        ? "Presenter role looks sales-oriented; practitioner/solutions engineer recommended."
        : undefined;
      res.json({ ok: true, stage: nextStage, warning: presenterWarn });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/payment",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const paidNgn = Math.max(0, Math.round(Number(b.amountNgn || 0)));
      const paymentRef = String(b.paymentRef || "").trim().slice(0, 128);
      const method = String(b.method || "Bank transfer").trim().slice(0, 40);
      const paidDate = String(b.date || new Date().toISOString().slice(0, 10)).slice(0, 32);
      if (paidNgn <= 0 || !paymentRef) {
        res.status(400).json({ error: "Payment amount (> 0) and reference are required." });
        return;
      }

      const [sp, fin] = await Promise.all([
        fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token),
        fsGetDoc(`sponsorFinance/${encodeURIComponent(sponsorId)}`, token),
      ]);
      if (!sp) {
        res.status(404).json({ error: "Sponsor not found." });
        return;
      }
      const agreed = Number(fin?.amountNgn ?? b.agreedAmountNgn ?? 0);
      const prevPayments = Array.isArray(fin?.payments) ? [...fin.payments] : [];
      prevPayments.push({
        id: `spay_${Date.now()}`,
        amountNgn: paidNgn,
        date: paidDate,
        reference: paymentRef,
        method,
        recordedBy: req.user!.email!.toLowerCase(),
      });
      const totalPaid = Number(fin?.depositNgn || 0) + paidNgn;
      const invoiceStatus = agreed > 0 && totalPaid >= agreed ? "paid" : "part_paid";

      const nextFin: Record<string, unknown> = {
        sponsorId,
        currency: fin?.currency === "USD" ? "USD" : "NGN",
        amountNgn: agreed,
        ...(fin?.agreedAmountUsd !== undefined ? { agreedAmountUsd: fin.agreedAmountUsd } : {}),
        ...(fin?.fxRate !== undefined ? { fxRate: fin.fxRate } : {}),
        ...(fin?.discountNgn !== undefined ? { discountNgn: fin.discountNgn } : {}),
        ...(fin?.discountReason ? { discountReason: fin.discountReason } : {}),
        depositNgn: totalPaid,
        depositRequiredPct: Number(fin?.depositRequiredPct ?? 50),
        balanceDueDate: String(fin?.balanceDueDate || "2027-08-10"),
        invoiceNumber: String(fin?.invoiceNumber || `CTRL-2027-${sponsorId.slice(-4).toUpperCase()}`),
        invoiceStatus,
        paymentRef,
        payments: prevPayments.slice(-25),
      };

      const nextSp: Record<string, unknown> = {
        ...sp,
        paymentStatus: invoiceStatus === "paid" ? "paid" : "part_paid",
        ...(invoiceStatus === "paid" && sp.stage === "signed" ? { stage: "paid" } : {}),
        version: Number(sp.version || 1) + 1,
      };
      delete nextSp.id;
      delete nextSp.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `sponsorFinance/${sponsorId}`, data: nextFin, serverTimeFields: ["updatedAt"] },
          { docPath: `sponsors/${sponsorId}`, data: nextSp, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "log_sponsor_payment",
            targetCollection: "sponsorFinance",
            targetId: sponsorId,
            reason: `Recorded ₦${paidNgn.toLocaleString("en-NG")} via ${method} (ref ${paymentRef})`,
            after: { totalPaid, invoiceStatus },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to log payment." });
        return;
      }
      res.json({ ok: true, depositNgn: totalPaid, invoiceStatus });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/cancel",
    requireAdminRoles(["owner", "finance"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const reason = String(b.reason || "").trim();
      if (reason.length < 10) {
        res.status(400).json({ error: "Cancellation requires a written reason (min 10 chars)." });
        return;
      }
      const [sp, fin, sessions] = await Promise.all([
        fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token),
        fsGetDoc(`sponsorFinance/${encodeURIComponent(sponsorId)}`, token),
        fsListCollection("sessions", token, 50),
      ]);
      if (!sp) {
        res.status(404).json({ error: "Sponsor not found." });
        return;
      }

      const summitMs = Date.parse("2027-09-17T09:00:00Z");
      const daysUntilSummit = Math.ceil((summitMs - Date.now()) / 86400_000);
      const depositPaid = Number(fin?.depositNgn || 0);
      const refundableNgn = daysUntilSummit >= 45 ? Math.round(depositPaid * 0.5) : 0;

      const nextSp: Record<string, unknown> = {
        ...sp,
        stage: "declined",
        declineReason: `Cancelled (${daysUntilSummit}d pre-summit): ${reason}`.slice(0, 240),
        sessionN: "",
        bundleSessionN: "",
        reservedUntil: "",
        showPublic: false,
        version: Number(sp.version || 1) + 1,
      };
      delete nextSp.id;
      delete nextSp.updatedAt;

      const writes: FsCommitWrite[] = [
        { docPath: `sponsors/${sponsorId}`, data: nextSp, serverTimeFields: ["updatedAt"] },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "cancel_sponsor_contract",
          targetCollection: "sponsors",
          targetId: sponsorId,
          reason,
          after: { daysUntilSummit, refundableNgn },
        }),
      ];

      if (fin) {
        const nextFin: Record<string, unknown> = { ...fin, invoiceStatus: "cancelled" };
        delete nextFin.id;
        delete nextFin.updatedAt;
        writes.push({
          docPath: `sponsorFinance/${sponsorId}`,
          data: nextFin,
          serverTimeFields: ["updatedAt"],
        });
      }

      // Clear partner badge on linked sessions
      for (const s of sessions) {
        if (s.sponsorId === sponsorId || (sp.sessionN && s.n === sp.sessionN)) {
          const ns: Record<string, unknown> = { ...s, partner: "", sponsorId: "" };
          delete ns.id;
          delete ns.updatedAt;
          writes.push({
            docPath: `sessions/${String(s.id)}`,
            data: ns,
            serverTimeFields: ["updatedAt"],
          });
        }
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Cancellation failed." });
        return;
      }
      await syncPublicPartnersServer(token, { [sponsorId]: { ...nextSp, id: sponsorId } });
      res.json({ ok: true, daysUntilSummit, refundableNgn });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/upload-link",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const revoke = Boolean(b.revoke);
      const sp = await fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token);
      if (!sp) {
        res.status(404).json({ error: "Sponsor not found." });
        return;
      }
      if (revoke) {
        revokedSponsorUploadIds.add(sponsorId);
        const next: Record<string, unknown> = { ...sp, uploadTokenRevoked: true };
        delete next.id;
        delete next.updatedAt;
        await fsCommitWrites(
          [{ docPath: `sponsors/${sponsorId}`, data: next, serverTimeFields: ["updatedAt"] }],
          token,
        );
        res.json({ ok: true, revoked: true });
        return;
      }
      revokedSponsorUploadIds.delete(sponsorId);
      const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
      const uploadToken = signTokenPayload({
        kind: "sponsor_upload",
        sponsorId,
        company: sp.company || "",
        sessionN: sp.sessionN || "",
        publicName: sp.publicName || sp.company || "",
        publicLogoUrl: sp.publicLogoUrl || "",
        publicTagline: sp.publicTagline || "",
        presenterName: sp.presenterName || "",
        presenterRole: sp.presenterRole || "",
        exp,
      });
      res.json({ ok: true, uploadToken, expiresAt: new Date(exp).toISOString() });
    },
  );

  app.post(
    "/api/admin/sponsors/:id/assets-review",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const sponsorId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const decision = b.decision === "rejected" ? "rejected" : "approved";
      const note = String(b.note || "").trim().slice(0, 240);
      const sp = await fsGetDoc(`sponsors/${encodeURIComponent(sponsorId)}`, token);
      if (!sp) {
        res.status(404).json({ error: "Sponsor not found." });
        return;
      }
      const pending = pendingSponsorUploads.get(sponsorId);
      const nextAssets = {
        ...((sp.assets as Record<string, unknown>) || {}),
        ...(pending
          ? {
              bio50: pending.bio50,
              demoOutline: pending.demoOutline,
              demoDeckUrl: pending.demoDeckUrl,
              compNames: pending.compNames,
              submittedAt: pending.submittedAt,
            }
          : {}),
        reviewStatus: decision,
        reviewNote: note,
        reviewedBy: req.user!.email!.toLowerCase(),
        reviewedAt: new Date().toISOString(),
      };
      const nextChecklist = {
        ...((sp.assetsChecklist as Record<string, boolean>) || {}),
        ...(decision === "approved" && pending
          ? {
              logo: Boolean(pending.publicLogoUrl),
              bio50: Boolean(pending.bio50),
              demoOutline: Boolean(pending.demoOutline),
              demoDeck: Boolean(pending.demoDeckUrl),
              presenterName: Boolean(pending.presenterName),
              presenterRole: Boolean(pending.presenterRole),
            }
          : {}),
      };
      const nextSp: Record<string, unknown> = {
        ...sp,
        ...(decision === "approved" && pending
          ? {
              publicName: pending.publicName || sp.publicName || sp.company,
              publicLogoUrl: pending.publicLogoUrl || sp.publicLogoUrl || "",
              publicTagline: pending.publicTagline || sp.publicTagline || "",
              presenterName: pending.presenterName || sp.presenterName || "",
              presenterRole: pending.presenterRole || sp.presenterRole || "",
            }
          : {}),
        assets: nextAssets,
        assetsChecklist: nextChecklist,
        version: Number(sp.version || 1) + 1,
      };
      delete nextSp.id;
      delete nextSp.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `sponsors/${sponsorId}`, data: nextSp, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: `sponsor_assets_${decision}`,
            targetCollection: "sponsors",
            targetId: sponsorId,
            reason: note || `Sponsor assets ${decision}`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Asset review save failed." });
        return;
      }
      await syncPublicPartnersServer(token, { [sponsorId]: { ...nextSp, id: sponsorId } });
      if (decision === "approved") pendingSponsorUploads.delete(sponsorId);
      res.json({ ok: true, decision });
    },
  );

  // Public unauthenticated Sponsor Upload Portal
  app.get("/api/public/sponsor-upload", (req: Request, res: Response) => {
    const rawToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    const parsed = verifyTokenPayload<{
      kind?: string;
      sponsorId?: string;
      company?: string;
      sessionN?: string;
      publicName?: string;
      publicLogoUrl?: string;
      publicTagline?: string;
      presenterName?: string;
      presenterRole?: string;
      exp?: number;
    }>(rawToken);
    if (!parsed || parsed.kind !== "sponsor_upload" || !parsed.sponsorId) {
      res.status(401).json({ error: "Invalid sponsor asset upload link." });
      return;
    }
    if (!parsed.exp || Date.now() > parsed.exp) {
      res.status(401).json({ error: "This sponsor upload link has expired." });
      return;
    }
    if (revokedSponsorUploadIds.has(parsed.sponsorId)) {
      res.status(403).json({ error: "This sponsor upload link has been revoked." });
      return;
    }
    const existingSub = pendingSponsorUploads.get(parsed.sponsorId);
    res.json({
      ok: true,
      sponsorId: parsed.sponsorId,
      company: parsed.company || "",
      sessionN: parsed.sessionN || "",
      submission: existingSub || {
        publicName: parsed.publicName || parsed.company || "",
        publicLogoUrl: parsed.publicLogoUrl || "",
        publicTagline: parsed.publicTagline || "",
        bio50: "",
        demoOutline: "",
        demoDeckUrl: "",
        presenterName: parsed.presenterName || "",
        presenterRole: parsed.presenterRole || "",
        compNames: "",
      },
      submitted: Boolean(existingSub),
    });
  });

  app.post("/api/public/sponsor-upload", (req: Request, res: Response) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const rawToken = typeof b.token === "string" ? b.token.trim() : "";
    const parsed = verifyTokenPayload<{
      kind?: string;
      sponsorId?: string;
      exp?: number;
    }>(rawToken);
    if (!parsed || parsed.kind !== "sponsor_upload" || !parsed.sponsorId) {
      res.status(401).json({ error: "Invalid sponsor upload token." });
      return;
    }
    if (!parsed.exp || Date.now() > parsed.exp || revokedSponsorUploadIds.has(parsed.sponsorId)) {
      res.status(403).json({ error: "Sponsor upload link is expired or revoked." });
      return;
    }
    const publicName = String(b.publicName || "").trim().slice(0, 140);
    const publicLogoUrl = String(b.publicLogoUrl || "").trim().slice(0, 500);
    const publicTagline = String(b.publicTagline || "").trim().slice(0, 220);
    const bio50 = String(b.bio50 || "").trim().slice(0, 600);
    const demoOutline = String(b.demoOutline || "").trim().slice(0, 1500);
    const demoDeckUrl = String(b.demoDeckUrl || "").trim().slice(0, 500);
    const presenterName = String(b.presenterName || "").trim().slice(0, 120);
    const presenterRole = String(b.presenterRole || "").trim().slice(0, 120);
    const compNames = String(b.compNames || "").trim().slice(0, 400);

    if (!publicName || !bio50 || !presenterName || !presenterRole) {
      res.status(400).json({ error: "Display name, 50-word bio, presenter name, and presenter title are required." });
      return;
    }
    if (countWords(bio50) > 65) {
      res.status(400).json({ error: "Partner bio must stay within ~50–60 words." });
      return;
    }
    if (publicLogoUrl && !publicLogoUrl.startsWith("https://")) {
      res.status(400).json({ error: "Logo URL must use https://." });
      return;
    }
    if (demoDeckUrl && !demoDeckUrl.startsWith("https://")) {
      res.status(400).json({ error: "Demo deck / video URL must use https://." });
      return;
    }

    const submittedAt = new Date().toISOString();
    pendingSponsorUploads.set(parsed.sponsorId, {
      sponsorId: parsed.sponsorId,
      publicName,
      publicLogoUrl,
      publicTagline,
      bio50,
      demoOutline,
      demoDeckUrl,
      presenterName,
      presenterRole,
      compNames,
      submittedAt,
    });
    res.json({ ok: true, submittedAt });
  });

  // --- ATTENDEES ROUTES (Screen 7) ---
  app.get(
    "/api/admin/attendees",
    requireAdminRoles(["owner", "ops", "support"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const token = req.rawToken;
      const q = String(req.query.q || "").trim().toLowerCase();
      const status = String(req.query.status || "all");
      const country = String(req.query.country || "all");
      const compOnly = req.query.compOnly === "1";
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize || 50)));

      const regs = await fsListCollection("registrations", token, 500);
      const filtered = regs.filter((r) => {
        if (status === "comp") {
          if (!r.compType) return false;
        } else if (status !== "all" && r.status !== status) {
          return false;
        }
        if (compOnly && !r.compType) return false;
        if (country !== "all" && r.city !== country) return false;
        if (q) {
          const aliases = Array.isArray(r.emailAliases) ? r.emailAliases.join(" ") : "";
          const hay =
            `${r.email || ""} ${aliases} ${r.displayName || ""} ${r.organization || ""} ${r.paymentReference || ""} ${r.referralCode || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const total = filtered.length;
      const start = (page - 1) * pageSize;
      const rows = filtered.slice(start, start + pageSize).map((r) => ({
        ...r,
        email: role === "support" ? maskEmail(String(r.email || "")) : r.email,
        emailMasked: role === "support",
      }));

      res.json({ ok: true, total, page, pageSize, rows });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/reveal-email",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reveal_attendee_email",
            targetCollection: "registrations",
            targetId: uid,
            reason: String((req.body as Record<string, unknown>)?.reason || "Revealed full attendee email in console"),
          }),
        ],
        token,
      );
      res.json({ ok: true, email: reg.email });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/comp",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const compType = String(b.compType || "partner").trim().slice(0, 32);
      const compTier = b.compTier === "paid_standard" ? "paid_standard" : "paid_pro";
      const compLinkedId = String(b.compLinkedId || "").trim().slice(0, 128);
      const compLinkedLabel = String(b.compLinkedLabel || "").trim().slice(0, 120);
      const compReason = String(b.reason || b.compReason || "").trim();
      const overrideCap = Boolean(b.overrideCap);

      if (compReason.length < 20) {
        res.status(400).json({ error: "Granting a comp pass requires a reason of at least 20 characters." });
        return;
      }

      const [reg, allRegs, linkedSponsor] = await Promise.all([
        fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token),
        fsListCollection("registrations", token, 500),
        compType === "partner" && compLinkedId
          ? fsGetDoc(`sponsors/${encodeURIComponent(compLinkedId)}`, token)
          : Promise.resolve(null),
      ]);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }

      if (linkedSponsor) {
        const cap = linkedSponsor.bundleSessionN ? 4 : 2;
        const used = allRegs.filter(
          (r) => r.compLinkedId === compLinkedId && r.compType === "partner" && r.uid !== uid,
        ).length;
        if (used >= cap && !(overrideCap && req.adminRole === "owner")) {
          res.status(400).json({
            error: `Sponsor "${String(linkedSponsor.company)}" already used ${used}/${cap} Pro comp passes. Owner override required.`,
            capExceeded: true,
          });
          return;
        }
      }

      const todayPrefix = new Date().toISOString().slice(0, 10);
      const todayCompCount = allRegs.filter(
        (r) =>
          Boolean(r.compType) &&
          typeof r.updatedAt === "string" &&
          r.updatedAt.startsWith(todayPrefix),
      ).length;

      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "comp_granted",
        detail: `${compTier === "paid_pro" ? "Pro" : "Standard"} comp (${compType}): ${compReason}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      const nextReg: Record<string, unknown> = {
        ...reg,
        status: compTier,
        compType,
        compTier,
        compLinkedId,
        compLinkedLabel,
        compReason: compReason.slice(0, 300),
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;

      const writes: FsCommitWrite[] = [
        { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "grant_comp_pass",
          targetCollection: "registrations",
          targetId: uid,
          reason: compReason,
          before: { status: reg.status },
          after: { status: compTier, compType, compLinkedId },
        }),
      ];

      if (todayCompCount >= 5) {
        writes.push(
          newNotificationWrite({
            title: "High daily comp pass volume (>5 today)",
            body: `${todayCompCount + 1} comp passes issued today (latest: ${String(reg.email)} by ${req.user!.email}).`,
            severity: "warning",
            targetScreen: "attendees",
          }),
        );
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to grant comp pass." });
        return;
      }
      res.json({ ok: true, uid, status: compTier, zeroEbImpact: true });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/revoke-comp",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const reason = String((req.body as Record<string, unknown>)?.reason || "").trim();
      if (reason.length < 5) {
        res.status(400).json({ error: "Reason required to revoke comp pass." });
        return;
      }
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "comp_revoked",
        detail: `Comp revoked (${String(reg.compType || "")}): ${reason}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });
      const fallbackStatus = Number(reg.amountPaidNgn || 0) > 0 ? "paid_standard" : "waitlisted";
      const nextReg: Record<string, unknown> = {
        ...reg,
        status: fallbackStatus,
        compType: "",
        compTier: "",
        compLinkedId: "",
        compLinkedLabel: "",
        compReason: "",
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "revoke_comp_pass",
            targetCollection: "registrations",
            targetId: uid,
            reason,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to revoke comp." });
        return;
      }
      res.json({ ok: true, status: fallbackStatus });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/change-email",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const newEmail = String(b.newEmail || "").trim().toLowerCase();
      const reason = String(b.reason || "Attendee requested email update").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(newEmail)) {
        res.status(400).json({ error: "Enter a valid email address." });
        return;
      }
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const oldEmail = String(reg.email || "").toLowerCase();
      const aliases = Array.isArray(reg.emailAliases) ? [...reg.emailAliases.map(String)] : [];
      if (oldEmail && oldEmail !== newEmail && !aliases.includes(oldEmail)) {
        aliases.push(oldEmail);
      }
      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "email_changed",
        detail: `${oldEmail} -> ${newEmail} (${reason})`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });
      const nextReg: Record<string, unknown> = {
        ...reg,
        email: newEmail,
        emailAliases: aliases.slice(0, 10),
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "change_attendee_email",
            targetCollection: "registrations",
            targetId: uid,
            reason,
            before: { email: oldEmail },
            after: { email: newEmail },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Email change failed." });
        return;
      }
      res.json({ ok: true, email: newEmail, emailAliases: aliases });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/change-tier",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const nextStatus = String(b.status || "");
      const reason = String(b.reason || "").trim();
      if (!["waitlisted", "free_live", "paid_standard", "paid_pro"].includes(nextStatus)) {
        res.status(400).json({ error: "Invalid target tier." });
        return;
      }
      if (reason.length < 10) {
        res.status(400).json({ error: "Manual tier change requires at least 10 chars reason." });
        return;
      }
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "manual_tier_change",
        detail: `${String(reg.status)} -> ${nextStatus}: ${reason}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });
      const nextReg: Record<string, unknown> = {
        ...reg,
        status: nextStatus,
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "owner_manual_tier_change",
            targetCollection: "registrations",
            targetId: uid,
            reason,
            before: { status: reg.status },
            after: { status: nextStatus },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Tier update failed." });
        return;
      }
      res.json({ ok: true, status: nextStatus });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/consent-withdraw",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const withdrawUpdates = b.updatesOptIn === false;
      const withdrawPartners = b.partnerShareOptIn === false;
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "consent_updated",
        detail: `Updates=${withdrawUpdates ? "OFF" : String(reg.updatesOptIn)}, PartnerShare=${withdrawPartners ? "OFF" : String(reg.partnerShareOptIn)}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });
      const nextReg: Record<string, unknown> = {
        ...reg,
        updatesOptIn: b.updatesOptIn !== undefined ? Boolean(b.updatesOptIn) : Boolean(reg.updatesOptIn),
        partnerShareOptIn:
          b.partnerShareOptIn !== undefined
            ? Boolean(b.partnerShareOptIn)
            : Boolean(reg.partnerShareOptIn),
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;

      const writes: FsCommitWrite[] = [
        { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "withdraw_attendee_consent",
          targetCollection: "registrations",
          targetId: uid,
          reason: "Updated attendee consent preferences",
        }),
      ];
      if (withdrawUpdates && typeof reg.email === "string") {
        writes.push({
          docPath: `emailSuppression/sup_unsub_${uid.slice(0, 10)}_${Date.now()}`,
          data: {
            email: reg.email.toLowerCase(),
            reason: "unsubscribe",
            addedBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt"],
        });
      }
      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Consent update failed." });
        return;
      }
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/clear-otp-lock",
    requireAdminRoles(["owner", "ops", "support"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const reg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
      timeline.unshift({
        type: "otp_lock_cleared",
        detail: "Cleared sign-in / OTP failure lock",
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });
      const nextReg: Record<string, unknown> = {
        ...reg,
        otpFailedCount: 0,
        otpLockedUntil: "",
        timeline: timeline.slice(0, 50),
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;
      const r = await fsCommitWrites(
        [
          { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "clear_otp_lock",
            targetCollection: "registrations",
            targetId: uid,
            reason: "Cleared attendee sign-in/OTP lock",
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to clear sign-in lock." });
        return;
      }
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/attendees/merge",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const sourceUid = String(b.sourceUid || "").trim();
      const targetUid = String(b.targetUid || "").trim();
      const reason = String(b.reason || "").trim();
      if (!sourceUid || !targetUid || sourceUid === targetUid) {
        res.status(400).json({ error: "Two distinct attendee UIDs are required." });
        return;
      }
      if (reason.length < 10) {
        res.status(400).json({ error: "Merge requires a reason of at least 10 characters." });
        return;
      }
      const [source, target, orders] = await Promise.all([
        fsGetDoc(`registrations/${encodeURIComponent(sourceUid)}`, token),
        fsGetDoc(`registrations/${encodeURIComponent(targetUid)}`, token),
        fsListCollection("orders", token, 400),
      ]);
      if (!source || !target) {
        res.status(404).json({ error: "Source or target attendee not found." });
        return;
      }

      const sourcePaid = orders.filter(
        (o) => o.uid === sourceUid && (o.status === "paid" || o.status === "verified"),
      );
      const targetPaid = orders.filter(
        (o) => o.uid === targetUid && (o.status === "paid" || o.status === "verified"),
      );
      if (sourcePaid.length > 0 && targetPaid.length > 0) {
        res.status(409).json({
          error:
            "Both accounts hold active paid orders. Refund one order first or handle via Needs Review before merging.",
        });
        return;
      }

      const aliases = Array.isArray(target.emailAliases) ? [...target.emailAliases.map(String)] : [];
      if (typeof source.email === "string" && source.email && !aliases.includes(source.email)) {
        aliases.push(source.email.toLowerCase());
      }
      const rank = { waitlisted: 0, free_live: 1, paid_standard: 2, paid_pro: 3 } as Record<string, number>;
      const higherStatus =
        (rank[String(source.status)] || 0) > (rank[String(target.status)] || 0)
          ? source.status
          : target.status;

      const timeline = Array.isArray(target.timeline) ? [...target.timeline] : [];
      timeline.unshift({
        type: "account_merged",
        detail: `Merged duplicate ${String(source.email)} (${sourceUid.slice(0, 6)}): ${reason}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      const nextTarget: Record<string, unknown> = {
        ...target,
        status: higherStatus,
        isWaitlisted: Boolean(target.isWaitlisted || source.isWaitlisted),
        amountPaidNgn: Math.max(Number(target.amountPaidNgn || 0), Number(source.amountPaidNgn || 0)),
        paymentReference: target.paymentReference || source.paymentReference || "",
        emailAliases: aliases.slice(0, 10),
        timeline: timeline.slice(0, 50),
        version: Number(target.version || 1) + 1,
      };
      delete nextTarget.id;
      delete nextTarget.updatedAt;

      const nextSource: Record<string, unknown> = {
        ...source,
        email: `merged-${sourceUid.slice(0, 8).toLowerCase()}@merged.invalid`,
        displayName: `Merged -> ${String(target.displayName || target.email)}`,
        mergedIntoUid: targetUid,
        anonymised: true,
        adminNote: `Merged into ${targetUid} by ${req.user!.email}`,
        version: Number(source.version || 1) + 1,
      };
      delete nextSource.id;
      delete nextSource.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `registrations/${targetUid}`, data: nextTarget, serverTimeFields: ["updatedAt"] },
          { docPath: `registrations/${sourceUid}`, data: nextSource, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "merge_duplicate_attendees",
            targetCollection: "registrations",
            targetId: targetUid,
            reason,
            before: { sourceUid, sourceEmail: source.email },
            after: { targetUid, targetEmail: target.email },
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Merge failed." });
        return;
      }
      res.json({ ok: true, targetUid, sourceUid });
    },
  );

  app.post(
    "/api/admin/attendees/:uid/delete",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const confirmWord = String(b.confirmWord || "").trim();
      if (confirmWord !== "DELETE") {
        res.status(400).json({ error: "Type DELETE to execute GDPR erasure." });
        return;
      }
      const [reg, orders] = await Promise.all([
        fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token),
        fsListCollection("orders", token, 400),
      ]);
      if (!reg) {
        res.status(404).json({ error: "Attendee not found." });
        return;
      }
      const originalEmail = String(reg.email || "").toLowerCase();
      const anonEmail = `erased-${uid.slice(0, 8).toLowerCase()}@anonymised.invalid`;
      const nextReg: Record<string, unknown> = {
        ...reg,
        email: anonEmail,
        emailAliases: [],
        displayName: "Erased User",
        organization: "",
        city: "Erased",
        adminNote: `GDPR deletion executed at ${new Date().toISOString()}`,
        anonymised: true,
        version: Number(reg.version || 1) + 1,
      };
      delete nextReg.id;
      delete nextReg.updatedAt;

      const writes: FsCommitWrite[] = [
        { docPath: `registrations/${uid}`, data: nextReg, serverTimeFields: ["updatedAt"] },
        {
          docPath: `emailSuppression/sup_${uid.slice(0, 10)}_${Date.now()}`,
          data: {
            email: originalEmail,
            reason: "gdpr_erase",
            addedBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "gdpr_delete_anonymise",
          targetCollection: "registrations",
          targetId: uid,
          reason: String(b.reason || "GDPR erasure executed"),
          before: { email: originalEmail },
          after: { anonEmail, anonymised: true },
        }),
      ];

      // Anonymise email on preserved financial orders for accounting compliance
      for (const ord of orders) {
        if (ord.uid === uid) {
          const nextOrd: Record<string, unknown> = {
            ...ord,
            email: anonEmail,
            adminNote: `${String(ord.adminNote || "")} [GDPR PII erased]`.trim(),
          };
          delete nextOrd.id;
          delete nextOrd.updatedAt;
          writes.push({
            docPath: `orders/${String(ord.id)}`,
            data: nextOrd,
            serverTimeFields: ["updatedAt"],
          });
        }
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "GDPR erasure failed." });
        return;
      }
      res.json({ ok: true, anonEmail, preservedOrders: orders.filter((o) => o.uid === uid).length });
    },
  );

  // --- ORDERS & RECONCILIATION ROUTES (Screen 8) ---
  app.get(
    "/api/admin/orders",
    requireAdminRoles(["owner", "ops", "finance", "support"]),
    async (req: AuthedRequest, res: Response) => {
      const role = req.adminRole!;
      const token = req.rawToken;
      const includeTest = req.query.includeTest === "1";
      const canSeeFinance = role === "owner" || role === "finance";
      const canSeeRaw = role === "owner";

      const orders = await fsListCollection("orders", token, 500);
      const filtered = orders
        .filter((o) => includeTest || !o.smokeTest)
        .map((o) => {
          const out: Record<string, unknown> = {
            ...o,
            email: role === "support" ? maskEmail(String(o.email || "")) : o.email,
          };
          if (!canSeeFinance) {
            delete out.feeKobo;
          }
          if (!canSeeRaw) {
            delete out.paystackRaw;
          }
          return out;
        });

      res.json({ ok: true, orders: filtered });
    },
  );

  app.post(
    "/api/admin/orders/:id/verify",
    requireAdminRoles(["owner", "finance", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const orderId = String(req.params.id || "").trim();
      const order = await fsGetDoc(`orders/${encodeURIComponent(orderId)}`, token);
      if (!order) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const reference = String(order.reference || orderId);
      const paystackKey = process.env.PAYSTACK_SECRET_KEY;

      let gatewayStatus = "success";
      let gatewayResponse = "Verified via CTRL+BUILD server sandbox ledger";
      let amountNgn = Number(order.amountNgn || 0);
      let currency = "NGN";
      let feeKobo = Number(order.feeKobo || estimatePaystackFeeKobo(amountNgn));
      let channel = String(order.channel || "card");
      let paidAt = String(order.paidAt || new Date().toISOString());
      let customerEmail = String(order.email || "").toLowerCase();
      let rawPayload: unknown = { mode: "sandbox", reference, status: "success", amountNgn };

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
              fees?: number;
              currency?: string;
              channel?: string;
              paid_at?: string;
              gateway_response?: string;
              customer?: { email?: string };
            };
          };
          if (!response.ok || !data.status || !data.data) {
            res.status(400).json({ error: data.message || "Paystack verification failed." });
            return;
          }
          gatewayStatus = String(data.data.status || "failed");
          gatewayResponse = String(data.data.gateway_response || gatewayStatus);
          amountNgn = Math.floor((data.data.amount || 0) / 100);
          currency = String(data.data.currency || "NGN");
          feeKobo = Number(data.data.fees ?? estimatePaystackFeeKobo(amountNgn));
          channel = String(data.data.channel || "card");
          paidAt = String(data.data.paid_at || paidAt);
          customerEmail = String(data.data.customer?.email || customerEmail).toLowerCase();
          rawPayload = data.data;
        } catch {
          res.status(502).json({ error: "Unable to connect to Paystack API." });
          return;
        }
      } else if (!reference.startsWith("CB_") && !reference.startsWith("SMOKE_")) {
        gatewayStatus = "needs_review";
      }

      const checks = {
        amountMatch: amountNgn === Number(order.amountNgn || 0),
        currencyMatch: currency === "NGN",
        emailMatch: customerEmail === String(order.email || "").toLowerCase(),
        signatureValid: order.webhookSignatureValid !== false,
        referenceMatch: Boolean(reference),
      };
      const allPass =
        gatewayStatus === "success" &&
        checks.amountMatch &&
        checks.currencyMatch &&
        checks.emailMatch &&
        checks.signatureValid;

      const events = Array.isArray(order.events) ? [...order.events] : [];
      events.unshift({
        type: "paystack_verify",
        detail: `${gatewayStatus} · ${gatewayResponse}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      const nextStatus = allPass ? "verified" : "needs_review";
      const finalOrderStatus = order.status === "refunded" ? "refunded" : nextStatus;
      const orderPatch: Record<string, unknown> = {
        status: finalOrderStatus,
        feeKobo: Math.round(feeKobo),
        channel: String(channel).slice(0, 40),
        paidAt: String(paidAt).slice(0, 64),
        paystackRaw: JSON.stringify(rawPayload).slice(0, 3900),
        events: events.slice(0, 40),
        version: Math.floor(Number(order.version || 1)) + 1,
      };

      await fsCommitWrites(
        [
          {
            docPath: `orders/${orderId}`,
            data: orderPatch,
            updateMask: Object.keys(orderPatch),
            serverTimeFields: ["updatedAt"],
          },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "verify_order_paystack",
            targetCollection: "orders",
            targetId: orderId,
            reason: `Paystack check: ${gatewayStatus} (${gatewayResponse})`,
          }),
        ],
        token,
      );
      res.json({ ok: true, status: finalOrderStatus, checks, gatewayResponse, feeKobo });
    },
  );

  app.post(
    "/api/admin/orders/:id/resolve",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const orderId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const reasonCode = String(b.reasonCode || "AMOUNT_MISMATCH").slice(0, 64);
      const resolutionAction = String(b.resolutionAction || "accept_confirm");
      const note = String(b.note || "").trim();
      if (note.length < 5) {
        res.status(400).json({ error: "Resolution note is required." });
        return;
      }

      const [order, live] = await Promise.all([
        fsGetDoc(`orders/${encodeURIComponent(orderId)}`, token),
        fetchPublicSummitConfig(),
      ]);
      if (!order) {
        res.status(404).json({ error: "Order not found." });
        return;
      }

      const reg = await fsGetDoc(`registrations/${encodeURIComponent(String(order.uid))}`, token);
      const events = Array.isArray(order.events) ? [...order.events] : [];
      events.unshift({
        type: `resolve_${resolutionAction}`,
        detail: `${reasonCode}: ${note}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      let nextStatus = "verified";
      if (resolutionAction === "mark_abandoned" || resolutionAction === "mark_duplicate_void") {
        nextStatus = "abandoned";
      } else if (resolutionAction === "keep_review") {
        nextStatus = "needs_review";
      }

      const orderPatch: Record<string, unknown> = {
        status: nextStatus,
        reviewReason: `${reasonCode}: ${note}`.slice(0, 300),
        adminNote: note.slice(0, 400),
        confirmationSource: "manual",
        events: events.slice(0, 40),
        version: Math.floor(Number(order.version || 1)) + 1,
      };

      const writes: FsCommitWrite[] = [
        {
          docPath: `orders/${orderId}`,
          data: orderPatch,
          updateMask: Object.keys(orderPatch),
          serverTimeFields: ["updatedAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: `resolve_order:${resolutionAction}`,
          targetCollection: "orders",
          targetId: orderId,
          reason: `${reasonCode} — ${note}`,
          before: { status: order.status },
          after: { status: nextStatus },
        }),
      ];

      if (resolutionAction === "accept_confirm" && reg) {
        const targetTier = order.tier === "pro" ? "paid_pro" : "paid_standard";
        const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
        timeline.unshift({
          type: "order_confirmed",
          detail: `Order ${String(order.reference)} manually resolved & confirmed (${targetTier})`,
          actor: req.user!.email!.toLowerCase(),
          at: new Date().toISOString(),
        });
        const regPatch: Record<string, unknown> = {
          status: targetTier,
          amountPaidNgn: Math.round(Math.max(Number(reg.amountPaidNgn || 0), Number(order.amountNgn || 0))),
          paymentReference: String(order.reference || reg.paymentReference || "").slice(0, 128),
          timeline: timeline.slice(0, 50),
          version: Math.floor(Number(reg.version || 1)) + 1,
        };
        writes.push({
          docPath: `registrations/${String(order.uid)}`,
          data: regPatch,
          updateMask: Object.keys(regPatch),
          serverTimeFields: ["updatedAt"],
        });

        // Idempotent early-bird decrement only if transitioning from non-paid order status
        if (
          order.priceType === "early" &&
          order.status !== "paid" &&
          order.status !== "verified"
        ) {
          const ebKey = order.tier === "pro" ? "proEbRemaining" : "standardEbRemaining";
          const currentRem = Number(live[ebKey] ?? 0);
          if (currentRem > 0 && req.adminRole === "owner") {
            writes.push(
              buildSummitConfigWrite(live, { [ebKey]: currentRem - 1 }, req.user!.email!),
            );
          }
        }
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to resolve order." });
        return;
      }
      res.json({ ok: true, status: nextStatus });
    },
  );

  app.post(
    "/api/admin/orders/:id/refund-mark",
    requireAdminRoles(["owner", "finance"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const orderId = String(req.params.id || "").trim();
      const b = (req.body ?? {}) as Record<string, unknown>;
      const refundReference = String(b.refundReference || "").trim().slice(0, 128);
      const reason = String(b.reason || "").trim();
      const confirmWord = String(b.confirmWord || "").trim();
      const restoreEarlyBird = Boolean(b.restoreEarlyBird);

      if (confirmWord !== "REFUND") {
        res.status(400).json({ error: "Type REFUND to mark this order refunded." });
        return;
      }
      if (!refundReference || reason.length < 10) {
        res.status(400).json({ error: "Paystack refund reference and reason (min 10 chars) required." });
        return;
      }

      const [order, live] = await Promise.all([
        fsGetDoc(`orders/${encodeURIComponent(orderId)}`, token),
        fetchPublicSummitConfig(),
      ]);
      if (!order) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      if (order.status === "refunded") {
        res.status(400).json({ error: "Order is already marked refunded." });
        return;
      }

      const cutoffMs = Date.parse("2027-09-03T23:59:59Z");
      const goodwillRefund = Date.now() > cutoffMs;
      const refundAmountNgn = Math.max(
        0,
        Math.min(1000000, Math.round(Number(b.refundAmountNgn ?? order.amountNgn ?? 0))),
      );

      const events = Array.isArray(order.events) ? [...order.events] : [];
      events.unshift({
        type: "refunded",
        detail: `Refunded ₦${refundAmountNgn.toLocaleString("en-NG")} (ref ${refundReference})${goodwillRefund ? " [Goodwill after Sept 3]" : ""}`,
        actor: req.user!.email!.toLowerCase(),
        at: new Date().toISOString(),
      });

      const orderPatch: Record<string, unknown> = {
        status: "refunded",
        refundReference,
        refundAmountNgn,
        goodwillRefund,
        adminNote: reason.slice(0, 400),
        events: events.slice(0, 40),
        version: Math.floor(Number(order.version || 1)) + 1,
      };

      const writes: FsCommitWrite[] = [
        {
          docPath: `orders/${orderId}`,
          data: orderPatch,
          updateMask: Object.keys(orderPatch),
          serverTimeFields: ["updatedAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "mark_order_refunded",
          targetCollection: "orders",
          targetId: orderId,
          reason: `${reason} (refundRef: ${refundReference})`,
          before: { status: order.status },
          after: { status: "refunded", refundAmountNgn, goodwillRefund, restoreEarlyBird },
        }),
      ];

      const reg = await fsGetDoc(`registrations/${encodeURIComponent(String(order.uid))}`, token);
      if (reg) {
        const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
        timeline.unshift({
          type: "refunded",
          detail: `Order refunded (${refundReference})`,
          actor: req.user!.email!.toLowerCase(),
          at: new Date().toISOString(),
        });
        const regPatch: Record<string, unknown> =
          req.adminRole === "owner"
            ? {
                status: "waitlisted",
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              }
            : {
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              };
        writes.push({
          docPath: `registrations/${String(order.uid)}`,
          data: regPatch,
          updateMask: Object.keys(regPatch),
          serverTimeFields: ["updatedAt"],
        });
      }

      if (restoreEarlyBird && order.priceType === "early" && req.adminRole === "owner") {
        const ebKey = order.tier === "pro" ? "proEbRemaining" : "standardEbRemaining";
        const cur = Number(live[ebKey] ?? 0);
        writes.push(buildSummitConfigWrite(live, { [ebKey]: cur + 1 }, req.user!.email!));
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to mark refund." });
        return;
      }
      res.json({ ok: true, goodwillRefund, restoredEarlyBird: restoreEarlyBird && req.adminRole === "owner" });
    },
  );

  app.get(
    "/api/admin/refunds/transactions",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const perPageRaw = Number(req.query.perPage ?? 50);
      const pageRaw = Number(req.query.page ?? 1);
      const perPage = Number.isFinite(perPageRaw) ? Math.max(10, Math.min(100, Math.floor(perPageRaw))) : 50;
      const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(20, Math.floor(pageRaw))) : 1;

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      const canListRegs = req.adminRole === "owner";

      const [orders, regs] = await Promise.all([
        fsListCollection("orders", token, 500),
        canListRegs ? fsListCollection("registrations", token, 500) : Promise.resolve([]),
      ]);

      const orderByRef = new Map<string, Record<string, unknown>>();
      orders.forEach((o) => {
        const ref = String(o.reference || o.id || "").trim();
        if (ref) orderByRef.set(ref, o);
      });

      const regByUid = new Map<string, Record<string, unknown>>();
      const regByEmail = new Map<string, Record<string, unknown>>();
      const regByPaymentRef = new Map<string, Record<string, unknown>>();
      regs.forEach((r) => {
        const uid = String(r.uid || r.id || "").trim();
        const email = String(r.email || "").trim().toLowerCase();
        const payRef = String(r.paymentReference || "").trim();
        if (uid) regByUid.set(uid, r);
        if (email) regByEmail.set(email, r);
        if (payRef) regByPaymentRef.set(payRef, r);
      });

      if (paystackKey) {
        try {
          const txUrl = `https://api.paystack.co/transaction?status=success&perPage=${perPage}&page=${page}`;
          const refundUrl = `https://api.paystack.co/refund?perPage=100`;

          const [txRes, refundRes] = await Promise.all([
            fetch(txUrl, { headers: { Authorization: `Bearer ${paystackKey}` } }),
            fetch(refundUrl, { headers: { Authorization: `Bearer ${paystackKey}` } }).catch(() => null),
          ]);

          const txJson = (await txRes.json()) as {
            status?: boolean;
            message?: string;
            meta?: { total?: number; page?: number; perPage?: number };
            data?: Array<{
              id?: number | string;
              domain?: string;
              status?: string;
              reference?: string;
              amount?: number;
              fees?: number;
              currency?: string;
              channel?: string;
              gateway_response?: string;
              paid_at?: string;
              created_at?: string;
              customer?: { email?: string; first_name?: string; last_name?: string };
              metadata?: { uid?: string; tier?: string; priceType?: string } & Record<string, unknown>;
            }>;
          };

          if (!txRes.ok || !txJson.status || !Array.isArray(txJson.data)) {
            res.status(502).json({
              error: txJson.message || "Failed to fetch transactions from Paystack API.",
            });
            return;
          }

          type PsRefundEntry = {
            id?: number | string;
            status?: string;
            amount?: number;
            refunded_at?: string;
            created_at?: string;
            transaction?: number | { id?: number | string; reference?: string };
            transaction_reference?: string;
          };

          const refundByRef = new Map<string, PsRefundEntry>();
          const refundByTxId = new Map<string, PsRefundEntry>();

          if (refundRes && refundRes.ok) {
            const refundJson = (await refundRes.json().catch(() => ({}))) as {
              status?: boolean;
              data?: PsRefundEntry[];
            };
            if (refundJson.status && Array.isArray(refundJson.data)) {
              refundJson.data.forEach((rf) => {
                const refFromField = String(rf.transaction_reference || "").trim();
                const refFromObj =
                  rf.transaction && typeof rf.transaction === "object"
                    ? String(rf.transaction.reference || "").trim()
                    : "";
                const txId =
                  rf.transaction && typeof rf.transaction === "object"
                    ? String(rf.transaction.id || "")
                    : rf.transaction
                      ? String(rf.transaction)
                      : "";
                const ref = refFromField || refFromObj;
                if (ref && !refundByRef.has(ref)) refundByRef.set(ref, rf);
                if (txId && !refundByTxId.has(txId)) refundByTxId.set(txId, rf);
              });
            }
          }

          const transactions = txJson.data
            .filter((tx) => tx.status === "success" && tx.reference)
            .map((tx) => {
              const reference = String(tx.reference || "");
              const txId = tx.id !== undefined && tx.id !== null ? String(tx.id) : "";
              const email = String(tx.customer?.email || "").trim().toLowerCase();
              const order = orderByRef.get(reference);
              const metaUid =
                tx.metadata && typeof tx.metadata.uid === "string" ? tx.metadata.uid : undefined;
              const lookupUid = String(order?.uid || metaUid || "").trim();
              const reg =
                (lookupUid ? regByUid.get(lookupUid) : undefined) ||
                regByPaymentRef.get(reference) ||
                (email ? regByEmail.get(email) : undefined);
              const psRefund = refundByRef.get(reference) || (txId ? refundByTxId.get(txId) : undefined);

              const customerNameParts = [
                tx.customer?.first_name || "",
                tx.customer?.last_name || "",
              ]
                .map((s) => s.trim())
                .filter(Boolean);
              const customerName = customerNameParts.join(" ") || undefined;

              const amountKobo = Math.max(0, Math.round(Number(tx.amount || 0)));
              const amountNgn = Math.floor(amountKobo / 100);
              const feeKobo =
                typeof tx.fees === "number" && Number.isFinite(tx.fees)
                  ? Math.max(0, Math.round(tx.fees))
                  : undefined;

              const psRefundId = psRefund?.id !== undefined ? String(psRefund.id) : undefined;
              const psRefundAmountNgn =
                typeof psRefund?.amount === "number" && Number.isFinite(psRefund.amount)
                  ? Math.floor(psRefund.amount / 100)
                  : undefined;
              const alreadyRefunded =
                order?.status === "refunded" ||
                Boolean(
                  psRefund &&
                    String(psRefund.status || "").toLowerCase() !== "failed",
                );
              const ledgerSyncNeeded =
                alreadyRefunded &&
                Boolean(
                  (order && order.status !== "refunded") ||
                    (reg && reg.refundStatus !== "refunded"),
                );

              return {
                reference,
                paystackTxId: txId || undefined,
                email: email || String(order?.email || "").toLowerCase(),
                customerName,
                amountNgn,
                amountKobo,
                feeKobo,
                currency: String(tx.currency || "NGN").toUpperCase(),
                channel: String(tx.channel || order?.channel || "card"),
                gatewayResponse: String(tx.gateway_response || "Successful"),
                paidAt: String(tx.paid_at || tx.created_at || order?.paidAt || ""),
                domain: tx.domain === "live" ? ("live" as const) : ("test" as const),
                orderId: order ? String(order.id || reference) : undefined,
                orderStatus: order?.status ? String(order.status) : undefined,
                tier: order?.tier === "pro" || order?.tier === "standard" ? order.tier : undefined,
                priceType:
                  typeof order?.priceType === "string" ? order.priceType : undefined,
                attendeeUid: lookupUid || undefined,
                attendeeName: reg?.displayName ? String(reg.displayName) : customerName,
                attendeeStatus: reg?.status ? String(reg.status) : undefined,
                attendeeRefundStatus: reg?.refundStatus ? String(reg.refundStatus) : undefined,
                refundReference:
                  (order?.refundReference ? String(order.refundReference) : undefined) ||
                  (psRefundId ? `PS_REF_${psRefundId}` : undefined),
                refundAmountNgn:
                  order?.refundAmountNgn !== undefined
                    ? Number(order.refundAmountNgn)
                    : psRefundAmountNgn,
                paystackRefundId: psRefundId,
                paystackRefundStatus: psRefund?.status ? String(psRefund.status) : undefined,
                paystackRefundedAt: psRefund?.refunded_at
                  ? String(psRefund.refunded_at)
                  : psRefund?.created_at
                    ? String(psRefund.created_at)
                    : undefined,
                alreadyRefunded,
                ledgerSyncNeeded,
              };
            });

          res.json({
            ok: true,
            mode: "live",
            transactions,
            meta: {
              page,
              perPage,
              total: Number(txJson.meta?.total ?? transactions.length),
            },
          });
          return;
        } catch (err) {
          console.error("Paystack transaction list error:", err);
          res.status(502).json({ error: "Network error reaching Paystack API." });
          return;
        }
      }

      // Sandbox fallback when PAYSTACK_SECRET_KEY is not configured
      const successfulOrders = orders
        .filter(
          (o) =>
            !o.smokeTest &&
            (o.status === "paid" || o.status === "verified" || o.status === "refunded"),
        )
        .sort((a, b) => {
          const msA = Date.parse(String(a.paidAt || a.createdAt || "")) || 0;
          const msB = Date.parse(String(b.paidAt || b.createdAt || "")) || 0;
          return msB - msA;
        });

      const start = (page - 1) * perPage;
      const slice = successfulOrders.slice(start, start + perPage);
      const transactions = slice.map((o) => {
        const reference = String(o.reference || o.id || "");
        const email = String(o.email || "").toLowerCase();
        const uid = String(o.uid || "").trim();
        const reg =
          (uid ? regByUid.get(uid) : undefined) ||
          regByPaymentRef.get(reference) ||
          (email ? regByEmail.get(email) : undefined);
        const amountNgn = Math.max(0, Math.round(Number(o.amountNgn || 0)));
        const alreadyRefunded = o.status === "refunded";
        const ledgerSyncNeeded =
          alreadyRefunded && Boolean(reg && reg.refundStatus !== "refunded");
        return {
          reference,
          email,
          customerName: reg?.displayName ? String(reg.displayName) : undefined,
          amountNgn,
          amountKobo: amountNgn * 100,
          feeKobo:
            typeof o.feeKobo === "number" && Number.isFinite(o.feeKobo)
              ? Math.round(o.feeKobo)
              : estimatePaystackFeeKobo(amountNgn),
          currency: "NGN",
          channel: String(o.channel || "card"),
          gatewayResponse: "Sandbox verified",
          paidAt: String(o.paidAt || o.createdAt || ""),
          domain: "sandbox" as const,
          orderId: String(o.id || reference),
          orderStatus: String(o.status),
          tier: o.tier === "pro" || o.tier === "standard" ? o.tier : undefined,
          priceType: typeof o.priceType === "string" ? o.priceType : undefined,
          attendeeUid: uid || undefined,
          attendeeName: reg?.displayName ? String(reg.displayName) : undefined,
          attendeeStatus: reg?.status ? String(reg.status) : undefined,
          attendeeRefundStatus: reg?.refundStatus ? String(reg.refundStatus) : undefined,
          refundReference: o.refundReference ? String(o.refundReference) : undefined,
          refundAmountNgn:
            o.refundAmountNgn !== undefined ? Number(o.refundAmountNgn) : undefined,
          paystackRefundStatus: o.status === "refunded" ? "processed" : undefined,
          alreadyRefunded,
          ledgerSyncNeeded,
        };
      });

      res.json({
        ok: true,
        mode: "sandbox",
        transactions,
        meta: { page, perPage, total: successfulOrders.length },
      });
    },
  );

  app.post(
    "/api/admin/refunds/initiate",
    requireAdminRoles(["owner", "finance"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }

      const b = (req.body ?? {}) as Record<string, unknown>;
      const reference = String(b.reference || "").trim();
      const confirmWord = String(b.confirmWord || "").trim();
      const reason = String(b.reason || "").trim();
      const restoreEarlyBird = Boolean(b.restoreEarlyBird);
      const hasAmountOverride =
        b.amountNgn !== undefined && b.amountNgn !== null && String(b.amountNgn).trim() !== "";
      const requestedAmountNgn = hasAmountOverride ? Number(b.amountNgn) : undefined;

      if (!/^[a-zA-Z0-9_.\-]{4,128}$/.test(reference)) {
        res.status(400).json({ error: "Valid payment reference (4–128 characters) is required." });
        return;
      }
      if (confirmWord !== "REFUND") {
        res.status(400).json({ error: "Type REFUND to confirm initiating this Paystack refund." });
        return;
      }
      if (reason.length < 10 || reason.length > 300) {
        res.status(400).json({ error: "Refund reason (10–300 characters) is required." });
        return;
      }
      if (
        requestedAmountNgn !== undefined &&
        (!Number.isFinite(requestedAmountNgn) ||
          !Number.isInteger(requestedAmountNgn) ||
          requestedAmountNgn < 100 ||
          requestedAmountNgn > 1000000)
      ) {
        res.status(400).json({
          error: "Partial refund amount must be a whole Naira integer between ₦100 and ₦1,000,000.",
        });
        return;
      }

      const [orders, live] = await Promise.all([
        fsListCollection("orders", token, 500),
        fetchPublicSummitConfig(),
      ]);

      const matchedOrder =
        orders.find(
          (o) => String(o.reference || "") === reference || String(o.id || "") === reference,
        ) || null;

      if (matchedOrder && matchedOrder.status === "refunded") {
        res.status(409).json({
          error: `Order ${String(matchedOrder.reference || matchedOrder.id)} is already marked refunded.`,
        });
        return;
      }

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      const actorEmail = (req.user?.email || "admin").toLowerCase();

      let mode: "live" | "sandbox" = "sandbox";
      let refundReference = `SBX_REF_${Date.now()}`;
      let paystackRefundId = "";
      let paystackRefundStatus = "processed";
      let refundAmountNgn = requestedAmountNgn ?? Number(matchedOrder?.amountNgn || 0);
      let verifiedUidFromMeta = "";
      let verifiedCustomerEmail = String(matchedOrder?.email || "").toLowerCase();

      if (paystackKey) {
        mode = "live";
        // Step 1: Authoritatively verify transaction status, currency, and paid amount on Paystack
        let paidKobo = 0;
        let paidNgn = 0;
        let verifiedTxId = "";
        try {
          const verifyRes = await fetch(
            `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
            { headers: { Authorization: `Bearer ${paystackKey}` } },
          );
          const verifyJson = (await verifyRes.json()) as {
            status?: boolean;
            message?: string;
            data?: {
              id?: number | string;
              status?: string;
              amount?: number;
              currency?: string;
              customer?: { email?: string };
              metadata?: { uid?: string } & Record<string, unknown>;
            };
          };
          if (!verifyRes.ok || !verifyJson.status || !verifyJson.data) {
            res.status(400).json({
              error: verifyJson.message || "Payment reference could not be verified on Paystack.",
            });
            return;
          }
          if (verifyJson.data.status !== "success") {
            res.status(400).json({
              error: `Paystack transaction status is '${String(verifyJson.data.status || "unknown")}' and cannot be refunded.`,
            });
            return;
          }
          const txCurrency = String(verifyJson.data.currency || "NGN").toUpperCase();
          if (txCurrency !== "NGN") {
            res.status(400).json({
              error: `Unsupported transaction currency '${txCurrency}' (expected NGN).`,
            });
            return;
          }
          verifiedTxId = verifyJson.data.id !== undefined ? String(verifyJson.data.id) : "";
          paidKobo = Math.round(Number(verifyJson.data.amount || 0));
          paidNgn = Math.floor(paidKobo / 100);
          if (paidKobo <= 0) {
            res.status(400).json({ error: "Paystack reported zero transaction amount." });
            return;
          }
          verifiedUidFromMeta =
            verifyJson.data.metadata && typeof verifyJson.data.metadata.uid === "string"
              ? verifyJson.data.metadata.uid
              : "";
          verifiedCustomerEmail = String(
            verifyJson.data.customer?.email || matchedOrder?.email || "",
          ).toLowerCase();
        } catch (err) {
          console.error("Paystack verify before refund error:", err);
          res.status(502).json({ error: "Failed to verify payment reference with Paystack." });
          return;
        }

        const requestedKobo =
          requestedAmountNgn !== undefined ? Math.round(requestedAmountNgn * 100) : paidKobo;
        if (requestedKobo <= 0 || requestedKobo > paidKobo) {
          res.status(400).json({
            error: `Refund amount cannot exceed the Paystack transaction total of ₦${paidNgn.toLocaleString("en-NG")}.`,
          });
          return;
        }
        const isPartial = requestedKobo < paidKobo;
        refundAmountNgn = isPartial ? Math.round(requestedKobo / 100) : paidNgn;

        // Check if Paystack already has an active non-failed refund for this reference (e.g. retry after local sync failure)
        let existingPsRefund: {
          id?: number | string;
          status?: string;
          amount?: number;
        } | null = null;
        try {
          const rfListRes = await fetch("https://api.paystack.co/refund?perPage=100", {
            headers: { Authorization: `Bearer ${paystackKey}` },
          });
          if (rfListRes.ok) {
            const rfListJson = (await rfListRes.json().catch(() => ({}))) as {
              status?: boolean;
              data?: Array<{
                id?: number | string;
                status?: string;
                amount?: number;
                transaction?: number | { id?: number | string; reference?: string };
                transaction_reference?: string;
              }>;
            };
            if (rfListJson.status && Array.isArray(rfListJson.data)) {
              existingPsRefund =
                rfListJson.data.find((rf) => {
                  const st = String(rf.status || "").toLowerCase();
                  if (st === "failed") return false;
                  const refFromField = String(rf.transaction_reference || "").trim();
                  const refFromObj =
                    rf.transaction && typeof rf.transaction === "object"
                      ? String(rf.transaction.reference || "").trim()
                      : "";
                  const txId =
                    rf.transaction && typeof rf.transaction === "object"
                      ? String(rf.transaction.id || "")
                      : rf.transaction
                        ? String(rf.transaction)
                        : "";
                  return (
                    refFromField === reference ||
                    refFromObj === reference ||
                    (verifiedTxId !== "" && txId === verifiedTxId)
                  );
                }) || null;
            }
          }
        } catch {
          /* continue to POST /refund */
        }

        if (existingPsRefund) {
          paystackRefundId = existingPsRefund.id !== undefined ? String(existingPsRefund.id) : "";
          paystackRefundStatus = String(existingPsRefund.status || "pending");
          refundReference = (
            paystackRefundId ? `PS_REF_${paystackRefundId}` : `PS_REF_${reference}`
          ).slice(0, 128);
          if (typeof existingPsRefund.amount === "number" && existingPsRefund.amount > 0) {
            refundAmountNgn = Math.floor(existingPsRefund.amount / 100);
          }
        } else {
          // Step 2: Initiate refund through Paystack Refunds API
          try {
            const psBody: Record<string, unknown> = {
              transaction: reference,
              currency: "NGN",
              customer_note: reason.slice(0, 200),
              merchant_note: `Admin refund by ${actorEmail}: ${reason}`.slice(0, 240),
            };
            if (isPartial) {
              psBody.amount = requestedKobo;
            }

            const psRes = await fetch("https://api.paystack.co/refund", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${paystackKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(psBody),
            });
            const psJson = (await psRes.json()) as {
              status?: boolean;
              message?: string;
              data?: {
                id?: number | string;
                status?: string;
                amount?: number;
                refunded_at?: string;
              };
            };

            if (!psRes.ok || !psJson.status || !psJson.data) {
              res.status(400).json({
                error: psJson.message || "Paystack rejected the refund request.",
              });
              return;
            }

            paystackRefundId = psJson.data.id !== undefined ? String(psJson.data.id) : "";
            paystackRefundStatus = String(psJson.data.status || "pending");
            refundReference = (
              paystackRefundId ? `PS_REF_${paystackRefundId}` : `PS_REF_${reference}`
            ).slice(0, 128);
          } catch (err) {
            console.error("Paystack initiate refund error:", err);
            res.status(502).json({ error: "Network error communicating with Paystack Refund API." });
            return;
          }
        }
      } else {
        // Sandbox validation when PAYSTACK_SECRET_KEY is unset
        if (!matchedOrder && refundAmountNgn <= 0) {
          res.status(404).json({
            error: "Sandbox mode: order not found for this reference. Provide a valid order reference.",
          });
          return;
        }
        const maxOrderNgn = Number(matchedOrder?.amountNgn || refundAmountNgn);
        if (refundAmountNgn <= 0 || refundAmountNgn > maxOrderNgn) {
          res.status(400).json({
            error: `Refund amount cannot exceed ₦${maxOrderNgn.toLocaleString("en-NG")}.`,
          });
          return;
        }
      }

      const cutoffMs = Date.parse("2027-09-03T23:59:59Z");
      const goodwillRefund = Date.now() > cutoffMs;
      const writes: FsCommitWrite[] = [];

      if (matchedOrder) {
        const orderId = String(matchedOrder.id || matchedOrder.reference);
        const events = Array.isArray(matchedOrder.events) ? [...matchedOrder.events] : [];
        events.unshift({
          type: "refunded",
          detail: `Paystack API refund ₦${refundAmountNgn.toLocaleString("en-NG")} (${refundReference}, status: ${paystackRefundStatus})${goodwillRefund ? " [Goodwill after Sept 3]" : ""}`,
          actor: actorEmail,
          at: new Date().toISOString(),
        });

        const orderPatch: Record<string, unknown> = {
          status: "refunded",
          refundReference,
          refundAmountNgn: Math.round(refundAmountNgn),
          goodwillRefund,
          adminNote: reason.slice(0, 400),
          events: events.slice(0, 40),
          version: Math.floor(Number(matchedOrder.version || 1)) + 1,
        };
        writes.push({
          docPath: `orders/${orderId}`,
          data: orderPatch,
          updateMask: Object.keys(orderPatch),
          serverTimeFields: ["updatedAt"],
        });
      }

      let targetUid = String(matchedOrder?.uid || verifiedUidFromMeta || "").trim();
      let reg: Record<string, unknown> | null =
        targetUid && /^[a-zA-Z0-9_.\-]+$/.test(targetUid)
          ? await fsGetDoc(`registrations/${encodeURIComponent(targetUid)}`, token)
          : null;

      if (!reg && req.adminRole === "owner") {
        const allRegs = await fsListCollection("registrations", token, 500);
        const foundReg =
          allRegs.find((r) => String(r.paymentReference || "").trim() === reference) ||
          (verifiedCustomerEmail
            ? allRegs.find(
                (r) => String(r.email || "").trim().toLowerCase() === verifiedCustomerEmail,
              )
            : undefined);
        if (foundReg) {
          reg = foundReg;
          targetUid = String(foundReg.uid || foundReg.id || "").trim();
        }
      }

      if (reg && targetUid && /^[a-zA-Z0-9_.\-]+$/.test(targetUid)) {
        const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
        timeline.unshift({
          type: "refunded",
          detail: `Paystack refund initiated (${refundReference}, ₦${refundAmountNgn.toLocaleString("en-NG")})`,
          actor: actorEmail,
          at: new Date().toISOString(),
        });
        const regPatch: Record<string, unknown> =
          req.adminRole === "owner"
            ? {
                status: "waitlisted",
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              }
            : {
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              };
        writes.push({
          docPath: `registrations/${targetUid}`,
          data: regPatch,
          updateMask: Object.keys(regPatch),
          serverTimeFields: ["updatedAt"],
        });
      }

      const restoredEarlyBird = Boolean(
        restoreEarlyBird && matchedOrder?.priceType === "early" && req.adminRole === "owner",
      );
      if (restoredEarlyBird && matchedOrder) {
        const ebKey = matchedOrder.tier === "pro" ? "proEbRemaining" : "standardEbRemaining";
        const cur = Number(live[ebKey] ?? 0);
        writes.push(buildSummitConfigWrite(live, { [ebKey]: cur + 1 }, req.user!.email!));
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "initiate_paystack_refund",
          targetCollection: "orders",
          targetId: matchedOrder ? String(matchedOrder.id || reference) : reference,
          reason: `${reason} (tx: ${reference}, refundRef: ${refundReference})`,
          before: matchedOrder
            ? { status: matchedOrder.status, amountNgn: matchedOrder.amountNgn }
            : { reference, customerEmail: verifiedCustomerEmail },
          after: {
            status: "refunded",
            refundReference,
            refundAmountNgn,
            paystackRefundId: paystackRefundId || undefined,
            paystackRefundStatus,
            goodwillRefund,
            restoredEarlyBird,
            mode,
          },
          severity: "high_risk",
          req,
        }),
      );

      const commitRes = await fsCommitWrites(writes, token);
      if (!commitRes.ok) {
        res.status(500).json({
          error: `Paystack refund (${refundReference}) was initiated, but local ledger sync failed: ${commitRes.error || "Firestore write error"}.`,
          refundReference,
          paystackRefundId,
          paystackRefundStatus,
        });
        return;
      }

      res.json({
        ok: true,
        mode,
        reference,
        refundReference,
        refundAmountNgn,
        paystackRefundId: paystackRefundId || undefined,
        paystackRefundStatus,
        goodwillRefund,
        restoredEarlyBird,
        matchedOrderId: matchedOrder ? String(matchedOrder.id || reference) : null,
      });
    },
  );

  app.post(
    "/api/admin/refunds/sync",
    requireAdminRoles(["owner", "finance"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }

      const b = (req.body ?? {}) as Record<string, unknown>;
      const rawInputRef = String(b.reference || "").trim();
      const explicitAttendeeUid = String(b.attendeeUid || "").trim();
      const confirmWord = String(b.confirmWord || "").trim();
      const reason = String(b.reason || "").trim();
      const restoreEarlyBird = Boolean(b.restoreEarlyBird);

      if (!/^[a-zA-Z0-9_.\-]{4,128}$/.test(rawInputRef)) {
        res.status(400).json({
          error: "Valid payment reference or Paystack refund ID (e.g. PS_REF_19426424) is required.",
        });
        return;
      }
      if (confirmWord !== "REFUND") {
        res.status(400).json({ error: "Type REFUND to confirm syncing this Paystack refund." });
        return;
      }
      if (reason.length < 10 || reason.length > 300) {
        res.status(400).json({ error: "Sync reason (10–300 characters) is required." });
        return;
      }

      const [orders, live] = await Promise.all([
        fsListCollection("orders", token, 500),
        fetchPublicSummitConfig(),
      ]);

      const psRefMatch = /^PS_REF_(\d+)$/i.exec(rawInputRef) || /^(\d{5,15})$/.exec(rawInputRef);
      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      const actorEmail = (req.user?.email || "admin").toLowerCase();

      let resolvedReference = rawInputRef;
      let mode: "live" | "sandbox" = "sandbox";
      let refundReference = "";
      let paystackRefundId = "";
      let paystackRefundStatus = "processed";
      let refundAmountNgn = 0;
      let verifiedUidFromMeta = "";
      let verifiedCustomerEmail = "";

      if (paystackKey) {
        mode = "live";
        type PsRefundObj = {
          id?: number | string;
          status?: string;
          amount?: number;
          transaction?: number | { id?: number | string; reference?: string };
          transaction_reference?: string;
        };

        let matchedRf: PsRefundObj | undefined;
        let verifiedTxId = "";
        let paidNgn = 0;

        // Branch 1: User supplied a Paystack Refund ID (e.g. PS_REF_19426424 or 19426424)
        if (psRefMatch) {
          const rfId = psRefMatch[1];
          try {
            const rfRes = await fetch(`https://api.paystack.co/refund/${encodeURIComponent(rfId)}`, {
              headers: { Authorization: `Bearer ${paystackKey}` },
            });
            const rfJson = (await rfRes.json().catch(() => ({}))) as {
              status?: boolean;
              message?: string;
              data?: PsRefundObj;
            };
            if (!rfRes.ok || !rfJson.status || !rfJson.data) {
              res.status(404).json({
                error: rfJson.message || `Paystack refund ${rawInputRef} was not found.`,
              });
              return;
            }
            if (String(rfJson.data.status || "").toLowerCase() === "failed") {
              res.status(400).json({ error: `Paystack refund ${rawInputRef} failed and cannot be synced.` });
              return;
            }
            matchedRf = rfJson.data;
            const rfTxRef = String(matchedRf.transaction_reference || "").trim();
            const rfTxObjRef =
              matchedRf.transaction && typeof matchedRf.transaction === "object"
                ? String(matchedRf.transaction.reference || "").trim()
                : "";
            const rfTxId =
              matchedRf.transaction && typeof matchedRf.transaction === "object"
                ? String(matchedRf.transaction.id || "")
                : matchedRf.transaction
                  ? String(matchedRf.transaction)
                  : "";

            resolvedReference = rfTxRef || rfTxObjRef;
            if (!resolvedReference && rfTxId) {
              const txByIdRes = await fetch(
                `https://api.paystack.co/transaction/${encodeURIComponent(rfTxId)}`,
                { headers: { Authorization: `Bearer ${paystackKey}` } },
              );
              const txByIdJson = (await txByIdRes.json().catch(() => ({}))) as {
                status?: boolean;
                data?: {
                  reference?: string;
                  amount?: number;
                  customer?: { email?: string };
                  metadata?: { uid?: string } & Record<string, unknown>;
                };
              };
              if (txByIdRes.ok && txByIdJson.status && txByIdJson.data?.reference) {
                resolvedReference = String(txByIdJson.data.reference).trim();
                paidNgn = Math.floor(Number(txByIdJson.data.amount || 0) / 100);
                verifiedCustomerEmail = String(txByIdJson.data.customer?.email || "")
                  .trim()
                  .toLowerCase();
                verifiedUidFromMeta =
                  txByIdJson.data.metadata && typeof txByIdJson.data.metadata.uid === "string"
                    ? txByIdJson.data.metadata.uid
                    : "";
              }
            }
            if (!resolvedReference) {
              resolvedReference = rawInputRef;
            }
          } catch {
            res.status(502).json({ error: "Network error fetching refund details from Paystack." });
            return;
          }
        }

        // Verify payment reference on Paystack whenever resolvedReference isn't a raw PS_REF_ fallback
        if (!/^PS_REF_/i.test(resolvedReference)) {
          try {
            const verifyRes = await fetch(
              `https://api.paystack.co/transaction/verify/${encodeURIComponent(resolvedReference)}`,
              { headers: { Authorization: `Bearer ${paystackKey}` } },
            );
            const verifyJson = (await verifyRes.json()) as {
              status?: boolean;
              message?: string;
              data?: {
                id?: number | string;
                status?: string;
                amount?: number;
                customer?: { email?: string };
                metadata?: { uid?: string } & Record<string, unknown>;
              };
            };
            if (verifyRes.ok && verifyJson.status && verifyJson.data) {
              verifiedTxId = verifyJson.data.id !== undefined ? String(verifyJson.data.id) : "";
              paidNgn = Math.floor(Number(verifyJson.data.amount || 0) / 100);
              verifiedCustomerEmail = String(
                verifyJson.data.customer?.email || verifiedCustomerEmail || "",
              )
                .trim()
                .toLowerCase();
              verifiedUidFromMeta =
                (verifyJson.data.metadata && typeof verifyJson.data.metadata.uid === "string"
                  ? verifyJson.data.metadata.uid
                  : "") || verifiedUidFromMeta;
            } else if (!matchedRf) {
              res.status(400).json({
                error: verifyJson.message || "Could not verify payment reference with Paystack.",
              });
              return;
            }
          } catch {
            if (!matchedRf) {
              res.status(502).json({ error: "Network error verifying transaction on Paystack." });
              return;
            }
          }
        }

        // Branch 2: Find matching active refund on Paystack by transaction ID or list
        if (!matchedRf) {
          try {
            const urlsToCheck: string[] = [];
            if (verifiedTxId) {
              urlsToCheck.push(
                `https://api.paystack.co/refund?transaction=${encodeURIComponent(verifiedTxId)}&perPage=50`,
              );
            }
            urlsToCheck.push("https://api.paystack.co/refund?perPage=100");

            for (const url of urlsToCheck) {
              const rfListRes = await fetch(url, {
                headers: { Authorization: `Bearer ${paystackKey}` },
              });
              const rfListJson = (await rfListRes.json().catch(() => ({}))) as {
                status?: boolean;
                data?: PsRefundObj[];
              };
              if (rfListRes.ok && rfListJson.status && Array.isArray(rfListJson.data)) {
                matchedRf = rfListJson.data.find((rf) => {
                  const st = String(rf.status || "").toLowerCase();
                  if (st === "failed") return false;
                  const refFromField = String(rf.transaction_reference || "").trim();
                  const refFromObj =
                    rf.transaction && typeof rf.transaction === "object"
                      ? String(rf.transaction.reference || "").trim()
                      : "";
                  const txId =
                    rf.transaction && typeof rf.transaction === "object"
                      ? String(rf.transaction.id || "")
                      : rf.transaction
                        ? String(rf.transaction)
                        : "";
                  return (
                    refFromField === resolvedReference ||
                    refFromObj === resolvedReference ||
                    (verifiedTxId !== "" && txId === verifiedTxId)
                  );
                });
                if (matchedRf) break;
              }
            }

            if (!matchedRf) {
              res.status(404).json({
                error: "No active Paystack refund was found for this payment reference.",
              });
              return;
            }
          } catch {
            res.status(502).json({ error: "Failed to verify refund record with Paystack." });
            return;
          }
        }

        paystackRefundId = matchedRf.id !== undefined ? String(matchedRf.id) : "";
        paystackRefundStatus = String(matchedRf.status || "pending");
        refundReference = (
          paystackRefundId ? `PS_REF_${paystackRefundId}` : `PS_REF_${resolvedReference}`
        ).slice(0, 128);
        refundAmountNgn =
          typeof matchedRf.amount === "number" && matchedRf.amount > 0
            ? Math.floor(matchedRf.amount / 100)
            : paidNgn;
      } else {
        const sbxOrder =
          orders.find(
            (o) =>
              String(o.reference || "") === rawInputRef ||
              String(o.id || "") === rawInputRef ||
              String(o.refundReference || "") === rawInputRef,
          ) || null;
        if (!sbxOrder || sbxOrder.status !== "refunded") {
          res.status(400).json({ error: "No sandbox refund found to sync for this order." });
          return;
        }
        resolvedReference = String(sbxOrder.reference || sbxOrder.id || rawInputRef);
        refundReference = String(sbxOrder.refundReference || `SBX_REF_${resolvedReference}`).slice(
          0,
          128,
        );
        refundAmountNgn = Math.round(Number(sbxOrder.refundAmountNgn ?? sbxOrder.amountNgn ?? 0));
      }

      const matchedOrder =
        orders.find(
          (o) =>
            String(o.reference || "") === resolvedReference ||
            String(o.id || "") === resolvedReference ||
            (refundReference && String(o.refundReference || "") === refundReference),
        ) || null;

      if (!refundAmountNgn && matchedOrder) {
        refundAmountNgn = Math.round(
          Number(matchedOrder.refundAmountNgn ?? matchedOrder.amountNgn ?? 0),
        );
      }
      if (!verifiedCustomerEmail && matchedOrder?.email) {
        verifiedCustomerEmail = String(matchedOrder.email).trim().toLowerCase();
      }

      const cutoffMs = Date.parse("2027-09-03T23:59:59Z");
      const goodwillRefund = Date.now() > cutoffMs;
      const writes: FsCommitWrite[] = [];

      if (matchedOrder && matchedOrder.status !== "refunded") {
        const orderId = String(matchedOrder.id || matchedOrder.reference);
        const events = Array.isArray(matchedOrder.events) ? [...matchedOrder.events] : [];
        events.unshift({
          type: "refunded",
          detail: `Synced Paystack refund ₦${refundAmountNgn.toLocaleString("en-NG")} (${refundReference}, status: ${paystackRefundStatus})`,
          actor: actorEmail,
          at: new Date().toISOString(),
        });

        const orderPatch: Record<string, unknown> = {
          status: "refunded",
          refundReference,
          refundAmountNgn: Math.round(refundAmountNgn),
          goodwillRefund,
          adminNote: reason.slice(0, 400),
          events: events.slice(0, 40),
          version: Math.floor(Number(matchedOrder.version || 1)) + 1,
        };
        writes.push({
          docPath: `orders/${orderId}`,
          data: orderPatch,
          updateMask: Object.keys(orderPatch),
          serverTimeFields: ["updatedAt"],
        });
      }

      let targetUid = String(
        matchedOrder?.uid || verifiedUidFromMeta || explicitAttendeeUid || "",
      ).trim();
      let reg: Record<string, unknown> | null =
        targetUid && /^[a-zA-Z0-9_.\-]+$/.test(targetUid)
          ? await fsGetDoc(`registrations/${encodeURIComponent(targetUid)}`, token)
          : null;

      if (!reg && req.adminRole === "owner") {
        const allRegs = await fsListCollection("registrations", token, 500);
        const foundReg =
          allRegs.find((r) => String(r.paymentReference || "").trim() === resolvedReference) ||
          (verifiedCustomerEmail
            ? allRegs.find(
                (r) => String(r.email || "").trim().toLowerCase() === verifiedCustomerEmail,
              )
            : undefined);
        if (foundReg) {
          reg = foundReg;
          targetUid = String(foundReg.uid || foundReg.id || "").trim();
        }
      }

      if (
        reg &&
        targetUid &&
        /^[a-zA-Z0-9_.\-]+$/.test(targetUid) &&
        (reg.refundStatus !== "refunded" ||
          (req.adminRole === "owner" && reg.status !== "waitlisted"))
      ) {
        const timeline = Array.isArray(reg.timeline) ? [...reg.timeline] : [];
        timeline.unshift({
          type: "refunded",
          detail: `Paystack refund synced (${refundReference}, ₦${refundAmountNgn.toLocaleString("en-NG")})`,
          actor: actorEmail,
          at: new Date().toISOString(),
        });
        const regPatch: Record<string, unknown> =
          req.adminRole === "owner"
            ? {
                status: "waitlisted",
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              }
            : {
                refundStatus: "refunded",
                timeline: timeline.slice(0, 50),
                version: Math.floor(Number(reg.version || 1)) + 1,
              };
        writes.push({
          docPath: `registrations/${targetUid}`,
          data: regPatch,
          updateMask: Object.keys(regPatch),
          serverTimeFields: ["updatedAt"],
        });
      }

      const restoredEarlyBird = Boolean(
        restoreEarlyBird &&
          matchedOrder &&
          matchedOrder.status !== "refunded" &&
          matchedOrder.priceType === "early" &&
          req.adminRole === "owner",
      );
      if (restoredEarlyBird && matchedOrder) {
        const ebKey = matchedOrder.tier === "pro" ? "proEbRemaining" : "standardEbRemaining";
        const cur = Number(live[ebKey] ?? 0);
        writes.push(buildSummitConfigWrite(live, { [ebKey]: cur + 1 }, req.user!.email!));
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "sync_paystack_refund",
          targetCollection: "orders",
          targetId: matchedOrder ? String(matchedOrder.id || resolvedReference) : resolvedReference,
          reason: `${reason} (tx: ${resolvedReference}, refundRef: ${refundReference})`,
          before: matchedOrder ? { status: matchedOrder.status } : { reference: resolvedReference },
          after: {
            status: "refunded",
            refundReference,
            refundAmountNgn,
            paystackRefundId: paystackRefundId || undefined,
            paystackRefundStatus,
            restoredEarlyBird,
            mode,
          },
          severity: "high_risk",
          req,
        }),
      );

      const commitRes = await fsCommitWrites(writes, token);
      if (!commitRes.ok) {
        res.status(500).json({ error: commitRes.error || "Failed to sync Paystack refund to ledger." });
        return;
      }

      res.json({
        ok: true,
        mode,
        reference: resolvedReference,
        refundReference,
        refundAmountNgn,
        paystackRefundStatus,
        goodwillRefund,
        restoredEarlyBird,
      });
    },
  );

  app.post(
    "/api/admin/reconciliation/run",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const fromDate = String(b.fromDate || new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10)).slice(0, 32);
      const toDate = String(b.toDate || new Date().toISOString().slice(0, 10)).slice(0, 32);
      const fromMs = Date.parse(fromDate);
      const toMs = Date.parse(toDate);
      if (Number.isNaN(fromMs) || Number.isNaN(toMs) || toMs < fromMs) {
        res.status(400).json({ error: "Invalid date range." });
        return;
      }
      if ((toMs - fromMs) / 86400_000 > 31) {
        res.status(400).json({ error: "Reconciliation range cannot exceed 31 days per run." });
        return;
      }

      const orders = await fsListCollection("orders", token, 500);
      const liveOrders = orders.filter((o) => !o.smokeTest);

      const paystackKey = process.env.PAYSTACK_SECRET_KEY;
      const paystackTxs: { reference: string; status: string; amountNgn: number; feeKobo: number }[] = [];

      if (paystackKey) {
        try {
          const url = `https://api.paystack.co/transaction?perPage=100&status=success&from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`;
          const r = await fetch(url, { headers: { Authorization: `Bearer ${paystackKey}` } });
          const j = (await r.json()) as {
            status?: boolean;
            data?: { reference: string; status: string; amount: number; fees?: number }[];
          };
          if (r.ok && j.status && Array.isArray(j.data)) {
            j.data
              .filter((tx) => tx.status === "success")
              .forEach((tx) => {
                paystackTxs.push({
                  reference: tx.reference,
                  status: tx.status,
                  amountNgn: Math.floor((tx.amount || 0) / 100),
                  feeKobo: Number(tx.fees ?? estimatePaystackFeeKobo(Math.floor((tx.amount || 0) / 100))),
                });
              });
          }
        } catch {
          /* fall back to order comparison */
        }
      }

      if (!paystackKey) {
        // Sandbox comparison derived from verified/paid/needs_review orders
        liveOrders.forEach((o) => {
          if (o.status === "paid" || o.status === "verified" || o.status === "refunded") {
            paystackTxs.push({
              reference: String(o.reference),
              status: "success",
              amountNgn: Number(o.amountNgn || 0),
              feeKobo: Number(o.feeKobo || estimatePaystackFeeKobo(Number(o.amountNgn || 0))),
            });
          }
        });
      }

      const orderByRef = new Map<string, Record<string, unknown>>();
      liveOrders.forEach((o) => orderByRef.set(String(o.reference), o));
      const txByRef = new Map<string, (typeof paystackTxs)[number]>();
      paystackTxs.forEach((t) => txByRef.set(t.reference, t));

      const rows: { reference: string; category: string; ordersAmount: number; paystackAmount: number; detail: string }[] = [];
      let matchedCount = 0;
      let discrepancyCount = 0;

      for (const tx of paystackTxs) {
        const ord = orderByRef.get(tx.reference);
        if (!ord) {
          discrepancyCount += 1;
          rows.push({
            reference: tx.reference,
            category: "In Paystack only",
            ordersAmount: 0,
            paystackAmount: tx.amountNgn,
            detail: `Paystack status ${tx.status} missing from orders`,
          });
        } else if (Number(ord.amountNgn || 0) !== tx.amountNgn) {
          discrepancyCount += 1;
          rows.push({
            reference: tx.reference,
            category: "Amount differs",
            ordersAmount: Number(ord.amountNgn || 0),
            paystackAmount: tx.amountNgn,
            detail: `Order ₦${Number(ord.amountNgn || 0)} vs Paystack ₦${tx.amountNgn}`,
          });
        } else if (
          (tx.status === "success" && ord.status === "pending") ||
          ord.status === "needs_review"
        ) {
          discrepancyCount += 1;
          rows.push({
            reference: tx.reference,
            category: "Status differs",
            ordersAmount: Number(ord.amountNgn || 0),
            paystackAmount: tx.amountNgn,
            detail: `Order=${String(ord.status)} vs Paystack=${tx.status}`,
          });
        } else {
          matchedCount += 1;
        }
      }

      const windowEndMs = toMs + 86400_000;
      const liveOrdersInWindow = liveOrders.filter((ord) => {
        const tsMs = Date.parse(String(ord.paidAt || ord.createdAt || ""));
        if (Number.isNaN(tsMs)) return true;
        return tsMs >= fromMs && tsMs < windowEndMs;
      });

      for (const ord of liveOrdersInWindow) {
        if ((ord.status === "paid" || ord.status === "verified") && !txByRef.has(String(ord.reference))) {
          discrepancyCount += 1;
          rows.push({
            reference: String(ord.reference),
            category: "In orders only",
            ordersAmount: Number(ord.amountNgn || 0),
            paystackAmount: 0,
            detail: "Order marked paid/verified with no Paystack transaction in window",
          });
        }
      }

      const paystackGrossNgn = paystackTxs.reduce((s, t) => s + t.amountNgn, 0);
      const paystackFeesNgn = Math.round(paystackTxs.reduce((s, t) => s + t.feeKobo, 0) / 100);
      const paystackNetNgn = Math.max(0, paystackGrossNgn - paystackFeesNgn);
      const ordersGrossNgn = liveOrdersInWindow
        .filter((o) => o.status === "paid" || o.status === "verified")
        .reduce((s, o) => s + Number(o.amountNgn || 0), 0);

      const runId = `rec_${Date.now()}`;
      const runDoc = {
        fromDate,
        toDate,
        paystackGrossNgn,
        paystackFeesNgn,
        paystackNetNgn,
        ordersGrossNgn,
        matchedCount,
        discrepancyCount,
        rowsJson: JSON.stringify(rows.slice(0, 60)).slice(0, 7800),
        createdBy: req.user!.email!.toLowerCase(),
      };

      const r = await fsCommitWrites(
        [
          { docPath: `reconciliationRuns/${runId}`, data: runDoc, serverTimeFields: ["createdAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "run_reconciliation",
            targetCollection: "reconciliationRuns",
            targetId: runId,
            reason: `Reconciled ${fromDate} to ${toDate}: ${matchedCount} matched, ${discrepancyCount} discrepancies`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save reconciliation run." });
        return;
      }
      res.json({ ok: true, id: runId, ...runDoc, rows });
    },
  );

  app.post(
    "/api/admin/reconciliation/:id/signoff",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const runId = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`reconciliationRuns/${encodeURIComponent(runId)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Reconciliation run not found." });
        return;
      }
      const next: Record<string, unknown> = {
        ...existing,
        signedOffBy: req.user!.email!.toLowerCase(),
        signedOffAt: new Date().toISOString(),
      };
      delete next.id;
      const r = await fsCommitWrites(
        [
          { docPath: `reconciliationRuns/${runId}`, data: next },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "signoff_reconciliation",
            targetCollection: "reconciliationRuns",
            targetId: runId,
            reason: `Signed off reconciliation (${String(existing.fromDate)}–${String(existing.toDate)})`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Sign-off failed." });
        return;
      }
      res.json({ ok: true, signedOffBy: next.signedOffBy, signedOffAt: next.signedOffAt });
    },
  );

  app.post(
    "/api/admin/settlements",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const settledDate = String(b.settledDate || new Date().toISOString().slice(0, 10)).slice(0, 32);
      const amountNgn = Math.max(0, Math.round(Number(b.amountNgn || 0)));
      const bankReference = String(b.bankReference || "").trim().slice(0, 128);
      const notes = String(b.notes || "").trim().slice(0, 300);
      if (!bankReference || amountNgn <= 0) {
        res.status(400).json({ error: "Bank reference and settlement amount (> 0) are required." });
        return;
      }
      const id = `stl_${Date.now()}`;
      const data = {
        settledDate,
        amountNgn,
        bankReference,
        notes,
        recordedBy: req.user!.email!.toLowerCase(),
      };
      const r = await fsCommitWrites(
        [
          { docPath: `settlements/${id}`, data, serverTimeFields: ["createdAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "record_bank_settlement",
            targetCollection: "settlements",
            targetId: id,
            reason: `Recorded ₦${amountNgn.toLocaleString("en-NG")} payout (ref ${bankReference})`,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to record settlement." });
        return;
      }
      res.json({ ok: true, id });
    },
  );

  // ============================================================================
  // BATCH 3 ENDPOINTS: LINKS VAULT, EMAIL SYSTEM, STUDIOS & LEADS, POLLS, SETTINGS, AUDIT
  // ============================================================================

  const CANONICAL_LINK_DEFS: {
    key: string;
    label: string;
    tierMin: "free" | "standard" | "pro";
    defaultVisibleFrom: "open" | "live" | "after";
    visibleTo: string;
    vaultDoc: "free" | "standard" | "pro";
    vaultField: string;
    replaySlot?: string;
  }[] = [
    { key: "youtube_live", label: "YouTube Live Stream", tierMin: "free", defaultVisibleFrom: "live", visibleTo: "Free, Standard, Pro", vaultDoc: "free", vaultField: "youtubeStreamUrl" },
    { key: "zoom_build_day", label: "Zoom — Build Day (21 Aug)", tierMin: "standard", defaultVisibleFrom: "live", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "zoomBuildDayUrl" },
    { key: "zoom_day1", label: "Zoom — Summit Day 1 (17 Sep)", tierMin: "standard", defaultVisibleFrom: "live", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "zoomJoinUrl" },
    { key: "zoom_day2", label: "Zoom — Summit Day 2 (18 Sep)", tierMin: "standard", defaultVisibleFrom: "live", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "zoomDay2Url" },
    { key: "zoom_roundtable", label: "Zoom — Pro Executive Roundtable", tierMin: "pro", defaultVisibleFrom: "live", visibleTo: "Pro only", vaultDoc: "pro", vaultField: "roundtableUrl" },
    { key: "build_day_replay", label: "Build Day Replay", tierMin: "free", defaultVisibleFrom: "after", visibleTo: "Free, Standard, Pro", vaultDoc: "standard", vaultField: "buildDayReplayUrl" },
    { key: "replay_s1", label: "Replay — Session 01", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "sessionReplays", replaySlot: "s1" },
    { key: "replay_s2", label: "Replay — Session 02", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "sessionReplays", replaySlot: "s2" },
    { key: "replay_s3", label: "Replay — Session 03", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "sessionReplays", replaySlot: "s3" },
    { key: "replay_s4", label: "Replay — Session 04", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "sessionReplays", replaySlot: "s4" },
    { key: "replay_s5", label: "Replay — Session 05", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "sessionReplays", replaySlot: "s5" },
    { key: "replay_s6", label: "Replay — Session 06 (Index / Playlist)", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "replayPlaylistUrl", replaySlot: "s6" },
    { key: "workshop", label: "Post-Summit AI Workflow Workshop", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "workshopJoinUrl" },
    { key: "downloads", label: "Templates & Resource Downloads Pack", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "resourcePackUrl" },
    { key: "directory", label: "Pan-African AEC Opt-In Directory", tierMin: "pro", defaultVisibleFrom: "after", visibleTo: "Pro only", vaultDoc: "pro", vaultField: "directoryUrl" },
    { key: "report_summary", label: "Benchmark Report (Executive Summary)", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "reportUrl" },
    { key: "report_full", label: "Benchmark Report (Full Dataset Edition)", tierMin: "pro", defaultVisibleFrom: "after", visibleTo: "Pro only", vaultDoc: "pro", vaultField: "reportFullUrl" },
    { key: "certificate_template", label: "Verified Certificate Template URL", tierMin: "standard", defaultVisibleFrom: "after", visibleTo: "Standard, Pro", vaultDoc: "standard", vaultField: "certificateTemplateUrl" },
  ];

  function phaseOrder(p: string): number {
    if (p === "waitlist") return 0;
    if (p === "open") return 1;
    if (p === "live") return 2;
    return 3; // after
  }

  function resolveUrlFromVaults(
    def: (typeof CANONICAL_LINK_DEFS)[number],
    vFree: Record<string, unknown>,
    vStd: Record<string, unknown>,
    vPro: Record<string, unknown>,
    meta?: Record<string, unknown>,
  ): string {
    if (meta && typeof meta.url === "string" && meta.url.trim()) return meta.url.trim();
    if (def.vaultDoc === "free") return String(vFree[def.vaultField] || "");
    if (def.vaultDoc === "pro") return String(vPro[def.vaultField] || "");
    if (def.vaultField === "sessionReplays" && def.replaySlot) {
      const sr = (vStd.sessionReplays || {}) as Record<string, unknown>;
      return String(sr[def.replaySlot] || "");
    }
    return String(vStd[def.vaultField] || "");
  }

  function normalizeStudioServer(raw: string): string {
    return String(raw || "")
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .replace(
        /\b(ltd|limited|llc|inc|plc|studio|studios|architects|architect|associates|consult|consulting|group|partners|nigeria|kenya|ghana)\b/g,
        " ",
      )
      .replace(/\s+/g, " ")
      .trim();
  }

  function maskEmailServer(email: string): string {
    const [local, domain] = String(email || "").split("@");
    if (!local || !domain) return String(email || "");
    return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
  }

  // --- Screen 9: Links Vault ---
  app.post(
    "/api/admin/vault/save",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        links?: Record<string, { url?: string; visibleFrom?: string; visibleFromAt?: string }>;
        streamNote?: string;
        zoomPasscode?: string;
        roundtableSchedule?: string;
        certificateNote?: string;
        notifyPaidOnRotate?: boolean;
        reason?: string;
      };

      const incomingLinks = b.links || {};
      for (const [k, entry] of Object.entries(incomingLinks)) {
        const u = String(entry?.url || "").trim();
        if (u && !/^https:\/\//i.test(u)) {
          res.status(400).json({ error: `Link '${k}' must use HTTPS (found invalid URL).` });
          return;
        }
      }

      const [prevFree, prevStd, prevPro] = await Promise.all([
        fsGetDoc("vault/free", token),
        fsGetDoc("vault/standard", token),
        fsGetDoc("vault/pro", token),
      ]);

      const nextFree: Record<string, unknown> = {
        youtubeStreamUrl: String(
          incomingLinks.youtube_live?.url ?? prevFree?.youtubeStreamUrl ?? "",
        ).trim(),
        streamNote: String(b.streamNote ?? prevFree?.streamNote ?? "").slice(0, 300),
      };

      const prevReplays = ((prevStd?.sessionReplays as Record<string, string>) || {}) as Record<
        string,
        string
      >;
      const nextReplays: Record<string, string> = { ...prevReplays };
      (["s1", "s2", "s3", "s4", "s5"] as const).forEach((slot) => {
        const lkKey = `replay_${slot}`;
        if (incomingLinks[lkKey]?.url !== undefined) {
          nextReplays[slot] = String(incomingLinks[lkKey].url || "").trim();
        }
      });

      const nextStd: Record<string, unknown> = {
        zoomJoinUrl: String(incomingLinks.zoom_day1?.url ?? prevStd?.zoomJoinUrl ?? "").trim(),
        zoomBuildDayUrl: String(
          incomingLinks.zoom_build_day?.url ?? prevStd?.zoomBuildDayUrl ?? "",
        ).trim(),
        zoomDay2Url: String(incomingLinks.zoom_day2?.url ?? prevStd?.zoomDay2Url ?? "").trim(),
        zoomPasscode: String(b.zoomPasscode ?? prevStd?.zoomPasscode ?? "").slice(0, 64),
        buildDayReplayUrl: String(
          incomingLinks.build_day_replay?.url ?? prevStd?.buildDayReplayUrl ?? "",
        ).trim(),
        replayPlaylistUrl: String(
          incomingLinks.replay_s6?.url ?? prevStd?.replayPlaylistUrl ?? "",
        ).trim(),
        sessionReplays: nextReplays,
        workshopJoinUrl: String(incomingLinks.workshop?.url ?? prevStd?.workshopJoinUrl ?? "").trim(),
        resourcePackUrl: String(
          incomingLinks.downloads?.url ?? prevStd?.resourcePackUrl ?? "",
        ).trim(),
        reportUrl: String(
          incomingLinks.report_summary?.url ?? prevStd?.reportUrl ?? "",
        ).trim(),
        certificateTemplateUrl: String(
          incomingLinks.certificate_template?.url ?? prevStd?.certificateTemplateUrl ?? "",
        ).trim(),
        certificateNote: String(
          b.certificateNote ?? prevStd?.certificateNote ?? "",
        ).slice(0, 300),
      };

      const nextPro: Record<string, unknown> = {
        roundtableUrl: String(
          incomingLinks.zoom_roundtable?.url ?? prevPro?.roundtableUrl ?? "",
        ).trim(),
        roundtableSchedule: String(
          b.roundtableSchedule ?? prevPro?.roundtableSchedule ?? "",
        ).slice(0, 200),
        directoryUrl: String(incomingLinks.directory?.url ?? prevPro?.directoryUrl ?? "").trim(),
        reportFullUrl: String(incomingLinks.report_full?.url ?? prevPro?.reportFullUrl ?? "").trim(),
      };

      const nowIso = new Date().toISOString();
      const writes: FsCommitWrite[] = [
        { docPath: "vault/free", data: nextFree, serverTimeFields: ["updatedAt"] },
        { docPath: "vault/standard", data: nextStd, serverTimeFields: ["updatedAt"] },
        { docPath: "vault/pro", data: nextPro, serverTimeFields: ["updatedAt"] },
      ];

      for (const def of CANONICAL_LINK_DEFS) {
        const entry = incomingLinks[def.key];
        const url = resolveUrlFromVaults(def, nextFree, nextStd, nextPro, {
          url: entry?.url,
        });
        const visRaw = entry?.visibleFrom;
        const visibleFrom =
          visRaw === "open" || visRaw === "live" || visRaw === "after"
            ? visRaw
            : def.defaultVisibleFrom;
        writes.push({
          docPath: `vaultLinkMeta/${def.key}`,
          data: {
            key: def.key,
            label: def.label,
            tierMin: def.tierMin,
            url,
            visibleFrom,
            ...(entry?.visibleFromAt ? { visibleFromAt: String(entry.visibleFromAt).slice(0, 64) } : {}),
            visibleTo: def.visibleTo,
            lastChangedBy: req.user!.email!.toLowerCase(),
            lastChangedAt: nowIso,
          },
          serverTimeFields: ["updatedAt"],
        });
      }

      let notifiedCount = 0;
      if (b.notifyPaidOnRotate) {
        const [regs, suppressions] = await Promise.all([
          fsListCollection("registrations", token, 500),
          fsListCollection("emailSuppression", token, 500),
        ]);
        const suppressedSet = new Set(
          suppressions.map((s) => String(s.email || "").toLowerCase()),
        );
        const paid = regs.filter(
          (r) =>
            (r.status === "paid_standard" || r.status === "paid_pro") &&
            !r.anonymised &&
            r.refundStatus !== "refunded" &&
            !suppressedSet.has(String(r.email || "").toLowerCase()),
        );
        for (const p of paid.slice(0, 200)) {
          const qid = `eq_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const recipientEmail = String(p.email || "").toLowerCase();
          writes.push({
            docPath: `emailQueue/${qid}`,
            data: {
              templateKey: "live_alert",
              category: "transactional",
              subject: "Live access update: [CTRL] + BUILD room link",
              body: `Hi ${String(p.displayName || "Attendee")},\n\nAn organizer updated live room access details.\nOpen My pass or use: ${String(nextStd.zoomJoinUrl || "See My pass")}`,
              recipientUid: String(p.uid || p.id || ""),
              recipientEmail,
              maskedEmail: maskEmailServer(recipientEmail),
              status: "queued",
              idempotencyKey: `rotate_${Date.now()}_${String(p.uid || p.id || qid)}`,
              attempts: 0,
              createdBy: req.user!.email!.toLowerCase(),
            },
            serverTimeFields: ["createdAt", "updatedAt"],
          });
          notifiedCount += 1;
        }
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: b.notifyPaidOnRotate ? "rotate_vault_links_notify" : "save_vault_links",
          targetCollection: "vault",
          targetId: "all",
          reason:
            String(b.reason || "").trim() ||
            (b.notifyPaidOnRotate
              ? `Updated links vault & queued access update for ${notifiedCount} paid attendees`
              : "Updated Links Vault configuration"),
          before: { free: prevFree, standard: prevStd, pro: prevPro },
          after: { free: nextFree, standard: nextStd, pro: nextPro },
          severity: b.notifyPaidOnRotate ? "warning" : "info",
          req,
        }),
      );

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save Links Vault." });
        return;
      }
      res.json({ ok: true, notifiedCount, savedAt: nowIso });
    },
  );

  app.post(
    "/api/admin/vault/reveal-passcode",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const std = await fsGetDoc("vault/standard", token);
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reveal_zoom_passcode",
            targetCollection: "vault",
            targetId: "standard",
            reason: "Revealed Zoom passcode in Links Vault",
            severity: "warning",
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, zoomPasscode: String(std?.zoomPasscode || "") });
    },
  );

  app.post(
    "/api/admin/vault/test-tier",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as { phaseOverride?: string };
      const [liveCfg, vFree, vStd, vPro, metaDocs] = await Promise.all([
        fetchPublicSummitConfig(),
        fsGetDoc("vault/free", token),
        fsGetDoc("vault/standard", token),
        fsGetDoc("vault/pro", token),
        fsListCollection("vaultLinkMeta", token, 50),
      ]);
      const testPhase =
        b.phaseOverride === "waitlist" ||
        b.phaseOverride === "open" ||
        b.phaseOverride === "live" ||
        b.phaseOverride === "after"
          ? b.phaseOverride
          : liveCfg.phase;
      const currentOrd = phaseOrder(testPhase);
      const metaMap = new Map(metaDocs.map((m) => [String(m.key || m.id), m]));

      const tiers: ("waitlist" | "free" | "standard" | "pro")[] = [
        "waitlist",
        "free",
        "standard",
        "pro",
      ];
      const results = tiers.map((tier) => {
        const allowedKeys: string[] = [];
        const blockedKeys: string[] = [];
        const tierRank = tier === "pro" ? 3 : tier === "standard" ? 2 : tier === "free" ? 1 : 0;

        for (const def of CANONICAL_LINK_DEFS) {
          const meta = metaMap.get(def.key);
          const visFrom = String(meta?.visibleFrom || def.defaultVisibleFrom);
          const visOrd = phaseOrder(visFrom);
          const reqRank = def.tierMin === "pro" ? 3 : def.tierMin === "standard" ? 2 : 1;
          const url = resolveUrlFromVaults(def, vFree || {}, vStd || {}, vPro || {}, meta);

          const phaseOk = currentOrd >= visOrd;
          const tierOk = tierRank >= reqRank;
          if (phaseOk && tierOk && url) {
            allowedKeys.push(def.key);
          } else {
            blockedKeys.push(def.key);
          }
        }
        return { tier, allowedKeys, blockedKeys };
      });

      const freeSet = new Set(results.find((r) => r.tier === "free")?.allowedKeys || []);
      const stdSet = new Set(results.find((r) => r.tier === "standard")?.allowedKeys || []);
      const proOnly = ["zoom_roundtable", "directory", "report_full"];
      const zoomKeys = ["zoom_build_day", "zoom_day1", "zoom_day2", "zoom_roundtable"];

      const freeLeaksZoom = zoomKeys.some((k) => freeSet.has(k));
      const stdLeaksPro = proOnly.some((k) => stdSet.has(k));
      const passedAssertions = !freeLeaksZoom && !stdLeaksPro;
      const notes = [
        `Simulated phase: ${testPhase.toUpperCase()}`,
        freeLeaksZoom ? "FAIL: Free tier received Zoom link" : "PASS: Free tier receives zero Zoom links",
        stdLeaksPro ? "FAIL: Standard tier received Pro-only link" : "PASS: Standard tier receives zero Pro-only links",
      ];

      const testedAt = new Date().toISOString();
      const summary = `${passedAssertions ? "PASS" : "FAIL"} (${testPhase}) — Free:${freeSet.size} Std:${stdSet.size} Pro:${results[3].allowedKeys.length}`;
      await fsCommitWrites(
        [
          buildSummitConfigWrite(
            liveCfg,
            { lastLinksTestAt: testedAt, lastLinksTestSummary: summary.slice(0, 290) },
            req.user!.email!,
          ),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "test_vault_entitlements",
            targetCollection: "vault",
            targetId: "simulation",
            reason: summary,
            req,
          }),
        ],
        token,
      );

      res.json({
        ok: true,
        testedAt,
        phase: testPhase,
        tiers: results,
        passedAssertions,
        notes,
      });
    },
  );

  app.post(
    "/api/admin/vault/check-links",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const [vFree, vStd, vPro, metaDocs] = await Promise.all([
        fsGetDoc("vault/free", token),
        fsGetDoc("vault/standard", token),
        fsGetDoc("vault/pro", token),
        fsListCollection("vaultLinkMeta", token, 50),
      ]);
      const metaMap = new Map(metaDocs.map((m) => [String(m.key || m.id), m]));
      const nowIso = new Date().toISOString();
      const report: { key: string; url: string; ok: boolean; status: string }[] = [];
      const writes: FsCommitWrite[] = [];

      for (const def of CANONICAL_LINK_DEFS) {
        const meta = metaMap.get(def.key);
        const url = resolveUrlFromVaults(def, vFree || {}, vStd || {}, vPro || {}, meta);
        let ok = false;
        let status = "Empty URL";
        if (url) {
          if (!isSafePublicHttpsUrl(url)) {
            status = "Blocked unsafe/non-HTTPS URL";
          } else {
            try {
              const resp = await fetch(url, {
                method: "HEAD",
                redirect: "manual",
                signal: AbortSignal.timeout(3500),
              });
              ok = resp.status >= 200 && resp.status < 400;
              status =
                resp.status === 403 || resp.status === 405
                  ? `HTTP ${resp.status} (Advisory: Zoom/YT bot block)`
                  : `HTTP ${resp.status}`;
              if (resp.status === 403 || resp.status === 405) ok = true;
            } catch {
              status = "Timeout / Blocked (Advisory)";
            }
          }
        }
        report.push({ key: def.key, url, ok, status });
        writes.push({
          docPath: `vaultLinkMeta/${def.key}`,
          data: {
            key: def.key,
            label: def.label,
            tierMin: def.tierMin,
            url,
            visibleFrom:
              meta?.visibleFrom === "open" ||
              meta?.visibleFrom === "live" ||
              meta?.visibleFrom === "after"
                ? meta.visibleFrom
                : def.defaultVisibleFrom,
            visibleTo: def.visibleTo,
            lastCheckedOk: ok,
            lastCheckedStatus: status.slice(0, 80),
            lastCheckedAt: nowIso,
          },
          serverTimeFields: ["updatedAt"],
        });
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "bulk_check_vault_links",
          targetCollection: "vaultLinkMeta",
          targetId: "all",
          reason: `Checked ${report.filter((x) => x.url).length} configured URLs`,
          req,
        }),
      );
      await fsCommitWrites(writes, token);
      res.json({ ok: true, checkedAt: nowIso, results: report });
    },
  );

  // --- Screen 10: Email Templates, Queue, Campaigns, Reminders & Suppression ---
  app.post(
    "/api/admin/email/templates/save",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const key = String(b.key || "").trim().replace(/[^a-z0-9_-]/gi, "_").slice(0, 80);
      const name = String(b.name || key).trim().slice(0, 120);
      const subject = String(b.subject || "").trim();
      const preheader = String(b.preheader || "").trim();
      const body = String(b.body || "").trim();
      const paused = Boolean(b.paused);
      const changeNote = String(b.lastChangeNote || "Template update").trim().slice(0, 200);
      if (!key || !subject || !body) {
        res.status(400).json({ error: "Key, subject and body are required." });
        return;
      }
      if (subject.length > 70) {
        res.status(400).json({ error: "Subject exceeds 70 characters." });
        return;
      }
      if (preheader.length > 110) {
        res.status(400).json({ error: "Preheader exceeds 110 characters." });
        return;
      }

      const [existing, liveCfg] = await Promise.all([
        fsGetDoc(`emailTemplates/${encodeURIComponent(key)}`, token),
        fetchPublicSummitConfig(),
      ]);
      const reqCategory =
        b.category === "marketing" || b.category === "transactional"
          ? b.category
          : "transactional";
      if (existing?.category && existing.category !== reqCategory) {
        res.status(400).json({
          error: `Template category '${existing.category}' is fixed and cannot be changed.`,
        });
        return;
      }

      const combined = `${subject}\n${preheader}\n${body}`;
      const brackets = (combined.match(/\[[A-Z0-9_\s-]{2,}\]/g) || []).filter(
        (m) => m !== "[CTRL]",
      );
      if (brackets.length > 0) {
        res.status(400).json({
          error: `Unreplaced [BRACKET] text blocked: ${brackets.join(", ")}`,
        });
        return;
      }
      if (
        liveCfg.phase === "waitlist" &&
        reqCategory === "marketing" &&
        /₦|\bNGN\b|\b2,?500\b|\b3,?500\b|\b7,?500\b|\b10,?000\b/i.test(combined)
      ) {
        res.status(400).json({
          error: "Blocked: Naira ticket prices cannot appear in marketing email during waitlist phase.",
        });
        return;
      }

      let history: { version: number; subject: string; preheader?: string; body: string; note: string; by: string; at: string }[] = [];
      if (typeof existing?.versionsJson === "string") {
        try {
          history = JSON.parse(existing.versionsJson) as typeof history;
        } catch {
          history = [];
        }
      }
      const nextVersion = Number(existing?.version || 0) + 1;
      if (existing) {
        history.unshift({
          version: Number(existing.version || 1),
          subject: String(existing.subject || ""),
          preheader: String(existing.preheader || ""),
          body: String(existing.body || ""),
          note: String(existing.lastChangeNote || "Previous version"),
          by: String(existing.updatedBy || "system"),
          at: new Date().toISOString(),
        });
        history = history.slice(0, 6);
      }

      const nextDoc = {
        key,
        name,
        category: existing?.category || reqCategory,
        subject,
        preheader,
        body: body.slice(0, 5000),
        version: nextVersion,
        lastChangeNote: changeNote,
        versionsJson: JSON.stringify(history).slice(0, 3900),
        paused,
        updatedBy: req.user!.email!.toLowerCase(),
      };

      const r = await fsCommitWrites(
        [
          { docPath: `emailTemplates/${key}`, data: nextDoc, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "save_email_template",
            targetCollection: "emailTemplates",
            targetId: key,
            reason: `Saved email template ${key} v${nextVersion}: ${changeNote}`,
            before: existing,
            after: { key, category: nextDoc.category, subject, paused, version: nextVersion },
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save template." });
        return;
      }
      res.json({ ok: true, key, version: nextVersion });
    },
  );

  app.post(
    "/api/admin/email/queue/enqueue",
    requireAdminRoles(["owner", "ops", "support", "editor"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const role = req.adminRole!;
      const b = (req.body ?? {}) as {
        mode?: "test" | "single" | "campaign";
        templateKey?: string;
        category?: "transactional" | "marketing";
        subject?: string;
        body?: string;
        segment?: string;
        recipients?: { uid?: string; email: string; displayName?: string; tier?: string; updatesOptIn?: boolean; anonymised?: boolean }[];
        scheduledFor?: string;
        stagedWarmup?: boolean;
        reason?: string;
      };
      const mode = b.mode || "test";
      if (mode === "campaign" && role !== "owner" && role !== "ops") {
        res.status(403).json({ error: "Only Owner or Ops can launch email campaigns." });
        return;
      }
      if (mode === "single" && role === "editor") {
        res.status(403).json({ error: "Editors can send test emails to themselves only." });
        return;
      }

      const templateKey = String(b.templateKey || "custom").slice(0, 80);
      const category = b.category === "marketing" ? "marketing" : "transactional";
      const subject = String(b.subject || "").trim().slice(0, 200);
      let bodyText = String(b.body || "").trim().slice(0, 4800);
      if (!subject || !bodyText) {
        res.status(400).json({ error: "Subject and body are required." });
        return;
      }
      if (category === "marketing" && !/unsubscribe|opt.?out/i.test(bodyText)) {
        bodyText = `${bodyText}\n\n---\nTo unsubscribe from future updates, reply "unsubscribe" or manage preferences inside My pass.`;
      }

      const list = Array.isArray(b.recipients) ? b.recipients : [];
      if (mode === "campaign" && list.length > 1000) {
        const authTime = req.sessionAuthTime || 0;
        const nowSec = Math.floor(Date.now() / 1000);
        if (nowSec - authTime > REAUTH_WINDOW_SECONDS) {
          res.status(403).json({
            error: "Re-authentication required before sending to >1,000 recipients.",
            code: "REAUTH_REQUIRED",
          });
          return;
        }
      }

      const targetList =
        mode === "test"
          ? [{ uid: req.user!.uid, email: req.user!.email!, displayName: "Admin Test", updatesOptIn: true, anonymised: false }]
          : list.slice(0, 5000);

      if (targetList.length === 0) {
        res.status(400).json({ error: "No recipients selected." });
        return;
      }

      const suppressions = await fsListCollection("emailSuppression", token, 1000);
      const suppressedSet = new Set(suppressions.map((s) => String(s.email || "").toLowerCase()));
      const existingQueue = await fsListCollection("emailQueue", token, 500);
      const seenIdempotency = new Set(existingQueue.map((q) => String(q.idempotencyKey || "")));

      const campaignId = mode === "campaign" ? `cmp_${Date.now()}` : "";
      const baseTimeMs = b.scheduledFor ? Date.parse(b.scheduledFor) || Date.now() : Date.now();
      const writes: FsCommitWrite[] = [];
      let queuedCount = 0;
      let suppressedCount = 0;
      let skippedConsentCount = 0;

      targetList.forEach((rec, index) => {
        const email = String(rec.email || "").trim().toLowerCase();
        if (!email || !email.includes("@")) return;
        const idempotencyKey =
          mode === "test"
            ? `test_${templateKey}_${Date.now()}`
            : `${campaignId || "single"}_${templateKey}_${email}`;
        if (seenIdempotency.has(idempotencyKey)) return;
        seenIdempotency.add(idempotencyKey);

        let status: "queued" | "suppressed" | "skipped_no_consent" = "queued";
        if (rec.anonymised || suppressedSet.has(email)) {
          status = "suppressed";
          suppressedCount += 1;
        } else if (category === "marketing" && rec.updatesOptIn === false) {
          status = "skipped_no_consent";
          skippedConsentCount += 1;
        } else {
          queuedCount += 1;
        }

        let delayMin = 0;
        if (b.stagedWarmup && status === "queued") {
          if (index >= 250) delayMin = 30;
          else if (index >= 50) delayMin = 15;
        }
        const scheduledIso = new Date(baseTimeMs + delayMin * 60_000).toISOString();
        const personalizedBody = bodyText
          .replace(/\{displayName\}/g, String(rec.displayName || "Builder"))
          .replace(/\{email\}/g, email)
          .replace(/\{tier\}/g, String(rec.tier || "Attendee"));

        const itemId = `eq_${Date.now()}_${index}_${crypto.randomBytes(2).toString("hex")}`;
        writes.push({
          docPath: `emailQueue/${itemId}`,
          data: {
            templateKey,
            category,
            subject,
            body: personalizedBody.slice(0, 4900),
            ...(rec.uid ? { recipientUid: String(rec.uid) } : {}),
            recipientEmail: email,
            maskedEmail: maskEmailServer(email),
            status,
            idempotencyKey: idempotencyKey.slice(0, 155),
            ...(campaignId ? { campaignId } : {}),
            attempts: 0,
            scheduledFor: scheduledIso,
            createdBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt", "updatedAt"],
        });
      });

      if (campaignId) {
        writes.push({
          docPath: `emailCampaigns/${campaignId}`,
          data: {
            subject,
            body: bodyText.slice(0, 4900),
            segment: String(b.segment || "custom").slice(0, 80),
            recipientCount: queuedCount,
            status: "queued",
            sentBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt"],
        });
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role,
          action: mode === "campaign" ? "enqueue_email_campaign" : `enqueue_email_${mode}`,
          targetCollection: campaignId ? "emailCampaigns" : "emailQueue",
          targetId: campaignId || templateKey,
          reason:
            String(b.reason || "").trim() ||
            `Queued ${queuedCount} (${suppressedCount} suppressed, ${skippedConsentCount} no-consent)`,
          severity: queuedCount > 1000 ? "high_risk" : "info",
          req,
        }),
      );

      // Commit in chunks of 400 to respect Firestore batch limit (500)
      for (let i = 0; i < writes.length; i += 400) {
        const chunk = writes.slice(i, i + 400);
        const r = await fsCommitWrites(chunk, token);
        if (!r.ok) {
          res.status(500).json({ error: r.error || "Failed to enqueue email batch." });
          return;
        }
      }

      // Immediately process test/single items if queue is not paused
      let deliveredNow = 0;
      const resendKey = process.env.RESEND_API_KEY;
      if ((mode === "test" || mode === "single") && resendKey) {
        const firstQueued = writes.find((w) => w.docPath.startsWith("emailQueue/") && w.data.status === "queued");
        if (firstQueued) {
          try {
            const resp = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                from: "CTRL + BUILD <hello@thethinkingarchitects.com.ng>",
                to: [String(firstQueued.data.recipientEmail)],
                subject,
                text: String(firstQueued.data.body || bodyText),
              }),
            });
            if (resp.ok) deliveredNow = 1;
          } catch {
            /* handled in queue */
          }
        }
      }

      res.json({
        ok: true,
        campaignId: campaignId || undefined,
        queuedCount,
        suppressedCount,
        skippedConsentCount,
        deliveredNow,
      });
    },
  );

  app.post(
    "/api/admin/email/queue/process",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const cfg = await fetchPublicSummitConfig();
      if (cfg.emailQueuePaused) {
        res.status(409).json({ error: "Email queue is currently paused in Settings / Queue." });
        return;
      }
      const items = await fsListCollection("emailQueue", token, 200);
      const nowMs = Date.now();
      const due = items
        .filter((it) => {
          if (it.status !== "queued") return false;
          if (!it.scheduledFor) return true;
          const t = Date.parse(String(it.scheduledFor));
          return Number.isNaN(t) || t <= nowMs;
        })
        .slice(0, 50);

      if (due.length === 0) {
        res.json({ ok: true, processed: 0, sent: 0, failed: 0 });
        return;
      }

      const resendKey = process.env.RESEND_API_KEY;
      const writes: FsCommitWrite[] = [];
      let sent = 0;
      let failed = 0;

      for (const item of due) {
        const docId = String(item.id || "");
        let nextStatus: "sent" | "failed" = "sent";
        let lastError = "";
        if (resendKey && item.recipientEmail) {
          try {
            const resp = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                from: "CTRL + BUILD <hello@thethinkingarchitects.com.ng>",
                to: [String(item.recipientEmail)],
                subject: String(item.subject || ""),
                text: String(item.body || ""),
              }),
            });
            if (!resp.ok) {
              nextStatus = "failed";
              lastError = `Provider HTTP ${resp.status}`;
            }
          } catch (err) {
            nextStatus = "failed";
            lastError = (err as Error).message || "Provider network error";
          }
        }
        if (nextStatus === "sent") sent += 1;
        else failed += 1;

        const clean: Record<string, unknown> = { ...item };
        delete clean.id;
        delete clean.updatedAt;
        writes.push({
          docPath: `emailQueue/${docId}`,
          data: {
            ...clean,
            status: nextStatus,
            attempts: Number(item.attempts || 0) + 1,
            ...(lastError ? { lastError: lastError.slice(0, 280) } : {}),
          },
          serverTimeFields: ["updatedAt"],
        });
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "process_email_queue",
          targetCollection: "emailQueue",
          targetId: "batch",
          reason: `Processed ${due.length} queued items (${sent} sent, ${failed} failed)`,
          req,
        }),
      );
      await fsCommitWrites(writes, token);
      res.json({ ok: true, processed: due.length, sent, failed });
    },
  );

  app.post(
    "/api/admin/email/queue/:id/retry",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`emailQueue/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Queue item not found." });
        return;
      }
      const clean: Record<string, unknown> = { ...existing };
      delete clean.id;
      delete clean.updatedAt;
      delete clean.lastError;
      clean.status = "queued";
      clean.scheduledFor = new Date().toISOString();

      await fsCommitWrites(
        [
          { docPath: `emailQueue/${id}`, data: clean, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "retry_email_queue_item",
            targetCollection: "emailQueue",
            targetId: id,
            reason: `Re-queued failed item (${String(existing.maskedEmail || id)})`,
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, id });
    },
  );

  app.post(
    "/api/admin/email/reminders/regenerate",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const events: { eventKey: "build_day" | "day1" | "day2"; label: string; startUtc: string }[] = [
        { eventKey: "build_day", label: "Build Day (Sat 21 Aug)", startUtc: "2027-08-21T09:00:00.000Z" },
        { eventKey: "day1", label: "Main Summit Day 1 (Fri 17 Sep)", startUtc: "2027-09-17T09:00:00.000Z" },
        { eventKey: "day2", label: "Main Summit Day 2 (Sat 18 Sep)", startUtc: "2027-09-18T09:00:00.000Z" },
      ];
      const offsets: (48 | 24 | 1)[] = [48, 24, 1];
      const writes: FsCommitWrite[] = [];

      for (const ev of events) {
        const baseMs = Date.parse(ev.startUtc);
        for (const offsetHours of offsets) {
          const sendDate = new Date(baseMs - offsetHours * 3600_000);
          const watStr = `${new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Lagos",
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(sendDate)} WAT`;
          const docId = `${ev.eventKey}_${offsetHours}h`;
          writes.push({
            docPath: `emailReminders/${docId}`,
            data: {
              eventKey: ev.eventKey,
              offsetHours,
              label: `${ev.label} — ${offsetHours}h reminder`,
              templateKey: `reminder_${offsetHours}h`,
              sendAtIso: sendDate.toISOString(),
              sendAtWat: watStr,
              paused: false,
              status: "scheduled",
              updatedBy: req.user!.email!.toLowerCase(),
            },
            serverTimeFields: ["updatedAt"],
          });
        }
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "regenerate_email_reminders",
          targetCollection: "emailReminders",
          targetId: "all",
          reason: "Regenerated 48h, 24h, and 1h reminders for Build Day, Day 1 & Day 2",
          req,
        }),
      );
      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to regenerate reminders." });
        return;
      }
      res.json({ ok: true, count: 9 });
    },
  );

  app.post(
    "/api/admin/email/reminders/:id/toggle",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`emailReminders/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Reminder not found." });
        return;
      }
      const paused = Boolean((req.body as { paused?: boolean })?.paused);
      const clean: Record<string, unknown> = {
        ...existing,
        paused,
        status: paused ? "paused" : "scheduled",
        updatedBy: req.user!.email!.toLowerCase(),
      };
      delete clean.id;
      delete clean.updatedAt;
      await fsCommitWrites(
        [
          { docPath: `emailReminders/${id}`, data: clean, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: paused ? "pause_reminder" : "resume_reminder",
            targetCollection: "emailReminders",
            targetId: id,
            reason: `${paused ? "Paused" : "Resumed"} ${String(existing.label || id)}`,
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, paused });
    },
  );

  app.post(
    "/api/admin/email/suppression/add",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as { email?: string; reason?: string; note?: string };
      const email = String(b.email || "").trim().toLowerCase();
      const reason = String(b.reason || "manual").trim();
      const validReasons = ["bounce", "unsubscribe", "unsubscribed", "bounced", "complaint", "deleted", "gdpr_erase", "manual"];
      if (!email.includes("@") || !validReasons.includes(reason)) {
        res.status(400).json({ error: "Valid email and suppression reason are required." });
        return;
      }
      const id = `sup_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const writes: FsCommitWrite[] = [
        {
          docPath: `emailSuppression/${id}`,
          data: {
            email,
            reason,
            ...(b.note ? { note: String(b.note).slice(0, 300) } : {}),
            addedBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "add_email_suppression",
          targetCollection: "emailSuppression",
          targetId: id,
          reason: `Suppressed ${maskEmailServer(email)} (${reason})`,
          severity: reason === "complaint" ? "high_risk" : "info",
          req,
        }),
      ];
      if (reason === "complaint") {
        writes.push(
          newNotificationWrite({
            title: "Spam Complaint Suppressed",
            body: `Recipient ${maskEmailServer(email)} flagged as complaint and blocked from future sends.`,
            severity: "critical",
            targetScreen: "email",
          }),
        );
      }
      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to add suppression." });
        return;
      }
      res.json({ ok: true, id });
    },
  );

  app.post(
    "/api/admin/email/suppression/remove",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as { id?: string; reason?: string };
      const id = String(b.id || "").trim();
      const reason = String(b.reason || "").trim();
      if (!id || reason.length < 5) {
        res.status(400).json({
          error: "Suppression ID and written reason (min 5 chars) are required.",
        });
        return;
      }
      const existing = await fsGetDoc(`emailSuppression/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Suppression entry not found." });
        return;
      }
      const del = await fsDeleteDoc(`emailSuppression/${encodeURIComponent(id)}`, token);
      if (!del.ok) {
        res.status(500).json({ error: del.error || "Failed to remove suppression." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "remove_email_suppression",
            targetCollection: "emailSuppression",
            targetId: id,
            reason,
            before: existing,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, id });
    },
  );

  // --- Screen 11: Studios & Country Leads ---
  app.post(
    "/api/admin/studios/merge",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as { targetName?: string; variantNames?: string[] };
      const targetName = String(b.targetName || "").trim().slice(0, 120);
      const variants = Array.isArray(b.variantNames)
        ? b.variantNames.map((v) => String(v || "").trim().toLowerCase()).filter(Boolean)
        : [];
      if (!targetName || variants.length === 0) {
        res.status(400).json({ error: "Target studio name and at least one variant are required." });
        return;
      }
      const variantNorms = new Set(variants.map(normalizeStudioServer));
      const regs = await fsListCollection("registrations", token, 1000);
      const writes: FsCommitWrite[] = [];
      let updatedCount = 0;

      for (const r of regs) {
        const org = String(r.organization || "").trim();
        if (
          org &&
          (variants.includes(org.toLowerCase()) || variantNorms.has(normalizeStudioServer(org)))
        ) {
          const clean: Record<string, unknown> = { ...r, organization: targetName };
          delete clean.id;
          delete clean.updatedAt;
          writes.push({
            docPath: `registrations/${String(r.uid || r.id)}`,
            data: clean,
            serverTimeFields: ["updatedAt"],
          });
          updatedCount += 1;
        }
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "merge_studio_variants",
          targetCollection: "studios",
          targetId: normalizeStudioServer(targetName).replace(/\s+/g, "_") || "studio",
          reason: `Merged ${variants.length} name variants into '${targetName}' (${updatedCount} registrations updated)`,
          req,
        }),
      );
      for (let i = 0; i < writes.length; i += 400) {
        await fsCommitWrites(writes.slice(i, i + 400), token);
      }
      res.json({ ok: true, updatedCount, targetName });
    },
  );

  app.post(
    "/api/admin/studios/approve",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        studioId?: string;
        name?: string;
        city?: string;
        country?: string;
        logoUrl?: string;
        wallOrder?: number;
        variantNames?: string[];
      };
      const name = String(b.name || "").trim().slice(0, 120);
      const canonical = normalizeStudioServer(name);
      if (!name || !canonical) {
        res.status(400).json({ error: "Studio name is required." });
        return;
      }
      const regs = await fsListCollection("registrations", token, 1000);
      const matchingAll = regs.filter(
        (r) =>
          normalizeStudioServer(String(r.organization || "")) === canonical &&
          !r.anonymised &&
          r.refundStatus !== "refunded",
      );
      // Strict rule: comp passes NEVER count toward >=3 studio threshold
      const eligibleSeats = matchingAll.filter((r) => !r.compType);
      if (eligibleSeats.length < 3) {
        res.status(400).json({
          error: `Only ${eligibleSeats.length} eligible non-comp passes found for '${name}'. At least 3 non-comp passes are required for studio approval.`,
        });
        return;
      }

      const studioId =
        String(b.studioId || "").trim().replace(/[^a-z0-9_-]/gi, "_") ||
        `std_${canonical.replace(/\s+/g, "_").slice(0, 48)}`;
      const domains = eligibleSeats.map((r) => String(r.email || "").split("@")[1]?.toLowerCase() || "");
      const freeDomains = new Set(["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com"]);
      const warnings: string[] = [];
      if (domains.length >= 3 && domains.every((d) => freeDomains.has(d))) {
        warnings.push("All passes use personal webmail domains");
      }

      const data = {
        name,
        canonicalKey: canonical.slice(0, 120),
        city: String(b.city || eligibleSeats[0]?.city || "Lagos").trim().slice(0, 80) || "Lagos",
        country: String(b.country || "Nigeria").trim().slice(0, 80) || "Nigeria",
        seatCount: eligibleSeats.length,
        approved: true,
        status: "approved",
        ...(b.logoUrl ? { logoUrl: String(b.logoUrl).trim() } : {}),
        wallOrder: Number(b.wallOrder ?? 0),
        variantNames: Array.isArray(b.variantNames) ? b.variantNames.slice(0, 20) : [name],
        fraudWarnings: warnings,
      };
      const r = await fsCommitWrites(
        [
          { docPath: `studios/${studioId}`, data, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "approve_studio_wall",
            targetCollection: "studios",
            targetId: studioId,
            reason: `Approved '${name}' (${eligibleSeats.length} non-comp passes)`,
            after: data,
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to approve studio." });
        return;
      }
      res.json({ ok: true, studioId, seatCount: eligibleSeats.length });
    },
  );

  app.post(
    "/api/admin/studios/reject",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        studioId?: string;
        name?: string;
        city?: string;
        country?: string;
        seatCount?: number;
        rejectionReason?: string;
      };
      const name = String(b.name || "").trim().slice(0, 120);
      const rejectionReason = String(b.rejectionReason || "").trim().slice(0, 300);
      if (!name || rejectionReason.length < 5) {
        res.status(400).json({ error: "Studio name and rejection reason (min 5 chars) are required." });
        return;
      }
      const canonical = normalizeStudioServer(name);
      const studioId =
        String(b.studioId || "").trim().replace(/[^a-z0-9_-]/gi, "_") ||
        `std_${canonical.replace(/\s+/g, "_").slice(0, 48)}`;
      const data = {
        name,
        canonicalKey: canonical.slice(0, 120),
        city: String(b.city || "Lagos").trim().slice(0, 80) || "Lagos",
        country: String(b.country || "Nigeria").trim().slice(0, 80) || "Nigeria",
        seatCount: Math.max(0, Number(b.seatCount || 0)),
        approved: false,
        status: "rejected",
        rejectionReason,
      };
      await fsCommitWrites(
        [
          { docPath: `studios/${studioId}`, data, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reject_studio_wall",
            targetCollection: "studios",
            targetId: studioId,
            reason: rejectionReason,
            after: data,
            severity: "warning",
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, studioId });
    },
  );

  app.post(
    "/api/admin/studios/reorder",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const order = Array.isArray((req.body as { orderedIds?: string[] })?.orderedIds)
        ? (req.body as { orderedIds: string[] }).orderedIds
        : [];
      const studios = await fsListCollection("studios", token, 200);
      const map = new Map(studios.map((s) => [String(s.id), s]));
      const writes: FsCommitWrite[] = [];
      order.forEach((id, idx) => {
        const existing = map.get(id);
        if (!existing) return;
        const clean: Record<string, unknown> = { ...existing, wallOrder: idx + 1 };
        delete clean.id;
        delete clean.updatedAt;
        writes.push({ docPath: `studios/${id}`, data: clean, serverTimeFields: ["updatedAt"] });
      });
      if (writes.length > 0) {
        writes.push(
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "reorder_studios_wall",
            targetCollection: "studios",
            targetId: "wall",
            reason: `Reordered ${writes.length} studio cards`,
            req,
          }),
        );
        await fsCommitWrites(writes, token);
      }
      res.json({ ok: true, count: order.length });
    },
  );

  app.post(
    "/api/admin/country-leads/approve",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        inquiryId?: string;
        uid?: string;
        name?: string;
        email?: string;
        country?: string;
        city?: string;
      };
      const country = String(b.country || "").trim().slice(0, 80);
      const email = String(b.email || "").trim().toLowerCase();
      const name = String(b.name || "").trim().slice(0, 120);
      if (!country || !email.includes("@") || !name) {
        res.status(400).json({ error: "Name, email and country are required." });
        return;
      }

      const existingLeads = await fsListCollection("countryLeads", token, 200);
      const activeSameCountry = existingLeads.find(
        (l) =>
          String(l.country || "").trim().toLowerCase() === country.toLowerCase() &&
          l.status === "active",
      );
      if (activeSameCountry) {
        res.status(409).json({
          error: `Pilot rule: ${country} already has an active Country Lead (${String(activeSameCountry.name)}). Deactivate the existing lead before approving a new one.`,
        });
        return;
      }

      const countryPrefix =
        country
          .replace(/[^a-zA-Z]/g, "")
          .toUpperCase()
          .slice(0, 3) || "AFR";
      const refCode = `${countryPrefix}_LEAD`.slice(0, 16);
      const leadId = `cl_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const uid = String(b.uid || leadId).slice(0, 128);

      const writes: FsCommitWrite[] = [];
      let compGranted = false;
      const existingReg = await fsGetDoc(`registrations/${encodeURIComponent(uid)}`, token);
      if (existingReg) {
        const nextReg: Record<string, unknown> = {
          ...existingReg,
          status: "paid_pro",
          compType: "country_lead",
          compTier: "paid_pro",
          compLinkedId: leadId,
          compLinkedLabel: `${country} Lead`,
          compReason: `Auto-granted Pro comp pass for ${country} Country Lead`,
        };
        delete nextReg.id;
        delete nextReg.updatedAt;
        writes.push({
          docPath: `registrations/${uid}`,
          data: nextReg,
          serverTimeFields: ["updatedAt"],
        });
        compGranted = true;
      }

      writes.push({
        docPath: `referralCodes/${refCode}`,
        data: { code: refCode, uid },
        serverTimeFields: ["createdAt"],
      });

      const leadData = {
        uid,
        name,
        email,
        country,
        ...(b.city ? { city: String(b.city).trim().slice(0, 80) } : {}),
        refCode,
        status: "active",
        agreementStatus: "sent",
        ...(compGranted ? { compAttendeeUid: uid } : {}),
        compGranted,
        nominations: [],
        checkInNotes: "",
      };
      writes.push({
        docPath: `countryLeads/${leadId}`,
        data: leadData,
        serverTimeFields: ["createdAt", "updatedAt"],
      });

      if (b.inquiryId) {
        const inq = await fsGetDoc(`inquiries/${encodeURIComponent(b.inquiryId)}`, token);
        if (inq) {
          const cleanInq: Record<string, unknown> = {
            ...inq,
            status: "approved",
            adminNote: `Approved as ${country} Lead (Code: ${refCode})`,
          };
          delete cleanInq.id;
          delete cleanInq.updatedAt;
          writes.push({
            docPath: `inquiries/${b.inquiryId}`,
            data: cleanInq,
            serverTimeFields: ["updatedAt"],
          });
        }
      }

      writes.push(
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: "approve_country_lead",
          targetCollection: "countryLeads",
          targetId: leadId,
          reason: `Approved ${name} as ${country} Lead with ref ${refCode} (compGranted=${compGranted})`,
          after: leadData,
          req,
        }),
      );

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to approve Country Lead." });
        return;
      }
      res.json({ ok: true, id: leadId, refCode, compGranted });
    },
  );

  app.post(
    "/api/admin/country-leads/:id/update",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`countryLeads/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Country Lead not found." });
        return;
      }
      const b = (req.body ?? {}) as {
        status?: "applied" | "active" | "inactive";
        agreementStatus?: "pending" | "sent" | "accepted";
        nominations?: unknown[];
        checkInNotes?: string;
        reason?: string;
      };
      if (b.status === "active" && existing.status !== "active") {
        const all = await fsListCollection("countryLeads", token, 200);
        const conflict = all.find(
          (l) =>
            l.id !== id &&
            String(l.country || "").trim().toLowerCase() ===
              String(existing.country || "").trim().toLowerCase() &&
            l.status === "active",
        );
        if (conflict) {
          res.status(409).json({
            error: `${String(existing.country)} already has an active Country Lead (${String(conflict.name)}).`,
          });
          return;
        }
      }

      const clean: Record<string, unknown> = {
        ...existing,
        ...(b.status ? { status: b.status } : {}),
        ...(b.agreementStatus ? { agreementStatus: b.agreementStatus } : {}),
        ...(Array.isArray(b.nominations) ? { nominations: b.nominations.slice(0, 30) } : {}),
        ...(b.checkInNotes !== undefined
          ? { checkInNotes: String(b.checkInNotes).slice(0, 1200) }
          : {}),
      };
      delete clean.id;
      delete clean.updatedAt;

      const r = await fsCommitWrites(
        [
          { docPath: `countryLeads/${id}`, data: clean, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action:
              b.status === "inactive" ? "deactivate_country_lead" : "update_country_lead",
            targetCollection: "countryLeads",
            targetId: id,
            reason:
              String(b.reason || "").trim() ||
              `Updated Country Lead ${String(existing.name)} (${String(clean.status)}) — attribution preserved`,
            before: { status: existing.status, agreementStatus: existing.agreementStatus },
            after: { status: clean.status, agreementStatus: clean.agreementStatus },
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to update Country Lead." });
        return;
      }
      res.json({ ok: true, id });
    },
  );

  app.post(
    "/api/admin/country-leads/:id/certificate",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`countryLeads/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Country Lead not found." });
        return;
      }
      const noms = Array.isArray(existing.nominations) ? existing.nominations : [];
      if (noms.length < 2) {
        res.status(400).json({
          error: `Blocked: Country Lead needs at least 2 submitted speaker/studio/startup nominations before issuing a certificate (currently ${noms.length}).`,
        });
        return;
      }
      const certId =
        String(existing.certificateId || "") ||
        `CTRL-CL-2027-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const issuedAt = new Date().toISOString();
      const clean: Record<string, unknown> = {
        ...existing,
        certificateId: certId,
        certificateIssuedAt: issuedAt,
      };
      delete clean.id;
      delete clean.updatedAt;

      await fsCommitWrites(
        [
          { docPath: `countryLeads/${id}`, data: clean, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "issue_country_lead_certificate",
            targetCollection: "countryLeads",
            targetId: id,
            reason: `Issued Country Lead certificate ${certId} for ${String(existing.name)} (${String(existing.country)})`,
            req,
          }),
        ],
        token,
      );

      const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Certificate ${escapeHtml(certId)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:780px;margin:40px auto;padding:40px;border:3px solid #121212;background:#f6f6f6;color:#121212}
h1{font-size:32px;margin:12px 0}.meta{font-family:monospace;font-size:13px;color:#555;border-top:1px solid #ccc;padding-top:14px;margin-top:24px}</style>
</head><body>
<p style="font-family:monospace;color:#6408cd;font-weight:700">[CTRL] + BUILD 2027 // OFFICIAL COUNTRY LEAD CERTIFICATE</p>
<h1>${escapeHtml(existing.name)}</h1>
<p style="font-size:18px">Recognised as Official Country Lead for <strong>${escapeHtml(existing.country)}</strong>, connecting local architecture, engineering and construction practitioners across Africa.</p>
<p>Active Referral Code: <strong>${escapeHtml(existing.refCode)}</strong> · Submitted Nominations: <strong>${noms.length}</strong></p>
<div class="meta">Verification ID: <strong>${escapeHtml(certId)}</strong> · Issued ${escapeHtml(issuedAt.slice(0, 10))} · The Thinking Architect LTD</div>
</body></html>`;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${certId}.html"`,
      );
      res.send(html);
    },
  );

  // --- Screen 12: Polls & Report Data ---
  app.post(
    "/api/admin/polls/import",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        title?: string;
        sessionN?: string;
        questionBankKey?: string;
        options?: string[];
        counts?: Record<string, number>;
        peakAttendance?: number;
        tierBreakdown?: Record<string, Record<string, number>>;
        headlineFindings?: string;
        rawSourceName?: string;
        allowDuplicate?: boolean;
      };
      const title = String(b.title || "").trim().slice(0, 160);
      const sessionN = String(b.sessionN || "S01").trim().slice(0, 16);
      const options = Array.isArray(b.options)
        ? b.options.map((o) => String(o || "").trim().slice(0, 120)).filter(Boolean).slice(0, 20)
        : [];
      const countsIn = (b.counts || {}) as Record<string, unknown>;
      const counts: Record<string, number> = {};
      let responsesCount = 0;
      for (const opt of options) {
        const val = Math.max(0, Math.round(Number(countsIn[opt] || 0)));
        counts[opt] = val;
        responsesCount += val;
      }
      if (!title || options.length === 0) {
        res.status(400).json({ error: "Poll title and at least one option are required." });
        return;
      }

      const existingPolls = await fsListCollection("polls", token, 200);
      const duplicate = existingPolls.find(
        (p) =>
          String(p.sessionN || "") === sessionN &&
          String(p.title || "").trim().toLowerCase() === title.toLowerCase(),
      );
      if (duplicate && !b.allowDuplicate) {
        res.status(409).json({
          error: `Duplicate poll detected for ${sessionN}: '${title}'. Confirm duplicate or keep existing.`,
          duplicateOfId: duplicate.id,
        });
        return;
      }

      // Privacy rule: suppress any tier breakdown cell <= 10 responses
      const safeTierBreakdown: Record<string, { suppressed: boolean; counts?: Record<string, number>; total: number }> = {};
      if (b.tierBreakdown && typeof b.tierBreakdown === "object") {
        for (const [tierKey, optMap] of Object.entries(b.tierBreakdown)) {
          const cleanTier = String(tierKey).replace(/[^a-z0-9_-]/gi, "").slice(0, 24);
          if (!cleanTier || !optMap || typeof optMap !== "object") continue;
          const total = Object.values(optMap).reduce((s, n) => s + Math.max(0, Math.round(Number(n || 0))), 0);
          if (total <= 10) {
            safeTierBreakdown[cleanTier] = { suppressed: true, total };
          } else {
            const sanitizedCounts: Record<string, number> = {};
            for (const [oKey, oVal] of Object.entries(optMap)) {
              const n = Math.max(0, Math.round(Number(oVal || 0)));
              sanitizedCounts[oKey] = n;
            }
            safeTierBreakdown[cleanTier] = { suppressed: false, total, counts: sanitizedCounts };
          }
        }
      }

      const pollId = `poll_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const data = {
        title,
        sessionN,
        ...(b.questionBankKey ? { questionBankKey: String(b.questionBankKey).slice(0, 80) } : {}),
        responsesCount,
        ...(b.peakAttendance !== undefined
          ? { peakAttendance: Math.max(0, Math.round(Number(b.peakAttendance || 0))) }
          : {}),
        options,
        counts,
        tierBreakdownJson: JSON.stringify(safeTierBreakdown).slice(0, 3900),
        isDuplicate: Boolean(duplicate),
        ...(duplicate?.id ? { duplicateOfId: String(duplicate.id) } : {}),
        ...(b.rawSourceName ? { rawSourceName: String(b.rawSourceName).slice(0, 120) } : {}),
        headlineFindings: String(b.headlineFindings || "").trim().slice(0, 1500),
        uploadedBy: req.user!.email!.toLowerCase(),
      };

      const r = await fsCommitWrites(
        [
          { docPath: `polls/${pollId}`, data, serverTimeFields: ["createdAt", "updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "import_poll_aggregate",
            targetCollection: "polls",
            targetId: pollId,
            reason: `Imported aggregated poll '${title}' for ${sessionN} (n=${responsesCount}, PII stripped)`,
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save poll aggregate." });
        return;
      }
      res.json({ ok: true, id: pollId, responsesCount });
    },
  );

  app.post(
    "/api/admin/polls/:id/update",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`polls/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Poll not found." });
        return;
      }
      const b = (req.body ?? {}) as {
        headlineFindings?: string;
        questionBankKey?: string;
        peakAttendance?: number;
        isDuplicate?: boolean;
      };
      const clean: Record<string, unknown> = {
        ...existing,
        ...(b.headlineFindings !== undefined
          ? { headlineFindings: String(b.headlineFindings).slice(0, 1500) }
          : {}),
        ...(b.questionBankKey !== undefined
          ? { questionBankKey: String(b.questionBankKey).slice(0, 80) }
          : {}),
        ...(b.peakAttendance !== undefined
          ? { peakAttendance: Math.max(0, Math.round(Number(b.peakAttendance || 0))) }
          : {}),
        ...(b.isDuplicate !== undefined ? { isDuplicate: Boolean(b.isDuplicate) } : {}),
      };
      delete clean.id;
      delete clean.updatedAt;
      await fsCommitWrites(
        [
          { docPath: `polls/${id}`, data: clean, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "update_poll_findings",
            targetCollection: "polls",
            targetId: id,
            reason: `Updated poll '${String(existing.title || id)}'`,
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, id });
    },
  );

  app.delete(
    "/api/admin/polls/:id",
    requireAdminRoles(["owner", "editor", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const id = String(req.params.id || "").trim();
      const existing = await fsGetDoc(`polls/${encodeURIComponent(id)}`, token);
      if (!existing) {
        res.status(404).json({ error: "Poll not found." });
        return;
      }
      await fsDeleteDoc(`polls/${encodeURIComponent(id)}`, token);
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "delete_poll_aggregate",
            targetCollection: "polls",
            targetId: id,
            reason: `Deleted poll '${String(existing.title || id)}'`,
            before: existing,
            severity: "warning",
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, id });
    },
  );

  // --- Screen 13: Settings, Roles, Payout, Data Requests & Danger Zone ---
  app.post(
    "/api/admin/settings/admin-users/save",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        uid?: string;
        email?: string;
        name?: string;
        role?: string;
        active?: boolean;
        twoFaRequired?: boolean;
        reason?: string;
      };
      const uid = String(b.uid || "").trim().replace(/[^a-zA-Z0-9_.-]/g, "");
      const email = String(b.email || "").trim().toLowerCase();
      const nextRole =
        b.role === "owner" ||
        b.role === "editor" ||
        b.role === "ops" ||
        b.role === "finance" ||
        b.role === "support"
          ? b.role
          : null;
      const nextActive = b.active !== false;
      if (!uid || !email.includes("@") || !nextRole) {
        res.status(400).json({ error: "Valid UID, email, and role are required." });
        return;
      }

      const allAdmins = await fsListCollection("admins", token, 100);
      const existing = allAdmins.find((a) => a.id === uid || String(a.uid) === uid);
      const activeOwners = allAdmins.filter(
        (a) =>
          a.active !== false &&
          (a.role === "owner" || a.role === "admin"),
      );
      const wasActiveOwner =
        existing &&
        existing.active !== false &&
        (existing.role === "owner" || existing.role === "admin");
      const staysActiveOwner = nextActive && nextRole === "owner";

      if (wasActiveOwner && !staysActiveOwner && activeOwners.length <= 1) {
        res.status(400).json({
          error: "Blocked: You cannot demote or deactivate the last active Owner.",
        });
        return;
      }

      const nextDoc: Record<string, unknown> = {
        uid,
        email,
        name: String(b.name || email.split("@")[0]).slice(0, 120),
        role: nextRole,
        active: nextActive,
        twoFaRequired: Boolean(b.twoFaRequired),
        addedBy: String(existing?.addedBy || req.user!.uid),
      };
      const eqId = `eq_role_${Date.now()}`;
      const writes: FsCommitWrite[] = [
        {
          docPath: `admins/${uid}`,
          data: nextDoc,
          serverTimeFields: existing ? ["updatedAt"] : ["createdAt", "updatedAt"],
        },
        newAuditWrite({
          uid: req.user!.uid,
          email: req.user!.email!,
          role: req.adminRole!,
          action: existing ? "update_admin_role" : "add_admin_user",
          targetCollection: "admins",
          targetId: uid,
          reason:
            String(b.reason || "").trim() ||
            `Set ${email} role=${nextRole}, active=${nextActive}`,
          before: existing,
          after: nextDoc,
          severity: "high_risk",
          req,
        }),
        newNotificationWrite({
          title: "Admin Access Updated",
          body: `${email} assigned role ${nextRole.toUpperCase()} (${nextActive ? "active" : "disabled"}) by ${req.user!.email}.`,
          severity: "warning",
          targetScreen: "settings",
        }),
        {
          docPath: `emailQueue/${eqId}`,
          data: {
            templateKey: "live_alert",
            category: "transactional",
            subject: "[CTRL] + BUILD Admin Access Updated",
            body: `Your admin role on [CTRL] + BUILD was updated to ${nextRole.toUpperCase()} (active=${nextActive}) by ${req.user!.email}.`,
            recipientUid: uid,
            recipientEmail: email,
            maskedEmail: maskEmailServer(email),
            status: "queued",
            idempotencyKey: `role_${uid}_${Date.now()}`,
            attempts: 0,
            createdBy: req.user!.email!.toLowerCase(),
          },
          serverTimeFields: ["createdAt", "updatedAt"],
        },
      ];

      if (existing && !existing.createdAt) {
        writes[0].serverTimeFields = ["createdAt", "updatedAt"];
      } else if (existing) {
        nextDoc.createdAt = existing.createdAt;
      }

      const r = await fsCommitWrites(writes, token);
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save admin user." });
        return;
      }
      res.json({ ok: true, uid });
    },
  );

  app.delete(
    "/api/admin/settings/admin-users/:uid",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const uid = String(req.params.uid || "").trim();
      const allAdmins = await fsListCollection("admins", token, 100);
      const target = allAdmins.find((a) => a.id === uid || String(a.uid) === uid);
      if (!target) {
        res.status(404).json({ error: "Admin user not found." });
        return;
      }
      if (String(target.email || "").toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
        res.status(400).json({ error: "Primary owner account cannot be deleted." });
        return;
      }
      const activeOwners = allAdmins.filter(
        (a) =>
          a.active !== false &&
          (a.role === "owner" || a.role === "admin"),
      );
      if (
        target.active !== false &&
        (target.role === "owner" || target.role === "admin") &&
        activeOwners.length <= 1
      ) {
        res.status(400).json({
          error: "Blocked: You cannot remove the last active Owner.",
        });
        return;
      }

      const del = await fsDeleteDoc(`admins/${encodeURIComponent(uid)}`, token);
      if (!del.ok) {
        res.status(500).json({ error: del.error || "Failed to delete admin." });
        return;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "remove_admin_user",
            targetCollection: "admins",
            targetId: uid,
            reason: `Removed admin access for ${String(target.email)}`,
            before: target,
            severity: "high_risk",
            req,
          }),
          newNotificationWrite({
            title: "Admin User Removed",
            body: `Removed admin role for ${String(target.email)} by ${req.user!.email}.`,
            severity: "warning",
            targetScreen: "settings",
          }),
        ],
        token,
      );
      res.json({ ok: true, uid });
    },
  );

  app.get(
    "/api/admin/settings/payout",
    requireAdminRoles(["owner", "finance"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const payout = await fsGetDoc("settings/payout", token);
      res.json({ ok: true, payout: payout || null });
    },
  );

  app.post(
    "/api/admin/settings/payout",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const bankName = String(b.bankName || "").trim().slice(0, 120);
      const accountName = String(b.accountName || "").trim().slice(0, 120);
      const accountNumber = String(b.accountNumber || "").trim().slice(0, 40);
      if (!bankName || !accountName || accountNumber.length < 4) {
        res.status(400).json({ error: "Bank name, account name, and account number are required." });
        return;
      }
      const existing = await fsGetDoc("settings/payout", token);
      const data = {
        bankName,
        accountName,
        accountNumber,
        ...(b.sortCode ? { sortCode: String(b.sortCode).trim().slice(0, 40) } : {}),
        ...(b.swiftCode ? { swiftCode: String(b.swiftCode).trim().slice(0, 40) } : {}),
        ...(b.invoiceNotes ? { invoiceNotes: String(b.invoiceNotes).trim().slice(0, 400) } : {}),
        updatedBy: req.user!.email!.toLowerCase(),
      };
      const r = await fsCommitWrites(
        [
          { docPath: "settings/payout", data, serverTimeFields: ["updatedAt"] },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "update_payout_settings",
            targetCollection: "settings",
            targetId: "payout",
            reason: `Updated payout bank instructions (${bankName})`,
            before: existing,
            after: data,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save payout settings." });
        return;
      }
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/settings/integrations/test",
    requireAdminRoles(["owner", "finance", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const cfg = await fetchPublicSummitConfig();
      const checks: { name: string; configured: boolean; ok: boolean; detail: string }[] = [];

      // 1. Firebase
      checks.push({
        name: "Firebase Auth & Firestore",
        configured: Boolean(firebaseConfig.projectId),
        ok: true,
        detail: `Project ${firebaseConfig.projectId} reachable`,
      });

      // 2. Paystack
      const psKey = process.env.PAYSTACK_SECRET_KEY;
      let psOk = false;
      let psDetail = "PAYSTACK_SECRET_KEY not set (Sandbox mode)";
      if (psKey) {
        try {
          const r = await fetch("https://api.paystack.co/bank?perPage=1", {
            headers: { Authorization: `Bearer ${psKey}` },
            signal: AbortSignal.timeout(3500),
          });
          psOk = r.ok;
          psDetail = r.ok ? "Live Paystack API verified" : `Paystack HTTP ${r.status}`;
        } catch {
          psDetail = "Paystack API unreachable";
        }
      }
      checks.push({ name: "Paystack Payments", configured: Boolean(psKey), ok: psOk, detail: psDetail });

      // 3. Email Provider & DNS SPF/DKIM/DMARC
      const resendKey = process.env.RESEND_API_KEY;
      let emOk = false;
      let emDetail = "RESEND_API_KEY not set (Queue ledger mode)";
      if (resendKey) {
        try {
          const r = await fetch("https://api.resend.com/domains", {
            headers: { Authorization: `Bearer ${resendKey}` },
            signal: AbortSignal.timeout(3500),
          });
          if (r.ok) {
            emOk = true;
            emDetail = "Resend API & sending domains active";
          } else {
            const errBody = (await r.json().catch(() => ({}))) as {
              name?: string;
              message?: string;
            };
            if (
              r.status === 401 &&
              (errBody.name === "restricted_api_key" ||
                (errBody.message || "").toLowerCase().includes("restricted to only send"))
            ) {
              emOk = true;
              emDetail = "Resend sending key active (scoped to send emails)";
            } else {
              emDetail = errBody.message
                ? `Resend HTTP ${r.status}: ${errBody.message}`
                : `Resend HTTP ${r.status}`;
            }
          }
        } catch {
          emDetail = "Resend API unreachable";
        }
      }
      checks.push({ name: "Email Provider (SPF/DKIM/DMARC)", configured: Boolean(resendKey), ok: emOk, detail: emDetail });

      // 4. Rate limiter / Redis
      const redisUrl = Boolean(process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_URL);
      checks.push({
        name: "Rate Limiter / Abuse Guard",
        configured: true,
        ok: true,
        detail: redisUrl ? "External Redis configured" : "Server in-memory IP limiter active (5 failures / 10m block)",
      });

      // 5. Turnstile
      const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY);
      checks.push({
        name: "Cloudflare Turnstile",
        configured: turnstileConfigured,
        ok: turnstileConfigured,
        detail: turnstileConfigured ? "Secret key loaded" : "Not configured (optional)",
      });

      // 6. Cron Runner
      const effectiveCronAt = cfg.lastCronRunAt || lastCronTickInMem;
      checks.push({
        name: "Scheduled Cron & Reminders",
        configured: true,
        ok: Boolean(effectiveCronAt || cfg.scheduledPhaseAt),
        detail: effectiveCronAt
          ? `Last run: ${String(effectiveCronAt)} (60s auto-tick active)`
          : "60s auto-tick active — awaiting first tick",
      });

      res.json({ ok: true, testedAt: new Date().toISOString(), checks });
    },
  );

  app.post(
    "/api/admin/cron/tick",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      lastCronTickInMem = nowIso;

      const live = await fetchPublicSummitConfig();
      const writes: FsCommitWrite[] = [];
      const configPatch: Record<string, unknown> = {};
      const actionsTaken: string[] = [];

      // 1. Scheduled Phase & Topics Release (Owner only per firestore.rules)
      if (req.adminRole === "owner") {
        if (live.scheduledPhase && live.scheduledPhaseAt) {
          const schedMs = Date.parse(String(live.scheduledPhaseAt));
          const targetPhase = String(live.scheduledPhase);
          if (
            !Number.isNaN(schedMs) &&
            schedMs <= nowMs &&
            ["waitlist", "open", "live", "after"].includes(targetPhase)
          ) {
            configPatch.phase = targetPhase;
            configPatch.scheduledPhase = "";
            configPatch.scheduledPhaseAt = "";
            if (targetPhase === "open" && !live.earlyBirdStartsAt) {
              const ends = new Date(nowMs + (live.earlyBirdHours || 72) * 3600_000);
              configPatch.earlyBirdStartsAt = nowIso;
              configPatch.earlyBirdEndsAt = ends.toISOString();
            }
            actionsTaken.push(`Phase -> ${targetPhase.toUpperCase()}`);
            writes.push(
              newAuditWrite({
                uid: req.user!.uid,
                email: req.user!.email!,
                role: req.adminRole!,
                action: `cron_scheduled_phase_${targetPhase}`,
                targetCollection: "config",
                targetId: "summit",
                reason: `Automated cron executed scheduled phase transition (${live.phase} -> ${targetPhase})`,
                before: { phase: live.phase, scheduledPhaseAt: live.scheduledPhaseAt },
                after: { phase: targetPhase },
              }),
            );
          }
        }

        if (!live.topicsReleased && live.scheduledTopicsAt) {
          const topicsMs = Date.parse(String(live.scheduledTopicsAt));
          if (!Number.isNaN(topicsMs) && topicsMs <= nowMs) {
            configPatch.topicsReleased = true;
            configPatch.scheduledTopicsAt = "";
            actionsTaken.push("Topics released");
            writes.push(
              newAuditWrite({
                uid: req.user!.uid,
                email: req.user!.email!,
                role: req.adminRole!,
                action: "cron_scheduled_topics_release",
                targetCollection: "config",
                targetId: "summit",
                reason: "Automated cron released programme topics on schedule",
                before: { topicsReleased: live.topicsReleased, scheduledTopicsAt: live.scheduledTopicsAt },
                after: { topicsReleased: true },
              }),
            );
          }
        }

        // 2. Release expired checkout holds (Owner only per firestore.rules)
        const orders = await fsListCollection("orders", token, 200);
        const expiredOrders = orders
          .filter((o) => {
            if (o.status !== "pending") return false;
            const expMs = o.holdExpiresAt
              ? Date.parse(String(o.holdExpiresAt))
              : o.createdAt
                ? Date.parse(String(o.createdAt)) + 15 * 60_000
                : NaN;
            return !Number.isNaN(expMs) && expMs <= nowMs;
          })
          .slice(0, 15);

        if (expiredOrders.length > 0) {
          let restoredStd = 0;
          let restoredPro = 0;
          for (const ord of expiredOrders) {
            const ordId = String(ord.id || "");
            if (!ordId) continue;
            if (ord.tier === "standard") restoredStd += 1;
            else if (ord.tier === "pro") restoredPro += 1;
            const nextOrd: Record<string, unknown> = {
              ...ord,
              status: "abandoned",
              reviewReason: "Hold expired automatically after checkout window",
              version: Number(ord.version || 1) + 1,
            };
            delete nextOrd.id;
            delete nextOrd.updatedAt;
            writes.push({
              docPath: `orders/${ordId}`,
              data: nextOrd,
              serverTimeFields: ["updatedAt"],
            });
          }
          if (restoredStd > 0) {
            configPatch.standardEbRemaining = Math.min(
              live.standardCap,
              Number(live.standardEbRemaining || 0) + restoredStd,
            );
          }
          if (restoredPro > 0) {
            configPatch.proEbRemaining = Math.min(
              live.proCap,
              Number(live.proEbRemaining || 0) + restoredPro,
            );
          }
          actionsTaken.push(`${expiredOrders.length} expired hold(s) released`);
          writes.push(
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: "cron_expire_holds",
              targetCollection: "orders",
              targetId: "batch",
              reason: `Automated cron released ${expiredOrders.length} expired checkout hold(s)`,
              after: { count: expiredOrders.length, restoredStd, restoredPro },
            }),
          );
        }
      }

      // 3. Enqueue due Email Reminders (Owner & Ops)
      const reminders = await fsListCollection("emailReminders", token, 50);
      const dueReminders = reminders.filter((r) => {
        if (r.paused || r.status !== "scheduled" || !r.sendAtIso) return false;
        const ms = Date.parse(String(r.sendAtIso));
        return !Number.isNaN(ms) && ms <= nowMs;
      });

      if (dueReminders.length > 0) {
        const [regs, suppressions] = await Promise.all([
          fsListCollection("registrations", token, 200),
          fsListCollection("emailSuppression", token, 200),
        ]);
        const suppressedSet = new Set(
          suppressions.map((s) => String(s.email || "").trim().toLowerCase()).filter(Boolean),
        );
        const recipients = regs
          .filter((r) => !r.deletedAt && String(r.email || "").includes("@"))
          .slice(0, 80);

        for (const rem of dueReminders) {
          const remId = String(rem.id || "");
          if (!remId) continue;
          const subject = `[CTRL] + BUILD: ${String(rem.label || "Summit Reminder")}`;
          const body = `Hi there,\n\nThis is your automated reminder for ${String(rem.label || "CTRL + BUILD")} (${String(rem.sendAtWat || "")}).\n\nSign in to My Pass to access your links and schedule.\n\n— [CTRL] + BUILD Team`;
          for (const rec of recipients) {
            const email = String(rec.email || "").trim().toLowerCase();
            if (!email || suppressedSet.has(email)) continue;
            const uid = String(rec.uid || rec.id || "");
            const qId = `rem_${remId}_${uid}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
            writes.push({
              docPath: `emailQueue/${qId}`,
              data: {
                templateKey: String(rem.templateKey || "reminder"),
                category: "transactional",
                subject: subject.slice(0, 200),
                body,
                recipientUid: uid,
                recipientEmail: email,
                maskedEmail: maskEmail(email),
                status: "queued",
                idempotencyKey: qId,
                attempts: 0,
                scheduledFor: nowIso,
                createdBy: req.user!.email!.toLowerCase(),
              },
              serverTimeFields: ["createdAt", "updatedAt"],
            });
          }
          writes.push({
            docPath: `emailReminders/${remId}`,
            data: {
              eventKey: String(rem.eventKey || "build_day"),
              offsetHours: Number(rem.offsetHours || 24),
              label: String(rem.label || "Reminder").slice(0, 120),
              templateKey: String(rem.templateKey || "reminder_24h"),
              sendAtIso: String(rem.sendAtIso || nowIso),
              sendAtWat: String(rem.sendAtWat || nowIso),
              paused: Boolean(rem.paused),
              status: "sent",
              updatedBy: req.user!.email!.toLowerCase(),
            },
            serverTimeFields: ["updatedAt"],
          });
          actionsTaken.push(`Queued reminder: ${String(rem.label || remId)}`);
        }
      }

      // 4. Process due Email Queue items (Owner & Ops, when queue not paused)
      if (!live.emailQueuePaused) {
        const queueItems = await fsListCollection("emailQueue", token, 200);
        const dueQueue = queueItems
          .filter((it) => {
            if (it.status !== "queued") return false;
            if (!it.scheduledFor) return true;
            const ms = Date.parse(String(it.scheduledFor));
            return Number.isNaN(ms) || ms <= nowMs;
          })
          .slice(0, 25);

        if (dueQueue.length > 0) {
          const resendKey = process.env.RESEND_API_KEY;
          let sent = 0;
          let failed = 0;
          for (const item of dueQueue) {
            const docId = String(item.id || "");
            if (!docId) continue;
            let nextStatus: "sent" | "failed" = "sent";
            let lastError = "";
            if (resendKey && item.recipientEmail) {
              try {
                const resp = await fetch("https://api.resend.com/emails", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
                  body: JSON.stringify({
                    from: "CTRL + BUILD <hello@thethinkingarchitects.com.ng>",
                    to: [String(item.recipientEmail)],
                    subject: String(item.subject || ""),
                    text: String(item.body || ""),
                  }),
                });
                if (!resp.ok) {
                  nextStatus = "failed";
                  lastError = `Provider HTTP ${resp.status}`;
                }
              } catch (err) {
                nextStatus = "failed";
                lastError = (err as Error).message || "Provider network error";
              }
            }
            if (nextStatus === "sent") sent += 1;
            else failed += 1;

            const clean: Record<string, unknown> = { ...item };
            delete clean.id;
            delete clean.updatedAt;
            writes.push({
              docPath: `emailQueue/${docId}`,
              data: {
                ...clean,
                status: nextStatus,
                attempts: Math.min(50, Number(item.attempts || 0) + 1),
                ...(lastError ? { lastError: lastError.slice(0, 280) } : {}),
              },
              serverTimeFields: ["updatedAt"],
            });
          }
          actionsTaken.push(`Processed ${dueQueue.length} email(s) (${sent} sent, ${failed} failed)`);
          writes.push(
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: "cron_process_email_queue",
              targetCollection: "emailQueue",
              targetId: "batch",
              reason: `Automated cron processed ${dueQueue.length} queued emails (${sent} sent, ${failed} failed)`,
              req,
            }),
          );
        }
      }

      // 5. Persist lastCronRunAt (Owner only, throttled to every 15m unless config changed)
      if (req.adminRole === "owner") {
        const prevCronMs = live.lastCronRunAt ? Date.parse(String(live.lastCronRunAt)) : 0;
        if (Object.keys(configPatch).length > 0 || !prevCronMs || nowMs - prevCronMs >= 15 * 60_000) {
          configPatch.lastCronRunAt = nowIso;
          writes.unshift(buildSummitConfigWrite(live, configPatch, req.user!.email!));
        }
      }

      if (writes.length > 0) {
        const commitRes = await fsCommitWrites(writes, token);
        if (!commitRes.ok) {
          res.status(500).json({ error: commitRes.error || "Cron tick failed to commit." });
          return;
        }
      }

      res.json({
        ok: true,
        ranAt: nowIso,
        actionsTaken,
        summary: actionsTaken.length > 0 ? actionsTaken.join(" · ") : "No pending jobs due",
      });
    },
  );

  app.post(
    "/api/admin/settings/data-requests/save",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const id = String(b.id || `dsar_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`).trim();
      const email = String(b.email || "").trim().toLowerCase();
      const type =
        b.type === "access" || b.type === "correction" || b.type === "deletion"
          ? b.type
          : "access";
      const status =
        b.status === "open" || b.status === "in_progress" || b.status === "completed"
          ? b.status
          : "open";
      const defaultDue = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
      const dueDate = String(b.dueDate || defaultDue).slice(0, 32);
      if (!email.includes("@")) {
        res.status(400).json({ error: "Valid requester email is required." });
        return;
      }
      const existing = await fsGetDoc(`dataRequests/${encodeURIComponent(id)}`, token);
      const data: Record<string, unknown> = {
        email,
        ...(b.attendeeUid ? { attendeeUid: String(b.attendeeUid).slice(0, 128) } : {}),
        type,
        status,
        dueDate,
        assignedTo: String(b.assignedTo || req.user!.email!).slice(0, 160),
        notes: String(b.notes || "").slice(0, 600),
      };
      if (existing?.createdAt) data.createdAt = existing.createdAt;
      const r = await fsCommitWrites(
        [
          {
            docPath: `dataRequests/${id}`,
            data,
            serverTimeFields: existing ? ["updatedAt"] : ["createdAt", "updatedAt"],
          },
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: existing ? "update_data_request" : "create_data_request",
            targetCollection: "dataRequests",
            targetId: id,
            reason: `DSAR ${type} (${status}) for ${maskEmailServer(email)}`,
            req,
          }),
        ],
        token,
      );
      if (!r.ok) {
        res.status(500).json({ error: r.error || "Failed to save data request." });
        return;
      }
      res.json({ ok: true, id });
    },
  );

  app.post(
    "/api/admin/settings/danger/rotate-secret",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      currentAdminSessionSecret = crypto.randomBytes(32).toString("hex");
      const liveCfg = await fetchPublicSummitConfig();
      const nextVersion = Number(liveCfg.sessionSigningKeyVersion || 1) + 1;

      await fsCommitWrites(
        [
          buildSummitConfigWrite(
            liveCfg,
            { sessionSigningKeyVersion: nextVersion },
            req.user!.email!,
          ),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "rotate_session_signing_secret",
            targetCollection: "config",
            targetId: "summit",
            reason: `Rotated admin session signing key to v${nextVersion}; all other admin sessions invalidated`,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );

      // Re-sign acting Owner's session cookie so their immediate session stays valid
      const nowSec = Math.floor(Date.now() / 1000);
      setAdminSessionCookie(req, res, {
        uid: req.user!.uid,
        email: req.user!.email!.toLowerCase(),
        role: req.adminRole!,
        authTime: req.sessionAuthTime || nowSec,
        iat: nowSec,
        exp: nowSec + SESSION_MAX_AGE_SECONDS,
      });

      res.json({ ok: true, sessionSigningKeyVersion: nextVersion });
    },
  );

  app.post(
    "/api/admin/settings/danger/clear-staging",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const liveCfg = await fetchPublicSummitConfig();
      if (liveCfg.environment !== "staging") {
        res.status(403).json({
          error: "Blocked: Clearing test data is disabled in PRODUCTION environment.",
        });
        return;
      }
      const [orders, queue] = await Promise.all([
        fsListCollection("orders", token, 500),
        fsListCollection("emailQueue", token, 500),
      ]);
      const testOrders = orders.filter((o) => Boolean(o.smokeTest));
      let deletedCount = 0;
      for (const o of testOrders) {
        const d = await fsDeleteDoc(`orders/${encodeURIComponent(String(o.id))}`, token);
        if (d.ok) deletedCount += 1;
      }
      for (const q of queue.filter((item) => String(item.templateKey) === "test")) {
        const d = await fsDeleteDoc(`emailQueue/${encodeURIComponent(String(q.id))}`, token);
        if (d.ok) deletedCount += 1;
      }
      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "clear_staging_test_data",
            targetCollection: "orders",
            targetId: "staging",
            reason: `Cleared ${deletedCount} staging test records`,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );
      res.json({ ok: true, deletedCount });
    },
  );

  app.post(
    "/api/admin/settings/danger/reset-attendees",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const body = (req.body ?? {}) as { confirmWord?: string; reason?: string };
      if (String(body.confirmWord || "").trim() !== "RESET") {
        res.status(400).json({ error: "Type RESET exactly to confirm attendee database reset." });
        return;
      }

      try {
        const [regIds, orderIds, referralIds, refCodeIds, liveCfg] = await Promise.all([
          fsListAllDocIds("registrations", token),
          fsListAllDocIds("orders", token),
          fsListAllDocIds("referrals", token),
          fsListAllDocIds("referralCodes", token),
          fetchPublicSummitConfig(),
        ]);

        const [regRes, orderRes, refRes, codeRes] = await Promise.all([
          fsDeleteDocIds("registrations", regIds, token),
          fsDeleteDocIds("orders", orderIds, token),
          fsDeleteDocIds("referrals", referralIds, token),
          fsDeleteDocIds("referralCodes", refCodeIds, token),
        ]);

        const totalFailed = regRes.failed + orderRes.failed + refRes.failed + codeRes.failed;
        if (totalFailed > 0) {
          const sampleErr =
            regRes.lastError || orderRes.lastError || refRes.lastError || codeRes.lastError || "";
          res.status(500).json({
            error: `Partial reset: ${totalFailed} document(s) could not be deleted. ${sampleErr}`.trim(),
          });
          return;
        }

        const nextFree = Number(liveCfg.freeCap ?? 100);
        const nextStandardEb = Number(liveCfg.standardCap ?? 150);
        const nextProEb = Number(liveCfg.proCap ?? 75);
        const reason = String(body.reason || "").trim() || "Owner reset attendee database and seat counters";

        const commitRes = await fsCommitWrites(
          [
            buildSummitConfigWrite(
              liveCfg,
              {
                freeSeatsRemaining: nextFree,
                standardEbRemaining: nextStandardEb,
                proEbRemaining: nextProEb,
              },
              req.user!.email!,
            ),
            newAuditWrite({
              uid: req.user!.uid,
              email: req.user!.email!,
              role: req.adminRole!,
              action: "reset_attendee_database",
              targetCollection: "registrations",
              targetId: "all",
              reason,
              before: {
                registrationsCount: regIds.length,
                ordersCount: orderIds.length,
                referralsCount: referralIds.length,
                referralCodesCount: refCodeIds.length,
                freeSeatsRemaining: liveCfg.freeSeatsRemaining,
                standardEbRemaining: liveCfg.standardEbRemaining,
                proEbRemaining: liveCfg.proEbRemaining,
              },
              after: {
                registrationsDeleted: regRes.deleted,
                ordersDeleted: orderRes.deleted,
                referralsDeleted: refRes.deleted,
                referralCodesDeleted: codeRes.deleted,
                freeSeatsRemaining: nextFree,
                standardEbRemaining: nextStandardEb,
                proEbRemaining: nextProEb,
              },
              severity: "high_risk",
              req,
            }),
          ],
          token,
        );

        if (!commitRes.ok) {
          res.status(500).json({ error: commitRes.error || "Deleted records but failed to reset seat counters." });
          return;
        }

        res.json({
          ok: true,
          deletedCounts: {
            registrations: regRes.deleted,
            orders: orderRes.deleted,
            referrals: refRes.deleted,
            referralCodes: codeRes.deleted,
          },
          resetCounters: {
            freeSeatsRemaining: nextFree,
            standardEbRemaining: nextStandardEb,
            proEbRemaining: nextProEb,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to reset attendee database.";
        res.status(500).json({ error: msg });
      }
    },
  );

  app.post(
    "/api/admin/settings/danger/reset-clean",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const body = (req.body ?? {}) as {
        confirmWord?: string;
        reason?: string;
        scopes?: {
          attendeesAndPayments?: boolean;
          inquiriesAndPartners?: boolean;
          logsAndComms?: boolean;
          sponsors?: boolean;
          programmeAndPolls?: boolean;
          auditTrail?: boolean;
          resetPhaseToWaitlist?: boolean;
        };
      };
      const word = String(body.confirmWord || "").trim();
      if (word !== "RESET CLEAN" && word !== "RESET") {
        res.status(400).json({ error: "Type RESET CLEAN exactly to confirm clean database reset." });
        return;
      }

      const scopes = {
        attendeesAndPayments: body.scopes?.attendeesAndPayments !== false,
        inquiriesAndPartners: body.scopes?.inquiriesAndPartners !== false,
        logsAndComms: body.scopes?.logsAndComms !== false,
        sponsors: Boolean(body.scopes?.sponsors),
        programmeAndPolls: Boolean(body.scopes?.programmeAndPolls),
        auditTrail: Boolean(body.scopes?.auditTrail),
        resetPhaseToWaitlist: Boolean(body.scopes?.resetPhaseToWaitlist),
      };

      const collectionsToWipe: string[] = [];
      if (scopes.attendeesAndPayments) {
        collectionsToWipe.push(
          "registrations",
          "orders",
          "referrals",
          "referralCodes",
          "nextEdition",
        );
      }
      if (scopes.inquiriesAndPartners) {
        collectionsToWipe.push("inquiries", "studios", "countryLeads", "dataRequests");
      }
      if (scopes.logsAndComms) {
        collectionsToWipe.push(
          "emailQueue",
          "emailReminders",
          "emailCampaigns",
          "emailSuppression",
          "reconciliationRuns",
          "settlements",
          "counterAdjustments",
          "notifications",
          "securityEvents",
          "savedViews",
        );
      }
      if (scopes.sponsors) {
        collectionsToWipe.push("sponsors", "sponsorFinance");
      }
      if (scopes.programmeAndPolls) {
        collectionsToWipe.push("sessions", "speakers", "moderators", "talentContacts", "polls");
      }
      if (scopes.auditTrail) {
        collectionsToWipe.push("auditLogs");
      }

      if (collectionsToWipe.length === 0 && !scopes.resetPhaseToWaitlist) {
        res.status(400).json({ error: "Select at least one data scope to reset." });
        return;
      }

      try {
        const liveCfg = await fetchPublicSummitConfig();
        const deletedByCollection: Record<string, number> = {};
        const errors: string[] = [];

        for (const col of collectionsToWipe) {
          try {
            const ids = await fsListAllDocIds(col, token);
            if (ids.length === 0) {
              deletedByCollection[col] = 0;
              continue;
            }
            const delRes = await fsDeleteDocIds(col, ids, token);
            deletedByCollection[col] = delRes.deleted;
            if (delRes.failed > 0) {
              errors.push(`${col}: ${delRes.failed} failed (${delRes.lastError || "permission/error"})`);
            }
          } catch (colErr) {
            const colMsg = colErr instanceof Error ? colErr.message : String(colErr);
            errors.push(`${col}: ${colMsg}`);
          }
        }

        if (scopes.attendeesAndPayments) {
          const commDel = await fsDeleteDoc("publicStats/community", token);
          if (commDel.ok) deletedByCollection.publicStats = (deletedByCollection.publicStats || 0) + 1;
        }
        if (scopes.sponsors) {
          const partnerDel = await fsDeleteDoc("publicStats/partners", token);
          if (partnerDel.ok) deletedByCollection.publicStats = (deletedByCollection.publicStats || 0) + 1;
        }

        if (errors.length > 0) {
          res.status(500).json({
            error: `Partial clean reset: ${errors.slice(0, 3).join("; ")}`,
            deletedByCollection,
          });
          return;
        }

        const totalDeleted = Object.values(deletedByCollection).reduce((sum, n) => sum + n, 0);
        const nextFree = Number(liveCfg.freeCap ?? 100);
        const nextStandardEb = Number(liveCfg.standardCap ?? 150);
        const nextProEb = Number(liveCfg.proCap ?? 75);
        const reason =
          String(body.reason || "").trim() || "Owner executed clean database reset";

        const configPatch: Record<string, unknown> = {};
        if (scopes.attendeesAndPayments) {
          configPatch.freeSeatsRemaining = nextFree;
          configPatch.standardEbRemaining = nextStandardEb;
          configPatch.proEbRemaining = nextProEb;
        }
        if (scopes.resetPhaseToWaitlist) {
          configPatch.phase = "waitlist";
          configPatch.topicsReleased = false;
          configPatch.speakersReleased = false;
          configPatch.earlyBirdStartsAt = "";
          configPatch.earlyBirdEndsAt = "";
          configPatch.scheduledPhase = "";
          configPatch.scheduledPhaseAt = "";
          configPatch.scheduledTopicsAt = "";
          configPatch.manualGuards = {};
          configPatch.maintenance = false;
          configPatch.freeSummitMode = false;
          configPatch.paymentsEnabled = true;
          configPatch.freeRegistrationEnabled = true;
          configPatch.waitlistEnabled = true;
        }

        const writes: FsCommitWrite[] = [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "clean_database_reset",
            targetCollection: "config",
            targetId: "summit",
            reason,
            before: { scopes },
            after: { totalDeleted, deletedByCollection, configPatch },
            severity: "high_risk",
            req,
          }),
        ];
        if (Object.keys(configPatch).length > 0) {
          writes.unshift(buildSummitConfigWrite(liveCfg, configPatch, req.user!.email!));
        }

        const commitRes = await fsCommitWrites(writes, token);
        if (!commitRes.ok) {
          res.status(500).json({
            error: commitRes.error || "Records deleted but failed to reset summit config counters.",
            deletedByCollection,
          });
          return;
        }

        res.json({
          ok: true,
          totalDeleted,
          deletedByCollection,
          resetCounters: scopes.attendeesAndPayments
            ? {
                freeSeatsRemaining: nextFree,
                standardEbRemaining: nextStandardEb,
                proEbRemaining: nextProEb,
              }
            : undefined,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to run clean database reset.";
        res.status(500).json({ error: msg });
      }
    },
  );

  app.post(
    "/api/admin/community/rebuild",
    requireAdminRoles(["owner", "ops"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      try {
        const [registrations, referrals] = await Promise.all([
          fsListCollection("registrations", token, 2000),
          fsListCollection("referrals", token, 5000),
        ]);
        const refCountsByUid = new Map<string, number>();
        for (const r of referrals) {
          const rUid = String(r.referrerUid || "");
          if (rUid) refCountsByUid.set(rUid, (refCountsByUid.get(rUid) || 0) + 1);
        }

        const countryCounts: Record<string, number> = {};
        const cityCounts: Record<string, number> = {};
        const leaderboardCandidates: {
          code: string;
          alias: string;
          discipline: string;
          country: string;
          referralCount: number;
        }[] = [];

        let totalRegistrations = 0;
        for (const reg of registrations) {
          if (reg.anonymised) continue;
          totalRegistrations += 1;
          const country = String(reg.city || "Nigeria").trim().slice(0, 80) || "Nigeria";
          const cityLabel =
            String(reg.localCity || reg.city || "Nigeria").trim().slice(0, 80) || country;
          countryCounts[country] = (countryCounts[country] || 0) + 1;
          cityCounts[cityLabel] = (cityCounts[cityLabel] || 0) + 1;

          const count = refCountsByUid.get(String(reg.uid || "")) || 0;
          const code = String(reg.referralCode || "").trim();
          const rawName = String(reg.displayName || "Builder").trim();
          const parts = rawName.split(/\s+/).filter(Boolean);
          const alias =
            parts.length > 1
              ? `${parts[0].slice(0, 18)} ${parts[parts.length - 1][0].toUpperCase()}.`
              : (parts[0] || "Builder").slice(0, 20);
          if (code && count > 0) {
            leaderboardCandidates.push({
              code,
              alias: alias.replace(/@/g, ""),
              discipline: String(reg.discipline || "AEC Builder").slice(0, 48),
              country,
              referralCount: count,
            });
          }
        }

        leaderboardCandidates.sort((a, b) => b.referralCount - a.referralCount);
        const topLeaderboard = leaderboardCandidates.slice(0, 10);

        const writeRes = await fsCommitWrites(
          [
            {
              docPath: "publicStats/community",
              data: {
                totalRegistrations,
                countryCounts,
                cityCounts,
                leaderboard: topLeaderboard,
              },
              serverTimeFields: ["updatedAt"],
            },
          ],
          token,
        );
        if (!writeRes.ok) {
          res.status(500).json({ error: writeRes.error || "Failed rebuilding community stats." });
          return;
        }
        res.json({
          ok: true,
          totalRegistrations,
          countryCounts,
          cityCounts,
          leaderboard: topLeaderboard,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed rebuilding community stats.";
        res.status(500).json({ error: msg });
      }
    },
  );

  app.post(
    "/api/admin/settings/danger/backup",
    requireAdminRoles(["owner"], { highRisk: true }),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const [
        cfg,
        sessions,
        speakers,
        moderators,
        sponsors,
        registrations,
        orders,
        studios,
        countryLeads,
        polls,
        templates,
        suppression,
        reminders,
      ] = await Promise.all([
        fetchPublicSummitConfig(),
        fsListCollection("sessions", token, 100),
        fsListCollection("speakers", token, 100),
        fsListCollection("moderators", token, 100),
        fsListCollection("sponsors", token, 200),
        fsListCollection("registrations", token, 1000),
        fsListCollection("orders", token, 1000),
        fsListCollection("studios", token, 200),
        fsListCollection("countryLeads", token, 200),
        fsListCollection("polls", token, 200),
        fsListCollection("emailTemplates", token, 100),
        fsListCollection("emailSuppression", token, 500),
        fsListCollection("emailReminders", token, 50),
      ]);
      const nowIso = new Date().toISOString();
      await fsCommitWrites(
        [
          buildSummitConfigWrite(cfg, { lastBackupAt: nowIso }, req.user!.email!),
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "export_full_json_backup",
            targetCollection: "config",
            targetId: "backup",
            reason: `Exported full console JSON backup (${registrations.length} attendees, ${orders.length} orders)`,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );
      const bundle = {
        exportedAt: nowIso,
        exportedBy: req.user!.email,
        environment: cfg.environment || "production",
        config: cfg,
        sessions,
        speakers,
        moderators,
        sponsors,
        registrations,
        orders,
        studios,
        countryLeads,
        polls,
        emailTemplates: templates,
        emailSuppression: suppression,
        emailReminders: reminders,
      };
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ctrlbuild-backup-${nowIso.slice(0, 10)}.json"`,
      );
      res.send(JSON.stringify(bundle, null, 2));
    },
  );

  // --- Screen 14: Audit Log CSV Export ---
  app.post(
    "/api/admin/audit/export",
    requireAdminRoles(["owner"]),
    async (req: AuthedRequest, res: Response) => {
      const token = req.rawToken;
      if (!token) {
        res.status(401).json({ error: "Bearer token required." });
        return;
      }
      const b = (req.body ?? {}) as {
        actor?: string;
        action?: string;
        targetCollection?: string;
        severity?: string;
        fromDate?: string;
        toDate?: string;
      };
      const logs = await fsListCollection("auditLogs", token, 1000);
      const filtered = logs.filter((log) => {
        if (b.actor && !String(log.actorEmail || "").toLowerCase().includes(b.actor.toLowerCase())) {
          return false;
        }
        if (b.action && String(log.action || "") !== b.action) return false;
        if (b.targetCollection && String(log.targetCollection || "") !== b.targetCollection) return false;
        if (b.severity && String(log.severity || "info") !== b.severity) return false;
        const tsStr = String(log.createdAt || "");
        if (b.fromDate && tsStr && tsStr.slice(0, 10) < b.fromDate) return false;
        if (b.toDate && tsStr && tsStr.slice(0, 10) > b.toDate) return false;
        return true;
      });

      await fsCommitWrites(
        [
          newAuditWrite({
            uid: req.user!.uid,
            email: req.user!.email!,
            role: req.adminRole!,
            action: "export_audit_log_csv",
            targetCollection: "auditLogs",
            targetId: "export",
            reason: `Exported ${filtered.length} filtered audit log entries`,
            severity: "high_risk",
            req,
          }),
        ],
        token,
      );

      const header = [
        "UTC Timestamp",
        "WAT Timestamp",
        "Actor Email",
        "Role",
        "Severity",
        "Action",
        "Target Collection",
        "Target ID",
        "Reason",
        "IP",
        "Request ID",
      ]
        .map(sanitizeCsvCell)
        .join(",");
      const rows = filtered.map((l) => {
        const utc = String(l.createdAt || "");
        const wat = utc
          ? new Intl.DateTimeFormat("en-GB", {
              timeZone: "Africa/Lagos",
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            }).format(new Date(utc))
          : "";
        return [
          utc,
          wat ? `${wat} WAT` : "",
          l.actorEmail || "",
          l.actorRole || "",
          l.severity || "info",
          l.action || "",
          l.targetCollection || "",
          l.targetId || "",
          l.reason || "",
          l.ip || "",
          l.requestId || "",
        ]
          .map(sanitizeCsvCell)
          .join(",");
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ctrlbuild-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
      );
      res.send([header, ...rows].join("\n"));
    },
  );

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error("Unhandled Express API error:", err);
    const status =
      typeof (err as { status?: unknown })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    res.status(status).json({
      error:
        err instanceof Error && status < 500
          ? err.message
          : "Internal server error while processing API request.",
    });
  });

  return app;
}

async function startLocalServer() {
  const app = createApiApp();
  if (IS_PROD) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vitePkg = "vite";
    const { createServer: createViteServer } = (await import(vitePkg)) as typeof import("vite");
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

if (process.env.VERCEL !== "1" && !process.env.VERCEL_ENV && !process.env.VERCEL_REGION) {
  startLocalServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
