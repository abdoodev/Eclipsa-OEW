import pytest

from app.recon.physics import leg_performance, wind_vector_from_meteorological
from app.recon.simulator import advance_route, transition


def route_fixture():
    coordinates = [(-121.6, 36.25), (-121.59, 36.25), (-121.6, 36.25)]
    wind = wind_vector_from_meteorological(0, 0)
    legs = [
        leg_performance(
            start,
            end,
            airspeed_kmh=48,
            wind=wind,
            cruise_power_w=450,
            minimum_ground_speed_kmh=12,
        )
        for start, end in zip(coordinates, coordinates[1:])
    ]
    return (
        coordinates,
        [leg.__dict__ for leg in legs],
        [{"phase": "TRANSIT"}, {"phase": "SWEEP"}, {"phase": "RETURN"}],
    )


def test_advance_is_deterministic_and_conserves_battery_and_time():
    coords, legs, waypoints = route_fixture()
    kwargs = dict(
        coordinates=coords,
        legs=legs,
        waypoints=waypoints,
        state="ENROUTE",
        current_waypoint=0,
        leg_progress_seconds=0,
        battery_remaining_wh=900,
        seconds=60,
        speed_multiplier=2,
    )
    first = advance_route(**kwargs)
    second = advance_route(**kwargs)
    assert first == second
    assert first.elapsed_simulation_seconds == 120
    assert first.battery_remaining_wh < 900
    assert 0 < first.position[0] - coords[0][0] < coords[1][0] - coords[0][0]


def test_advance_lands_and_rejects_illegal_transitions():
    coords, legs, waypoints = route_fixture()
    result = advance_route(
        coordinates=coords,
        legs=legs,
        waypoints=waypoints,
        state="ENROUTE",
        current_waypoint=0,
        leg_progress_seconds=0,
        battery_remaining_wh=900,
        seconds=sum(leg["duration_seconds"] for leg in legs) + 1,
        speed_multiplier=1,
    )
    assert result.state == "LANDED"
    assert "RETURNING" in result.state_changes
    with pytest.raises(ValueError, match="Illegal mission transition"):
        transition("PLANNED", "LANDED")
