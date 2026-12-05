from datetime import datetime, timezone

from app.recon.decision import DepotOption, decide_recon
from app.recon.physics import wind_vector_from_meteorological

GEOMETRY = {"type": "Point", "coordinates": [-121.6, 36.25]}
PROFILE = {
    "cruise_airspeed_kmh": 48,
    "battery_capacity_wh": 900,
    "cruise_power_w": 450,
    "sensor_swath_m": 600,
    "rtb_reserve_pct": 0.25,
    "return_safety_factor": 1.15,
    "minimum_ground_speed_kmh": 12,
    "lane_overlap": 0.2,
    "takeoff_landing_overhead_wh": 30,
    "max_coverage_area_km2": 80,
    "priority_weights": {
        "threat": 0.4,
        "uncertainty": 0.3,
        "growth": 0.2,
        "staleness": 0.1,
    },
}
DEPOT = DepotOption("d1", "Test depot", (-121.6, 36.25), 35, 45, False)
NOW = datetime(2026, 12, 5, tzinfo=timezone.utc)


def decide(**overrides):
    args = {
        "geometry": GEOMETRY,
        "depots": [DEPOT],
        "wind": wind_vector_from_meteorological(5, 270),
        "gust_kmh": 8,
        "profile": PROFILE,
        "evidence_score": 20,
        "detection_count": 5,
        "last_detection_at": NOW,
        "threatened_eti_hours": [],
        "now": NOW,
    }
    return decide_recon(**(args | overrides))


def test_go_decision_has_route_and_transparent_non_probability_priority():
    result = decide()
    assert result.decision in {"GO", "GO_REDUCED"}
    assert result.plan["battery_at_return_wh"] >= result.plan["reserve_wh"]
    assert result.priority_score == sum(
        PROFILE["priority_weights"][key] * value
        for key, value in (
            ("threat", result.components["threat"]),
            ("uncertainty", result.components["uncertainty"]),
            ("growth", result.components["growth_observation_volume_proxy"]),
            ("staleness", result.components["staleness"]),
        )
    )


def test_wind_exceedance_active_mission_and_industrial_gate_are_no_go():
    assert decide(wind=wind_vector_from_meteorological(50, 270)).decision == "NO_GO"
    assert decide(active_mission=True).reasons[-1] == "active_mission_already_exists"
    assert decide(model_label="industrial", model_probability=0.99).decision == "NO_GO"


def test_missing_model_score_selects_verification_and_treats_uncertainty_as_high():
    result = decide(evidence_score=None)
    assert result.components["uncertainty"] == 1
    assert result.mission_type == "VERIFY"
    assert "model_score_unavailable_uncertainty_treated_as_high" in result.reasons
