# Connex

A lead CRM for Indian real-estate brokerages, plus its marketing website. It covers:

- Today queue, leads list, kanban and detail.
- An append-only contact ledger with offline sync.
- Imports with undo.
- Rival-listing notes with price bands, and quotes with evidence (PDF and share link).
- Reports, consent and audit.
- A Super Admin console for creating customer workspaces.

**Stack:** Next.js 16 (App Router, TypeScript strict), Tailwind, Radix, TanStack Query and Table, react-hook-form with Zod, next-intl (English only, scaffolding for mr/hi), Supabase (Postgres, Auth, RLS, pg_cron, pg_net), @react-pdf/renderer, Vitest, Playwright.

There are no payments, no pricing and no self-signup. Every website CTA is **Book a demo**.

```
app/(site)/        marketing site + legal drafts       app/app/       the CRM (signed in)
app/admin/         Super Admin console                 app/api/v1/    REST API (bearer keys)
app/f/[token]      embeddable public lead form         app/q/[token]  public quote share link
supabase/migrations/   schema, RLS, RPCs, cron jobs    lib/           pure logic (money, phone, time, reports…)
tests/unit|integration|e2e                             docs/          API, reports, security, QA, screenshots
```

---

See **[DEPLOY.md](DEPLOY.md)** for the one-click deploy.

## 1. Run it locally (≈10 minutes)

Requirements: Node 20+ and a Supabase project. The free tier works; choose the **Mumbai (ap-south-1)** region for DPDP data residency.

**1. Install the dependencies.**

```bash
npm install
```

**2. Create `.env.local`** from the template, then fill in the values listed below.

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project settings → API).
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` and `DEMO_PASSWORD` (any strong values, for local use).
- `CRON_SECRET` (a long random string; generate one with `openssl rand -hex 24`).

**3. Apply the database migrations.** Use one of these:
- the Supabase CLI: `supabase link` then `supabase db push`;
- the bundled script: set `SUPABASE_DB_URL` (the Session pooler connection string), then run `npm run db:migrate`;
- or paste each file in `supabase/migrations/` into the SQL editor, in filename order.

**4. Create the first Super Admin and register the cron secret.** Run this in the Supabase SQL editor, which runs as the `postgres` role:

```sql
select private.make_platform_admin('you@yourcompany.in', 'a-strong-password-here');
select private.set_cron_secret('<the CRON_SECRET value>', 'http://localhost:3000');
```

The first call creates the auth user if it doesn't exist and marks it as a platform admin. Put the same email and password in `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`.

**5. (Optional) Seed a demo workspace.** This creates "Demo Realty, Nashik" with 120 leads, four users and 40 rival listings.

```bash
npm run seed
```

The demo logins are `owner@demo-realty.test`, `manager@demo-realty.test`, `ravi@demo-realty.test` and `sneha@demo-realty.test`, all with `DEMO_PASSWORD`.

**6. Start the app.**

```bash
npm run dev
```

Open http://localhost:3000 for the website, http://localhost:3000/login to sign in, and http://localhost:3000/admin for the Super Admin console.

> **Behind an HTTPS proxy?** Node's `fetch` ignores `HTTPS_PROXY` unless you set `NODE_USE_ENV_PROXY=1`. The `seed`, `db:migrate`, `test:e2e` and `test:integration` scripts already set it. For the dev server, use `NODE_USE_ENV_PROXY=1 npm run dev`.

### Supabase Auth settings (Dashboard → Authentication)

| Setting | Value |
|---|---|
| Sign-ups | **Disable "Allow new users to sign up"**. Logins are created only by the Super Admin or the workspace owner, through RPCs. |
| Email provider | Enabled, with "Confirm email" off. Users are created already confirmed. |
| Password | Minimum length **10**. Turn on **leaked-password protection** (Pro plan). |
| Sessions | Time-box user sessions to 7 days (Pro), or leave the default refresh-token rotation on. |
| URL configuration | Site URL = `https://YOUR-DOMAIN`. Redirect URLs = `https://YOUR-DOMAIN/auth/callback`, `http://localhost:3000/auth/callback`. |
| SMTP (optional) | Needed only for the "Forgot password" email. Without it, the owner or Super Admin resets passwords from the app. |

### Creating a customer

1. Sign in at `/admin` as the Super Admin and open **Customers → New workspace**.
2. Fill in the workspace and owner details. The screen shows the login URL, email and temporary password, with a **Copy WhatsApp message** button.
3. The owner signs in, is forced to change the password, then sees a three-step onboarding.
4. The owner adds team members under Settings → Team. The seat limit is enforced.

---

## 2. Deploy to Vercel + Supabase

1. Push this repository to GitHub, then go to **Vercel → Add New Project → Import**. The framework is detected as Next.js; keep the defaults (`npm run build`).
2. **Environment variables** (Project → Settings → Environment Variables, for Production and Preview). Set everything from `.env.example`:
   - Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` and `SITE_URL` (`https://your-domain`), and `CRON_SECRET`.
   - Your business details: `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, and so on. See TODO-BEFORE-LAUNCH.md.
   - Optional: `RESEND_API_KEY` with `DIGEST_FROM_EMAIL`, and the VAPID keys (generate them with `npm run vapid`).
   - **Do not** set `SUPABASE_SERVICE_ROLE_KEY`; the app never uses it.
3. **Deploy.** `vercel.json` registers Vercel Cron jobs (digest email, cleanup) as a backup. The primary scheduler is pg_cron inside Supabase.
4. **Point Supabase at the domain.** In the SQL editor, run:

   ```sql
   select private.set_cron_secret('<CRON_SECRET>', 'https://your-domain');
   ```

   From then on, pg_cron pings `/api/cron/push` (Web Push) and `/api/cron/digest-email` on your deployment.
5. **Supabase → Authentication → URL configuration.** Set the Site URL to `https://your-domain` and add `https://your-domain/auth/callback` to the redirect URLs.
6. **Disable sign-ups and set the password policy** (see the table above).
7. **Create the first Super Admin** with `select private.make_platform_admin('you@…', '…');`, unless you already did this locally against the same project.
8. Open `https://your-domain/admin`, create your first customer workspace and send the owner the WhatsApp message.
9. (Optional) Add a custom domain in Vercel. Then update `NEXT_PUBLIC_SITE_URL`, `SITE_URL`, the Supabase URLs and `set_cron_secret(…, 'https://new-domain')`.

What runs where:

| Job | Scheduler | What it does |
|---|---|---|
| Webhook delivery (with retries) | pg_cron, every minute | `private.dispatch_webhooks()` via pg_net |
| Due follow-up / visit reminders | pg_cron, every minute | In-app notifications; push is sent by the app route |
| Digest builder | pg_cron, every 15 minutes | Builds each owner's evening digest in workspace time |
| Web Push send | pg_cron → `/api/cron/push` every 2 minutes | Needs VAPID keys |
| Digest email | pg_cron → `/api/cron/digest-email` | Needs `RESEND_API_KEY`; otherwise the digest stays in-app only |
| Cleanup | pg_cron daily + Vercel Cron | Old rate-limit rows and import staging rows |

---

## 3. Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint (including React Compiler rules) and `tsc --noEmit` |
| `npm test` | Unit tests: money, phone, time/SLA, stats, permissions, filters, import pipeline, quote, report formulas |
| `npm run test:integration` | Runs against your Supabase project as real users: RLS isolation for every table, lead logic, import of 3,000 messy rows, API and webhooks, reports reconciliation, search, consent, rate limits |
| `npm run test:e2e` | Playwright on desktop Chrome, Pixel 7 and iPhone 13. It uses an existing server on :3000, or starts one. It creates its own throwaway workspace and deletes it afterwards |
| `node scripts/lighthouse.mjs` | Mobile Lighthouse for public pages and the signed-in Today and Leads pages → `docs/lighthouse/` |
| `node scripts/qa-sweep.mjs` | Automated part of the QA checklist → `docs/qa-sweep.json` |
| `node scripts/bundle-budget.mjs` | Fails if any route's first-load JS exceeds 300 KB gzip (runs in CI) |
| `node scripts/screenshots.mjs` | Regenerates `docs/screens/*.png` |
| `npm run seed` | Idempotent demo workspace |
| `npm run vapid` | Generates a Web Push key pair |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, build and the bundle budget on every push. When the Supabase secrets are configured, it also runs the integration tests, e2e and Lighthouse.

## 4. More docs

- `DECISIONS.md` — every judgement call, and where the build differs from the blueprint.
- `PLAN.md` — the milestone plan.
- `TODO-BEFORE-LAUNCH.md` — values and steps that only you can supply.
- `docs/ACCEPTANCE.md` — AC1–AC37 mapped to tests.
- `docs/QA-CHECKLIST.md` and `docs/QA-RESULTS.md`.
- `docs/API.md` — REST API and webhooks.
- `docs/REPORTS.md` — report formulas.
- `docs/SECURITY.md` — security model and breach runbook.
- `docs/screens/` — screenshots and a sample quote PDF.
- `website/connex-website.html` — a standalone, single-file copy of the marketing website.
