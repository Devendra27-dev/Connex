# Decisions

These are judgement calls made during the build, in roughly the order they came up. Where the build prompt (v3) and BLUEPRINT.md disagree, the prompt wins.

## Platform & architecture

**D-01 · No service-role key anywhere.** Privileged operations are `SECURITY DEFINER` RPCs that check authorization themselves (`is_platform_admin()`, `has_permission()`, API-key hash, cron-secret hash) and write to the audit log. These operations are: creating workspaces and logins, resetting passwords, merging leads, imports, the public form, API-key calls and cron jobs. Auth users are created inside Postgres by `private.create_auth_user`, which writes `auth.users` and `auth.identities` with a bcrypt hash. As a result, a leaked web-tier environment variable cannot bypass RLS. Trade-off: this depends on Supabase's auth schema layout. It is covered by the admin e2e test (AC32), which would fail if that layout changed.

**D-02 · Next.js 16.** Choices that follow from it:
- `proxy.ts` replaces `middleware.ts`.
- `cacheComponents` is left **off**. Almost every app page is per-user and per-request, and the marketing pages are statically prerendered anyway. Partial pre-rendering added complexity without benefit.

**D-03 · Hosted Supabase for development and tests.** The container could not pull the Supabase Docker images. All tests run against the hosted Mumbai project. The e2e suite creates and deletes its own workspace, and integration tests clean up after themselves.

**D-04 · Background jobs run in pg_cron + pg_net.** Webhooks (with retries), due-task reminders and digests run inside Postgres, so they work on the Vercel Hobby plan. The plan limits Vercel Cron to daily jobs, which would be too coarse for "reminder within 5 minutes" (AC13). The Next.js app only does what Postgres can't: sending Web Push (VAPID signing) and emails via Resend. pg_cron triggers both by pinging `/api/cron/*` with the shared secret. `vercel.json` adds daily and hourly Vercel Cron backups.

**D-05 · The `connex.html` brand file was not supplied.** I rebuilt the brand from the blueprint's description:
- Ink black, paper white and one signal red.
- Inter typeface.
- The square "C" mark and the `connex.` wordmark.

The home page structure follows the blueprint's section list. If the original file turns up, compare its copy with `app/(site)/page.tsx`.

**D-06 · English only.** next-intl is wired up with `messages/{en,mr,hi}.json`. The Marathi and Hindi UI is out of scope (§14). The consent-notice text can still be stored per language.

## Product scope changes vs BLUEPRINT

**D-07 · AC1 (self-signup + email invites) is replaced.** The prompt forbids self-signup. The Super Admin creates the workspace and its owner. The owner adds team members in Settings → Team, which creates a login with a generated temporary password. The owner shares it by "Copy WhatsApp message", and the member must change it on first sign-in. There is no email-invite flow, so the app needs no email service.

**D-08 · AC26 (billing) and the Pricing/Refund pages are removed** (prompt §1). Payments are recorded manually per workspace in the admin console as a log only.

**D-09 · AC15 ("first lead list from own sheet in ≤60 min") can only be measured in a pilot**, as the blueprint itself says. The e2e flows for admin → owner → onboarding → import take about 4 minutes of machine time.

**D-10 · Money display.** The prompt says "₹9,50,000 for under ₹1 L", which is self-contradictory because ₹9,50,000 is 9.5 L.

| Function | Use | Examples |
|---|---|---|
| `formatMoney` | Compact display everywhere | ₹48 L, ₹82.5 L, ₹1.35 Cr. Amounts under ₹1 L use Indian grouping, e.g. ₹95,000. |
| `formatMoneyExact` | Full Indian grouping | ₹9,50,000 (used in tooltips, the PDF and CSV) |

All amounts are stored as bigint paise (minor units).

## Behaviour details

**D-11 · Permission scopes.** The matrix has `own` / `team` / `all`. V1 has no team (sub-group) entity, so `team` is treated as `all` for owner and manager. Agents are `own`, unless the workspace turns on the shared lead pool. The UI mirror `lib/permissions.ts` is unit-tested to equal the SQL seed.

**D-12 · Working hours for the SLA clock are not implemented.** The settings key exists (`working_hours: null`), but SLA timers run on wall-clock time. This was marked optional in the prompt. Doing it properly needs holiday calendars and was not worth the risk in V1.

**D-13 · Price bands window.** Bands use active, non-removed listings seen in the last 60 days. Entries older than 30 days are "stale" and excluded unless the user ticks "include stale". A band needs n ≥ 3. The trend arrow appears only when both the current and the previous 60-day windows have n ≥ 3. The "Quote with evidence" builder uses the same 60-day window (AC19). Formulas are in `docs/REPORTS.md`.

**D-14 · Logos are stored as ≤256 px data URLs** on the org row. This avoids storage buckets and their policies entirely, and no other user files are stored. Import files are parsed in the browser. The last column mapping for a given header set is remembered in `localStorage` per workspace, and so are the column visibility on Leads and recent searches. None of this is sensitive.

**D-15 · Performance targets.** Lighthouse mobile (simulated 4G, mid-range CPU):

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| / | 100 | 96 | 100 | 100 |
| /how-it-works | 100 | 96 | 100 | 100 |
| /demo | 99 | 100 | 100 | 100 |
| /login | 100 | 100 | 100 | 100 |
| /app | 96 | 100 | 96 | — |
| /app/leads | 96 | 100 | 96 | — |

App pages are `noindex` by design, so their SEO score isn't a target. An early run reported Today 86 and Leads 70. That was a measurement artefact: the session was injected as a request header, which the browser Supabase client can't read, so data calls failed with 401. `scripts/lighthouse.mjs` now signs in a real Chrome profile.

**D-16 · Bundle budget.** CI fails if any route's first-load JS exceeds **300 KB gzip**. Next 16 no longer emits `app-build-manifest.json`, so the script measures the script tags in prerendered HTML.

**D-17 · Global search latency (AC22).** Measured inside Postgres as the owner under RLS: p50 58 ms and p95 61 ms over 60 runs. The integration test also measures the client round-trip minus a trivial RPC. From the build container, the network adds 250–500 ms with heavy jitter. The test therefore asserts the **median** extra cost (< 300 ms) rather than the tail, and logs both numbers.

**D-18 · Rate limits** (per hashed IP or key, in Postgres):

| What | Limit |
|---|---|
| Demo form | 5 per hour per IP; 200 per hour globally |
| Takedown form | 5 per hour |
| Public lead form | 5 per hour per IP + form; 300 per hour per workspace |
| Login | 10 per 15 minutes per email; 30 per 15 minutes per IP |
| API | 120 per minute per key |

Because all e2e runs share one IP, the demo and takedown e2e tests accept either the thank-you screen or the rate-limit message. A dedicated integration test proves the limiter (`rate-limit.test.ts`).

**D-19 · Demo workspace flags.** Seeded demo users are not forced to change their password (`is_demo`), so the demo stays usable. Real workspaces always force a change.

**D-20 · Supabase advisor warnings left on purpose.** "SECURITY DEFINER function executable by anon/authenticated" is flagged for the RPC surface. These functions *are* the authorization layer; see D-01 and `docs/SECURITY.md`. Every other advisor finding was fixed.

**D-21 · Lint warnings accepted.** Four lint warnings remain:
- Two are React Compiler "incompatible library" notices for react-hook-form `watch` and TanStack Table. The compiler simply skips those components.
- One is a deliberate `window.location.href` on workspace switch, which forces a full reload so no cached data from the previous workspace survives.
- One is an unused parameter in `public/sw.js`.

**D-22 · Offline scope.** Offline covers these:
- The app shell.
- A read-only cached Today screen.
- Queued writes for contact outcomes and quick-add leads, using IndexedDB and client UUIDs as idempotency keys. Replay is safe because the RPC is `on conflict do nothing`.

Other edits need a connection and say so.

**D-23 · No third-party fetching.** No code path fetches, crawls or scrapes third-party websites. Outbound HTTP is limited to customer-configured webhooks, Web Push endpoints and, optionally, Resend.

**D-24 · Legal pages are v0 drafts.** They are generated from BLUEPRINT §10A/§10C and carry a "v0 pilot terms — under review" banner. A lawyer must review them before launch (see TODO-BEFORE-LAUNCH).

**D-25 · Standalone website file.** `website/connex-website.html` is a single self-contained HTML export of the marketing home page, with CSS and the logo inlined, for sharing or offline review. The deployed site remains the Next.js app. In the export, the demo form links to the live `/demo` route.
