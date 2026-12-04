"use client";

import { oewApi } from "@/lib/api";

export type OfflineQueueItem =
  | {
      id: string;
      kind: "UPDATE_STATUS";
      created_at: string;
      intervention_id: number;
      status: string;
      comment?: string;
    }
  | {
      id: string;
      kind: "SUBMIT_FIELD_REPORT";
      created_at: string;
      intervention_id: number;
      category: string;
      description: string;
      notes?: string;
    };

const STORAGE_KEY = "oew_team_offline_queue_v1";

export function getOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: OfflineQueueItem[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function enqueueOfflineItem(
  item:
    | Omit<Extract<OfflineQueueItem, { kind: "UPDATE_STATUS" }>, "id" | "created_at">
    | Omit<Extract<OfflineQueueItem, { kind: "SUBMIT_FIELD_REPORT" }>, "id" | "created_at">
): OfflineQueueItem[] {
  const next: OfflineQueueItem = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date().toISOString(),
  } as OfflineQueueItem;
  const updated = [...getOfflineQueue(), next];
  saveOfflineQueue(updated);
  return updated;
}

export async function flushOfflineQueue(): Promise<{
  synced: number;
  remaining: OfflineQueueItem[];
}> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: [] };

  const remaining: OfflineQueueItem[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      if (item.kind === "UPDATE_STATUS") {
        await oewApi.updateInterventionStatus(
          item.intervention_id,
          item.status,
          item.comment
        );
      } else {
        await oewApi.submitFieldReport(item.intervention_id, {
          category: item.category,
          description: item.description,
          notes: item.notes,
        });
      }
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  saveOfflineQueue(remaining);
  return { synced, remaining };
}
