# Wind decision support and simulated reconnaissance

## Scope and labels

This module provides bounded decision support. A candidate incident is formed from linked FIRMS thermal observations. Its observation footprint is not a confirmed fire perimeter. Wind projections, geofence impacts, and estimated time to impact (ETI) are model outputs, not exact fire behavior or tactical instructions. Every UAV mission and telemetry sample is simulated; the service has no hardware or flight-control integration.

The API uses `simulated: true` for mission and telemetry records. Synthetic demo inputs and configuration also carry `synthetic: true` or `synthetic_input: true`. They are accepted only by the isolated demo database described in [the demo guide](demo.md).

## Spread and geofence screening

`GET /api/v1/incidents/{cluster_id}/spread?run_id=...` obtains the latest supported wind snapshot, converts meteorological wind-from direction to a downwind vector, and returns 1, 3, and 6 hour bounded wind ellipses. The output includes area, head distance, spread-rate proxy, wind timestamp/source, method version, and a disclaimer. It currently fixes slope at 0 degrees and fuel dryness at 0.5; the model does not sample local terrain or fuel moisture.

Each known geofence is evaluated against the current candidate and projected horizons. The result includes whether it intersects now or by each horizon, distance, downwind bearing, and an approximate ETI when the geometry is in the modeled corridor. ETI is nullable when this geometric screen cannot support a value.

`GET /api/v1/incidents/{cluster_id}/ground-support` adds a latest-start estimate using `CREW_TRAVEL_MINUTES`. If travel time or ETI is unavailable, it returns `latest_start: null` with a reason. A possible upwind staging point is returned only when a geometric candidate can be formed; access, terrain, ownership, and field conditions are not checked.

## Reconnaissance assessment

`POST /api/v1/incidents/{cluster_id}/recon/assess?run_id=...` records an assessment against the selected clustering run. Decisions are:

| Decision | Meaning |
|---|---|
| `GO` | A route was planned and estimated swath coverage is at least 99%, with return reserve preserved. |
| `GO_REDUCED` | A battery-safe route exists, but the sweep is truncated or estimated coverage is below 99%. |
| `HOLD` | A temporary condition, such as missing current wind, should be checked again before launch. |
| `NO_GO` | No safe route/depot is available, the mission conflicts with an active mission, or other blocking rules apply. |

The returned `priority_score` is a queue score, not a probability. Its transparent weighted components are threat (default weight 0.4), uncertainty (0.3), observation-volume growth proxy (0.2), and staleness (0.1). The fire-evidence input is an uncalibrated heuristic; model confidence is not available. The response includes reason codes, selected depot, wind, geofence threats, and a plan when one is feasible.

Mission creation is permitted only for `GO` or `GO_REDUCED`. One active mission per candidate is enforced by application checks and a database uniqueness constraint. Duplicate creation returns HTTP 409.

## Route and energy model

The planner projects the coverage geometry into a local azimuthal-equidistant CRS, builds clipped head/flank/rear survey lanes, and orders head-first passes. Lane spacing uses sensor swath and configured overlap. Transfer legs do not count as sensor coverage. Routes exceeding the configured coverage area are capped and labeled.

For each leg, the simulator solves a wind triangle using WGS84 geodesics. Crosswind beyond airspeed or ground speed below the configured minimum makes a leg infeasible. Energy is estimated as configured cruise power multiplied by leg duration. A sweep segment is accepted only if the remaining battery can cover that segment and a return leg with the safety factor while retaining the reserve fraction. Takeoff/landing overhead is included in the initial plan. These are explicit engineering assumptions for a demo profile, not measured aircraft performance.

## Mission states and controls

```mermaid
stateDiagram-v2
    [*] --> PLANNED
    PLANNED --> ENROUTE: start
    PLANNED --> GROUNDED: unsafe before launch
    ENROUTE --> SWEEPING: survey begins
    ENROUTE --> RETURNING: wind / battery / operator
    SWEEPING --> RETURNING: wind / battery / operator
    RETURNING --> LANDED: home reached
    ENROUTE --> EMERGENCY_LANDING: return infeasible
    SWEEPING --> EMERGENCY_LANDING: return infeasible
    PLANNED --> ABORTED: abort
    ENROUTE --> ABORTED: abort
    SWEEPING --> ABORTED: abort
```

Pause/resume is a separate flag on active flight states. `allowed_actions` in each mission response is the authority for currently available UI controls. The simulation clock advances missions when `RECON_CLOCK_ENABLED=true`; `POST .../tick?seconds=...` is also available for deterministic manual replay and testing. Speed multipliers are bounded from 0.25× to 20×.

The worker checks wind, depot availability/limits, new nearby observations, geofence changes, and remaining return reserve. It emits a replan record with the reason and input snapshot. It uses configured wind hysteresis and polling intervals to avoid repeated changes. If a safe survey cannot be replanned, it returns to base when the remaining energy allows; otherwise it records an emergency-landing state. A wind change beyond limits before takeoff grounds the mission.

The route sensor swath may create `simulated_uav` observation events when an existing member falls inside a survey pass. Those events remain in the mission journal; they are not inserted into FIRMS detections, verification records, training labels, or incident cause fields. Mission alerts are event records with deduplication for repeated geofence/state reasons; they do not assert a verified incident.

## API and configuration

All routes are under `/api/v1`; full request/response examples and error handling are in [the frontend contract](frontend-recon-contract.md). The operator dashboard uses the API base URL from `NEXT_PUBLIC_API_URL`. `RECON_DEMO_ENABLED` is false by default. Depot/profile updates require the configured `X-Import-Token` and optimistic version match. Never enable synthetic injection on the operational database.

## Limits

Wind is a single spatial snapshot applied at the depot and incident. The route planner uses a simplified local projection, estimated area swaths, and one UAV profile. Spread ignores terrain and fuel variation. ETI is a centerline geometry screen. Staging does not test roads or legal access. The model does not estimate suppression effectiveness, fireline safety, aircraft certification, or real flight capability. Field personnel must rely on current authoritative information and their own operational procedures.
