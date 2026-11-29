# Security Specification — CTRL BUILD Summit 2027

## 1. Data Invariants
1. **Admin Authority**: Only verified-email admins (`officialinioluwaoladipupo@gmail.com` or UIDs explicitly registered in `/admins/{uid}`) may mutate `/config/summit` phase/flags/dates, `/sessions`, `/speakers`, `/studios`, `/vault/*`, `/admins`, or review `/inquiries` and attendee refunds.
2. **PII Isolation**: `/registrations/{uid}` and `/inquiries/{inquiryId}` contain user emails and personal details and are readable only by the verified owner (`request.auth.uid`) or an admin. Public referral links resolve via `/referralCodes/{code}` which stores only `code`, `uid`, and `createdAt` (zero PII).
3. **Tiered Vault Separation**: Stream and deliverable URLs are split into `/vault/free`, `/vault/standard`, and `/vault/pro`. Each tier is readable only by verified holders of the corresponding or higher pass status, or by admins.
4. **Atomic Seat Inventory**: Free live seats (`freeSeatsRemaining`) and early-bird caps (`standardEbRemaining`, `proEbRemaining`) on `/config/summit` can only be decremented by 1 by a non-admin in the exact same atomic transaction that transitions that caller's `/registrations/{uid}` document into the matching tier, preventing double-claims and negative counts.
5. **Immutable Referral Attribution**: `/referrals/{referredUid}` can be created only once by the referred user (`referredUid == request.auth.uid`), cannot reference the user's own UID (`referrerUid != request.auth.uid`), and must point to an existing `/referralCodes/{code}`.
6. **Temporal & Identity Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`; `uid`, `email`, `createdAt`, and `referralCode` cannot be spoofed or altered after creation.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated Config Override**: Anonymous `update` on `/config/summit` setting `phase: "open"` -> `PERMISSION_DENIED`.
2. **Non-Admin CMS Tampering**: Signed-in attendee `create` on `/speakers/spk-99` -> `PERMISSION_DENIED`.
3. **Admin Escalation (Self-Grant)**: Signed-in attendee `create` on `/admins/<uid>` with `role: "admin"` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: Request where `token.email == "officialinioluwaoladipupo@gmail.com"` and `email_verified == false` -> `PERMISSION_DENIED`.
5. **PII Blanket List Scrape**: Non-admin `list` on `/registrations` without matching `uid == request.auth.uid` -> `PERMISSION_DENIED`.
6. **Cross-User Registration Read**: Signed-in user A `get` on `/registrations/<userB_uid>` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection**: User `create` on `/registrations/<uid>` adding extra key `isAdmin: true` -> `PERMISSION_DENIED`.
8. **Seat Counter Exhaustion / Manipulation**: User `update` on `/config/summit` setting `freeSeatsRemaining: 9999` or decrementing without atomic registration transition -> `PERMISSION_DENIED`.
9. **Double Free-Seat Drain**: User already at `status: "free_live"` attempting another transaction to decrement `freeSeatsRemaining` -> `PERMISSION_DENIED`.
10. **Self-Referral Fraud**: User creating `/referrals/<uid>` where `referrerUid == request.auth.uid` -> `PERMISSION_DENIED`.
11. **Tiered Vault Bypass**: `free_live` user attempting `get` on `/vault/standard` or `/vault/pro` -> `PERMISSION_DENIED`.
12. **ID Poisoning**: Single-document `create` with a 300-character invalid ID containing `/` or spaces -> `PERMISSION_DENIED`.
