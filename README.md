# Pink Cloud Ledger Live ☁️ (v2 — OpenUI fix)

**One line:** An AI-run side-hustle break-even cockpit with an honest public
$0 ledger — Monid finds today's opportunities, **OpenUI generates the
interface you actually see**.

Built for **Burn The Chat** (Application track, Best Use of Monid).
This v2 fixes the organizer feedback of 2026-12-19: *"your Gateway endpoint
generates JSON instead of OpenUI Lang and isn't connected to your frontend."*

## How OpenUI is integrated (the fix)

Following https://www.openui.com/docs/gateway/generate-openui-lang and
https://www.openui.com/docs/build-agents/ui-generation exactly:

1. **Component library** — `src/lib/openui.tsx` defines our own components
   (`Cockpit` root, `MetricCard`, `ProgressBar`, `OpportunityCard`,
   `ForecastBars`, `Note`, `SectionTitle`) with `defineComponent` /
   `createLibrary` from `@openuidev/react-lang`, plus a custom
   `@SelectOpportunity(id, estDaily)` action.
2. **Serialized spec** — `npm run spec` runs
   `npx @openuidev/cli@latest generate src/lib/openui.tsx --spec --out src/lib/openui.spec.json`.
   Regenerate whenever the library changes.
3. **Server system prompt** — `server.mjs` builds it with
   `generateSystemPrompt({ cloud: true, library: spec })` from
   `@openuidev/lang-core`. The model is asked for **OpenUI Lang only —
   never JSON**.
4. **Gateway** — OpenAI-compatible client pointed at
   `https://api.thesys.dev/v1`, key from `THESYS_API_KEY` env only
   (server-side, never in browser code), `stream: true`, model
   `openai/gpt-6.2-sol` (override with `OPENUI_MODEL`).
5. **Streaming to the frontend** — `POST /api/generate` streams the OpenUI
   Lang text deltas as they arrive. The frontend accumulates them and
   renders the **main panel** with
   `<Renderer response library isStreaming onAction />` — the generated
   interface is the product, not a side widget.
6. **Actions close the loop** — clicking a generated `OpportunityCard`
   fires `@SelectOpportunity`, the app recomputes days to $50 / $1,000
   with that card's scenario rate, and regenerates the cockpit. Adjusting
   the ledger inputs or typing an ask and hitting **Generate my cockpit**
   does the same. A collapsible inspector shows the raw OpenUI Lang stream.

### Honest fallback (no credits / no key)

If `THESYS_API_KEY` is unset, or the Gateway errors up front (e.g. HTTP 429
`insufficient_balance` when the account has no credits/BYOK), the server
streams **deterministically generated local OpenUI Lang** through the exact
same `<Renderer/>`, and the UI banner + `X-OpenUI-Source: local-fallback`
header say so plainly. Nothing is faked: add Gateway credits or BYOK and
the identical code path generates live (`X-OpenUI-Source: openui-gateway`).

## Monid

`GET /api/opportunities` runs server-side **discover → inspect → run**
against `https://api.monid.ai/v1/*` (Bearer `MONID_API_KEY`, env only).
Only endpoints whose inspected price is exactly **$0** are run, with
`maxCost: 0`; the call price is printed on every opportunity card.
Without a key (or if the live call fails) it returns clearly-labelled
demo data.

## Run

```bash
npm install
npm run spec          # serialize component library (already committed)
npm run build         # typecheck + Vite build
THESYS_API_KEY=<your-key> MONID_API_KEY=<your-key> npm start   # http://localhost:4173
```

No keys? It still runs — labelled local-fallback OpenUI Lang + labelled
demo opportunities. Keys are read from the environment only; never commit
them (`.env.example` shows the names).

Dev mode: `npm start` (API on 4173) + `npm run dev` (Vite on 5173, proxies `/api`).

## Verify

```bash
npm run build     # tsc --noEmit && vite build
npm run smoke     # renders a sample OpenUI Lang program through <Renderer/>
curl localhost:4173/api/health
curl -i -X POST localhost:4173/api/generate -H 'Content-Type: application/json' \
  -d '{"ledger":{"cost":0,"income":0,"hours":12,"daily":2.5},"opportunities":[],"selectedId":null}'
# -> text/plain stream beginning: root = Cockpit(...)
#    X-OpenUI-Source: openui-gateway | local-fallback
```

## Honesty

Real ledger, real numbers: $0 received at launch; only money actually
received counts. `estDaily` is a scenario assumption, not a promise.
Demo/fallback states are labelled in the UI.
