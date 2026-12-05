"""Explainable reconnaissance decision rules; scores are priorities, not probabilities."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.recon.physics import WindVector
from app.recon.planner import FlightConfig, plan_sweep


@dataclass(frozen=True)
class DepotOption:
    depot_id: str
    name: str
    location: tuple[float, float]
    max_sustained_wind_kmh: float
    max_gust_kmh: float
    synthetic: bool


@dataclass(frozen=True)
class ReconDecision:
    decision: str
    reasons: tuple[str, ...]
    priority_score: float
    components: dict[str, float]
    mission_type: str | None
    selected_depot: str | None
    plan: dict[str, Any] | None
    hold_until: datetime | None = None


def decide_recon(
    *,
    geometry: dict[str, Any],
    depots: list[DepotOption],
    wind: WindVector,
    gust_kmh: float,
    profile: dict[str, Any],
    evidence_score: float | None,
    detection_count: int,
    last_detection_at: datetime,
    threatened_eti_hours: list[float],
    active_mission: bool = False,
    model_label: str | None = None,
    model_probability: float | None = None,
    spread_bearing_deg: float | None = None,
    now: datetime | None = None,
) -> ReconDecision:
    now = now or datetime.now(timezone.utc)
    age_hours = max(0.0, (now - _aware(last_detection_at)).total_seconds() / 3600)
    eti = min(threatened_eti_hours, default=None)
    threat = 0.0 if eti is None else max(0.0, min(1.0, 1 - eti / 6))
    uncertainty = (
        1.0
        if model_probability is None or evidence_score is None
        else 1 - min(100, max(0, evidence_score)) / 100
    )
    # Detection volume is a documented growth proxy until a time-series growth metric exists.
    growth = min(1.0, max(0, detection_count) / 25)
    staleness = min(1.0, age_hours / 24)
    weights = profile.get(
        "priority_weights",
        {"threat": 0.4, "uncertainty": 0.3, "growth": 0.2, "staleness": 0.1},
    )
    weight_total = sum(
        max(0.0, float(weights.get(k, 0)))
        for k in ("threat", "uncertainty", "growth", "staleness")
    )
    if weight_total <= 0:
        raise ValueError("Priority weights must have a positive sum")
    components = {
        "threat": threat,
        "uncertainty": uncertainty,
        "growth_observation_volume_proxy": growth,
        "staleness": staleness,
    }
    priority = (
        sum(
            components[key] * max(0.0, float(weights.get(weight_key, 0)))
            for key, weight_key in (
                ("threat", "threat"),
                ("uncertainty", "uncertainty"),
                ("growth_observation_volume_proxy", "growth"),
                ("staleness", "staleness"),
            )
        )
        / weight_total
    )
    reasons = ["priority_is_a_transparent_weighted_queue_score_not_a_probability"]
    if model_probability is None:
        reasons.append("model_score_unavailable_uncertainty_treated_as_high")
    else:
        reasons.append(
            "input_uses_unvalidated_fire_evidence_heuristic_not_calibrated_confidence"
        )
    reasons.append(
        "growth_component_uses_detection_volume_proxy_pending_growth_time_series"
    )
    if active_mission:
        return ReconDecision(
            "NO_GO",
            tuple([*reasons, "active_mission_already_exists"]),
            priority,
            components,
            None,
            None,
            None,
        )
    if (
        model_label == "industrial"
        and (model_probability or 0) >= 0.9
        and (evidence_score or 0) < 35
    ):
        return ReconDecision(
            "NO_GO",
            tuple([*reasons, "confident_industrial_classification_no_wildfire_launch"]),
            priority,
            components,
            None,
            None,
            None,
        )
    if not depots:
        return ReconDecision(
            "NO_GO",
            tuple([*reasons, "no_active_depot_available"]),
            priority,
            components,
            None,
            None,
            None,
        )

    mission_type = (
        "VERIFY"
        if uncertainty >= 0.55
        else ("FRONT_TRACKING" if threat >= 0.4 else "VERIFY")
    )
    config = FlightConfig(
        **{
            key: value
            for key, value in profile.items()
            if key in FlightConfig.__dataclass_fields__
        }
    )
    feasible: list[tuple[float, DepotOption, dict[str, Any]]] = []
    unsafe_wind = []
    for depot in depots:
        if (
            wind_speed(wind) > depot.max_sustained_wind_kmh
            or gust_kmh > depot.max_gust_kmh
        ):
            unsafe_wind.append(depot.depot_id)
            continue
        try:
            plan = plan_sweep(
                geometry,
                depot.location,
                wind,
                config,
                spread_bearing_deg=spread_bearing_deg,
            )
        except ValueError:
            continue
        if eti is not None:
            first_sweep_end = next(
                (i + 1 for i, leg in enumerate(plan["legs"]) if leg.get("scanning")),
                len(plan["legs"]),
            )
            required = (
                sum(leg["duration_seconds"] for leg in plan["legs"][:first_sweep_end])
                + float(profile.get("arrival_safety_margin_min", 15)) * 60
            )
            if required >= eti * 3600:
                reasons.append(
                    "mission_arrival_or_priority_sweep_after_geofence_eti_margin"
                )
                continue
        feasible.append((float(plan["legs"][0]["duration_seconds"]), depot, plan))

    if not feasible:
        if unsafe_wind:
            reasons.append("wind_or_gust_exceeds_depot_limit_forecast_unavailable")
        else:
            reasons.append("no_battery_safe_route_with_required_return_reserve")
        return ReconDecision(
            "NO_GO", tuple(reasons), priority, components, None, None, None
        )

    _, depot, plan = min(feasible, key=lambda item: (item[0], item[1].depot_id))
    reasons.append("earliest_arrival_feasible_depot_selected")
    if depot.synthetic:
        reasons.append("selected_depot_is_synthetic_demo_configuration")
    if plan["skipped_zones"] or plan["coverage_pct"] < 99.0:
        reasons.extend(plan["reasons"])
        if not plan["skipped_zones"]:
            reasons.append("estimated_swath_coverage_below_full_area")
        decision = "GO_REDUCED"
    else:
        decision = "GO"
    return ReconDecision(
        decision,
        tuple(reasons),
        priority,
        components,
        mission_type,
        depot.depot_id,
        plan,
    )


def wind_speed(vector: WindVector) -> float:
    return (vector.east_kmh**2 + vector.north_kmh**2) ** 0.5


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
