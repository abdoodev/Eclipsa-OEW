"use client";

import dynamic from "next/dynamic";
import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  ClipboardCheck,
  FilePlus2,
  Flame,
  Radio,
  RefreshCw,
  Send,
  Shield,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import {
  enqueueOfflineItem,
  flushOfflineQueue,
  getOfflineQueue,
  type OfflineQueueItem,
} from "@/lib/offlineQueue";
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
  SpreadHorizon,
  TeamDroneAlertItem,
  TeamMembershipInfo,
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

export default function TeamDashboardPage() {
  const { user, loading: authLoading, authorized } = useRequireRole([
    "EMERGENCY_TEAM",
    "ADMIN",
  ]);
  const [membership, setMembership] = useState<TeamMembershipInfo | null>(null);
  const [interventions, setInterventions] = useState<InterventionItem[]>([]);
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
  const [reqIncidentId, setReqIncidentId] = useState<string>("");
  const [reqMessage, setReqMessage] = useState("");

  const [reportInterventionId, setReportInterventionId] = useState<string>("");
  const [reportCategory, setReportCategory] = useState("CONTAINMENT_UPDATE");
  const [reportDescription, setReportDescription] = useState("");
  const [reportNotes, setReportNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadIncidentContext = async (inc: Incident) => {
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
  };

  const loadAll = async () => {
    setError(null);
    try {
      const [mem, myIntv, myReps, dAlerts, incs, dets, hs, evs, gfs, tms] =
        await Promise.all([
          oewApi.myTeam(),
          oewApi.myInterventions(),
          oewApi.myFieldReports(),
          oewApi.teamDroneAlerts(),
          oewApi.incidents(),
          oewApi.detections(500),
          oewApi.heatSources(),
          oewApi.events(),
          oewApi.geofences(),
          oewApi.teams(),
        ]);
      setMembership(mem);
      setInterventions(myIntv);
      setFieldReports(myReps);
      setDroneAlerts(dAlerts);
      setIncidents(incs);
      setDetections(dets.items);
      setHeatSources(hs);
      setEonetEvents(evs.items);
      setGeofences(gfs);
      setTeams(tms);

      if (!selectedIncident && incs.length > 0) {
        setSelectedIncident(incs[0]);
        void loadIncidentContext(incs[0]);
      }
      if (!reqIncidentId && incs.length > 0) {
        setReqIncidentId(String(incs[0].id));
      }
      if (!reportInterventionId && myIntv.length > 0) {
        setReportInterventionId(String(myIntv[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team workspace.");
    }
  };

  useEffect(() => {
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
      void loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  useRealtimeStream(authorized, (evt) => {
    if (evt.type === "INTERVENTION_ASSIGNED" || evt.type === "INTERVENTION_STATUS") {
      void loadAll();
    }
  });

  const canAdvanceStatus =
    Boolean(membership?.is_leader) || user?.role === "ADMIN";

  const handleAdvanceStatus = async (item: InterventionItem, nextStatus: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    const comment = `Status advanced to ${nextStatus} by field team`;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineQueue(
        enqueueOfflineItem({
          kind: "UPDATE_STATUS",
          intervention_id: item.id,
          status: nextStatus,
          comment,
        })
      );
      setFeedback(`Offline mode: queued ${nextStatus} update for auto-sync.`);
      setBusy(false);
      return;
    }
    try {
      await oewApi.updateInterventionStatus(item.id, nextStatus, comment);
      setFeedback(`Intervention #${item.id} updated to ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      if (err instanceof TypeError) {
        setOfflineQueue(
          enqueueOfflineItem({
            kind: "UPDATE_STATUS",
            intervention_id: item.id,
            status: nextStatus,
            comment,
          })
        );
        setFeedback(`Connection interrupted: queued ${nextStatus} update for sync.`);
      } else {
        setError(err instanceof Error ? err.message : "Status update failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFieldReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportInterventionId) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineQueue(
        enqueueOfflineItem({
          kind: "SUBMIT_FIELD_REPORT",
          intervention_id: Number(reportInterventionId),
          category: reportCategory,
          description: reportDescription,
          notes: reportNotes || undefined,
        })
      );
      setReportDescription("");
      setReportNotes("");
      setFeedback("Offline mode: field observation queued for sync.");
      setBusy(false);
      return;
    }
    try {
      await oewApi.submitFieldReport(Number(reportInterventionId), {
        category: reportCategory,
        description: reportDescription,
        notes: reportNotes || undefined,
      });
      setReportDescription("");
      setReportNotes("");
      setFeedback("Field observation report submitted for Admin review.");
      await loadAll();
    } catch (err) {
      if (err instanceof TypeError) {
        setOfflineQueue(
          enqueueOfflineItem({
            kind: "SUBMIT_FIELD_REPORT",
            intervention_id: Number(reportInterventionId),
            category: reportCategory,
            description: reportDescription,
            notes: reportNotes || undefined,
          })
        );
        setReportDescription("");
        setReportNotes("");
        setFeedback("Connection interrupted: field report queued locally.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to submit field report.");
      }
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
      setFeedback("Voluntary intervention request sent to Admin Dispatch.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
              Emergency Field Operations
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {membership ? `${membership.team_code} — ${membership.team_name}` : "Team Dispatch Portal"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {membership
                ? `Unit status: ${membership.status} · ${
                    membership.is_leader ? "Team Leader (status actions enabled)" : "Responder (read + field reports)"
                  }`
                : "No linked field unit yet — contact Admin to assign your Emergency Team."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setBasemap((b) => (b === "dark" ? "satellite" : "dark"))
              }
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              Basemap: {basemap === "dark" ? "Dark" : "Satellite"}
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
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

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 px-4 py-2.5 text-xs">
              <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Flame className="h-4 w-4 text-orange-400" />
                Tactical Hazard Map ({incidents.length} incidents · UAV layer restricted)
              </span>
              {selectedIncident && (
                <span className="font-mono text-[11px] text-sky-700 dark:text-sky-300">
                  Selected: {selectedIncident.incident_code} ({selectedIncident.severity})
                </span>
              )}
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
                layers={{
                  detections: true,
                  noise: false,
                  heatSources: true,
                  incidents: true,
                  eonetVerified: true,
                  spread: true,
                  geofences: true,
                  depots: false,
                  uav: false,
                }}
                basemap={basemap}
                playbackCutoffMs={null}
                onSelectIncident={(inc) => {
                  setSelectedIncident(inc);
                  void loadIncidentContext(inc);
                }}
              />
            </div>
          </div>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Radio className="h-4 w-4 text-amber-400" />
              Sanitized Drone Advisories ({droneAlerts.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              High-level hazard alerts relayed from Admin drone operations. Depots, flight
              paths, battery, and telemetry remain strictly restricted to Admin.
            </p>
            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {droneAlerts.map((al) => (
                <div
                  key={al.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      {al.incident_code}
                    </span>
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      {al.severity}{al.simulated ? " · SIMULATED" : ""}
                    </span>
                  </div>
                  <p className="text-slate-800 dark:text-slate-100">{al.message}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {new Date(al.created_at).toLocaleString()}
                  </p>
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

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ClipboardCheck className="h-4 w-4 text-emerald-400" />
              My Team Assignments ({interventions.length})
            </h2>
            {!canAdvanceStatus && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                Only your designated Team Leader can advance assignment status. You can still
                inspect assignments and submit field reports.
              </div>
            )}
            <div className="space-y-3">
              {interventions.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                        {item.incident_code}
                      </span>{" "}
                      <span className="text-slate-800 dark:text-slate-100">— {item.incident_name}</span>
                    </div>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {item.status}
                    </span>
                  </div>
                  {item.notes && <p className="text-slate-500 dark:text-slate-400">Dispatch note: {item.notes}</p>}
                  {canAdvanceStatus && item.status !== "COMPLETED" && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {INTERVENTION_STATUS_ORDER.map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || item.status === st}
                          onClick={() => void handleAdvanceStatus(item, st)}
                          className={`rounded px-2 py-1 text-[10px] font-semibold ${
                            item.status === st
                              ? "bg-emerald-600 text-white"
                              : "border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {interventions.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active interventions assigned to your team. Submit a voluntary request below
                  if your unit is ready to deploy.
                </p>
              )}
            </div>
          </section>

          <div className="space-y-6">
            <form
              onSubmit={handleSubmitFieldReport}
              className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <FilePlus2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                Submit Field Observation Report
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Intervention</label>
                  <select
                    value={reportInterventionId}
                    onChange={(e) => setReportInterventionId(e.target.value)}
                    disabled={interventions.length === 0}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {interventions.map((i) => (
                      <option key={i.id} value={i.id}>
                        #{i.id} · {i.incident_code} ({i.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Category</label>
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="CONTAINMENT_UPDATE">Containment Update</option>
                    <option value="SPOT_FIRE">Spot Fire / Wind Shift</option>
                    <option value="ACCESS_BLOCKED">Road / Access Blocked</option>
                    <option value="SUPPORT_NEEDED">Additional Support Needed</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Observation</label>
                <textarea
                  rows={2}
                  required
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="Describe flame front behavior, wind conditions, or containment line…"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Extra Notes (optional)</label>
                <input
                  type="text"
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || interventions.length === 0}
                className="w-full rounded-lg bg-slate-900 dark:bg-white px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
              >
                Send Field Report
              </button>
              {fieldReports.length > 0 && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Recent Submissions ({fieldReports.length})
                  </p>
                  {fieldReports.slice(0, 3).map((rep) => (
                    <div
                      key={rep.id}
                      className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <span>
                        {rep.category}: {rep.description.slice(0, 50)}
                      </span>
                      <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] text-sky-700 dark:text-sky-300">
                        {rep.review_status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <form
              onSubmit={handleRequestIntervention}
              className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Send className="h-4 w-4 text-amber-400" />
                Voluntary Intervention Request
              </h2>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Target Incident</label>
                <select
                  value={reqIncidentId}
                  onChange={(e) => setReqIncidentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.incident_code} — {inc.name} ({inc.severity})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Readiness Message</label>
                <input
                  type="text"
                  value={reqMessage}
                  onChange={(e) => setReqMessage(e.target.value)}
                  placeholder="Unit available 15 km east, ready to deploy…"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !membership || incidents.length === 0}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Request Dispatch Authorization
              </button>
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
