# Deploy Connex (free, no domain needed)

## One click

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FDevendra27-dev%2FConnex&project-name=connex-crm-mumbai&framework=nextjs)

1. Open the button above, signed in to Vercel.
2. If asked, let Vercel's GitHub app access the **Connex** repository.
3. Keep the project name **connex-crm-mumbai** and click **Deploy**. You do not need to add any environment variables: every public setting is in `.env.production`.
4. About 2 minutes later the site is live at **https://connex-crm-mumbai.vercel.app**. If Vercel shows a different address, tell Claude or change `NEXT_PUBLIC_SITE_URL` / `SITE_URL` in `.env.production`.

Every push to `main` redeploys automatically.

## Optional extras (Vercel → Project → Settings → Environment Variables)

| Variable | Enables |
|---|---|
| `CRON_SECRET` | Web Push and digest-email schedules. After setting it, run in the Supabase SQL editor: `select private.set_cron_secret('<same secret>', 'https://connex-crm-mumbai.vercel.app');` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone/browser push notifications (`npm run vapid` generates a pair). Redeploy after adding. |
| `RESEND_API_KEY`, `DIGEST_FROM_EMAIL` | Evening email digest |

Without these, in-app notifications, reminders and digests still work.

## Supabase settings (dashboard → Authentication)

- **URL configuration:** Site URL = `https://connex-crm-mumbai.vercel.app`; add `https://connex-crm-mumbai.vercel.app/**` to Redirect URLs.
- **Sign In / Providers:** turn **off** "Allow new users to sign up". Workspaces are created only from `/admin`.
