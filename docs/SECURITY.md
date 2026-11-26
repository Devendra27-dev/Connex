# Security model & breach runbook

## Architecture in one paragraph

The browser and the Next.js server talk to Supabase using only the **anon/publishable key** plus the user's session JWT. Every table has row-level security (RLS). Every privileged action is a `SECURITY DEFINER` RPC that checks authorization explicitly — creating workspaces and logins, resetting passwords, merging, imports, the public form, API keys and cron jobs. The app therefore **does not need the service-role key**, and no RLS-bypassing secret exists on the web tier.

## Controls

| Area | Control | Where |
|---|---|---|
| Tenancy | Every tenant table has `org_id` and RLS. Helpers `is_member`, `has_permission`, `can_view_lead_row` and `org_writable` are `STABLE SECURITY DEFINER` with an empty `search_path`. | `migrations/…002_rls.sql` |
| Isolation proof | Automated test reads the table list from the migrations and checks, for every table, that org B cannot select, insert, update or delete org A's rows; also checks anonymous access and RPCs. | `tests/integration/rls.test.ts` |
| Roles | Permission matrix in the `role_permissions` table, mirrored for the UI in `lib/permissions.ts`. A unit test keeps the two identical. | |
| Append-only ledger | No UPDATE/DELETE policies, and the privileges are revoked. Corrections are new entries with `corrects_event_id`. | |
| Audit | `private.audit()` is called from triggers and RPCs. There is no client write path to `audit_log`. | |
| Auth | Email + password. Temporary passwords must be changed on first use (`must_change_password`). Minimum password length is 10 (enforced in the UI and in the RPCs; also set it in Supabase Auth settings). Failed sign-ins are rate-limited per email and per hashed IP and are audited. | `server/auth-actions.ts` |
| Rate limits | `rate_limits` table plus `check_rate_limit()`. Applies to the public form, demo form, takedown form, logins and API keys (120 requests/min). | |
| Input validation | Zod on every server boundary (API, forms); CHECK constraints and triggers in the database. | `lib/validators.ts` |
| Headers | CSP, HSTS, `X-Frame-Options: DENY` (except `/f/*` embeds, which use `frame-ancestors *`), Referrer-Policy, Permissions-Policy, nosniff. | `next.config.ts` |
| CSRF | Server Actions (Origin checked by Next.js). The REST API uses bearer keys, not cookies. | |
| Secrets | Only in env vars. API keys are stored as SHA-256. Webhooks are HMAC-signed. The cron secret is stored as SHA-256 (plus the plain value in a non-exposed schema for pg_cron pings). | |
| PII in logs | No `console.log` of request bodies; IPs are hashed before use. | |
| No scraping | No code path fetches third-party websites. Outbound HTTP exists only for customer-configured webhooks, Web Push and the optional Resend email. | |
| Files | Imports are parsed in the browser (≤ 10 MB, ≤ 5,000 rows, .csv/.xlsx only). Logos are downscaled to ≤ 256 px data URLs. No user files are stored. | |

### Known advisor warnings (intentional)

The Supabase linter flags "SECURITY DEFINER function executable by anon/authenticated" for the RPC surface (`admin_*`, `api_*`, `create_member`, `submit_public_form`, …). These functions are the authorization layer: each one checks `is_platform_admin()`, `has_permission()`, an API-key hash or a cron-secret hash before doing anything. All other advisor findings were fixed: search paths, `pg_net` schema, deny-all policies and foreign-key indexes.

## Breach runbook (72-hour template)

1. **Contain (hour 0–2).** Revoke the affected keys (API keys, the anon key if needed, `CRON_SECRET`), suspend the affected workspaces (`admin_update_org` → suspended), rotate the Supabase JWT secret if sessions may be compromised, and preserve logs (Supabase logs and Vercel logs).
2. **Assess (hour 2–24).** Establish which workspaces, which data categories, how many data principals, and whether the data was viewed, copied or altered. Use `audit_log`, the Supabase API logs and Postgres logs.
3. **Notify customers (without undue delay, target < 24 h).** Each affected brokerage is the Data Fiduciary and must be told first.
4. **Detailed report (within 72 h)** to each affected customer, using the template below, so they can notify the Data Protection Board of India (DPDP Rules 2025, Rule 7) and the affected people.
5. **Remediate and review.** Fix the root cause, add a regression test, and update this runbook.

### Notification template

```
Subject: Personal data breach notice — Connex workspace "<name>" — <date>

What happened:            <plain description, start/end time IST>
When we found out:        <date/time IST>
Data involved:            <categories: lead names, phone numbers, notes …>; approx. <n> people
Likely consequences:      <…>
What we have done:        <containment steps>
What you should do:       <e.g. warn affected leads about phishing calls>
Contact:                  <grievance officer / support contact>
Next update by:           <date/time>
```
