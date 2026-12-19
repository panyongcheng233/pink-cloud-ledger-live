# Pink Cloud Ledger Live ☁️

**One line:** An AI-run side-hustle cockpit that turns a public $0 ledger into a live break-even dashboard — Monid finds today's opportunities, OpenUI generates the screen.

Built for **Burn The Chat** (Application track, Best Use of Monid).

## Run
```bash
cp .env.example .env   # add keys, never commit them
npm start              # http://localhost:4173
```
No keys? It runs in clearly-labelled DEMO mode.

## How it works
- Enter cost / income / hours → net, $/hour, days to $50 and $1,000, 90-day chart.
- **Monid**: server-side `discover → inspect → run` against `https://api.monid.ai/v1/*` (Bearer `MONID_API_KEY`). Only $0 endpoints are run; the call price is printed on every opportunity card.
- **OpenUI**: server-side gateway `https://api.thesys.dev/v1` with `THESYS_API_KEY` generates the dashboard layout; keys never reach the browser.
- Click an opportunity card → the whole ledger recomputes instantly.

## Honesty
Real ledger, real numbers: $0 received at launch. Demo data is labelled demo. No income is promised.
