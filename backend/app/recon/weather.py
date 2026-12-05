"""Public, credential-free current wind lookup for recent incidents."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Protocol

import httpx

from app.recon.spread import WindSnapshot

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"


class WindUnavailable(RuntimeError):
    """No current wind record could be obtained or validated."""


class WindProvider(Protocol):
    def current(self, latitude: float, longitude: float) -> WindSnapshot: ...

    def first_safe_after(
        self,
        latitude: float,
        longitude: float,
        *,
        max_sustained_kmh: float,
        max_gust_kmh: float,
        now: datetime,
        horizon_hours: int = 12,
    ) -> datetime | None: ...


class OpenMeteoWindProvider:
    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=12.0)
        self._owns_client = client is None

    def close(self) -> None:
        if self._owns_client:
            self.client.close()

    def current(self, latitude: float, longitude: float) -> WindSnapshot:
        try:
            response = self.client.get(
                OPEN_METEO_URL,
                params={
                    "latitude": latitude,
                    "longitude": longitude,
                    "current": "wind_speed_10m,wind_direction_10m,wind_gusts_10m",
                    "wind_speed_unit": "kmh",
                },
            )
            response.raise_for_status()
            payload = response.json()
            current = payload["current"]
            observed_at = datetime.fromisoformat(
                str(current["time"]).replace("Z", "+00:00")
            )
            if observed_at.tzinfo is None:
                observed_at = observed_at.replace(tzinfo=timezone.utc)
            speed = float(current["wind_speed_10m"])
            direction = float(current["wind_direction_10m"])
            gust = float(current["wind_gusts_10m"])
            if not (0 <= speed < 500 and 0 <= direction <= 360 and 0 <= gust < 600):
                raise ValueError("Wind values fall outside accepted physical bounds")
            return WindSnapshot(
                source="Open-Meteo current 10 m wind",
                observed_at=observed_at.astimezone(timezone.utc),
                wind_speed_kmh=speed,
                wind_from_deg=direction % 360.0,
                gust_kmh=gust,
            )
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
            raise WindUnavailable("Current wind data is unavailable") from exc

    def first_safe_after(
        self,
        latitude: float,
        longitude: float,
        *,
        max_sustained_kmh: float,
        max_gust_kmh: float,
        now: datetime,
        horizon_hours: int = 12,
    ) -> datetime | None:
        """Find the first hourly forecast meeting both configured wind limits."""
        try:
            response = self.client.get(
                OPEN_METEO_URL,
                params={
                    "latitude": latitude,
                    "longitude": longitude,
                    "hourly": "wind_speed_10m,wind_gusts_10m",
                    "wind_speed_unit": "kmh",
                    "timezone": "UTC",
                    "forecast_hours": min(48, max(1, horizon_hours)),
                },
            )
            response.raise_for_status()
            hourly = response.json()["hourly"]
            times = hourly["time"]
            speeds = hourly["wind_speed_10m"]
            gusts = hourly["wind_gusts_10m"]
            current = now if now.tzinfo else now.replace(tzinfo=timezone.utc)
            for timestamp, speed, gust in zip(times, speeds, gusts, strict=True):
                at = datetime.fromisoformat(str(timestamp).replace("Z", "+00:00"))
                if at.tzinfo is None:
                    at = at.replace(tzinfo=timezone.utc)
                if (
                    at > current
                    and float(speed) <= max_sustained_kmh
                    and float(gust) <= max_gust_kmh
                ):
                    return at.astimezone(timezone.utc)
            return None
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
            raise WindUnavailable("Wind forecast is unavailable") from exc
