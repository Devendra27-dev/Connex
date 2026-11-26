# Report definitions

Every report is computed in Postgres (`supabase/migrations/20261125000004_features.sql`) and has a TypeScript reference implementation in `lib/reports.ts`.

- `tests/unit/reports.test.ts` checks the formulas against a hand-built fixture.
- `tests/integration/reports.test.ts` checks that the SQL output equals the reference output, number for number, on the seeded demo workspace for two date ranges (AC20).

**Common rules**

- **Date range.** `[from, to)`, where `from` is 00:00 on the start date and `to` is 00:00 on the day after the end date, both in the workspace timezone (default Asia/Kolkata).
- **Cohort.** Leads that are not deleted and not marked as duplicates, with `created_at` in the range. The cohort is optionally limited to one owner.
- **Agents.** Agents see only their own leads. Every report function is `SECURITY INVOKER`, so row-level security applies.
- **Percentages.** Rounded half-up to 1 decimal place.
- **Contact.** Any ledger entry except a `note`.

| Report | Definition |
|---|---|
| **Funnel conversion by stage** | For each stage *s*: `reached(s)` is the number of cohort leads with at least one `stage_history` row whose `to_stage_id = s`. Percentage = `reached(s) ÷ cohort`. A lead counts towards every stage it passed through. |
| **Visit-to-close** | `visited` = cohort leads with at least one site visit whose status is `visited`. `won` = those leads whose current stage kind is Won and whose `won_at` date is within the range. Rate = `won ÷ visited`. Both counts are shown. |
| **Where deals leak** | Leads currently in Lost or Dormant whose most recent move into that stage happened within the range. Each is grouped by the **last open stage** it was in (from `stage_history`). Lost leads are also grouped by lost reason. |
| **Source performance** | For each source over the cohort: leads; contacted (`first_response_at` set) and contacted %; visits (visits with status `visited` on those leads); won (current stage kind Won); win rate = won ÷ leads. There is no spend column in V1. |
| **Agent leaderboard** (owner/manager only) | For each active member: **leads** = cohort leads they own. **Contacts** = non-note ledger entries they logged with `occurred_at` in range. **Within SLA %** = share of their cohort leads whose `first_response_at − created_at ≤ SLA hours`. **Visits** = visits where they are the agent, status `visited`, scheduled in range. **Won** = leads they own that are Won with `won_at` in range. **Median first response** is in minutes. |
| **Contact gap (now)** | Open-stage leads where `last_contacted_at` is null, `created_at < now − SLA` and the lead isn't flagged invalid, divided by all open-stage leads. Shown overall and per owner. |
| **Contact gap (daily trend)** | For each day *d* in the range: among cohort leads created at least SLA hours before the end of *d*, the share with no first contact by the end of *d*. |
| **Response time** | `first_response_at − created_at` in minutes, over cohort leads that have a first response. Shows the median and p90 (`percentile_cont`, linear interpolation), the number never contacted, and buckets: <15 min, 15–60 min, 1–2 h, 2–24 h, >24 h. |

## Overview KPIs (AC21)

All KPIs call `count_leads(org, filter)`, which runs the same `lead_ids_matching` predicate that the Leads list uses. As a result, each KPI always equals the count of the Leads view it links to (tested in `tests/integration/leads-logic.test.ts`).

| KPI | Filter / view |
|---|---|
| Total leads | `{}` — not deleted |
| Active | `view=active` — stage kind `open` (New, Contacted, Site Visit, Negotiation) |
| Hot | `view=hot` — open **and** (`is_hot` or stage key `negotiation`) |
| New this week | `view=created_week` — `created_at ≥ now − 7 days` |
| Not contacted now | `view=not_contacted` — open, not invalid, and either never contacted with `created_at < now − SLA`, or `last_contacted_at < now − no_contact_days` |
| Contacted today % | Active leads with `last_contacted_at ≥` start of today (workspace timezone) ÷ active leads |
| Pipeline by stage | `count_leads({stage_ids:[s]})` for each stage; the budget total is the sum of `coalesce(budget_max, budget_min)` |

## Price bands

- **Window.** Rival listings observed in the last 60 days, `status = active`, not removed.
- **Staleness.** Entries older than 30 days are stale and excluded unless "include stale" is turned on.
- **Groups.** Property type × pocket. Each group shows `n`, p25, median and p75 (`percentile_cont`), plus low and high.
- **Minimum size.** Bands are displayed only when `n ≥ 3`; otherwise the row reads "Not enough data (n of 3 needed)".
- **Trend.** Shown only when both the current window and the previous 60 days have `n ≥ 3`. It is the sign of the change in median.
