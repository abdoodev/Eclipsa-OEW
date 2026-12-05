"use client";


import type {
  MissionEvent,
  ReconAssessmentRecord,
  ReconMissionRecord,
  TelemetryRecord,
} from "@/lib/integrated-api";

interface Props {
  available: boolean;
  streamStatus: string;
  events: MissionEvent[];
  onInject: () => Promise<void>;
  assessment: ReconAssessmentRecord | null;
  mission: ReconMissionRecord | null;
  telemetry: TelemetryRecord | null;
  loading: boolean;
  error: string | null;
  onAssess: () => Promise<void>;
  onCreate: () => Promise<void>;
  onStart: () => Promise<void>;
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
  onAbort: () => Promise<void>;
  onSpeed: (multiplier: number) => Promise<void>;
}

export default function ReconMissionPanel(props: Props) {
  const speed = props.mission?.speed_multiplier ?? 1;
  const can = (action: string) => !props.loading && props.mission?.allowed_actions.includes(action);
  return (
    <section className="pointer-events-auto w-[340px] max-w-[calc(100vw-24px)] rounded-2xl oew-glass-card p-3 text-slate-900 dark:text-white">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wide">UAV reconnaissance</h2>
        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[9px] font-bold text-sky-800 dark:text-sky-200">
          SIMULATED ONLY
        </span>
      </div>

      {(!props.mission || props.mission.completed_at) && (
        <button
          type="button"
          disabled={!props.available || props.loading}
          onClick={() => void props.onAssess()}
          className="mt-3 w-full rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-slate-950"
        >
          {props.loading ? "Assessing wind and route…" : "Assess reconnaissance"}
        </button>
      )}

      {!props.available && !props.mission && (
        <p className="mt-2 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
          Select a clustered candidate with a saved run to request an assessment.
        </p>
      )}

      {props.assessment && !props.mission && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between rounded-xl bg-slate-900/5 px-3 py-2 dark:bg-white/5">
            <span className="text-xs font-bold">{props.assessment.decision}</span>
            <span className="text-[10px]">Priority {props.assessment.priority_score.toFixed(2)} / 1</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {props.assessment.mission_type ?? "No mission type"}
            {props.assessment.selected_depot ? ` · depot ${props.assessment.selected_depot}` : ""}
            {props.assessment.plan ? ` · ${props.assessment.plan.coverage_pct.toFixed(1)}% estimated coverage` : ""}
          </p>
          {props.assessment.plan && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Estimated return battery {props.assessment.plan.battery_at_return_wh.toFixed(0)} Wh; reserve {props.assessment.plan.reserve_wh.toFixed(0)} Wh.
            </p>
          )}
          <ul className="max-h-24 space-y-1 overflow-y-auto text-[10px] leading-4">
            {props.assessment.reasons.map((reason) => <li key={reason}>• {reason.replaceAll("_", " ")}</li>)}
          </ul>
          {props.assessment.wind && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Wind {props.assessment.wind.wind_speed_kmh.toFixed(1)} km/h from {props.assessment.wind.wind_from_deg.toFixed(0)}°; gust {props.assessment.wind.gust_kmh.toFixed(1)} km/h.
            </p>
          )}
          {props.assessment.decision === "GO" || props.assessment.decision === "GO_REDUCED" ? (
            <button type="button" disabled={props.loading} onClick={() => void props.onCreate()} className="w-full rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Create simulated mission
            </button>
          ) : (
            <p className="rounded-lg bg-amber-500/10 p-2 text-[10px] text-amber-900 dark:text-amber-100">
              Mission unavailable for this assessment. Refresh the assessment after conditions change.
            </p>
          )}
        </div>
      )}

      {props.mission && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">{props.mission.state}{props.mission.paused ? " · PAUSED" : ""}</span>
            <span className="text-[9px] text-slate-500">{props.mission.mission_type}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="rounded-lg bg-slate-900/5 p-2 dark:bg-white/5">Route coverage<br /><b>{props.mission.coverage_pct.toFixed(1)}%</b></div>
            <div className="rounded-lg bg-slate-900/5 p-2 dark:bg-white/5">Battery now<br /><b>{(props.telemetry?.battery_wh ?? props.mission.energy_plan.battery_capacity_wh).toFixed(0)} Wh</b></div>
          </div>
          {props.telemetry && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Simulated telemetry · {props.telemetry.ground_speed_kmh.toFixed(1)} km/h · heading {props.telemetry.heading_deg.toFixed(0)}° · {new Date(props.telemetry.simulation_time).toLocaleTimeString()}
            </p>
          )}
          {props.mission.synthetic_input && <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Synthetic demo configuration/input is in use.</p>}
          <div className="text-[10px]">Return reserve {props.mission.energy_plan.reserve_wh.toFixed(0)} Wh · planned landing {props.mission.energy_plan.battery_at_return_wh.toFixed(0)} Wh</div>
          {props.mission.energy_plan.skipped_zones?.length ? <p className="text-[10px]">Skipped zones · {props.mission.energy_plan.skipped_zones.join(", ")}</p> : null}
          {props.mission.energy_plan.demo_injection && can("pause") && <Action label="Inject synthetic gust" onClick={props.onInject} />}
          <p className="text-[10px]">{props.mission.completed_at ? "Mission completed · "+new Date(props.mission.completed_at).toLocaleTimeString() : props.streamStatus}</p>
          <ul aria-label="Mission events" className="max-h-24 overflow-auto text-[10px]">{props.events.filter(e=>e.event!=="telemetry").slice(-8).map(e=><li key={e.id}>{e.event.replaceAll("_"," ")} · {e.data.reason?.replaceAll("_"," ") ?? e.data.state ?? "simulated"}</li>)}</ul>
          <label className="block text-[10px] text-slate-500 dark:text-slate-400">
            Demo speed: {speed}×
            <input className="mt-1 w-full accent-sky-600" type="range" min="0.25" max="20" step="0.25" value={speed} onChange={(event) => void props.onSpeed(Number(event.target.value))} disabled={!can("speed")} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {can("start") && <Action label="Start" onClick={props.onStart} />}
            {can("pause") && <Action label="Pause" onClick={props.onPause} />}
            {can("resume") && <Action label="Resume" onClick={props.onResume} />}
            {can("abort") && <Action label="Abort simulation" onClick={props.onAbort} danger />}
          </div>
          <p className="text-[9px] leading-4 text-slate-500 dark:text-slate-400">
            Route, wind, battery and telemetry are a deterministic simulation. No aircraft is connected.
          </p>
        </div>
      )}

      {props.error && <p role="alert" className="mt-2 rounded-lg bg-rose-500/10 p-2 text-[10px] text-rose-800 dark:text-rose-200">{props.error}</p>}
    </section>
  );
}

function Action({ label, onClick, danger = false }: { label: string; onClick: () => Promise<void>; danger?: boolean }) {
  return <button type="button" onClick={() => void onClick()} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-semibold ${danger ? "bg-rose-700 text-white" : "border border-slate-300 bg-white/60 dark:border-white/15 dark:bg-white/5"}`}>{label}</button>;
}
