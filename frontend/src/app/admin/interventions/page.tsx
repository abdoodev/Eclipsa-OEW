"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  FileText,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type {
  AdminCitizenReportItem,
  EmergencyTeam,
  FieldReportItem,
  Incident,
  InterventionItem,
  InterventionRequestItem,
} from "@/types/oew";

export default function AdminInterventionsPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [interventions, setInterventions] = useState<InterventionItem[]>([]);
  const [requests, setRequests] = useState<InterventionRequestItem[]>([]);
  const [fieldReports, setFieldReports] = useState<FieldReportItem[]>([]);
  const [citizenReports, setCitizenReports] = useState<AdminCitizenReportItem[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [teams, setTeams] = useState<EmergencyTeam[]>([]);

  const [incidentId, setIncidentId] = useState<string>("");
  const [teamId, setTeamId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [intv, reqs, fReps, cReps, incs, tms] = await Promise.all([
        oewApi.interventions(),
        oewApi.interventionRequests(),
        oewApi.adminFieldReports(),
        oewApi.adminCitizenReports(),
        oewApi.incidents(),
        oewApi.teams(),
      ]);
      setInterventions(intv);
      setRequests(reqs);
      setFieldReports(fReps);
      setCitizenReports(cReps);
      setIncidents(incs);
      setTeams(tms);
      if (!incidentId && incs.length > 0) setIncidentId(String(incs[0].id));
      if (!teamId && tms.length > 0) setTeamId(String(tms[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load interventions data.");
    }
  };

  useEffect(() => {
    if (authorized) {
      void loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!incidentId || !teamId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await oewApi.createIntervention(Number(incidentId), Number(teamId), notes || undefined);
      setNotes("");
      setMessage("Team assigned to incident successfully.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assignment failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleApproveRequest = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.approveInterventionRequest(id, "Approved by Admin Dispatch");
      setMessage("Voluntary participation request approved and intervention assigned.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRejectRequest = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.rejectInterventionRequest(id, "Rejected by Admin Dispatch");
      setMessage("Request rejected.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rejection failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleReviewField = async (id: number, status: "ACCEPTED" | "REJECTED") => {
    setBusy(true);
    try {
      await oewApi.adminReviewFieldReport(id, {
        review_status: status,
        admin_feedback: status === "ACCEPTED" ? "Verified by Admin command" : "Declined",
      });
      setMessage(`Field report marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review field report.");
    } finally {
      setBusy(false);
    }
  };

  const handleReviewCitizen = async (
    id: number,
    status: "VERIFIED" | "DISMISSED",
    linkedIncidentId?: number | null
  ) => {
    setBusy(true);
    try {
      await oewApi.adminReviewCitizenReport(id, {
        review_status: status,
        admin_feedback:
          status === "VERIFIED"
            ? "Verified against thermal incident monitoring"
            : "No corroborated fire threat found",
        incident_id: linkedIncidentId ?? undefined,
      });
      setMessage(`Citizen sighting marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review citizen report.");
    } finally {
      setBusy(false);
    }
  };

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
              Dispatch & Verification
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Interventions, Requests & Field Reports
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {message && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleAssign}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Send className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Assign Emergency Team
            </h2>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Incident</label>
              <select
                value={incidentId}
                onChange={(e) => setIncidentId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.incident_code} — {inc.name} ({inc.severity})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Emergency Team</label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.team_code} — {t.name} ({t.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Dispatch Instructions</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Access road, containment focus, or sector guidance…"
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !incidentId || !teamId}
              className="w-full rounded-lg bg-slate-900 dark:bg-white px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              Create Intervention
            </button>
          </form>

          <section className="lg:col-span-2 rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Users className="h-4 w-4 text-emerald-400" />
              Active & Historical Interventions ({interventions.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 dark:border-white/10 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Incident</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {interventions.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3">
                        <span className="font-mono text-sky-700 dark:text-sky-300">{item.incident_code}</span>{" "}
                        <span className="text-slate-500 dark:text-slate-400">({item.incident_severity})</span>
                      </td>
                      <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">
                        {item.team_code} · {item.team_name}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2 text-slate-500 dark:text-slate-400">{item.notes ?? "—"}</td>
                    </tr>
                  ))}
                  {interventions.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                        No interventions assigned yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ClipboardList className="h-4 w-4 text-amber-400" />
            Voluntary Team Participation Requests ({requests.length})
          </h2>
          <div className="space-y-2">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {req.team_code} ({req.team_name}) → {req.incident_code}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Requested by {req.requested_by_email ?? "team"} · Status:{" "}
                    <span className="font-semibold text-amber-700 dark:text-amber-300">{req.status}</span>
                    {req.message ? ` · "${req.message}"` : ""}
                  </p>
                </div>
                {req.status === "PENDING" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApproveRequest(req.id)}
                      className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve & Assign
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRejectRequest(req.id)}
                      className="flex items-center gap-1 rounded border border-red-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
            {requests.length === 0 && (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No team intervention requests submitted yet.
              </p>
            )}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Team Field Observation Reports ({fieldReports.length})
            </h2>
            <div className="space-y-2.5">
              {fieldReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {rep.team_code ?? "Team"} · {rep.category} ({rep.incident_code ?? `#${rep.incident_id}`})
                    </span>
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      {rep.review_status}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{rep.description}</p>
                  {rep.notes && <p className="text-slate-500 dark:text-slate-400">Notes: {rep.notes}</p>}
                  {rep.review_status === "PENDING_REVIEW" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewField(rep.id, "ACCEPTED")}
                        className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewField(rep.id, "REJECTED")}
                        className="rounded border border-red-500/40 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {fieldReports.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">No field reports yet.</p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <FileText className="h-4 w-4 text-orange-400" />
              Citizen Sighting Reports ({citizenReports.length})
            </h2>
            <div className="space-y-2.5">
              {citizenReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {rep.category} · {rep.user_email ?? "Citizen"}
                    </span>
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      {rep.review_status}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{rep.note ?? "No note provided."}</p>
                  {rep.reporter_lat != null && rep.reporter_lon != null && (
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Location: {rep.reporter_lat.toFixed(4)}, {rep.reporter_lon.toFixed(4)}
                    </p>
                  )}
                  {rep.review_status === "PENDING_REVIEW" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleReviewCitizen(
                            rep.id,
                            "VERIFIED",
                            incidents[0]?.id ?? null
                          )
                        }
                        className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                      >
                        Verify Sighting
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewCitizen(rep.id, "DISMISSED")}
                        className="rounded border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {citizenReports.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">No citizen reports yet.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
