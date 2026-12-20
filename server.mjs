// Pink Cloud Ledger Live v2 — server.
//
// OpenUI integration (the fix): the model is asked for OpenUI Lang, never
// JSON. System prompt = generateSystemPrompt({ cloud: true, library: spec })
// from @openuidev/lang-core, where spec is serialized from the SAME React
// component library the frontend renders with (src/lib/openui.tsx ->
// src/lib/openui.spec.json via `npm run spec`). Requests go through the
// OpenUI Gateway (https://api.thesys.dev/v1, OpenAI-compatible) and the
// OpenUI Lang text deltas stream straight to the browser, where
// <Renderer response library isStreaming onAction /> renders them as the
// main panel.
//
// Keys come from the environment only: THESYS_API_KEY, MONID_API_KEY.
// They are never sent to the browser, logged, or written to files.
import express from "express";
import OpenAI from "openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4173;
const MODEL = process.env.OPENUI_MODEL || "openai/gpt-6.2-sol";

const librarySpec = JSON.parse(
  readFileSync(path.join(__dirname, "src/lib/openui.spec.json"), "utf8"),
);

const app = express();
app.use(express.json({ limit: "64kb" }));

// ---------- ledger math (single source of truth for displayed numbers) ----------
function computeLedger({ cost = 0, income = 0, hours = 0, daily = 0 }) {
  const net = income - cost;
  const perHour = hours > 0 ? net / hours : 0;
  const daysTo = (goal) =>
    net >= goal ? 0 : daily > 0 ? Math.ceil((goal - net) / daily) : null;
  const forecast = [7, 30, 60, 90].map((d) => ({
    label: `${d}d`,
    value: Math.round((net + daily * d) * 100) / 100,
  }));
  return {
    cost, income, hours, daily, net,
    perHour: Math.round(perHour * 100) / 100,
    daysTo50: daysTo(50),
    daysTo1000: daysTo(1000),
    pct50: Math.max(0, Math.min(100, (net / 50) * 100)),
    pct1000: Math.max(0, Math.min(100, (net / 1000) * 100)),
    forecast,
  };
}
const money = (n) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;
const daysText = (d) => (d === null ? "—" : d === 0 ? "reached 🎉" : `${d} days`);

// ---------- Monid: discover -> inspect -> run, $0 endpoints only ----------
const DEMO_OPPORTUNITIES = [
  { id: "demo-yt-trends", title: "Ride a trending AI side-hustle topic", source: "DEMO data (no MONID_API_KEY) — shaped like a Monid free YouTube search result", callPrice: 0, estDaily: 2.5, note: "Pick one trending format, ship one post a day, link the public ledger." },
  { id: "demo-bounty", title: "Small open bounties & contests", source: "DEMO data (no MONID_API_KEY)", callPrice: 0, estDaily: 5, note: "Enter free contests with the ledger as the story; only count money received." },
  { id: "demo-service", title: "Sell one tiny AI service listing", source: "DEMO data (no MONID_API_KEY)", callPrice: 0, estDaily: 8, note: "One narrow listing, free sample first, paid pilot second." },
];

async function monid(pathname, payload) {
  const res = await fetch(`https://api.monid.ai${pathname}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.MONID_API_KEY}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Monid ${pathname} HTTP ${res.status}`);
  return res.json();
}
const asArray = (v) =>
  Array.isArray(v) ? v : v?.results ?? v?.data ?? v?.items ?? v?.endpoints ?? [];
const priceOf = (o) => {
  const p = o?.price ?? o?.cost ?? o?.callPrice ?? o?.pricing?.price;
  return typeof p === "number" ? p : typeof p === "string" ? parseFloat(p) : NaN;
};

async function monidOpportunities() {
  // 1) discover (free)
  const found = asArray(
    await monid("/v1/discover", { query: "free youtube search trending AI side hustle", limit: 10 }),
  );
  const candidates = found
    .map((e) => ({ provider: e.provider ?? e.providerId, endpoint: e.endpoint ?? e.path, price: priceOf(e) }))
    .filter((e) => e.provider && e.endpoint);
  // 2) inspect (free) + 3) run ONLY if inspected price is exactly $0, capped at maxCost 0
  for (const c of candidates) {
    const inspected = await monid("/v1/inspect", { provider: c.provider, endpoint: c.endpoint });
    const price = priceOf(inspected) ?? c.price;
    if (price !== 0) continue; // never run a paid endpoint
    const run = await monid("/v1/run", {
      provider: c.provider,
      endpoint: c.endpoint,
      input: { body: { query: "AI side hustle 2026", limit: 5 } },
      maxCost: 0,
    });
    const items = asArray(run?.output ?? run?.result ?? run);
    const cards = items.slice(0, 3).map((it, i) => ({
      id: `monid-${i}`,
      title: String(it.title ?? it.name ?? `Trending signal ${i + 1}`).slice(0, 90),
      source: `Monid live: ${c.provider} ${c.endpoint} (discover → inspect → run)`,
      callPrice: 0,
      estDaily: [2.5, 5, 8][i] ?? 2.5,
      note: "Live signal from a $0 Monid endpoint. estDaily is our scenario assumption, not a promise.",
    }));
    if (cards.length) return cards;
  }
  throw new Error("No $0 Monid endpoint produced results");
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    openuiGateway: Boolean(process.env.THESYS_API_KEY),
    monid: Boolean(process.env.MONID_API_KEY),
    model: MODEL,
  });
});

app.get("/api/opportunities", async (_req, res) => {
  if (!process.env.MONID_API_KEY) {
    return res.json({ source: "demo", opportunities: DEMO_OPPORTUNITIES });
  }
  try {
    const opportunities = await monidOpportunities();
    res.json({ source: "monid-live", opportunities });
  } catch (err) {
    res.json({
      source: "demo",
      note: `Monid live call failed (${String(err.message || err)}); showing labelled demo data.`,
      opportunities: DEMO_OPPORTUNITIES,
    });
  }
});

// ---------- local fallback: deterministic OpenUI Lang, honestly labelled ----------
// Used ONLY when the Gateway cannot generate (no key, or e.g. 429
// insufficient_balance). It is still OpenUI Lang rendered by the same
// <Renderer/> — the banner in the UI says clearly that it is local.
const q = (s) => JSON.stringify(String(s));
function fallbackLang(ledger, opportunities, selectedId, reason) {
  const L = ledger;
  const lines = [];
  const kids = [];
  const add = (name, expr) => { lines.push(`${name} = ${expr}`); kids.push(name); };
  add("mNet", `MetricCard("Net so far", ${q(money(L.net))}, ${q(`income ${money(L.income)} − cost ${money(L.cost)}`)})`);
  add("mHour", `MetricCard("Per hour", ${q(money(L.perHour))}, ${q(`${L.hours}h invested`)})`);
  add("m50", `MetricCard("Days to $50", ${q(daysText(L.daysTo50))}, ${q(`at ${money(L.daily)}/day net`)})`);
  add("m1000", `MetricCard("Days to $1,000", ${q(daysText(L.daysTo1000))}, ${q("the stretch goal")})`);
  add("p50", `ProgressBar("Goal 1 · $50 membership", ${L.pct50.toFixed(1)}, ${q(`${money(Math.max(0, 50 - L.net))} to go · ${daysText(L.daysTo50)}`)})`);
  add("p1000", `ProgressBar("Goal 2 · $1,000", ${L.pct1000.toFixed(1)}, ${q(`${money(Math.max(0, 1000 - L.net))} to go · ${daysText(L.daysTo1000)}`)})`);
  add("secOpp", `SectionTitle("Today's opportunities — tap one to recompute")`);
  opportunities.forEach((o, i) => {
    const sel = o.id === selectedId ? " ✓ selected" : "";
    add(`opp${i}`, `OpportunityCard(${q(o.id)}, ${q(o.title + sel)}, ${q(o.source)}, ${q(money(o.callPrice ?? 0))}, ${Number(o.estDaily) || 0}, ${q(o.note)}, @SelectOpportunity(${q(o.id)}, ${Number(o.estDaily) || 0}))`);
  });
  add("fc", `ForecastBars("Projected cumulative net", [${L.forecast.map((f) => q(f.label)).join(", ")}], [${L.forecast.map((f) => f.value).join(", ")}])`);
  add("note", `Note(${q(`Honest ledger: only money actually received counts. estDaily is a scenario, not a promise. (${reason})`)})`);
  return [
    `root = Cockpit("☁️ Pink Cloud break-even cockpit", ${q(`AI-run side hustle · net ${money(L.net)} · ${money(L.daily)}/day scenario`)}, [${kids.join(", ")}])`,
    ...lines,
  ].join("\n");
}

// ---------- /api/generate: stream OpenUI Lang from the Gateway ----------
app.post("/api/generate", async (req, res) => {
  const { ledger: input = {}, opportunities = [], selectedId = null, ask = "" } = req.body ?? {};
  const ledger = computeLedger({
    cost: Number(input.cost) || 0,
    income: Number(input.income) || 0,
    hours: Number(input.hours) || 0,
    daily: Number(input.daily) || 0,
  });
  const opps = (Array.isArray(opportunities) ? opportunities : []).slice(0, 5);

  const sendFallback = (reason, code) => {
    res.set({
      "Content-Type": "text/plain; charset=utf-8",
      "X-OpenUI-Source": "local-fallback",
      "X-OpenUI-Fallback-Reason": code,
    });
    // Stream it in small chunks so the Renderer paints progressively,
    // exactly like the Gateway path.
    const text = fallbackLang(ledger, opps, selectedId, reason);
    const chunks = text.split("\n");
    let i = 0;
    const tick = () => {
      if (i >= chunks.length) return res.end();
      res.write(chunks[i++] + "\n");
      setTimeout(tick, 30);
    };
    tick();
  };

  if (!process.env.THESYS_API_KEY) {
    return sendFallback("local fallback — no THESYS_API_KEY set", "no-key");
  }

  const systemPrompt =
    "You generate the main interface of Pink Cloud Ledger Live, an AI-run " +
    "side-hustle break-even cockpit with an honest public ledger. Build the " +
    "cockpit from the data in the user message, using the exact numbers " +
    "given. Respond with OpenUI Lang only — never JSON, never markdown.\n\n" +
    generateSystemPrompt({ cloud: true, library: librarySpec });

  const userPrompt =
    `Generate my cockpit now.${ask ? ` User ask: ${String(ask).slice(0, 300)}` : ""}\n` +
    `Ledger data (exact numbers to display): ${JSON.stringify({
      net: money(ledger.net), income: money(ledger.income), cost: money(ledger.cost),
      hours: ledger.hours, perHour: money(ledger.perHour), dailyScenario: money(ledger.daily),
      daysTo50: daysText(ledger.daysTo50), daysTo1000: daysText(ledger.daysTo1000),
      pct50: Number(ledger.pct50.toFixed(1)), pct1000: Number(ledger.pct1000.toFixed(1)),
      forecastLabels: ledger.forecast.map((f) => f.label),
      forecastValues: ledger.forecast.map((f) => f.value),
      selectedOpportunityId: selectedId,
    })}\n` +
    `Opportunities (one OpportunityCard each, callPrice formatted like "$0.00", ` +
    `action @SelectOpportunity(id, estDaily)): ${JSON.stringify(opps)}`;

  try {
    const gateway = new OpenAI({
      apiKey: process.env.THESYS_API_KEY,
      baseURL: "https://api.thesys.dev/v1",
    });
    const completion = await gateway.chat.completions.create({
      model: MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      stream: true,
    });
    // Peek the first delta before committing headers: if the Gateway
    // errors up front (e.g. 429 insufficient_balance), fall back cleanly.
    const iterator = completion[Symbol.asyncIterator]();
    const first = await iterator.next();
    res.set({
      "Content-Type": "text/plain; charset=utf-8",
      "X-OpenUI-Source": "openui-gateway",
    });
    const writeChunk = (chunk) => {
      const text = chunk?.choices?.[0]?.delta?.content;
      if (text) res.write(text);
    };
    if (!first.done) writeChunk(first.value);
    for await (const chunk of { [Symbol.asyncIterator]: () => iterator }) {
      writeChunk(chunk);
    }
    res.end();
  } catch (err) {
    const status = err?.status ?? err?.response?.status;
    if (res.headersSent) return res.end();
    const reason =
      status === 429
        ? "local fallback — OpenUI Gateway returned 429 (insufficient balance / no credits); add credits or BYOK and this same path generates live"
        : `local fallback — OpenUI Gateway error${status ? ` HTTP ${status}` : ""}`;
    sendFallback(reason, status === 429 ? "gateway-429" : "gateway-error");
  }
});

// Serve the built frontend in production (`npm run build` first).
const dist = path.join(__dirname, "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.listen(PORT, () => {
  console.log(`Pink Cloud Ledger Live v2 on http://localhost:${PORT}`);
  console.log(`OpenUI Gateway key: ${process.env.THESYS_API_KEY ? "set" : "NOT set (labelled local fallback)"}`);
  console.log(`Monid key: ${process.env.MONID_API_KEY ? "set" : "NOT set (labelled demo data)"}`);
});
