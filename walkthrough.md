# Security Summary

**Reviewed Files**: 15 (`server.ts`, `firestore.rules`, `firebase-blueprint.json`, `package.json`, `.env.example`, `src/config.ts`, `src/firebase.ts`, `src/store.tsx`, `src/components/FlowDialog.tsx`, `src/components/VaultSection.tsx`, `src/admin/store.tsx`, `src/admin/AdminConsole.tsx`, `src/admin/screens/DashboardScreen.tsx`, `src/admin/screens/ProgrammeScreen.tsx`, `src/admin/screens/StudiosPollsSettingsAuditScreens.tsx`)
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Open Checkout Callback Redirect | `server.ts` | 747 | `safeCallbackOrigin` accepted any arbitrary `http:` or `https:` origin passed in `callbackOrigin` during Paystack checkout initialization. | Medium | Fixed | Restricted `safeCallbackOrigin` to match the incoming request host, `localhost`/`127.0.0.1`, `thethinkingarchitects.com.ng`, or `.run.app`. |
| Iframe Cookie Compatibility & Headers | `server.ts` | 156, 901 | Admin session cookie used `SameSite=Lax` and responses omitted baseline `X-Content-Type-Options` and `Referrer-Policy` headers. | Low | Fixed | Switched HTTPS session cookies to `SameSite=None; Secure; Partitioned` (retaining `HttpOnly` + `Origin`/`X-Requested-With` checks) and added `X-Content-Type-Options: nosniff` and `Referrer-Policy`. |
| Unvalidated Admin External Links | `src/admin/screens/DashboardScreen.tsx`, `src/admin/screens/ProgrammeScreen.tsx` | 908, 1634 | Dynamic vault URLs (`zoomJoinUrl`, `youtubeStreamUrl`) and moderator `cueSheetUrl` rendered directly in `href` attributes without client-side scheme verification. | Low | Fixed | Exported shared `safeExternalUrl` from `src/config.ts` enforcing `https:`-only URLs on those anchor bindings. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | `PAYSTACK_SECRET_KEY`, `RESEND_API_KEY`, and `PAYMENT_RECEIPT_SECRET` stay strictly server-side in `process.env`; never prefixed with `VITE_` or returned to clients. |
| Authentication & RBAC | `server.ts`, `firestore.rules` | Every `/api/admin/*` route verifies Firebase ID tokens via `adminAuth.verifyIdToken()` and enforces role allowlists, 8-hour session limits, 30-minute re-auth for high-risk actions, and strict `firestore.rules` role/ownership constraints. |
| Payment Integrity | `server.ts` | `/api/paystack/initialize` calculates Naira prices server-side from live `config/summit` rules; `/api/paystack/verify` verifies transaction status, currency (`NGN`), buyer email match, and minimum tier amount directly with Paystack. |
| Anti-XSS & HTML Safety | `src/` | Zero uses of `dangerouslySetInnerHTML`, `innerHTML`, or `eval`; public vault and portal URLs are gated to `https://` in both `firestore.rules` and UI helpers (`safeExternalUrl`). |
| Anti-SSRF & Abuse Guards | `server.ts` | Bulk link checks (`isSafePublicHttpsUrl`) require `https://` and block loopback, private, and cloud metadata IPs; failed admin sign-ins are rate-limited (5 failures / 10m block); CSV exports sanitize formula prefixes (`=`, `+`, `-`, `@`). |
| Dependencies (`bun audit`) | `package.json`, `bun.lock` | `firebase` (`^13.4.0`) and `firebase-admin` (`^14.5.1`) are current; `bun audit` flags only transitive `@grpc/grpc-js` (`1.9.16`) under unused `@firebase/firestore-compat` (no custom gRPC server exposed). |

## PoC Verification

### 1. Untrusted Paystack Checkout Callback Origin Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Open Redirect via Checkout `callbackOrigin` |
| Impact | Medium |
| Affected File | `server.ts:747` |
| Test Scenario | `POST /api/paystack/initialize` with `{"tier":"standard","callbackOrigin":"https://evil-phishing.example"}` |

#### How It Was Fixed
`safeCallbackOrigin(body.callbackOrigin, req)` now verifies that the supplied origin's hostname matches the request host, `localhost`/`127.0.0.1`, `thethinkingarchitects.com.ng`, or `*.run.app`, returning `null` otherwise.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `callbackOrigin: "https://evil-phishing.example"` enters `POST /api/paystack/initialize` | Passed to `safeCallbackOrigin(body.callbackOrigin, req)` at `server.ts:1039` |
| 2 | Hostname `evil-phishing.example` fails allowlist comparison in `server.ts:758-766` | `safeCallbackOrigin` returns `null` |
| 3 | `callbackUrl` evaluates to `undefined` | **Handled Safely** — Paystack does not redirect to attacker origin |

#### Conclusion
**Fix Verified** - Paystack checkout initialization ignores untrusted callback origins and cannot be abused as an open redirect.

---

### 2. Unsafe URL Scheme Blocked in Admin Link Bindings
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Dynamic `href` Scheme |
| Impact | Low |
| Affected File | `src/config.ts:472`, `src/admin/screens/DashboardScreen.tsx:908`, `src/admin/screens/ProgrammeScreen.tsx:1634` |
| Test Scenario | `cueSheetUrl` or `zoomJoinUrl` containing `javascript:alert(document.domain)` |

#### How It Was Fixed
Both views now check `safeExternalUrl(url)` (which parses with `new URL()` and requires `parsed.protocol === "https:"`) before rendering an `<a>` tag.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Value `"javascript:alert(document.domain)"` reaches `DashboardScreen` or `ProgrammeScreen` | Passed into `safeExternalUrl(...)` |
| 2 | `new URL(...)` yields `protocol === "javascript:" !== "https:"` at `src/config.ts:476` | Returns `null` |
| 3 | Anchor tag is omitted and fallback neutral text/null renders | **Handled Safely** — script URL cannot render or execute |

#### Conclusion
**Fix Verified** - Dynamic vault and cue-sheet links strictly enforce `https://` at render time in addition to Firestore rule checks.
