# Connex REST API v1

Server-to-server API for pushing leads in from your website, dialer or other tools. Every key belongs to exactly one workspace and can only see that workspace's data.

- **Base URL:** `https://<your-connex-domain>/api/v1`
- **Auth:** `Authorization: Bearer cx_…` (or `X-API-Key: cx_…`). Keys are created by the workspace **owner** in *Settings → Integrations*, shown **once**, and stored only as a SHA-256 hash. Revoke a key there at any time.
- **Format:** JSON in, JSON out. Unknown fields are rejected (422) — this is deliberate so mistakes surface early.
- **Money:** integer **minor units** (paise for INR, cents for USD, pence for GBP). ₹75 L = `750000000`.
- **Phones:** any common format; normalised to E.164. Default country is India; send `phone_country` (ISO-2, e.g. `"GB"`) for others.
- **Rate limit:** 120 requests per minute per key → `429`.
- **Never send keys to browsers.** Use the hosted/embedded lead form (`/f/<token>`) for public websites.

## Errors

```json
{ "error": { "status": 422, "title": "Validation failed", "detail": [{ "path": "phone", "message": "Indian mobile numbers have 10 digits" }] } }
```

| Status | Meaning |
|---|---|
| 400 | Body is not valid JSON / other bad request |
| 401 | Missing, invalid or revoked key |
| 403 | Workspace is read-only (expired) or paused |
| 404 | Lead not found in this workspace |
| 409 | A lead with this phone already exists |
| 413 | Body larger than 100 KB |
| 422 | Validation failed (`detail` lists fields) |
| 429 | Rate limited |

## POST /leads — create a lead

```bash
curl -X POST https://<domain>/api/v1/leads \
  -H "Authorization: Bearer $CONNEX_KEY" -H "Content-Type: application/json" \
  -d '{"name":"Asha Kulkarni","phone":"98765 43210","source":"Website form","budget_max":750000000,
       "property_type":"apartment","bhk":"2","consent":true,"consent_channel":"web_form"}'
```

| Field | Type | Notes |
|---|---|---|
| `name` | string 2–80 | required |
| `phone` | string | required |
| `phone_country` | ISO-2 | default `IN` |
| `email` | email | |
| `source` | string | must match a source name in Settings (case-insensitive) |
| `stage` | `new` `contacted` `site_visit` `negotiation` `dormant` | default `new` (Won/Lost need closing details — use the app) |
| `owner_email` | email | must be an active member; otherwise unassigned |
| `budget_min`, `budget_max` | integer minor units | |
| `property_type` | `apartment` `independent_house` `plot` `commercial_shop` `commercial_office` `other` | |
| `bhk` | `1` `1.5` `2` `2.5` `3` `3.5` `4` `4+` | |
| `notes` | string ≤ 5000 | |
| `consent` | boolean | records a consent entry (only send `true` if the person actually agreed) |
| `consent_channel` | `call` `whatsapp` `sms` `email` `web_form` `in_person` `other` | |

`201` → `{ "data": { …lead } }`. `409` if the phone already exists.

## GET /leads — list leads

`GET /leads?limit=50&offset=0&updated_since=2026-11-01T00:00:00Z` (limit ≤ 200), newest-updated first.

## POST /leads/{id}/contact-events — append to the Contact Ledger

```json
{ "id": "6b0d…(your UUID, optional, makes retries safe)", "channel": "call", "outcome": "connected",
  "direction": "outbound", "note": "Discussed 2BHK options", "occurred_at": "2026-11-25T10:15:00+05:30" }
```

`channel`: `call` `whatsapp` `sms` `email` `visit` `walkin` `note`. `outcome`: `connected` `no_answer` `busy` `wrong_number` `interested` `not_interested` `visit_booked` `callback_requested` `message_sent` `message_replied`.
Entries are permanent (no update/delete). Re-sending the same `id` returns `200` with `"duplicate": true` instead of creating a second entry. Non-note events update the lead's last-contacted and first-response times.

## POST /rival-listings — add a rival listing (facts only)

```json
{ "agency": "CityScape Properties", "location": "College Road", "property_type": "apartment", "bhk": "2",
  "area_sqft": 950, "price": 620000000, "observed_at": "2026-11-20", "source_type": "partner", "source_note": "Weekly partner sheet" }
```

`source_type`: `own_observation` `client_provided` `partner` `licensed` `public_register`. The `portal_manual` source cannot be used via the API. There are **no** fields for seller names, phone numbers, descriptions, photos or URLs, by design (see the Data Sources Policy). Unknown agencies and locations are created.

## Webhooks (outbound)

Configure in *Settings → Integrations* (owner). Events: `lead.created`, `stage.changed`. Connex POSTs JSON:

```json
{ "event": "stage.changed", "org_id": "…", "sent_at": "2026-11-25T10:20:00Z",
  "data": { "lead_id": "…", "from": "contacted", "to": "site_visit", "changed_at": "…" } }
```

Headers: `X-Connex-Event`, `X-Connex-Delivery` (unique id — use it to de-duplicate), `X-Connex-Signature: sha256=<hex HMAC-SHA256 of the raw body using the webhook secret>`.
Respond `2xx` within 5 s. Failures are retried **3 times** with exponential backoff (1, 4, 16 minutes); every attempt is visible in the delivery log. Only `https://` URLs are accepted.

Verify the signature (Node):

```js
import crypto from "node:crypto";
const expected = "sha256=" + crypto.createHmac("sha256", process.env.CONNEX_WEBHOOK_SECRET).update(rawBody).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers["x-connex-signature"]));
```

## Public lead form (no key needed)

Each workspace has a hosted form at `/f/<token>` (rotate the token in *Settings → Integrations* to invalidate old links). Embed it:

```html
<iframe src="https://<domain>/f/<token>?embed=1" style="width:100%;max-width:520px;height:640px;border:0" title="Enquiry form" loading="lazy"></iframe>
```

Submissions create a lead with source *Website form*, a consent record with the notice version shown, and notify owners and managers. The form is rate-limited and has a honeypot field.
