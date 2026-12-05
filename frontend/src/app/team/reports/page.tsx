"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, RefreshCw, Search } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import FieldReportForm from "@/components/team/FieldReportForm";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type {
  FieldReportItem,
  Incident,
  InterventionItem,
  TeamOverview,
} from "@/types/oew";

type ReportsTab = "CREATE" | "MINE" | "TEAM" | "FEEDBACK";
const PAGE_SIZE = 10;

export default function TeamFieldReportsPage() {
  const { user, loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [interventions, setInterventions] = useState<InterventionItem[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [myReports, setMyReports] = useState<FieldReportItem[]>([]);
  const [teamReports, setTeamReports] = useState<FieldReportItem[]>([]);

  const [tab, setTab] = useState<ReportsTab>("CREATE");
  const [editingReport, setEditingReport] = useState<FieldReportItem | null>(null);
  const [selectedReport, setSelectedReport] = useState<FieldReportItem | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [leaderNote, setLeaderNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, intvs, incs, mine, team] = await Promise.all([
        oewApi.teamOverview().catch(() => null),
        oewApi.myInterventions(),
        oewApi.teamIncidents().catch(() => oewApi.incidents()),
        oewApi.myFieldReports(),
        oewApi.teamFieldReports().catch(() => []),
      ]);
      setOverview(ov);
      setInterventions(intvs);
      setIncidents(incs);
      setMyReports(mine);
      setTeamReports(team);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load field reports.");
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized, loadAll]);

  const activeList = useMemo(() => {
    const base =
      tab === "MINE"
        ? myReports
        : tab === "TEAM"
          ? teamReports
          : tab === "FEEDBACK"
            ? teamReports.filter((r) => Boolean(r.admin_feedback) || r.review_status === "REVIEWED")
            : [];
    const q = search.trim().toLowerCase();
    return base.filter((r) => {
      if (statusFilter !== "ALL" && r.review_status !== statusFilter) return false;
      if (categoryFilter !== "ALL" && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        (r.title || "").toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.incident_code || "").toLowerCase().includes(q) ||
        (r.author_email || "").toLowerCase().includes(q)
      );
    });
  }, [tab, myReports, teamReports, search, statusFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(activeList.length / PAGE_SIZE));
  const pagedList = activeList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const isLeader = Boolean(overview?.is_leader) || user?.role === "ADMIN";

  const handleLeaderReview = async (
    reportId: number,
    review_status: "UNDER_REVIEW" | "REVIEWED" | "REVISION_REQUESTED"
  ) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await oewApi.updateFieldReport(reportId, {
        review_status,
        admin_feedback: leaderNote.trim() || undefined,
      });
      setLeaderNote("");
      setSelectedReport(updated);
      setFeedback(`Report #${reportId} updated to ${review_status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review report.");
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

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Field Reporting Workflow
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Field Reports</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {overview
                ? `Author: ${user?.full_name} · Unit: ${overview.team_code} (${overview.team_name})`
                : "Submit, track drafts, and review feedback for team field reports."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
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

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["CREATE", editingReport ? `Edit Report #${editingReport.id}` : "Create Report"],
              ["MINE", `My Reports (${myReports.length})`],
              ["TEAM", `Team Reports (${teamReports.length})`],
              ["FEEDBACK", "Review Feedback"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setPage(1);
                if (key !== "CREATE") setEditingReport(null);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === key
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                  : "oew-glass-card text-slate-600 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "CREATE" ? (
          <div className="max-w-3xl">
            <FieldReportForm
              interventions={interventions}
              incidents={incidents}
              initialReport={editingReport}
              onSuccess={async (msg) => {
                setEditingReport(null);
                setFeedback(msg);
                await loadAll();
              }}
            />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="lg:col-span-2 oew-glass-card rounded-2xl p-5 space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search reports…"
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 pl-8 pr-3 py-2"
                  />
                </div>
                <GlassSelect
                  value={statusFilter}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  aria-label="Filter reports by status"
                  className="w-full"
                  options={[
                    { value: "ALL", label: "All Statuses" },
                    ...["DRAFT", "PENDING", "UNDER_REVIEW", "REVIEWED", "REVISION_REQUESTED"].map(
                      (st) => ({ value: st, label: st })
                    ),
                  ]}
                />
                <GlassSelect
                  value={categoryFilter}
                  onChange={(val) => {
                    setCategoryFilter(val);
                    setPage(1);
                  }}
                  aria-label="Filter reports by category"
                  className="w-full"
                  options={[
                    { value: "ALL", label: "All Categories" },
                    ...[
                      "INCIDENT_UPDATE",
                      "CONTAINMENT_UPDATE",
                      "ENVIRONMENTAL_OBSERVATION",
                      "SPOT_FIRE",
                      "ACCESS_BLOCKED",
                      "SUPPORT_NEEDED",
                      "GENERAL_OBSERVATION",
                    ].map((c) => ({ value: c, label: c })),
                  ]}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 px-3">Title / Category</th>
                      <th className="py-2 px-3">Incident</th>
                      <th className="py-2 px-3">Author</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                    {pagedList.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-mono">#{r.id}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {r.title || r.category}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[200px]">
                            {r.description}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{r.incident_code || r.incident_id}</td>
                        <td className="py-2.5 px-3 text-slate-500">{r.author_email || "—"}</td>
                        <td className="py-2.5 px-3">
                          <span className="rounded bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px] font-semibold">
                            {r.review_status}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedReport(r)}
                            className="rounded border border-slate-300 dark:border-white/15 px-2 py-1 text-[10px] font-semibold"
                          >
                            View
                          </button>
                          {(r.review_status === "DRAFT" ||
                            r.review_status === "PENDING" ||
                            r.review_status === "REVISION_REQUESTED") && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingReport(r);
                                setTab("CREATE");
                              }}
                              className="rounded bg-sky-600 text-white px-2 py-1 text-[10px] font-semibold"
                            >
                              Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {pagedList.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          No reports found in this view.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs">
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded border border-slate-300 dark:border-white/15 px-2.5 py-1 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded border border-slate-300 dark:border-white/15 px-2.5 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Full Report Inspector */}
            <aside className="oew-glass-card rounded-2xl p-4 space-y-3 text-xs self-start">
              <h2 className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-sky-500" />
                Report Detail
              </h2>
              {selectedReport ? (
                <div className="space-y-2.5">
                  <div className="font-bold text-slate-900 dark:text-white">
                    #{selectedReport.id} · {selectedReport.title || selectedReport.category}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Incident {selectedReport.incident_code} · Author:{" "}
                    {selectedReport.author_email || "—"}
                  </div>
                  <div className="oew-glass-sub rounded-xl p-3 space-y-1">
                    <div className="font-semibold">Observation</div>
                    <p>{selectedReport.description}</p>
                    {selectedReport.notes && (
                      <p className="text-slate-500">Notes: {selectedReport.notes}</p>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Observed: {new Date(selectedReport.observed_at).toLocaleString()} · Submitted:{" "}
                    {new Date(selectedReport.created_at).toLocaleString()}
                  </div>
                  {selectedReport.admin_feedback && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-2.5 text-sky-800 dark:text-sky-200">
                      Reviewer feedback: {selectedReport.admin_feedback}
                    </div>
                  )}

                  {isLeader && selectedReport.review_status !== "DRAFT" && (
                    <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      <input
                        type="text"
                        value={leaderNote}
                        onChange={(e) => setLeaderNote(e.target.value)}
                        placeholder="Add leader review feedback…"
                        className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 px-2.5 py-1.5"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleLeaderReview(selectedReport.id, "UNDER_REVIEW")}
                          className="rounded border border-slate-300 dark:border-white/15 px-2 py-1 text-[10px] font-semibold"
                        >
                          Under Review
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleLeaderReview(selectedReport.id, "REVIEWED")}
                          className="rounded bg-emerald-600 text-white px-2 py-1 text-[10px] font-semibold"
                        >
                          Mark Reviewed
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleLeaderReview(selectedReport.id, "REVISION_REQUESTED")
                          }
                          className="rounded bg-amber-600 text-white px-2 py-1 text-[10px] font-semibold"
                        >
                          Revision Requested
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-slate-500 dark:text-slate-400">
                  Click View on any report row to inspect details and reviewer feedback.
                </p>
              )}
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}
