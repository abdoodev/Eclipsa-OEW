"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Layers,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Users,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import type { LayerVisibility } from "@/components/RadarMap";
import FieldReportForm from "@/components/team/FieldReportForm";
import { MultiLineActivityChart, StackedBarChart } from "@/components/team/TeamCharts";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import { flushOfflineQueue, getOfflineQueue, type OfflineQueueItem } from "@/lib/offlineQueue";
import { useRealtimeStream } from "@/lib/realtime";
import type {
  EmergencyTeam,
  EonetEvent,
  FieldReportItem,
  Geofence,
  HeatSource,
  Incident,
  IncidentSnapshot,
  InterventionItem,
  InterventionRequestItem,
  SpreadHorizon,
  TeamDashboardData,
  TeamDroneAlertItem,
  TeamOverview,
  ThermalDetection,
  Threat,
} from "@/types/oew";

const RadarMap = dynamic(() => import("@/components/RadarMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-white/85 dark:bg-white/5 text-xs text-slate-500 dark:text-slate-400">
      Loading Field Hazard Map…
    </div>
  ),
});

const INTERVENTION_STATUS_ORDER = [
  "ACKNOWLEDGED",
  "EN_ROUTE",
  "ON_SITE",
  "IN_PROGRESS",
  "COMPLETED",
];

const AVAILABILITY_OPTIONS = ["AVAILABLE", "STANDBY", "EN_ROUTE", "ON_SCENE", "UNAVAILABLE"];

export default function TeamDashboardPage() {
  const { user, loading: authLoading, authorized } = useRequireRole([
    "EMERGENCY_TEAM",
    "ADMIN",
  ]);
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [dashboardData, setDashboardData] = useState<TeamDashboardData | null>(null);
  const [graphPeriod, setGraphPeriod] = useState<"24h" | "7d" | "30d" | "all">("all");
  const [graphsLoading, setGraphsLoading] = useState(false);

  const [interventions, setInterventions] = useState<InterventionItem[]>([]);
  const [requests, setRequests] = useState<InterventionRequestItem[]>([]);
  const [fieldReports, setFieldReports] = useState<FieldReportItem[]>([]);
  const [droneAlerts, setDroneAlerts] = useState<TeamDroneAlertItem[]>([]);

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [detections, setDetections] = useState<ThermalDetection[]>([]);
  const [heatSources, setHeatSources] = useState<HeatSource[]>([]);
  const [eonetEvents, setEonetEvents] = useState<EonetEvent[]>([]);
  const [geofences, setGeofences] = useState<Geofence[]>([]);
  const [teams, setTeams] = useState<EmergencyTeam[]>([]);
  const [snapshots, setSnapshots] = useState<IncidentSnapshot[]>([]);
  const [spreadHorizons, setSpreadHorizons] = useState<SpreadHorizon[]>([]);
  const [threats, setThreats] = useState<Threat[]>([]);
  const [liveWind, setLiveWind] = useState<{
    lat: number;
    lon: number;
    wind_speed_kmh: number;
    downwind_bearing_deg: number;
  } | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);

  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [mapLayers, setMapLayers] = useState<LayerVisibility>({
    detections: true,
    noise: false,
    heatSources: true,
    incidents: true,
    eonetVerified: true,
    spread: true,
    geofences: true,
    depots: false,
    uav: false,
  });

  const [reqIncidentId, setReqIncidentId] = useState<string>("");
  const [reqMessage, setReqMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadIncidentContext = useCallback(async (inc: Incident) => {
    try {
      const [snaps, sp, th] = await Promise.all([
        oewApi.incidentHistory(inc.id),
        oewApi.incidentSpread(inc.id),
        oewApi.incidentThreats(inc.id),
      ]);
      setSnapshots(snaps);
      setSpreadHorizons(sp.horizons);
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
    } catch {
      // Optional context load
    }
  }, []);

  const loadDashboardGraphs = useCallback(async (period: "24h" | "7d" | "30d" | "all") => {
    setGraphsLoading(true);
    try {
      const dash = await oewApi.teamDashboard(period);
      setDashboardData(dash);
    } catch {
      // Handled via main error if needed
    } finally {
      setGraphsLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [ov, dash, myIntv, myReqs, myReps, dAlerts, incs, dets, hs, evs, gfs, tms] =
        await Promise.all([
          oewApi.teamOverview().catch(() => null),
          oewApi.teamDashboard(graphPeriod).catch(() => null),
          oewApi.myInterventions(),
          oewApi.interventionRequests().catch(() => []),
          oewApi.teamFieldReports().catch(() => oewApi.myFieldReports()),
          oewApi.teamDroneAlerts(),
          oewApi.incidents(),
          oewApi.detections(500),
          oewApi.heatSources(),
          oewApi.events(),
          oewApi.geofences(),
          oewApi.teams(),
        ]);
      setOverview(ov);
      if (dash) setDashboardData(dash);
      setInterventions(myIntv);
      setRequests(myReqs);
      setFieldReports(myReps);
      setDroneAlerts(dAlerts);
      setIncidents(incs);
      setDetections(dets.items);
      setHeatSources(hs);
      setEonetEvents(evs.items);
      setGeofences(gfs);
      setTeams(tms);

      if (!selectedIncident && incs.length > 0) {
        const assignedMatch = incs.find((i) => i.id === ov?.assigned_incident_id);
        const target =
          assignedMatch ??
          (ov
            ? [...incs].sort(
                (a, b) =>
                  Math.hypot(a.centroid_lat - ov.station_lat, a.centroid_lon - ov.station_lon) -
                  Math.hypot(b.centroid_lat - ov.station_lat, b.centroid_lon - ov.station_lon)
              )[0]
            : incs[0]);
        if (target) {
          setSelectedIncident(target);
          void loadIncidentContext(target);
        }
      }
      if (!reqIncidentId && incs.length > 0) {
        setReqIncidentId(String(incs[0].id));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team workspace.");
    }
  }, [graphPeriod, loadIncidentContext, reqIncidentId, selectedIncident]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read persistent browser state when subscriptions are installed.
    setOfflineQueue(getOfflineQueue());
    if (typeof window !== "undefined") {
      setIsOnline(navigator.onLine);
      const handleOnline = () => {
        setIsOnline(true);
        void flushOfflineQueue().then((res) => {
          setOfflineQueue(res.remaining);
          if (res.synced > 0) {
            setFeedback(`Synced ${res.synced} queued field update(s).`);
            void loadAll();
          }
        });
      };
      const handleOffline = () => setIsOnline(false);
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  useRealtimeStream(authorized, (evt) => {
    if (evt.type === "INTERVENTION_ASSIGNED" || evt.type === "INTERVENTION_STATUS") {
      void loadAll();
    }
  });

  const canAdvanceStatus = Boolean(overview?.is_leader) || user?.role === "ADMIN";

  const handleAdvanceStatus = async (item: InterventionItem, nextStatus: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    const comment = `Status advanced to ${nextStatus} by field team leader`;
    try {
      await oewApi.updateInterventionStatus(item.id, nextStatus, comment);
      setFeedback(`Intervention #${item.id} updated to ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleAvailabilityChange = async (nextAvail: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await oewApi.updateTeamAvailability(nextAvail);
      setFeedback(`Team availability updated to ${nextAvail}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update availability.");
    } finally {
      setBusy(false);
    }
  };

  const handleAcknowledgeDroneAlert = async (alertId: number) => {
    setBusy(true);
    try {
      await oewApi.acknowledgeAlert(alertId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to acknowledge advisory.");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestIntervention = async (e: FormEvent) => {
    e.preventDefault();
    if (!reqIncidentId) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await oewApi.requestIntervention(
        Number(reqIncidentId),
        reqMessage || "Unit ready to assist on active perimeter."
      );
      setReqMessage("");
      setFeedback("Simulated coordination request submitted for Admin review.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRequest = async (reqId: number) => {
    setBusy(true);
    setError(null);
    try {
      await oewApi.cancelInterventionRequest(reqId);
      setFeedback(`Coordination request #${reqId} cancelled.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel request.");
    } finally {
      setBusy(false);
    }
  };

  const mapCenter: [number, number] = useMemo(() => {
    if (overview) return [overview.station_lat, overview.station_lon];
    return [36.7169, 4.0497];
  }, [overview]);

  const cutoffMs = useMemo(() => {
    if (!dateFilter) return null;
    const ms = new Date(`${dateFilter}T23:59:59Z`).getTime();
    return Number.isNaN(ms) ? null : ms;
  }, [dateFilter]);

  const selectedLatestSnap = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const selectedReviewedReport = useMemo(
    () =>
      fieldReports.find(
        (r) => r.incident_id === selectedIncident?.id && r.review_status === "REVIEWED"
      ) ?? null,
    [fieldReports, selectedIncident?.id]
  );

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  const kpis = dashboardData?.kpis;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        {/* 3.1 Team Information Header */}
        <div className="oew-glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              <span>Emergency Field Operations</span>
              {overview && (
                <>
                  <span>·</span>
                  <span>{overview.region}</span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {overview ? `${overview.team_code} — ${overview.team_name}` : "Team Dispatch Portal"}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              {overview ? (
                <>
                  <span>Team ID: #{overview.team_id}</span>
                  <span>·</span>
                  <span>Role: {overview.user_role}</span>
                  <span>·</span>
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    {overview.is_leader ? "Team Leader" : "Regular Member"}
                  </span>
                  <span>·</span>
                  <span>Admin Status: {overview.administrative_status}</span>
                  <span>·</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Availability: {overview.availability_status}
                  </span>
                  {overview.updated_at && (
                    <>
                      <span>·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Updated: {new Date(overview.updated_at).toLocaleString()}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span>No linked field unit yet — contact Admin to assign your Emergency Team.</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAdvanceStatus && overview && (
              <GlassSelect
                variant="pill"
                value={overview.availability_status}
                disabled={busy}
                onChange={(val) => void handleAvailabilityChange(val)}
                aria-label="Update team availability"
                options={AVAILABILITY_OPTIONS.map((opt) => ({
                  value: opt,
                  label: `Availability: ${opt}`,
                }))}
              />
            )}
            <button
              type="button"
              onClick={() => setBasemap((b) => (b === "dark" ? "satellite" : "dark"))}
              className="rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              Basemap: {basemap === "dark" ? "Dark" : "Satellite"}
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* 3.2 Four Compact Dashboard Statistics Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl oew-glass-card p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Assigned Incidents</span>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              {kpis ? kpis.assigned_incidents_count : "—"}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {kpis
                ? `${kpis.ongoing_assignments_count} ongoing · ${kpis.critical_assigned_incidents_count} critical`
                : "Loading team assignments…"}
            </p>
          </div>

          <div className="rounded-xl oew-glass-card p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Pending Alerts</span>
              <Bell className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              {kpis ? kpis.unacknowledged_relevant_alerts : "—"}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {kpis
                ? `${kpis.critical_unacknowledged_alerts} critical unacknowledged`
                : "Loading relevant alerts…"}
            </p>
          </div>

          <div className="rounded-xl oew-glass-card p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Team Information</span>
              <Users className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              {kpis ? `${kpis.total_members} Members` : "—"}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {kpis
                ? `${kpis.availability_status} · ${kpis.has_leader ? `Leader: ${kpis.leader_name}` : "No leader"}`
                : "Loading unit profile…"}
            </p>
          </div>

          <div className="rounded-xl oew-glass-card p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Field Reports</span>
              <ClipboardCheck className="h-4 w-4 text-sky-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              {kpis ? kpis.total_reports : "—"}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {kpis
                ? `${kpis.pending_review_reports} pending · ${kpis.reviewed_reports} reviewed`
                : "Loading field reports…"}
            </p>
          </div>
        </div>

        {(!isOnline || offlineQueue.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            <span>
              {!isOnline ? "Offline field mode active" : "Pending queued actions"}:{" "}
              {offlineQueue.length} item(s) saved locally for sync.
            </span>
            {offlineQueue.length > 0 && isOnline && (
              <button
                type="button"
                onClick={() =>
                  void flushOfflineQueue().then((res) => {
                    setOfflineQueue(res.remaining);
                    if (res.synced > 0) {
                      setFeedback(`Synced ${res.synced} queued item(s).`);
                      void loadAll();
                    }
                  })
                }
                className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
              >
                Sync Now
              </button>
            )}
          </div>
        )}

        {feedback && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        {/* Map (left 2 cols) + Drone Advisories (right 1 col) */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 px-4 py-2.5 text-xs">
              <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Flame className="h-4 w-4 text-orange-400" />
                Tactical Hazard Map ({incidents.length} incidents · UAV telemetry restricted)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <GlassSelect
                  variant="compact"
                  value={selectedIncident?.id ?? ""}
                  onChange={(val) => {
                    const inc = incidents.find((x) => String(x.id) === val);
                    if (inc) {
                      setSelectedIncident(inc);
                      void loadIncidentContext(inc);
                    }
                  }}
                  aria-label="Select incident on map"
                  options={incidents.map((inc) => ({
                    value: String(inc.id),
                    label: `${inc.incident_code} (${inc.severity})`,
                  }))}
                />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  title="Filter detections up to date"
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 px-2 py-1 text-[11px]"
                />
              </div>
            </div>

            {/* Layer visibility toggles */}
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-slate-200/70 dark:border-white/10 text-[10px]">
              <Layers className="h-3.5 w-3.5 text-slate-500 mr-1" />
              {(
                [
                  ["incidents", "Est. Footprints"],
                  ["detections", "Thermal"],
                  ["eonetVerified", "Verified EONET"],
                  ["geofences", "Protected Zones"],
                  ["spread", "Spread Sim (Est.)"],
                  ["heatSources", "Heat Sources"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMapLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className={`rounded-full px-2 py-0.5 border font-medium transition ${
                    mapLayers[key]
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white"
                      : "border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="h-[380px] sm:h-[440px]">
              <RadarMap
                detections={detections}
                heatSources={heatSources}
                incidents={incidents}
                selectedIncident={selectedIncident}
                snapshots={snapshots}
                eonetEvents={eonetEvents}
                spreadHorizons={spreadHorizons}
                threats={threats}
                geofences={geofences}
                depots={[]}
                teams={teams}
                activeMission={null}
                liveWind={liveWind}
                plannedWaypoints={[]}
                hideUav={true}
                layers={mapLayers}
                basemap={basemap}
                playbackCutoffMs={cutoffMs}
                defaultCenter={mapCenter}
                defaultZoom={9}
                showControls={true}
                showLegend={true}
                onSelectIncident={(inc) => {
                  setSelectedIncident(inc);
                  void loadIncidentContext(inc);
                }}
              />
            </div>

            {/* 3.4 Selected Incident Information Panel */}
            {selectedIncident && (
              <div className="border-t border-slate-200/80 dark:border-white/10 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                      <span>{selectedIncident.incident_code}</span>
                      <span>·</span>
                      <span>{selectedIncident.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Coordinates: {selectedIncident.centroid_lat.toFixed(4)}°N,{" "}
                      {selectedIncident.centroid_lon.toFixed(4)}°E · Spread projection is a
                      simplified simulation only.
                    </div>
                  </div>
                  <Link
                    href={`/team/incidents/${selectedIncident.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-3 py-1.5 text-[11px] font-semibold hover:opacity-90"
                  >
                    View Incident Details <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Severity &amp; Status
                    </div>
                    <div className="font-semibold">
                      {selectedIncident.severity} · {selectedIncident.lifecycle_state}
                    </div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Est. Footprint (Not Burned Area)
                    </div>
                    <div className="font-semibold">{selectedIncident.area_km2.toFixed(2)} km²</div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Max FRP / Detections
                    </div>
                    <div className="font-semibold text-orange-600 dark:text-orange-300">
                      {selectedIncident.max_frp_mw.toFixed(1)} MW · {selectedIncident.detection_count}
                    </div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Thermal Trend / Zones
                    </div>
                    <div className="font-semibold">
                      {selectedLatestSnap?.trend ?? "ACTIVE"} · {threats.length} zone(s)
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    First: {new Date(selectedIncident.first_seen).toLocaleString()} · Latest:{" "}
                    {new Date(selectedIncident.last_seen).toLocaleString()}
                  </span>
                  <span>
                    Assigned Team:{" "}
                    {overview?.assigned_incident_id === selectedIncident.id
                      ? overview.team_code
                      : "Unassigned / Regional"}
                    {selectedReviewedReport
                      ? ` · Reviewed update: ${selectedReviewedReport.category}`
                      : ""}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3.5 Sanitized Drone Advisories */}
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Radio className="h-4 w-4 text-amber-400" />
                Drone Advisories ({droneAlerts.length})
              </h2>
              <Link
                href="/team/alerts?category=UAV_DISPATCH"
                className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                View All Advisories
              </Link>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sanitized reviewed reconnaissance summaries relayed from Admin operations. Depots,
              flight paths, battery, and telemetry remain restricted.
            </p>
            <div className="space-y-2 flex-1 max-h-[460px] overflow-y-auto oew-no-scrollbar pr-0.5">
              {droneAlerts.map((al) => (
                <div
                  key={al.id}
                  className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-sub p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      #{al.id} · {al.incident_code}
                    </span>
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      {al.severity} · SIMULATED
                    </span>
                  </div>
                  <p className="text-slate-800 dark:text-slate-100">
                    {al.advisory_summary || al.message}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                    <span>
                      {al.review_status || "REVIEWED"} ·{" "}
                      {new Date(al.created_at).toLocaleString()}
                      {al.suppressed_count ? ` · ${al.suppressed_count} grouped` : ""}
                    </span>
                    {al.acknowledged ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> Acknowledged
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcknowledgeDroneAlert(al.id)}
                        className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-white dark:text-slate-950"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {droneAlerts.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No UAV hazard advisories currently relayed.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* 3.6 Two Compact Dashboard Graphs */}
        <div className="grid gap-6 lg:grid-cols-2">
          <MultiLineActivityChart
            title="Thermal Activity of Assigned Incidents"
            subtitle="Associated thermal observations grouped by acquisition timestamp"
            yAxisLabel="Detections"
            xAxisLabel="Observation Window"
            periodLabel={`Period: ${graphPeriod.toUpperCase()} · Source: Backend Thermal Detections`}
            latestUpdate={dashboardData?.thermal_activity.latest_update}
            loading={graphsLoading}
            emptyMessage="No thermal observations linked to active assignments for your team yet."
            headerRight={
              <div className="flex items-center gap-1">
                {(["24h", "7d", "30d", "all"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setGraphPeriod(p);
                      void loadDashboardGraphs(p);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                      graphPeriod === p
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                        : "oew-glass-sub text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            }
            series={(dashboardData?.thermal_activity.series ?? []).map((s) => ({
              id: s.incident_id,
              label: `${s.incident_code} (${s.sources.join(",")})`,
              points: s.points.map((pt) => ({ timestamp: pt.timestamp, value: pt.count })),
            }))}
          />

          <StackedBarChart
            title="Team Intervention History"
            subtitle="Recorded assignments, completions, and status transitions from history log"
            yAxisLabel="Events"
            periodLabel={`Period: ${graphPeriod.toUpperCase()} · Source: Intervention History`}
            latestUpdate={dashboardData?.intervention_history.latest_update}
            loading={graphsLoading}
            emptyMessage="No intervention status history recorded for your team yet."
            bars={(dashboardData?.intervention_history.series ?? []).map((b) => ({
              label: b.date,
              values: {
                new_records: b.new_records,
                completed_records: b.completed_records,
                other_updates: b.other_updates,
              },
            }))}
            keys={[
              { key: "new_records", label: "New Assigned", colorClass: "bg-sky-500" },
              { key: "other_updates", label: "Status Updates", colorClass: "bg-amber-500" },
              { key: "completed_records", label: "Completed", colorClass: "bg-emerald-500" },
            ]}
          />
        </div>

        {/* 3.7 My Team Assignments & 3.8 Field Report + Coordination Request */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ClipboardCheck className="h-4 w-4 text-emerald-400" />
              My Team Assignments ({interventions.length})
            </h2>
            {!canAdvanceStatus && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                Only your designated Team Leader can record administrative intervention status
                updates. You have read access and may submit field reports.
              </div>
            )}
            <div className="space-y-3">
              {interventions.map((item) => {
                const relatedCount = fieldReports.filter(
                  (r) => r.intervention_id === item.id || r.incident_id === item.incident_id
                ).length;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-sub p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                          #{item.id} · {item.incident_code}
                        </span>{" "}
                        <span className="text-slate-800 dark:text-slate-100">
                          — {item.incident_name}
                        </span>
                      </div>
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {item.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Severity: {item.incident_severity} · Reports: {relatedCount}
                      </span>
                      <span>
                        Assigned: {new Date(item.created_at).toLocaleDateString()} · Updated:{" "}
                        {new Date(item.updated_at).toLocaleString()}
                      </span>
                    </div>
                    {item.notes && (
                      <p className="text-slate-600 dark:text-slate-300">
                        Admin / Dispatch note: {item.notes}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Link
                        href={`/team/incidents/${item.incident_id}`}
                        className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        View Details →
                      </Link>
                      {canAdvanceStatus && item.status !== "COMPLETED" && (
                        <div className="flex flex-wrap gap-1">
                          {INTERVENTION_STATUS_ORDER.map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={busy || item.status === st}
                              onClick={() => void handleAdvanceStatus(item, st)}
                              className={`rounded px-2 py-1 text-[10px] font-semibold ${
                                item.status === st
                                  ? "bg-emerald-600 text-white"
                                  : "oew-glass-pill text-slate-700 dark:text-slate-200"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {interventions.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active interventions assigned to your team. Submit a simulated coordination
                  request if your unit is ready to deploy.
                </p>
              )}
            </div>
          </section>

          <div className="space-y-6">
            <FieldReportForm
              compact
              interventions={interventions}
              incidents={incidents}
              onOfflineQueued={(q, msg) => {
                setOfflineQueue(q);
                setFeedback(msg);
              }}
              onSuccess={async (msg) => {
                setFeedback(msg);
                await loadAll();
              }}
            />

            {/* 3.8 Simulated Intervention Coordination Request */}
            <form
              onSubmit={handleRequestIntervention}
              className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Send className="h-4 w-4 text-amber-400" />
                  Simulated Intervention Request
                </h2>
                <span className="text-[10px] rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                  SIMULATED COORDINATION
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Records a simulated readiness request for demonstration review. Submitting does not
                initiate an automatic emergency deployment.
              </p>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                  Target Incident
                </label>
                <GlassSelect
                  value={reqIncidentId}
                  onChange={setReqIncidentId}
                  aria-label="Target Incident"
                  className="w-full"
                  options={incidents.map((inc) => ({
                    value: String(inc.id),
                    label: `${inc.incident_code} — ${inc.name} (${inc.severity})`,
                  }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                  Readiness Message
                </label>
                <input
                  type="text"
                  value={reqMessage}
                  onChange={(e) => setReqMessage(e.target.value)}
                  placeholder="Unit available, ready to assist on perimeter…"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              {!canAdvanceStatus && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  Only your Team Leader can submit coordination requests.
                </div>
              )}
              <button
                type="submit"
                disabled={busy || !overview || !canAdvanceStatus || incidents.length === 0}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Submit Coordination Request
              </button>

              {requests.length > 0 && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Request History ({requests.length})
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto oew-no-scrollbar">
                    {requests.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg oew-glass-sub p-2 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {r.incident_code} · {r.team_code}
                          </span>
                          <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-950">
                            {r.status}
                          </span>
                        </div>
                        {r.message && (
                          <div className="text-slate-600 dark:text-slate-300">{r.message}</div>
                        )}
                        {r.review_note && (
                          <div className="text-sky-700 dark:text-sky-300">
                            Admin feedback: {r.review_note}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                          <span>{new Date(r.created_at).toLocaleString()}</span>
                          {r.status === "PENDING" && canAdvanceStatus && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancelRequest(r.id)}
                              className="text-red-600 dark:text-red-400 font-semibold hover:underline"
                            >
                              Cancel Request
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
