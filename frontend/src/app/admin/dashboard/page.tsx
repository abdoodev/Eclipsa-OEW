"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Flame,
  MapPin,
  Megaphone,
  Plane,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type { AdminStats, AlertLog, Incident } from "@/types/oew";

export default function AdminDashboardPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [alerts, setAlerts] = useState<AlertLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [s, inc, al] = await Promise.all([
        oewApi.adminStats(),
        oewApi.incidents(),
        oewApi.alerts(),
      ]);
      setStats(s);
      setIncidents(inc);
      setAlerts(al);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin overview.");
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (authorized) {
      void loadData();
    }
  }, [authorized]);

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Admin authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              Admin Command Overview
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">OEW Operational Dashboard</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest ingestion timestamp:{" "}
              {stats?.latest_detection_at
                ? new Date(stats.latest_detection_at).toLocaleString()
                : "Unavailable"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={refreshing}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <Link
              href="/admin/map"
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90"
            >
              Open Live Radar Map
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={Flame}
            label="Active / Confirmed Incidents"
            value={`${stats?.active_incidents ?? "—"} / ${stats?.confirmed_incidents ?? "—"}`}
            sub={`${stats?.critical_incidents ?? 0} critical · ${stats?.threatened_zones ?? 0} zones threatened`}
            accent="text-orange-400"
          />
          <StatCard
            icon={AlertTriangle}
            label="Unacknowledged Alerts"
            value={String(stats?.unacknowledged_alerts ?? "—")}
            sub={`${stats?.total_alerts ?? 0} total alerts recorded`}
            accent="text-amber-400"
          />
          <StatCard
            icon={Users}
            label="Teams & Interventions"
            value={`${stats?.available_teams ?? "—"} avail · ${stats?.active_interventions ?? "—"} active`}
            sub={`${stats?.pending_requests ?? 0} pending requests · ${stats?.total_users ?? 0} accounts`}
            accent="text-emerald-400"
          />
          <StatCard
            icon={Plane}
            label="Simulated UAV & Warnings"
            value={`${stats?.active_uav_missions ?? "—"} UAV · ${stats?.published_warnings ?? "—"} warnings`}
            sub={`${stats?.pending_field_reports ?? 0} field / ${stats?.pending_citizen_reports ?? 0} citizen reviews`}
            accent="text-cyan-400"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-orange-400" />
                Active & Confirmed Incidents ({incidents.length})
              </h2>
              <Link href="/admin/map" className="text-xs text-sky-600 dark:text-sky-400 hover:underline">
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
                    <th className="py-2 pr-3">Boundary</th>
                    <th className="py-2">Max FRP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {incidents.slice(0, 8).map((inc) => (
                    <tr key={inc.id} className="text-slate-800 dark:text-slate-100">
                      <td className="py-2 pr-3 font-mono text-[11px] text-sky-700 dark:text-sky-300">
                        {inc.incident_code}
                      </td>
                      <td className="py-2 pr-3">{inc.name}</td>
                      <td className="py-2 pr-3">
                        <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
                          {inc.severity}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{inc.boundary_status}</td>
                      <td className="py-2 font-mono">{inc.max_frp_mw.toFixed(1)} MW</td>
                    </tr>
                  ))}
                  {incidents.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                        No incidents stored in database.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Recent System Alerts ({alerts.length})
              </h2>
              <Link href="/admin/map" className="text-xs text-sky-600 dark:text-sky-400 hover:underline">
                Manage alerts
              </Link>
            </div>
            <div className="space-y-2">
              {alerts.slice(0, 6).map((al) => (
                <div
                  key={al.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {al.incident_code} · {al.alert_type}
                    </span>
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                      {al.severity} · {al.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{al.message}</p>
                </div>
              ))}
              {alerts.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">No alerts recorded.</p>
              )}
            </div>
          </section>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 dark:border-white/10 oew-glass-card px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
          <Activity className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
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
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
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
      className="group rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 transition hover:border-cyan-500/40 hover:bg-slate-900"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-cyan-300">
          {title}
        </span>
        {typeof badge === "number" && badge > 0 && (
          <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{desc}</p>
    </Link>
  );
}
