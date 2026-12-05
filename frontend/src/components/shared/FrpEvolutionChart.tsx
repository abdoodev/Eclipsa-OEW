"use client";

import { useId, useState } from "react";
import { Flame, TrendingDown, TrendingUp } from "lucide-react";
import type { IncidentSnapshot } from "@/types/oew";

interface FrpEvolutionChartProps {
  snapshots: IncidentSnapshot[];
  incidentCode?: string;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function FrpEvolutionChart({
  snapshots,
  incidentCode,
}: FrpEvolutionChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (snapshots.length === 0) {
    return (
      <div className="oew-glass-sub rounded-xl p-3 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          FRP Evolution{incidentCode ? ` · ${incidentCode}` : ""}
        </div>
        <p className="mt-1 text-[10px]">No multi-window FRP snapshots recorded yet.</p>
      </div>
    );
  }

  const values = snapshots.map((s) => Math.max(0, s.total_frp_mw));
  const peak = Math.max(...values, 1);
  const latest = values[values.length - 1] ?? 0;
  const prev = values.length >= 2 ? values[values.length - 2] : latest;
  const deltaPct = prev > 0 ? ((latest - prev) / prev) * 100 : 0;

  const w = 280;
  const h = 92;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const points = values.map((val, idx) => {
    const x =
      values.length === 1
        ? padL + plotW / 2
        : padL + (idx / (values.length - 1)) * plotW;
    const y = padT + plotH - (val / peak) * plotH;
    return { x, y, val, snap: snapshots[idx] };
  });

  // Smooth SVG cubic bezier path through data points
  const linePath = points
    .map((p, i) => {
      if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      const prevPt = points[i - 1];
      const cx = ((prevPt.x + p.x) / 2).toFixed(1);
      return `C ${cx} ${prevPt.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    })
    .join(" ");

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const baseY = (padT + plotH).toFixed(1);
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${lastPt.x.toFixed(1)} ${baseY} L ${firstPt.x.toFixed(1)} ${baseY} Z`
      : "";

  const activePoint =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : lastPt;

  const firstLabel = formatShortTime(snapshots[0].window_end);
  const midLabel =
    snapshots.length >= 3
      ? formatShortTime(snapshots[Math.floor(snapshots.length / 2)].window_end)
      : "";
  const lastLabel = formatShortTime(snapshots[snapshots.length - 1].window_end);

  return (
    <div className="oew-glass-sub rounded-xl p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-white">
            <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" />
            <span>FRP Evolution</span>
            <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
              ({snapshots.length}w)
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            {hoverIdx !== null ? (
              <span>
                Window {formatShortTime(activePoint.snap.window_end)}:{" "}
                <strong className="text-orange-600 dark:text-orange-300">
                  {activePoint.val.toFixed(1)} MW
                </strong>{" "}
                ({activePoint.snap.detection_count} pts)
              </span>
            ) : (
              <span>
                Latest:{" "}
                <strong className="text-slate-800 dark:text-slate-100">
                  {latest.toFixed(0)} MW
                </strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {snapshots.length >= 2 && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                deltaPct >= 0
                  ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {deltaPct >= 0 ? (
                <TrendingUp className="w-2.5 h-2.5" />
              ) : (
                <TrendingDown className="w-2.5 h-2.5" />
              )}
              {deltaPct >= 0 ? "+" : ""}
              {deltaPct.toFixed(0)}%
            </span>
          )}
          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-white dark:text-slate-950">
            Peak {peak.toFixed(0)} MW
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-24 overflow-visible text-slate-500 dark:text-slate-400"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal reference grid + MW labels */}
        {[
          { ratio: 1, label: `${peak.toFixed(0)}` },
          { ratio: 0.5, label: `${(peak / 2).toFixed(0)}` },
          { ratio: 0, label: "0" },
        ].map((tick) => {
          const y = padT + plotH - tick.ratio * plotH;
          return (
            <g key={tick.ratio}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="currentColor"
                strokeOpacity={tick.ratio === 0 ? 0.25 : 0.14}
                strokeDasharray={tick.ratio === 0 ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="currentColor"
                opacity="0.75"
              >
                {tick.label}
              </text>
            </g>
          );
        })}

        {/* Area fill + curved line */}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {points.length >= 2 && (
          <path
            d={linePath}
            fill="none"
            stroke="#f97316"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Active vertical crosshair when hovering */}
        {hoverIdx !== null && (
          <line
            x1={activePoint.x}
            y1={padT}
            x2={activePoint.x}
            y2={padT + plotH}
            stroke="#f97316"
            strokeOpacity="0.4"
            strokeDasharray="2 2"
            strokeWidth="1"
          />
        )}

        {/* Data point markers */}
        {points.map((pt, idx) => {
          const isHovered = hoverIdx === idx;
          const isLast = idx === points.length - 1;
          return (
            <g key={pt.snap.id ?? idx}>
              {(isHovered || isLast) && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6 : 4.5}
                  fill="#f97316"
                  fillOpacity="0.22"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 3.5 : isLast ? 2.8 : 2}
                fill="#f97316"
                stroke="#ffffff"
                strokeWidth="1"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r="9"
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
              >
                <title>
                  {formatShortTime(pt.snap.window_end)}: {pt.val.toFixed(1)} MW ({pt.snap.detection_count} detections)
                </title>
              </circle>
            </g>
          );
        })}

        {/* X-axis timestamp labels */}
        <text x={padL} y={h - 2} textAnchor="start" fontSize="8.5" fill="currentColor" opacity="0.75">
          {firstLabel}
        </text>
        {midLabel && (
          <text
            x={padL + plotW / 2}
            y={h - 2}
            textAnchor="middle"
            fontSize="8.5"
            fill="currentColor"
            opacity="0.75"
          >
            {midLabel}
          </text>
        )}
        <text x={w - padR} y={h - 2} textAnchor="end" fontSize="8.5" fill="currentColor" opacity="0.75">
          {lastLabel}
        </text>
      </svg>
    </div>
  );
}
