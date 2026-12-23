/**
 * OpenUI 自定义组件库：Metric / Chart / DataTable / Card / Stack
 * 前端用它渲染，构建前由 @openuidev/cli 导出 spec 给服务端生成 System Prompt。
 */
import { useEffect, useMemo, useState } from "react";
import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  useIsStreaming,
  useTriggerAction,
} from "@openuidev/react-lang";
import { z } from "zod/v4";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// 颜色来自主题 CSS 变量，切换主题 / 主题色时图表自动跟随
const COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)"];

/** 数字滚动：把 "$1,284.5k" 这类字符串里的数字部分从 0 滚动到目标值；流式中或偏好减少动效时直接显示 */
function AnimatedValue({ value }: { value: string }) {
  const streaming = useIsStreaming();
  const m = /^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/.exec(value);
  const target = m ? parseFloat(m[2].replace(/,/g, "")) : NaN;
  const [shown, setShown] = useState<number>(NaN);

  useEffect(() => {
    if (!m || Number.isNaN(target) || streaming || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(NaN);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 800);
      setShown(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
      else setShown(NaN);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, streaming]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!m || Number.isNaN(shown)) return <>{value}</>;
  const decimals = (m[2].split(".")[1] ?? "").length;
  let num = shown.toFixed(decimals);
  if (m[2].includes(",")) num = Number(num).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <>{m[1]}{num}{m[3]}</>;
}

// ---------------- 自定义 Action（由前端 onAction 处理） ----------------
export const notifyAction = defineAction({
  name: "Notify",
  description: "Shows a toast notification to the user in the app (no model round-trip).",
  params: z.object({
    message: z.string(),
    level: z.enum(["info", "success", "warning"]).default("info"),
  }),
});

// ---------------- Metric ----------------
const Metric = defineComponent({
  name: "Metric",
  description:
    "KPI card with a label, a formatted value, optional change text (e.g. '+12%') and trend. Optional action runs on click.",
  props: z.object({
    label: z.string(),
    value: z.string(),
    change: z.string().optional(),
    trend: z.enum(["up", "down", "flat"]).optional(),
    action: action().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const clickable = !!props.action;
    const arrow = props.trend === "up" ? "▲" : props.trend === "down" ? "▼" : "•";
    return (
      <div
        className={`ou-metric ${clickable ? "clickable" : ""}`}
        onClick={clickable ? () => trigger(props.label, undefined, props.action) : undefined}
      >
        <div className="ou-metric-label">{props.label}</div>
        <div className="ou-metric-value"><AnimatedValue value={props.value} /></div>
        {props.change && (
          <div className={`ou-metric-change ${props.trend ?? "flat"}`}>
            {arrow} {props.change}
          </div>
        )}
      </div>
    );
  },
});

// ---------------- Chart ----------------
const Series = z.object({ name: z.string(), values: z.array(z.number()) });

const Chart = defineComponent({
  name: "Chart",
  description:
    "Chart. type: bar for comparisons, line for trends, pie for composition (pie uses only the first series). labels are x-axis categories; each series has one value per label. User can switch the chart type in the UI.",
  props: z.object({
    type: z.enum(["bar", "line", "pie"]),
    labels: z.array(z.string()),
    series: z.array(Series),
    title: z.string().optional(),
  }),
  component: ({ props }) => {
    const streaming = useIsStreaming();
    const [type, setType] = useState(props.type);
    const labels = props.labels ?? [];
    const series = (props.series ?? []).filter((s) => s && s.name);
    const data = useMemo(
      () =>
        labels.map((label, i) => {
          const row: Record<string, string | number> = { label };
          for (const s of series) row[s.name] = s.values?.[i] ?? 0;
          return row;
        }),
      [labels, series],
    );

    let body: React.ReactNode;
    if (type === "pie") {
      const first = series[0];
      const pieData = labels.map((l, i) => ({ name: l, value: first?.values?.[i] ?? 0 }));
      body = (
        <PieChart>
          <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={90} label isAnimationActive={!streaming}>
            {pieData.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }} />
          <Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
        </PieChart>
      );
    } else {
      const Comp = type === "bar" ? BarChart : LineChart;
      body = (
        <Comp data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="label" tick={{ fill: "var(--muted)", fontSize: 12 }} stroke="var(--border)" />
          <YAxis tick={{ fill: "var(--muted)", fontSize: 12 }} stroke="var(--border)" />
          <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }} />
          <Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
          {series.map((s, i) =>
            type === "bar" ? (
              <Bar key={s.name} dataKey={s.name} fill={COLORS[i % COLORS.length]} isAnimationActive={!streaming} />
            ) : (
              <Line key={s.name} dataKey={s.name} stroke={COLORS[i % COLORS.length]} strokeWidth={2} isAnimationActive={!streaming} />
            ),
          )}
        </Comp>
      );
    }

    return (
      <div className="ou-chart">
        <div className="ou-chart-head">
          <span className="ou-chart-title">{props.title}</span>
          <div className="ou-seg">
            {(["bar", "line", "pie"] as const).map((t) => (
              <button key={t} className={t === type ? "active" : ""} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          {body as React.ReactElement}
        </ResponsiveContainer>
      </div>
    );
  },
});

// ---------------- DataTable ----------------
const DataTable = defineComponent({
  name: "DataTable",
  description:
    "Table with column headers and rows (each row is an array of cell strings/numbers, same order as columns). Columns are sortable by clicking the header. If rowsClickable is true, clicking a row asks the assistant about that row.",
  props: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number()]))),
    rowsClickable: z.boolean().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    const [sort, setSort] = useState<{ col: number; asc: boolean } | null>(null);
    const columns = props.columns ?? [];
    const rows = useMemo(() => {
      const list = (props.rows ?? []).filter(Array.isArray);
      if (!sort) return list;
      return [...list].sort((a, b) => {
        const x = a[sort.col];
        const y = b[sort.col];
        const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        return sort.asc ? r : -r;
      });
    }, [props.rows, sort]);

    return (
      <div className="ou-table-wrap">
        <table className="ou-table">
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th
                  key={i}
                  onClick={() => setSort((s) => ({ col: i, asc: s?.col === i ? !s.asc : true }))}
                >
                  {c} {sort?.col === i ? (sort.asc ? "↑" : "↓") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={i}
                className={props.rowsClickable && !streaming ? "clickable" : ""}
                onClick={
                  props.rowsClickable && !streaming
                    ? () =>
                        trigger(
                          `Tell me more about: ${columns.map((c, j) => `${c}=${r[j]}`).join(", ")}`,
                        )
                    : undefined
                }
              >
                {r.map((cell, j) => (
                  <td key={j}>{String(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
});

// ---------------- Stack ----------------
const Stack = defineComponent({
  name: "Stack",
  description:
    "Layout container; children can be Metric, Chart, DataTable, Card or Stack. direction 'column' (default) stacks vertically; 'row' lays children side by side and wraps (use for a grid of Metrics).",
  props: z.object({
    // 与官方 openuiLibrary 的 Stack 一致：children 用 any，以支持 Stack 嵌套
    children: z.array(z.any()),
    direction: z.enum(["row", "column"]).optional(),
    gap: z.enum(["sm", "md", "lg"]).optional(),
  }),
  component: ({ props, renderNode }) => (
    <div className={`ou-stack ${props.direction ?? "column"} gap-${props.gap ?? "md"}`}>
      {renderNode(props.children)}
    </div>
  ),
});

// ---------------- Card ----------------
const Card = defineComponent({
  name: "Card",
  description:
    "Content card with a title, optional body text, optional children (Metric/Chart/DataTable/Stack) and an optional footer button (buttonLabel + action).",
  props: z.object({
    title: z.string(),
    text: z.string().optional(),
    children: z.array(z.union([Metric.ref, Chart.ref, DataTable.ref, Stack.ref])).optional(),
    buttonLabel: z.string().optional(),
    action: action().optional(),
  }),
  component: ({ props, renderNode }) => {
    const trigger = useTriggerAction();
    return (
      <div className="ou-card">
        <div className="ou-card-title">{props.title}</div>
        {props.text && <p className="ou-card-text">{props.text}</p>}
        {props.children && <div className="ou-card-body">{renderNode(props.children)}</div>}
        {props.buttonLabel && (
          <div className="ou-card-footer">
            <button
              className="ou-btn"
              onClick={() => trigger(props.buttonLabel!, undefined, props.action)}
            >
              {props.buttonLabel}
            </button>
          </div>
        )}
      </div>
    );
  },
});

export const library = createLibrary({
  root: "Stack",
  components: [Stack, Card, Metric, Chart, DataTable],
  actions: [notifyAction],
  componentGroups: [
    { name: "Layout", components: ["Stack", "Card"], notes: ["- Use Stack(row) to place several Metric cards side by side."] },
    { name: "Data", components: ["Metric", "Chart", "DataTable"], notes: ["- Use realistic mock data when the user does not provide data."] },
  ],
});
