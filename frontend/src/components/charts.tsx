import { useId } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatTime, formatTimeSeconds } from "../lib/format";

// Chart chrome tuned for the dark card surface (#0f1520).
const GRID = "#1f2837";
const AXIS_TICK = { fill: "#8391a5", fontSize: 11 };

export interface Series {
  key: string;
  name: string;
  color: string;
}

export interface Threshold {
  value: number;
  label: string;
  color: string;
}

export type TimePoint = { t: number } & Record<string, number | null>;

interface TooltipEntry {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string | null;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: number | string;
  payload?: readonly TooltipEntry[];
  series: Series[];
  format: (value: number) => string;
}

function ChartTooltip({ active, label, payload, series, format }: ChartTooltipProps) {
  if (!active || !payload?.length || label == null) return null;
  return (
    <div className="min-w-40 rounded-lg border border-line-strong bg-[#0b1019]/95 px-3 py-2 shadow-xl backdrop-blur">
      <p className="mb-1.5 text-[11px] font-medium text-ink-3 tabular">
        {formatTimeSeconds(Number(label))}
      </p>
      <ul className="space-y-1">
        {series.map((s) => {
          const entry = payload.find((p) => p.dataKey === s.key);
          const value = entry?.value;
          return (
            <li key={s.key} className="flex items-center justify-between gap-4 text-xs">
              <span className="flex items-center gap-2 text-ink-2">
                <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                {s.name}
              </span>
              <span className="font-medium text-ink tabular">
                {value == null || value === "" ? "—" : format(Number(value))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ChartLegend({
  series,
  latest,
  format,
}: {
  series: Series[];
  latest?: Record<string, number | null | undefined>;
  format: (value: number) => string;
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="Legend">
      {series.map((s) => {
        const value = latest?.[s.key];
        return (
          <li key={s.key} className="flex items-center gap-2 text-xs text-ink-2">
            <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} aria-hidden />
            {s.name}
            {value != null && <span className="font-semibold text-ink tabular">{format(value)}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function TimeSeriesChart({
  data,
  series,
  height = 260,
  yDomain = [0, 100],
  format,
  axisFormat,
  thresholds = [],
  legend = series.length > 1,
}: {
  data: TimePoint[];
  series: Series[];
  height?: number;
  yDomain?: [number | "auto", number | "auto"];
  format: (value: number) => string;
  axisFormat?: (value: number) => string;
  thresholds?: Threshold[];
  legend?: boolean;
}) {
  const gradientId = useId().replace(/:/g, "");
  const latest = data.length ? data[data.length - 1] : undefined;

  return (
    <div>
      {legend && (
        <div className="mb-3">
          <ChartLegend series={series} latest={latest ?? undefined} format={format} />
        </div>
      )}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              {series.map((s) => (
                <linearGradient
                  key={s.key}
                  id={`${gradientId}-${s.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(v: number) => formatTime(v)}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: "#2b3547" }}
              minTickGap={48}
            />
            <YAxis
              domain={yDomain}
              tickFormatter={axisFormat ?? format}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={64}
              tickCount={5}
            />
            {thresholds.map((th) => (
              <ReferenceLine
                key={th.label}
                y={th.value}
                stroke={th.color}
                strokeDasharray="4 4"
                strokeOpacity={0.7}
                label={{
                  value: th.label,
                  position: "insideTopRight",
                  fill: "#9aa6b8",
                  fontSize: 10,
                }}
              />
            ))}
            <Tooltip
              cursor={{ stroke: "#4b5870", strokeWidth: 1 }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  label={props.label as number}
                  payload={props.payload as unknown as readonly TooltipEntry[] | undefined}
                  series={series}
                  format={format}
                />
              )}
            />
            {series.map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                fill={`url(#${gradientId}-${s.key})`}
                isAnimationActive={false}
                connectNulls
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "#0f1520" }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Compact trend line for stat tiles; the tile itself shows the current value. */
export function Sparkline({
  values,
  color,
  height = 40,
  domain = [0, 100],
}: {
  values: number[];
  color: string;
  height?: number;
  domain?: [number | "auto", number | "auto"];
}) {
  const gradientId = useId().replace(/:/g, "");
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div style={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={domain} />
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  color: string;
  detail?: string;
}

export function SimpleBarChart({
  data,
  height = 220,
  format,
  domain = [0, 100],
  xLabel,
}: {
  data: BarDatum[];
  height?: number;
  format: (value: number) => string;
  domain?: [number | "auto", number | "auto"];
  xLabel?: (label: string) => string;
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: "#2b3547" }}
            tickFormatter={xLabel}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={domain}
            tickFormatter={format}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={64}
            tickCount={5}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={(props) => {
              const datum = props.payload?.[0]?.payload as BarDatum | undefined;
              if (!props.active || !datum) return null;
              return (
                <div className="rounded-lg border border-line-strong bg-[#0b1019]/95 px-3 py-2 text-xs shadow-xl">
                  <p className="font-medium text-ink-2">{xLabel ? xLabel(datum.label) : datum.label}</p>
                  <p className="mt-0.5 font-semibold text-ink tabular">{format(datum.value)}</p>
                  {datum.detail && <p className="mt-0.5 text-ink-3">{datum.detail}</p>}
                </div>
              );
            }}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={36}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
