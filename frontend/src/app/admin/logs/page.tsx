"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ScrollText } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type { AuditLogItem } from "@/types/oew";

export default function AdminLogsPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async (filterVal = actionFilter) => {
    setError(null);
    try {
      const data = await oewApi.adminAuditLogs(filterVal || undefined);
      setLogs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs.");
    }
  };

  useEffect(() => {
    if (authorized) {
      void loadLogs("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              Read-Only Security Trail
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">System Audit Logs</h1>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="Filter action (e.g. PUBLIC_WARNING)"
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => void loadLogs(actionFilter)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Filter
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ScrollText className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Recorded Events ({logs.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-white/10 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Actor</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2 pr-3">Result</th>
                  <th className="py-2">State / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">{log.user_email}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-sky-700 dark:text-sky-300">{log.action}</td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">
                      {log.resource_type} {log.resource_id ? `#${log.resource_id}` : ""}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {log.result}
                      </span>
                    </td>
                    <td className="py-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {JSON.stringify(log.new_state ?? log.details ?? {})}
                    </td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500 dark:text-slate-400">
                      No audit events matched the current filter.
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
