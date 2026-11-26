# Manual QA checklist

Run this against a production build (`npm run build && npm start`) with the seeded demo workspace. Results go in `docs/QA-RESULTS.md`.

Many checks are automated, either by `scripts/qa-sweep.mjs` (marked **[sweep ID]**) or by an e2e or integration test (marked **[test]**). Do the rest by hand.

## A. Public website

1. Home page loads at 360, 768, 1024 and 1440 px with no horizontal scrolling and no broken images.
2. Every page has exactly one H1, a `<title>` containing "Connex", and a meta description.
3. No page shows "Pricing", "₹499", "₹999", "$19", "$39", "free trial" or the word "Live".
4. `/pricing`, `/signup` and `/trial` return a real 404, not a redirect.
5. Every CTA says "Book a demo" and goes to `/demo`.
6. The mobile menu opens, closes on Escape (focus returns to the menu button), and its links work.
7. Book a demo: empty submit shows inline errors and keeps the typed values.
8. Book a demo: a valid submit shows the thank-you state, and the request appears in `/admin/demo-requests`.
9. The 6th demo submit from one IP within an hour is refused with a friendly message.
10. Data policy: the takedown form submits, and the request appears in the admin console.
11. Privacy, Terms, DPA and Data policy show the "v0 pilot terms — under review" banner and processor/fiduciary roles.
12. Missing business details are hidden or shown as "[… — to be confirmed]"; no fake email anywhere.
13. `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, `/opengraph-image` and the icons all respond correctly.
14. Lighthouse mobile scores are ≥ 90 / 95 / 95 / 95 on `/`, `/how-it-works`, `/demo` and `/login`.

## B. Auth & access

15. `/app` and `/admin` redirect to `/login` when signed out.
16. A wrong password shows a generic error; repeated failures are throttled and audited.
17. A new owner signs in with a temporary password, is forced to change it (minimum 10 characters), then sees onboarding.
18. A workspace owner cannot open `/admin`.
19. An agent sees "You don't have access" on admin-only settings sections.
20. An agent cannot see other agents' leads, Export or the team leaderboard.
21. A suspended workspace can't sign in; an expired one is read-only but can still export.

## C. Leads & contact

22. The Call button is a `tel:+91…` link; after returning, the outcome sheet opens.
23. WhatsApp opens a composer with template text, then `wa.me/<number>?text=…`, then the outcome sheet ("logged by …").
24. Quick-add needs only name, phone and source; available from the header and the mobile FAB.
25. Entering an existing phone number warns with a link to the existing lead.
26. Budget accepts "75L", "1.2 Cr" and "7500000", shows ₹75 L / ₹1.2 Cr, and rejects negatives inline.
27. Logging an outcome takes ≤ 3 taps; the entry shows user, time, channel and outcome, and has no edit or delete.
28. A correction creates a new entry linked to the original.
29. A new lead shows "Due in …" inside the SLA and moves to Not contacted after it; logging clears it.
30. A follow-up preset creates a task that appears in Today; snooze and complete work; overdue shows red.
31. Due follow-ups produce a notification within 5 minutes (pg_cron `notify_due_tasks`).
32. Kanban: moving to Won requires price, type, location and date; moving to Lost requires a reason.
33. Two tabs editing the same lead: the second save says "This lead changed — reload".
34. Bulk select → assign / stage / delete asks for confirmation and writes the audit log.
35. Leads list pagination, sort, filters and saved views all work; counts match the Overview KPIs.
36. Offline: log an outcome; the sync chip shows it queued; back online, it syncs exactly once.
37. Offline: reloading Today shows the cached app shell, not a browser error page.

## D. Import

38. Messy CSV: headers auto-map, invalid rows are listed with reasons, and the error CSV downloads.
39. The duplicate preview offers skip / update / create for each duplicate; counts are correct.
40. A 3,000-row import finishes in under 2 minutes; undo removes only that import's rows.

## E. Market intel & quotes

41. Add listing requires agency, type, pocket, price, date seen and source; there are no seller, phone, photo or URL fields.
42. Rows show the source and "seen N d ago"; rows older than 30 days are greyed out and excluded from bands.
43. Price bands appear only with ≥ 3 fresh entries; otherwise "Not enough data".
44. `portal_manual` stays hidden until the owner enables it and ticks the acceptance.
45. Quote with evidence: matching listings from the last 60 days; median, low and high are correct; excluding a row updates them.
46. The quote PDF downloads with sources, dates, disclaimer and correct ₹ glyphs, with no overlapping columns.
47. The share link opens without login; after revoking, it returns 404.

## F. Reports & search

48. The Overview KPIs (Total, Active, Hot, New this week, Not contacted) each link to a list with the same count.
49. Reports match the reference formulas (funnel, visit → close, leak, sources, leaderboard, contact gap, response time).
50. The date-range filter changes the numbers; CSV export downloads.
51. Global search (⌘/Ctrl + K) finds a lead by name, full phone and last 4 digits, plus agencies and locations; server time < 300 ms.

## G. Settings, privacy & admin

52. The workspace logo upload is downscaled and appears in the shell and the PDF.
53. Stages, sources, reasons, locations (including merge) and templates support add / rename / reorder.
54. Team: adding a member beyond the seat limit is blocked with a clear message.
55. Consent: the public form records the consent text version; withdrawal disables WhatsApp with an explanation.
56. Data & privacy: workspace export downloads; erasure and deletion requests are recorded and appear in `/admin`.
57. The audit log shows logins, failed logins, exports, stage changes, consent changes, API keys, settings and imports; it is filterable and read-only.
58. API keys: create (shown once), use, and revoke; webhooks are signed and their deliveries logged.
59. Super Admin: create a workspace → credentials screen → "Copy WhatsApp message".
60. Super Admin: edit status, seats and valid-until (+30 / +90 / +365), add payment log entries, reset the owner password.
61. Super Admin stats show counts only, with no lead contents.

## H. Quality bar

62. Every app page loads with no console errors or warnings at 360, 768, 1024 and 1440 px.
63. The security headers are present: CSP, HSTS, X-Frame-Options DENY (except `/f/*`), Referrer-Policy, Permissions-Policy and nosniff.
64. Unknown URLs, unknown form tokens and unknown share tokens return a friendly 404.
65. The REST API without a key returns 401 JSON; the cron routes without the secret are refused.
66. Keyboard only: you can sign in, open the search, and log an outcome; focus is visible; every form control has a label.
67. Unit, integration and e2e suites all pass, along with lint and typecheck.
