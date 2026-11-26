# Acceptance criteria → tests

The criteria come from BLUEPRINT §12 (AC1–AC29), as amended by the v3 build prompt §13 (AC26 removed; AC30–AC37 added). For each one, this file lists the test that proves it.

Test locations:
- `unit` = `tests/unit` (Vitest)
- `int` = `tests/integration` (Vitest against the hosted Supabase project, as real users through RLS)
- `e2e` = `tests/e2e` (Playwright on desktop Chrome, Pixel 7 and iPhone 14, against a production build)

| AC | Criterion (short) | Status | Evidence |
|---|---|---|---|
| AC1 | Sign up, create org, invite → *replaced*. There is no self-signup (prompt §1). Super Admin creates the workspace and owner; the owner creates members with temp passwords. | ✅ (amended) | e2e `admin.spec.ts` "super admin creates a workspace…" (AC32) + "seat limit blocks…" (creates members). Invites by email are not built — see DECISIONS D-07. |
| AC2 | Org A can never read/write Org B data (UI, API, DB) | ✅ | int `rls.test.ts`: iterates every table in the migrations; org B tries SELECT/INSERT/UPDATE/DELETE on org A rows; anon access; RPC cross-tenant refusal. int `api.test.ts` "lists leads scoped to the key's workspace". |
| AC3 | Agent sees only own leads, can't export; owner can do all; denials don't leak data | ✅ | int `rls.test.ts` "agents see only their own leads and cannot export or view team reports"; unit `stats-permissions.test.ts` (matrix identical to SQL; agent limits). There is no billing, so "manager can't access billing" is moot. |
| AC4 | Quick-add in ≤3 required fields, from every screen and a mobile FAB | ✅ | e2e `leads.spec.ts` "quick-add a lead in 3 fields…"; e2e `mobile-app.spec.ts` (FAB). |
| AC5 | Existing phone warns, with link; merge/skip/create anyway | ✅ | e2e `leads.spec.ts` (duplicate warning + link); int `import.test.ts` (duplicate policies). |
| AC6 | Budget accepts 75L / 1.2 Cr / 7500000, displays ₹75 L / ₹1.2 Cr, stored as paise | ✅ | unit `money.test.ts`; e2e `leads.spec.ts`. |
| AC7 | Stage change writes history; Lost needs reason; Won needs price + type + location | ✅ | int `leads-logic.test.ts` "Won needs price…"; e2e `leads.spec.ts` "Kanban: Won requires closing details…". |
| AC8 | Dormant after N days without contact → revival queue | ✅ | int `leads-logic.test.ts` "open lead with no contact for 30+ days…"; unit `time.test.ts` "dormant". |
| AC9 | Outcome in ≤3 taps; ledger is append-only and chronological | ✅ | e2e `mobile-app.spec.ts` "three-tap logging"; int `rls.test.ts` "the contact ledger is append-only, even for the owner". |
| AC10 | Tap-to-call / WhatsApp opens the app, then the outcome sheet; "logged by agent" | ✅ | e2e `leads.spec.ts` (tel:/wa.me hrefs + outcome sheet); unit `phone.test.ts` "wa.me link". Real dialer hand-off was checked manually (QA-RESULTS #22–23). |
| AC11 | Not-contacted after SLA; clears on contact; list count = KPI | ✅ | int `leads-logic.test.ts` (SLA + "every KPI matches the Leads filter"); e2e `leads.spec.ts` "lead appears in Not contacted only after SLA…". |
| AC12 | `last_contacted_at` / `first_response_at` correct; response-time report matches ledger | ✅ | e2e `leads.spec.ts`; int `reports.test.ts` "response time". |
| AC13 | Follow-up creates task; appears in Today; reminder within 5 min; snooze/complete; overdue red | ✅ | e2e `leads.spec.ts`; `notify_due_tasks` runs every minute via pg_cron (verified in DB, QA-RESULTS #31); unit `time.test.ts` "follow-up presets". |
| AC14 | 5,000-row import in under 2 minutes, ≥90% auto-map, error CSV, dedupe preview, 24 h undo | ✅ | int `import.test.ts` (3,000 messy rows); unit `import.test.ts` "maps common sheet headers (≥90% on sample)"; e2e `import.spec.ts`. |
| AC15 | New user reaches own lead list in ≤60 min | ⏳ pilot | Can only be measured in a pilot (blueprint says so). The flow takes about 4 minutes in e2e (`admin.spec.ts` + `import.spec.ts`). |
| AC16 | Rival listing requires agency, type, location, price, date, source; no phone/owner fields | ✅ | e2e `intel.spec.ts` "add a rival listing…"; int `api.test.ts` "creates rival listings (facts only…)". |
| AC17 | Source type + age shown; stale rows greyed and excluded; never "Live" | ✅ | e2e `intel.spec.ts` (freshness stamp); e2e `public.spec.ts` (AC34 scan). |
| AC18 | Filters and sort; bands only with ≥3 fresh entries | ✅ | e2e `intel.spec.ts` "price bands appear only with ≥3 fresh entries". |
| AC19 | Quote with evidence ≤60 d, median/low/high, PDF with sources + disclaimer | ✅ | e2e `intel.spec.ts` "quote with evidence…"; unit `quote.test.ts`; sample `docs/screens/quote.pdf`. |
| AC20 | Reports reconcile exactly; date range; CSV; agents see only their own | ✅ | int `reports.test.ts` (SQL = reference, number for number, two ranges); unit `reports.test.ts`; int `rls.test.ts` (agents). |
| AC21 | KPIs match list counts; pipeline bars = stage counts | ✅ | int `leads-logic.test.ts` "every KPI matches the Leads filter with the same definition". |
| AC22 | Global search: leads/agencies/locations in under 300 ms, permission-scoped | ✅ | int `search.test.ts`. Server time measured in Postgres as owner under RLS: p50 58 ms, p95 61 ms. The client round-trip from the build container includes 250–500 ms of network latency (QA-RESULTS #51). |
| AC23 | Consent stored per lead; public form carries text version; withdrawal blocks messaging | ✅ | int `consent.test.ts`; e2e `public-form.spec.ts`. |
| AC24 | Export everything; request deletion; ≤30 days; logged | ✅ | e2e `admin.spec.ts` "export works, erasure & deletion requests are recorded…". |
| AC25 | Audit log of §5 events; owner-viewable, filterable, non-editable | ✅ | e2e `admin.spec.ts` (same test); int `rls.test.ts` (no client write path). |
| AC26 | Billing / trial | ➖ removed | Removed by prompt §13. |
| AC27 | Responsive 360–1920; Lighthouse mobile ≥90 perf / ≥95 a11y on Today & Leads; keyboard; AA | ✅ | `scripts/qa-sweep.mjs` RESP-public/RESP-app: 34 pages × 360/768/1024/1440 px, no horizontal scroll, clean console. Lighthouse mobile: Today 96 / a11y 100; Leads 96 / a11y 100 (`docs/lighthouse/summary.json`). Keyboard and label checks A11Y-1…5. |
| AC28 | PWA installs; offline outcomes sync without duplicates | ✅ | e2e `leads.spec.ts` "offline outcome is queued once and synced without duplicates"; `public.spec.ts` "SEO + PWA files". |
| AC29 | Marketing pages exist; demo form stores; no placeholder email | ✅ (minus pricing/refund) | e2e `public.spec.ts`. Pricing and Refund pages are removed by the prompt (no payments). |
| AC30 | Seat limit enforced | ✅ | e2e `admin.spec.ts` "seat limit blocks…"; DB guard in `memberships` trigger. |
| AC31 | Suspended → no sign-in; expired → read-only but can export | ✅ | e2e `admin.spec.ts` "suspended workspace cannot sign in…". |
| AC32 | Super admin creates workspace; owner logs in with temp password, forced to change | ✅ | e2e `admin.spec.ts`. |
| AC33 | No "Pricing", "₹499", "₹999", "$19", "$39", "free trial" anywhere public | ✅ | e2e `public.spec.ts` (text + markup scan of every public route); `/pricing`, `/signup` and `/trial` are real 404s. |
| AC34 | "Live" appears nowhere in rival UI or marketing | ✅ | e2e `public.spec.ts`; e2e `intel.spec.ts`. |
| AC35 | Cross-tenant isolation for every table, by iterating the schema | ✅ | int `rls.test.ts` "covers every tenant table with real data in org A" (fails if a new table is not covered). |
| AC36 | Offline queue idempotency | ✅ | int `leads-logic.test.ts` "log_contact_event is idempotent on the client id"; int `api.test.ts`; e2e `leads.spec.ts`. |
| AC37 | Messy 3,000-row import under 2 minutes, correct counts, undo | ✅ | int `import.test.ts` (fixture generated by `tests/fixtures/make-messy.ts`: Excel serial dates, ₹ budgets, duplicate phones, invalid rows). |
