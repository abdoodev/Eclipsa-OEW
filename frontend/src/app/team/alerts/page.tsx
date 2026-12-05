"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bell, Check, CheckCheck, ExternalLink, RefreshCw, Search } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type { AlertLog, Incident, NotificationItem, TeamDroneAlertItem } from "@/types/oew";

function TeamAlertsInner() {
  const { loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("category") || "ALL";

  const [alerts, setAlerts] = useState<AlertLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [droneAlerts, setDroneAlerts] = useState<TeamDroneAlertItem[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState(initialCat);
  const [incidentFilter, setIncidentFilter] = useState("ALL");
  const [readFilter, setReadFilter] = useState<"ALL" | "UNREAD" | "READ">("ALL");
  const [ackFilter, setAckFilter] = useState<"ALL" | "UNACK" | "ACK">("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [selectedDetail, setSelectedDetail] = useState<{
    kind: "NOTIFICATION" | "ALERT";
    id: number;
    title: string;
    message: string;
    severity: string;
    category: string;
    incident_id: number | null;
    created_at: string;
    is_read?: boolean;
    acknowledged?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [alr, notifs, dAl, incs] = await Promise.all([
        oewApi.alerts(200),
        oewApi.notifications(),
        oewApi.teamDroneAlerts(),
        oewApi.incidents(),
      ]);
      setAlerts(alr.filter((a) => a.status === "SENT"));
      setNotifications(notifs);
      setDroneAlerts(dAl);
      setIncidents(incs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alerts & notifications.");
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized, loadAll]);

  const combinedFeed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const droneById = new Map(droneAlerts.map((d) => [d.id, d]));

    const items = [
      ...notifications.map((n) => ({
        uid: `notif-${n.id}`,
        kind: "NOTIFICATION" as const,
        id: n.id,
        title: n.title,
        message: n.message,
        severity: n.severity,
        category: n.category,
        source: "Platform Notification",
        incident_id: n.incident_id,
        created_at: n.created_at,
        is_read: n.is_read,
        acknowledged: undefined as boolean | undefined,
      })),
      ...alerts.map((a) => {
        const sanitizedDrone = a.alert_type === "UAV_DISPATCH" ? droneById.get(a.id) : undefined;
        return {
          uid: `alert-${a.id}`,
          kind: "ALERT" as const,
          id: a.id,
          title: `${a.alert_type.replaceAll("_", " ")} · ${a.incident_code}`,
          message:
            a.alert_type === "UAV_DISPATCH"
              ? sanitizedDrone?.advisory_summary ||
                sanitizedDrone?.message ||
                `Sanitized simulated reconnaissance advisory for ${a.incident_code}.`
              : a.message,
          severity: a.severity,
          category: a.alert_type,
          source: a.alert_type === "UAV_DISPATCH" ? "Sanitized UAV Recon" : "Hazard Alert Engine",
          incident_id: a.incident_id,
          created_at: a.created_at,
          is_read: undefined as boolean | undefined,
          acknowledged: a.acknowledged,
        };
      }),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

    return items.filter((item) => {
      if (severityFilter !== "ALL" && item.severity !== severityFilter) return false;
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
      if (incidentFilter !== "ALL" && String(item.incident_id) !== incidentFilter) return false;
      if (readFilter === "UNREAD" && item.is_read !== false) return false;
      if (readFilter === "READ" && item.is_read !== true) return false;
      if (ackFilter === "UNACK" && item.acknowledged !== false) return false;
      if (ackFilter === "ACK" && item.acknowledged !== true) return false;
      const day = item.created_at.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [
    alerts,
    notifications,
    droneAlerts,
    search,
    severityFilter,
    categoryFilter,
    incidentFilter,
    readFilter,
    ackFilter,
    dateFrom,
    dateTo,
  ]);

  const categories = useMemo(
    () =>
      Array.from(
        new Set([
          ...notifications.map((n) => n.category),
          ...alerts.map((a) => a.alert_type),
        ])
      ).sort(),
    [notifications, alerts]
  );

  const handleMarkRead = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.markNotificationRead(id);
      window.dispatchEvent(new Event("oew:notifications-changed"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark notification read.");
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      const res = await oewApi.markAllNotificationsRead();
      window.dispatchEvent(new Event("oew:notifications-changed"));
      setFeedback(`Marked ${res.marked_read} notification(s) as read (alert acknowledgement unchanged).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark all notifications read.");
    } finally {
      setBusy(false);
    }
  };

  const handleAcknowledge = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.acknowledgeAlert(id);
      setFeedback(`Alert #${id} acknowledged.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to acknowledge alert.");
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Emergency Team authorization…
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const unackCount = alerts.filter((a) => !a.acknowledged).length;
  const criticalCount = alerts.filter((a) => a.severity === "CRITICAL").length;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Operations Notification Center
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Alerts &amp; Notifications
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reading a notification never automatically acknowledges an operational alert.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-3 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Total Alerts", alerts.length],
            ["Unread Notifications", unreadCount],
            ["Unacknowledged Alerts", unackCount],
            ["Critical Alerts", criticalCount],
            ["Reviewed Drone Advisories", droneAlerts.length],
          ].map(([label, val]) => (
            <div key={String(label)} className="oew-glass-card rounded-xl p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {label}
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{val}</div>
            </div>
          ))}
        </div>

        {feedback && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="oew-glass-card rounded-2xl p-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alerts & notifications…"
              className="w-full rounded-lg oew-glass-input pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <GlassSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            aria-label="Filter by category"
            className="w-full"
            options={[
              { value: "ALL", label: "All Categories" },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
          />
          <GlassSelect
            value={severityFilter}
            onChange={setSeverityFilter}
            aria-label="Filter by severity"
            className="w-full"
            options={[
              { value: "ALL", label: "All Severities" },
              ...["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => ({ value: s, label: s })),
            ]}
          />
          <GlassSelect
            value={incidentFilter}
            onChange={setIncidentFilter}
            aria-label="Filter by incident"
            className="w-full"
            options={[
              { value: "ALL", label: "All Incidents" },
              ...incidents.map((inc) => ({
                value: String(inc.id),
                label: `${inc.incident_code} — ${inc.name}`,
              })),
            ]}
          />
          <GlassSelect
            value={readFilter}
            onChange={(val) => setReadFilter(val as "ALL" | "UNREAD" | "READ")}
            aria-label="Filter by read status"
            className="w-full"
            options={[
              { value: "ALL", label: "Read Status: All" },
              { value: "UNREAD", label: "Unread Notifications Only" },
              { value: "READ", label: "Read Notifications Only" },
            ]}
          />
          <GlassSelect
            value={ackFilter}
            onChange={(val) => setAckFilter(val as "ALL" | "UNACK" | "ACK")}
            aria-label="Filter by acknowledgement status"
            className="w-full"
            options={[
              { value: "ALL", label: "Ack Status: All" },
              { value: "UNACK", label: "Unacknowledged Alerts" },
              { value: "ACK", label: "Acknowledged Alerts" },
            ]}
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From date"
            className="rounded-lg oew-glass-input px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To date"
            className="rounded-lg oew-glass-input px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Feed + Detail Inspector */}
        <div className="grid gap-6 lg:grid-cols-3">
          <section className="lg:col-span-2 oew-glass-card rounded-2xl p-4 space-y-2.5 max-h-[620px] overflow-y-auto oew-no-scrollbar">
            {combinedFeed.map((item) => (
              <div
                key={item.uid}
                className="oew-glass-sub rounded-xl p-3.5 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Bell className="h-3.5 w-3.5 text-amber-500" />
                    <span>
                      #{item.id} · {item.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px] font-semibold">
                      {item.severity}
                    </span>
                    <span className="rounded-full border border-slate-300 dark:border-white/15 px-2 py-0.5 text-[10px]">
                      {item.source}
                    </span>
                  </div>
                </div>

                <p className="text-slate-700 dark:text-slate-200">{item.message}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDetail(item)}
                      className="rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 text-[10px] font-semibold hover:bg-slate-200/70 dark:hover:bg-white/10"
                    >
                      Open Details
                    </button>
                    {item.incident_id && (
                      <Link
                        href={`/team/incidents/${item.incident_id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400"
                      >
                        Open Incident <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                    {item.kind === "NOTIFICATION" && !item.is_read && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMarkRead(item.id)}
                        className="rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2.5 py-1 text-[10px] font-semibold"
                      >
                        Mark Read
                      </button>
                    )}
                    {item.kind === "ALERT" && !item.acknowledged && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcknowledge(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-semibold"
                      >
                        <Check className="h-3 w-3" /> Acknowledge
                      </button>
                    )}
                    {item.kind === "ALERT" && item.acknowledged && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Acknowledged
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {combinedFeed.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No alerts or notifications match your active filters.
              </div>
            )}
          </section>

          <aside className="oew-glass-card rounded-2xl p-4 space-y-3 text-xs self-start">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white">
              Notification / Alert Inspector
            </h2>
            {selectedDetail ? (
              <div className="space-y-2.5">
                <div className="font-bold text-slate-900 dark:text-white">
                  {selectedDetail.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ID #{selectedDetail.id} · {selectedDetail.category} · {selectedDetail.severity}
                </div>
                <div className="oew-glass-sub rounded-xl p-3 text-slate-700 dark:text-slate-200">
                  {selectedDetail.message}
                </div>
                <div className="text-[11px] text-slate-500">
                  Recorded: {new Date(selectedDetail.created_at).toLocaleString()}
                </div>
                {selectedDetail.incident_id && (
                  <Link
                    href={`/team/incidents/${selectedDetail.incident_id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-3 py-1.5 text-[11px] font-semibold"
                  >
                    Inspect Incident #{selectedDetail.incident_id}{" "}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">
                Select any alert or notification card to inspect full details and linked actions.
              </p>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}

export default function TeamAlertsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
          Loading Alerts &amp; Notifications…
        </div>
      }
    >
      <TeamAlertsInner />
    </Suspense>
  );
}
