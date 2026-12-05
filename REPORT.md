# Phase A · Wildfire label readiness

**4 December 2026 — Phase B supervised training is blocked.** The historical pilot contains one independently identified wildfire, the Soberanes Fire, and zero verified industrial or other non-fire incidents. The mentor snapshot adds zero verified incidents. The single identified fire falls entirely in the later holdout. The development period has zero verified examples of either class.

| Review cohort | Candidate clusters | Verified wildfire clusters | Independent wildfires | Verified industrial / other non-fire incidents | Uncertain clusters | Unverified clusters |
|---|---:|---:|---:|---:|---:|---:|
| Historical FIRMS, California and northern Algeria, August 2015 and August 2016 | 31 | 4 | 1 | 0 / 0 | 27 | 0 |
| Mentor snapshot, 26–30 November 2026 UTC | 14 | 0 | 0 | 0 / 0 | 0 | 14 |
| **Total** | **45** | **4** | **1** | **0 / 0** | **27** | **14** |

The number of distinct real-world incidents behind the 41 unresolved clusters is unknown. There are also zero independently documented agricultural or prescribed burns. The watch populations remain available for separate review, with 749 isolated historical detections (702 California, 47 Algeria) and 3,192 mentor detections. These 3,941 detections have no adjudicated labels and are outside the cluster totals.

## Mentor dataset recheck

The mentor label audit was re-run against the original local inputs and the stored `mentor.firms` snapshot. The result remains **14 candidate clusters, zero independently verified clusters, and zero eligible matches in the imported EONET event geometries**. The per-cluster diagnostic records source-field summaries and the exact matching limits/reason in [the mentor audit](docs/mentor-audit.md). No candidate was promoted. The detailed audit also records the input field inventory, parsing assumptions, incomplete regional reference coverage, and regional fire reports that are leads but do not identify any candidate incident.

The four accepted Soberanes clusters still share the same CAL FIRE/IRWIN incident ID and split group. Their separate cluster geometries remain grouped as **one official incident**. Phase A's training conclusion is unchanged: there is still one independent wildfire incident and no independently verified non-fire incident, so supervised classification is unsupported.

## Evidence and review decision

The California query included fires that started before August and were active during it. The August 2015 box yielded zero FIRMS detections, zero FRAP polygons and zero dated GeoMAC maps. The August 2016 box yielded 909 detections, two FRAP polygons and 70 GeoMAC perimeter records. Both years used the existing FPA-FOD point records (15 and 13 respectively). Neither year's point records matched a candidate. Algeria had 25 historical detections in 2015 and 22 in 2016, all isolated. The mentor database at migration `0003` contained 15,000 detections and 27,364 industrial inventory locations. Replaying its dated EONET audit found zero cluster matches.

For historical candidate discovery we used the existing 2 km and one-calendar-day margins to accommodate approximate pixel locations and day-resolution records. For this Soberanes review we required every cluster member's pixel center to fall inside both the CAL FIRE final perimeter during the documented fire interval and a GeoMAC infrared perimeter mapped on the observation's UTC date. The two incident products had to share an IRWIN ID. This conservative rule supports attribution of the whole cluster. It can leave genuine fire-edge detections unresolved. CAL FIRE documents the Soberanes wildfire from July 22 to October 13, 2016. [CAL FIRE incident record](https://www.fire.ca.gov/incidents/2016/7/22/soberanes-fire) · [FRAP data and limitations](https://www.fire.ca.gov/what-we-do/fire-resource-assessment-program/fire-perimeters) · [NIFC 2016 GeoMAC layer](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/Historic_Geomac_Perimeters_2016/FeatureServer/0)

For example, all five members of cluster `202ff9a7-96d7-52fb-a783-de881414d1ea` on August 18 fall inside FRAP polygon `230302d0-2ba7-46d0-b870-525ae2e9c7a9` and GeoMAC infrared map `2016/835`. Both identify incident `eb4671d6-4d4d-431a-a6a7-0b2c1a7fdf8a`. The other three accepted clusters carry that same ID. Of the 27 uncertain clusters, 24 had partial coverage in an infrared map and three had only same-day maps with an unknown mapping method. Verification applies retrospectively. The reviews record satellite member IDs, evidence references, checksums and rationale. GeoJSON ring repairs are recorded per match and original geometry is preserved in the source cache.

Formal incident and site identifiers, reference matches, centroid coordinates and flare proximity are outside the historical predictor allowlist. The 27,364 flare inventory locations supplied zero event labels. Review evidence stays with the annotation. Raw source extracts and mentor records stay in the existing ignored data directories.

## Additional data and the training decision

| Gap | Evidence required |
|---|---|
| Independent wildfires in development and holdout | Extend the FIRMS/perimeter sample across additional fires, years and regions. Use dated agency occurrence and progression records tied to individual observations. Further observations from Soberanes still contribute one independent fire. |
| Industrial and other non-fire causes | Obtain dated facility operating or flaring records with coordinates, operating intervals, activity and stable site IDs, or equivalent case-specific records for another thermal source. Multi-year FIRMS persistence and the World Bank inventory can identify sites for review. |
| Agricultural and prescribed burns | Obtain completed burn reports with actual burn dates and parcel or treatment geometry. Keep these causes identifiable in the review ledger. [California Air Resources Board reporting program](https://ww2.arb.ca.gov/our-work/programs/agricultural-prescribed-burning) |
| Northern Algeria and mentor coverage | Obtain dated regional fire-service incidents or EFFIS historical perimeter deliveries for the historical boxes and independent case records for the November 2026 mentor footprint. Historical MCD64A1 and Global Fire Atlas can corroborate burned area. They cannot establish fire cause alone. The historical cache has neither product, and no Earthdata token was configured in the project or host environment. |

The provisional minimum per modeled class is 30 independent training groups, 10 validation groups and 20 later test groups. The binary task lacks **40 development and 19 later wildfire groups**, plus **40 development and 20 later verified non-wildfire groups**. A cause-specific classifier also needs independent support for each cause it proposes to predict. No model was fitted and no performance metrics were computed.

## Reproduce the checkpoint

Run from the repository root with the project database running and the existing API image available. The first command checks existing receipts or acquires the ten public pilot extracts. A changed provider extract requires a fresh review against its checksum.

```powershell
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.ml.history fetch firms-DZ-2015 firms-DZ-2016 firms-US-2015 firms-US-2016 fpa-US-2015 fpa-US-2016 frap-US-2015 frap-US-2016 geomac-US-2015 geomac-US-2016
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.ml.history export --decisions app/ml/history/reviews/monterey-201608.jsonl
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.cli ml-audit --run-id 22171789-a4ca-5ca6-89e2-bc33904ee5c9
```

Two executions against the same cached inputs reproduced `data/reports/historical/pilot-v1/exports/history-v1-05dce1ee298998f9/`. This export contains the coverage counts, row-level features and annotations, weak matches, verified records, grouped split and provenance. The mentor replay produced `data/reports/ml/cluster-close-v1-55253b4aac396ee6/`. The audited review decisions live in [monterey-201608.jsonl](backend/app/ml/history/reviews/monterey-201608.jsonl).

Work started from `e205175` on `feat/wildfire-intelligence`. The checkpoint changes this report, the review ledger, `.env.example`, `backend/app/ml/history/{manifest.json,acquire.py,records.py,dataset.py}` and `backend/tests/test_ml_history.py`. It adds no database migration. Ruff lint and formatting passed. The full database-enabled suite passed 63 tests, including Alembic upgrade and schema consistency checks on disposable databases. Starlette emitted one dependency deprecation warning.

```powershell
docker compose run --rm --no-deps -e RUN_DB_TESTS=1 -v ./backend:/srv/backend:ro api sh -ec 'ruff check --no-cache . && ruff format --no-cache --check . && pytest -q -p no:cacheprovider'
```

## Phase B - burned-area imagery MVP

The mentor audit is committed separately before this phase. Phase B does not fit a classifier. It adds a distinct Sentinel-2 L2A dNBR screening pipeline, an append-only burned-area estimate table, nullable API output, and an explainable but uncalibrated fire-evidence heuristic. Cause remains `insufficient_evidence` unless separate evidence is linked.

The Soberanes demo groups the same four Phase A verified FIRMS clusters under one official CAL FIRE/IRWIN incident. It uses the 20 reviewed FIRMS points to form a convex-hull AOI and expands that AOI by 5 km for both search and processing. No official perimeter enters AOI creation, scene selection, cloud masking, or mask generation. The official FRAP perimeter is loaded only after the mask is produced, for evaluation and the map outline.

**Real run:** 23,197.6199 ha estimated from two 20 m Sentinel-2 tiles, with 0.955308 valid-pixel coverage. The selected pre scenes were 2016-06-24 (T10SEF, 0.226824% scene cloud) and 2016-07-14 (T10SFF, 6.199614%). Both post scenes were acquired 2016-10-22 (T10SEF, 41.037152%; T10SFF, 7.295629%). All used processing baseline 02.12. Scene-wide cloud percentage is recorded; SCL classes remove local invalid, shadow, cloud, cirrus and snow cells.

Compared with the full CAL FIRE FRAP perimeter (53,460.7063 ha, measured in EPSG:5070), the dNBR mask has 21,325.2071 ha intersection, 0.385397 IoU, 0.919284 mask precision and 0.398895 perimeter recall. Its area is 30,263.0864 ha below the reference. This is a screening result with substantial omission; it is not an authoritative burned boundary. The AOI is driven by thermal points, dNBR/NDVI thresholds are heuristic, and the estimate must not be used as a final impact total.

![Soberanes Sentinel-2 mask and evaluation reference](docs/assets/soberanes-evaluation.png)

The generated unsimplified estimate and its provenance are in the ignored output directory `data/reports/burned-area/soberanes-v1/`. It contains `soberanes-burned-area.geojson`, a separate reference-only GeoJSON, the full evaluation JSON, and the SVG map. The committed SVG and PNG above are the display artifacts; map simplification does not change stored geometry, area, or evaluation.

The API processor stores nullable area/geometry, scene metadata, resolution, valid coverage, method version, quality flags, provenance, and append-only estimate versions. Reprocessing an identical scene pair is idempotent; new source scenes create a new row and keep earlier versions. The `/incidents` response distinguishes `candidate_boundary_geojson` (observation centers) from `burned_area.burned_area_geojson` (image mask). Unknown area remains null with a reason such as `no_post_event_scene`, `clouded_imagery`, `insufficient_valid_pixels`, or `empty_mask`.

Dependencies added: Rasterio 1.5.2 for COG window reads, SCL/NBR processing and polygonization; pyproj 3.8.0 for UTM and equal-area projection; `libexpat1` for Rasterio's manylinux wheel. Existing NumPy and Shapely are reused. Planetary Computer's STAC and Sentinel-2 collection token endpoints are public; no user credential or `.env` variable is needed. The short-lived SAS token stays in memory. Network access is required to search and read the COG assets.

The demo command from the repository root, after rebuilding the API image, is:

```powershell
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.imagery.soberanes_demo --root /data/reports/historical/pilot-v1 --output /data/reports/burned-area/soberanes-v1
```

For this run, `docker compose build api` could not reinstall the existing pinned `fastapi==0.129.2` from the configured package index. I ran against the already-installed API image with the pinned Linux Rasterio/pyproj wheels and `libexpat1` provided from ignored `data/reports/burned-area/` paths. The successful command was:

```powershell
docker compose run --rm --no-deps -e PYTHONPATH=/data/reports/burned-area/dev-deps:/srv/backend -e LD_LIBRARY_PATH=/data/reports/burned-area/dev-deps/usr/lib/x86_64-linux-gnu -v ./backend:/srv/backend:ro api python -m app.imagery.soberanes_demo --root /data/reports/historical/pilot-v1 --output /data/reports/burned-area/soberanes-v1
```

The full database-enabled suite passed **73 tests**. Ruff check and format check passed. Alembic upgrade and schema consistency checks passed on disposable database fixtures. Starlette emitted one existing anyio deprecation warning.

```powershell
docker compose run --rm --no-deps -e RUN_DB_TESTS=1 -e PYTHONPATH=/data/reports/burned-area/dev-deps:/srv/backend -e LD_LIBRARY_PATH=/data/reports/burned-area/dev-deps/usr/lib/x86_64-linux-gnu -v ./backend:/srv/backend:ro api sh -ec 'ruff check --no-cache . && ruff format --no-cache --check . && pytest -q -p no:cacheprovider'
```

## Integration branch audit - 2026-12-05

Started `feat/oew-integrated-mvp` from the clean wildfire branch at `1c169bc`, preserving the Phase A and Phase B commits. The current `main` and `origin/main` refs both point to `4b70fa5`, whose tracked files contain no frontend directory. A reusable Next.js 14 / React 18 / TypeScript / Tailwind / Leaflet application exists in the available `origin/feat/oew-full-platform` ref. It includes a radar map, incident sidebar, operations drawer, playback bar, app shell, typed API module and realtime hook. Its client currently targets a different backend contract, so only the frontend tree is an integration source; its backend is not being merged.

The current backend already provides detections, natural events, environmental observations, geofences, depots, industrial sources, candidate/watch incidents, burned-area estimates, and cursor-based live alert polling. It does not yet provide spread/threat/ETI outputs, alert lifecycle storage, UAV assessment/planning, mission telemetry or SSE controls. Compose currently runs only PostGIS and FastAPI. See [integration plan](docs/integration-plan.md) for the architecture and phases.

This audit checkpoint contains no application behavior changes. Next: import the existing frontend files only and adapt the dashboard to the current API before adding the missing simulation backend.

### Existing frontend brought into the integration branch

Copied only the reusable `frontend/` directory from the locally available `origin/feat/oew-full-platform` source into this branch; no backend, migrations, or compose configuration from that branch were copied. The existing app is a Next.js App Router dashboard with the RadarMap, IncidentSidebar, OperationsDrawer, TimePlaybackBar, responsive shell, route pages, typed API client, theme, and auth/realtime helpers. `npm.cmd ci` installed its locked dependencies and `npm.cmd run typecheck` passed. The client currently calls auth, alert, spread, and UAV routes absent from this backend, so its operational page still needs API adaptation before it is runnable against this project's service. The install also warned that the pinned Next.js 14.2.21 has a published security advisory; dependency versions will be reviewed before the final build.

### Working integration checkpoint

The integration branch already contained ongoing backend, simulator and dashboard changes when this pass began. Preserved those files before reconciling the current GitHub frontend. The cached main ref was stale. GitHub main at 7c2105f contains the Next.js App Router frontend, including the newer role dashboards, team routes, shared charts, Leaflet map and typed API client. Initial local tests passed 86 with nine database tests skipped. TypeScript passed. The initial lint run found 17 errors. The next checkpoint imports the frontend delta and tests the actual API workflow.

### Frontend source reconciliation

Imported the current main frontend source at `7c2105f1e07a`. Preserved its role-specific views, styling, shared components, map, and API client. Reconciled the shared map, theme shell, playback controls and domain types, and connected the integration dashboard to the root route. The dashboard and the role views share one Next.js application. TypeScript passed after reconciliation. The first database run exposed a migration seed parsing error and differences between the migration and SQLAlchemy metadata. The next checkpoint verifies the schema on disposable PostGIS databases.

### Soberanes reproduction and coverage correction

Ran the historical estimator against Sentinel-2 on this branch, first with the existing estimator, then after correcting double-counted valid pixels in overlapping tiles. The current estimate is 23,197.6199 ha with 88.6098% valid AOI coverage, IoU 0.385397, precision 0.919284 and recall 0.398895. About 49.09% of the reference lies outside the processing AOI. The new diagnostic SVG and two independent historical replay layers are derived from that run. Full-resolution metrics precede display simplification. The corrected PostGIS migration also passed the existing database-enabled suite (95 tests). Next checkpoint exercises mission creation, playback, adaptive events and browser controls.

## Integrated MVP verification - 2026-12-05

Completed the existing frontend/backend/UAV integration on `feat/oew-integrated-mvp`. The existing Next.js app from current GitHub main remains the single frontend. Its integrated dashboard uses the backend's typed incident/catalog APIs and distinct map layers for FIRMS points, candidate observation extent, satellite estimate, evaluation-only reference, spread horizons, geofences, depots, and simulated UAV telemetry. Team/admin/account pages remain in the same route tree; their upstream role service is separate from the OEW operational API.

Backend migrations `0005_reconnaissance` and `0006_recon_incident_identity` provide persisted recon settings, assessments, missions, telemetry/event journals, and stable candidate identity. Added spread and geofence/ETI screens, ground-support timing, explainable `GO`/`GO_REDUCED`/`HOLD`/`NO_GO` assessments, WGS84 wind/energy planning, battery-safe survey routes, simulated control and telemetry, adaptive replanning, SSE cursor resume, versioned configuration, and injection guarded to the physically separate `oew_recon_demo` database. Synthetic observations remain in mission event records and do not enter FIRMS detections, verification, labels, or the real thermal-only `/live/alerts` feed. Mission alerts are deduplicated by mission state/reason and newly threatened geofence.

Added `compose.demo.yml`, the reproducible [demo guide](docs/demo.md), [recon model notes](docs/recon.md), the [frontend/API contract](docs/frontend-recon-contract.md), environment placeholders, and three Playwright workflows. The demo compose ports can be changed with `OEW_DEMO_API_PORT` and `OEW_DEMO_FRONTEND_PORT`. Docker context and Git ignore pytest scratch folders so local test artifacts do not interfere with image builds or commits.

### Verification commands and results

The isolated PostGIS/API/frontend stack built and started; Alembic reached `0006 (head)`. The complete database-enabled backend suite passed **96 tests, 2 skipped**. The two skips are mentor-data cases because the supplied mentor archive is unavailable in this workspace. The suite includes the recon API flow, duplicate active mission check, mission simulation, telemetry/event/SSE cursor assertions, PostGIS-backed migration upgrade, downgrade to `0004`, re-upgrade to head, and schema comparison. A first run surfaced the demo CORS override omitting the standard localhost origin; the allowlist now retains both normal and configurable demo UI origins.

```powershell
docker compose -p oew-recon-verify-20261205 -f docker-compose.yml -f compose.demo.yml exec -e RUN_DB_TESTS=1 api pytest -q -p no:cacheprovider
```

Ruff check passed and Ruff format reported 82 files already formatted. `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` all passed. The production frontend image also built successfully. Playwright passed all **3** workflows: historical/evaluation layer separation, operator mission controls with adaptive return, and mobile/empty/error states.

```powershell
cd backend
.venv/Scripts/ruff.exe check app tests
.venv/Scripts/ruff.exe format --check app tests
cd ../frontend
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
$env:OEW_DEMO_URL='http://127.0.0.1:13100'
npm.cmd run test:e2e
```

The HTTP scenario runner returned `GO_REDUCED`, planned coverage **85.52%**, horizons at 1/3/6 hours, final state `LANDED`, battery **859.1 Wh** against a **225 Wh** reserve, 4 telemetry samples, 17 events, and the synthetic detection and wind replans.

```powershell
docker compose -p oew-recon-verify-20261205 -f docker-compose.yml -f compose.demo.yml exec api python -m app.recon.demo --url http://127.0.0.1:8000/api/v1/
```

The historical Soberanes estimate remains **23,197.6199 ha**, valid-pixel coverage **88.6098%**, IoU **0.385397**, precision **0.919284**, and recall **0.398895**. It is a screening estimate with substantial omission; almost half of the reference area is outside the thermal-derived processing window. Shapely and Starlette emitted deprecation warnings, but no check failed after the CORS adjustment. The remaining model limits and startup commands are in [the integration plan](docs/integration-plan.md) and [demo guide](docs/demo.md). Next release step: commit the final integration changes and push this branch if GitHub accepts the configured credentials.
