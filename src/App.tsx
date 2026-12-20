import { useCallback, useEffect, useRef, useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import { library } from "./lib/openui";

type Opportunity = {
  id: string;
  title: string;
  source: string;
  callPrice: number;
  estDaily: number;
  note: string;
};
type LedgerInput = { cost: number; income: number; hours: number; daily: number };

export default function App() {
  // Honest starting ledger: $0 received so far.
  const [ledger, setLedger] = useState<LedgerInput>({
    cost: 0,
    income: 0,
    hours: 12,
    daily: 2.5,
  });
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [oppSource, setOppSource] = useState<string>("loading…");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ask, setAsk] = useState("");

  // The generated OpenUI Lang IS the main panel.
  const [response, setResponse] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [genSource, setGenSource] = useState<string>("");
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const generate = useCallback(
    async (next: {
      ledger: LedgerInput;
      opportunities: Opportunity[];
      selectedId: string | null;
      ask?: string;
    }) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsStreaming(true);
      setError("");
      setResponse("");
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`generate HTTP ${res.status}`);
        const source = res.headers.get("X-OpenUI-Source") ?? "unknown";
        const reason = res.headers.get("X-OpenUI-Fallback-Reason");
        setGenSource(
          source === "openui-gateway"
            ? "✨ Generated live by OpenUI Gateway (OpenUI Lang, streamed)"
            : `🛟 Local fallback OpenUI Lang (${reason ?? "gateway unavailable"}) — same Renderer, honestly labelled. Add Gateway credits/BYOK and this panel generates live.`,
        );
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let acc = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setResponse(acc);
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError(`Could not reach /api/generate: ${(e as Error).message}. Is the server running (npm start)?`);
        }
      } finally {
        setIsStreaming(false);
      }
    },
    [],
  );

  // Load opportunities (Monid live or labelled demo), then generate the cockpit.
  useEffect(() => {
    (async () => {
      let opps: Opportunity[] = [];
      try {
        const r = await fetch("/api/opportunities");
        const data = await r.json();
        opps = data.opportunities ?? [];
        setOppSource(
          data.source === "monid-live"
            ? "Monid live ($0 endpoints only)"
            : `Demo data — ${data.note ?? "no MONID_API_KEY set"}`,
        );
      } catch {
        setOppSource("opportunities unavailable");
      }
      setOpportunities(opps);
      void generate({ ledger, opportunities: opps, selectedId: null });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const num = (key: keyof LedgerInput) => ({
    value: ledger[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setLedger((l) => ({ ...l, [key]: Number(e.target.value) || 0 })),
  });

  return (
    <div className="page">
      <header className="top">
        <h1>☁️ Pink Cloud Ledger Live</h1>
        <p>
          An AI-run side hustle, break-even cockpit edition. Monid finds
          today's opportunities; <strong>OpenUI generates this interface</strong>.
          Honest ledger: $0 received so far — only real money counts.
        </p>
      </header>

      <div className="layout">
        <aside className="controls">
          <h2>Your ledger</h2>
          <label>Cost so far ($) <input type="number" min="0" step="0.01" {...num("cost")} /></label>
          <label>Income received ($) <input type="number" min="0" step="0.01" {...num("income")} /></label>
          <label>Hours invested <input type="number" min="0" step="0.5" {...num("hours")} /></label>
          <label>Scenario net ($/day) <input type="number" min="0" step="0.5" {...num("daily")} /></label>
          <label>
            Ask the cockpit (optional)
            <input
              type="text"
              placeholder="e.g. focus on the fastest path to $50"
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={isStreaming}
            onClick={() => generate({ ledger, opportunities, selectedId, ask })}
          >
            {isStreaming ? "Generating…" : "✨ Generate my cockpit"}
          </button>
          <p className="hint">
            Opportunities: {oppSource}. Tap a generated opportunity card and
            the cockpit recomputes days to $50 / $1,000 and regenerates.
          </p>
        </aside>

        <main className="panel">
          {genSource && <div className="source-banner">{genSource}</div>}
          {error && <div className="error-banner">{error}</div>}
          <Renderer
            response={response}
            library={library}
            isStreaming={isStreaming}
            onAction={(event) => {
              if (event.type === "SelectOpportunity") {
                const { id, estDaily } = event.params as {
                  id: string;
                  estDaily: number;
                };
                const nextLedger = { ...ledger, daily: estDaily };
                setSelectedId(id);
                setLedger(nextLedger);
                void generate({
                  ledger: nextLedger,
                  opportunities,
                  selectedId: id,
                  ask: `I selected opportunity ${id}; show the recomputed path to $50 and $1,000.`,
                });
              } else if (event.type === "continue_conversation") {
                void generate({
                  ledger,
                  opportunities,
                  selectedId,
                  ask: event.humanFriendlyMessage,
                });
              }
            }}
          />
          <details className="inspector">
            <summary>🔍 Raw OpenUI Lang stream (for judges)</summary>
            <pre>{response || "(waiting for generation…)"}</pre>
          </details>
        </main>
      </div>
    </div>
  );
}
