"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import IntegratedIncidentPanel from "@/components/IntegratedIncidentPanel";
import ReconMissionPanel from "@/components/ReconMissionPanel";
import type { EvaluationOverlay, LayerVisibility } from "@/components/RadarMap";
import TimePlaybackBar from "@/components/TimePlaybackBar";
import {
  integratedApi,
  toDashboardIncident,
  toMapDepot,
  toMapDetection,
  toMapGeofence,
  toMapHeatSource,
  toMapMission,
  type ReconAssessmentRecord,
  type ReconMissionRecord,
  type SpreadRecord,
  type TelemetryRecord,
  type DetectionRecord,
  type MissionEvent,
} from "@/lib/integrated-api";
import type {
  Geofence,
  HeatSource,
  Incident,
  ThermalDetection,
  UavDepot,
  UavMission,
  SpreadHorizon,
  Threat,
} from "@/types/oew";

const RadarMap = dynamic(() => import("@/components/RadarMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
      Initializing the OEW operational map…
    </div>
  ),
});

const MAX_MAP_DETECTIONS = 1_500;

async function loadDetectionWindow(signal: AbortSignal): Promise<{
  items: DetectionRecord[];
  total: number;
}> {
  const first = await integratedApi.detections(0, signal);
  const offsets: number[] = [];
  for (let offset = first.limit; offset < Math.min(first.total, MAX_MAP_DETECTIONS); offset += first.limit) {
    offsets.push(offset);
  }
  const pages = await Promise.all(
    offsets.map((offset) => integratedApi.detections(offset, signal))
  );
  return { items: [...first.items, ...pages.flatMap((page) => page.items)], total: first.total };
}

export default function IncidentOperationsView() {
  const [historic, setHistoric] = useState(false);
  return <Dashboard key={String(historic)} historic={historic} switchMode={() => setHistoric(!historic)} />;
}

function Dashboard({historic, switchMode}: {historic:boolean; switchMode:()=>void}) {
  const [evaluation, setEvaluation] = useState<EvaluationOverlay | null>(null);
  const [events, setEvents] = useState<MissionEvent[]>([]);
  const [streamStatus, setStreamStatus] = useState("");
  const [mobilePanel, setMobilePanel] = useState<"map"|"incident"|"mission">("map");
  const generation = useRef(0);
  const telemetryCursor = useRef(0);
  const [detections, setDetections] = useState<ThermalDetection[]>([]);
  const [heatSources, setHeatSources] = useState<HeatSource[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [spread, setSpread] = useState<SpreadRecord | null>(null);
  const [reconAssessment, setReconAssessment] = useState<ReconAssessmentRecord | null>(null);
  const [mission, setMission] = useState<ReconMissionRecord | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryRecord[]>([]);
  const [reconBusy, setReconBusy] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);
  const [geofences, setGeofences] = useState<Geofence[]>([]);
  const [depots, setDepots] = useState<UavDepot[]>([]);
  const [visibleDetectionTotal, setVisibleDetectionTotal] = useState(0);
  const [apiStatus, setApiStatus] = useState("Checking backend…");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cutoffTs, setCutoffTs] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");
  const [layers, setLayers] = useState<LayerVisibility>({
    detections: true,
    noise: false,
    heatSources: true,
    incidents: true,
    burnedArea: true,
    eonetVerified: false,
    evaluation: false,
    spread: true,
    geofences: true,
    depots: true,
    uav: true,
  });

  const refresh = useCallback(async (signal: AbortSignal) => {
    if (historic) {
      try {
        const replay = await integratedApi.replay(signal);
        if (signal.aborted) return;
        const historicIncident = toDashboardIncident(replay.incident, 0);
        setIncidents([historicIncident]);
        setSelectedIncident(historicIncident);
        setDetections(replay.detections.map(toMapDetection));
        setVisibleDetectionTotal(replay.detections.length);
        setApiStatus("Historical replay · Soberanes 2016");
      } catch (error) {
        if (!signal.aborted) setErrorMessage(String(error));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
      return;
    }
    const results = await Promise.allSettled([
      integratedApi.health(signal),
      loadDetectionWindow(signal),
      integratedApi.incidents(signal),
      integratedApi.zones(signal),
      integratedApi.depots(signal),
      integratedApi.industrialSources(signal),
    ]);
    if (signal.aborted) return;

    const failures: string[] = [];
    const [health, detectionResult, incidentResult, zoneResult, depotResult, heatResult] = results;
    if (health.status === "fulfilled") {
      setApiStatus(`API ${health.value.status}`);
    } else {
      setApiStatus("API unavailable");
      failures.push(health.reason instanceof Error ? health.reason.message : "Health request failed");
    }
    if (detectionResult.status === "fulfilled") {
      setDetections(detectionResult.value.items.map(toMapDetection));
      setVisibleDetectionTotal(detectionResult.value.total);
    } else {
      failures.push(
        detectionResult.reason instanceof Error
          ? `Detections: ${detectionResult.reason.message}`
          : "Detections could not be loaded"
      );
    }
    if (incidentResult.status === "fulfilled") {
      const mapped = incidentResult.value.items.map(toDashboardIncident);
      setIncidents(mapped);
      setSelectedIncident((current) =>
        mapped.find((item) => item.id === current?.id && item.run_id === current?.run_id) ?? mapped[0] ?? null
      );
    } else {
      setIncidents([]);
      setSelectedIncident(null);
      failures.push(
        incidentResult.reason instanceof Error
          ? `Candidates: ${incidentResult.reason.message}`
          : "Candidate snapshot could not be loaded"
      );
    }
    if (zoneResult.status === "fulfilled") {
      setGeofences(zoneResult.value.items.map(toMapGeofence));
    } else {
      setGeofences([]);
      failures.push(zoneResult.reason instanceof Error ? `Geofences: ${zoneResult.reason.message}` : "Geofences unavailable");
    }
    if (depotResult.status === "fulfilled") {
      setDepots(depotResult.value.items.map(toMapDepot));
    } else {
      setDepots([]);
      failures.push(depotResult.reason instanceof Error ? `Depots: ${depotResult.reason.message}` : "Depots unavailable");
    }
    if (heatResult.status === "fulfilled") {
      setHeatSources(heatResult.value.items.map(toMapHeatSource));
    } else {
      setHeatSources([]);
      failures.push(heatResult.reason instanceof Error ? `Industrial sources: ${heatResult.reason.message}` : "Industrial source layer unavailable");
    }
    setErrorMessage(failures.length ? failures.join(" · ") : null);
    setLoading(false);
  }, [historic]);

  const refreshNow = useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const clusterId = selectedIncident?.cluster_id;
  const runId = selectedIncident?.run_id;
  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear the previous incident before accepting controls for the new selection.
    setSpread(null);
    setReconAssessment(null);
    setMission(null);
    setTelemetry([]);
    setEvents([]);
    setReconBusy(false);
    setReconError(null);
    if (runId && clusterId) {
      integratedApi.spread(clusterId,runId,controller.signal).then(value => {
        if (!controller.signal.aborted) setSpread(value);
      }).catch(e => { if (!controller.signal.aborted) setReconError("Spread unavailable · " + e.message); });
      integratedApi.incidentMission(clusterId,runId).then(value => {
        if (!controller.signal.aborted) setMission(value);
      }).catch(e => { if (!controller.signal.aborted) setReconError(e.message); });
    }
    return () => { controller.abort(); generation.current = current + 1; };
  }, [runId,clusterId]);

  useEffect(() => {
    if (!historic || !layers.evaluation) return;
    const controller = new AbortController();
    integratedApi.evaluation(controller.signal).then(setEvaluation).catch(e => {
      if (!controller.signal.aborted) setErrorMessage(e.message);
    });
    return () => controller.abort();
  }, [historic,layers.evaluation]);

  const runReconAction = useCallback(async (action: () => Promise<void>) => {
    const requestGeneration = generation.current;
    setReconBusy(true);
    setReconError(null);
    try {
      await action();
    } catch (error) {
      if (requestGeneration === generation.current) setReconError(error instanceof Error ? error.message : "Reconnaissance request failed");
    } finally {
      if (requestGeneration === generation.current) setReconBusy(false);
    }
  }, []);

  const assessRecon = useCallback(() => runReconAction(async () => {
    if (!selectedIncident?.cluster_id || !selectedIncident.run_id) return;
    const current = generation.current;
    const assessment = await integratedApi.assessRecon(selectedIncident.cluster_id, selectedIncident.run_id);
    if (current !== generation.current) return;
    setReconAssessment(assessment);
    setMission(null);
    setTelemetry([]);
  }), [runReconAction, selectedIncident]);

  const createReconMission = useCallback(() => runReconAction(async () => {
    if (!reconAssessment) return;
    const current = generation.current;
    const next = await integratedApi.createMission(reconAssessment.assessment_id);
    if (current === generation.current) setMission(next);
  }), [runReconAction, reconAssessment]);

  const controlMission = (action: (missionId: string) => Promise<ReconMissionRecord>) => runReconAction(async () => {
        if (!mission) return;
        const current = generation.current;
        const next = await action(mission.mission_id);
        if (current === generation.current) setMission(next);
      });

  const missionId = mission?.mission_id;
  const finished = Boolean(mission?.completed_at);
  useEffect(() => {
    if (!missionId) return;
    let active = true;
    let loading = false;
    let eventCursor = 0;
    telemetryCursor.current = 0;
    let initial = true;
    const sync = async () => {
      if (!active || loading) return;
      loading = true;
      try {
        const [next, samples, log] = await Promise.all([
          integratedApi.mission(missionId), integratedApi.telemetry(missionId, telemetryCursor.current), integratedApi.events(missionId,eventCursor),
        ]);
        if (!active) return;
        setMission(next);
        telemetryCursor.current = samples.next_cursor;
        eventCursor = log.next_cursor;
        const replace = initial;
        initial = false;
        if (replace || samples.items.length) setTelemetry(old => [...(replace?[]:old),...samples.items].slice(-2000));
        if (replace || log.items.length) setEvents(old => [...(replace?[]:old),...log.items].slice(-50));
      } catch(e) {
        if (active) setReconError(String(e));
      } finally { loading = false; }
    };
    void sync();
    if (finished) return () => { active = false; };
    const stream = new EventSource(integratedApi.streamUrl(missionId));
    stream.onopen = () => setStreamStatus("Live telemetry");
    stream.onerror = () => setStreamStatus("Reconnecting · polling active");
    for (const type of ["telemetry","alert","state_change","replan","mission_completed","mission_aborted"]) stream.addEventListener(type,sync);
    const timer = window.setInterval(sync, 3000);
    return () => { active = false; stream.close(); window.clearInterval(timer); };
  }, [missionId,finished]);

  useEffect(() => {
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => void refresh(controller.signal));
    const timer = window.setInterval(() => void refresh(controller.signal), 60_000);
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const { minTs, maxTs } = useMemo(() => {
    if (detections.length === 0) return { minTs: null, maxTs: null };
    const times = detections.map((detection) => new Date(detection.acq_time).getTime());
    return { minTs: Math.min(...times), maxTs: Math.max(...times) };
  }, [detections]);

  useEffect(() => {
    if (!playing || minTs === null || maxTs === null) return;
    const timer = window.setInterval(() => {
      setCutoffTs((current) => {
        const next = (current ?? minTs) + 3 * 60 * 60 * 1000;
        if (next >= maxTs) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 700);
    return () => window.clearInterval(timer);
  }, [playing, minTs, maxTs]);

  const toggleLayer = (key: keyof LayerVisibility) => {
    setLayers((current) => ({ ...current, [key]: !current[key] }));
  };

  const spreadHorizons = useMemo<SpreadHorizon[]>(() => spread?.horizons.map((item) => ({
    horizon_hours: item.horizon_hours,
    reference_time: spread.wind.observed_at,
    grid_id: null,
    wind_speed_kmh: spread.wind.wind_speed_kmh,
    wind_bearing_deg: spread.wind.wind_from_deg,
    downwind_bearing_deg: item.downwind_bearing_deg,
    terrain_slope_deg: 0,
    fuel_dryness_index: 0.5,
    spread_rate_kmh: item.spread_rate_kmh,
    length_to_breadth: 3,
    head_distance_km: item.head_distance_km,
    backing_distance_km: item.head_distance_km / 3,
    area_km2: item.area_km2,
    boundary_status: "heuristic screening estimate",
    geometry: item.geometry,
  })) ?? [], [spread]);

  const threats = useMemo<Threat[]>(() => spread?.threats.map((item, index) => ({
    zone_id: item.zone_id,
    zone_name: item.zone_name,
    priority: item.priority,
    priority_rank: index + 1,
    intersects_now: item.intersects_now,
    intersects_1h: Boolean(item.intersects_by_horizon["1"]),
    intersects_3h: Boolean(item.intersects_by_horizon["3"]),
    intersects_6h: Boolean(item.intersects_by_horizon["6"]),
    distance_km: item.distance_km,
    eti_hours: item.eti_hours,
    downwind_bearing_deg: item.downwind_bearing_deg,
    spread_rate_kmh: spread.horizons[0]?.spread_rate_kmh ?? 0,
    is_at_risk: item.intersects_now || item.eti_hours !== null,
  })) ?? [], [spread]);

  const mapMission: UavMission | null = mission ? toMapMission(mission, telemetry) : null;

  return (
    <div className="relative h-full w-full select-none">
      <RadarMap
        evaluationOverlays={evaluation && historic && layers.evaluation ? [evaluation] : []}
        detections={detections}
        heatSources={heatSources}
        incidents={incidents}
        selectedIncident={selectedIncident}
        snapshots={[]}
        eonetEvents={[]}
        spreadHorizons={spreadHorizons}
        threats={threats}
        geofences={geofences}
        depots={depots}
        teams={[]}
        activeMission={mapMission}
        plannedWaypoints={mission?.route.waypoints.map((waypoint) => ({
          lat: waypoint.lat,
          lon: waypoint.lon,
          phase: waypoint.phase,
        })) ?? []}
        liveWind={spread ? {
          lat: selectedIncident?.centroid_lat ?? 36.2,
          lon: selectedIncident?.centroid_lon ?? 3.0,
          wind_speed_kmh: spread.wind.wind_speed_kmh,
          downwind_bearing_deg: spread.wind.wind_to_deg,
        } : null}
        layers={layers}
        basemap={basemap}
        playbackCutoffMs={cutoffTs}
        onSelectIncident={setSelectedIncident}
      />

      <div className="pointer-events-none absolute left-3 right-3 top-3 z-20 flex items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-2xl oew-glass-card px-3.5 py-2 text-[11px]">
          <div className="font-semibold">{apiStatus}</div>
          <div className="text-slate-500 dark:text-slate-400">
            {detections.length.toLocaleString()} map detections
            {visibleDetectionTotal > detections.length
              ? ` of ${visibleDetectionTotal.toLocaleString()}`
              : ""}
            {` · ${incidents.length} candidate items · ${geofences.length} geofences`}
          </div>
        </div>
        <div className="pointer-events-auto flex gap-2">
        <button type="button" onClick={switchMode} className="rounded-xl oew-glass-card px-3 text-xs">{historic ? "Operational map" : "Soberanes 2016"}</button>
        <button
          type="button"
          onClick={() => refreshNow()}
          disabled={loading}
          className="pointer-events-auto flex items-center gap-1.5 rounded-2xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-slate-950"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button></div>
      </div>

      {errorMessage && (
        <div className="absolute left-1/2 top-16 z-30 flex max-w-[min(720px,calc(100vw-24px))] -translate-x-1/2 items-start gap-2 rounded-xl border border-amber-500/40 bg-white/95 px-3 py-2 text-[11px] text-slate-800 shadow-xl dark:bg-slate-950/95 dark:text-slate-100">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>{errorMessage}</span>
        </div>
      )}

      <nav aria-label="Map panels" className="absolute bottom-20 left-3 z-30 flex gap-2 rounded-xl oew-glass-card p-2 md:hidden">
        {(["map","incident","mission"] as const).map(p => <button key={p} onClick={() => setMobilePanel(p)} aria-pressed={mobilePanel===p} className="px-2 text-xs capitalize">{p}</button>)}
      </nav>
      <div className={`pointer-events-none absolute right-3 top-16 z-20 max-h-[calc(100%-12rem)] overflow-y-auto ${mobilePanel==="mission"?"block":"hidden md:block"}`}>
        <ReconMissionPanel
          events={events}
          streamStatus={streamStatus}
          onInject={() => controlMission(integratedApi.inject)}
          available={Boolean(selectedIncident?.cluster_id && selectedIncident.run_id)}
          assessment={reconAssessment}
          mission={mission}
          telemetry={telemetry.at(-1) ?? null}
          loading={reconBusy}
          error={reconError}
          onAssess={assessRecon}
          onCreate={createReconMission}
          onStart={() => controlMission((id) => integratedApi.startMission(id))}
          onPause={() => controlMission((id) => integratedApi.pauseMission(id))}
          onResume={() => controlMission((id) => integratedApi.resumeMission(id))}
          onAbort={() => controlMission((id) => integratedApi.abortMission(id))}
          onSpeed={(multiplier) => controlMission(id => integratedApi.setMissionSpeed(id,multiplier))}
        />
        {spread && (
          <div className="pointer-events-auto mt-2 max-w-[340px] rounded-xl border border-amber-500/30 bg-white/90 p-2 text-[9px] leading-4 text-slate-700 shadow-lg dark:bg-slate-950/90 dark:text-slate-300">
            <p>{spread.wind.source} · {new Date(spread.wind.observed_at).toLocaleString()} · {spread.wind.wind_speed_kmh.toFixed(1)} km/h from {spread.wind.wind_from_deg}°</p>
            {spread.threats.filter(t => t.intersects_now || Object.values(t.intersects_by_horizon).some(Boolean)).map(t => <p key={t.zone_id}>{t.zone_name} · approximate ETI {t.eti_hours?.toFixed(1) ?? "unavailable"} h</p>)}
            {spread.model_disclaimer}
          </div>
        )}
      </div>

      <div className={`pointer-events-none absolute bottom-32 md:bottom-20 left-3 top-16 z-10 ${mobilePanel==="incident"?"flex":"hidden md:flex"}`}>
        <IntegratedIncidentPanel
          incidents={incidents}
          selectedIncident={selectedIncident}
          loading={loading}
          onSelectIncident={setSelectedIncident}
        />
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20">
        <TimePlaybackBar
          minTs={minTs}
          maxTs={maxTs}
          cutoffTs={cutoffTs}
          playing={playing}
          onTogglePlay={() => setPlaying((current) => !current)}
          onChangeCutoff={setCutoffTs}
          applicableLayers={historic ? ["detections","incidents","burnedArea","evaluation"] : ["detections","incidents","burnedArea","spread","heatSources","depots","geofences","uav"]}
          layers={layers}
          onToggleLayer={toggleLayer}
          basemap={basemap}
          onToggleBasemap={() => setBasemap((current) => current === "dark" ? "satellite" : "dark")}
        />
      </div>
    </div>
  );
}
