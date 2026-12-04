"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Compass,
  Cookie,
  FileCheck2,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import {
  getDeviceLocationCookie,
  getSearchAreaCookie,
  setDeviceLocationCookie,
} from "@/lib/cookies";
import { useRealtimeStream } from "@/lib/realtime";
import type {
  PublicCitizenReportItem,
  PublicDangerZone,
  PublicMatchedAlertsResponse,
  PublicWarningItem,
} from "@/types/oew";

const RadarMap = dynamic(() => import("@/components/RadarMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-white/85 dark:bg-white/5 text-xs text-slate-500 dark:text-slate-400">
      Loading Public Safety Map…
    </div>
  ),
});

export default function CitizenPublicMapPage() {
  const { loading: authLoading, authorized } = useRequireRole([
    "CITIZEN",
    "EMERGENCY_TEAM",
    "ADMIN",
  ]);
  const [warnings, setWarnings] = useState<PublicWarningItem[]>([]);
  const [zones, setZones] = useState<PublicDangerZone[]>([]);
  const [matchedAlerts, setMatchedAlerts] = useState<PublicMatchedAlertsResponse | null>(
    null
  );
  const [myReports, setMyReports] = useState<PublicCitizenReportItem[]>([]);
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");

  const [category, setCategory] = useState("SMOKE_PLUME");
  const [note, setNote] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    const devCookie = getDeviceLocationCookie();
    const seaCookie = getSearchAreaCookie();
    try {
      const [ws, zs, reps, matched] = await Promise.all([
        oewApi.publicWarnings(),
        oewApi.publicDangerZones(),
        oewApi.myPublicReports(),
        oewApi.publicMatchedAlerts({
          device_lat: devCookie?.lat,
          device_lon: devCookie?.lon,
          device_radius_km: devCookie?.radius_km,
          search_label: seaCookie?.label || undefined,
          search_lat: seaCookie?.lat ?? undefined,
          search_lon: seaCookie?.lon ?? undefined,
          search_radius_km: seaCookie?.radius_km,
        }),
      ]);
      setWarnings(ws);
      setZones(zs);
      setMyReports(reps);
      setMatchedAlerts(matched);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load public safety feed.");
    }
  };

  useEffect(() => {
    if (authorized) {
      void loadAll();
    }
  }, [authorized]);

  useRealtimeStream(authorized, (evt) => {
    if (
      evt.type === "PUBLIC_WARNING_PUBLISHED" ||
      evt.type === "PUBLIC_WARNING_WITHDRAWN"
    ) {
      void loadAll();
    }
  });

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is unavailable in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLon = Number(pos.coords.longitude.toFixed(5));
        setLat(String(nextLat));
        setLon(String(nextLon));
        setDeviceLocationCookie({
          lat: nextLat,
          lon: nextLon,
          radius_km: 50,
          source: "GPS",
          updated_at: new Date().toISOString(),
        });
        void oewApi
          .savePublicAlertCookies({
            device_lat: nextLat,
            device_lon: nextLon,
            device_radius_km: 50,
            device_source: "GPS",
          })
          .then(() => loadAll());
      },
      () => {
        setError("Could not access browser location permission.");
      }
    );
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await oewApi.submitPublicReport({
        category,
        note,
        reporter_lat: lat ? Number(lat) : undefined,
        reporter_lon: lon ? Number(lon) : undefined,
      });
      setNote("");
      setFeedback("Report submitted to Civil Protection operators for verification.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Loading Public Safety Portal…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              Citizen Public Safety Portal
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Official Danger Advisories & Safe Sighting Reports
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Displays only verified, Admin-published danger zones and safety instructions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setBasemap((b) => (b === "dark" ? "satellite" : "dark"))
              }
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              Basemap: {basemap === "dark" ? "Dark" : "Satellite"}
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <Cookie className="h-4 w-4" />
              Cookie Alerts
            </span>
            <span className="text-slate-700 dark:text-slate-200">
              Device GPS:{" "}
              {matchedAlerts?.device_cookie
                ? `${matchedAlerts.device_alerts.length} nearby (${matchedAlerts.device_cookie.radius_km} km)`
                : "Not set"}
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-700 dark:text-slate-200">
              Search Area:{" "}
              {matchedAlerts?.search_area_cookie
                ? `"${matchedAlerts.search_area_cookie.label || "Custom"}" (${matchedAlerts.search_area_alerts.length} matched)`
                : "Not set"}
            </span>
          </div>
          <Link
            href="/user/alerts"
            className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
          >
            <BellRing className="h-3.5 w-3.5" />
            Manage Location &amp; Area Alerts
          </Link>
        </div>

        {warnings.length === 0 && (
          <div className="flex items-start gap-3 rounded-xl border border-cyan-500/30 bg-sky-500/10 px-4 py-3 text-xs text-sky-900 dark:text-sky-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div>
              <p className="font-semibold">
                No reviewed public warnings are currently displayed.
              </p>
              <p className="mt-0.5 text-sky-800/80 dark:text-sky-200/80">
                Absence of published alerts does not guarantee fire-free conditions. If you
                observe active flames or heavy smoke, prioritize evacuation and contact local
                civil protection services.
              </p>
            </div>
          </div>
        )}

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
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 px-4 py-2.5 text-xs">
              <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Compass className="h-4 w-4 text-amber-400" />
                Published Danger Zones ({zones.length})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Generalized safety zones only
              </span>
            </div>
            <div className="h-[360px] sm:h-[420px]">
              <RadarMap
                detections={[]}
                heatSources={[]}
                incidents={[]}
                selectedIncident={null}
                snapshots={[]}
                eonetEvents={[]}
                spreadHorizons={[]}
                threats={[]}
                geofences={[]}
                depots={[]}
                teams={[]}
                activeMission={null}
                plannedWaypoints={[]}
                publicMode={true}
                publicZones={zones}
                deviceCircle={
                  matchedAlerts?.device_cookie
                    ? {
                        lat: matchedAlerts.device_cookie.lat,
                        lon: matchedAlerts.device_cookie.lon,
                        radius_km: matchedAlerts.device_cookie.radius_km,
                      }
                    : null
                }
                searchCircle={
                  matchedAlerts?.search_area_cookie &&
                  matchedAlerts.search_area_cookie.lat != null &&
                  matchedAlerts.search_area_cookie.lon != null
                    ? {
                        label: matchedAlerts.search_area_cookie.label,
                        lat: matchedAlerts.search_area_cookie.lat,
                        lon: matchedAlerts.search_area_cookie.lon,
                        radius_km: matchedAlerts.search_area_cookie.radius_km,
                      }
                    : null
                }
                layers={{
                  detections: false,
                  noise: false,
                  heatSources: false,
                  incidents: false,
                  eonetVerified: false,
                  spread: false,
                  geofences: false,
                  depots: false,
                  uav: false,
                }}
                basemap={basemap}
                playbackCutoffMs={null}
                onSelectIncident={() => {}}
              />
            </div>
          </div>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              Active Public Advisories ({warnings.length})
            </h2>
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {warnings.map((w) => (
                <div
                  key={w.id}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{w.title}</span>
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                      {w.severity}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-200">Area: {w.area_summary}</p>
                  <p className="text-slate-800 dark:text-slate-100">{w.public_message}</p>
                  <p className="rounded bg-slate-50/90 dark:bg-white/5 p-2 text-[11px] text-slate-700 dark:text-slate-200">
                    <strong>Safety Guidance:</strong> {w.safety_instructions}
                  </p>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <Cookie className="h-4 w-4" />
              Cookie Alerts
            </span>
            <span className="text-slate-700 dark:text-slate-200">
              Device GPS:{" "}
              {matchedAlerts?.device_cookie
                ? `${matchedAlerts.device_alerts.length} nearby (${matchedAlerts.device_cookie.radius_km} km)`
                : "Not set"}
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-700 dark:text-slate-200">
              Search Area:{" "}
              {matchedAlerts?.search_area_cookie
                ? `"${matchedAlerts.search_area_cookie.label || "Custom"}" (${matchedAlerts.search_area_alerts.length} matched)`
                : "Not set"}
            </span>
          </div>
          <Link
            href="/user/alerts"
            className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
          >
            <BellRing className="h-3.5 w-3.5" />
            Manage Location &amp; Area Alerts
          </Link>
        </div>

        {warnings.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active public advisories published right now.
                </p>
              )}
            </div>
          </section>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSubmitReport}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <MapPin className="h-4 w-4 text-orange-400" />
              Report Suspected Fire or Smoke
            </h2>
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              Safety reminder: Do not approach active flames or dense smoke to inspect or gather
              coordinates. Report only from a safe location.
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Observation Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="SMOKE_PLUME">Visible Smoke Plume</option>
                <option value="OPEN_FLAME">Active Flame / Brush Fire</option>
                <option value="BURNING_SMELL">Strong Smoke Odor / Embers</option>
                <option value="OTHER">Other Wildfire Hazard</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Description & Landmarks
              </label>
              <textarea
                rows={3}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Example: Dense grey smoke rising west of mountain pass road…"
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 items-end">
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Latitude (optional)</label>
                <input
                  type="number"
                  step="any"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="36.712"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Longitude (optional)</label>
                <input
                  type="number"
                  step="any"
                  value={lon}
                  onChange={(e) => setLon(e.target.value)}
                  placeholder="4.049"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={handleUseGps}
                className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
              >
                Use GPS
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-500 disabled:opacity-50"
            >
              Submit Sighting for Operator Verification
            </button>
          </form>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <FileCheck2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              My Submitted Reports ({myReports.length})
            </h2>
            <div className="space-y-2.5">
              {myReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{rep.category}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        rep.review_status === "VERIFIED"
                          ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          : rep.review_status === "DISMISSED"
                            ? "bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                            : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {rep.review_status}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{rep.note}</p>
                  {rep.admin_feedback && (
                    <p className="text-[11px] text-sky-700 dark:text-sky-300">
                      Operator note: {rep.admin_feedback}
                    </p>
                  )}
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {new Date(rep.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
              {myReports.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  You have not submitted any sighting reports yet.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
