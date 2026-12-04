"use client";

import { FormEvent, useEffect, useState } from "react";
import { Megaphone, RefreshCw, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type { Incident, PublicWarningItem } from "@/types/oew";

export default function AdminWarningsPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [warnings, setWarnings] = useState<PublicWarningItem[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const [incidentId, setIncidentId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [areaSummary, setAreaSummary] = useState("");
  const [severity, setSeverity] = useState("HIGH");
  const [publicMessage, setPublicMessage] = useState("");
  const [safetyInstructions, setSafetyInstructions] = useState(
    "Avoid forested ridges and smoke plumes. Follow local civil protection evacuation instructions."
  );

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [ws, incs] = await Promise.all([oewApi.adminWarnings(), oewApi.incidents()]);
      setWarnings(ws);
      setIncidents(incs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load warnings.");
    }
  };

  useEffect(() => {
    if (authorized) {
      void loadAll();
    }
  }, [authorized]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await oewApi.adminCreateWarning({
        incident_id: incidentId ? Number(incidentId) : null,
        title,
        area_summary: areaSummary,
        severity,
        public_message: publicMessage,
        safety_instructions: safetyInstructions,
      });
      setTitle("");
      setAreaSummary("");
      setPublicMessage("");
      setFeedback("Public warning draft created. Publish it when ready for citizens.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create warning draft.");
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.adminPublishWarning(id);
      setFeedback("Public warning published to Citizen portal.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (id: number) => {
    setBusy(true);
    try {
      await oewApi.adminWithdrawWarning(id);
      setFeedback("Public warning withdrawn from Citizen portal.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Withdraw failed.");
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
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              Citizen Communication
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Public Safety Warnings</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Citizens only see warnings in status PUBLISHED along with generalized danger zones.
            </p>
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

        {feedback && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Megaphone className="h-4 w-4 text-amber-400" />
              Draft Public Warning
            </h2>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Link Incident (generates danger polygon)
              </label>
              <select
                value={incidentId}
                onChange={(e) => setIncidentId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="">No specific incident polygon</option>
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.incident_code} — {inc.name} ({inc.severity})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Forest Fire Advisory — Kabylie Ridge"
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Area Summary</label>
                <input
                  type="text"
                  required
                  value={areaSummary}
                  onChange={(e) => setAreaSummary(e.target.value)}
                  placeholder="Tizi Ouzou Uplands"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="MODERATE">MODERATE</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Public Message</label>
              <textarea
                rows={3}
                required
                value={publicMessage}
                onChange={(e) => setPublicMessage(e.target.value)}
                placeholder="Active wildfire risk detected near mountain access roads..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Safety Instructions</label>
              <textarea
                rows={2}
                required
                value={safetyInstructions}
                onChange={(e) => setSafetyInstructions(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
            >
              Create Draft Warning
            </button>
          </form>

          <section className="lg:col-span-2 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldAlert className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              All Warnings ({warnings.length})
            </h2>
            {warnings.map((w) => (
              <div
                key={w.id}
                className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{w.title}</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Area: {w.area_summary} · Severity: {w.severity} · Danger zone:{" "}
                      {w.danger_geometry ? "Included" : "Text advisory only"}
                    </p>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      w.status === "PUBLISHED"
                        ? "bg-red-500/20 text-red-700 dark:text-red-300"
                        : w.status === "DRAFT"
                          ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                          : "bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {w.status}
                  </span>
                </div>
                <p className="text-slate-800 dark:text-slate-100">{w.public_message}</p>
                <p className="text-slate-500 dark:text-slate-400">Guidance: {w.safety_instructions}</p>
                <div className="flex gap-2 pt-1">
                  {w.status !== "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePublish(w.id)}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      Publish to Citizens
                    </button>
                  )}
                  {w.status === "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleWithdraw(w.id)}
                      className="rounded border border-slate-300 dark:border-white/20 px-3 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
                    >
                      Withdraw Warning
                    </button>
                  )}
                </div>
              </div>
            ))}
            {warnings.length === 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No public warnings created yet.
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
