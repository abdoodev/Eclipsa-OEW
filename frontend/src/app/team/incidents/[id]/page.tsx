"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  CloudSun,
  Flame,
  Radio,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import {
  MultiLineActivityChart,
  SimpleMetricBarChart,
} from "@/components/team/TeamCharts";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type { TeamIncidentDetail } from "@/types/oew";

type DetailTab =
  | "overview"
  | "thermal"
  | "history"
  | "environment"
  | "zones"
  | "uav"
  | "alerts_reports";

export default function TeamIncidentDetailPage() {
  const params = useParams();
  const incidentId = Number(params?.id);
  const { loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const [detail, setDetail] = useState<TeamIncidentDetail | null>(null);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!Number.isFinite(incidentId)) return;
    try {
      setDetail(await oewApi.teamIncidentDetail(incidentId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load incident details.");
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadDetail());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized, loadDetail]);

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  const ov = detail?.overview;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/team/incidents"
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to My Incidents
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {ov ? `${ov.incident_code} — ${ov.name}` : `Incident #${incidentId}`}
            </h1>
            {ov && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {ov.region} · {ov.centroid_lat.toFixed(4)}°N, {ov.centroid_lon.toFixed(4)}°E ·
                Boundary status: {ov.boundary_status.toUpperCase()} (estimated operational footprint,
                not confirmed burned area)
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => { setLoading(true); void loadDetail(); }}
            className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Section Sub-Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["overview", "5.1 Overview"],
              ["thermal", "5.2 Thermal Analysis"],
              ["history", "5.3 Historical Trace"],
              ["environment", "5.4 Environmental Info"],
              ["zones", "5.5 Protected Zones"],
              ["uav", "5.6 UAV Reconnaissance"],
              ["alerts_reports", "5.7 Alerts & Reports"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                tab === id
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                  : "oew-glass-card text-slate-600 dark:text-slate-300 hover:opacity-90"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!detail ? (
          <div className="oew-glass-card rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {loading ? "Loading real incident records from backend…" : "Incident unavailable."}
          </div>
        ) : (
          <>
            {/* 5.1 Overview */}
            {tab === "overview" && ov && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div className="oew-glass-card rounded-xl p-4">
                    <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      Classification
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-white">
                      {ov.classification.replaceAll("_", " ")}
                    </div>
                  </div>
                  <div className="oew-glass-card rounded-xl p-4">
                    <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      Severity &amp; Operational Status
                    </div>
                    <div className="mt-1 font-bold text-orange-600 dark:text-orange-300">
                      {ov.severity} · {ov.lifecycle_state} ({ov.status})
                    </div>
                  </div>
                  <div className="oew-glass-card rounded-xl p-4">
                    <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      Est. Footprint (Not Confirmed Burned Area)
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-white">
                      {ov.area_km2.toFixed(2)} km² ({ov.boundary_status})
                    </div>
                  </div>
                  <div className="oew-glass-card rounded-xl p-4">
                    <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      Max Observed FRP &amp; Detections
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-white">
                      {ov.max_frp_mw.toFixed(1)} MW · {ov.detection_count} points
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 text-xs">
                  <section className="oew-glass-card rounded-2xl p-4 space-y-2">
                    <h2 className="font-semibold text-sm text-slate-900 dark:text-white">
                      Observation &amp; Assignment Summary
                    </h2>
                    <div className="space-y-1 text-slate-600 dark:text-slate-300">
                      <div>First Detection: {new Date(ov.first_seen).toLocaleString()}</div>
                      <div>Latest Detection: {new Date(ov.last_seen).toLocaleString()}</div>
                      <div>Thermal Activity Trend: {ov.thermal_trend}</div>
                      <div>
                        Associated Team:{" "}
                        {ov.assigned_team_code
                          ? `${ov.assigned_team_code} (${ov.assigned_team_name}) · Intervention: ${ov.current_intervention_status}`
                          : "No team currently assigned"}
                      </div>
                    </div>
                  </section>

                  <section className="oew-glass-card rounded-2xl p-4 space-y-2">
                    <h2 className="font-semibold text-sm text-slate-900 dark:text-white">
                      Latest Reviewed Update
                    </h2>
                    {ov.latest_reviewed_update ? (
                      <div className="oew-glass-sub rounded-xl p-3 space-y-1">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          {ov.latest_reviewed_update.category}
                        </div>
                        <div>{ov.latest_reviewed_update.description}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(ov.latest_reviewed_update.created_at).toLocaleString()}
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500 dark:text-slate-400">
                        No reviewed field report updates recorded for this incident yet.
                      </p>
                    )}
                  </section>
                </div>
              </div>
            )}

            {/* 5.2 Thermal Analysis */}
            {tab === "thermal" && (
              <div className="space-y-6">
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Scientific Note: Fire Radiative Power (FRP, in MW) measures radiative heat output
                  per satellite observation pass—not temperature, and cumulative FRP across passes
                  does not equal instantaneous fire power.
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <MultiLineActivityChart
                    title="Observed FRP Over Time (MW)"
                    subtitle="Individual satellite observation FRP values (MW) at comparable acquisition times"
                    yAxisLabel="FRP (MW)"
                    xAxisLabel="Acquisition Time"
                    latestUpdate={ov?.last_seen}
                    series={[
                      {
                        id: "frp",
                        label: "Observed FRP (MW)",
                        points: detail.thermal.frp_observations.map((p) => ({
                          timestamp: p.timestamp.slice(0, 16).replace("T", " "),
                          value: p.frp_mw,
                        })),
                      },
                    ]}
                  />
                  <MultiLineActivityChart
                    title="Thermal Detections Over Time"
                    subtitle="Detection counts grouped by comparable hourly observation windows"
                    yAxisLabel="Detections"
                    xAxisLabel="Hourly Window (UTC)"
                    latestUpdate={ov?.last_seen}
                    series={[
                      {
                        id: "cnt",
                        label: "Detections",
                        points: detail.thermal.detections_over_time.map((w) => ({
                          timestamp: w.window,
                          value: w.count,
                        })),
                      },
                    ]}
                  />
                  <SimpleMetricBarChart
                    title="Detections by Satellite Source"
                    subtitle="Distribution across observing orbital platforms"
                    items={detail.thermal.by_satellite.map((s) => ({
                      label: s.satellite,
                      value: s.count,
                    }))}
                    unit="obs"
                    colorClass="bg-sky-500"
                    latestUpdate={ov?.last_seen}
                  />
                  <SimpleMetricBarChart
                    title="Confidence Distribution"
                    subtitle="Source-reported confidence levels across detections"
                    items={detail.thermal.by_confidence.map((c) => ({
                      label: c.confidence.toUpperCase(),
                      value: c.count,
                    }))}
                    unit="obs"
                    colorClass="bg-emerald-500"
                    latestUpdate={ov?.last_seen}
                  />
                </div>

                <section className="oew-glass-card rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-orange-500" />
                    Satellite Thermal Observations ({detail.thermal.observations.length})
                  </h2>
                  <div className="overflow-x-auto max-h-96 overflow-y-auto oew-no-scrollbar">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Observation ID</th>
                          <th className="py-2 px-3">Satellite / Instrument</th>
                          <th className="py-2 px-3">Timestamp</th>
                          <th className="py-2 px-3">FRP (MW)</th>
                          <th className="py-2 px-3">Confidence</th>
                          <th className="py-2 px-3">Classification</th>
                          <th className="py-2 pl-3">Coordinates</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                        {detail.thermal.observations.slice(0, 150).map((obs) => (
                          <tr key={obs.id}>
                            <td className="py-2 pr-3 font-mono">{obs.detection_id}</td>
                            <td className="py-2 px-3">
                              {obs.satellite || "N/A"} {obs.instrument ? `(${obs.instrument})` : ""}
                            </td>
                            <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                              {new Date(obs.acq_time).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 font-semibold text-orange-600 dark:text-orange-300">
                              {obs.frp_mw !== null ? `${obs.frp_mw.toFixed(1)} MW` : "N/A"}
                            </td>
                            <td className="py-2 px-3">
                              {obs.confidence_level || obs.confidence_raw || "N/A"}
                              {obs.confidence_pct !== null ? ` (${obs.confidence_pct}%)` : ""}
                            </td>
                            <td className="py-2 px-3">{obs.classification || "UNCLASSIFIED"}</td>
                            <td className="py-2 pl-3 font-mono text-[11px]">
                              {obs.latitude.toFixed(4)}, {obs.longitude.toFixed(4)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* 5.3 Historical Trace */}
            {tab === "history" && (
              <div className="space-y-6">
                {detail.historical_trace.snapshots.length > 0 && (
                  <MultiLineActivityChart
                    title="Historical Estimated Footprint Area Over Windows (km²)"
                    subtitle="Estimated cluster area progression across observation windows"
                    yAxisLabel="Est. Area (km²)"
                    xAxisLabel="Window End"
                    latestUpdate={ov?.last_seen}
                    series={[
                      {
                        id: "area",
                        label: "Est. Footprint (km²)",
                        points: detail.historical_trace.snapshots.map((s) => ({
                          timestamp: s.window_end.slice(0, 16).replace("T", " "),
                          value: Number(s.area_km2.toFixed(2)),
                        })),
                      },
                    ]}
                  />
                )}

                <section className="oew-glass-card rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-sky-500" />
                    Chronological Trace ({detail.historical_trace.events.length} records)
                  </h2>
                  <div className="space-y-2">
                    {detail.historical_trace.events.map((ev, idx) => (
                      <div key={idx} className="oew-glass-sub rounded-xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {ev.title}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {new Date(ev.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{ev.detail}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* 5.4 Environmental Information */}
            {tab === "environment" && (
              <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 text-xs">
                  <section className="oew-glass-card rounded-2xl p-4 space-y-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <CloudSun className="h-4 w-4 text-sky-500" />
                      Current Weather Observation
                    </h2>
                    {detail.environmental.current_observation ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Temperature</div>
                          <div className="font-semibold">
                            {detail.environmental.current_observation.temperature_c ?? "Unavailable"} °C
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Relative Humidity</div>
                          <div className="font-semibold">
                            {detail.environmental.current_observation.relative_humidity_pct ??
                              "Unavailable"}
                            {detail.environmental.current_observation.relative_humidity_pct != null
                              ? "%"
                              : ""}
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Wind Speed / Direction</div>
                          <div className="font-semibold">
                            {detail.environmental.current_observation.wind_speed_kmh.toFixed(1)} km/h @{" "}
                            {detail.environmental.current_observation.wind_from_deg.toFixed(0)}°
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Precipitation</div>
                          <div className="font-semibold">
                            {detail.environmental.current_observation.precipitation_mm ??
                              "Unavailable"}
                            {detail.environmental.current_observation.precipitation_mm != null
                              ? " mm"
                              : ""}
                          </div>
                        </div>
                        <div className="col-span-2 text-[10px] text-slate-500">
                          Source: {detail.environmental.current_observation.source} · Observed:{" "}
                          {detail.environmental.current_observation.observed_at}
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500 dark:text-slate-400">
                        Live external weather feed currently unreachable.
                      </p>
                    )}
                  </section>

                  <section className="oew-glass-card rounded-2xl p-4 space-y-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Historical Terrain &amp; Wind Grid Context
                    </h2>
                    {detail.environmental.latest_projection_context ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Grid Wind</div>
                          <div className="font-semibold">
                            {detail.environmental.latest_projection_context.wind_speed_kmh.toFixed(1)}{" "}
                            km/h @{" "}
                            {detail.environmental.latest_projection_context.wind_bearing_deg.toFixed(0)}
                            °
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Terrain Slope</div>
                          <div className="font-semibold">
                            {detail.environmental.latest_projection_context.terrain_slope_deg.toFixed(
                              1
                            )}
                            °
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Fuel Dryness Index</div>
                          <div className="font-semibold">
                            {detail.environmental.latest_projection_context.fuel_dryness_index.toFixed(
                              2
                            )}
                          </div>
                        </div>
                        <div className="oew-glass-sub rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">Land Cover</div>
                          <div className="font-semibold text-slate-500">
                            Not recorded in dataset
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500 dark:text-slate-400">
                        No terrain grid projection available.
                      </p>
                    )}
                  </section>
                </div>

                {detail.environmental.historical_grid.length > 0 && (
                  <MultiLineActivityChart
                    title="Historical Wind Speed (Nearest Grid Station, km/h)"
                    subtitle={`Nearest station ${detail.environmental.historical_grid[0].grid_id} (historical dataset — humidity, precipitation & land cover unavailable in grid)`}
                    yAxisLabel="Wind (km/h)"
                    xAxisLabel="Grid Timestamp"
                    latestUpdate={
                      detail.environmental.historical_grid[
                        detail.environmental.historical_grid.length - 1
                      ].timestamp
                    }
                    series={[
                      {
                        id: "wind",
                        label: "Wind Speed (km/h)",
                        points: detail.environmental.historical_grid.map((g) => ({
                          timestamp: g.timestamp.slice(0, 16).replace("T", " "),
                          value: Number(g.wind_speed_kmh.toFixed(1)),
                        })),
                      },
                    ]}
                  />
                )}
              </div>
            )}

            {/* 5.5 Protected Zones */}
            {tab === "zones" && (
              <section className="oew-glass-card rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                    Protected Zone Assessments ({detail.protected_zones.length})
                  </h2>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ETI &amp; intersections are simplified geometric estimates, not guaranteed impact
                    predictions.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Zone Name</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Priority</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Distance / ETI</th>
                        <th className="py-2 pl-3">Assessed At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {detail.protected_zones.map((z) => (
                        <tr key={z.zone_id}>
                          <td className="py-2.5 pr-3 font-semibold">{z.zone_name}</td>
                          <td className="py-2.5 px-3">{z.zone_type}</td>
                          <td className="py-2.5 px-3">{z.priority}</td>
                          <td className="py-2.5 px-3 font-semibold">{z.assessment_status}</td>
                          <td className="py-2.5 px-3">
                            {z.distance_km.toFixed(1)} km ·{" "}
                            {z.eti_hours !== null ? `ETI ${z.eti_hours.toFixed(2)} h` : "Outside path"}
                          </td>
                          <td className="py-2.5 pl-3 text-slate-500">
                            {new Date(z.computed_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 5.6 UAV Reconnaissance (Sanitized Only) */}
            {tab === "uav" && (
              <section className="oew-glass-card rounded-2xl p-4 space-y-4 text-xs">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Radio className="h-4 w-4 text-amber-500" />
                    Sanitized UAV Reconnaissance Findings
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Authorized high-level simulated reconnaissance summaries only. Depots, flight
                    plans, routes, battery, and telemetry are restricted to Administrators.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {detail.sanitized_uav_recon.simulations.map((s) => (
                    <div key={s.id} className="oew-glass-sub rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span>{s.mission_code}</span>
                        <span className="rounded bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px]">
                          {s.status}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-200">{s.coverage_summary}</div>
                      <div className="text-slate-500 dark:text-slate-400">{s.reviewed_findings}</div>
                      <div className="text-[10px] text-slate-400">
                        {new Date(s.review_timestamp).toLocaleString()} · SIMULATED
                      </div>
                    </div>
                  ))}
                  {detail.sanitized_uav_recon.simulations.length === 0 && (
                    <p className="text-slate-500 dark:text-slate-400">
                      No reviewed simulated reconnaissance records for this incident.
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* 5.7 Related Alerts & Reports */}
            {tab === "alerts_reports" && (
              <div className="grid gap-6 md:grid-cols-2 text-xs">
                <section className="oew-glass-card rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    Related Alerts ({detail.related_alerts.length})
                  </h2>
                  <div className="space-y-2 max-h-96 overflow-y-auto oew-no-scrollbar">
                    {detail.related_alerts.map((a) => (
                      <div key={a.id} className="oew-glass-sub rounded-xl p-3 space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>
                            #{a.id} · {a.alert_type} ({a.severity})
                          </span>
                          <span>{a.acknowledged ? "ACK" : "PENDING"}</span>
                        </div>
                        <p>{a.message}</p>
                        <div className="text-[10px] text-slate-500">
                          {new Date(a.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="oew-glass-card rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Field &amp; Reviewed Citizen Reports ({detail.field_reports.length + detail.reviewed_citizen_reports.length})
                  </h2>
                  <div className="space-y-2 max-h-96 overflow-y-auto oew-no-scrollbar">
                    {detail.field_reports.map((r) => (
                      <div key={`fr-${r.id}`} className="oew-glass-sub rounded-xl p-3 space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>Field Report · {r.category}</span>
                          <span>{r.review_status}</span>
                        </div>
                        <p>{r.description}</p>
                        {r.admin_feedback && (
                          <p className="text-sky-700 dark:text-sky-300">
                            Feedback: {r.admin_feedback}
                          </p>
                        )}
                      </div>
                    ))}
                    {detail.reviewed_citizen_reports.map((c) => (
                      <div key={`cr-${c.id}`} className="oew-glass-sub rounded-xl p-3 space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>Reviewed Citizen Report · {c.category}</span>
                          <span>{c.confirms_fire ? "Confirms Fire" : "Denied"}</span>
                        </div>
                        {c.note && <p>{c.note}</p>}
                      </div>
                    ))}
                    {detail.field_reports.length === 0 &&
                      detail.reviewed_citizen_reports.length === 0 && (
                        <p className="text-slate-500 dark:text-slate-400">
                          No field reports or reviewed citizen reports recorded yet.
                        </p>
                      )}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
