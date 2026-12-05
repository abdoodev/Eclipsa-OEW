import type {
  Geofence,
  HeatSource,
  Incident,
  ThermalDetection,
  UavDepot,
} from "@/types/oew";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1";

export interface GeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

export interface Page<T> {
  items: T[];
  limit: number;
  offset: number;
  total: number;
}

export interface DetectionRecord {
  raw_id: string;
  source: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  detection_id: string;
  acq_time: string;
  frp_mw: number | null;
  confidence_numeric: number | null;
  confidence_label: string | null;
  satellite: string | null;
  daynight: string | null;
}

export interface IncidentRecord {
  incident_id: string;
  source: string;
  run_id: string | null;
  cluster_id: string | null;
  status: "candidate" | "watch" | string;
  center: { type: "Point"; coordinates: [number, number] };
  bbox: [number, number, number, number];
  first_at: string;
  last_at: string;
  detection_count: number;
  candidate_boundary_geojson: GeoJsonGeometry;
  candidate_boundary_role: string;
  fire_evidence: {
    evidence: {
      evidence_score: number;
      score_kind: string;
      tier: string;
      confidence_reasons: string[];
      missing_evidence: string[];
    };
    cause: { status: string; label: string | null; reasons: string[] };
  };
  burned_area: {
    estimate_version: number | null;
    burned_area_ha: number | null;
    burned_area_geojson: GeoJsonGeometry | null;
    reason: string | null;
    pre_scene: Record<string, unknown> | null;
    post_scene: Record<string, unknown> | null;
    resolution_m: number | null;
    method_version: string | null;
    valid_pixel_coverage: number | null;
    quality_flags: string[];
    provenance: Record<string, unknown> | null;
    last_updated: string | null;
  };
  features: {
    thermal: {
      mean_frp_mw: number | null;
      max_frp_mw: number | null;
      frp_count: number;
    };
  };
  classification: { status: string; label?: string | null };
  assessment: {
    reference_status: string;
    score: number;
    score_kind: string;
    explanation: string;
    uncertainty: string[];
  };
}

export interface ZoneRecord {
  source: string;
  zone_id: string;
  name: string;
  category: string;
  priority: string;
  geometry: GeoJsonGeometry;
}

export interface DepotRecord {
  source: string;
  depot_id: string;
  name: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  uav_model: string;
  max_battery_min: number;
  cruise_airspeed_kmh: number;
  sensor_swath_m: number;
  max_safe_wind_kmh: number;
  mandatory_rtb_reserve_pct: number;
}

export interface IndustrialRecord {
  source: string;
  source_id: string;
  name: string;
  source_type: string;
  country: string;
  geometry: { type: "Point"; coordinates: [number, number] };
}

export interface EnvironmentRecord {
  grid_id: string;
  timestamp: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  wind_speed_kmh: number;
  wind_bearing_deg: number;
  terrain_slope_deg: number;
  fuel_dryness_index: number;
}

export interface SpreadRecord {
  incident_id: string;
  run_id: string;
  wind: {
    source: string;
    observed_at: string;
    wind_speed_kmh: number;
    wind_from_deg: number;
    wind_to_deg: number;
    gust_kmh: number;
    limitations: string;
  };
  horizons: {
    horizon_hours: number;
    geometry: GeoJsonGeometry;
    area_km2: number;
    head_distance_km: number;
    spread_rate_kmh: number;
    downwind_bearing_deg: number;
  }[];
  threats: {
    zone_id: string;
    zone_name: string;
    priority: string;
    distance_km: number;
    eti_hours: number | null;
    intersects_now: boolean;
    intersects_by_horizon: Record<string, boolean>;
    downwind_bearing_deg: number;
    uncertainty_note: string;
  }[];
  model_disclaimer: string;
}

export interface ReconAssessmentRecord {
  assessment_id: string;
  run_id: string;
  cluster_id: string;
  decision: "GO" | "GO_REDUCED" | "HOLD" | "NO_GO";
  reasons: string[];
  priority_score: number;
  priority_components: Record<string, number>;
  mission_type: string | null;
  selected_depot: string | null;
  plan: {
    route: GeoJsonGeometry;
    legs: Record<string, number | string | boolean | null>[];
    coverage_pct: number;
    total_time_seconds: number;
    energy_used_wh: number;
    battery_at_return_wh: number;
    reserve_wh: number;
    skipped_zones: string[];
    reasons: string[];
    wind_evaluation: string;
  } | null;
  wind: SpreadRecord["wind"] | null;
  threats: SpreadRecord["threats"];
  created_at: string;
}

export interface ReconMissionRecord {
  mission_id: string;
  run_id: string;
  cluster_id: string;
  depot_id: string;
  state: string;
  mission_type: string;
  route: {
    type: "Feature";
    geometry: GeoJsonGeometry;
    coordinates: [number, number][];
    waypoints: { seq: number; lon: number; lat: number; phase: string }[];
  };
  route_legs: Record<string, number | string | boolean | null>[];
  coverage_pct: number;
  energy_plan: {
    demo_injection?: boolean;
    skipped_zones?: string[];
    battery_capacity_wh: number;
    planned_energy_wh: number;
    battery_at_return_wh: number;
    reserve_wh: number;
    battery_remaining_wh?: number;
    wind?: SpreadRecord["wind"];
  };
  simulated: true;
  synthetic_input: boolean;
  simulation_time: string | null;
  allowed_actions: string[];
  completed_at: string | null;
  current_waypoint: number;
  paused: boolean;
  speed_multiplier: number;
  created_at: string;
}

export interface TelemetryRecord {
  id: number;
  simulation_time: string;
  position: { type: "Point"; coordinates: [number, number] };
  altitude_m: number;
  airspeed_kmh: number;
  ground_speed_kmh: number;
  heading_deg: number;
  battery_wh: number;
  state: string;
  simulated: true;
}

async function request<T>(
  path: string,
  signal?: AbortSignal,
  method: "GET" | "POST" = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    signal,
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    let detail = body || response.statusText;
    try {
      const parsed = JSON.parse(body) as { detail?: unknown };
      if (parsed.detail !== undefined) detail = String(parsed.detail);
    } catch {
      // Keep the provider's plain-text error.
    }
    throw new Error(`${response.status}: ${detail}`);
  }
  return (await response.json()) as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const values = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) values.set(key, String(value));
  });
  return values.toString();
}

export interface MissionEvent { id: number; event: string; data: { reason?: string; state?: string; simulated: boolean; synthetic?: boolean }; simulation_time: string }

export const integratedApi = {
  replay: (signal: AbortSignal) => request<{incident:IncidentRecord; detections:DetectionRecord[]}>("/demo/soberanes", signal),
  evaluation: (signal: AbortSignal) => request<import("@/components/RadarMap").EvaluationOverlay>("/demo/soberanes/evaluation", signal),
  events: (id: string, since = 0) => request<{items: MissionEvent[]; next_cursor:number}>(`/recon/missions/${id}/events?since=${since}`),
  inject: (id: string) => request<ReconMissionRecord>(`/recon/missions/${id}/demo-input`, undefined, "POST", {kind:"wind",wind_speed_kmh:10,wind_from_deg:270,gust_kmh:55}),
  health: (signal?: AbortSignal) => request<{ status: string }>("/health", signal),
  detections: (offset: number, signal?: AbortSignal) =>
    request<Page<DetectionRecord>>(
      `/detections?${query({ limit: 200, offset })}`,
      signal
    ),
  incidents: (signal?: AbortSignal) =>
    request<Page<IncidentRecord>>(`/incidents?${query({ limit: 200, status: "candidate" })}`, signal),
  zones: (signal?: AbortSignal) =>
    request<Page<ZoneRecord>>(`/geofences?${query({ limit: 200 })}`, signal),
  depots: (signal?: AbortSignal) =>
    request<{items:DepotRecord[]}>("/recon/depots", signal),
  industrialSources: (signal?: AbortSignal) =>
    request<Page<IndustrialRecord>>(
      `/industrial-heat-sources?${query({ limit: 200 })}`,
      signal
    ),
  environment: (bbox: string, signal?: AbortSignal) =>
    request<Page<EnvironmentRecord>>(
      `/environmental-observations?${query({ limit: 200, bbox })}`,
      signal
    ),
  spread: (clusterId: string, runId: string, signal?: AbortSignal) =>
    request<SpreadRecord>(
      `/incidents/${encodeURIComponent(clusterId)}/spread?${query({ run_id: runId })}`,
      signal
    ),
  assessRecon: (clusterId: string, runId: string) =>
    request<ReconAssessmentRecord>(
      `/incidents/${encodeURIComponent(clusterId)}/recon/assess?${query({ run_id: runId })}`,
      undefined,
      "POST"
    ),
  incidentMission: (clusterId: string, runId: string) =>
    request<ReconMissionRecord | null>(
      `/incidents/${encodeURIComponent(clusterId)}/recon/mission?${query({ run_id: runId })}`
    ),
  createMission: (assessmentId: string) =>
    request<ReconMissionRecord>(`/recon/assessments/${assessmentId}/mission`, undefined, "POST"),
  mission: (missionId: string) => request<ReconMissionRecord>(`/recon/missions/${missionId}`),
  startMission: (missionId: string) =>
    request<ReconMissionRecord>(`/recon/missions/${missionId}/start`, undefined, "POST"),
  pauseMission: (missionId: string) =>
    request<ReconMissionRecord>(`/recon/missions/${missionId}/pause`, undefined, "POST"),
  resumeMission: (missionId: string) =>
    request<ReconMissionRecord>(`/recon/missions/${missionId}/resume`, undefined, "POST"),
  abortMission: (missionId: string) =>
    request<ReconMissionRecord>(`/recon/missions/${missionId}/abort`, undefined, "POST"),
  setMissionSpeed: (missionId: string, multiplier: number) =>
    request<ReconMissionRecord>(`/recon/missions/${missionId}/speed`, undefined, "POST", { multiplier }),
  tickMission: (missionId: string, seconds = 60) =>
    request<ReconMissionRecord>(
      `/recon/missions/${missionId}/tick?seconds=${seconds}`,
      undefined,
      "POST"
    ),
  telemetry: (missionId: string, since = 0) =>
    request<{ items: TelemetryRecord[]; next_cursor: number }>(
      `/recon/missions/${missionId}/telemetry?since=${since}`
    ),
  streamUrl: (missionId: string) =>
    `${API_BASE}/recon/missions/${encodeURIComponent(missionId)}/stream`,
};

function stableNumericId(value: string, index: number): number {
  const digits = value.replace(/[^0-9a-f]/gi, "").slice(-8);
  const parsed = Number.parseInt(digits || String(index + 1), 16);
  return Number.isFinite(parsed) ? parsed : index + 1;
}

export function toDashboardIncident(record: IncidentRecord, index: number): Incident {
  const [centroid_lon, centroid_lat] = record.center.coordinates;
  const thermal = record.features.thermal;
  const burned = record.burned_area;
  return {
    id: stableNumericId(record.cluster_id || record.incident_id, index),
    source: record.source,
    reference_status: record.assessment.reference_status,
    classification_status: record.classification.label || record.classification.status,
    incident_code: record.status === "historical" ? "Soberanes 2016" : record.cluster_id
      ? record.cluster_id.slice(0, 8).toUpperCase()
      : `WATCH-${index + 1}`,
    name: record.status === "historical" ? "Soberanes Fire · historical replay" : record.source === "synthetic-recon-demo" ? "Synthetic reconnaissance scenario" : record.status === "watch" ? "Single active-fire observation" : "Thermal candidate cluster",
    status: record.status,
    severity: "UNASSESSED",
    boundary_status: "estimated",
    centroid_lat,
    centroid_lon,
    area_km2: 0,
    detection_count: record.detection_count,
    total_frp_mw:
      thermal.mean_frp_mw !== null ? thermal.mean_frp_mw * thermal.frp_count : 0,
    max_frp_mw: thermal.max_frp_mw ?? 0,
    first_seen: record.first_at,
    last_seen: record.last_at,
    eonet_event_id: null,
    eonet_match_distance_km: null,
    eonet_boundary_status: null,
    lifecycle_state: record.status.toUpperCase(),
    citizen_yes_count: 0,
    citizen_no_count: 0,
    geometry: record.candidate_boundary_geojson,
    candidate_boundary_role: record.candidate_boundary_role,
    fire_evidence: record.fire_evidence,
    burned_area: burned,
    run_id: record.run_id,
    cluster_id: record.cluster_id,
  };
}

export function toMapDetection(record: DetectionRecord, index: number): ThermalDetection {
  return {
    id: index + 1,
    detection_id: record.detection_id,
    source: record.source,
    latitude: record.geometry.coordinates[1],
    longitude: record.geometry.coordinates[0],
    acq_time: record.acq_time,
    frp_mw: record.frp_mw,
    confidence_raw:
      record.confidence_numeric === null
        ? record.confidence_label
        : String(record.confidence_numeric),
    confidence_level: record.confidence_label,
    confidence_pct: record.confidence_numeric,
    satellite: record.satellite,
    daynight: record.daynight,
  };
}

export function toMapHeatSource(record: IndustrialRecord, index: number): HeatSource {
  return {
    id: index + 1,
    source_key: record.source_id,
    name: record.name,
    source_type: record.source_type,
    country: record.country,
    centroid_lat: record.geometry.coordinates[1],
    centroid_lon: record.geometry.coordinates[0],
    geometry: record.geometry,
    mean_frp_mw: null,
    frp_cv: null,
  };
}

export function toMapGeofence(record: ZoneRecord, index: number): Geofence {
  return {
    id: index + 1,
    zone_id: record.zone_id,
    name: record.name,
    category: record.category,
    priority: record.priority,
    geometry: record.geometry,
  };
}

export function toMapDepot(record: DepotRecord, index: number): UavDepot {
  return {
    id: index + 1,
    depot_id: record.depot_id,
    name: record.name,
    latitude: record.geometry.coordinates[1],
    longitude: record.geometry.coordinates[0],
    uav_model: record.uav_model,
    max_battery_min: record.max_battery_min,
    cruise_airspeed_kmh: record.cruise_airspeed_kmh,
    sensor_swath_m: record.sensor_swath_m,
    max_safe_wind_kmh: record.max_safe_wind_kmh,
    mandatory_rtb_reserve_pct: record.mandatory_rtb_reserve_pct,
  };
}

export function toMapMission(
  record: ReconMissionRecord,
  telemetry: TelemetryRecord[],
): import("@/types/oew").UavMission {
  const latest = telemetry.at(-1);
  const capacity = record.energy_plan.battery_capacity_wh;
  const points = record.route.waypoints;
  let used = 0;
  const waypoints = points.map((point, index) => {
    const leg = index > 0 ? record.route_legs[index - 1] : undefined;
    used += typeof leg?.energy_wh === "number" ? leg.energy_wh : 0;
    return {
      seq: point.seq,
      lat: point.lat,
      lon: point.lon,
      phase: point.phase,
      distance_from_prev_km: typeof leg?.distance_m === "number" ? leg.distance_m / 1000 : 0,
      leg_ground_speed_kmh: typeof leg?.ground_speed_kmh === "number" ? leg.ground_speed_kmh : 0,
      crab_angle_deg: 0,
      headwind_kmh: typeof leg?.along_track_kmh === "number" ? Math.max(0, -leg.along_track_kmh) : 0,
      crosswind_kmh: typeof leg?.cross_track_kmh === "number" ? Math.abs(leg.cross_track_kmh) : 0,
      battery_at_arrival_pct: capacity > 0 ? Math.max(0, (capacity - used) / capacity * 100) : 0,
      rtb_required_pct: capacity > 0 ? record.energy_plan.reserve_wh / capacity * 100 : 0,
    };
  });
  const activeIndex = Math.min(record.current_waypoint, Math.max(0, points.length - 1));
  const fallback = points[activeIndex] ?? { lat: 0, lon: 0, phase: "PLANNED" };
  const totalDistance = record.route_legs.reduce(
    (sum, leg) => sum + (typeof leg.distance_m === "number" ? leg.distance_m : 0),
    0,
  );
  return {
    id: stableNumericId(record.mission_id, 1),
    mission_code: record.mission_id.slice(0, 8).toUpperCase(),
    incident_id: stableNumericId(record.cluster_id, 1),
    depot_id: stableNumericId(record.depot_id, 1),
    depot_code: record.depot_id,
    status: record.state,
    feasibility_status: record.synthetic_input ? "SYNTHETIC_DEMO" : "SIMULATED",
    coverage_type: record.mission_type,
    reasons: [],
    waypoints,
    planned_distance_km: totalDistance / 1000,
    planned_duration_min: record.route_legs.reduce(
      (sum, leg) => sum + (typeof leg.duration_seconds === "number" ? leg.duration_seconds : 0),
      0,
    ) / 60,
    estimated_battery_used_pct: capacity > 0 ? record.energy_plan.planned_energy_wh / capacity * 100 : 0,
    planned_coverage_pct: record.coverage_pct,
    current_lat: latest?.position.coordinates[1] ?? fallback.lat,
    current_lon: latest?.position.coordinates[0] ?? fallback.lon,
    current_heading_deg: latest?.heading_deg ?? 0,
    current_ground_speed_kmh: latest?.ground_speed_kmh ?? 0,
    current_battery_pct: capacity > 0 ? (latest?.battery_wh ?? capacity) / capacity * 100 : 100,
    current_waypoint_idx: record.current_waypoint + 1,
    current_phase: fallback.phase,
    achieved_coverage_pct: 0,
    wind_speed_kmh: record.energy_plan.wind?.wind_speed_kmh ?? 0,
    downwind_bearing_deg: record.energy_plan.wind?.wind_to_deg ?? 0,
    headwind_kmh: 0,
    crosswind_kmh: 0,
    trail: telemetry.map((item) => [item.position.coordinates[0], item.position.coordinates[1]]),
    simulation_disclaimer: "Simulated UAV route; no physical aircraft is connected.",
  };
}

