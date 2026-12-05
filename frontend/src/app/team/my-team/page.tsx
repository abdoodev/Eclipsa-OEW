"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Shield, Users } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import { SimpleMetricBarChart } from "@/components/team/TeamCharts";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";
import type {
  TeamAnalyticsData,
  TeamHistoryData,
  TeamMemberItem,
  TeamOverview,
} from "@/types/oew";

const AVAILABILITY_OPTIONS = ["AVAILABLE", "STANDBY", "EN_ROUTE", "ON_SCENE", "UNAVAILABLE"];

export default function TeamMyTeamPage() {
  const { user, loading: authLoading, authorized } = useRequireRole(["EMERGENCY_TEAM", "ADMIN"]);
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [history, setHistory] = useState<TeamHistoryData | null>(null);
  const [analytics, setAnalytics] = useState<TeamAnalyticsData | null>(null);

  const [memberSearch, setMemberSearch] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, mems, hist, an] = await Promise.all([
        oewApi.teamOverview(),
        oewApi.teamMembers(),
        oewApi.teamHistory(),
        oewApi.teamAnalytics(),
      ]);
      setOverview(ov);
      setMembers(mems);
      setHistory(hist);
      setAnalytics(an);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team details.");
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
  }, [authorized, loadAll]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        String(m.id).includes(q)
    );
  }, [members, memberSearch]);

  const isLeader = Boolean(overview?.is_leader) || user?.role === "ADMIN";

  const handleAvailability = async (next: string) => {
    setBusy(true);
    setError(null);
    try {
      await oewApi.updateTeamAvailability(next);
      setFeedback(`Updated team availability to ${next}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed updating availability.");
    } finally {
      setBusy(false);
    }
  };

  const handleReviewReport = async (
    reportId: number,
    review_status: "UNDER_REVIEW" | "REVIEWED" | "REVISION_REQUESTED"
  ) => {
    setBusy(true);
    setError(null);
    try {
      await oewApi.updateFieldReport(reportId, {
        review_status,
        admin_feedback: reviewFeedback[reportId] || undefined,
      });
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
              Unit Roster &amp; Analytics
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {overview ? `${overview.team_code} — ${overview.team_name}` : "My Team"}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {isLeader && overview && (
              <GlassSelect
                variant="pill"
                value={overview.availability_status}
                disabled={busy}
                onChange={(val) => void handleAvailability(val)}
                aria-label="Update team availability"
                options={AVAILABILITY_OPTIONS.map((opt) => ({
                  value: opt,
                  label: `Availability: ${opt}`,
                }))}
              />
            )}
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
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

        {/* 7.1 Team Overview */}
        {overview && (
          <section className="oew-glass-card rounded-2xl p-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {[
              ["Organization", overview.organization],
              ["Team ID / Code", `#${overview.team_id} (${overview.team_code})`],
              ["Assigned Region", overview.region],
              ["Team Leader", overview.leader_name || "No leader assigned"],
              ["Registered Members", `${overview.total_members}`],
              ["Administrative Status", overview.administrative_status],
              ["Reported Availability", overview.availability_status],
              [
                "Latest Update",
                overview.updated_at ? new Date(overview.updated_at).toLocaleString() : "—",
              ],
            ].map(([label, val]) => (
              <div key={String(label)} className="oew-glass-sub rounded-xl p-3">
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">
                  {label}
                </div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-white">{val}</div>
              </div>
            ))}
          </section>
        )}

        {/* 7.2 Team Members */}
        <section className="oew-glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Users className="h-4 w-4 text-sky-500" />
              Team Members ({filteredMembers.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search members…"
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 pl-8 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Professional Contact</th>
                  <th className="py-2 px-3">Position</th>
                  <th className="py-2 px-3">Account Status</th>
                  <th className="py-2 pl-3">Unit Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                {filteredMembers.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 font-mono">#{m.id}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                      {m.full_name}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      {m.email}
                      {m.phone ? ` · ${m.phone}` : ""}
                    </td>
                    <td className="py-2.5 px-3 font-medium">
                      {m.is_leader ? "Team Leader" : "Team Member"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={
                          m.is_active
                            ? "font-semibold text-emerald-600 dark:text-emerald-400"
                            : "font-semibold text-red-600 dark:text-red-400"
                        }
                      >
                        {m.is_active ? "Active" : "Suspended"}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3">{m.availability_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 7.4 Team Analytics */}
        {analytics && (
          <div className="grid gap-6 lg:grid-cols-2">
            <SimpleMetricBarChart
              title="Intervention Activity Over Time"
              subtitle="Recorded intervention history transitions by date"
              items={analytics.interventions_over_time.map((x) => ({
                label: x.date,
                value: x.count,
              }))}
              unit="events"
              colorClass="bg-emerald-500"
              emptyMessage="No intervention history recorded yet."
            />
            <SimpleMetricBarChart
              title="Field Reports Submitted Over Time"
              subtitle="Submissions grouped by date"
              items={analytics.reports_over_time.map((x) => ({
                label: x.date,
                value: x.count,
              }))}
              unit="reports"
              colorClass="bg-sky-500"
              emptyMessage="No team field reports submitted yet."
            />
            <SimpleMetricBarChart
              title="Reports by Review Status"
              subtitle="Current distribution of team field report statuses"
              items={analytics.reports_by_review_status.map((x) => ({
                label: x.status,
                value: x.count,
              }))}
              unit="reports"
              colorClass="bg-amber-500"
              emptyMessage="No field report status data yet."
            />
            <SimpleMetricBarChart
              title="Team Membership Distribution"
              subtitle="Active members vs designated team leadership"
              items={[
                { label: "Team Leaders", value: analytics.membership_distribution.leaders },
                { label: "Regular Members", value: analytics.membership_distribution.members },
                { label: "Active Accounts", value: analytics.membership_distribution.active },
              ]}
              unit="users"
              colorClass="bg-orange-500"
            />
          </div>
        )}

        {/* 7.3 Team History & 7.5 Leader Report Review */}
        {history && (
          <div className="grid gap-6 lg:grid-cols-2 text-xs">
            <section className="oew-glass-card rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-emerald-500" />
                Team Intervention &amp; Admin History
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto oew-no-scrollbar">
                {history.intervention_records.map((iv) => (
                  <div key={`iv-${iv.id}`} className="oew-glass-sub rounded-xl p-3 space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>
                        Intervention #{iv.intervention_id}: {iv.previous_status || "NEW"} →{" "}
                        {iv.new_status}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(iv.created_at).toLocaleString()}
                      </span>
                    </div>
                    {iv.comment && <p>{iv.comment}</p>}
                  </div>
                ))}
                {history.administrative_updates.map((au) => (
                  <div key={`au-${au.id}`} className="oew-glass-sub rounded-xl p-3 space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>{au.action}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(au.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-500">By {au.user_email}</p>
                  </div>
                ))}
                {history.intervention_records.length === 0 &&
                  history.administrative_updates.length === 0 && (
                    <p className="text-slate-500 dark:text-slate-400">
                      No historical team records logged yet.
                    </p>
                  )}
              </div>
            </section>

            <section className="oew-glass-card rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Team Reports ({history.reports.length})
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto oew-no-scrollbar">
                {history.reports.map((r) => (
                  <div key={r.id} className="oew-glass-sub rounded-xl p-3 space-y-2">
                    <div className="flex justify-between font-semibold">
                      <span>
                        #{r.id} · {r.title || r.category} ({r.incident_code})
                      </span>
                      <span className="rounded bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-2 py-0.5 text-[10px]">
                        {r.review_status}
                      </span>
                    </div>
                    <p>{r.description}</p>
                    {isLeader && r.review_status !== "DRAFT" && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-white/10">
                        <input
                          type="text"
                          value={reviewFeedback[r.id] ?? ""}
                          onChange={(e) =>
                            setReviewFeedback((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder="Leader review feedback note…"
                          className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 px-2.5 py-1 text-[11px]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewReport(r.id, "UNDER_REVIEW")}
                            className="rounded border border-slate-300 dark:border-white/15 px-2 py-0.5 text-[10px] font-semibold"
                          >
                            Mark Under Review
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewReport(r.id, "REVIEWED")}
                            className="rounded bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-semibold"
                          >
                            Approve / Reviewed
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewReport(r.id, "REVISION_REQUESTED")}
                            className="rounded bg-amber-600 text-white px-2 py-0.5 text-[10px] font-semibold"
                          >
                            Request Revision
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {history.reports.length === 0 && (
                  <p className="text-slate-500 dark:text-slate-400">
                    No field reports submitted by this team yet.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
