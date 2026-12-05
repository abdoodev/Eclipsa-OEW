"use client";

import { useEffect, useRef } from "react";
import { API_BASE, getStoredToken } from "@/lib/api";

export interface RealtimeEvent {
  type: string;
  payload: Record<string, unknown>;
  ts: number;
}

export function triggerBrowserNotification(title: string, body: string): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission === "granted") {
    try {
      new Notification(title, { body });
    } catch {
      // Ignore platforms that restrict direct Notification construction
    }
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  return await Notification.requestPermission();
}

export function useRealtimeStream(
  enabled: boolean,
  onEvent: (evt: RealtimeEvent) => void
): void {
  const cbRef = useRef(onEvent);
  useEffect(() => { cbRef.current = onEvent; }, [onEvent]);

  useEffect(() => {
    if (!enabled) return;
    const token = getStoredToken();
    if (!token) return;

    const url = `${API_BASE}/events/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);

    es.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as RealtimeEvent;
        cbRef.current(parsed);
      } catch {
        // Ignore keepalive or malformed frame
      }
    };

    return () => {
      es.close();
    };
  }, [enabled]);
}
