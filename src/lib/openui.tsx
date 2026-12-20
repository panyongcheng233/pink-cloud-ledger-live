import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  useTriggerAction,
} from "@openuidev/react-lang";
import { z } from "zod/v4";

// Custom action: clicking a generated OpportunityCard sends this event to
// the host app (App.tsx onAction), which recomputes the ledger and asks
// the server to generate a fresh cockpit.
export const selectOpportunity = defineAction({
  name: "SelectOpportunity",
  description:
    "Select an opportunity card: recompute days-to-goal using its estimated daily net and regenerate the cockpit.",
  params: z.object({
    id: z.string(),
    estDaily: z.number(),
  }),
});

const MetricCard = defineComponent({
  name: "MetricCard",
  description: "One ledger metric: short label, big value, small hint.",
  props: z.object({
    label: z.string(),
    value: z.string(),
    hint: z.string(),
  }),
  component: ({ props }) => (
    <div className="metric-card">
      <div className="metric-label">{props.label}</div>
      <div className="metric-value">{props.value}</div>
      <div className="metric-hint">{props.hint}</div>
    </div>
  ),
});

const ProgressBar = defineComponent({
  name: "ProgressBar",
  description:
    "Progress toward a money goal. percent is 0-100, detail explains the remaining gap and days estimate.",
  props: z.object({
    label: z.string(),
    percent: z.number(),
    detail: z.string(),
  }),
  component: ({ props }) => {
    const pct = Math.max(0, Math.min(100, props.percent));
    return (
      <div className="progress-card">
        <div className="progress-head">
          <span>{props.label}</span>
          <span>{pct.toFixed(1)}%</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="metric-hint">{props.detail}</div>
      </div>
    );
  },
});

const OpportunityCard = defineComponent({
  name: "OpportunityCard",
  description:
    "A Monid-sourced opportunity. callPrice must show the Monid call price (e.g. \"$0.00\"). estDaily is a scenario estimate in USD/day, not a promise. Always give it action @SelectOpportunity(id, estDaily).",
  props: z.object({
    id: z.string(),
    title: z.string(),
    source: z.string(),
    callPrice: z.string(),
    estDaily: z.number(),
    note: z.string(),
    action: action().optional(),
  }),
  component: ({ props }) => {
    const triggerAction = useTriggerAction();
    return (
      <button
        type="button"
        className="opp-card"
        onClick={() =>
          triggerAction(`Select ${props.title}`, undefined, props.action)
        }
      >
        <div className="opp-top">
          <span className="opp-title">{props.title}</span>
          <span className="opp-price">Monid call {props.callPrice}</span>
        </div>
        <div className="metric-hint">{props.source}</div>
        <div className="opp-note">{props.note}</div>
        <div className="opp-est">
          Scenario: ~${props.estDaily.toFixed(2)}/day net → tap to recompute
        </div>
      </button>
    );
  },
});

const ForecastBars = defineComponent({
  name: "ForecastBars",
  description:
    "Simple bar chart of projected cumulative net (USD) at labelled horizons. values and labels must have the same length.",
  props: z.object({
    title: z.string(),
    labels: z.array(z.string()),
    values: z.array(z.number()),
  }),
  component: ({ props }) => {
    const max = Math.max(1, ...props.values.map((v) => Math.abs(v)));
    return (
      <div className="forecast-card">
        <div className="metric-label">{props.title}</div>
        <div className="bars">
          {props.values.map((v, i) => (
            <div className="bar-col" key={i}>
              <div className="bar-value">${v.toFixed(0)}</div>
              <div
                className={v < 0 ? "bar neg" : "bar"}
                style={{ height: `${Math.max(4, (Math.abs(v) / max) * 110)}px` }}
              />
              <div className="bar-label">{props.labels[i] ?? ""}</div>
            </div>
          ))}
        </div>
      </div>
    );
  },
});

const Note = defineComponent({
  name: "Note",
  description: "A short honest note, e.g. data source or no-income-promised disclaimer.",
  props: z.object({
    text: z.string(),
  }),
  component: ({ props }) => <div className="note-card">{props.text}</div>,
});

const SectionTitle = defineComponent({
  name: "SectionTitle",
  description: "Full-width section heading inside the cockpit.",
  props: z.object({
    text: z.string(),
  }),
  component: ({ props }) => <h3 className="section-title">{props.text}</h3>,
});

const Cockpit = defineComponent({
  name: "Cockpit",
  description:
    "Root of the generated interface: title, subtitle, then the generated children (metrics, progress, opportunities, forecast, notes).",
  props: z.object({
    title: z.string(),
    subtitle: z.string(),
    children: z.array(
      z.union([
        MetricCard.ref,
        ProgressBar.ref,
        OpportunityCard.ref,
        ForecastBars.ref,
        Note.ref,
        SectionTitle.ref,
      ]),
    ),
  }),
  component: ({ props, renderNode }) => (
    <section className="cockpit">
      <header className="cockpit-head">
        <h2>{props.title}</h2>
        <p>{props.subtitle}</p>
      </header>
      <div className="cockpit-grid">{renderNode(props.children)}</div>
    </section>
  ),
});

export const library = createLibrary({
  root: "Cockpit",
  components: [
    Cockpit,
    MetricCard,
    ProgressBar,
    OpportunityCard,
    ForecastBars,
    Note,
    SectionTitle,
  ],
  actions: [selectOpportunity],
  componentGroups: [
    {
      name: "Cockpit",
      components: [
        "Cockpit",
        "MetricCard",
        "ProgressBar",
        "OpportunityCard",
        "ForecastBars",
        "Note",
        "SectionTitle",
      ],
      notes: [
        "- root must be Cockpit(title, subtitle, [children...]); define every child as its own statement so it streams progressively.",
        "- Include: 4 MetricCards (net, $/hour, days to $50, days to $1,000), 2 ProgressBars ($50 and $1,000 goals), a SectionTitle, one OpportunityCard per opportunity, one ForecastBars, and one honest Note.",
        "- Every OpportunityCard MUST carry action @SelectOpportunity(id, estDaily) with the exact id and estDaily from the data.",
        "- Use the exact numbers given in the data. Never invent income; estDaily is a scenario estimate, not a promise.",
      ],
    },
  ],
});
