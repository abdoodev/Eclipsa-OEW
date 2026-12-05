import pytest

from app.recon.physics import leg_performance, wind_vector_from_meteorological


def test_meteorological_direction_is_where_wind_comes_from():
    northerly = wind_vector_from_meteorological(12, 0)
    assert northerly.wind_to_deg == 180
    assert northerly.east_kmh == pytest.approx(0, abs=1e-12)
    assert northerly.north_kmh == pytest.approx(-12)

    southerly = wind_vector_from_meteorological(12, 180)
    assert southerly.wind_to_deg == 0
    assert southerly.north_kmh == pytest.approx(12)


def test_headwind_consumes_more_energy_than_tailwind():
    north_route = ((-121.9, 36.6), (-121.9, 36.8))
    headwind = leg_performance(
        *north_route,
        airspeed_kmh=55,
        wind=wind_vector_from_meteorological(18, 0),
        cruise_power_w=220,
        minimum_ground_speed_kmh=8,
    )
    tailwind = leg_performance(
        *north_route,
        airspeed_kmh=55,
        wind=wind_vector_from_meteorological(18, 180),
        cruise_power_w=220,
        minimum_ground_speed_kmh=8,
    )
    assert headwind.feasible and tailwind.feasible
    assert headwind.duration_seconds > tailwind.duration_seconds
    assert headwind.energy_wh > tailwind.energy_wh


def test_crosswind_that_airspeed_cannot_cancel_is_infeasible():
    leg = leg_performance(
        (-121.9, 36.6),
        (-121.9, 36.8),
        airspeed_kmh=50,
        wind=wind_vector_from_meteorological(55, 270),
        cruise_power_w=200,
        minimum_ground_speed_kmh=5,
    )
    assert not leg.feasible
    assert leg.reason == "crosswind_exceeds_airspeed"
    assert leg.energy_wh is None


def test_strong_headwind_below_minimum_ground_speed_is_infeasible():
    leg = leg_performance(
        (-121.9, 36.6),
        (-121.9, 36.8),
        airspeed_kmh=40,
        wind=wind_vector_from_meteorological(38, 0),
        cruise_power_w=200,
        minimum_ground_speed_kmh=5,
    )
    assert not leg.feasible
    assert leg.reason == "ground_speed_below_minimum"


@pytest.mark.parametrize(
    ("speed", "bearing"),
    [(-1, 0), (float("nan"), 0), (4, float("inf"))],
)
def test_invalid_wind_is_rejected(speed, bearing):
    with pytest.raises(ValueError):
        wind_vector_from_meteorological(speed, bearing)
