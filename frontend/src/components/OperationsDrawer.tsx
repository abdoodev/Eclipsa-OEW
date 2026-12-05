"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  LocateFixed,
  Navigation,
  PanelRightClose,
  Plane,
  Sliders,
  Users,
  Wind,
  XCircle,
  Zap,
} from "lucide-react";
import GlassSelect from "@/components/shared/GlassSelect";
import type {
  AlertLog,
  AlertStats,
  EmergencyTeam,
  Incident,
  MissionPlanPreview,
  UavDepot,
} from "@/types/oew";

interface OperationsDrawerProps {
  selectedIncident: Incident | null;
  incidents: Incident[];
  depots: UavDepot[];
  selectedDepotId: string;
  onSelectDepotId: (id: string) => void;
  planPreview: MissionPlanPreview | null;
  alerts: AlertLog[];
  alertStats: AlertStats | null;
  teams: EmergencyTeam[];
  busy: boolean;
  onPreviewPlan: () => void;
  onInjectEvent: (payload: Record<string, unknown>) => Promise<void>;
  onAcknowledgeAlert: (alertId: number) => Promise<void>;
  onResolveAlert: (alertId: number) => Promise<void>;
  onLocateIncident: (incidentId: number) => Promise<void>;
  onDispatchTeam: (teamId: number, incidentId: number) => Promise<void>;
  onUpdateTeamStatus: (teamId: number, status: string, needsSupport?: boolean) => Promise<void>;
  onCollapse?: () => void;
}

function approxDistKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function OperationsDrawer({
  selectedIncident,
  incidents,
  depots,
  selectedDepotId,
  onSelectDepotId,
  planPreview,
  alerts,
  alertStats,
  teams,
  busy,
  onPreviewPlan,
  onInjectEvent,
  onAcknowledgeAlert,
  onResolveAlert,
  onLocateIncident,
  onDispatchTeam,
  onUpdateTeamStatus,
  onCollapse,
}: OperationsDrawerProps) {
  const [tab, setTab] = useState<"uav" | "alerts" | "teams" | "inject">("uav");
  const [showSuppressed, setShowSuppressed] = useState(false);

  const activeDepot = depots.find((d) => d.depot_id === selectedDepotId);

  const [windSpeed, setWindSpeed] = useState("28");
  const [windBearing, setWindBearing] = useState("240");
  const [rtbReserve, setRtbReserve] = useState("20");
  const [maxWind, setMaxWind] = useState("42");
  const [injectStatus, setInjectStatus] = useState<string | null>(null);

  const visibleAlerts = showSuppressed
    ? alerts
    : alerts.filter((a) => a.status === "SENT");

  const handleInjectFlareUp = async () => {
    const baseLat = selectedIncident?.centroid_lat ?? 36.66;
    const baseLon = selectedIncident?.centroid_lon ?? 4.24;
    setInjectStatus("Injecting synthetic flare-up...");
    await onInjectEvent({
      synthetic_detections: [
        { lat: baseLat + 0.015, lon: baseLon + 0.015, frp_mw: 155 },
        { lat: baseLat + 0.02, lon: baseLon + 0.018, frp_mw: 180 },
        { lat: baseLat - 0.012, lon: baseLon + 0.016, frp_mw: 130 },
      ],
    });
    setInjectStatus("Flare-up injected & pipeline adapted.");
  };

  const handleInjectWind = async (spd: number, brg: number) => {
    setInjectStatus(`Applying wind override (${spd} km/h @ ${brg}°)...`);
    await onInjectEvent({
      wind_override: {
        lat: selectedIncident?.centroid_lat ?? 36.66,
        lon: selectedIncident?.centroid_lon ?? 4.24,
        wind_speed_kmh: spd,
        wind_bearing_deg: brg,
      },
    });
    setInjectStatus(`Wind override (${spd} km/h) applied & missions re-evaluated.`);
  };

  const handleUpdateDepot = async () => {
    if (!selectedDepotId) return;
    setInjectStatus("Updating depot limits...");
    await onInjectEvent({
      depot_update: {
        depot_id: selectedDepotId,
        max_safe_wind_kmh: Number(maxWind),
        mandatory_rtb_reserve_pct: Number(rtbReserve),
      },
    });
    setInjectStatus("Depot limits updated & missions re-evaluated.");
  };

  return (
    <aside className="w-96 h-full oew-glass-card rounded-2xl flex flex-col overflow-hidden pointer-events-auto text-slate-900 dark:text-white">
      {/* Segmented Tab Bar + Collapse Button */}
      <div className="p-2 border-b border-slate-200/80 dark:border-white/10 flex items-center gap-1.5">
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Hide right panel"
            className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10 shrink-0 flex items-center gap-1"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
            Hide
          </button>
        )}
        <div className="flex-1 grid grid-cols-4 gap-1 rounded-xl bg-slate-100/80 dark:bg-white/5 p-1 text-[11px] font-semibold">
          <button
            onClick={() => setTab("uav")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "uav"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Plane className="w-3.5 h-3.5" /> UAV
          </button>
          <button
            onClick={() => setTab("alerts")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "alerts"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Bell className="w-3.5 h-3.5" /> Alerts ({alertStats?.sent ?? 0})
          </button>
          <button
            onClick={() => setTab("teams")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "teams"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Teams ({teams.length})
          </button>
          <button
            onClick={() => setTab("inject")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "inject"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Zap className="w-3.5 h-3.5" /> Inject
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto oew-no-scrollbar">
        {/* Tab 1: UAV Flight Possibility Only */}
        {tab === "uav" && (
          <div className="p-4 space-y-3 text-xs">
          <div className="oew-glass-sub rounded-xl px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
            UAV FLIGHT FEASIBILITY — Checks wind limits, flight range, and mandatory RTB reserve.
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400">
              Launch Depot
            </label>
            <GlassSelect
              value={selectedDepotId}
              onChange={onSelectDepotId}
              aria-label="Launch Depot"
              className="w-full rounded-xl"
              options={depots.map((d) => {
                const dist = selectedIncident
                  ? ` (${approxDistKm(d.latitude, d.longitude, selectedIncident.centroid_lat, selectedIncident.centroid_lon).toFixed(0)} km)`
                  : "";
                return {
                  value: d.depot_id,
                  label: `${d.depot_id} — ${d.name}${dist}`,
                };
              })}
            />
          </div>

          {activeDepot && (
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <div className="oew-glass-sub rounded-xl px-2.5 py-1.5">
                <div className="text-slate-500 dark:text-slate-400">Max Wind</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {activeDepot.max_safe_wind_kmh} km/h
                </div>
              </div>
              <div className="oew-glass-sub rounded-xl px-2.5 py-1.5">
                <div className="text-slate-500 dark:text-slate-400">Battery</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {activeDepot.max_battery_min} min
                </div>
              </div>
              <div className="oew-glass-sub rounded-xl px-2.5 py-1.5">
                <div className="text-slate-500 dark:text-slate-400">RTB Reserve</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {activeDepot.mandatory_rtb_reserve_pct}%
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!selectedIncident || !selectedDepotId || busy}
            onClick={onPreviewPlan}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 disabled:opacity-40 font-semibold flex items-center justify-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5" /> Check Flight Possibility
          </button>

          {planPreview ? (
            <div
              className={`p-3 rounded-xl border space-y-2 ${
                planPreview.feasible
                  ? "bg-emerald-500/10 border-emerald-500/30"
                  : "bg-red-500/10 border-red-500/30"
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-bold">
                <span
                  className={`flex items-center gap-1.5 ${
                    planPreview.feasible
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-red-700 dark:text-red-300"
                  }`}
                >
                  {planPreview.feasible ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  {planPreview.feasible ? "Flight Possible" : "Flight Not Possible"}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-950">
                  {planPreview.feasibility_status}
                </span>
              </div>

              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                {planPreview.reasons.join(" ")}
              </div>

              {planPreview.feasible && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-500/20 text-[11px]">
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Est. Flight Distance
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {planPreview.planned_distance_km.toFixed(1)} km
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Est. Flight Duration
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {planPreview.planned_duration_min.toFixed(1)} min
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="oew-glass-sub rounded-xl p-3 text-[11px] text-slate-500 dark:text-slate-400">
              Select a launch depot and click{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                Check Flight Possibility
              </strong>{" "}
              to verify whether a UAV flight can exist under current conditions.
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Smart Alerts */}
      {tab === "alerts" && (
        <div className="p-4 space-y-3 text-xs">
          {alertStats && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="oew-glass-sub rounded-xl p-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Sent</div>
                <div className="text-sm font-bold text-amber-600 dark:text-amber-300">
                  {alertStats.sent}
                </div>
              </div>
              <div className="oew-glass-sub rounded-xl p-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Suppressed</div>
                <div className="text-sm font-bold text-sky-700 dark:text-sky-300">
                  {alertStats.suppressed}
                </div>
              </div>
              <div className="oew-glass-sub rounded-xl p-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Dedup Rate</div>
                <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {alertStats.suppression_rate_pct.toFixed(0)}%
                </div>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showSuppressed}
              onChange={(e) => setShowSuppressed(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/20"
            />
            Show suppressed duplicate alerts ({alertStats?.suppressed ?? 0})
          </label>

          <div className="space-y-2">
            {visibleAlerts.length === 0 ? (
              <div className="text-slate-500 dark:text-slate-400">No alerts recorded.</div>
            ) : (
              visibleAlerts.map((a) => {
                const availTeam = teams.find((t) => t.status === "AVAILABLE");
                return (
                  <div
                    key={a.id}
                    className={`p-2.5 rounded-xl border text-[11px] space-y-1.5 ${
                      a.resolved
                        ? "oew-glass-sub opacity-60"
                        : a.status === "SUPPRESSED"
                          ? "oew-glass-sub"
                          : a.alert_type === "GEOFENCE_THREAT" ||
                              a.alert_type === "SUPPORT_REQUEST"
                            ? "bg-red-500/10 border-red-500/30"
                            : "bg-amber-500/10 border-amber-500/30"
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold gap-1">
                      <span>
                        {a.alert_type} • {a.incident_code}
                      </span>
                      <div className="flex items-center gap-1">
                        {a.status === "SENT" && a.suppressed_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-sky-500/15 text-sky-700 dark:text-sky-300">
                            {a.suppressed_count} dup
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-slate-900 text-white dark:bg-white dark:text-slate-950">
                          {a.resolved ? "RESOLVED" : a.acknowledged ? "ACK" : a.status}
                        </span>
                      </div>
                    </div>
                    <div>{a.message}</div>
                    {a.suppression_reason && (
                      <div className="text-[10px] text-sky-700 dark:text-sky-300">
                        Suppressed: {a.suppression_reason}
                      </div>
                    )}
                    {a.status === "SENT" && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        <button
                          disabled={busy}
                          onClick={() => void onLocateIncident(a.incident_id)}
                          className="px-2 py-0.5 rounded-lg oew-glass-sub text-[10px] flex items-center gap-1"
                        >
                          <LocateFixed className="w-3 h-3 text-sky-500" /> Locate
                        </button>
                        {!a.acknowledged && (
                          <button
                            disabled={busy}
                            onClick={() => void onAcknowledgeAlert(a.id)}
                            className="px-2 py-0.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[10px] flex items-center gap-1 font-semibold"
                          >
                            <Check className="w-3 h-3" /> Ack
                          </button>
                        )}
                        {!a.resolved && (
                          <button
                            disabled={busy}
                            onClick={() => void onResolveAlert(a.id)}
                            className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-semibold"
                          >
                            Resolve
                          </button>
                        )}
                        {availTeam && !a.resolved && (
                          <button
                            disabled={busy}
                            onClick={() => void onDispatchTeam(availTeam.id, a.incident_id)}
                            className="px-2 py-0.5 rounded-lg bg-orange-600 text-white text-[10px] font-semibold"
                          >
                            Dispatch {availTeam.team_code}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Ground Emergency Teams */}
      {tab === "teams" && (
        <div className="p-4 space-y-3 text-xs">
          <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl px-3 py-2 text-[11px] text-orange-800 dark:text-orange-200">
            Ground Emergency Teams operate independently of UAV missions. Dispatch draws solid
            amber route lines on the map.
          </div>

          {teams.length === 0 ? (
            <div className="text-slate-500 dark:text-slate-400">
              No emergency teams registered.
            </div>
          ) : (
            teams.map((tm) => {
              const targetInc =
                incidents.find((i) => i.id === tm.assigned_incident_id) ?? selectedIncident;
              return (
                <div
                  key={tm.id}
                  className={`p-3 rounded-xl border space-y-2 ${
                    tm.needs_support
                      ? "bg-red-500/10 border-red-500/40"
                      : "oew-glass-sub"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{tm.team_code}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tm.name}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-950">
                      {tm.status}
                    </span>
                  </div>

                  {tm.assigned_incident_code && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between">
                      <span>Assigned: {tm.assigned_incident_code}</span>
                      {tm.eta_min !== null && <span>ETA {tm.eta_min.toFixed(0)} min</span>}
                    </div>
                  )}

                  {tm.needs_support && (
                    <div className="text-[10px] font-semibold text-red-600 dark:text-red-300 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> REINFORCEMENT REQUESTED
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {tm.status === "AVAILABLE" && selectedIncident && (
                      <button
                        disabled={busy}
                        onClick={() => void onDispatchTeam(tm.id, selectedIncident.id)}
                        className="px-2.5 py-1 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[11px] font-semibold"
                      >
                        Dispatch to {selectedIncident.incident_code}
                      </button>
                    )}
                    {tm.status === "EN_ROUTE" && (
                      <button
                        disabled={busy}
                        onClick={() => void onUpdateTeamStatus(tm.id, "ON_SCENE")}
                        className="px-2.5 py-1 rounded-xl bg-amber-600 text-white text-[11px] font-semibold"
                      >
                        Mark On Scene
                      </button>
                    )}
                    {(tm.status === "EN_ROUTE" || tm.status === "ON_SCENE") && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => void onUpdateTeamStatus(tm.id, "CONTAINED")}
                          className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          Contained
                        </button>
                        <button
                          disabled={busy || tm.needs_support}
                          onClick={() => void onUpdateTeamStatus(tm.id, tm.status, true)}
                          className="px-2.5 py-1 rounded-xl bg-red-600 disabled:opacity-40 text-white text-[11px] font-semibold"
                        >
                          Needs Support
                        </button>
                      </>
                    )}
                    {tm.status !== "AVAILABLE" && (
                      <button
                        disabled={busy}
                        onClick={() => void onUpdateTeamStatus(tm.id, "AVAILABLE", false)}
                        className="px-2.5 py-1 rounded-xl bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-white text-[11px]"
                      >
                        Stand Down
                      </button>
                    )}
                    {targetInc && (
                      <button
                        disabled={busy}
                        onClick={() => void onLocateIncident(targetInc.id)}
                        className="px-2 py-1 rounded-xl border border-slate-300 dark:border-white/15 text-[11px]"
                      >
                        Locate
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 4: Scenario Injector */}
      {tab === "inject" && (
        <div className="p-4 space-y-4 text-xs">
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-2.5 text-[11px] text-emerald-800 dark:text-emerald-200">
            Inject live events to trigger instant recomputation of footprints, spread cones,
            alerts, and UAV CONTINUE / REROUTE / ABORT / GROUND decisions.
          </div>

          <button
            disabled={busy}
            onClick={handleInjectFlareUp}
            className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 disabled:opacity-40 font-semibold flex items-center justify-center gap-1.5"
          >
            <Zap className="w-3.5 h-3.5" /> Inject Synthetic Flare-Up (+3 Detections)
          </button>

          <div className="space-y-2 border-t border-slate-200/80 dark:border-white/10 pt-3">
            <div className="font-semibold flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-sky-500" /> Wind Vector Override
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400">
                  Speed (km/h)
                </label>
                <input
                  type="number"
                  value={windSpeed}
                  onChange={(e) => setWindSpeed(e.target.value)}
                  className="w-full mt-0.5 oew-glass-sub rounded-xl px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400">
                  From Bearing (°)
                </label>
                <input
                  type="number"
                  value={windBearing}
                  onChange={(e) => setWindBearing(e.target.value)}
                  className="w-full mt-0.5 oew-glass-sub rounded-xl px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={busy}
                onClick={() => handleInjectWind(Number(windSpeed), Number(windBearing))}
                className="py-1.5 px-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold"
              >
                Apply Wind
              </button>
              <button
                disabled={busy}
                onClick={() => handleInjectWind(52, 260)}
                className="py-1.5 px-2 rounded-xl bg-red-600 text-white font-semibold"
              >
                Storm (52 km/h)
              </button>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200/80 dark:border-white/10 pt-3">
            <div className="font-semibold flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-amber-500" /> Depot Operational Limits
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400">
                  Max Safe Wind (km/h)
                </label>
                <input
                  type="number"
                  value={maxWind}
                  onChange={(e) => setMaxWind(e.target.value)}
                  className="w-full mt-0.5 oew-glass-sub rounded-xl px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400">
                  RTB Reserve (%)
                </label>
                <input
                  type="number"
                  value={rtbReserve}
                  onChange={(e) => setRtbReserve(e.target.value)}
                  className="w-full mt-0.5 oew-glass-sub rounded-xl px-2.5 py-1.5"
                />
              </div>
            </div>
            <button
              disabled={busy}
              onClick={handleUpdateDepot}
              className="w-full py-1.5 px-3 rounded-xl oew-glass-sub hover:opacity-90 font-semibold"
            >
              Update Depot Policy
            </button>
          </div>

          {injectStatus && (
            <div className="text-[11px] bg-sky-500/10 border border-sky-500/30 rounded-xl px-2.5 py-1.5 text-sky-800 dark:text-sky-200">
              {injectStatus}
            </div>
          )}
        </div>
      )}
      </div>
    </aside>
  );
}
