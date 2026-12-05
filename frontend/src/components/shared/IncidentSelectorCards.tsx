"use client";

import type { Incident } from "@/types/oew";

interface IncidentSelectorCardsProps {
  incidents: Incident[];
  selectedIncident: Incident | null;
  onSelectIncident: (inc: Incident) => void;
  maxHeightClass?: string;
}

const SEVERITY_DOT: Record<string, string> = {
  CRITICAL: "bg-red-500",
  HIGH: "bg-orange-500",
  MEDIUM: "bg-amber-500",
  LOW: "bg-slate-400",
};

const SEVERITY_TAG: Record<string, string> = {
  CRITICAL: "text-red-600 dark:text-red-400",
  HIGH: "text-orange-600 dark:text-orange-400",
  MEDIUM: "text-amber-600 dark:text-amber-300",
  LOW: "text-slate-500 dark:text-slate-400",
};

export default function IncidentSelectorCards({
  incidents,
  selectedIncident,
  onSelectIncident,
  maxHeightClass = "max-h-40",
}: IncidentSelectorCardsProps) {
  if (incidents.length === 0) {
    return (
      <div className="oew-glass-sub rounded-xl p-3 text-xs text-slate-500 dark:text-slate-400">
        No active wildfire incidents. Ingest dataset or inject synthetic detections.
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-2 gap-2 ${maxHeightClass} overflow-y-auto oew-no-scrollbar pr-0.5`}
    >
      {incidents.map((inc) => {
        const active = selectedIncident?.id === inc.id;
        return (
          <button
            key={inc.id}
            type="button"
            onClick={() => onSelectIncident(inc)}
            aria-pressed={active}
            className={`text-left rounded-xl p-2.5 border transition-all ${
              active
                ? "border-orange-500 bg-orange-500/12 dark:bg-orange-500/20 ring-1 ring-orange-500/60 shadow-sm"
                : "oew-glass-sub border-slate-200/80 dark:border-white/10 hover:border-slate-400/70 dark:hover:border-white/30"
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900 dark:text-white truncate">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    SEVERITY_DOT[inc.severity] || SEVERITY_DOT.LOW
                  }`}
                />
                {inc.incident_code}
              </span>
              <span
                className={`text-[9px] font-bold uppercase shrink-0 ${
                  SEVERITY_TAG[inc.severity] || SEVERITY_TAG.LOW
                }`}
              >
                {inc.severity}
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-600 dark:text-slate-300 truncate">
              {inc.name}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px]">
              <span className="text-slate-500 dark:text-slate-400">
                {inc.area_km2.toFixed(1)} km²
              </span>
              <span className="font-semibold text-orange-600 dark:text-orange-300">
                {inc.total_frp_mw.toFixed(0)} MW
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
