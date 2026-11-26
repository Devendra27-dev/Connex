# TODO before launch

Only you can supply these values or take these steps. Until then, the site hides each missing detail; it never shows a fake email or phone number. The **Contact** page falls back to the Book-a-demo form.

## 1. Business details (Vercel env vars → read by `site.config.ts`)

| Variable | Used for | Status |
|---|---|---|
| `NEXT_PUBLIC_COMPANY_NAME` | Legal entity name in Terms, Privacy, DPA, footer | ❌ empty — legal pages show "[Company legal name — to be confirmed]" |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Footer, Contact, legal contact lines | ❌ empty — hidden |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Every "Chat on WhatsApp" button (E.164, e.g. `+9198XXXXXXXX`) | ❌ empty — WhatsApp buttons hidden; demo form still works |
| `NEXT_PUBLIC_PHONE` | Contact page | ❌ empty — hidden |
| `NEXT_PUBLIC_CITY` | "Built in …" lines | defaults to Nashik |
| `NEXT_PUBLIC_GOVERNING_LAW_CITY` | Terms §11 jurisdiction | ❌ empty — shows "[City — to be confirmed]" |
| `NEXT_PUBLIC_GRIEVANCE_CONTACT` | Privacy policy grievance officer (DPDP requirement) | ❌ empty — shows a placeholder |
| `NEXT_PUBLIC_SITE_URL` + `SITE_URL` | Canonical URLs, sitemap, OG image, login links in WhatsApp messages | set to `http://localhost:3000` locally; **set to your domain on Vercel** |
| `NEXT_PUBLIC_COMPARE_LAST_REVIEWED` | "Last reviewed" date on /compare | 2026-11-25; update when you re-check competitor facts |

## 2. Operations

- [ ] **Super Admin.** Run `select private.make_platform_admin('your-real-email', 'strong-password');` in the Supabase SQL editor. Then delete the build-time admin `superadmin@connex.test` (Dashboard → Authentication → Users), or change its password.
- [ ] **Demo workspace.** Keep "Demo Realty, Nashik" for sales demos, or suspend or delete it from `/admin`. Change `DEMO_PASSWORD`, or delete the four `@demo-realty.test` users, before giving anyone else Super Admin access.
- [ ] **Cron secret.** Generate a fresh `CRON_SECRET` for production, set it in Vercel, then run `select private.set_cron_secret('<secret>', 'https://your-domain');`. Until `site_url` is registered, Web Push and digest emails are not triggered. In-app reminders and digests still work.
- [ ] **Web Push.** Run `npm run vapid`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT=mailto:you@…`. Without them, notifications are in-app only.
- [ ] **Digest email (optional).** Set `RESEND_API_KEY` and `DIGEST_FROM_EMAIL` after verifying your sending domain in Resend.

## 3. Supabase project settings

- [ ] Authentication → Sign In / Providers → **disable "Allow new users to sign up"**.
- [ ] Authentication → Policies → minimum password length **10**. Enable **leaked-password protection** (Pro plan).
- [ ] Authentication → URL configuration: Site URL = `https://your-domain`; redirect URLs include `https://your-domain/auth/callback`.
- [ ] Authentication → SMTP: add your SMTP (or Resend SMTP) so "Forgot password" emails are delivered. Supabase's built-in mailer is heavily rate-limited.
- [ ] Database → Backups: confirm daily backups. Use point-in-time recovery if you're on Pro.
- [ ] Project is on a paid plan before real customer data (free projects pause after inactivity).
- [ ] Rotate the database password if it was ever shared during the build.

## 4. Legal & compliance

- [ ] **Lawyer review** of `/privacy`, `/terms`, `/dpa` and `/data-policy`. They are v0 drafts written from the blueprint, and each page carries a "v0 pilot terms — under review" banner. Remove the banner from `components/site/prose.tsx` (`DraftBanner`) once they are approved.
- [ ] Appoint a grievance officer and publish their contact (DPDP Act s.8(10)).
- [ ] Confirm the sub-processor list on the DPA page: Supabase (Mumbai), Vercel, optionally Resend.
- [ ] Decide the data-retention period after a customer leaves. The drafts say 30 days.
- [ ] Check the /compare page's competitor facts and update the "last reviewed" date.

## 5. Domain & go-live

- [ ] Add the domain in Vercel. Update `NEXT_PUBLIC_SITE_URL`, `SITE_URL`, the Supabase URLs and `set_cron_secret(…, site_url)`.
- [ ] Submit `https://your-domain/sitemap.xml` in Google Search Console.
- [ ] On a real Android phone and iPhone:
  - install the PWA;
  - test the tel: and wa.me hand-off;
  - test the offline log + sync.
- [ ] Add the GitHub Actions secrets `E2E_SUPABASE_URL`, `E2E_SUPABASE_ANON_KEY`, `E2E_SUPER_ADMIN_EMAIL`, `E2E_SUPER_ADMIN_PASSWORD` and `E2E_DEMO_PASSWORD` to enable the integration, e2e and Lighthouse CI job. Use a **separate staging Supabase project**, not production.
