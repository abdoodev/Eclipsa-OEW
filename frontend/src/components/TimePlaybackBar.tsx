"use client";

import { Layers, Pause, Play } from "lucide-react";
import type { LayerVisibility } from "@/components/RadarMap";

interface TimePlaybackBarProps {
  minTs: number | null;
  maxTs: number | null;
  cutoffTs: number | null;
  playing: boolean;
  onTogglePlay: () => void;
  onChangeCutoff: (ts: number | null) => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  basemap: "dark" | "satellite";
  onToggleBasemap: () => void;
}

const LAYER_LABELS: { key: keyof LayerVisibility; label: string; dot: string }[] = [
  { key: "detections", label: "Detections", dot: "bg-orange-400" },
  { key: "noise", label: "Filtered Noise", dot: "bg-slate-400" },
  { key: "heatSources", label: "Heat Sources", dot: "bg-purple-500" },
  { key: "incidents", label: "Est. Footprints", dot: "bg-amber-500" },
  { key: "burnedArea", label: "Burned Estimate", dot: "bg-rose-500" },
  { key: "eonetVerified", label: "EONET Verified", dot: "bg-emerald-500" },
  { key: "evaluation", label: "Evaluation Ref (opt-in)", dot: "bg-slate-400" },
  { key: "spread", label: "Spread Cones", dot: "bg-red-500" },
  { key: "geofences", label: "Geofences", dot: "bg-teal-400" },
  { key: "depots", label: "Depots", dot: "bg-sky-500" },
  { key: "uav", label: "UAV Sim", dot: "bg-emerald-300" },
];

export default function TimePlaybackBar({
  minTs,
  maxTs,
  cutoffTs,
  playing,
  onTogglePlay,
  onChangeCutoff,
  layers,
  onToggleLayer,
  basemap,
  onToggleBasemap,
}: TimePlaybackBarProps) {
  const activeVal = cutoffTs ?? maxTs ?? 0;

  return (
    <div className="oew-glass-card rounded-2xl px-3.5 py-2 pointer-events-auto flex flex-col gap-1.5">
      {/* Layer Toggles & Basemap Segmented Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
            <Layers className="w-3.5 h-3.5" />
          </span>
          {LAYER_LABELS.map((item) => {
            const on = layers[item.key];
            return (
              <button
                key={item.key}
                onClick={() => onToggleLayer(item.key)}
                className={`px-2 py-0.5 rounded-full border flex items-center gap-1.5 transition-colors ${
                  on
                    ? "bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-950 font-medium"
                    : "bg-white/60 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-white/10 dark:text-slate-400"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                {item.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleBasemap}
            className="px-2.5 py-0.5 rounded-full border border-slate-300 dark:border-white/20 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-white font-medium hover:opacity-90"
            title="Switch free keyless basemap"
          >
            {basemap === "dark" ? "Vector Map" : "Satellite"}
          </button>
          <span className="hidden xl:inline text-[10px] text-slate-500 dark:text-slate-400">
            Dashed = Estimated • Green = Verified
          </span>
        </div>
      </div>

      {/* Time Slider */}
      {minTs !== null && maxTs !== null && maxTs > minTs && (
        <div className="flex items-center gap-3 text-xs">
          <button
            onClick={onTogglePlay}
            className="p-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90"
            title={playing ? "Pause playback" : "Play timeline"}
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <input
            type="range"
            min={minTs}
            max={maxTs}
            step={3600000}
            value={activeVal}
            onChange={(e) => onChangeCutoff(Number(e.target.value))}
            className="flex-1 accent-slate-900 dark:accent-white"
          />
          <button
            onClick={() => onChangeCutoff(null)}
            className="text-[11px] px-2 py-0.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/70 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:opacity-80"
          >
            All ({cutoffTs ? new Date(cutoffTs).toLocaleDateString() : "Latest"})
          </button>
        </div>
      )}
    </div>
  );
}
