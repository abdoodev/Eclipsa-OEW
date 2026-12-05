from datetime import datetime, timezone

import pytest
from shapely.geometry import shape

from app.recon.spread import (
    WindSnapshot,
    assess_geofences,
    project_spread,
    spread_rate_kmh,
)

OBSERVATION = {"type": "Point", "coordinates": [-121.9, 36.6]}
WIND = WindSnapshot(
    source="test",
    observed_at=datetime(2016, 8, 18, tzinfo=timezone.utc),
    wind_speed_kmh=15,
    wind_from_deg=0,
)


def test_spread_rate_is_monotonic_for_wind_and_dryness():
    base = spread_rate_kmh(5, 0, 0.2)
    assert spread_rate_kmh(15, 0, 0.2) > base
    assert spread_rate_kmh(5, 0, 0.8) > base


def test_projection_uses_wind_from_convention_and_grows_with_horizon():
    horizons = project_spread(
        OBSERVATION,
        WIND,
        slope_deg=5,
        fuel_dryness_index=0.6,
    )
    assert [item.horizon_hours for item in horizons] == [1, 3, 6]
    assert horizons[0].area_km2 < horizons[1].area_km2 < horizons[2].area_km2
    assert horizons[-1].downwind_bearing_deg == 180
    assert horizons[-1].geometry["type"] in {"Polygon", "MultiPolygon"}
    longitudes = [point[0] for point in horizons[-1].geometry["coordinates"][0]]
    assert shape(horizons[-1].geometry).centroid.y < OBSERVATION["coordinates"][1]
    assert min(longitudes) < OBSERVATION["coordinates"][0] < max(longitudes)


def test_invalid_observation_geometry_is_rejected():
    with pytest.raises(ValueError, match="non-empty and valid"):
        project_spread(
            {"type": "GeometryCollection", "geometries": []},
            WIND,
            slope_deg=0,
            fuel_dryness_index=0.5,
        )


def test_geofence_screen_returns_approximate_eti_and_unknown_outside_corridor():
    hazards = project_spread(
        OBSERVATION,
        WIND,
        slope_deg=0,
        fuel_dryness_index=0.8,
    )
    zones = [
        {
            "zone_id": "downwind",
            "name": "Downwind zone",
            "priority": "high",
            "geometry": {
                "type": "Polygon",
                "coordinates": [
                    [
                        [-121.902, 36.595],
                        [-121.898, 36.595],
                        [-121.898, 36.597],
                        [-121.902, 36.597],
                        [-121.902, 36.595],
                    ]
                ],
            },
        },
        {
            "zone_id": "crosswind",
            "name": "Crosswind zone",
            "priority": "low",
            "geometry": {
                "type": "Polygon",
                "coordinates": [
                    [
                        [-121.75, 36.599],
                        [-121.748, 36.599],
                        [-121.748, 36.601],
                        [-121.75, 36.601],
                        [-121.75, 36.599],
                    ]
                ],
            },
        },
    ]
    rate = spread_rate_kmh(15, 0, 0.8)
    threats = assess_geofences(OBSERVATION, zones, hazards, WIND, rate_kmh=rate)
    by_id = {item["zone_id"]: item for item in threats}
    assert by_id["downwind"]["eti_hours"] is not None
    assert (
        by_id["downwind"]["eti_method"] == "downwind-centerline-screening-approximation"
    )
    assert by_id["crosswind"]["eti_hours"] is None
    assert by_id["crosswind"]["uncertainty_note"]
