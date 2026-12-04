"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { RoleId } from "@/lib/roles";

type View = {
  id: string;
  label: string;
  description: string;
};

type CurrentUser = {
  email: string;
  role: RoleId;
  is_verified: boolean;
};

type ApiRecord = Record<string, unknown>;

type ApiPage = {
  items: ApiRecord[];
  total: number;
};

type PageState =
  | { status: "loading" }
  | { status: "ready"; page: ApiPage }
  | { status: "unavailable"; message: string };

type MetricState =
  | { status: "loading" }
  | { status: "ready"; value: number }
  | { status: "unavailable"; message: string };

class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";
const TOKEN_KEY = "eclipsa_access_token";

const views: Record<RoleId, View[]> = {
  admin: [
    { id: "overview", label: "Overview", description: "Live catalog totals" },
    {
      id: "map",
      label: "Operations map",
      description: "Location data; map view unavailable",
    },
    {
      id: "detections",
      label: "Thermal observations",
      description: "Imported satellite detections",
    },
    {
      id: "clusters",
      label: "Candidate clusters",
      description: "Provisional algorithm output",
    },
    {
      id: "events",
      label: "Natural events",
      description: "Imported event records, not reviewed fires",
    },
    {
      id: "environment",
      label: "Environmental samples",
      description: "Wind and terrain grid fields",
    },
    {
      id: "zones",
      label: "Protected zones",
      description: "Imported protected-area polygons",
    },
    {
      id: "depots",
      label: "UAV depot specifications",
      description: "Simulated assets only",
    },
    {
      id: "ingestion",
      label: "Data ingestion",
      description: "Imported source run history",
    },
    {
      id: "incident-review",
      label: "Incident review",
      description: "Not implemented",
    },
    {
      id: "alerts",
      label: "Alert management",
      description: "Not implemented",
    },
    {
      id: "teams",
      label: "Rescue team management",
      description: "Not implemented",
    },
    {
      id: "reconnaissance",
      label: "Virtual drone center",
      description: "No simulation records or execution API",
    },
    {
      id: "reports",
      label: "Reports",
      description: "Not implemented",
    },
    {
      id: "public-updates",
      label: "Public updates",
      description: "Not implemented",
    },
    {
      id: "users",
      label: "User management",
      description: "Provisioning endpoint not implemented",
    },
    {
      id: "audit",
      label: "Audit logs",
      description: "Not implemented",
    },
    {
      id: "profile",
      label: "Profile and settings",
      description: "Available account identity",
    },
  ],
  rescue: [
    { id: "overview", label: "Overview", description: "My response summary" },
    {
      id: "incidents",
      label: "My incidents",
      description: "Assignment data unavailable",
    },
    {
      id: "map",
      label: "Operations map",
      description: "No authorized assignment layers",
    },
    {
      id: "alerts",
      label: "My alerts",
      description: "Alert data unavailable",
    },
    {
      id: "status",
      label: "Response status",
      description: "Status operations unavailable",
    },
    {
      id: "reports",
      label: "My reports",
      description: "Report data unavailable",
    },
    {
      id: "profile",
      label: "Profile and settings",
      description: "Available account identity",
    },
  ],
  citizen: [
    { id: "overview", label: "Home", description: "Public information" },
    {
      id: "incidents",
      label: "Public incidents",
      description: "Publication data unavailable",
    },
    {
      id: "map",
      label: "Public map",
      description: "No public-safe map endpoint",
    },
    {
      id: "notifications",
      label: "Notifications",
      description: "Public notification data unavailable",
    },
    {
      id: "report",
      label: "Report an incident",
      description: "Report submission is not implemented",
    },
    {
      id: "my-reports",
      label: "My reports",
      description: "Report history is not implemented",
    },
    {
      id: "safety",
      label: "Safety center",
      description: "Verified public guidance unavailable",
    },
    {
      id: "profile",
      label: "Profile and settings",
      description: "Available account identity",
    },
  ],
};

const adminEndpoints: Record<string, string> = {
  detections: "/api/v1/detections",
  clusters: "/api/v1/clusters",
  events: "/api/v1/events",
  environment: "/api/v1/environmental-observations",
  zones: "/api/v1/geofences",
  depots: "/api/v1/depots",
  ingestion: "/api/v1/ingestion/runs",
  map: "/api/v1/detections",
};

const metricDefinitions = [
  {
    id: "detections",
    label: "Thermal observations",
    endpoint: "/api/v1/detections?limit=1",
    note: "Imported detections; not confirmed incidents",
  },
  {
    id: "clusters",
    label: "Candidate clusters",
    endpoint: "/api/v1/clusters?limit=1",
    note: "Provisional DBSCAN output",
  },
  {
    id: "events",
    label: "Natural event records",
    endpoint: "/api/v1/events?limit=1",
    note: "Not reviewed fire incidents",
  },
  {
    id: "environment",
    label: "Environmental samples",
    endpoint: "/api/v1/environmental-observations?limit=1",
    note: "Wind and terrain grid records",
  },
  {
    id: "zones",
    label: "Protected zones",
    endpoint: "/api/v1/geofences?limit=1",
    note: "Imported polygon records",
  },
  {
    id: "depots",
    label: "Simulated UAV depots",
    endpoint: "/api/v1/depots?limit=1",
    note: "Specifications only; no flight simulation",
  },
  {
    id: "ingestion",
    label: "Ingestion runs",
    endpoint: "/api/v1/ingestion/runs?limit=1",
    note: "Recorded data import attempts",
  },
] as const;

const columns: Record<string, { key: string; label: string }[]> = {
  detections: [
    { key: "detection_id", label: "Detection ID" },
    { key: "source", label: "Source" },
    { key: "satellite", label: "Satellite" },
    { key: "acq_time", label: "Acquired at" },
    { key: "confidence_numeric", label: "Confidence value" },
    { key: "confidence_label", label: "Confidence label" },
    { key: "frp_mw", label: "FRP (MW)" },
    { key: "daynight", label: "Day/night" },
    { key: "geometry", label: "Geometry" },
  ],
  clusters: [
    { key: "cluster_id", label: "Candidate ID" },
    { key: "detection_count", label: "Observations" },
    { key: "first_at", label: "First observation" },
    { key: "last_at", label: "Last observation" },
    { key: "duration_seconds", label: "Duration (seconds)" },
    { key: "mean_frp_mw", label: "Mean FRP (MW)" },
    { key: "max_frp_mw", label: "Maximum FRP (MW)" },
    { key: "bbox", label: "Bounds" },
  ],
  events: [
    { key: "event_id", label: "Event ID" },
    { key: "title", label: "Title" },
    { key: "source", label: "Source" },
    { key: "categories", label: "Categories" },
    { key: "observations", label: "Observations" },
  ],
  environment: [
    { key: "grid_id", label: "Grid ID" },
    { key: "timestamp", label: "Observed at" },
    { key: "wind_speed_kmh", label: "Wind (km/h)" },
    { key: "wind_bearing_deg", label: "Bearing (degrees)" },
    { key: "terrain_slope_deg", label: "Slope (degrees)" },
    { key: "fuel_dryness_index", label: "Fuel dryness index" },
    { key: "geometry", label: "Geometry" },
  ],
  zones: [
    { key: "zone_id", label: "Zone ID" },
    { key: "name", label: "Name" },
    { key: "category", label: "Category" },
    { key: "priority", label: "Priority" },
    { key: "source", label: "Source" },
    { key: "geometry", label: "Geometry" },
  ],
  depots: [
    { key: "depot_id", label: "Depot ID" },
    { key: "name", label: "Name" },
    { key: "uav_model", label: "Simulated model" },
    { key: "max_battery_min", label: "Battery (minutes)" },
    { key: "cruise_airspeed_kmh", label: "Cruise speed (km/h)" },
    { key: "sensor_swath_m", label: "Sensor swath (m)" },
    { key: "max_safe_wind_kmh", label: "Wind limit (km/h)" },
    { key: "mandatory_rtb_reserve_pct", label: "Return reserve (%)" },
  ],
  ingestion: [
    { key: "run_id", label: "Run ID" },
    { key: "source_name", label: "Source" },
    { key: "source_type", label: "Type" },
    { key: "source_file", label: "File" },
    { key: "status", label: "Status" },
    { key: "total_records", label: "Total records" },
    { key: "accepted_records", label: "Accepted" },
    { key: "rejected_records", label: "Rejected" },
    { key: "started_at", label: "Started at" },
  ],
  map: [
    { key: "detection_id", label: "Detection ID" },
    { key: "acq_time", label: "Acquired at" },
    { key: "satellite", label: "Satellite" },
    { key: "geometry", label: "Coordinates" },
    { key: "frp_mw", label: "FRP (MW)" },
  ],
};

const missingRequirements: Record<RoleId, Record<string, string>> = {
  admin: {
    "incident-review":
      "The database has candidate clusters, not reviewed incidents. There are no incident status, review, severity, classification, or assignment fields and no incident-management API.",
    alerts:
      "No alert table, recipient relationship, alert-generation service, or alert API exists.",
    teams:
      "No rescue team/member tables, availability fields, incident assignments, or management endpoints exist.",
    reconnaissance:
      "The database contains simulated depot specifications only. No drone simulation, telemetry, findings, or execution endpoints exist.",
    reports:
      "There are no rescue/citizen report tables, attachments, ownership relationships, or report endpoints.",
    "public-updates":
      "There is no public-update table, publication state, review workflow, or publishing endpoint.",
    users:
      "The user table stores email, role, password hash, verification and active flags only. No user list or provisioning endpoint exists.",
    audit:
      "Ingestion runs retain import history, but general user/action audit logs and a read API do not exist.",
  },
  rescue: {
    overview:
      "The backend has no team membership, assigned region, incident assignment, or rescue status data. No technical catalog data is returned to this role.",
    incidents:
      "No incident status or assignment tables/endpoints exist. Candidate clusters are not treated as assigned or confirmed incidents.",
    map:
      "No assignment or region relationship exists to scope geographic records to this member; no interactive map component exists.",
    alerts: "No alert table, recipient relationship, or alert API exists.",
    status: "No member response-status model or update endpoint exists.",
    reports:
      "No rescue report model, authenticated author relationship, or report API exists.",
  },
  citizen: {
    overview:
      "There is no reviewed/public incident state or public-safe incident endpoint. Internal candidate data is not exposed.",
    incidents:
      "No incident review/publication fields or filtered public incident endpoint exist.",
    map:
      "No public geographic visibility model or public map endpoint exists; raw coordinates remain private.",
    notifications: "No public notification data model or recipient endpoint exists.",
    report:
      "The backend has no citizen-report table, endpoint, attachment support, or safety review workflow.",
    "my-reports":
      "There is no report ownership relationship or personal report-history endpoint.",
    safety:
      "No verified regional safety-update source or public-safety content endpoint exists.",
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRole(value: unknown): value is RoleId {
  return value === "admin" || value === "rescue" || value === "citizen";
}

function isCurrentUser(value: unknown): value is CurrentUser {
  return (
    isRecord(value) &&
    typeof value.email === "string" &&
    isRole(value.role) &&
    typeof value.is_verified === "boolean"
  );
}

async function requestJson(path: string, token: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("Could not reach the Eclipsa API.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail =
      isRecord(payload) && typeof payload.detail === "string"
        ? payload.detail
        : `The API request failed (${response.status}).`;
    throw new ApiRequestError(detail, response.status);
  }
  if (payload === null) {
    throw new Error("The API returned an empty or invalid response.");
  }
  return payload;
}

async function requestPage(path: string, token: string): Promise<ApiPage> {
  const payload = await requestJson(path, token);
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.items) ||
    typeof payload.total !== "number"
  ) {
    throw new Error("The API returned an unexpected page response.");
  }
  const items = payload.items.filter(isRecord);
  if (items.length !== payload.items.length) {
    throw new Error("The API returned an invalid record.");
  }
  return { items, total: payload.total };
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "Not provided";
  }
  if (typeof value === "object") {
    if (
      isRecord(value) &&
      value.type === "Point" &&
      Array.isArray(value.coordinates) &&
      value.coordinates.length >= 2
    ) {
      return `lon ${String(value.coordinates[0])}, lat ${String(value.coordinates[1])}`;
    }
    const serialized = JSON.stringify(value);
    return serialized.length > 180 ? `${serialized.slice(0, 177)}...` : serialized;
  }
  return String(value);
}

function MetricCard({
  label,
  note,
  state,
}: {
  label: string;
  note: string;
  state: MetricState | undefined;
}) {
  const content =
    state?.status === "ready"
      ? String(state.value)
      : state?.status === "unavailable"
        ? "Unavailable"
        : "Loading";

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-600">{label}</h3>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">
        {content}
      </p>
      <p className="mt-2 text-xs leading-5 text-slate-500">
        {state?.status === "unavailable" ? state.message : note}
      </p>
    </article>
  );
}

function RecordTable({
  items,
  total,
  offset,
  onOffsetChange,
  columnSet,
}: {
  items: ApiRecord[];
  total: number;
  offset: number;
  onOffsetChange: (offset: number) => void;
  columnSet: { key: string; label: string }[];
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDescending, setSortDescending] = useState(false);

  const visibleItems = useMemo(() => {
    const filtered = items.filter((item) =>
      JSON.stringify(item).toLowerCase().includes(query.trim().toLowerCase()),
    );
    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      const left = displayValue(a[sortKey]);
      const right = displayValue(b[sortKey]);
      const order = left.localeCompare(right, undefined, { numeric: true });
      return sortDescending ? -order : order;
    });
  }, [items, query, sortDescending, sortKey]);

  return (
    <div>
      <label className="mb-3 block max-w-sm text-sm font-medium text-slate-700">
        Filter this page of records
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          placeholder="Search loaded records"
        />
      </label>
      {items.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          The API returned 0 records for this collection.
        </p>
      ) : visibleItems.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          No records on this page match that filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {columnSet.map((column) => (
                  <th key={column.key} className="whitespace-nowrap px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (sortKey === column.key) {
                          setSortDescending((value) => !value);
                        } else {
                          setSortKey(column.key);
                          setSortDescending(false);
                        }
                      }}
                      className="font-semibold hover:text-slate-900"
                    >
                      {column.label}
                      {sortKey === column.key
                        ? sortDescending
                          ? " ↓"
                          : " ↑"
                        : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((item, index) => (
                <tr key={String(item.id ?? item.detection_id ?? item.cluster_id ?? index)}>
                  {columnSet.map((column) => (
                    <td
                      key={column.key}
                      className="max-w-xs px-4 py-3 align-top text-slate-700"
                    >
                      {displayValue(item[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
        <span>
          Showing {items.length ? offset + 1 : 0}–
          {offset + items.length} of {total}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => onOffsetChange(Math.max(0, offset - 50))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={offset + items.length >= total}
            onClick={() => onOffsetChange(offset + 50)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

export function RoleDashboard({ expectedRole }: { expectedRole: RoleId }) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState("overview");
  const [offset, setOffset] = useState(0);
  const [pageState, setPageState] = useState<PageState>({ status: "loading" });
  const [metrics, setMetrics] = useState<Record<string, MetricState>>({});

  useEffect(() => {
    let cancelled = false;
    const stored = sessionStorage.getItem(TOKEN_KEY);
    if (!stored) {
      router.replace("/");
      return () => {
        cancelled = true;
      };
    }
    requestJson("/api/v1/auth/me", stored)
      .then((payload) => {
        if (!isCurrentUser(payload)) {
          throw new Error("The API returned an invalid account identity.");
        }
        if (payload.role !== expectedRole) {
          const paths: Record<RoleId, string> = {
            admin: "/admin",
            rescue: "/rescue",
            citizen: "/citizen",
          };
          router.replace(paths[payload.role]);
          return;
        }
        if (!cancelled) {
          setToken(stored);
          setUser(payload);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiRequestError && error.status === 401) {
          sessionStorage.removeItem(TOKEN_KEY);
          router.replace("/");
          return;
        }
        setSessionError(
          error instanceof Error ? error.message : "Could not verify the session.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [expectedRole, router]);

  const currentViews = views[expectedRole];
  const selectedView =
    currentViews.find((view) => view.id === activeView) ?? currentViews[0];

  useEffect(() => {
    if (!token || !user || expectedRole !== "admin") return;
    let cancelled = false;

    if (activeView === "overview") {
      void Promise.all(
        metricDefinitions.map(async (metric) => {
          try {
            const page = await requestPage(metric.endpoint, token);
            return [metric.id, { status: "ready", value: page.total }] as const;
          } catch (error) {
            return [
              metric.id,
              {
                status: "unavailable",
                message:
                  error instanceof Error ? error.message : "Request failed.",
              },
            ] as const;
          }
        }),
      ).then((entries) => {
        if (!cancelled) setMetrics(Object.fromEntries(entries));
      });
      return () => {
        cancelled = true;
      };
    }

    const endpoint = adminEndpoints[activeView];
    if (!endpoint) {
      return () => {
        cancelled = true;
      };
    }

    void requestPage(`${endpoint}?limit=50&offset=${offset}`, token)
      .then((page) => {
        if (!cancelled) setPageState({ status: "ready", page });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPageState({
            status: "unavailable",
            message:
              error instanceof Error ? error.message : "The request failed.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeView, expectedRole, offset, token, user]);

  function signOut() {
    sessionStorage.removeItem(TOKEN_KEY);
    router.replace("/");
  }

  if (sessionError) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 p-6">
        <section className="max-w-lg rounded-2xl bg-white p-8 shadow">
          <h1 className="text-xl font-bold text-slate-900">
            Could not verify your session
          </h1>
          <p className="mt-3 text-sm text-slate-600">{sessionError}</p>
          <button
            type="button"
            onClick={() => router.replace("/")}
            className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Return to sign in
          </button>
        </section>
      </main>
    );
  }

  if (!user || !token) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 text-sm text-slate-600">
        Verifying account access…
      </main>
    );
  }

  const unavailableMessage = missingRequirements[expectedRole][activeView];
  const isAdminDataView = expectedRole === "admin" && activeView !== "overview";
  const columnsForView = columns[activeView];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen flex-col lg:flex-row">
        <aside className="w-full border-b border-slate-200 bg-white p-4 lg:min-h-screen lg:w-72 lg:border-b-0 lg:border-r lg:p-5">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-700">
              Eclipsa
            </p>
            <p className="mt-1 text-sm font-semibold">
              {expectedRole === "admin"
                ? "Administrator"
                : expectedRole === "rescue"
                  ? "Rescue Team Member"
                  : "Citizen"}{" "}
              workspace
            </p>
          </div>
          <nav
            aria-label="Workspace navigation"
            className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible"
          >
            {currentViews.map((view) => (
              <button
                key={view.id}
                type="button"
                onClick={() => {
                  setActiveView(view.id);
                  setOffset(0);
                  setPageState({ status: "loading" });
                  if (view.id === "overview") {
                    setMetrics(
                      Object.fromEntries(
                        metricDefinitions.map((metric) => [
                          metric.id,
                          { status: "loading" as const },
                        ]),
                      ),
                    );
                  }
                }}
                aria-current={activeView === view.id ? "page" : undefined}
                className={`shrink-0 rounded-lg px-3 py-2 text-left text-sm ${
                  activeView === view.id
                    ? "bg-slate-900 font-semibold text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                }`}
              >
                {view.label}
              </button>
            ))}
          </nav>
          <div className="mt-6 hidden border-t border-slate-200 pt-4 text-xs text-slate-600 lg:block">
            <p className="break-all font-medium">{user.email}</p>
            <p className="mt-1">Role: {user.role}</p>
            <button
              type="button"
              onClick={signOut}
              className="mt-4 font-semibold text-sky-800 hover:underline"
            >
              Sign out
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-7">
          <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-slate-500">{selectedView.description}</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                {selectedView.label}
              </h1>
            </div>
            <div className="flex items-center gap-3 lg:hidden">
              <span className="max-w-44 truncate text-xs text-slate-600">
                {user.email}
              </span>
              <button
                type="button"
                onClick={signOut}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                Sign out
              </button>
            </div>
          </header>

          {expectedRole === "admin" && activeView === "overview" ? (
            <section aria-label="Database-backed totals">
              <p className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                Thermal clusters are provisional candidates, not confirmed fires.
                Natural event records are not incident reviews. Counts below come
                directly from the existing API; unavailable data is not shown as zero.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {metricDefinitions.map((metric) => (
                  <MetricCard
                    key={metric.id}
                    label={metric.label}
                    note={metric.note}
                    state={metrics[metric.id]}
                  />
                ))}
              </div>
              <p className="mt-6 text-sm text-slate-600">
                User, alert, report, rescue assignment, incident-review and audit
                features are not present in the current backend.
              </p>
            </section>
          ) : isAdminDataView && columnsForView ? (
            <section>
              {activeView === "clusters" || activeView === "map" ? (
                <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                  {activeView === "clusters"
                    ? "These are candidate thermal clusters only. The backend has no review or confirmed-incident state."
                    : "No map component exists in the frontend. The table shows actual detection coordinates; it is not a map."}
                </p>
              ) : null}
              {activeView === "depots" ? (
                <p className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
                  Depot records are simulated specifications. They do not represent
                  live drones or telemetry.
                </p>
              ) : null}
              {pageState.status === "loading" ? (
                <p role="status" className="rounded-xl bg-white p-5 text-sm">
                  Loading records from the backend…
                </p>
              ) : pageState.status === "unavailable" ? (
                <p
                  role="status"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm leading-6 text-amber-950"
                >
                  Data unavailable: {pageState.message}
                </p>
              ) : (
                <RecordTable
                  key={activeView}
                  items={pageState.page.items}
                  total={pageState.page.total}
                  offset={offset}
                  onOffsetChange={setOffset}
                  columnSet={columnsForView}
                />
              )}
            </section>
          ) : expectedRole === "admin" &&
            activeView === "profile" ? (
            <section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-semibold">Authenticated account</h2>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
                <dt className="text-slate-500">Email</dt>
                <dd className="break-all">{user.email}</dd>
                <dt className="text-slate-500">Role</dt>
                <dd>{user.role}</dd>
                <dt className="text-slate-500">Verified</dt>
                <dd>{user.is_verified ? "Yes" : "No"}</dd>
              </dl>
              <p className="mt-5 text-sm text-slate-600">
                Name, preferences and account-management operations are not stored
                or exposed by the current backend.
              </p>
            </section>
          ) : expectedRole === "admin" ? (
            <MissingPanel message={unavailableMessage ?? selectedView.description} />
          ) : activeView === "profile" ? (
            <section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-semibold">Authenticated account</h2>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
                <dt className="text-slate-500">Email</dt>
                <dd className="break-all">{user.email}</dd>
                <dt className="text-slate-500">Role</dt>
                <dd>{user.role}</dd>
                <dt className="text-slate-500">Verified</dt>
                <dd>{user.is_verified ? "Yes" : "No"}</dd>
              </dl>
              <p className="mt-5 text-sm text-slate-600">
                Full name, team/region assignment and profile settings are not
                available in the current user model.
              </p>
            </section>
          ) : (
            <MissingPanel
              message={
                unavailableMessage ??
                "No authorized data endpoint currently supports this view."
              }
            />
          )}
        </main>
      </div>
    </div>
  );
}

function MissingPanel({ message }: { message: string }) {
  return (
    <section
      role="status"
      className="max-w-3xl rounded-2xl border border-amber-300 bg-amber-50 p-6"
    >
      <h2 className="font-semibold text-amber-950">Not available in this backend</h2>
      <p className="mt-3 text-sm leading-6 text-amber-950">{message}</p>
      <p className="mt-3 text-sm leading-6 text-amber-900">
        No substitute records or inferred values are displayed.
      </p>
    </section>
  );
}
