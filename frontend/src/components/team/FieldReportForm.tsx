"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertCircle, FilePlus2 } from "lucide-react";
import GlassSelect from "@/components/shared/GlassSelect";
import { oewApi } from "@/lib/api";
import { enqueueOfflineItem, type OfflineQueueItem } from "@/lib/offlineQueue";
import type { FieldReportItem, Incident, InterventionItem } from "@/types/oew";

const CATEGORIES = [
  { value: "INCIDENT_UPDATE", label: "Incident Update" },
  { value: "CONTAINMENT_UPDATE", label: "Containment Report" },
  { value: "ENVIRONMENTAL_OBSERVATION", label: "Environmental Observation" },
  { value: "SPOT_FIRE", label: "Spot Fire / Wind Shift" },
  { value: "ACCESS_BLOCKED", label: "Road / Access Blocked" },
  { value: "SUPPORT_NEEDED", label: "Additional Support Needed" },
  { value: "GENERAL_OBSERVATION", label: "General Observation" },
];

interface FieldReportFormProps {
  interventions: InterventionItem[];
  incidents: Incident[];
  initialReport?: FieldReportItem | null;
  onSuccess: (message: string) => Promise<void> | void;
  onOfflineQueued?: (queue: OfflineQueueItem[], message: string) => void;
  compact?: boolean;
}

export default function FieldReportForm({
  interventions,
  incidents,
  initialReport = null,
  onSuccess,
  onOfflineQueued,
  compact = false,
}: FieldReportFormProps) {
  const [interventionId, setInterventionId] = useState<string>(
    initialReport?.intervention_id ? String(initialReport.intervention_id) : ""
  );
  const [incidentId, setIncidentId] = useState<string>(
    initialReport?.incident_id ? String(initialReport.incident_id) : ""
  );
  const [title, setTitle] = useState(initialReport?.title ?? "");
  const [category, setCategory] = useState(initialReport?.category ?? "INCIDENT_UPDATE");
  const [description, setDescription] = useState(initialReport?.description ?? "");
  const [observedAt, setObservedAt] = useState(() => {
    const dt = initialReport?.observed_at ? new Date(initialReport.observed_at) : new Date();
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState(initialReport?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!interventionId && interventions.length > 0) {
      setInterventionId(String(interventions[0].id));
      setIncidentId(String(interventions[0].incident_id));
    } else if (!incidentId && incidents.length > 0) {
      setIncidentId(String(incidents[0].id));
    }
  }, [interventions, incidents, interventionId, incidentId]);

  const hasEligibleTarget = interventions.length > 0 || incidents.length > 0;

  const submitForm = async (e: FormEvent, saveAsDraft: boolean) => {
    e.preventDefault();
    if (!hasEligibleTarget) return;
    if (description.trim().length < 3) {
      setError("Observation description must be at least 3 characters.");
      return;
    }

    setBusy(true);
    setError(null);
    const parsedObservedAt = observedAt ? new Date(observedAt).toISOString() : undefined;

    if (!saveAsDraft && typeof navigator !== "undefined" && !navigator.onLine && interventionId) {
      const nextQueue = enqueueOfflineItem({
        kind: "SUBMIT_FIELD_REPORT",
        intervention_id: Number(interventionId),
        category,
        description: description.trim(),
        notes: notes.trim() || undefined,
      });
      setTitle("");
      setDescription("");
      setNotes("");
      onOfflineQueued?.(nextQueue, "Offline mode: field observation queued locally for auto-sync.");
      setBusy(false);
      return;
    }

    try {
      if (initialReport) {
        await oewApi.updateFieldReport(initialReport.id, {
          title: title.trim() || undefined,
          category,
          description: description.trim(),
          notes: notes.trim() || undefined,
          submit: !saveAsDraft,
        });
        await onSuccess(
          saveAsDraft ? "Draft report updated." : "Updated report submitted for review."
        );
      } else if (interventionId) {
        await oewApi.submitFieldReport(Number(interventionId), {
          title: title.trim() || undefined,
          category,
          description: description.trim(),
          observed_at: parsedObservedAt,
          notes: notes.trim() || undefined,
          save_as_draft: saveAsDraft,
        });
        setTitle("");
        setDescription("");
        setNotes("");
        await onSuccess(
          saveAsDraft
            ? "Field observation saved as draft."
            : "Field observation report submitted and confirmed by backend."
        );
      } else if (incidentId) {
        await oewApi.createDirectFieldReport({
          incident_id: Number(incidentId),
          title: title.trim() || undefined,
          category,
          description: description.trim(),
          observed_at: parsedObservedAt,
          notes: notes.trim() || undefined,
          save_as_draft: saveAsDraft,
        });
        setTitle("");
        setDescription("");
        setNotes("");
        await onSuccess(
          saveAsDraft
            ? "Field observation saved as draft."
            : "Field observation report submitted and confirmed by backend."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save field report.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submitForm(e, false)}
      className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <FilePlus2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          {initialReport ? `Edit Report #${initialReport.id}` : "Submit Field Observation Report"}
        </h2>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Remote / Safe Entry Permitted
        </span>
      </div>

      {!hasEligibleTarget && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Submission is unavailable because your team currently has no assigned incident or
            intervention. Ask Admin Dispatch to assign your unit or submit a voluntary intervention
            request first.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {interventions.length > 0 ? (
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Assigned Intervention
            </label>
            <GlassSelect
              value={interventionId}
              onChange={(val) => {
                setInterventionId(val);
                const found = interventions.find((x) => String(x.id) === val);
                if (found) setIncidentId(String(found.incident_id));
              }}
              disabled={busy || Boolean(initialReport)}
              aria-label="Assigned Intervention"
              className="w-full"
              options={interventions.map((i) => ({
                value: String(i.id),
                label: `#${i.id} · ${i.incident_code} (${i.status})`,
              }))}
            />
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Assigned Incident
            </label>
            <GlassSelect
              value={incidentId}
              onChange={setIncidentId}
              disabled={!hasEligibleTarget || busy || Boolean(initialReport)}
              aria-label="Assigned Incident"
              className="w-full"
              options={incidents.map((inc) => ({
                value: String(inc.id),
                label: `${inc.incident_code} — ${inc.name}`,
              }))}
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Category</label>
          <GlassSelect
            value={category}
            onChange={setCategory}
            disabled={busy}
            aria-label="Category"
            className="w-full"
            options={CATEGORIES}
          />
        </div>
      </div>

      {!compact && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Report Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Northern ridge smoke observation"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Observation Timestamp
            </label>
            <input
              type="datetime-local"
              value={observedAt}
              onChange={(e) => setObservedAt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
          Observation Description
        </label>
        <textarea
          rows={compact ? 2 : 3}
          required
          minLength={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe perimeter conditions, wind shift, or support needs (do not approach active flame front)…"
          className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
          Additional Notes (optional)
        </label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Access route status, weather notes, resource coordination…"
          className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !hasEligibleTarget}
          onClick={(e) => void submitForm(e, true)}
          className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/10 disabled:opacity-50"
        >
          Save Draft
        </button>
        <button
          type="submit"
          disabled={busy || !hasEligibleTarget}
          className="flex-1 rounded-lg bg-slate-900 dark:bg-white px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Submitting…" : "Send Field Report"}
        </button>
      </div>
    </form>
  );
}
