# Build plan

The plan follows prompt §15. Each milestone ends with typecheck, lint, unit, integration and e2e tests green, a click-through of the new screens, and a commit.

| # | Milestone | Scope | Exit criteria | Status |
|---|---|---|---|---|
| M1 | Foundation | Next.js 16 scaffold, Tailwind tokens (ink / paper / red, Inter), UI kit (Radix), Supabase project (Mumbai), all tables, RLS helpers + policies, permission matrix, audit, auth (email + password, temp passwords, throttled login), seed, cross-tenant isolation test | App boots; seeded users can log in; isolation tests green | ✅ |
| M2 | Leads core | Leads list (server pagination, filters, saved views, bulk actions), kanban with stage rules, detail page, quick-add + FAB, duplicate warning, money/phone formatters, contact ledger + outcome sheet (≤3 taps), offline queue, tasks / follow-ups, Today screen, optimistic-concurrency guard | AC4–AC13 | ✅ |
| M3 | Data in | Import wizard (CSV/XLSX/paste, auto-map, validation, dedupe preview, error CSV, 24 h undo), merge, embeddable public form with consent, REST API with keys, webhooks (HMAC, retries), site visits | AC14, AC36, AC37 (AC15 needs a pilot) | ✅ |
| M4 | Market intel & insight | Competitors board, agencies, pockets, price bands, rival bulk import, Quote with Evidence + PDF + share link, reports (funnel, visit→close, leak, sources, leaderboard, contact gap, response time), Overview dashboard, global search (⌘K) | AC16–AC22 | ✅ |
| M5 | Admin & trust | Settings (14 sections), consent ledger, audit log viewer, export / erasure / deletion requests, notifications + Web Push + digest, Super Admin console (customers, create workspace, edit, payments log, demo inbox, stats, requests, audit), seat/status enforcement, onboarding wizard | AC23–AC25, AC30–AC32 | ✅ |
| M6 | Public site & polish | Home, How it works, Compare, Security, Data policy (+ takedown), Privacy/Terms/DPA drafts, Book a demo, Contact; SEO (meta, OG image, sitemap, robots), PWA (manifest, icons, SW, offline page), Lighthouse, full e2e, QA checklist + results, README / DECISIONS / TODO, screenshots, standalone HTML export | All ACs + Lighthouse targets; zero console errors | ✅ |

## Architecture sketch

```
Browser (Next.js client, TanStack Query, IndexedDB offline queue, service worker)
   │  anon key + user JWT (cookies via @supabase/ssr)
   ▼
Next.js on Vercel ── server components / server actions (login throttle, public forms)
   │                 /api/v1/* (bearer API keys → api_* RPCs), /api/quotes/:id/pdf (react-pdf)
   │                 /api/cron/* (push + email, called by pg_cron with CRON_SECRET)
   ▼
Supabase Postgres (Mumbai)
   RLS on every table · SECURITY DEFINER RPCs = authorization layer · triggers (stage history,
   guards, audit, webhook enqueue) · pg_cron (webhooks, reminders, digests, cleanup) · pg_net
```

## Risks tracked

| Risk | Mitigation |
|---|---|
| Cross-tenant leak | RLS everywhere, plus a schema-iterating isolation test that fails when a table is not covered (AC35) |
| Double-logged outcomes from offline replay | Client UUID primary key + `on conflict do nothing`, tested at the RPC, API and e2e levels (AC36) |
| Report numbers drifting from the lists | KPIs and lists share one predicate (`lead_ids_matching`); a reconciliation test compares SQL against a TypeScript reference |
| Legal exposure from rival data | Facts-only schema (no seller or contact fields), source type required, `portal_manual` gated behind an owner acceptance, takedown form, no scraping code |
