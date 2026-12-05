"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Flame, Layers, RefreshCw, Search } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import type { LayerVisibility } from "@/components/RadarMap";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type {
  EmergencyTeam,
  EonetEvent,
  Geofence,
  HeatSource,
  Incident,
  IncidentSnapshot,
  SpreadHorizon,
  TeamOverview,
  ThermalDetection,
  Threat,
} from "@/types/oew";

const RadarMap = dynamic(() => import("@/components/RadarMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-white/85 dark:bg-white/5 text-xs text-slate-500 dark:text-slate-400">
      Loading Operations Radar Map…
    </div>
  ),
});

function regionForCoords(lat: number, lon: number): string {
  if (lat >= 36.2 && lat <= 37.1 && lon >= 3.5 && lon <= 4.8) return "Tizi Ouzou / Kabylie";
  if (lat >= 36.3 && lat <= 37.1 && lon >= 7.6 && lon <= 8.7) return "El Tarf / North-East";
  if (lat >= 36.3 && lat <= 37.0 && lon >= 4.8 && lon <= 5.6) return "Bejaia / Coastal";
  if (lat >= 35.6 && lat <= 36.5 && lon >= 1.0 && lon <= 2.3) return "Chlef / Ouarsenis";
  return "Northern Algeria";
}

function classifyIncident(inc: Incident): string {
  const ctx = String(inc.evidence_breakdown?.industrial_context ?? "").toUpperCase();
  if (ctx === "NEAR_KNOWN_STATIONARY_HEAT_SOURCE") return "NEAR_STATIONARY_HEAT";
  if (inc.status === "FALSE_ALARM" || inc.lifecycle_state === "FALSE_ALARM") return "FALSE_ALARM";
  if (inc.eonet_event_id) return "CONFIRMED_WILDFIRE_EVENT";
  return "WILDFIRE_CANDIDATE";
}

export default function TeamOperationsRadarPage() {
  const { loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const [overview, setOverview] = useState<TeamOverview | null>(null);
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

  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [classificationFilter, setClassificationFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");
  const [layers, setLayers] = useState<LayerVisibility>({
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
      // ignore context failures
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [ov, incs, dets, hs, evs, gfs, tms] = await Promise.all([
        oewApi.teamOverview().catch(() => null),
        oewApi.incidents(),
        oewApi.detections(800),
        oewApi.heatSources(),
        oewApi.events(),
        oewApi.geofences(),
        oewApi.teams(),
      ]);
      setOverview(ov);
      setIncidents(incs);
      setDetections(dets.items);
      setHeatSources(hs);
      setEonetEvents(evs.items);
      setGeofences(gfs);
      setTeams(tms);

      if (incs.length > 0 && !selectedIncident) {
        const assigned = incs.find((x) => x.id === ov?.assigned_incident_id) ?? incs[0];
        setSelectedIncident(assigned);
        void loadIncidentContext(assigned);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Operations Radar.");
    }
  }, [loadIncidentContext, selectedIncident]);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      const reg = regionForCoords(inc.centroid_lat, inc.centroid_lon);
      const cls = classifyIncident(inc);
      if (severityFilter !== "ALL" && inc.severity !== severityFilter) return false;
      if (classificationFilter !== "ALL" && cls !== classificationFilter) return false;
      if (statusFilter !== "ALL" && inc.lifecycle_state !== statusFilter && inc.status !== statusFilter)
        return false;
      if (regionFilter !== "ALL" && reg !== regionFilter) return false;
      if (dateFilter && inc.last_seen.slice(0, 10) > dateFilter) return false;
      if (!q) return true;
      return (
        inc.incident_code.toLowerCase().includes(q) ||
        inc.name.toLowerCase().includes(q) ||
        reg.toLowerCase().includes(q)
      );
    });
  }, [incidents, search, severityFilter, classificationFilter, statusFilter, regionFilter, dateFilter]);

  const regions = useMemo(
    () => Array.from(new Set(incidents.map((i) => regionForCoords(i.centroid_lat, i.centroid_lon)))),
    [incidents]
  );

  const latestDataTimestamp = useMemo(() => {
    if (incidents.length === 0) return null;
    return incidents.reduce(
      (max, inc) => (inc.last_seen > max ? inc.last_seen : max),
      incidents[0].last_seen
    );
  }, [incidents]);

  const cutoffMs = useMemo(() => {
    if (!dateFilter) return null;
    const ms = new Date(`${dateFilter}T23:59:59Z`).getTime();
    return Number.isNaN(ms) ? null : ms;
  }, [dateFilter]);

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Geographic Situational Awareness
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Operations Radar</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest satellite incident timestamp:{" "}
              {latestDataTimestamp ? new Date(latestDataTimestamp).toLocaleString() : "Unavailable"}
            </p>
          </div>
          <div className="flex items-center gap-2">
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
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="oew-glass-card rounded-2xl p-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, or region…"
              className="w-full rounded-lg oew-glass-input pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <GlassSelect
            value={regionFilter}
            onChange={setRegionFilter}
            aria-label="Filter by region"
            className="w-full"
            options={[
              { value: "ALL", label: "All Regions" },
              ...regions.map((r) => ({ value: r, label: r })),
            ]}
          />
          <GlassSelect
            value={severityFilter}
            onChange={setSeverityFilter}
            aria-label="Filter by severity"
            className="w-full"
            options={[
              { value: "ALL", label: "All Severities" },
              ...["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => ({ value: s, label: s })),
            ]}
          />
          <GlassSelect
            value={classificationFilter}
            onChange={setClassificationFilter}
            aria-label="Filter by classification"
            className="w-full"
            options={[
              { value: "ALL", label: "All Classifications" },
              { value: "CONFIRMED_WILDFIRE_EVENT", label: "Confirmed Event" },
              { value: "WILDFIRE_CANDIDATE", label: "Wildfire Candidate" },
              { value: "NEAR_STATIONARY_HEAT", label: "Near Stationary Heat" },
              { value: "FALSE_ALARM", label: "False Alarm" },
            ]}
          />
          <div className="flex items-center gap-1.5">
            <GlassSelect
              value={statusFilter}
              onChange={setStatusFilter}
              aria-label="Filter by status"
              className="flex-1 min-w-0"
              options={[
                { value: "ALL", label: "All Statuses" },
                ...["DETECTED", "CONFIRMED", "TEAM_ASSIGNED", "EN_ROUTE", "ON_SCENE", "CONTAINED", "FALSE_ALARM"].map(
                  (st) => ({ value: st, label: st })
                ),
              ]}
            />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              title="Observation cutoff date"
              className="w-28 rounded-lg oew-glass-input px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Main Radar Workspace */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Incident List */}
          <aside className="oew-glass-card rounded-2xl p-4 space-y-3 flex flex-col max-h-[640px]">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-orange-500" />
                Authorized Incidents ({filteredIncidents.length})
              </span>
            </div>
            <div className="flex-1 overflow-y-auto oew-no-scrollbar space-y-2">
              {filteredIncidents.map((inc) => {
                const active = selectedIncident?.id === inc.id;
                const assignedToTeam = overview?.assigned_incident_id === inc.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => {
                      setSelectedIncident(inc);
                      void loadIncidentContext(inc);
                    }}
                    className={`w-full text-left rounded-xl p-3 border text-xs transition ${
                      active
                        ? "border-orange-500 bg-orange-500/10 ring-1 ring-orange-500/60"
                        : "oew-glass-sub border-slate-200/70 dark:border-white/10 hover:border-slate-400/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {inc.incident_code}
                      </span>
                      <span className="rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px] font-semibold">
                        {inc.severity}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-slate-700 dark:text-slate-200">{inc.name}</div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{regionForCoords(inc.centroid_lat, inc.centroid_lon)}</span>
                      <span>
                        {assignedToTeam ? "My Team" : inc.lifecycle_state} · {inc.max_frp_mw.toFixed(0)} MW
                      </span>
                    </div>
                  </button>
                );
              })}
              {filteredIncidents.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No incidents match current filters.
                </div>
              )}
            </div>
          </aside>

          {/* Right Map + Selected Detail */}
          <div className="lg:col-span-2 space-y-4">
            <div className="oew-glass-card rounded-2xl overflow-hidden flex flex-col">
              <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 border-b border-slate-200/70 dark:border-white/10 text-[10px]">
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
                    onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                    className={`rounded-full px-2.5 py-0.5 border font-medium transition ${
                      layers[key]
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white"
                        : "border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="h-[460px]">
                <RadarMap
                  detections={detections}
                  heatSources={heatSources}
                  incidents={filteredIncidents}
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
                  layers={layers}
                  basemap={basemap}
                  playbackCutoffMs={cutoffMs}
                  defaultCenter={
                    overview ? [overview.station_lat, overview.station_lon] : [36.7169, 4.0497]
                  }
                  defaultZoom={9}
                  showControls={true}
                  showLegend={true}
                  onSelectIncident={(inc) => {
                    setSelectedIncident(inc);
                    void loadIncidentContext(inc);
                  }}
                />
              </div>
            </div>

            {selectedIncident && (
              <div className="oew-glass-card rounded-2xl p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedIncident.incident_code} — {selectedIncident.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {regionForCoords(selectedIncident.centroid_lat, selectedIncident.centroid_lon)} ·{" "}
                      {selectedIncident.centroid_lat.toFixed(4)}°N,{" "}
                      {selectedIncident.centroid_lon.toFixed(4)}°E
                    </div>
                  </div>
                  <Link
                    href={`/team/incidents/${selectedIncident.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-3 py-1.5 text-[11px] font-semibold"
                  >
                    View Incident Details <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Status</div>
                    <div className="font-semibold">{selectedIncident.lifecycle_state}</div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Est. Footprint</div>
                    <div className="font-semibold">{selectedIncident.area_km2.toFixed(2)} km²</div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Max FRP</div>
                    <div className="font-semibold text-orange-600 dark:text-orange-300">
                      {selectedIncident.max_frp_mw.toFixed(1)} MW
                    </div>
                  </div>
                  <div className="oew-glass-sub rounded-lg p-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Protected Zones</div>
                    <div className="font-semibold">{threats.length} assessed</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
