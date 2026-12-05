from shapely.geometry import Polygon, mapping

from app.recon.physics import wind_vector_from_meteorological
from app.recon.planner import FlightConfig, plan_sweep


def test_planner_returns_safe_route_with_estimated_coverage():
    area = mapping(
        Polygon(
            [
                (-121.61, 36.24),
                (-121.59, 36.24),
                (-121.59, 36.26),
                (-121.61, 36.26),
            ]
        )
    )
    result = plan_sweep(
        area,
        (-121.65, 36.25),
        wind_vector_from_meteorological(10, 270),
        FlightConfig(),
        spread_bearing_deg=90,
    )
    assert result["route"]["type"] == "LineString"
    assert result["coverage_pct"] > 0
    assert result["battery_at_return_wh"] >= result["reserve_wh"]
    assert all(leg["feasible"] for leg in result["legs"])


def test_tiny_detection_and_insufficient_battery_truncate_without_unsafe_return():
    result = plan_sweep(
        {"type": "Point", "coordinates": [-121.6, 36.25]},
        (-121.6, 36.25),
        wind_vector_from_meteorological(0, 0),
        FlightConfig(battery_capacity_wh=40, takeoff_landing_overhead_wh=20),
    )
    assert result["skipped_zones"] == ["remaining_sweep_lanes"]
    assert result["battery_at_return_wh"] >= 0
