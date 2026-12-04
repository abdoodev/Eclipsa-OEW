export interface DeviceLocationCookieData {
  lat: number;
  lon: number;
  radius_km: number;
  source: "GPS" | "MANUAL" | string;
  updated_at?: string;
}

export interface SearchAreaCookieData {
  label: string;
  lat?: number | null;
  lon?: number | null;
  radius_km: number;
  updated_at?: string;
}

export const DEVICE_LOCATION_COOKIE = "oew_device_location";
export const SEARCH_AREA_COOKIE = "oew_search_area";

function readCookieRaw(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx);
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1));
    }
  }
  return null;
}

export function getCookieJson<T>(name: string): T | null {
  const raw = readCookieRaw(name);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setCookieJson<T>(name: string, value: T, maxAgeDays = 30): void {
  if (typeof document === "undefined") return;
  const maxAge = maxAgeDays * 24 * 3600;
  document.cookie = `${name}=${encodeURIComponent(JSON.stringify(value))}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export function deleteCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function getDeviceLocationCookie(): DeviceLocationCookieData | null {
  return getCookieJson<DeviceLocationCookieData>(DEVICE_LOCATION_COOKIE);
}

export function setDeviceLocationCookie(data: DeviceLocationCookieData): void {
  setCookieJson(DEVICE_LOCATION_COOKIE, data);
}

export function clearDeviceLocationCookie(): void {
  deleteCookie(DEVICE_LOCATION_COOKIE);
}

export function getSearchAreaCookie(): SearchAreaCookieData | null {
  return getCookieJson<SearchAreaCookieData>(SEARCH_AREA_COOKIE);
}

export function setSearchAreaCookie(data: SearchAreaCookieData): void {
  setCookieJson(SEARCH_AREA_COOKIE, data);
}

export function clearSearchAreaCookie(): void {
  deleteCookie(SEARCH_AREA_COOKIE);
}
