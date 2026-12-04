"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BellRing,
  Compass,
  Cookie,
  Crosshair,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import {
  clearDeviceLocationCookie,
  clearSearchAreaCookie,
  getDeviceLocationCookie,
  getSearchAreaCookie,
  setDeviceLocationCookie,
  setSearchAreaCookie,
} from "@/lib/cookies";
import {
  requestNotificationPermission,
  useRealtimeStream,
} from "@/lib/realtime";
import type { PublicMatchedAlertsResponse, PublicWarningItem } from "@/types/oew";

const AREA_PRESETS: Array<{ label: string; lat: number; lon: number }> = [
  { label: "Tizi Ouzou", lat: 36.7118, lon: 4.0459 },
  { label: "Bejaia", lat: 36.7509, lon: 5.0567 },
  { label: "El Tarf", lat: 36.7672, lon: 8.3138 },
  { label: "Algiers", lat: 36.7538, lon: 3.0588 },
  { label: "Chlef", lat: 36.1653, lon: 1.3345 },
];

export default function CitizenAlertsPage() {
  const { loading: authLoading, authorized } = useRequireRole([
    "CITIZEN",
    "EMERGENCY_TEAM",
    "ADMIN",
  ]);

  const [devLat, setDevLat] = useState("");
  const [devLon, setDevLon] = useState("");
  const [devRadius, setDevRadius] = useState(50);

  const [searchLabel, setSearchLabel] = useState("");
  const [searchLat, setSearchLat] = useState("");
  const [searchLon, setSearchLon] = useState("");
  const [searchRadius, setSearchRadius] = useState(50);

  const [matched, setMatched] = useState<PublicMatchedAlertsResponse | null>(null);
  const [allWarnings, setAllWarnings] = useState<PublicWarningItem[]>([]);
  const [geoResults, setGeoResults] = useState<
    Array<{ display_name: string; lat: number; lon: number }>
  >([]);
  const [pushStatus, setPushStatus] = useState<string>("default");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncFromCookiesAndFetch = useCallback(async () => {
    setError(null);
    const devCookie = getDeviceLocationCookie();
    const seaCookie = getSearchAreaCookie();

    if (devCookie) {
      setDevLat(String(devCookie.lat));
      setDevLon(String(devCookie.lon));
      setDevRadius(devCookie.radius_km || 50);
    }
    if (seaCookie) {
      setSearchLabel(seaCookie.label || "");
      setSearchLat(seaCookie.lat != null ? String(seaCookie.lat) : "");
      setSearchLon(seaCookie.lon != null ? String(seaCookie.lon) : "");
      setSearchRadius(seaCookie.radius_km || 50);
    }

    try {
      const [m, ws] = await Promise.all([
        oewApi.publicMatchedAlerts({
          device_lat: devCookie?.lat,
          device_lon: devCookie?.lon,
          device_radius_km: devCookie?.radius_km,
          search_label: seaCookie?.label || undefined,
          search_lat: seaCookie?.lat ?? undefined,
          search_lon: seaCookie?.lon ?? undefined,
          search_radius_km: seaCookie?.radius_km,
        }),
        oewApi.publicWarnings(),
      ]);
      setMatched(m);
      setAllWarnings(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cookie-based alerts.");
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushStatus(Notification.permission);
    }
    if (authorized) {
      void syncFromCookiesAndFetch();
    }
  }, [authorized, syncFromCookiesAndFetch]);

  useRealtimeStream(authorized, (evt) => {
    if (
      evt.type === "PUBLIC_WARNING_PUBLISHED" ||
      evt.type === "PUBLIC_WARNING_WITHDRAWN"
    ) {
      void syncFromCookiesAndFetch();
    }
  });

  const handleEnablePush = async () => {
    const res = await requestNotificationPermission();
    setPushStatus(res);
    if (res === "granted") {
      setFeedback("Browser push alerts enabled for nearby published warnings.");
    } else {
      setError(`Browser notification status: ${res}`);
    }
  };

  const handleGeocodeSearch = async () => {
    if (!searchLabel.trim() || searchLabel.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const items = await oewApi.geocode(searchLabel.trim());
      setGeoResults(items);
      if (items.length === 0) {
        setError("No coordinates found for that location name; try another query.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Geocoding lookup failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDetectDeviceGps = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is unavailable in this browser.");
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lon = Number(pos.coords.longitude.toFixed(5));
          setDevLat(String(lat));
          setDevLon(String(lon));
          const cookieVal = {
            lat,
            lon,
            radius_km: devRadius,
            source: "GPS" as const,
            updated_at: new Date().toISOString(),
          };
          setDeviceLocationCookie(cookieVal);
          await oewApi.savePublicAlertCookies({
            device_lat: lat,
            device_lon: lon,
            device_radius_km: devRadius,
            device_source: "GPS",
          });
          setFeedback(`Device GPS (${lat}, ${lon}) saved in oew_device_location cookie.`);
          await syncFromCookiesAndFetch();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed saving device cookie.");
        } finally {
          setBusy(false);
        }
      },
      () => {
        setBusy(false);
        setError("Browser location permission was denied. You can enter coordinates manually.");
      }
    );
  };

  const handleSaveDeviceManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!devLat || !devLon) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const lat = Number(devLat);
      const lon = Number(devLon);
      setDeviceLocationCookie({
        lat,
        lon,
        radius_km: devRadius,
        source: "MANUAL",
        updated_at: new Date().toISOString(),
      });
      await oewApi.savePublicAlertCookies({
        device_lat: lat,
        device_lon: lon,
        device_radius_km: devRadius,
        device_source: "MANUAL",
      });
      setFeedback("Device alert location saved to cookie (oew_device_location).");
      await syncFromCookiesAndFetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed saving device location.");
    } finally {
      setBusy(false);
    }
  };

  const handleClearDevice = async () => {
    setBusy(true);
    try {
      clearDeviceLocationCookie();
      await oewApi.clearPublicAlertCookies("device");
      setDevLat("");
      setDevLon("");
      setFeedback("Device location cookie cleared.");
      await syncFromCookiesAndFetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed clearing device cookie.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSearchArea = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchLabel.trim() && (!searchLat || !searchLon)) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const sLat = searchLat ? Number(searchLat) : null;
      const sLon = searchLon ? Number(searchLon) : null;
      setSearchAreaCookie({
        label: searchLabel.trim(),
        lat: sLat,
        lon: sLon,
        radius_km: searchRadius,
        updated_at: new Date().toISOString(),
      });
      await oewApi.savePublicAlertCookies({
        search_label: searchLabel.trim() || undefined,
        search_lat: sLat ?? undefined,
        search_lon: sLon ?? undefined,
        search_radius_km: searchRadius,
      });
      setFeedback("Search area preference saved to cookie (oew_search_area).");
      await syncFromCookiesAndFetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed saving search area cookie.");
    } finally {
      setBusy(false);
    }
  };

  const handleClearSearch = async () => {
    setBusy(true);
    try {
      clearSearchAreaCookie();
      await oewApi.clearPublicAlertCookies("search");
      setSearchLabel("");
      setSearchLat("");
      setSearchLon("");
      setFeedback("Search area cookie cleared.");
      await syncFromCookiesAndFetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed clearing search cookie.");
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Loading Location &amp; Area Alerts…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              Personalized Cookie Alert Subscriptions
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BellRing className="h-6 w-6 text-amber-400" />
              Location &amp; Search Area Alerts
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Receive Admin-reviewed wildfire advisories matched against your saved{" "}
              <code className="text-sky-700 dark:text-sky-300">oew_device_location</code> and{" "}
              <code className="text-amber-700 dark:text-amber-300">oew_search_area</code> cookies.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleEnablePush()}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs ${
                pushStatus === "granted"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
              }`}
            >
              <BellRing className="h-3.5 w-3.5" />
              {pushStatus === "granted" ? "Browser Push On" : "Enable Browser Push"}
            </button>
            <Link
              href="/user/map"
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              <Compass className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Open Public Map
            </Link>
            <button
              type="button"
              onClick={() => void syncFromCookiesAndFetch()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white/90 dark:bg-[#0c142a]/90 backdrop-blur-md px-3 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Alerts
            </button>
          </div>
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

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Device Location Cookie Config */}
          <form
            onSubmit={handleSaveDeviceManual}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Crosshair className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                Device Location Cookie
              </h2>
              <span className="flex items-center gap-1 rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] text-sky-700 dark:text-sky-300">
                <Cookie className="h-3 w-3" />
                {matched?.device_cookie ? "Saved" : "Not set"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Stores your device GPS or manual coordinates in{" "}
              <code>oew_device_location</code> cookie so alerts within your safety radius
              appear automatically.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleDetectDeviceGps}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-white px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Detect Device GPS &amp; Save Cookie
            </button>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={devLat}
                  onChange={(e) => setDevLat(e.target.value)}
                  placeholder="36.7118"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={devLon}
                  onChange={(e) => setDevLon(e.target.value)}
                  placeholder="4.0459"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Radius (km)</label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={devRadius}
                  onChange={(e) => setDevRadius(Number(e.target.value) || 50)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg border border-cyan-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-500/20"
              >
                Save Coordinates Cookie
              </button>
              {matched?.device_cookie && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClearDevice()}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </form>

          {/* Search Area Cookie Config */}
          <form
            onSubmit={handleSaveSearchArea}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Search className="h-4 w-4 text-amber-400" />
                Search Area Cookie
              </h2>
              <span className="flex items-center gap-1 rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                <Cookie className="h-3 w-3" />
                {matched?.search_area_cookie ? "Saved" : "Not set"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Monitor any town, forest, or region of interest (family home, travel route) via
              the <code>oew_search_area</code> cookie.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {AREA_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setSearchLabel(p.label);
                    setSearchLat(String(p.lat));
                    setSearchLon(String(p.lon));
                  }}
                  className="rounded-full border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1 text-[10px] text-slate-700 dark:text-slate-200 hover:border-amber-500/40 hover:text-amber-200"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                Search Area Name / Region Keyword
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchLabel}
                  onChange={(e) => setSearchLabel(e.target.value)}
                  placeholder="e.g. Tizi Ouzou, Kabylie, El Tarf…"
                  className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={busy || searchLabel.trim().length < 2}
                  onClick={() => void handleGeocodeSearch()}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                >
                  Lookup GPS
                </button>
              </div>
              {geoResults.length > 0 && (
                <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-white/5 p-1.5">
                  {geoResults.map((g, i) => (
                    <button
                      key={`${g.lat}-${g.lon}-${i}`}
                      type="button"
                      onClick={() => {
                        setSearchLat(g.lat.toFixed(5));
                        setSearchLon(g.lon.toFixed(5));
                        setGeoResults([]);
                      }}
                      className="block w-full truncate rounded px-2 py-1 text-left text-[11px] text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15"
                    >
                      {g.display_name} ({g.lat.toFixed(3)}, {g.lon.toFixed(3)})
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Center Lat (opt.)
                </label>
                <input
                  type="number"
                  step="any"
                  value={searchLat}
                  onChange={(e) => setSearchLat(e.target.value)}
                  placeholder="36.7118"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Center Lon (opt.)
                </label>
                <input
                  type="number"
                  step="any"
                  value={searchLon}
                  onChange={(e) => setSearchLon(e.target.value)}
                  placeholder="4.0459"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Radius (km)</label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={searchRadius}
                  onChange={(e) => setSearchRadius(Number(e.target.value) || 50)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || (!searchLabel.trim() && (!searchLat || !searchLon))}
                className="flex-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
              >
                Save Search Area Cookie
              </button>
              {matched?.search_area_cookie && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClearSearch()}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Matched Alerts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <MapPin className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Alerts Near Device Location ({matched?.device_alerts.length ?? 0})
            </h2>
            {!matched?.device_cookie ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save your device GPS or coordinates above to check nearby warnings.
              </p>
            ) : matched.device_alerts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                No published warnings within {matched.device_cookie.radius_km} km of (
                {matched.device_cookie.lat}, {matched.device_cookie.lon}).
              </div>
            ) : (
              <div className="space-y-2">
                {matched.device_alerts.map((m) => (
                  <AlertCard
                    key={`dev-${m.warning.id}`}
                    warning={m.warning}
                    badge={
                      m.distance_km != null ? `${m.distance_km} km from device` : "Nearby"
                    }
                  />
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Alerts for Saved Search Area ({matched?.search_area_alerts.length ?? 0})
            </h2>
            {!matched?.search_area_cookie ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save a searched region or coordinates above to watch an area of interest.
              </p>
            ) : matched.search_area_alerts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                No published warnings matching &quot;
                {matched.search_area_cookie.label || "selected area"}&quot;.
              </div>
            ) : (
              <div className="space-y-2">
                {matched.search_area_alerts.map((m) => (
                  <AlertCard
                    key={`sea-${m.warning.id}`}
                    warning={m.warning}
                    badge={
                      m.distance_km != null
                        ? `${m.distance_km} km from area`
                        : "Area keyword match"
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            All Active Public Advisories ({allWarnings.length})
          </h2>
          {allWarnings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active public advisories are currently published. Absence of alerts does not
              guarantee fire-free conditions.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {allWarnings.map((w) => (
                <AlertCard key={`all-${w.id}`} warning={w} badge={w.area_summary} />
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function AlertCard({
  warning,
  badge,
}: {
  warning: PublicWarningItem;
  badge: string;
}) {
  return (
    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-900 dark:text-white">{warning.title}</span>
        <span className="rounded bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-800 dark:text-red-200">
          {warning.severity} · {badge}
        </span>
      </div>
      <p className="text-slate-800 dark:text-slate-100">{warning.public_message}</p>
      <p className="rounded bg-slate-50/90 dark:bg-white/5 p-2 text-[11px] text-slate-700 dark:text-slate-200">
        <strong>Guidance:</strong> {warning.safety_instructions}
      </p>
    </div>
  );
}
