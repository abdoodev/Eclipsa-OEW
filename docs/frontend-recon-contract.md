# Frontend and reconnaissance API contract

This contract describes the integrated dashboard's current API calls. The API base path is `/api/v1`; set `NEXT_PUBLIC_API_URL` to the full base, for example `http://localhost:8000/api/v1`. The default Compose service is at `http://localhost:8000/api/v1`; the isolated synthetic demo maps to `http://localhost:8100/api/v1` and the dashboard to port 3100.

## Incident and map data

| Method and path | Purpose |
|---|---|
| `GET /health` | API status. |
| `GET /detections?limit=200&offset=0` | Individual active-fire observations. |
| `GET /incidents?limit=200&status=candidate` | Candidate snapshots and watch detections. `candidate_boundary_geojson` is an observation footprint. |
| `GET /industrial-heat-sources?limit=200` | Industrial context points. Proximity is not a cause label. |
| `GET /geofences?limit=200` | Geofence polygons. |
| `GET /recon/depots` | Simulated depot locations and current profile summary. |
| `GET /incidents/{cluster_id}/spread?run_id={uuid}` | Wind, 1/3/6 hour screening geometries and geofence threats. |
| `GET /incidents/{cluster_id}/ground-support?run_id={uuid}` | ETI and nullable latest-start/staging decision support. |
| `GET /demo/soberanes` | Static historical replay with FIRMS points and the separate estimated burned-area layer. |
| `GET /demo/soberanes/evaluation` | Separate evaluation overlay; the UI requests it only when the evaluation layer is turned on. |

The Soberanes reference is not part of the default historical replay. It is loaded through the evaluation endpoint after the estimate has already been generated. It must not be used to seed or tune the estimate.

## Assessment and mission lifecycle

### Assess

```http
POST /incidents/{cluster_id}/recon/assess?run_id={uuid}
```

Example response (IDs and geometry abbreviated):

```json
{
  "simulated": true,
  "synthetic_input": true,
  "assessment_id": "{assessment-uuid}",
  "run_id": "{run-uuid}",
  "cluster_id": "{cluster-uuid}",
  "decision": "GO_REDUCED",
  "reasons": ["priority_is_a_transparent_weighted_queue_score_not_a_probability"],
  "priority_score": 0.61,
  "priority_components": {"threat": 0.0, "uncertainty": 1.0, "growth_observation_volume_proxy": 0.12, "staleness": 1.0},
  "mission_type": "VERIFY",
  "selected_depot": "synthetic-demo-depot",
  "plan": {"coverage_pct": 86.4, "reserve_wh": 225.0, "route": {"type": "LineString"}},
  "wind": {"source": "synthetic demo wind", "wind_speed_kmh": 10.0, "wind_from_deg": 270, "wind_to_deg": 90, "synthetic": true},
  "threats": [],
  "hold_until": null,
  "created_at": "2026-12-05T12:00:00Z"
}
```

`decision` is `GO`, `GO_REDUCED`, `HOLD`, or `NO_GO`. The score is a prioritization aid, not probability. Only `GO` and `GO_REDUCED` allow mission creation.

### Create and inspect

```http
POST /recon/assessments/{assessment_id}/mission
POST /recon/missions
GET  /recon/missions/{mission_id}
GET  /incidents/{cluster_id}/recon/mission?run_id={uuid}
```

The frontend uses the first route with no body. The compatible collection route accepts `{"assessment_id":"{assessment-uuid}"}`. Both return 201 with `mission_id`, `state`, route/legs, `coverage_pct`, `energy_plan`, `simulated: true`, `synthetic_input`, `allowed_actions`, and timestamps. A duplicate active mission returns 409. A missing assessment or mission returns 404; an assessment that does not permit launch returns 409.

### Controls

| Method and path | Request | Behavior |
|---|---|---|
| `POST /recon/missions/{id}/start` | no body | Starts a planned simulation. |
| `POST /recon/missions/{id}/pause` | no body | Pauses an active route. |
| `POST /recon/missions/{id}/resume` | no body | Resumes a paused route. |
| `POST /recon/missions/{id}/abort` | no body | Ends the simulation as aborted. |
| `POST /recon/missions/{id}/speed` | `{"multiplier": 2}` | Sets a speed from 0.25 to 20. |
| `POST /recon/missions/{id}/tick?seconds=12` | no body | Deterministically advances simulated seconds; useful in automated tests. |

Each control returns the updated mission. Illegal state changes return 409; invalid values return 422. The UI should render controls from `allowed_actions`, not infer them from a local state table.

### Telemetry, event polling, and SSE

```http
GET /recon/missions/{id}/telemetry?since=0&limit=500
GET /recon/missions/{id}/events?since=0&limit=500
GET /recon/missions/{id}/telemetry/stream?since=0
GET /recon/missions/{id}/stream?since=0  (compatible alias)
```

Polling responses are `{ "items": [...], "next_cursor": number }`. Telemetry has an increasing numeric `id`, GeoJSON `position`, simulated time, altitude/speed/heading, battery, state, and `simulated: true` plus `synthetic`.

The SSE endpoint is `text/event-stream`. It accepts the query cursor or the standard `Last-Event-ID` header, reconnects from the larger cursor, sends a heartbeat comment while idle, and closes after terminal state. Each frame is an event journal entry:

```text
id: 17
event: replan
data: {"reason":"synthetic_wind","state":"RETURNING","simulated":true,"synthetic":true}
```

Event data also carries `simulated: true` and the mission's `synthetic` flag. The dashboard reconnects with `EventSource` and polls mission/telemetry/events every three seconds as a recovery path. Stream events trigger a refresh; polling cursors prevent duplicate records.

## State machine and enums

Mission states are `PLANNED`, `ENROUTE`, `SWEEPING`, `RETURNING`, `LANDED`, `GROUNDED`, `ABORTED`, and `EMERGENCY_LANDING`. Pause is represented by `paused: true` on an active state. Terminal states have no allowed actions. `HOLD` is an assessment result, not a mission state.

Assessment decisions are `GO`, `GO_REDUCED`, `HOLD`, and `NO_GO`. Reason codes are returned as strings in `reasons`; current examples include `no_active_depot_available`, `active_mission_already_exists`, `no_battery_safe_route_with_required_return_reserve`, `wind_or_gust_exceeds_depot_limit_forecast_unavailable`, `mission_arrival_or_priority_sweep_after_geofence_eti_margin`, `selected_depot_is_synthetic_demo_configuration`, and `current_wind_unavailable_or_stale_recheck_before_launch`.

Mission event names include `mission_planned`, `state_change`, `telemetry`, `replan`, `alert`, `mission_aborted`, and `simulation_speed_changed`. New event names may be added without changing the cursor/frame envelope.

## Depot and profile configuration

```http
GET /recon/depots
PUT /recon/depots
GET /recon/profile
PUT /recon/profile
```

Writes require `X-Import-Token: <ADMIN_IMPORT_TOKEN>` and an optimistic version. Depot body:

```json
{"depot_id":"north","name":"North depot","longitude":-121.64,"latitude":36.25,"max_sustained_wind_kmh":35,"max_gust_kmh":45,"active":true,"version":0}
```

Profile updates include the current `version` and all validated flight settings, such as airspeed, battery capacity, cruise power, sensor swath, return reserve, return safety factor, minimum ground speed, lane overlap, takeoff/landing overhead, coverage cap, and arrival margin. Stale versions return 409. Invalid/extra fields return 422.

## Synthetic injection

```http
POST /recon/missions/{id}/demo-input
```

Allowed only when both `RECON_DEMO_ENABLED=true` and `POSTGRES_DB=oew_recon_demo`, and only for an active scenario mission. Request kinds are `wind`, `detection`, `depot_limit`, and `geofence`. Example wind input:

```json
{"kind":"wind","wind_speed_kmh":10,"wind_from_deg":270,"gust_kmh":55}
```

The server labels the updated inputs, events, and telemetry synthetic. Injection is disabled on the regular Compose database (403); an inactive/non-demo mission returns 409; malformed inputs return 422. Synthetic points are constrained to the isolated scenario vicinity. They cannot create verified incidents or labels.

## Frontend display and errors

The map keeps individual detections, candidate observation footprints, satellite burned-area estimates, evaluation references, wind projections, geofences, depots, and simulated UAV routes in separate layers. Every mission panel identifies simulated telemetry and synthetic scenario data. Loading, empty, and API-unavailable states are surfaced; spread can be unavailable independently of the incident list. Error payloads use FastAPI's `detail`; the UI displays the HTTP status and detail. Common statuses are 404 (unknown ID), 409 (invalid/duplicate state), 422 (validation), 403 (disabled/unauthorized configuration), and 503 (database or current wind unavailable).
