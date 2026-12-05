# Integration plan

## Current architecture

The active baseline is commit `1c169bc` on `feat/wildfire-intelligence`. The backend is FastAPI/Pydantic 2 with SQLAlchemy 2, Alembic, GeoAlchemy2, PostGIS, and a read-only versioned REST surface under `/api/v1`. Migrations `0001` through `0004` cover ingestion/catalog data, candidate clusters, industrial heat sources, and append-only Sentinel-2 burned-area estimates. `GET /incidents` returns candidate/watch items, active-fire observation geometry, evidence semantics, and the latest nullable burned-area estimate. `GET /live/alerts` polls the prototype's SQLite cursor store.

Catalog routes already expose detections, natural events, environmental observations, geofences, UAV depots, and industrial heat sources. Wind observations and depot/profile source data are persisted, but there is no spread projection, geofence threat/ETI endpoint, alert lifecycle engine, UAV recon assessment/planner, mission persistence, simulator, or SSE mission stream. The existing backend tests run with pytest and optional disposable PostgreSQL/PostGIS databases; Ruff is configured in `backend/pyproject.toml` and Compose currently starts only PostGIS and the API.

The local `main` and `origin/main` refs both point to `4b70fa5`; their tracked tree has no `frontend/` directory. The reusable frontend found in the available refs is on `origin/feat/oew-full-platform` at `4022303`. It is Next.js 14 App Router, React 18, TypeScript, Tailwind, Leaflet/react-leaflet, with existing `RadarMap`, `IncidentSidebar`, `OperationsDrawer`, `TimePlaybackBar`, an `AppShell`, route pages, a typed API module, auth context, and realtime stream hook. That frontend currently expects a different `/api/v1` backend with auth, alerts, spread, threats, and UAV mission routes. The integration will copy only its existing `frontend/` tree; it will not merge or replace the divergent backend from that branch.

## Gaps and integration points

- Reconcile the frontend API client and data types with the actual incident/catalog/live schemas while preserving the current backend response contract.
- Put the existing dashboard components on a usable default route without depending on the other branch's unavailable authentication service.
- Add only the backend decision-support and simulated UAV capabilities missing from this baseline, reusing its detections, candidate geometries, environment observations, geofences, depots, and burned-area estimates.
- Persist assessment/mission/event/telemetry state in versioned migrations, enforce simulated flags and battery-safe returns, and expose controls and resumable event delivery.
- Connect the dashboard to supported endpoints, expose honest empty/unavailable states for inputs not present, and keep any injected scenario explicitly synthetic.
- Add a Compose frontend service and exact local/demo instructions; leave secrets and downloaded/generated datasets out of Git.

## Phase sequence

1. Audit and this integration plan (complete).
2. Bring over the existing Next.js frontend only; adapt API client, dashboard, map layers, incident detail, and startup configuration.
3. Add pure wind/energy, spread/threat calculations, recon assessment, route planner, persistence, and deterministic mission simulation/SSE with tests and docs.
4. Wire existing frontend controls to the real simulated mission API and supported incident layers; add reconnect/error/loading states and a separate evaluation mode.
5. Run the current Soberanes imagery demo, database-enabled backend suite, frontend typecheck/lint/build, migration upgrade/downgrade checks, and a documented end-to-end workflow. Commit logical phases with report updates, then push the integration branch if remote authentication permits.

## Safety and data rules

Preserve the active wildfire branch as the integration base. Do not merge `main` over it, reset it, or transplant the other branch's backend. Thermal detections, candidate observation extent, modeled spread, Sentinel-2 estimate, and independent reference perimeter remain distinct. UAV behavior is simulation-only; no telemetry, synthetic detection, estimate, verification, or cause label may be presented as real evidence. Unknown measurements remain null with a reason.

## Current GitHub source

GitHub main at `7c2105f` contains a newer revision than the original local audit. Its frontend adds field reports, the team incident detail, charts, shared controls and role-specific map views. Keep those views and reconcile the shared map, shell, playback and types with the existing integration work. The operational dashboard uses the wildfire backend. The original administrative and account pages depend on the role-based service from main.

## Delivery status - 2026-12-05

The existing GitHub frontend is integrated in the `feat/oew-integrated-mvp` branch; it was not replaced with a second app. The root dashboard shares the existing Next.js route tree and map components. Its typed API client now uses this backend's incident/catalog schemas and controls the simulated mission API. Historical replay separates the Sentinel-2 estimate from its evaluation-only reference overlay.

Backend migrations `0005_reconnaissance` and `0006_recon_incident_identity` add persisted assessments, missions, telemetry/events, versioned recon configuration, and stable identity constraints. Routes now provide wind/spread/geofence screening, ground-team decision support, assessment, battery-safe route planning, simulation controls, polling, resumable SSE, depot/profile configuration, and guarded demo-only input injection. The demo uses a physically separate `oew_recon_demo` database. Mission events are deduplicated by mission state/reason; the existing `/live/alerts` feed remains limited to the real thermal detection pipeline so synthetic observations cannot enter it.

The implementation is verified with **96 backend tests passed and 2 skipped** in the isolated PostGIS Compose stack; the skipped cases need the unavailable mentor archive. The suite includes migration downgrade to `0004`, upgrade back to head, and Alembic metadata checking. Ruff lint/format, frontend lint/typecheck/build, and all three Playwright integration workflows pass. The HTTP demo returned `GO_REDUCED`, 85.52% estimated coverage, two synthetic replans, `LANDED`, and 859.1 Wh remaining against a 225 Wh reserve. The current Soberanes run remains 23,197.6199 ha, 88.6098% valid-pixel coverage, IoU 0.385397, precision 0.919284, recall 0.398895; 49.0918% of the reference is outside the processing window.

The remaining limits are the documented screening assumptions: no trained cause classifier, no terrain/fuel-coupled spread model, nullable crew latest-start when travel time is unconfigured, and no connection from simulated mission alerts into the real thermal-only `/live/alerts` feed. The two role/account-specific frontend flows still depend on the separate role-based service from upstream main; the integrated operational dashboard uses the OEW backend. See [the recon notes](recon.md), [frontend contract](frontend-recon-contract.md), and [demo guide](demo.md) for exact behavior and startup commands.
