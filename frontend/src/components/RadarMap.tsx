"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Maximize2, Minimize2, Minus, Plus, RotateCcw } from "lucide-react";
import { useTheme } from "@/lib/theme";
import {
  Circle,
  CircleMarker,
  GeoJSON,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type {
  EmergencyTeam,
  EonetEvent,
  Geofence,
  HeatSource,
  Incident,
  IncidentSnapshot,
  PublicDangerZone,
  SpreadHorizon,
  ThermalDetection,
  Threat,
  UavDepot,
  UavMission,
} from "@/types/oew";

export interface LayerVisibility {
  detections: boolean;
  noise: boolean;
  heatSources: boolean;
  incidents: boolean;
  eonetVerified: boolean;
  spread: boolean;
  geofences: boolean;
  depots: boolean;
  uav: boolean;
  burnedArea?: boolean;
  evaluation?: boolean;
}

export interface EvaluationOverlay {
  id: string;
  title: string;
  source: string;
  geometry: { type: string; coordinates: unknown };
}

interface RadarMapProps {
  detections: ThermalDetection[];
  heatSources: HeatSource[];
  incidents: Incident[];
  selectedIncident: Incident | null;
  snapshots: IncidentSnapshot[];
  eonetEvents: EonetEvent[];
  spreadHorizons: SpreadHorizon[];
  threats: Threat[];
  geofences: Geofence[];
  depots: UavDepot[];
  teams: EmergencyTeam[];
  activeMission: UavMission | null;
  allMissions?: UavMission[];
  plannedWaypoints: { lat: number; lon: number; phase: string }[];
  layers: LayerVisibility;
  basemap?: "dark" | "satellite";
  playbackCutoffMs: number | null;
  hideUav?: boolean;
  publicMode?: boolean;
  publicZones?: PublicDangerZone[];
  evaluationOverlays?: EvaluationOverlay[];
  deviceCircle?: { lat: number; lon: number; radius_km: number } | null;
  searchCircle?: { label: string; lat: number; lon: number; radius_km: number } | null;
  liveWind?: {
    lat: number;
    lon: number;
    wind_speed_kmh: number;
    downwind_bearing_deg: number;
  } | null;
  onViewportBounds?: (bbox: string) => void;
  onSelectIncident: (inc: Incident) => void;
  defaultCenter?: [number, number];
  defaultZoom?: number;
  showControls?: boolean;
  showLegend?: boolean;
  reviewedCitizenReports?: Array<{
    id: number;
    category: string;
    confirms_fire: boolean;
    note: string | null;
    latitude: number;
    longitude: number;
  }>;
}

function MapBoundsController({ onBounds }: { onBounds?: (bbox: string) => void }) {
  useMapEvents({
    moveend: (e) => {
      if (!onBounds) return;
      const b = e.target.getBounds();
      onBounds(
        `${b.getWest().toFixed(4)},${b.getSouth().toFixed(4)},${b.getEast().toFixed(4)},${b.getNorth().toFixed(4)}`
      );
    },
  });
  return null;
}

function MapFlyController({
  target,
  defaultCenter,
  defaultZoom,
  resetTick,
}: {
  target: [number, number] | null;
  defaultCenter: [number, number];
  defaultZoom: number;
  resetTick: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (target) {
      map.flyTo(target, 10, { duration: 0.75 });
    }
  }, [map, target]);
  useEffect(() => {
    if (resetTick > 0) {
      map.flyTo(target ?? defaultCenter, target ? 10 : defaultZoom, { duration: 0.6 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTick]);
  return null;
}

function MapToolbar({
  onReset,
  isFullscreen,
  onToggleFullscreen,
}: {
  onReset: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}) {
  const map = useMap();
  return (
    <div className="leaflet-top leaflet-left pointer-events-none" style={{ marginTop: 10, marginLeft: 10 }}>
      <div className="pointer-events-auto flex flex-col gap-1.5 oew-glass-card rounded-xl p-1 shadow-md">
        <button
          type="button"
          onClick={() => map.zoomIn()}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 dark:text-white hover:bg-slate-200/70 dark:hover:bg-white/15"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => map.zoomOut()}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 dark:text-white hover:bg-slate-200/70 dark:hover:bg-white/15"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onReset}
          title="Reset map view"
          aria-label="Reset map view"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 dark:text-white hover:bg-slate-200/70 dark:hover:bg-white/15"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 dark:text-white hover:bg-slate-200/70 dark:hover:bg-white/15"
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}

function makeDivIcon(html: string, size: [number, number]) {
  return L.divIcon({
    html,
    className: "",
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  });
}

function detectionColor(det: ThermalDetection): string {
  if (det.classification === "STATIONARY_HEAT_SOURCE") return "#a855f7";
  if (det.classification === "NOISE") return "#64748b";
  const frp = det.frp_mw ?? 0;
  if (frp >= 100) return "#ef4444";
  if (frp >= 40) return "#f97316";
  return "#facc15";
}

function geofenceRiskColor(zoneId: string, threats: Threat[]): string {
  const t = threats.find((x) => x.zone_id === zoneId);
  if (!t || (!t.is_at_risk && t.eti_hours === null)) return "#2dd4bf";
  if (t.intersects_now || t.intersects_1h || (t.eti_hours !== null && t.eti_hours <= 1.0)) {
    return "#ef4444";
  }
  if (t.intersects_3h || (t.eti_hours !== null && t.eti_hours <= 3.0)) {
    return "#f97316";
  }
  return "#eab308";
}

export default function RadarMap({
  detections,
  heatSources,
  incidents,
  selectedIncident,
  snapshots,
  eonetEvents,
  spreadHorizons,
  threats,
  geofences,
  depots,
  teams,
  activeMission,
  allMissions = [],
  plannedWaypoints,
  layers,
  basemap = "dark",
  playbackCutoffMs,
  hideUav = false,
  publicMode = false,
  publicZones = [],
  evaluationOverlays = [],
  deviceCircle = null,
  searchCircle = null,
  liveWind = null,
  onViewportBounds,
  onSelectIncident,
  defaultCenter = [36.7169, 4.0497],
  defaultZoom = 9,
  showControls = false,
  showLegend = false,
  reviewedCitizenReports = [],
}: RadarMapProps) {
  const { theme } = useTheme();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [resetTick, setResetTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      void wrapperRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };
  const flyTarget: [number, number] | null = useMemo(() => {
    if (!selectedIncident) return null;
    return [selectedIncident.centroid_lat, selectedIncident.centroid_lon];
  }, [selectedIncident]);

  const visibleDetections = useMemo(() => {
    if (!playbackCutoffMs) return detections;
    return detections.filter((d) => new Date(d.acq_time).getTime() <= playbackCutoffMs);
  }, [detections, playbackCutoffMs]);

  // If playback slider is active and snapshots exist for selected incident, pick latest <= cutoff
  const playbackSnapshot = useMemo(() => {
    if (!playbackCutoffMs || snapshots.length === 0) return null;
    const eligible = snapshots.filter(
      (s) => new Date(s.window_end).getTime() <= playbackCutoffMs
    );
    return eligible.length > 0 ? eligible[eligible.length - 1] : null;
  }, [snapshots, playbackCutoffMs]);

  const heatIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="width:16px;height:16px;transform:rotate(45deg);background:#9333ea;border:2px solid #f3e8ff;box-shadow:0 0 8px rgba(147,51,234,0.8)"></div>`,
        [16, 16]
      ),
    []
  );

  const depotIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="width:22px;height:22px;border-radius:6px;background:#0284c7;border:2px solid #e0f2fe;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:white;box-shadow:0 0 10px rgba(2,132,199,0.8)">H</div>`,
        [22, 22]
      ),
    []
  );

  const teamIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="width:22px;height:22px;border-radius:9999px;background:#ea580c;border:2px solid #ffedd5;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:white;box-shadow:0 0 10px rgba(234,88,12,0.8)">T</div>`,
        [22, 22]
      ),
    []
  );

  const verifiedEonetPolys = useMemo(
    () =>
      eonetEvents.filter(
        (ev) => ev.category === "wildfires" && ev.boundary_status === "verified"
      ),
    [eonetEvents]
  );

  const remainingRouteLatLngs = useMemo<[number, number][]>(() => {
    if (activeMission?.waypoints?.length) {
      const idx = Math.max(0, activeMission.current_waypoint_idx || 0);
      const rest = activeMission.waypoints.slice(idx).map((w) => [w.lat, w.lon] as [number, number]);
      return [[activeMission.current_lat, activeMission.current_lon], ...rest];
    }
    return plannedWaypoints.map((w) => [w.lat, w.lon]);
  }, [
    activeMission?.waypoints,
    activeMission?.current_waypoint_idx,
    activeMission?.current_lat,
    activeMission?.current_lon,
    plannedWaypoints,
  ]);

  const trailLatLngs = useMemo<[number, number][]>(() => {
    if (!activeMission?.trail) return [];
    return activeMission.trail.map((pt) => [pt[0], pt[1]]);
  }, [activeMission?.trail]);

  const windVectorLatLngs = useMemo<[number, number][]>(() => {
    if (!liveWind) return [];
    const rad = (liveWind.downwind_bearing_deg * Math.PI) / 180;
    const lenDeg = 0.14;
    const dLat = Math.cos(rad) * lenDeg;
    const dLon = (Math.sin(rad) * lenDeg) / Math.max(0.25, Math.cos((liveWind.lat * Math.PI) / 180));
    return [
      [liveWind.lat, liveWind.lon],
      [liveWind.lat + dLat, liveWind.lon + dLon],
    ];
  }, [liveWind]);

  const fleetMissions = useMemo(() => {
    if (allMissions.length > 0) {
      return allMissions.filter(
        (m) =>
          m.status === "ACTIVE" ||
          m.status === "RETURNING" ||
          m.id === activeMission?.id
      );
    }
    return activeMission ? [activeMission] : [];
  }, [allMissions, activeMission]);

  return (
    <div ref={wrapperRef} className="relative w-full h-full">
    <MapContainer
      center={flyTarget ?? defaultCenter}
      zoom={flyTarget ? 10 : defaultZoom}
      preferCanvas={true}
      className="w-full h-full z-0"
      zoomControl={false}
    >
      {basemap === "satellite" ? (
        <TileLayer
          key="esri-sat"
          attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        />
      ) : (
        <TileLayer
          key={`osm-${theme}`}
          className={theme === "dark" ? "oew-dark-tiles" : "oew-light-tiles"}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
      )}
      <MapFlyController
        target={flyTarget}
        defaultCenter={defaultCenter}
        defaultZoom={defaultZoom}
        resetTick={resetTick}
      />
      <MapBoundsController onBounds={onViewportBounds} />
      {showControls && (
        <MapToolbar
          onReset={() => setResetTick((t) => t + 1)}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {/* Public Device & Search Area Cookie Radius Circles */}
      {publicMode && deviceCircle && (
        <Circle
          center={[deviceCircle.lat, deviceCircle.lon]}
          radius={deviceCircle.radius_km * 1000}
          pathOptions={{
            color: "#38bdf8",
            weight: 2,
            dashArray: "6 4",
            fillColor: "#38bdf8",
            fillOpacity: 0.1,
          }}
        >
          <Tooltip sticky>
            Device Alert Zone ({deviceCircle.radius_km} km radius)
          </Tooltip>
        </Circle>
      )}
      {publicMode && searchCircle && (
        <Circle
          center={[searchCircle.lat, searchCircle.lon]}
          radius={searchCircle.radius_km * 1000}
          pathOptions={{
            color: "#f59e0b",
            weight: 2,
            dashArray: "4 4",
            fillColor: "#f59e0b",
            fillOpacity: 0.1,
          }}
        >
          <Tooltip sticky>
            Watched Search Area: {searchCircle.label || "Custom"} ({searchCircle.radius_km} km)
          </Tooltip>
        </Circle>
      )}

      {/* Live Wind Flow Vector (Admin & Team Hazard Context) */}
      {!publicMode && liveWind && windVectorLatLngs.length === 2 && (
        <Polyline
          positions={windVectorLatLngs}
          pathOptions={{ color: "#22d3ee", weight: 3, dashArray: "6 3", opacity: 0.9 }}
        >
          <Tooltip sticky>
            Live Wind (Open-Meteo): {liveWind.wind_speed_kmh.toFixed(1)} km/h →{" "}
            {liveWind.downwind_bearing_deg.toFixed(0)}°
          </Tooltip>
        </Polyline>
      )}

      {/* Public Approved Danger Zones (Citizen Safety View) */}
      {publicZones.map((pz) => (
        <GeoJSON
          key={`pub-${pz.warning_id}-${pz.severity}`}
          data={pz.geometry as unknown as GeoJSON.GeoJsonObject}
          style={{
            color: pz.severity === "CRITICAL" ? "#ef4444" : "#f97316",
            weight: 2.5,
            fillColor: pz.severity === "CRITICAL" ? "#ef4444" : "#f97316",
            fillOpacity: 0.28,
          }}
        >
          <Tooltip sticky>
            <div className="text-xs">
              <div className="font-bold">{pz.title}</div>
              <div>Area: {pz.area_summary}</div>
              <div>Severity: {pz.severity}</div>
            </div>
          </Tooltip>
        </GeoJSON>
      ))}

      {/* Geofences colored by risk */}
      {!publicMode &&
        layers.geofences &&
        geofences.map((gf) => {
          const color = geofenceRiskColor(gf.zone_id, threats);
          const threat = threats.find((t) => t.zone_id === gf.zone_id);
          return (
            <GeoJSON
              key={`gf-${gf.id}-${color}`}
              data={gf.geometry as unknown as GeoJSON.GeoJsonObject}
              style={{
                color,
                weight: 2,
                fillColor: color,
                fillOpacity: 0.16,
              }}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <div className="font-semibold">{gf.name}</div>
                  <div>
                    {gf.zone_id} • Priority: {gf.priority}
                  </div>
                  {threat && (
                    <div>
                      {threat.intersects_now
                        ? "IMPACTING NOW"
                        : threat.eti_hours !== null
                          ? `ETI: ${threat.eti_hours.toFixed(2)} h (${threat.distance_km.toFixed(1)} km)`
                          : `Distance: ${threat.distance_km.toFixed(1)} km (outside spread path)`}
                    </div>
                  )}
                </div>
              </Tooltip>
            </GeoJSON>
          );
        })}

      {/* 6h -> 3h -> 1h spread cones (simplified estimates) */}
      {!publicMode &&
        layers.spread &&
        [...spreadHorizons]
          .sort((a, b) => b.horizon_hours - a.horizon_hours)
          .map((sp) => {
            const color =
              sp.horizon_hours <= 1
                ? "#ef4444"
                : sp.horizon_hours <= 3
                  ? "#f97316"
                  : "#eab308";
            return (
              <GeoJSON
                key={`sp-${selectedIncident?.id}-${sp.horizon_hours}-${sp.area_km2}`}
                data={sp.geometry as unknown as GeoJSON.GeoJsonObject}
                style={{
                  color,
                  weight: 1.5,
                  dashArray: "6 4",
                  fillColor: color,
                  fillOpacity: sp.horizon_hours <= 1 ? 0.25 : sp.horizon_hours <= 3 ? 0.15 : 0.09,
                }}
              >
                <Tooltip sticky>
                  <div className="text-xs">
                    <strong>+{sp.horizon_hours}h Simplified Spread (Estimated)</strong>
                    <div>Rate: {sp.spread_rate_kmh.toFixed(2)} km/h</div>
                    <div>
                      Wind: {sp.wind_speed_kmh.toFixed(1)} km/h → {sp.downwind_bearing_deg.toFixed(0)}°
                    </div>
                    <div>Area: {sp.area_km2.toFixed(2)} km²</div>
                  </div>
                </Tooltip>
              </GeoJSON>
            );
          })}

      {/* Verified EONET wildfire polygons (solid green/emerald double border) */}
      {!publicMode &&
        layers.eonetVerified &&
        verifiedEonetPolys.map((ev) => (
          <GeoJSON
            key={`eonet-${ev.id}`}
            data={ev.geometry as unknown as GeoJSON.GeoJsonObject}
            style={{
              color: "#10b981",
              weight: 3,
              fillColor: "#10b981",
              fillOpacity: 0.12,
            }}
          >
            <Tooltip sticky>
              <div className="text-xs">
                <span className="font-bold text-emerald-600">VERIFIED PERIMETER (EONET)</span>
                <div>{ev.title}</div>
                <div>{ev.event_id}</div>
              </div>
            </Tooltip>
          </GeoJSON>
        ))}

      {/* Reference geometry is opt-in and labeled evaluation-only. */}
      {!publicMode &&
        layers.evaluation &&
        evaluationOverlays.map((overlay) => (
          <GeoJSON
            key={`evaluation-${overlay.id}`}
            data={overlay.geometry as unknown as GeoJSON.GeoJsonObject}
            style={{
              color: "#f8fafc",
              weight: 2.5,
              dashArray: "8 5",
              fillColor: "#94a3b8",
              fillOpacity: 0.06,
            }}
          >
            <Tooltip sticky>
              <div className="text-xs">
                <div className="font-bold">Evaluation reference only</div>
                <div>{overlay.title}</div>
                <div>{overlay.source}</div>
              </div>
            </Tooltip>
          </GeoJSON>
        ))}

      {/* Satellite-derived dNBR mask, displayed as a separate estimate layer. */}
      {!publicMode &&
        layers.burnedArea &&
        incidents.map((incident) => {
          const estimate = incident.burned_area;
          if (!estimate?.burned_area_geojson) return null;
          return (
            <GeoJSON
              key={`burn-${incident.id}-${estimate.estimate_version ?? "pending"}`}
              data={estimate.burned_area_geojson as unknown as GeoJSON.GeoJsonObject}
              style={{
                color: "#e11d48",
                weight: 2,
                fillColor: "#fb7185",
                fillOpacity: 0.34,
              }}
              eventHandlers={{ click: () => onSelectIncident(incident) }}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <div className="font-bold">Satellite-derived burned-area estimate</div>
                  <div>Not an official perimeter</div>
                  <div>
                    {estimate.burned_area_ha?.toLocaleString(undefined, {
                      maximumFractionDigits: 1,
                    })} ha · {estimate.method_version ?? "method unavailable"}
                  </div>
                </div>
              </Tooltip>
            </GeoJSON>
          );
        })}

      {/* Candidate thermal observation extent (dashed amber, not a burn boundary). */}
      {!publicMode &&
        layers.incidents &&
        incidents.map((inc) => {
          const isSelected = selectedIncident?.id === inc.id;
          const geomToShow =
            isSelected && playbackSnapshot ? playbackSnapshot.geometry : inc.geometry;
          return (
            <GeoJSON
              key={`inc-${inc.id}-${inc.area_km2}-${playbackSnapshot?.id ?? "latest"}`}
              data={geomToShow as unknown as GeoJSON.GeoJsonObject}
              style={{
                color: isSelected ? "#fb7185" : "#fb923c",
                weight: isSelected ? 3 : 2,
                dashArray: "4 4",
                fillColor: "#f97316",
                fillOpacity: isSelected ? 0.32 : 0.2,
              }}
              eventHandlers={{
                click: () => onSelectIncident(inc),
              }}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <div className="font-bold">
                    {inc.incident_code} — {inc.severity}
                  </div>
                  <div className="text-amber-700 font-semibold">
                    ACTIVE-FIRE OBSERVATION EXTENT
                  </div>
                  <div>{inc.detection_count} thermal observations</div>
                </div>
              </Tooltip>
            </GeoJSON>
          );
        })}

      {/* Thermal detections (Noise hidden unless `layers.noise` is enabled) */}
      {!publicMode &&
        layers.detections &&
        visibleDetections
          .filter((det) => layers.noise || det.classification !== "NOISE")
          .map((det) => (
          <CircleMarker
            key={`det-${det.id}`}
            center={[det.latitude, det.longitude]}
            radius={det.classification === "WILDFIRE_CANDIDATE" ? 4.5 : 3}
            pathOptions={{
              color: detectionColor(det),
              fillColor: detectionColor(det),
              fillOpacity: det.classification === "NOISE" ? 0.35 : 0.8,
              weight: 1,
            }}
          >
            <Popup>
              <div className="text-xs text-slate-900 dark:text-slate-100 space-y-0.5">
                <div className="font-bold">{det.detection_id}</div>
                <div>Class: {det.classification || "UNCLASSIFIED"}</div>
                <div>FRP: {det.frp_mw !== null ? `${det.frp_mw} MW` : "N/A (null)"}</div>
                <div>
                  Confidence: {det.confidence_level || "N/A"}
                  {det.confidence_pct !== null ? ` (${det.confidence_pct}%)` : ""}
                </div>
                <div>Sat: {det.satellite || "N/A"}</div>
                <div>Time: {new Date(det.acq_time).toISOString()}</div>
              </div>
            </Popup>
          </CircleMarker>
        ))}

      {/* Stationary Heat Sources */}
      {!publicMode &&
        layers.heatSources &&
        heatSources.map((hs) => (
          <Marker
            key={`hs-${hs.id}`}
            position={[hs.centroid_lat, hs.centroid_lon]}
            icon={heatIcon}
          >
            <Popup>
              <div className="text-xs text-slate-900 dark:text-slate-100 space-y-0.5">
                <div className="font-bold text-purple-700 dark:text-purple-300">
                  {hs.name ?? "Stationary heat source"} ({hs.source_key})
                </div>
                {hs.detection_count != null && <div>Detections: {hs.detection_count}</div>}
                {hs.distinct_days != null && <div>Days: {hs.distinct_days} ? Passes: {hs.distinct_passes}</div>}
                {hs.mean_frp_mw != null && <div>Mean FRP: {hs.mean_frp_mw.toFixed(1)} MW</div>}
                <div>{hs.source_type ?? "Reference source"}{hs.country ? ` (${hs.country})` : ""}</div>
              </div>
            </Popup>
          </Marker>
        ))}

      {/* UAV Depots (Hidden from Team & Citizen roles) */}
      {!publicMode &&
        !hideUav &&
        layers.depots &&
        depots.map((dep) => (
          <Marker
            key={`dep-${dep.id}`}
            position={[dep.latitude, dep.longitude]}
            icon={depotIcon}
          >
            <Popup>
              <div className="text-xs text-slate-900 dark:text-slate-100 space-y-0.5">
                <div className="font-bold text-sky-700 dark:text-sky-300">
                  {dep.name} ({dep.depot_id})
                </div>
                <div>UAV: {dep.uav_model} (SIMULATED)</div>
                <div>
                  Battery: {dep.max_battery_min} min • Cruise: {dep.cruise_airspeed_kmh} km/h
                </div>
                <div>
                  Max Wind: {dep.max_safe_wind_kmh} km/h • RTB Reserve:{" "}
                  {dep.mandatory_rtb_reserve_pct}%
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

      {/* Ground Emergency Teams + Solid Dispatched Route Lines */}
      {!publicMode &&
        teams.map((tm) => {
        const assignedInc = incidents.find((i) => i.id === tm.assigned_incident_id);
        return (
          <span key={`tm-${tm.id}`}>
            {assignedInc && tm.status !== "AVAILABLE" && (
              <Polyline
                positions={[
                  [tm.station_lat, tm.station_lon],
                  [assignedInc.centroid_lat, assignedInc.centroid_lon],
                ]}
                pathOptions={{ color: "#f59e0b", weight: 3, opacity: 0.9 }}
              />
            )}
            <Marker position={[tm.current_lat, tm.current_lon]} icon={teamIcon}>
              <Popup>
                <div className="text-xs text-slate-900 dark:text-slate-100 space-y-0.5">
                  <div className="font-bold text-orange-700 dark:text-orange-300">
                    {tm.team_code} — {tm.status}
                  </div>
                  <div>{tm.name}</div>
                  {tm.assigned_incident_code && <div>Incident: {tm.assigned_incident_code}</div>}
                  {tm.eta_min !== null && <div>ETA: {tm.eta_min.toFixed(0)} min</div>}
                </div>
              </Popup>
            </Marker>
          </span>
        );
      })}

      {/* UAV Remaining Planned Route (dashed), Completed Trail (solid), and Live Marker */}
      {!publicMode && !hideUav && layers.uav && remainingRouteLatLngs.length >= 2 && (
        <Polyline
          positions={remainingRouteLatLngs}
          pathOptions={{ color: "#38bdf8", weight: 2, dashArray: "5 5", opacity: 0.85 }}
        />
      )}
      {!publicMode && !hideUav && layers.uav && trailLatLngs.length >= 2 && (
        <Polyline
          positions={trailLatLngs}
          pathOptions={{ color: "#34d399", weight: 3, opacity: 0.95 }}
        />
      )}
      {!publicMode &&
        !hideUav &&
        layers.uav &&
        fleetMissions.map((m) => {
          const isPrimary = m.id === activeMission?.id;
          const mIcon = makeDivIcon(
            `<div style="width:26px;height:26px;transform:rotate(${m.current_heading_deg ?? 0}deg);display:flex;align-items:center;justify-content:center;">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="${
                isPrimary ? "#34d399" : "#38bdf8"
              }" stroke="#022c22" stroke-width="1.5">
                <path d="M12 2L19 20L12 16L5 20L12 2Z"/>
              </svg>
            </div>`,
            [26, 26]
          );
          return (
            <Marker key={`uav-fleet-${m.id}`} position={[m.current_lat, m.current_lon]} icon={mIcon}>
              <Tooltip permanent={isPrimary} direction="top" offset={[0, -14]}>
                <span className="text-[10px] font-bold">
                  {m.mission_code} ({m.current_phase}) • {m.current_battery_pct.toFixed(0)}%
                </span>
              </Tooltip>
            </Marker>
          );
        })}
      {/* Reviewed Citizen Reports */}
      {!publicMode &&
        reviewedCitizenReports.map((rep) => (
          <CircleMarker
            key={`cit-rev-${rep.id}`}
            center={[rep.latitude, rep.longitude]}
            radius={5}
            pathOptions={{
              color: "#0284c7",
              fillColor: "#38bdf8",
              fillOpacity: 0.85,
              weight: 1.5,
            }}
          >
            <Popup>
              <div className="text-xs text-slate-900 dark:text-slate-100 space-y-0.5">
                <div className="font-bold text-sky-700 dark:text-sky-300">
                  Reviewed Citizen Report ({rep.category})
                </div>
                <div>{rep.confirms_fire ? "Confirms visible fire/smoke" : "Does not confirm fire"}</div>
                {rep.note && <div>{rep.note}</div>}
              </div>
            </Popup>
          </CircleMarker>
        ))}
    </MapContainer>
    {showLegend && (
      <div className="absolute bottom-2 left-2 z-[400] max-w-[230px] pointer-events-auto">
        <div className="oew-glass-card rounded-xl px-2.5 py-2 text-[10px] text-slate-800 dark:text-slate-100 shadow-md">
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span>Map Legend</span>
            <button
              type="button"
              onClick={() => setLegendOpen((v) => !v)}
              className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              {legendOpen ? "Hide" : "Show"}
            </button>
          </div>
          {legendOpen && (
            <div className="mt-1.5 space-y-1 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-orange-500 bg-orange-500/25 shrink-0" />
                <span>Est. Footprint (not burned area)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border-2 border-emerald-500 bg-emerald-500/20 shrink-0" />
                <span>Verified Perimeter (EONET)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0" />
                <span>Thermal (&ge;100 / &ge;40 / &lt;40 MW)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 bg-purple-600 shrink-0" />
                <span>Stationary Heat Source</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-teal-400 bg-teal-400/25 shrink-0" />
                <span>Protected Area (Teal/Amber/Red)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-orange-600 shrink-0" />
                <span>Rescue Unit Position</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 border-b-2 border-dashed border-cyan-400 shrink-0" />
                <span>Sim Spread / Wind Vector</span>
              </div>
            </div>
          )}
        </div>
      </div>
    )}
    </div>
  );
}
