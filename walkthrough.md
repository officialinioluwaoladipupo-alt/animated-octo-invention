# Security Summary

## Reviewed Files

| Area | Files Reviewed / Hardened |
| --- | --- |
| Access Control & Schema | `firestore.rules`, `firebase-blueprint.json`, `eslint.config.js` |
| Backend API & Payments | `server.ts`, `src/config.ts` |
| Auth, State & Persistence | `src/firebase.ts`, `src/store.tsx`, `src/App.tsx` |
| Interactive Flows & CMS | `src/components/FlowDialog.tsx`, `src/components/AdminCms.tsx`, `src/components/Header.tsx`, `src/components/Hero.tsx`, `src/components/Passes.tsx`, `src/components/Partners.tsx`, `src/components/Speakers.tsx`, `src/components/Programme.tsx` |

## Issues Resolved & Safeguards Verified

- **Removed unauthenticated public state tampering**: Deleted `PreviewPanel.tsx`, which previously let any public visitor switch summit phases, toggle topic/speaker reveals, simulate referrals, or drain seat counters from `localStorage`. Replaced it with `AdminCms.tsx`, accessible only to the verified organizer email (`officialinioluwaoladipupo@gmail.com`) or UIDs explicitly listed in `/admins/{uid}`.
- **Enforced database ownership and role rules in Firestore**: Replaced open client storage with `firestore.rules` audited via `npx eslint firestore.rules` and deployed to Firebase. Unprivileged users can only read/write their own registration (`request.auth.uid == uid`), verified referral record, and own inquiries, and cannot downgrade tiers, tamper with payment amounts, or read private `/vault/*` links above their paid tier.
- **Atomic seat decrements via Firestore transactions**: Free-seat claims and Early-Bird seat decrements execute inside `runTransaction` and are constrained by `firestore.rules` (`getAfter` registration check + single-decrement invariant `-1`) so counters cannot be forged or decremented without creating a matching registration.
- **Server-side payment pricing & token verification**: Moved pass pricing calculations and Paystack verification to Express endpoints (`POST /api/paystack/initialize`, `POST /api/paystack/verify`) protected by `firebase-admin/auth` `verifyIdToken()`. When `PAYSTACK_SECRET_KEY` is absent, checkout uses short-lived HMAC-SHA256 signed sandbox tokens tied to UID, tier, and amount rather than blindly trusting client payloads.
- **Cross-user email lookup & external link safety**: Removed unauthenticated email lookup that exposed attendee state and vault doors. Pass lookup now requires verified Google Sign-In (`My pass`). All CMS-managed external URLs are validated to require `https://` in both `firestore.rules` (`isValidHttpsOrEmpty`) and UI (`safeExternalUrl`).
- **Spreadsheet formula-injection safe CSV export**: Primary organizer CSV exports route through `POST /api/admin/export-csv`, prefixing cells starting with `=`, `+`, `-`, `@`, tab, or carriage return with `'` and properly escaping CSV quotes.

## PoC Verification

1. **Direct Seat Counter Tampering Blocked**:
   - *Attempt*: An unauthenticated user or signed-in regular user attempts `updateDoc(doc(db, "config", "summit"), { freeSeatsRemaining: 0, phase: "open" })`.
   - *Expected & Observed Guard*: Rejected by `firestore.rules` (`/config/summit` `allow update`) because `isAdmin()` is false and the update modifies `phase` / changes `freeSeatsRemaining` by more than `1` without a matching `getAfter` registration transition.
2. **Tier & Vault Privilege Escalation Blocked**:
   - *Attempt*: A `free_live` attendee calls `getDoc(doc(db, "vault", "pro"))` or attempts to `updateDoc` their `/registrations/{uid}` `status` to `paid_pro` with `amountPaidNgn: 0`.
   - *Expected & Observed Guard*: `/vault/pro` rejects the read because `regStatusFor(request.auth.uid)` is `'free_live'` (not `'paid_pro'`), and `/registrations/{uid}` rejects updates where `meetsTierMinAmount(status, amountPaidNgn)` is false (`paid_pro` requires `>= 7500`).
3. **Fake Referral Self-Credit Blocked**:
   - *Attempt*: User creates `/referrals/{uid}` setting `referrerUid == request.auth.uid`.
   - *Expected & Observed Guard*: Rejected by `isValidReferral` in `firestore.rules` (`data.referrerUid != request.auth.uid` and `code` ownership verified against `/referralCodes/{code}`).
4. **Checkout Amount Tampering Blocked**:
   - *Attempt*: Client sends tampered price or tier mismatch to `/api/paystack/verify`.
   - *Expected & Observed Guard*: Server ignores client-submitted display prices in `/api/paystack/initialize`, computes pricing on the server (`computeServerPricing`), and verifies either live Paystack API response or timing-safe HMAC signature bound to `uid`, `tier`, and `totalNgn`.
5. **CSV Formula Injection Neutralized**:
   - *Attempt*: Attendee saves organization name `=CMD|'/C calc'!A0` and organizer downloads attendee CSV via `/api/admin/export-csv`.
   - *Expected & Observed Guard*: `sanitizeCsvCell` prefixes leading `=` with `'`, emitting `"'=CMD|'/C calc'!A0"` so Excel/Sheets treats it strictly as plain text.
