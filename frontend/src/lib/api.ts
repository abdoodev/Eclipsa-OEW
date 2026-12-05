import type {
  AdminCitizenReportItem,
  AdminStats,
  AlertLog,
  AlertStats,
  AuditLogItem,
  DashboardSummary,
  DecisionLog,
  EmergencyTeam,
  EonetEvent,
  FieldReportItem,
  Geofence,
  HealthResponse,
  HeatSource,
  Incident,
  IncidentSnapshot,
  InterventionHistoryItem,
  InterventionItem,
  InterventionRequestItem,
  LiveWeatherObservation,
  MissionPlanPreview,
  NotificationItem,
  PublicCitizenReportItem,
  PublicDangerZone,
  PublicMatchedAlertsResponse,
  PublicWarningItem,
  SpreadResponse,
  TeamAnalyticsData,
  TeamDashboardData,
  TeamDroneAlertItem,
  TeamHistoryData,
  TeamIncidentDetail,
  TeamIncidentItem,
  TeamMemberItem,
  TeamMembershipInfo,
  TeamOverview,
  ThermalDetection,
  Threat,
  TokenResponse,
  UavDepot,
  UavMission,
  UserProfile,
} from "@/types/oew";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/api/v1";

const TOKEN_KEY = "oew_access_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null, remember = true): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (token) {
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init?.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    let detail = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.detail) detail = String(parsed.detail);
    } catch {
      // Keep raw response text
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export const oewApi = {
  health: () => request<HealthResponse>("/health"),

  // Phase 10: Auth
  registerCitizen: (payload: {
    email: string;
    full_name: string;
    password: string;
    preferred_region?: string;
    phone?: string;
  }) =>
    request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (email: string, password: string) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<{ status: string }>("/auth/logout", { method: "POST" }),
  me: () => request<UserProfile>("/auth/me"),
  updateMe: (payload: { full_name?: string; preferred_region?: string; phone?: string }) =>
    request<UserProfile>("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ status: string }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Operational Hazard & GIS
  detections: (limit = 1500) =>
    request<{ total: number; items: ThermalDetection[] }>(`/detections?limit=${limit}`),
  events: (category?: string) =>
    request<{ total: number; items: EonetEvent[] }>(
      `/events?limit=500${category ? `&category=${encodeURIComponent(category)}` : ""}`
    ),
  heatSources: () => request<HeatSource[]>("/heat-sources"),
  incidents: () => request<Incident[]>("/incidents"),
  incidentHistory: (id: number) =>
    request<IncidentSnapshot[]>(`/incidents/${id}/history`),
  incidentSpread: (id: number) => request<SpreadResponse>(`/incidents/${id}/spread`),
  incidentThreats: (id: number) =>
    request<{ incident_id: number; threats: Threat[] }>(`/incidents/${id}/threats`),
  geofences: () => request<Geofence[]>("/geofences"),
  depots: () => request<UavDepot[]>("/depots"),
  alerts: (limit = 100) => request<AlertLog[]>(`/alerts?limit=${limit}`),
  alertStats: () => request<AlertStats>("/alerts/stats"),
  acknowledgeAlert: (id: number) =>
    request<AlertLog>(`/alerts/${id}/acknowledge`, { method: "POST" }),
  resolveAlert: (id: number) =>
    request<AlertLog>(`/alerts/${id}/resolve`, { method: "POST" }),
  evaluateAlerts: () => request<AlertLog[]>("/alerts/evaluate", { method: "POST" }),
  updateLifecycle: (incidentId: number, lifecycle_state: string) =>
    request<Incident>(`/incidents/${incidentId}/lifecycle`, {
      method: "POST",
      body: JSON.stringify({ lifecycle_state }),
    }),
  submitCitizenReport: (incidentId: number, confirms_fire: boolean, note?: string) =>
    request<{
      id: number;
      incident_id: number;
      confirms_fire: boolean;
      citizen_yes_count: number;
      citizen_no_count: number;
      lifecycle_state: string;
    }>(`/incidents/${incidentId}/citizen-report`, {
      method: "POST",
      body: JSON.stringify({ confirms_fire, note }),
    }),
  teams: () => request<EmergencyTeam[]>("/teams"),
  dispatchTeam: (teamId: number, incident_id: number) =>
    request<EmergencyTeam>(`/teams/${teamId}/dispatch`, {
      method: "POST",
      body: JSON.stringify({ incident_id }),
    }),
  updateTeamStatus: (teamId: number, status: string, needs_support?: boolean) =>
    request<EmergencyTeam>(`/teams/${teamId}/status`, {
      method: "POST",
      body: JSON.stringify({ status, needs_support }),
    }),
  dashboardSummary: () => request<DashboardSummary>("/dashboard/summary"),
  runDetectPipeline: () => request<Record<string, number>>("/pipelines/detect", { method: "POST" }),

  detectionsByBbox: (bbox: string, limit = 1000) =>
    request<{ total: number; items: ThermalDetection[] }>(
      `/detections?bbox=${encodeURIComponent(bbox)}&limit=${limit}`
    ),
  geocode: (q: string) =>
    request<Array<{ display_name: string; lat: number; lon: number }>>(
      `/public/geocode?q=${encodeURIComponent(q)}`
    ),
  liveWind: (lat: number, lon: number) =>
    request<LiveWeatherObservation>(`/weather/live?lat=${lat}&lon=${lon}`),
  situationReport: (incidentId: number) =>
    request<Record<string, unknown>>(`/admin/incidents/${incidentId}/situation-report`),
  // Admin Only: Simulated UAV & Scenario Lab
  planUav: (incident_id: number, depot_id: string) =>
    request<MissionPlanPreview>("/uav/plan", {
      method: "POST",
      body: JSON.stringify({ incident_id, depot_id }),
    }),
  createMission: (incident_id: number, depot_id: string) =>
    request<UavMission>("/uav/missions", {
      method: "POST",
      body: JSON.stringify({ incident_id, depot_id }),
    }),
  missions: () => request<UavMission[]>("/uav/missions"),
  startMission: (id: number) =>
    request<UavMission>(`/uav/missions/${id}/start`, { method: "POST" }),
  abortMission: (id: number) =>
    request<UavMission>(`/uav/missions/${id}/abort`, { method: "POST" }),
  tickMission: (id: number, sim_seconds = 60) =>
    request<UavMission>(`/uav/missions/${id}/tick`, {
      method: "POST",
      body: JSON.stringify({ sim_seconds }),
    }),
  decisions: (missionId?: number) =>
    request<DecisionLog[]>(
      `/uav/decisions${missionId ? `?mission_id=${missionId}` : ""}`
    ),
  injectEvent: (payload: Record<string, unknown>) =>
    request<{
      trigger: string;
      incidents_recomputed: number;
      alerts_sent: number;
      alerts_suppressed: number;
      decisions: DecisionLog[];
    }>("/events/inject", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Admin Management
  adminStats: () => request<AdminStats>("/admin/stats"),
  adminUsers: () => request<UserProfile[]>("/admin/users"),
  adminCreateUser: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: string;
    assigned_region?: string;
    team_id?: number | null;
    is_leader?: boolean;
  }) =>
    request<UserProfile>("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adminUpdateUser: (
    id: number,
    payload: {
      role?: string;
      is_active?: boolean;
      team_id?: number | null;
      is_leader?: boolean;
    }
  ) =>
    request<UserProfile>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminAuditLogs: (action?: string) =>
    request<AuditLogItem[]>(
      `/admin/audit-logs${action ? `?action=${encodeURIComponent(action)}` : ""}`
    ),
  adminWarnings: () => request<PublicWarningItem[]>("/admin/public-warnings"),
  adminCreateWarning: (payload: {
    incident_id?: number | null;
    title: string;
    area_summary: string;
    severity: string;
    public_message: string;
    safety_instructions: string;
  }) =>
    request<PublicWarningItem>("/admin/public-warnings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adminPublishWarning: (id: number) =>
    request<PublicWarningItem>(`/admin/public-warnings/${id}/publish`, { method: "POST" }),
  adminWithdrawWarning: (id: number) =>
    request<PublicWarningItem>(`/admin/public-warnings/${id}/withdraw`, { method: "POST" }),
  adminCitizenReports: () => request<AdminCitizenReportItem[]>("/admin/citizen-reports"),
  adminReviewCitizenReport: (
    id: number,
    payload: { review_status: string; admin_feedback?: string; incident_id?: number }
  ) =>
    request<AdminCitizenReportItem>(`/admin/citizen-reports/${id}/review`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminFieldReports: () => request<FieldReportItem[]>("/admin/field-reports"),
  adminReviewFieldReport: (
    id: number,
    payload: { review_status: string; admin_feedback?: string }
  ) =>
    request<FieldReportItem>(`/admin/field-reports/${id}/review`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Interventions & Team Operations
  myTeam: () => request<TeamMembershipInfo | null>("/teams/me"),
  teamOverview: () => request<TeamOverview>("/team/overview"),
  updateTeamAvailability: (availability_status: string, note?: string) =>
    request<{ team_id: number; team_code: string; availability_status: string; updated_at: string }>(
      "/team/availability",
      {
        method: "PATCH",
        body: JSON.stringify({ availability_status, note }),
      }
    ),
  teamMembers: () => request<TeamMemberItem[]>("/team/members"),
  teamDashboard: (period: "24h" | "7d" | "30d" | "all" = "all") =>
    request<TeamDashboardData>(`/team/dashboard?period=${period}`),
  teamIncidents: () => request<TeamIncidentItem[]>("/team/incidents"),
  teamIncidentDetail: (incidentId: number) =>
    request<TeamIncidentDetail>(`/team/incidents/${incidentId}/detail`),
  teamHistory: () => request<TeamHistoryData>("/team/history"),
  teamAnalytics: () => request<TeamAnalyticsData>("/team/analytics"),
  interventions: () => request<InterventionItem[]>("/interventions"),
  createIntervention: (incident_id: number, team_id: number, notes?: string) =>
    request<InterventionItem>("/interventions", {
      method: "POST",
      body: JSON.stringify({ incident_id, team_id, notes }),
    }),
  myInterventions: () => request<InterventionItem[]>("/interventions/mine"),
  interventionHistory: (interventionId: number) =>
    request<InterventionHistoryItem[]>(`/interventions/${interventionId}/history`),
  updateInterventionStatus: (id: number, status: string, comment?: string) =>
    request<InterventionItem>(`/interventions/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, comment }),
    }),
  submitFieldReport: (
    interventionId: number,
    payload: {
      title?: string;
      category: string;
      description: string;
      observed_at?: string;
      notes?: string;
      save_as_draft?: boolean;
    }
  ) =>
    request<FieldReportItem>(`/interventions/${interventionId}/reports`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createDirectFieldReport: (payload: {
    incident_id: number;
    intervention_id?: number | null;
    title?: string;
    category: string;
    description: string;
    observed_at?: string;
    notes?: string;
    save_as_draft?: boolean;
  }) =>
    request<FieldReportItem>("/field-reports", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateFieldReport: (
    reportId: number,
    payload: {
      title?: string;
      category?: string;
      description?: string;
      notes?: string;
      submit?: boolean;
      review_status?: "PENDING" | "UNDER_REVIEW" | "REVIEWED" | "REVISION_REQUESTED";
      admin_feedback?: string;
    }
  ) =>
    request<FieldReportItem>(`/field-reports/${reportId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  myFieldReports: () => request<FieldReportItem[]>("/field-reports/mine"),
  teamFieldReports: (params?: { review_status?: string; incident_id?: number }) => {
    const qs = new URLSearchParams();
    if (params?.review_status) qs.set("review_status", params.review_status);
    if (params?.incident_id != null) qs.set("incident_id", String(params.incident_id));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<FieldReportItem[]>(`/field-reports/team${suffix}`);
  },
  requestIntervention: (incident_id: number, message?: string) =>
    request<InterventionRequestItem>("/intervention-requests", {
      method: "POST",
      body: JSON.stringify({ incident_id, message }),
    }),
  interventionRequests: () => request<InterventionRequestItem[]>("/intervention-requests"),
  cancelInterventionRequest: (id: number) =>
    request<InterventionRequestItem>(`/intervention-requests/${id}/cancel`, {
      method: "PATCH",
    }),
  approveInterventionRequest: (id: number, review_note?: string) =>
    request<InterventionRequestItem>(`/intervention-requests/${id}/approve`, {
      method: "PATCH",
      body: JSON.stringify({ review_note }),
    }),
  rejectInterventionRequest: (id: number, review_note?: string) =>
    request<InterventionRequestItem>(`/intervention-requests/${id}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ review_note }),
    }),
  notifications: () => request<NotificationItem[]>("/notifications"),
  markNotificationRead: (id: number) =>
    request<NotificationItem>(`/notifications/${id}/read`, { method: "PATCH" }),
  markAllNotificationsRead: () =>
    request<{ marked_read: number }>("/notifications/read-all", { method: "PATCH" }),
  teamDroneAlerts: () => request<TeamDroneAlertItem[]>("/team/drone-alerts"),

  // Citizen Safe Public API
  publicWarnings: () => request<PublicWarningItem[]>("/public/warnings"),
  publicDangerZones: () => request<PublicDangerZone[]>("/public/danger-zones"),
  savePublicAlertCookies: (payload: {
    device_lat?: number;
    device_lon?: number;
    device_radius_km?: number;
    device_source?: "GPS" | "MANUAL";
    search_label?: string;
    search_lat?: number;
    search_lon?: number;
    search_radius_km?: number;
  }) =>
    request<{ device_cookie: unknown; search_area_cookie: unknown }>("/public/alert-cookies", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  clearPublicAlertCookies: (scope: "all" | "device" | "search" = "all") =>
    request<{ cleared: string }>(`/public/alert-cookies?scope=${scope}`, {
      method: "DELETE",
    }),
  publicMatchedAlerts: (params?: {
    device_lat?: number;
    device_lon?: number;
    device_radius_km?: number;
    search_label?: string;
    search_lat?: number;
    search_lon?: number;
    search_radius_km?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.device_lat != null && params?.device_lon != null) {
      qs.set("device_lat", String(params.device_lat));
      qs.set("device_lon", String(params.device_lon));
      if (params.device_radius_km != null) {
        qs.set("device_radius_km", String(params.device_radius_km));
      }
    }
    if (params?.search_label) qs.set("search_label", params.search_label);
    if (params?.search_lat != null && params?.search_lon != null) {
      qs.set("search_lat", String(params.search_lat));
      qs.set("search_lon", String(params.search_lon));
    }
    if (params?.search_radius_km != null) {
      qs.set("search_radius_km", String(params.search_radius_km));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<PublicMatchedAlertsResponse>(`/public/matched-alerts${suffix}`);
  },
  myPublicReports: () => request<PublicCitizenReportItem[]>("/public/reports/mine"),
  submitPublicReport: (payload: {
    category: string;
    note: string;
    reporter_lat?: number;
    reporter_lon?: number;
  }) =>
    request<PublicCitizenReportItem>("/public/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
