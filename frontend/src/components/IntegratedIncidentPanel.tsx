"use client";

import { CircleAlert, Flame, Satellite } from "lucide-react";
import type { Incident } from "@/types/oew";

interface Props {
  incidents: Incident[];
  selectedIncident: Incident | null;
  loading: boolean;
  onSelectIncident: (incident: Incident) => void;
}

function sceneDate(scene: Record<string, unknown> | null | undefined): string {
  if (Array.isArray(scene?.items)) {
    return [...new Set(scene.items.map((item) => sceneDate(item)))].join(", ");
  }
  const value = scene?.acquired_at;
  if (typeof value !== "string") return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleDateString();
}

export default function IntegratedIncidentPanel({
  incidents,
  selectedIncident,
  loading,
  onSelectIncident,
}: Props) {
  return (
    <aside className="pointer-events-auto flex max-h-full w-[360px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl oew-glass-card text-slate-900 dark:text-white">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/10">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-orange-500" />
          <h2 className="text-xs font-bold uppercase tracking-wide">
            Candidate incidents ({incidents.length})
          </h2>
        </div>
        {loading && <span className="text-[10px] text-slate-500">Refreshing…</span>}
      </div>

      <div className="max-h-48 divide-y divide-slate-200/70 overflow-y-auto dark:divide-white/10">
        {incidents.length === 0 ? (
          <div className="p-4 text-xs leading-5 text-slate-500 dark:text-slate-400">
            No saved candidate snapshot is available. Import observations and run clustering to
            populate this list.
          </div>
        ) : (
          incidents.map((incident) => (
            <button
              key={`${incident.run_id ?? "live"}:${incident.cluster_id ?? incident.id}`}
              type="button"
              onClick={() => onSelectIncident(incident)}
              className={`w-full px-4 py-3 text-left transition-colors ${
                selectedIncident?.id === incident.id
                  ? "border-l-2 border-orange-500 bg-orange-500/10"
                  : "hover:bg-slate-100/70 dark:hover:bg-white/5"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{incident.incident_code}</span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase text-amber-800 dark:text-amber-200">
                  {incident.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{incident.detection_count} observations</span>
                <span>{new Date(incident.last_seen).toLocaleString()}</span>
              </div>
            </button>
          ))
        )}
      </div>

      {selectedIncident && (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto border-t border-slate-200/80 p-4 dark:border-white/10">
          <div className="space-y-1">
            <div className="text-xs font-bold">{selectedIncident.name}</div>
            <div className="text-[11px]">{selectedIncident.source} · {selectedIncident.reference_status?.replaceAll("_", " ")} · classifier {selectedIncident.classification_status?.replaceAll("_", " ")}</div>
            <div className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
              {new Date(selectedIncident.first_seen).toLocaleString()} –{" "}
              {new Date(selectedIncident.last_seen).toLocaleString()}
            </div>
            <div className="text-[10px] text-amber-800 dark:text-amber-200">
              Dashed map line: active-fire observation extent. It is not a burn perimeter.
            </div>
          </div>

          <section className="oew-glass-sub space-y-2 rounded-xl p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Fire evidence support</span>
              <span className="font-bold">
                {selectedIncident.fire_evidence
                  ? `${selectedIncident.fire_evidence.evidence.evidence_score.toFixed(0)} / 100`
                  : "Unavailable"}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Unvalidated evidence heuristic, not a probability. Tier: {" "}
              {selectedIncident.fire_evidence?.evidence.tier ?? "unknown"}.
            </p>
            {selectedIncident.fire_evidence?.evidence.confidence_reasons.map((reason) => (
              <p key={reason} className="text-[10px] leading-4">
                • {reason}
              </p>
            ))}
            {selectedIncident.fire_evidence?.evidence.missing_evidence.map((reason) => (
              <p key={reason} className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                Missing: {reason}
              </p>
            ))}
            <div className="flex items-start gap-1.5 border-t border-slate-200/70 pt-2 text-[10px] dark:border-white/10">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                Cause: {selectedIncident.fire_evidence?.cause.status ?? "insufficient_evidence"}.
                {selectedIncident.fire_evidence?.cause.label
                  ? ` ${selectedIncident.fire_evidence.cause.label}`
                  : " No cause label is assigned."}
              </span>
            </div>
          </section>

          <section className="space-y-2 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Satellite className="h-3.5 w-3.5 text-rose-500" />
              Satellite-derived burned-area estimate
            </div>
            <p className="text-[10px] font-semibold text-rose-800 dark:text-rose-200">
              Not an official perimeter
            </p>
            {selectedIncident.burned_area?.burned_area_ha != null ? (
              <div className="text-lg font-bold">
                {selectedIncident.burned_area.burned_area_ha.toLocaleString(undefined, {
                  maximumFractionDigits: 1,
                })} ha
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Area unavailable · {selectedIncident.burned_area?.reason ?? "not processed"}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-600 dark:text-slate-300">
              <span>Pre-event: {sceneDate(selectedIncident.burned_area?.pre_scene)}</span>
              <span>Post-event: {sceneDate(selectedIncident.burned_area?.post_scene)}</span>
              <span>
                Valid pixels: {selectedIncident.burned_area?.valid_pixel_coverage != null
                  ? `${(selectedIncident.burned_area.valid_pixel_coverage * 100).toFixed(1)}%`
                  : "Unavailable"}
              </span>
              <span>
                Resolution: {selectedIncident.burned_area?.resolution_m != null
                  ? `${selectedIncident.burned_area.resolution_m} m`
                  : "Unavailable"}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              Method: {selectedIncident.burned_area?.method_version ?? "Not processed"}
            </div>
            {selectedIncident.burned_area?.quality_flags.map((flag) => (
              <span
                key={flag}
                className="mr-1 inline-flex rounded-full bg-amber-500/10 px-2 py-1 text-[9px] text-amber-800 dark:text-amber-200"
              >
                {flag.replaceAll("_", " ")}
              </span>
            ))}
          </section>
        </div>
      )}
    </aside>
  );
}
