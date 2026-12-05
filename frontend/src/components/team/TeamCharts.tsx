"use client";

import { useState } from "react";
import { AlertCircle, BarChart3, Loader2 } from "lucide-react";

interface ChartShellProps {
  title: string;
  subtitle?: string;
  periodLabel?: string;
  latestUpdate?: string | null;
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyMessage?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

function ChartShell({
  title,
  subtitle,
  periodLabel,
  latestUpdate,
  loading,
  error,
  empty,
  emptyMessage = "No recorded observations for this period.",
  headerRight,
  children,
}: ChartShellProps) {
  return (
    <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <BarChart3 className="h-4 w-4 text-orange-500 shrink-0" />
            {title}
          </h3>
          {subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">{headerRight}</div>
      </div>

      {loading ? (
        <div className="flex h-44 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading backend metrics…
        </div>
      ) : error ? (
        <div className="flex h-44 items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      ) : empty ? (
        <div className="flex h-44 items-center justify-center rounded-xl oew-glass-sub px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {emptyMessage}
        </div>
      ) : (
        children
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400">
        <span>{periodLabel || "Period: All available records"}</span>
        <span>
          Latest update:{" "}
          {latestUpdate ? new Date(latestUpdate).toLocaleString() : "No records yet"}
        </span>
      </div>
    </section>
  );
}

const LINE_PALETTE = ["#f97316", "#0ea5e9", "#10b981", "#a855f7", "#ef4444", "#eab308"];

export function MultiLineActivityChart({
  title,
  subtitle,
  series,
  yAxisLabel = "Detections",
  xAxisLabel = "Acquisition Timestamp",
  periodLabel,
  latestUpdate,
  loading,
  error,
  emptyMessage,
  headerRight,
}: {
  title: string;
  subtitle?: string;
  series: Array<{
    id: string | number;
    label: string;
    points: Array<{ timestamp: string; value: number }>;
  }>;
  yAxisLabel?: string;
  xAxisLabel?: string;
  periodLabel?: string;
  latestUpdate?: string | null;
  loading?: boolean;
  error?: string | null;
  emptyMessage?: string;
  headerRight?: React.ReactNode;
}) {
  const [hoverX, setHoverX] = useState<string | null>(null);
  const allDates = Array.from(
    new Set(series.flatMap((s) => s.points.map((p) => p.timestamp)))
  ).sort();
  const maxY = Math.max(
    1,
    ...series.flatMap((s) => s.points.map((p) => p.value))
  );

  const w = 520;
  const h = 168;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const xFor = (ts: string) => {
    if (allDates.length <= 1) return padL + plotW / 2;
    const idx = allDates.indexOf(ts);
    return padL + (idx / (allDates.length - 1)) * plotW;
  };
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  return (
    <ChartShell
      title={title}
      subtitle={subtitle}
      periodLabel={periodLabel}
      latestUpdate={latestUpdate}
      loading={loading}
      error={error}
      empty={series.length === 0 || allDates.length === 0}
      emptyMessage={emptyMessage}
      headerRight={headerRight}
    >
      <div className="space-y-2">
        {hoverX && (
          <div className="rounded-lg oew-glass-sub px-2.5 py-1 text-[11px] flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-900 dark:text-white">{hoverX}</span>
            {series.map((s, i) => {
              const pt = s.points.find((p) => p.timestamp === hoverX);
              return (
                <span key={s.id} className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: LINE_PALETTE[i % LINE_PALETTE.length] }}
                  />
                  {s.label}: <strong>{pt ? pt.value : 0}</strong>
                </span>
              );
            })}
          </div>
        )}

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-44 overflow-visible text-slate-500 dark:text-slate-400"
          onMouseLeave={() => setHoverX(null)}
        >
          {[0, 0.5, 1].map((r) => {
            const y = padT + plotH - r * plotH;
            return (
              <g key={r}>
                <line
                  x1={padL}
                  y1={y}
                  x2={w - padR}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={r === 0 ? 0.28 : 0.14}
                  strokeDasharray={r === 0 ? undefined : "3 3"}
                />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="currentColor">
                  {Math.round(maxY * r)}
                </text>
              </g>
            );
          })}

          <text
            x={10}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            transform={`rotate(-90 10 ${padT + plotH / 2})`}
          >
            {yAxisLabel}
          </text>

          {series.map((s, idx) => {
            const color = LINE_PALETTE[idx % LINE_PALETTE.length];
            const ordered = allDates.map((d) => {
              const found = s.points.find((p) => p.timestamp === d);
              return { ts: d, val: found ? found.value : 0 };
            });
            const dStr = ordered
              .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.ts).toFixed(1)} ${yFor(p.val).toFixed(1)}`)
              .join(" ");
            return (
              <g key={s.id}>
                {ordered.length >= 2 && (
                  <path d={dStr} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
                )}
                {ordered.map((p) => (
                  <circle
                    key={`${s.id}-${p.ts}`}
                    cx={xFor(p.ts)}
                    cy={yFor(p.val)}
                    r={hoverX === p.ts ? 4.5 : 2.8}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth="1"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverX(p.ts)}
                  >
                    <title>
                      {s.label} · {p.ts}: {p.val}
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}

          {allDates.length > 0 && (
            <>
              <text x={padL} y={h - 6} textAnchor="start" fontSize="9" fill="currentColor">
                {allDates[0]}
              </text>
              {allDates.length > 2 && (
                <text
                  x={padL + plotW / 2}
                  y={h - 6}
                  textAnchor="middle"
                  fontSize="9"
                  fill="currentColor"
                >
                  {allDates[Math.floor(allDates.length / 2)]}
                </text>
              )}
              <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="currentColor">
                {allDates[allDates.length - 1]}
              </text>
            </>
          )}
          <text
            x={padL + plotW / 2}
            y={h - 16}
            textAnchor="middle"
            fontSize="8.5"
            fill="currentColor"
            opacity="0.65"
          >
            {xAxisLabel}
          </text>
        </svg>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {series.map((s, idx) => (
            <span key={s.id} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: LINE_PALETTE[idx % LINE_PALETTE.length] }}
              />
              {s.label}
            </span>
          ))}
        </div>
      </div>
    </ChartShell>
  );
}

export function StackedBarChart({
  title,
  subtitle,
  bars,
  keys,
  yAxisLabel = "Records",
  periodLabel,
  latestUpdate,
  loading,
  error,
  emptyMessage,
}: {
  title: string;
  subtitle?: string;
  bars: Array<{ label: string; values: Record<string, number> }>;
  keys: Array<{ key: string; label: string; colorClass: string }>;
  yAxisLabel?: string;
  periodLabel?: string;
  latestUpdate?: string | null;
  loading?: boolean;
  error?: string | null;
  emptyMessage?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const maxTotal = Math.max(
    1,
    ...bars.map((b) => keys.reduce((acc, k) => acc + (b.values[k.key] ?? 0), 0))
  );

  return (
    <ChartShell
      title={title}
      subtitle={subtitle}
      periodLabel={periodLabel}
      latestUpdate={latestUpdate}
      loading={loading}
      error={error}
      empty={bars.length === 0}
      emptyMessage={emptyMessage}
    >
      <div className="space-y-2">
        {hovered !== null && bars[hovered] && (
          <div className="rounded-lg oew-glass-sub px-2.5 py-1 text-[11px] flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-900 dark:text-white">
              {bars[hovered].label}
            </span>
            {keys.map((k) => (
              <span key={k.key} className="text-slate-700 dark:text-slate-200">
                {k.label}: <strong>{bars[hovered].values[k.key] ?? 0}</strong>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 h-40 pt-3 px-1">
          <div className="flex flex-col justify-between h-full text-[9px] text-slate-500 dark:text-slate-400 pr-1">
            <span>{maxTotal}</span>
            <span>{yAxisLabel}</span>
            <span>0</span>
          </div>
          {bars.map((b, idx) => {
            const total = keys.reduce((acc, k) => acc + (b.values[k.key] ?? 0), 0);
            const barH = Math.max(8, Math.round((total / maxTotal) * 100));
            return (
              <div
                key={b.label}
                onMouseEnter={() => setHovered(idx)}
                onMouseLeave={() => setHovered(null)}
                className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer group"
                title={`${b.label}: ${total}`}
              >
                <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  {total}
                </span>
                <div
                  className="w-full max-w-[34px] rounded-t-lg overflow-hidden flex flex-col-reverse bg-slate-200/70 dark:bg-white/10"
                  style={{ height: `${barH}%` }}
                >
                  {keys.map((k) => {
                    const count = b.values[k.key] ?? 0;
                    const pct = total > 0 ? (count / total) * 100 : 0;
                    return (
                      <div
                        key={k.key}
                        className={`w-full ${k.colorClass}`}
                        style={{ height: `${pct}%` }}
                      />
                    );
                  })}
                </div>
                <span className="text-[9px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                  {b.label.slice(5)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {keys.map((k) => (
            <span key={k.key} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span className={`h-2.5 w-2.5 rounded-sm ${k.colorClass}`} />
              {k.label}
            </span>
          ))}
        </div>
      </div>
    </ChartShell>
  );
}

export function SimpleMetricBarChart({
  title,
  subtitle,
  items,
  unit = "",
  colorClass = "bg-sky-500",
  periodLabel,
  latestUpdate,
  emptyMessage,
}: {
  title: string;
  subtitle?: string;
  items: Array<{ label: string; value: number }>;
  unit?: string;
  colorClass?: string;
  periodLabel?: string;
  latestUpdate?: string | null;
  emptyMessage?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return (
    <ChartShell
      title={title}
      subtitle={subtitle}
      periodLabel={periodLabel}
      latestUpdate={latestUpdate}
      empty={items.length === 0}
      emptyMessage={emptyMessage}
    >
      <div className="space-y-2">
        {items.map((item) => {
          const pct = Math.max(3, Math.round((item.value / maxVal) * 100));
          return (
            <div key={item.label} className="space-y-1 text-xs">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                  {item.label}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                  {item.value}
                  {unit ? ` ${unit}` : ""}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                <div className={`h-full rounded-full ${colorClass}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </ChartShell>
  );
}
