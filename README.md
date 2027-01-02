# Field Sales: Territory Map & CRM

A field sales app for equipment dealers. It puts the territory coverage map and the account record in one place, with five tabs: Coverage, Accounts & Activity, Route Planner, Follow-ups & Quotes, and a manager Scorecard. Tap a customer for a pre-visit briefing built for phones.

**Live demo:** [https://map.jmottram-ai.com](https://map.jmottram-ai.com)
**Portfolio:** [https://jmottram-ai.com](https://jmottram-ai.com)
**Write-up:** [How the Field Sales app works for equipment dealer reps](https://jmottram-ai.com/tools/field-sales/)

![Field Sales app moving from the coverage map through accounts, the route planner, and the manager scorecard](docs/demo.gif)

Every account, contact, quote, and figure is synthetic. City locations use public geography so pins land in the right states.

**Demo Mode is the default and costs $0 to run.** Anyone can try the live app with no API key. Visitors who want live LLM narrative can optionally bring their own OpenAI or Anthropic key (BYOK).

![Coverage map dashboard](docs/preview-desktop.png)

## Field Sales suite

The app combines the territory coverage map and the field sales CRM into one app with five tabs: **Coverage**, **Accounts & Activity**, **Route Planner**, **Follow-ups & Quotes**, and **Scorecard** (manager view).

### Mobile-first design

- **Prominent navigation.** A labeled, icon tab bar with a clear active state sits directly under the header on desktop (sticky while scrolling). On phones it becomes a fixed bottom bar with five large thumb targets.
- **Region zoom.** Choosing a coverage region, a Route Planner territory, or a branch on Accounts & Activity fits the map tightly to that area. Markers are drawn at equal size, labels that would collide are left out (tap a marker for the full name), and a bar shows the count and a "Show all regions" reset.
- **Customer briefing card.** A marker on the Coverage map, **View briefing** on Route Planner, a Follow-ups & Quotes row, or a Near me chip opens a pre-visit / on-site briefing: a side panel on desktop and a bottom sheet on phones that expands to full height (button or swipe). On Coverage and Route Planner, a selected location can show that location's YTD revenue versus last year and its share of the account, with a **This location** / **Whole account** switch. A Follow-ups & Quotes briefing shows whole-account figures. Last visit, open tickets and work orders, and open quotes stay whole-account and keep the same statuses as Service Coordinator (Lone Star Pipeline Services: 12 open = 8 tickets + 4 work orders). Rule-based **Talking points** (for example "1 WO Waiting for Parts, give an update.") and quick actions **Log visit**, **Call**, **Directions**, and **Open in Service Coordinator** sit at the top, with a link to Accounts & Activity.
- **Near me (simulated).** The Route Planner lists the five nearest accounts from a simulated rep location (branch city). No device location is requested.
- **Follow-ups & Quotes.** Follow-ups and the quote log moved off the Scorecard onto their own tab (?view=followups), with overdue / next-7-days and quote status filters. Switching to **Inside Sales — Quotes Only** lands on this tab.
- **Manager Scorecard.** Team KPIs (revenue YTD vs synthetic target, pipeline value, quote win rate, visits per week, follow-up compliance), revenue YTD vs target by branch, a rep leaderboard (one synthetic rep per branch), and branch activity and service load. All figures are derived from the synthetic data.

### Customer satellite locations

Each dot on the default map is a customer's corporate office. The 30 customers have 102 synthetic satellite locations (2–5 each), such as yards, shops, quarries and plants.

- **Select a customer** on the Coverage or Route Planner map to dim every other account and show its satellites as hollow diamonds. The map zooms to that customer's locations and the three nearest other offices. **Clear customer** restores the corporate-only map.
- **On phones**, tapping a dot keeps the map in view and shows a compact bar under it with the location's YTD and change versus last year, **View briefing** and **Clear**. On Coverage the bar has no route button. On Route Planner the bar also has **+ Route** (or the stop number to remove it), including on desktop after a map click. A tap selects the nearest marker within 22px.
- **Location YTD.** Selecting a satellite or corporate office on Coverage or Route Planner can show that location's synthetic YTD revenue, last year's YTD, the percent change, and its share of the account. Those location figures add up to the account total. Prospects with no revenue show "No revenue yet". Uploaded accounts have no satellites and no switch.
- **Select a region** to see every corporate office and satellite in it. Each satellite belongs to the coverage region and branch territory of its own state. With a customer also selected, the zoom holds and a note counts any of that customer's satellites outside the region.
- **Route to any location.** Stops are added in Route Planner from its map or the selector, or from Accounts & Activity. Corporate offices and satellites can both be stops, including several for one customer. Mileage and the Google Maps, Apple Maps and Waze links use each stop's own address or coordinates. Briefings do not add or remove stops.
- **Shortest order.** Stops stay in the order added until this button is pressed. Stop #1 stays fixed; the rest are reordered exactly (Held–Karp) up to 11 stops, and by nearest neighbor plus 2-opt above that. A route is never made longer.
- Satellites live in `public/locations.js`, separate from the account list. Location YTD figures are synthetic and add up to the account total. Account, revenue, ticket, CRM and scorecard totals are unchanged. Uploaded customers have no satellites.
- `node scripts/territory-mileage.mjs` prints the per-territory comparison of the shortest route among corporate offices only versus among all locations.

The suite covers **26 accounts + 4 new prospects · 6 branches** (Midwest North, Midwest Central, Southeast Piedmont, Southeast Gulf, South Central, Mountain West). Those counts are computed from the dataset. The Coverage tab still maps the 26 customer accounts across the 4 coverage regions. Every address ZIP and phone area code is synthetic and matches the account's city and state.

## The problem

An aftermarket leader or territory rep covers dozens of accounts. Every week the same questions come up:

- Where are we losing **annual parts spend** to online vendors and competitors?
- Which accounts are **skipping PMs**, and will become breakdowns?
- Where are **service tickets stacking up** while parts spend walks out the door?
- Who has **not been visited in months**?
- With five days and one truck, **where do I go first**, and in what order?

This app puts those signals on one map, rolls them into live KPIs, and drafts the answer.

## What it does

| Feature | Details |
|---|---|
| **US coverage map** | Self-contained SVG map (Albers USA projection, Census state outlines). No map tiles, no API keys, no external requests, so it renders instantly. Pins are sized by Parts Opportunity and colored by Risk Level, Parts Opportunity, or Open Tickets. |
| **Filters** | Region, risk level, equipment focus (fleets that are 25%+ excavators, wheel loaders, generators, or skid steers), free-text search, color-by selector. |
| **Live KPI bar** | Accounts shown, Total Parts Opportunity (and recoverable upside), high-risk accounts, open tickets, average PM compliance. All update as filters change. |
| **Account panel** | Click a pin or a table row for Annual Parts Spend, capture vs. target, equipment mix, risk signals, and the operational note. **Fleet size** opens the Fleet & Public Account Profile drawer. **Open tickets** deep-links to that account on [triage.jmottram-ai.com](https://triage.jmottram-ai.com). |
| **Fleet & Public Account Profile** | Deterministic synthetic equipment roster matching fleet size and category counts, demo GPS status (~80% live, ~20% field exceptions), and simulated USDOT/FMCSA, permit, bid, and compliance notes. All of it is labeled synthetic demo data. |
| **Sortable table** | Every metric, sorted either way, in sync with the map. |
| **AI advisor** | Top 3 priority accounts with exact dollar upside and risk signals, parts & PM recovery plays, a weekly field route (Mon-Thu stops grouped by region and ordered nearest-first, Friday follow-ups), and executive risk callouts. |

![AI Territory Prioritization Brief](docs/preview-brief.png)

## Architecture

~~~mermaid
flowchart LR
    U[Browser UI<br/>public/index.html + app.js] -- "GET /" --> A[Workers Static Assets<br/>public/]
    A --> M[(us-map.json<br/>49 state outlines)]
    U -- "GET /api/accounts" --> W[Cloudflare Worker<br/>src/worker.js → api.js]
    U -- "POST /api/analyze<br/>filtered account ids" --> W
    W --> D[(src/accounts.js<br/>26 synthetic accounts)]
    W --> S[scoring.js<br/>risk, upside, priority]
    W --> X{mode?}
    X -- "demo (default, $0)" --> B[brief.js<br/>deterministic rules engine]
    X -- "live (BYOK)" --> P[scrub.js<br/>redact PII + secrets]
    P --> O[OpenAI Chat Completions<br/>JSON mode]
    P --> N[Anthropic Messages]
    O --> G[mergeLiveBrief<br/>narrative only]
    N --> G
    B --> R[Structured brief JSON]
    G --> R
    R --> U
~~~

The Worker has no database, KV, or stored secrets. Only `/api/*` runs the Worker first (`run_worker_first`); everything else is served straight from static assets.

## Demo Mode vs. BYOK Live AI

| | Demo Mode (default) | Live AI Mode (BYOK) |
|---|---|---|
| API key | None | Visitor's own OpenAI or Anthropic key |
| Cost to the site owner | **$0** | **$0** (the visitor's provider bills their own key) |
| Engine | Deterministic scoring and templates over the filtered slice | LLM writes the narrative on top of the same deterministic numbers |
| Same input, same output? | Yes | No |
| Dollar figures & rankings | Computed in code | Still computed in code. The merge step ignores model-invented ids and numbers |
| Free-text focus question | PII-scrubbed, never sent anywhere | PII-scrubbed before the model call |

**How BYOK keys are handled:** the key travels in the request body of that single `POST /api/analyze`, is used for one upstream call, and is never stored, logged, or echoed back. Upstream error bodies are not forwarded either (they can contain key fragments). The UI keeps the key in a password field in memory only.

**PII scrubbing** (`src/scrub.js`) redacts emails, phone numbers, SSNs, card numbers, street addresses, and pasted API keys or bearer tokens from every free-text field before it reaches a model, and reports how many redactions it made.

## How the numbers work

| Metric | Definition |
|---|---|
| **Parts Opportunity** | `annual parts spend × (100 − capture%)`: annual parts spend not captured today |
| **12-month upside** | `annual parts spend × (target − capture%)`, where target = capture + 20 points, capped at 85% |
| **Risk score (0-100)** | 30% capture shortfall + 25% PM shortfall + 20% open tickets (12+ = max) + 25% visit staleness (90+ days = max) |
| **Risk tier** | high ≥ 50 · medium ≥ 30 · low otherwise |
| **Call priority** | 50% upside (vs. the biggest upside in the territory) + 50% risk score |

## Run it

~~~bash
npm install
npm test            # node --test
npm run dev         # wrangler dev on http://localhost:8787
npm run deploy      # wrangler deploy (needs your own Cloudflare login)
npm run build:map   # optional: regenerate public/us-map.json from us-atlas
~~~

Needs Node 20+. The tests cover the dataset schema and bounds, scoring and prioritization math, the filters and KPI roll-ups, the PII scrubber, every Worker API route including error handling, the BYOK request/response path with a mocked provider, a geometry check that **every pin projects inside its own state**, the Annual Parts Spend label, the deterministic fleet roster and GPS mix, the synthetic public-record profile, the Open Tickets triage deep-link, and a firewall test asserting the repo contains no employer terms.

## Project layout

~~~text
public/            static UI: index.html, app.js, styles.css, us-map.json, shared filters.js + projection.js + fleet.js
src/worker.js      Worker entry (delegates to api.js)
src/api.js         routing, validation, /api/accounts, /api/analyze
src/accounts.js    26 synthetic accounts; the Field Sales suite adds 4 new prospects (30 records across 6 branches)
src/scoring.js     risk, upside, priority
src/brief.js       Demo Mode brief engine (priorities, plays, weekly route, callouts)
src/live.js        BYOK provider calls + merge of model narrative into the brief
src/scrub.js       PII / secret redaction
scripts/           build-map.mjs (state outlines from us-atlas, verifies projection)
tests/             node:test suites
~~~

## Data & credits

- Satellite locations, their street addresses and phone numbers are invented. ZIP codes and coordinates are public geography.
- Accounts, figures, notes, fleet rosters, GPS pings, and public-record profiles are invented for this demo.
- State outlines: US Census cartographic boundaries via the [`us-atlas`](https://github.com/topojson/us-atlas) package (ISC license), processed with `d3-geo` and `topojson-client`.

## License

MIT
