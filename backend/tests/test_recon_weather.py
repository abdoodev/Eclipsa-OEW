from datetime import datetime, timezone

import httpx
import pytest

from app.recon.weather import OpenMeteoWindProvider, WindUnavailable


def test_open_meteo_current_wind_metadata_and_meteorological_direction():
    def handler(request):
        assert request.url.host == "api.open-meteo.com"
        assert request.url.params["wind_speed_unit"] == "kmh"
        return httpx.Response(
            200,
            json={
                "current": {
                    "time": "2026-12-05T12:00",
                    "wind_speed_10m": 18.0,
                    "wind_direction_10m": 270,
                    "wind_gusts_10m": 30.0,
                }
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    provider = OpenMeteoWindProvider(client)
    wind = provider.current(36.7, 4.0)
    assert wind.source.startswith("Open-Meteo")
    assert wind.observed_at == datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
    assert wind.wind_from_deg == 270
    assert wind.downwind_bearing_deg == 90
    assert wind.gust_kmh == 30
    client.close()


@pytest.mark.parametrize(
    "payload",
    [
        {"current": {"time": "2026-12-05T12:00", "wind_speed_10m": -1}},
        {"current": {"time": "invalid", "wind_speed_10m": 10}},
    ],
)
def test_invalid_or_incomplete_wind_is_rejected(payload):
    client = httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json=payload))
    )
    provider = OpenMeteoWindProvider(client)
    with pytest.raises(WindUnavailable):
        provider.current(36.7, 4.0)
    client.close()


def test_forecast_returns_first_future_hour_safe_for_both_limits():
    def handler(request):
        assert request.url.params["hourly"] == "wind_speed_10m,wind_gusts_10m"
        return httpx.Response(
            200,
            json={
                "hourly": {
                    "time": [
                        "2026-12-05T12:00",
                        "2026-12-05T13:00",
                        "2026-12-05T14:00",
                    ],
                    "wind_speed_10m": [50, 20, 10],
                    "wind_gusts_10m": [60, 25, 50],
                }
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    provider = OpenMeteoWindProvider(client)
    result = provider.first_safe_after(
        36.7,
        4.0,
        max_sustained_kmh=30,
        max_gust_kmh=40,
        now=datetime(2026, 12, 5, 12, tzinfo=timezone.utc),
    )
    assert result == datetime(2026, 12, 5, 13, tzinfo=timezone.utc)
    client.close()
