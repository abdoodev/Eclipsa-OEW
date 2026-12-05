"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Flame,
  MapPin,
  Megaphone,
  PieChart,
  Plane,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type { AdminStats, AlertLog, Incident } from "@/types/oew";

const REVIEW_COLORS: Record<string, string> = {
  DETECTED: "#64748b",
  UNDER_VERIFICATION: "#f59e0b",
  CONFIRMED: "#ef4444",
  TEAM_ASSIGNED: "#ea580c",
  EN_ROUTE: "#f97316",
  ON_SCENE: "#0ea5e9",
  CONTAINED: "#10b981",
  FALSE_ALARM: "#94a3b8",
};

export default function AdminDashboardPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [alerts, setAlerts] = useState<AlertLog[]>([]);
  const [hoveredDateIdx, setHoveredDateIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    try {
      const [s, inc, al] = await Promise.all([
        oewApi.adminStats(),
        oewApi.incidents(),
        oewApi.alerts(),
      ]);
      setStats(s);
      setIncidents(inc);
      setAlerts(al);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin overview.");
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadData());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized]);

  const detectionsByDate = useMemo(
    () => stats?.detections_by_date ?? [],
    [stats]
  );

  const activeDay =
    hoveredDateIdx !== null && detectionsByDate[hoveredDateIdx]
      ? detectionsByDate[hoveredDateIdx]
      : null;

  // Aggregate real DB incident review / lifecycle statuses for Donut chart
  const incidentStatusSlices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const inc of incidents) {
      const key = (inc.lifecycle_state || inc.status || "DETECTED").toUpperCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries()).map(([status, count]) => ({
      status,
      label: status.replaceAll("_", " "),
      count,
      color: REVIEW_COLORS[status] || "#475569",
    }));
    const total = entries.reduce((acc, s) => acc + s.count, 0);
    return { total, entries };
  }, [incidents]);

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-600 dark:text-slate-400">
        Checking Admin authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Admin Command Overview
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              OEW Operational Dashboard
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Latest ingestion timestamp:{" "}
              {stats?.latest_detection_at
                ? new Date(stats.latest_detection_at).toLocaleString()
                : "Unavailable"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setRefreshing(true); void loadData(); }}
              disabled={refreshing}
              className="flex items-center gap-1.5 rounded-full oew-glass-card px-4 py-2 text-xs font-medium text-slate-800 dark:text-white hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <Link
              href="/admin/map"
              className="flex items-center gap-1.5 rounded-full bg-[#13161f] text-white dark:bg-white dark:text-[#0b0d14] px-4 py-2 text-xs font-semibold hover:opacity-90 shadow-md"
            >
              Open Live Radar Map
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        {/* Top 4 KPI Stat Boxes */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={Flame}
            label="Active / Confirmed Incidents"
            value={`${stats?.active_incidents ?? "—"} / ${stats?.confirmed_incidents ?? "—"}`}
            sub={`${stats?.critical_incidents ?? 0} critical · ${stats?.threatened_zones ?? 0} zones threatened`}
            accent="text-orange-500"
          />
          <StatCard
            icon={AlertTriangle}
            label="Unacknowledged Alerts"
            value={String(stats?.unacknowledged_alerts ?? "—")}
            sub={`${stats?.total_alerts ?? 0} total alerts recorded`}
            accent="text-amber-500"
          />
          <StatCard
            icon={Users}
            label="Teams & Interventions"
            value={`${stats?.available_teams ?? "—"} avail · ${stats?.active_interventions ?? "—"} active`}
            sub={`${stats?.pending_requests ?? 0} pending requests · ${stats?.total_users ?? 0} accounts`}
            accent="text-emerald-600 dark:text-emerald-400"
          />
          <StatCard
            icon={Plane}
            label="Simulated UAV & Warnings"
            value={`${stats?.active_uav_missions ?? "—"} UAV · ${stats?.published_warnings ?? "—"} warnings`}
            sub={`${stats?.pending_field_reports ?? 0} field / ${stats?.pending_citizen_reports ?? 0} citizen reviews`}
            accent="text-slate-700 dark:text-slate-200"
          />
        </div>

        {/* Row 2: Thermal Detections by Date (Bar Diagram) + Recent System Alerts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-[24px] oew-glass-card p-5 flex flex-col justify-between">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <BarChart3 className="h-4 w-4 text-orange-500" />
                  Thermal Detections by Date
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activeDay ? (
                    <span>
                      <strong className="text-slate-900 dark:text-white">{activeDay.date}</strong>:{" "}
                      {activeDay.total.toLocaleString()} total ·{" "}
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        {activeDay.wildfire.toLocaleString()} wildfire candidates
                      </span>{" "}
                      ({activeDay.total > 0 ? Math.round((activeDay.wildfire / activeDay.total) * 100) : 0}%)
                    </span>
                  ) : (
                    <span>
                      All {(stats?.total_detections ?? 0).toLocaleString()} live database detections grouped by acquisition date
                    </span>
                  )}
                </p>
              </div>
              <span className="rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2.5 py-0.5 text-[10px] font-semibold shrink-0">
                {detectionsByDate.length} days
              </span>
            </div>

            {detectionsByDate.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No thermal detections stored in database yet.
              </div>
            ) : (
              (() => {
                const maxVal = Math.max(...detectionsByDate.map((d) => d.total), 1);
                const midVal = Math.round(maxVal / 2);
                return (
                  <div className="space-y-3">
                    <div className="relative flex gap-3 pt-2">
                      {/* Left Y-Axis Scale */}
                      <div className="flex flex-col justify-between h-40 pb-6 text-[10px] font-mono text-slate-500 dark:text-slate-400 text-right min-w-[38px] shrink-0">
                        <span>{maxVal.toLocaleString()}</span>
                        <span>{midVal.toLocaleString()}</span>
                        <span>0</span>
                      </div>

                      {/* Plot Area + Horizontal Grid Lines */}
                      <div className="relative flex-1 min-w-0">
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-[136px] flex flex-col justify-between">
                          <div className="border-t border-dashed border-slate-300/60 dark:border-white/10" />
                          <div className="border-t border-dashed border-slate-300/60 dark:border-white/10" />
                          <div className="border-t border-slate-300/80 dark:border-white/15" />
                        </div>

                        <div
                          className="relative z-10 flex items-end justify-between gap-2.5"
                          onMouseLeave={() => setHoveredDateIdx(null)}
                        >
                          {detectionsByDate.map((d, idx) => {
                            const barPct = d.total > 0 ? Math.max(4, Math.round((d.total / maxVal) * 100)) : 0;
                            const wfPct = d.total > 0 ? Math.round((d.wildfire / d.total) * 100) : 0;
                            const isHovered = hoveredDateIdx === idx;
                            return (
                              <div
                                key={d.date}
                                onMouseEnter={() => setHoveredDateIdx(idx)}
                                title={`${d.date}: ${d.total.toLocaleString()} total (${d.wildfire.toLocaleString()} wildfire candidates)`}
                                className="flex-1 min-w-0 flex flex-col items-center cursor-pointer group"
                              >
                                <div className="h-[136px] w-full flex flex-col items-center justify-end gap-1">
                                  <span
                                    className={`text-[10px] font-mono font-semibold leading-none transition-colors ${
                                      isHovered
                                        ? "text-orange-600 dark:text-orange-300"
                                        : "text-slate-700 dark:text-slate-200"
                                    }`}
                                  >
                                    {d.total.toLocaleString()}
                                  </span>
                                  <div className="flex-1 w-full flex items-end justify-center">
                                    <div
                                      className={`w-full max-w-[38px] rounded-t-lg bg-slate-400/45 dark:bg-white/20 overflow-hidden flex flex-col justify-end transition-all duration-200 border border-b-0 border-white/40 dark:border-white/10 ${
                                        isHovered ? "ring-2 ring-orange-400/60 scale-[1.03]" : ""
                                      }`}
                                      style={{ height: `${barPct}%` }}
                                    >
                                      <div
                                        className="w-full bg-gradient-to-t from-orange-600 to-orange-400 dark:from-orange-500 dark:to-amber-400 transition-all"
                                        style={{ height: `${wfPct}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`mt-1.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                                    isHovered
                                      ? "text-slate-900 dark:text-white font-semibold"
                                      : "text-slate-500 dark:text-slate-400"
                                  }`}
                                >
                                  {d.date.slice(5)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-orange-500 inline-block" />
                        Wildfire Candidates ({detectionsByDate.reduce((acc, d) => acc + d.wildfire, 0).toLocaleString()})
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-400/60 dark:bg-white/25 inline-block" />
                        Other Thermal Points ({detectionsByDate.reduce((acc, d) => acc + (d.total - d.wildfire), 0).toLocaleString()})
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </section>

          <section className="rounded-[24px] oew-glass-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <ShieldAlert className="h-4 w-4 text-amber-500" />
                Recent System Alerts ({alerts.length})
              </h2>
              <Link
                href="/admin/map"
                className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline"
              >
                Manage alerts
              </Link>
            </div>
            <div className="space-y-2">
              {alerts.slice(0, 6).map((al) => (
                <div
                  key={al.id}
                  className="rounded-xl oew-glass-sub p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {al.incident_code} · {al.alert_type}
                    </span>
                    <span className="rounded-full bg-slate-900/10 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      {al.severity} · {al.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{al.message}</p>
                </div>
              ))}
              {alerts.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No alerts recorded.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Row 3: Incident Review Status (Donut Chart) + Active & Confirmed Incidents */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-[24px] oew-glass-card p-5 flex flex-col justify-between">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <PieChart className="h-4 w-4 text-slate-800 dark:text-white" />
                  Incident Review Status
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lifecycle distribution across all database incidents
                </p>
              </div>
              <span className="rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2.5 py-0.5 text-[10px] font-semibold">
                {incidentStatusSlices.total} total
              </span>
            </div>

            {incidentStatusSlices.total === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No incidents available in database yet.
              </div>
            ) : (
              (() => {
                const r = 56;
                const c = 2 * Math.PI * r;
                let offsetAcc = 0;
                return (
                  <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
                    <div className="relative w-40 h-40 shrink-0">
                      <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                        <circle
                          cx="80"
                          cy="80"
                          r={r}
                          fill="none"
                          stroke="currentColor"
                          className="text-slate-200 dark:text-white/10"
                          strokeWidth="20"
                        />
                        {incidentStatusSlices.entries.map((slice) => {
                          const segLen = (slice.count / incidentStatusSlices.total) * c;
                          const dashOffset = -offsetAcc;
                          offsetAcc += segLen;
                          return (
                            <circle
                              key={slice.status}
                              cx="80"
                              cy="80"
                              r={r}
                              fill="none"
                              stroke={slice.color}
                              strokeWidth="20"
                              strokeDasharray={`${segLen} ${c - segLen}`}
                              strokeDashoffset={dashOffset}
                            />
                          );
                        })}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-2xl font-bold text-slate-900 dark:text-white">
                          {incidentStatusSlices.total}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Incidents
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 w-full space-y-2 text-xs">
                      {incidentStatusSlices.entries.map((slice) => {
                        const pct = Math.round(
                          (slice.count / incidentStatusSlices.total) * 100
                        );
                        return (
                          <div
                            key={slice.status}
                            className="flex items-center justify-between rounded-xl oew-glass-sub px-3 py-2"
                          >
                            <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: slice.color }}
                              />
                              {slice.label}
                            </span>
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                              {slice.count} ({pct}%)
                            </span>
                          </div>
                        );
                      })}
                      <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Pending reviews: {stats?.pending_field_reports ?? 0} field ·{" "}
                        {stats?.pending_citizen_reports ?? 0} citizen sightings
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </section>

          <section className="rounded-[24px] oew-glass-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-orange-500" />
                Active & Confirmed Incidents ({incidents.length})
              </h2>
              <Link
                href="/admin/map"
                className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline"
              >
                View on map
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 dark:border-white/10 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Review</th>
                    <th className="py-2">Max FRP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {incidents.slice(0, 8).map((inc) => (
                    <tr key={inc.id} className="text-slate-800 dark:text-slate-100">
                      <td className="py-2 pr-3 font-mono text-[11px] font-semibold">
                        {inc.incident_code}
                      </td>
                      <td className="py-2 pr-3">{inc.name}</td>
                      <td className="py-2 pr-3">
                        <span className="rounded-full bg-slate-900/10 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                          {inc.severity}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">
                        {inc.lifecycle_state || inc.boundary_status}
                      </td>
                      <td className="py-2 font-mono">{inc.max_frp_mw.toFixed(1)} MW</td>
                    </tr>
                  ))}
                  {incidents.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        No incidents stored in database.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* End of Page: Quick Navigation Boxes (moved below per request) */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <QuickLink
            href="/admin/interventions"
            title="Interventions & Reviews"
            desc="Assign teams, approve voluntary requests, and review field/citizen reports."
            badge={
              (stats?.pending_requests ?? 0) +
              (stats?.pending_field_reports ?? 0) +
              (stats?.pending_citizen_reports ?? 0)
            }
          />
          <QuickLink
            href="/admin/warnings"
            title="Public Warnings"
            desc="Create, publish, or withdraw official citizen danger advisories."
            badge={stats?.published_warnings ?? 0}
          />
          <QuickLink
            href="/admin/users"
            title="Accounts & Team Access"
            desc="Provision Emergency Team accounts, set team leaders, or suspend access."
          />
          <QuickLink
            href="/admin/logs"
            title="Audit Trail"
            desc="Inspect immutable role, dispatch, warning, and review audit logs."
          />
        </div>

        <div className="flex items-center gap-2 rounded-2xl oew-glass-card px-4 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
          <Activity className="h-3.5 w-3.5 text-slate-700 dark:text-slate-300" />
          Thermal detections cataloged: {stats?.total_detections ?? 0}. Citizens see only
          Admin-published warnings; UAV telemetry remains strictly isolated to Admin routes.
          <Megaphone className="ml-auto h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
        </div>
      </div>
    </AppShell>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="rounded-[24px] oew-glass-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{value}</div>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}

function QuickLink({
  href,
  title,
  desc,
  badge,
}: {
  href: string;
  title: string;
  desc: string;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className="group rounded-[24px] oew-glass-card p-4 transition hover:-translate-y-0.5 hover:border-slate-400/60 dark:hover:border-white/30"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:underline">
          {title}
        </span>
        {typeof badge === "number" && badge > 0 && (
          <span className="rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px] font-semibold">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{desc}</p>
    </Link>
  );
}
