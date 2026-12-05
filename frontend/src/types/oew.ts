export interface GeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

export interface ThermalDetection {
  id: number;
  detection_id: string;
  source: string;
  latitude: number;
  longitude: number;
  acq_time: string;
  frp_mw: number | null;
  confidence_raw: string | null;
  confidence_level: string | null;
  confidence_pct: number | null;
  satellite: string | null;
  daynight: string | null;
  is_partial?: boolean;
  classification?: string | null;
  classification_score?: number | null;
  classification_reasons?: string[] | null;
  incident_id?: number | null;
}

export interface HeatSource {
  id: number;
  source_key: string;
  centroid_lat: number;
  centroid_lon: number;
  name?: string;
  source_type?: string;
  country?: string;
  detection_count?: number;
  distinct_days?: number;
  distinct_passes?: number;
  mean_frp_mw?: number | null;
  frp_cv?: number | null;
  first_seen?: string;
  last_seen?: string;
  reasons?: string[];
  geometry: GeoJsonGeometry;
}

export interface EvidenceBreakdown {
  distance?: number;
  time?: number;
  frp?: number;
  confidence?: number;
  history_penalty?: number;
  composite_score?: number;
  industrial_context?: string;
  nearest_heat_source_km?: number | null;
  detection_count?: number;
}

export interface Incident {
  source?: string;
  reference_status?: string;
  classification_status?: string;
  id: number;
  incident_code: string;
  name: string;
  status: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | string;
  boundary_status: "estimated" | "verified" | string;
  centroid_lat: number;
  centroid_lon: number;
  area_km2: number;
  detection_count: number;
  total_frp_mw: number;
  max_frp_mw: number;
  first_seen: string;
  last_seen: string;
  eonet_event_id: string | null;
  eonet_match_distance_km: number | null;
  eonet_boundary_status: string | null;
  lifecycle_state: string;
  evidence_breakdown?: EvidenceBreakdown;
  citizen_yes_count: number;
  citizen_no_count: number;
  geometry: GeoJsonGeometry;
  candidate_boundary_role?: string;
  run_id?: string | null;
  cluster_id?: string | null;
  fire_evidence?: {
    evidence: {
      evidence_score: number;
      score_kind: string;
      tier: string;
      confidence_reasons: string[];
      missing_evidence: string[];
    };
    cause: { status: string; label: string | null; reasons: string[] };
  };
  burned_area?: {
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
}

export interface IncidentSnapshot {
  id: number;
  window_start: string;
  window_end: string;
  centroid_lat: number;
  centroid_lon: number;
  area_km2: number;
  detection_count: number;
  total_frp_mw: number;
  max_frp_mw: number;
  area_delta_pct: number | null;
  centroid_drift_km: number | null;
  frp_delta_pct: number | null;
  trend: string;
  geometry: GeoJsonGeometry;
}

export interface EonetEvent {
  id: number;
  event_id: string;
  title: string;
  category: string;
  event_date: string | null;
  geometry_type: string;
  boundary_status: string;
  geometry: GeoJsonGeometry;
}

export interface SpreadHorizon {
  horizon_hours: number;
  reference_time: string;
  grid_id: string | null;
  wind_speed_kmh: number;
  wind_bearing_deg: number;
  downwind_bearing_deg: number;
  terrain_slope_deg: number;
  fuel_dryness_index: number;
  spread_rate_kmh: number;
  length_to_breadth: number;
  head_distance_km: number;
  backing_distance_km: number;
  area_km2: number;
  boundary_status: string;
  geometry: GeoJsonGeometry;
}

export interface SpreadResponse {
  incident_id: number;
  incident_code: string;
  bearing_convention: string;
  model_disclaimer: string;
  horizons: SpreadHorizon[];
}

export interface Threat {
  zone_id: string;
  zone_name: string;
  priority: string;
  priority_rank: number;
  intersects_now: boolean;
  intersects_1h: boolean;
  intersects_3h: boolean;
  intersects_6h: boolean;
  distance_km: number;
  eti_hours: number | null;
  downwind_bearing_deg: number;
  spread_rate_kmh: number;
  is_at_risk: boolean;
}

export interface Geofence {
  id: number;
  zone_id: string;
  name: string;
  category: string;
  priority: string;
  priority_rank?: number;
  geometry: GeoJsonGeometry;
}

export interface UavDepot {
  id: number;
  depot_id: string;
  name: string;
  latitude: number;
  longitude: number;
  uav_model: string;
  max_battery_min: number;
  cruise_airspeed_kmh: number;
  sensor_swath_m: number;
  max_safe_wind_kmh: number;
  mandatory_rtb_reserve_pct: number;
}

export interface AlertLog {
  id: number;
  incident_id: number;
  incident_code: string;
  alert_type: string;
  zone_id: string | null;
  severity: string;
  status: "SENT" | "SUPPRESSED" | string;
  suppression_reason: string | null;
  suppressed_count: number;
  acknowledged: boolean;
  acknowledged_at: string | null;
  resolved: boolean;
  fingerprint: string;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AlertStats {
  total: number;
  sent: number;
  suppressed: number;
  suppression_rate_pct: number;
  unacknowledged_critical: number;
  by_type: Record<string, { sent: number; suppressed: number }>;
}

export interface Waypoint {
  seq: number;
  lat: number;
  lon: number;
  phase: string;
  distance_from_prev_km: number;
  leg_ground_speed_kmh: number;
  crab_angle_deg: number;
  headwind_kmh: number;
  crosswind_kmh: number;
  battery_at_arrival_pct: number;
  rtb_required_pct: number;
}

export interface MissionPlanPreview {
  incident_id: number;
  depot_id: string;
  feasible: boolean;
  feasibility_status: string;
  coverage_type: string;
  reasons: string[];
  planned_distance_km: number;
  planned_duration_min: number;
  estimated_battery_used_pct: number;
  planned_coverage_pct: number;
  wind_speed_kmh: number;
  downwind_bearing_deg: number;
  waypoints: Waypoint[];
  simulation_disclaimer: string;
}

export interface UavMission {
  id: number;
  mission_code: string;
  incident_id: number;
  depot_id: number;
  depot_code: string;
  status: string;
  feasibility_status: string;
  coverage_type: string;
  reasons: string[];
  waypoints: Waypoint[];
  planned_distance_km: number;
  planned_duration_min: number;
  estimated_battery_used_pct: number;
  planned_coverage_pct: number;
  current_lat: number;
  current_lon: number;
  current_heading_deg: number;
  current_ground_speed_kmh: number;
  current_battery_pct: number;
  current_waypoint_idx: number;
  current_phase: string;
  achieved_coverage_pct: number;
  wind_speed_kmh: number;
  downwind_bearing_deg: number;
  headwind_kmh: number;
  crosswind_kmh: number;
  trail: number[][];
  simulation_disclaimer: string;
}

export interface DecisionLog {
  id: number;
  mission_id: number | null;
  incident_id: number | null;
  decision: string;
  reason: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface EmergencyTeam {
  id: number;
  team_code: string;
  name: string;
  station_lat: number;
  station_lon: number;
  current_lat: number;
  current_lon: number;
  status: string;
  needs_support: boolean;
  assigned_incident_id: number | null;
  assigned_incident_code: string | null;
  eta_min: number | null;
  updated_at: string;
}

export interface DashboardSummary {
  active_incidents: number;
  confirmed_incidents: number;
  false_alarm_incidents: number;
  threatened_zones: number;
  available_drones: number;
  active_drones: number;
  available_teams: number;
  deployed_teams: number;
  unacknowledged_critical_alerts: number;
  total_suppressed_duplicates: number;
}

export type UserRole = "ADMIN" | "EMERGENCY_TEAM" | "CITIZEN";

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: UserRole | string;
  is_active: boolean;
  assigned_region: string | null;
  preferred_region: string | null;
  phone: string | null;
  team_id: number | null;
  team_code: string | null;
  team_name: string | null;
  is_leader: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface AdminStats {
  total_detections: number;
  active_incidents: number;
  confirmed_incidents: number;
  critical_incidents: number;
  threatened_zones: number;
  total_alerts: number;
  unacknowledged_alerts: number;
  available_teams: number;
  active_interventions: number;
  pending_requests: number;
  active_uav_missions: number;
  published_warnings: number;
  pending_field_reports: number;
  pending_citizen_reports: number;
  total_users: number;
  latest_detection_at: string | null;
  detections_by_date?: Array<{
    date: string;
    total: number;
    wildfire: number;
  }>;
}

export interface InterventionItem {
  id: number;
  incident_id: number;
  incident_code: string;
  incident_name: string;
  incident_severity: string;
  team_id: number;
  team_code: string;
  team_name: string;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InterventionRequestItem {
  id: number;
  incident_id: number;
  incident_code: string;
  team_id: number;
  team_code: string;
  team_name: string;
  requested_by_email: string | null;
  status: string;
  message: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface FieldReportItem {
  id: number;
  incident_id: number;
  incident_code: string | null;
  intervention_id: number | null;
  team_id: number | null;
  team_code: string | null;
  author_email: string | null;
  title?: string | null;
  category: string;
  description: string;
  observed_at: string;
  notes: string | null;
  review_status: string;
  admin_feedback: string | null;
  created_at: string;
}

export interface AdminCitizenReportItem {
  id: number;
  incident_id: number | null;
  incident_code: string | null;
  user_email: string | null;
  category: string;
  confirms_fire: boolean;
  note: string | null;
  reporter_lat: number | null;
  reporter_lon: number | null;
  review_status: string;
  admin_feedback: string | null;
  created_at: string;
}

export interface PublicWarningItem {
  id: number;
  incident_id: number | null;
  title: string;
  area_summary: string;
  severity: string;
  public_message: string;
  safety_instructions: string;
  danger_geometry: GeoJsonGeometry | null;
  status: string;
  published_at: string | null;
  expires_at: string | null;
  updated_at: string;
}

export interface PublicDangerZone {
  warning_id: number;
  title: string;
  area_summary: string;
  severity: string;
  geometry: GeoJsonGeometry;
}

export interface DeviceLocationCookie {
  lat: number;
  lon: number;
  radius_km: number;
  source: string;
  updated_at?: string | null;
}

export interface SearchAreaCookie {
  label: string;
  lat?: number | null;
  lon?: number | null;
  radius_km: number;
  updated_at?: string | null;
}

export interface MatchedPublicWarning {
  warning: PublicWarningItem;
  match_reason: "DEVICE_LOCATION" | "SEARCH_AREA" | string;
  distance_km: number | null;
}

export interface PublicMatchedAlertsResponse {
  device_cookie: DeviceLocationCookie | null;
  search_area_cookie: SearchAreaCookie | null;
  total_published_warnings: number;
  device_alerts: MatchedPublicWarning[];
  search_area_alerts: MatchedPublicWarning[];
}

export interface PublicCitizenReportItem {
  id: number;
  category: string;
  note: string | null;
  reporter_lat: number | null;
  reporter_lon: number | null;
  review_status: string;
  admin_feedback: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  target_role: string;
  incident_id: number | null;
  category: string;
  title: string;
  message: string;
  severity: string;
  is_read: boolean;
  created_at: string;
}

export interface InterventionHistoryItem {
  id: number;
  intervention_id: number;
  changed_by_email: string | null;
  previous_status: string | null;
  new_status: string;
  comment: string | null;
  created_at: string;
}

export interface TeamDroneAlertItem {
  id: number;
  incident_id: number;
  incident_code: string;
  severity: string;
  message: string;
  advisory_summary?: string | null;
  review_status?: string;
  suppressed_count?: number;
  created_at: string;
  acknowledged: boolean;
  acknowledged_at?: string | null;
  simulated: boolean;
}

export interface TeamMembershipInfo {
  team_id: number;
  team_code: string;
  team_name: string;
  status: string;
  is_leader: boolean;
  assigned_incident_id: number | null;
  eta_min: number | null;
  region?: string | null;
  station_lat?: number | null;
  station_lon?: number | null;
  updated_at?: string | null;
}

export interface TeamOverview {
  team_id: number;
  team_code: string;
  team_name: string;
  organization: string;
  region: string;
  station_lat: number;
  station_lon: number;
  current_lat: number;
  current_lon: number;
  administrative_status: string;
  availability_status: string;
  user_role: string;
  is_leader: boolean;
  leader_name: string | null;
  leader_email: string | null;
  total_members: number;
  assigned_incident_id: number | null;
  assigned_incident_code: string | null;
  eta_min: number | null;
  updated_at: string | null;
}

export interface TeamMemberItem {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  role: string;
  is_leader: boolean;
  is_active: boolean;
  assigned_region: string;
  availability_status: string;
  created_at: string;
}

export interface TeamDashboardData {
  team_id: number;
  team_code: string;
  team_name: string;
  region: string;
  is_leader: boolean;
  kpis: {
    assigned_incidents_count: number;
    ongoing_assignments_count: number;
    critical_assigned_incidents_count: number;
    unacknowledged_relevant_alerts: number;
    critical_unacknowledged_alerts: number;
    total_members: number;
    availability_status: string;
    has_leader: boolean;
    leader_name: string | null;
    total_reports: number;
    pending_review_reports: number;
    reviewed_reports: number;
  };
  thermal_activity: {
    period: string;
    latest_update: string | null;
    series: Array<{
      incident_id: number;
      incident_code: string;
      incident_name: string;
      sources: string[];
      points: Array<{ timestamp: string; count: number }>;
    }>;
  };
  intervention_history: {
    period: string;
    latest_update: string | null;
    series: Array<{
      date: string;
      new_records: number;
      completed_records: number;
      other_updates: number;
    }>;
  };
}

export interface TeamIncidentItem extends Incident {
  region: string;
  classification: string;
  intervention_id: number | null;
  intervention_status: string | null;
  assigned_at: string | null;
  intervention_updated_at: string | null;
  assigned_team_code: string | null;
  assigned_team_name: string | null;
}

export interface LiveWeatherObservation {
  source: string;
  latitude: number;
  longitude: number;
  wind_speed_kmh: number;
  wind_from_deg: number;
  downwind_bearing_deg: number;
  temperature_c: number | null;
  relative_humidity_pct?: number | null;
  precipitation_mm?: number | null;
  observed_at: string;
}

export interface TeamIncidentDetail {
  overview: Incident & {
    region: string;
    classification: string;
    thermal_trend: string;
    assigned_team_code: string | null;
    assigned_team_name: string | null;
    current_intervention_status: string | null;
    latest_reviewed_update: {
      category: string;
      description: string;
      created_at: string;
    } | null;
    is_team_leader: boolean;
  };
  thermal: {
    observations: Array<{
      id: number;
      detection_id: string;
      satellite: string | null;
      instrument: string | null;
      acq_time: string;
      frp_mw: number | null;
      confidence_raw: string | null;
      confidence_level: string | null;
      confidence_pct: number | null;
      classification: string | null;
      latitude: number;
      longitude: number;
    }>;
    frp_observations: Array<{
      observation_id: string;
      timestamp: string;
      frp_mw: number;
      satellite: string;
    }>;
    detections_over_time: Array<{ window: string; count: number }>;
    by_satellite: Array<{ satellite: string; count: number }>;
    by_confidence: Array<{ confidence: string; count: number }>;
  };
  historical_trace: {
    events: Array<{
      timestamp: string;
      event_type: string;
      title: string;
      detail: string;
    }>;
    snapshots: IncidentSnapshot[];
  };
  environmental: {
    current_observation: LiveWeatherObservation | null;
    historical_grid: Array<{
      timestamp: string;
      grid_id: string;
      wind_speed_kmh: number;
      wind_bearing_deg: number;
      terrain_slope_deg: number;
      fuel_dryness_index: number;
      temperature_c: number | null;
      relative_humidity_pct: number | null;
      precipitation_mm: number | null;
      land_cover: string | null;
    }>;
    latest_projection_context: {
      wind_speed_kmh: number;
      wind_bearing_deg: number;
      terrain_slope_deg: number;
      fuel_dryness_index: number;
      reference_time: string;
    } | null;
    unavailable_fields: string[];
  };
  protected_zones: Array<{
    zone_id: string;
    zone_name: string;
    zone_type: string;
    priority: string;
    intersects_now: boolean;
    intersects_1h: boolean;
    intersects_3h: boolean;
    intersects_6h: boolean;
    distance_km: number;
    eti_hours: number | null;
    assessment_status: string;
    computed_at: string;
  }>;
  sanitized_uav_recon: {
    simulations: Array<{
      id: number;
      mission_code: string;
      status: string;
      coverage_summary: string;
      reviewed_findings: string;
      review_timestamp: string;
      simulation_disclaimer: string;
    }>;
    advisories: Array<{
      id: number;
      severity: string;
      summary: string;
      acknowledged: boolean;
      suppressed_count: number;
      created_at: string;
    }>;
  };
  related_alerts: Array<{
    id: number;
    alert_type: string;
    severity: string;
    message: string;
    acknowledged: boolean;
    resolved: boolean;
    created_at: string;
  }>;
  field_reports: FieldReportItem[];
  reviewed_citizen_reports: Array<{
    id: number;
    category: string;
    confirms_fire: boolean;
    note: string | null;
    review_status: string;
    admin_feedback: string | null;
    created_at: string;
  }>;
}

export interface TeamHistoryData {
  intervention_records: Array<{
    id: number;
    intervention_id: number;
    incident_id: number | null;
    previous_status: string | null;
    new_status: string;
    comment: string | null;
    created_at: string;
  }>;
  reports: FieldReportItem[];
  administrative_updates: Array<{
    id: number;
    action: string;
    user_email: string;
    previous_state: Record<string, unknown> | null;
    new_state: Record<string, unknown> | null;
    created_at: string;
  }>;
}

export interface TeamAnalyticsData {
  interventions_over_time: Array<{ date: string; count: number }>;
  reports_over_time: Array<{ date: string; count: number }>;
  reports_by_review_status: Array<{ status: string; count: number }>;
  membership_distribution: {
    total: number;
    leaders: number;
    members: number;
    active: number;
    inactive: number;
  };
}

export interface AuditLogItem {
  id: number;
  user_email: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  previous_state: Record<string, unknown> | null;
  new_state: Record<string, unknown> | null;
  result: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  database: string;
  postgis_enabled: boolean;
  dataset_zip_present: boolean;
  counts: Record<string, number>;
}
