"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Download, RefreshCw, Wind } from "lucide-react";
import IncidentSidebar from "@/components/IncidentSidebar";
import OperationsDrawer from "@/components/OperationsDrawer";
import type { LayerVisibility } from "@/components/RadarMap";
import TimePlaybackBar from "@/components/TimePlaybackBar";
import { getStoredToken, oewApi, WS_BASE } from "@/lib/api";
import { useRealtimeStream } from "@/lib/realtime";
import type {
  AlertLog,
  AlertStats,
  DashboardSummary,
  DecisionLog,
  EmergencyTeam,
  EonetEvent,
  Geofence,
  HealthResponse,
  HeatSource,
  Incident,
  IncidentSnapshot,
  MissionPlanPreview,
  SpreadResponse,
  ThermalDetection,
  Threat,
  UavDepot,
  UavMission,
} from "@/types/oew";

const RadarMap = dynamic(() => import("@/components/RadarMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-obsidian text-gray-400 text-sm">
      Initializing Orbital Earth-Watch Tactical Map...
    </div>
  ),
});

function nearestDepotIdForIncident(inc: Incident | null, deps: UavDepot[]): string {
  if (!inc || deps.length === 0) return deps[0]?.depot_id ?? "";
  let best = deps[0].depot_id;
  let bestDist = Infinity;
  for (const d of deps) {
    const dLat = d.latitude - inc.centroid_lat;
    const dLon = (d.longitude - inc.centroid_lon) * Math.cos((inc.centroid_lat * Math.PI) / 180);
    const dist = Math.hypot(dLat, dLon);
    if (dist < bestDist) {
      bestDist = dist;
      best = d.depot_id;
    }
  }
  return best;
}

export default function AdminOperationsView() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [detections, setDetections] = useState<ThermalDetection[]>([]);
  const [heatSources, setHeatSources] = useState<HeatSource[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [snapshots, setSnapshots] = useState<IncidentSnapshot[]>([]);
  const [eonetEvents, setEonetEvents] = useState<EonetEvent[]>([]);
  const [spread, setSpread] = useState<SpreadResponse | null>(null);
  const [threats, setThreats] = useState<Threat[]>([]);
  const [geofences, setGeofences] = useState<Geofence[]>([]);
  const [depots, setDepots] = useState<UavDepot[]>([]);
  const [selectedDepotId, setSelectedDepotId] = useState<string>("");
  const [alerts, setAlerts] = useState<AlertLog[]>([]);
  const [alertStats, setAlertStats] = useState<AlertStats | null>(null);
  const [teams, setTeams] = useState<EmergencyTeam[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [planPreview, setPlanPreview] = useState<MissionPlanPreview | null>(null);
  const [activeMission, setActiveMission] = useState<UavMission | null>(null);
  const [allMissions, setAllMissions] = useState<UavMission[]>([]);
  const [liveWind, setLiveWind] = useState<{
    lat: number;
    lon: number;
    wind_speed_kmh: number;
    downwind_bearing_deg: number;
  } | null>(null);
  const [decisions, setDecisions] = useState<DecisionLog[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cutoffTs, setCutoffTs] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");
  const [layers, setLayers] = useState<LayerVisibility>({
    detections: true,
    noise: false,
    heatSources: true,
    incidents: true,
    eonetVerified: true,
    spread: true,
    geofences: true,
    depots: true,
    uav: true,
  });

  const loadIncidentDetails = useCallback(async (inc: Incident) => {
    const [snaps, sp, th] = await Promise.all([
      oewApi.incidentHistory(inc.id),
      oewApi.incidentSpread(inc.id),
      oewApi.incidentThreats(inc.id),
    ]);
    setSnapshots(snaps);
    setSpread(sp);
    setThreats(th.threats);
    oewApi
      .liveWind(inc.centroid_lat, inc.centroid_lon)
      .then((w) =>
        setLiveWind({
          lat: inc.centroid_lat,
          lon: inc.centroid_lon,
          wind_speed_kmh: w.wind_speed_kmh,
          downwind_bearing_deg: w.downwind_bearing_deg,
        })
      )
      .catch(() => setLiveWind(null));
  }, []);

  const refreshAll = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [h, detRes, hs, incs, evRes, gfs, deps, alr, stats, msns, decs, tms, sum] =
        await Promise.all([
          oewApi.health(),
          oewApi.detections(5000),
          oewApi.heatSources(),
          oewApi.incidents(),
          oewApi.events(),
          oewApi.geofences(),
          oewApi.depots(),
          oewApi.alerts(100),
          oewApi.alertStats(),
          oewApi.missions(),
          oewApi.decisions(),
          oewApi.teams(),
          oewApi.dashboardSummary(),
        ]);
      setHealth(h);
      setDetections(detRes.items);
      setHeatSources(hs);
      setIncidents(incs);
      setEonetEvents(evRes.items);
      setGeofences(gfs);
      setDepots(deps);
      setAlerts(alr);
      setAlertStats(stats);
      setDecisions(decs);
      setTeams(tms);
      setSummary(sum);

      setAllMissions(msns);
      const nextInc =
        incs.find((x) => x.id === selectedIncident?.id) ?? incs[0] ?? null;
      if (deps.length > 0 && !selectedDepotId) {
        setSelectedDepotId(nearestDepotIdForIncident(nextInc, deps));
      }
      if (msns.length > 0) {
        const incMatch =
          msns.find(
            (m) =>
              nextInc &&
              m.incident_id === nextInc.id &&
              ["ACTIVE", "RETURNING", "PLANNED"].includes(m.status)
          ) ??
          msns.find((m) => nextInc && m.incident_id === nextInc.id) ??
          msns[0];
        setActiveMission(incMatch);
      }
      setSelectedIncident(nextInc);
      if (nextInc) {
        await loadIncidentDetails(nextInc);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load OEW radar data");
    } finally {
      setLoading(false);
    }
  }, [loadIncidentDetails, selectedDepotId, selectedIncident?.id]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useRealtimeStream(true, (evt) => {
    if (
      evt.type === "INTERVENTION_STATUS" ||
      evt.type === "CITIZEN_REPORT_SUBMITTED" ||
      evt.type === "PUBLIC_WARNING_PUBLISHED"
    ) {
      void refreshAll();
    }
  });

  useEffect(() => {
    if (!activeMission || !["ACTIVE", "RETURNING"].includes(activeMission.status)) {
      return;
    }
    const token = getStoredToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let wsClosed = false;

    const applyTelemetry = (msg: Record<string, unknown>) => {
      const patch = (m: UavMission): UavMission => ({
        ...m,
        status: String(msg.status ?? m.status),
        current_phase: String(msg.phase ?? m.current_phase),
        current_lat: Number(msg.lat ?? m.current_lat),
        current_lon: Number(msg.lon ?? m.current_lon),
        current_heading_deg: Number(msg.heading_deg ?? m.current_heading_deg),
        current_ground_speed_kmh: Number(
          msg.ground_speed_kmh ?? m.current_ground_speed_kmh
        ),
        current_battery_pct: Number(msg.battery_pct ?? m.current_battery_pct),
        wind_speed_kmh: Number(msg.wind_speed_kmh ?? m.wind_speed_kmh),
        downwind_bearing_deg: Number(
          msg.downwind_bearing_deg ?? m.downwind_bearing_deg
        ),
        headwind_kmh: Number(msg.headwind_kmh ?? m.headwind_kmh),
        crosswind_kmh: Number(msg.crosswind_kmh ?? m.crosswind_kmh),
        achieved_coverage_pct: Number(msg.coverage_pct ?? m.achieved_coverage_pct),
        current_waypoint_idx: Number(msg.waypoint_idx ?? m.current_waypoint_idx),
        trail: Array.isArray(msg.trail) ? (msg.trail as number[][]) : m.trail,
      });
      setActiveMission((prev) =>
        prev && prev.id === msg.mission_id ? patch(prev) : prev
      );
      setAllMissions((prev) =>
        prev.map((m) => (m.id === msg.mission_id ? patch(m) : m))
      );
      if (
        msg.status &&
        ["COMPLETED", "GROUNDED", "ABORTED"].includes(String(msg.status))
      ) {
        void oewApi.decisions().then(setDecisions).catch(() => {});
      }
    };

    const startHttpFallback = () => {
      if (wsClosed || fallbackTimer) return;
      fallbackTimer = setInterval(() => {
        void oewApi
          .tickMission(activeMission.id, 120)
          .then((updated) => {
            setActiveMission(updated);
            setAllMissions((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m))
            );
          })
          .catch(() => {});
      }, 2500);
    };

    const ws = new WebSocket(`${WS_BASE}/uav/missions/${activeMission.id}/ws${qs}`);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as Record<string, unknown>;
        if (msg.error) return;
        applyTelemetry(msg);
      } catch {
        // Ignore malformed frame
      }
    };
    ws.onerror = () => startHttpFallback();
    ws.onclose = (ev) => {
      if (!wsClosed && ev.code !== 1000 && ["ACTIVE", "RETURNING"].includes(activeMission.status)) {
        startHttpFallback();
      }
    };
    return () => {
      wsClosed = true;
      if (fallbackTimer) clearInterval(fallbackTimer);
      ws.close();
    };
  }, [activeMission?.id, activeMission?.status]);

  const { minTs, maxTs } = useMemo(() => {
    if (detections.length === 0) return { minTs: null, maxTs: null };
    let lo = Infinity;
    let hi = -Infinity;
    for (const d of detections) {
      const t = new Date(d.acq_time).getTime();
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
    return { minTs: lo, maxTs: hi };
  }, [detections]);

  useEffect(() => {
    if (!playing || minTs === null || maxTs === null) return;
    const timer = setInterval(() => {
      setCutoffTs((prev) => {
        const cur = prev ?? minTs;
        const next = cur + 3600000 * 3;
        if (next >= maxTs) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 700);
    return () => clearInterval(timer);
  }, [playing, minTs, maxTs]);

  const handleSelectIncident = async (inc: Incident) => {
    setSelectedIncident(inc);
    setPlanPreview(null);
    if (depots.length > 0) {
      setSelectedDepotId(nearestDepotIdForIncident(inc, depots));
    }
    const matched =
      allMissions.find(
        (m) =>
          m.incident_id === inc.id &&
          ["ACTIVE", "RETURNING", "PLANNED"].includes(m.status)
      ) ?? allMissions.find((m) => m.incident_id === inc.id);
    if (matched) {
      setActiveMission(matched);
    }
    try {
      await loadIncidentDetails(inc);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed loading incident details");
    }
  };

  const handlePreviewPlan = async () => {
    if (!selectedIncident || !selectedDepotId) return;
    setBusy(true);
    try {
      setPlanPreview(await oewApi.planUav(selectedIncident.id, selectedDepotId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to plan UAV route");
    } finally {
      setBusy(false);
    }
  };

  const handleLaunchMission = async () => {
    if (!selectedIncident || !selectedDepotId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const m = await oewApi.createMission(selectedIncident.id, selectedDepotId);
      const finalM =
        m.feasibility_status !== "NO_GO" ? await oewApi.startMission(m.id) : m;
      setActiveMission(finalM);
      setAllMissions((prev) => [finalM, ...prev.filter((x) => x.id !== finalM.id)]);
      if (finalM.feasibility_status === "NO_GO") {
        setErrorMsg(finalM.reasons?.[0] || "Mission is NO-GO from selected depot.");
      }
      setDecisions(await oewApi.decisions());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to launch mission");
    } finally {
      setBusy(false);
    }
  };

  const handleTickMission = async (seconds: number) => {
    if (!activeMission) return;
    setBusy(true);
    try {
      const updated = await oewApi.tickMission(activeMission.id, seconds);
      setActiveMission(updated);
      setAllMissions((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to step UAV simulation");
    } finally {
      setBusy(false);
    }
  };

  const handleAbortMission = async () => {
    if (!activeMission) return;
    setBusy(true);
    try {
      const aborted = await oewApi.abortMission(activeMission.id);
      setActiveMission(aborted);
      setAllMissions((prev) => prev.map((m) => (m.id === aborted.id ? aborted : m)));
      setDecisions(await oewApi.decisions());
    } finally {
      setBusy(false);
    }
  };

  const handleInjectEvent = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      await oewApi.injectEvent(payload);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Event injection failed");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLifecycle = async (incidentId: number, lifecycleState: string) => {
    setBusy(true);
    try {
      await oewApi.updateLifecycle(incidentId, lifecycleState);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed updating lifecycle");
    } finally {
      setBusy(false);
    }
  };

  const handleCitizenReport = async (incidentId: number, confirmsFire: boolean) => {
    setBusy(true);
    try {
      await oewApi.submitCitizenReport(incidentId, confirmsFire);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed submitting report");
    } finally {
      setBusy(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId: number) => {
    setBusy(true);
    try {
      await oewApi.acknowledgeAlert(alertId);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleResolveAlert = async (alertId: number) => {
    setBusy(true);
    try {
      await oewApi.resolveAlert(alertId);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleLocateIncident = async (incidentId: number) => {
    const target = incidents.find((x) => x.id === incidentId);
    if (target) await handleSelectIncident(target);
  };

  const handleDispatchTeam = async (teamId: number, incidentId: number) => {
    setBusy(true);
    try {
      await oewApi.dispatchTeam(teamId, incidentId);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed dispatching ground team");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTeamStatus = async (
    teamId: number,
    status: string,
    needsSupport?: boolean
  ) => {
    setBusy(true);
    try {
      await oewApi.updateTeamStatus(teamId, status, needsSupport);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed updating team status");
    } finally {
      setBusy(false);
    }
  };

  const handleViewportBounds = useCallback((bbox: string) => {
    oewApi
      .detectionsByBbox(bbox, 1500)
      .then((res) => {
        if (res.items.length > 0) setDetections(res.items);
      })
      .catch(() => {});
  }, []);

  const handleExportSituationReport = useCallback(async (incidentId: number) => {
    try {
      const rep = await oewApi.situationReport(incidentId);
      const blob = new Blob([JSON.stringify(rep, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `oew-incident-${incidentId}-sitrep.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed exporting situation report");
    }
  }, []);

  const rtbAlertMission = useMemo(
    () =>
      allMissions.find(
        (m) =>
          (m.status === "ACTIVE" || m.status === "RETURNING") &&
          m.current_battery_pct <= 28
      ) ?? null,
    [allMissions]
  );

  return (
    <div className="relative w-full h-full select-none">
      <RadarMap
        detections={detections}
        heatSources={heatSources}
        incidents={incidents}
        selectedIncident={selectedIncident}
        snapshots={snapshots}
        eonetEvents={eonetEvents}
        spreadHorizons={spread?.horizons ?? []}
        threats={threats}
        geofences={geofences}
        depots={depots}
        teams={teams}
        activeMission={activeMission}
        allMissions={allMissions}
        liveWind={liveWind}
        plannedWaypoints={planPreview?.waypoints ?? []}
        layers={layers}
        basemap={basemap}
        playbackCutoffMs={cutoffTs}
        onViewportBounds={handleViewportBounds}
        onSelectIncident={handleSelectIncident}
      />

      {/* Top Floating HUD Bar (to the right of Top-Left Icon Dock) */}
      <div className="absolute top-3 left-3 lg:left-[305px] right-3 z-20 flex flex-wrap items-center justify-end lg:justify-between gap-2 pointer-events-none">
        <div className="hidden lg:flex oew-glass-card rounded-2xl px-3.5 py-2 text-[11px] flex-wrap items-center gap-2 pointer-events-auto">
          {health && (
            <span className="font-semibold text-slate-800 dark:text-white">
              {health.counts.detections ?? 0} detections ({health.postgis_enabled ? "PostGIS" : health.database})
            </span>
          )}
          {summary && (
            <span className="text-slate-600 dark:text-slate-300 border-l border-slate-300 dark:border-white/15 pl-2">
              Confirmed {summary.confirmed_incidents}/{summary.active_incidents} &bull; Zones{" "}
              {summary.threatened_zones} &bull; Teams {summary.deployed_teams} &bull; Unack{" "}
              {summary.unacknowledged_critical_alerts}
            </span>
          )}
          {liveWind && (
            <span className="text-sky-700 dark:text-sky-300 border-l border-slate-300 dark:border-white/15 pl-2 inline-flex items-center gap-1 font-medium">
              <Wind className="w-3 h-3" />
              {liveWind.wind_speed_kmh.toFixed(1)} km/h → {liveWind.downwind_bearing_deg.toFixed(0)}°
            </span>
          )}
          {rtbAlertMission && (
            <span className="bg-amber-500/20 border border-amber-500/40 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-lg font-semibold">
              UAV {rtbAlertMission.mission_code} Low Battery ({rtbAlertMission.current_battery_pct.toFixed(0)}%) — Relief Needed
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {selectedIncident && (
            <button
              type="button"
              onClick={() => void handleExportSituationReport(selectedIncident.id)}
              className="oew-glass-card rounded-2xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-white hover:opacity-90 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          )}
          <button
            onClick={() => void refreshAll()}
            disabled={loading || busy}
            className="rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-lg hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-red-600/95 dark:bg-red-950/95 border border-red-400/60 text-white px-4 py-2 rounded-2xl text-xs flex items-center gap-2 shadow-2xl">
          <AlertCircle className="w-4 h-4 text-white" />
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="ml-2 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Left & Right Floating Cards (clearing Top-Left Icon Dock & Bottom Profile/Time Bars) */}
      <div className="absolute top-16 bottom-20 left-3 right-3 z-10 flex justify-between gap-4 pointer-events-none">
        <IncidentSidebar
          incidents={incidents}
          selectedIncident={selectedIncident}
          snapshots={snapshots}
          spread={spread}
          threats={threats}
          busy={busy}
          onSelectIncident={handleSelectIncident}
          onUpdateLifecycle={handleUpdateLifecycle}
          onCitizenReport={handleCitizenReport}
          onExportSituationReport={handleExportSituationReport}
        />

        <OperationsDrawer
          selectedIncident={selectedIncident}
          incidents={incidents}
          depots={depots}
          selectedDepotId={selectedDepotId}
          onSelectDepotId={setSelectedDepotId}
          planPreview={planPreview}
          activeMission={activeMission}
          alerts={alerts}
          alertStats={alertStats}
          decisions={decisions}
          teams={teams}
          busy={busy}
          onPreviewPlan={handlePreviewPlan}
          onLaunchMission={handleLaunchMission}
          onTickMission={handleTickMission}
          onAbortMission={handleAbortMission}
          onInjectEvent={handleInjectEvent}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          onResolveAlert={handleResolveAlert}
          onLocateIncident={handleLocateIncident}
          onDispatchTeam={handleDispatchTeam}
          onUpdateTeamStatus={handleUpdateTeamStatus}
        />
      </div>

      {/* Bottom Playback & Layer Pill (clears Bottom-Left Profile Pill) */}
      <div className="absolute bottom-3 left-3 lg:left-[335px] right-3 z-20 pointer-events-none hidden sm:block">
        <TimePlaybackBar
          minTs={minTs}
          maxTs={maxTs}
          cutoffTs={cutoffTs}
          playing={playing}
          onTogglePlay={() => setPlaying((p) => !p)}
          onChangeCutoff={setCutoffTs}
          layers={layers}
          onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
          basemap={basemap}
          onToggleBasemap={() =>
            setBasemap((b) => (b === "dark" ? "satellite" : "dark"))
          }
        />
      </div>
    </div>
  );
}
