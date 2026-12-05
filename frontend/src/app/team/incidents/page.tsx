"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Flame, RefreshCw, Search } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type { TeamIncidentItem } from "@/types/oew";

type IncidentTab = "ALL" | "ONGOING" | "CONTAINED" | "RESOLVED" | "HISTORICAL";

export default function TeamMyIncidentsPage() {
  const { loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const [items, setItems] = useState<TeamIncidentItem[]>([]);
  const [tab, setTab] = useState<IncidentTab>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setItems(await oewApi.teamIncidents());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team incidents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadData());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized, loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((inc) => {
      const ivDone =
        inc.intervention_status === "COMPLETED" || inc.intervention_status === "CANCELLED";
      const incContained = inc.lifecycle_state === "CONTAINED";
      const incResolved = inc.status === "CLOSED" || inc.lifecycle_state === "CLOSED";
      const incHistorical = inc.status === "FALSE_ALARM" || inc.lifecycle_state === "FALSE_ALARM" || incResolved;

      if (tab === "ONGOING" && (incContained || incResolved || incHistorical || ivDone))
        return false;
      if (tab === "CONTAINED" && !incContained) return false;
      if (tab === "RESOLVED" && !incResolved && !ivDone) return false;
      if (tab === "HISTORICAL" && !incHistorical && !ivDone) return false;

      if (!q) return true;
      return (
        inc.incident_code.toLowerCase().includes(q) ||
        inc.name.toLowerCase().includes(q) ||
        inc.region.toLowerCase().includes(q)
      );
    });
  }, [items, tab, search]);

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Team Assignment Registry
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Incidents</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Wildfire incidents specifically assigned to or associated with your Emergency Rescue
              Team.
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setLoading(true); void loadData(); }}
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

        <section className="oew-glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["ALL", "All Assigned"],
                  ["ONGOING", "Ongoing"],
                  ["CONTAINED", "Contained"],
                  ["RESOLVED", "Resolved"],
                  ["HISTORICAL", "Historical"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    tab === key
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                      : "oew-glass-sub text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, or region…"
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 pl-8 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-white/10 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3">Incident ID</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Region</th>
                  <th className="py-2.5 px-3">Severity</th>
                  <th className="py-2.5 px-3">Classification</th>
                  <th className="py-2.5 px-3">Incident Status</th>
                  <th className="py-2.5 px-3">Intervention Status</th>
                  <th className="py-2.5 px-3">Assigned</th>
                  <th className="py-2.5 px-3">Latest Update</th>
                  <th className="py-2.5 pl-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                {filtered.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-orange-500" />
                        {inc.incident_code}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-100">
                      {inc.name}
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{inc.region}</td>
                    <td className="py-3 px-3">
                      <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:text-orange-300">
                        {inc.severity}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                      {inc.classification.replaceAll("_", " ")}
                    </td>
                    <td className="py-3 px-3 font-medium">{inc.lifecycle_state}</td>
                    <td className="py-3 px-3 font-medium text-emerald-700 dark:text-emerald-300">
                      {inc.intervention_status || "ASSIGNED"}
                    </td>
                    <td className="py-3 px-3 text-slate-500 dark:text-slate-400">
                      {inc.assigned_at ? new Date(inc.assigned_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="py-3 px-3 text-slate-500 dark:text-slate-400">
                      {inc.intervention_updated_at
                        ? new Date(inc.intervention_updated_at).toLocaleString()
                        : new Date(inc.last_seen).toLocaleString()}
                    </td>
                    <td className="py-3 pl-3">
                      <Link
                        href={`/team/incidents/${inc.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Details <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      {loading
                        ? "Loading assigned incidents…"
                        : "No assigned incidents match your current filter. Ask Admin Dispatch to assign your team or submit a coordination request from the dashboard."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
