# REST contract v1

Prefix every route with `/api/v1`. Swagger is at `/docs` and the machine-readable schema at `/openapi.json`. Use the latter for TypeScript client generation. Public objects expose source identifiers and raw_id audit references. Raw payloads and private run metadata stay in the database.

| Method and path | Result and filters |
|---|---|
| GET /health | Process status and optional source configuration |
| GET /health/database | Database, PostGIS and run table availability |
| GET /ingestion/runs | Newest runs first |
| GET /ingestion/runs/{run_id} | UUID, provenance, timestamps, status, counters and safe summary |
| GET /detections | Time, box, satellite, confidence label or numeric confidence_min/max, frp_min/max in MW |
| GET /detections/{detection_id} | One detection, optionally disambiguated by source |
| GET /events | Time, box and exact category ID. One observation must satisfy both spatial and temporal filters. All observations of each matching event are returned |
| GET /environmental-observations | Time, box and grid_id |
| GET /geofences | Box, protected polygons |
| GET /depots | Box, simulated specifications |
| GET /industrial-heat-sources | Known industrial gas-flare sites; bbox and active_year filters |
| GET /clustering/runs | Paginated snapshots, newest first, optionally filtered by source. Includes parameters, counts, skip reasons and distributions |
| GET /clusters | Paginated candidate summaries for one snapshot, largest first. Optional source and run_id |
| GET /clusters/{cluster_id} | Summary plus members with detection_id and core or border role. Optional source and run_id |
| GET /incidents | Unified incidents for one DBSCAN snapshot: candidate clusters and one-detection watch incidents for all noise points |
| GET /live/alerts | Live prototype alerts; each item includes the same canonical record in its `incident` property |
| POST /ingestion/import/mentor-dataset | Synchronous local import, one run per file |

Collections return `{items, total, limit, offset}`. Default limit 50, maximum 200, offset starts at zero. Original observation collections follow insertion IDs. All collections accept exact source. Times use offset-aware ISO strings, inclusive start and exclusive end. Encode a literal plus as %2B. Numeric bounds are inclusive. Missing values do not match a range. Use bbox=west,south,east,north for intersections, splitting antimeridian queries. GeoJSON geometry is always longitude first. Nullable measurements must remain distinct from zero.

## Candidate thermal clusters

Use the [cluster CLI](clustering.md) to compute results. All clustering routes are GET only. Start with `GET /api/v1/clustering/runs?source=mentor.firms`. Pass the returned run_id to both list and detail requests for consistent paging. Omitting it selects the newest matching snapshot. A missing snapshot or candidate returns 404. A completed all-noise run returns an empty candidate page.

Each item contains kind, cluster_id, run metadata (ID, source, creation time, algorithm and parameters), detection_count, a GeoJSON center, bbox, first_at, last_at, duration_seconds, frp_count, mean_frp_mw and max_frp_mw. The kind is always candidate_thermal_cluster. The box is [west, south, east, north]. West greater than east denotes antimeridian crossing. Draw an observation extent only. Detail returns the entire members array, which can be large. Resolve a member through the detection endpoint with its run source. Noise and skipped counts are in the run summary.

## Incident contract

Use `GET /api/v1/incidents?source=mentor.firms` for the map/feed view. Select a `run_id` from `/clustering/runs` to pin the result to one immutable snapshot. The response uses the normal `{items,total,limit,offset}` envelope. Each item has a stable `incident_id`, `source`, `run_id`, optional `cluster_id`, `status` (`candidate` or `watch`), GeoJSON `center`, `bbox`, acquisition bounds, and `detection_count`. DBSCAN core/border members make a candidate; each `noise` assignment is retained as an individual one-detection watch item. Invalid/skipped rows are not incidents.

`features` is versioned (`cluster-close-v1`) and separates `thermal`, `environment`, and `geography`. Fields without available source data remain null. `industrial_context.nearest_source` and `features.geography.nearest_industrial_site_km` are populated when the reference layer has been imported. The `classification` object explicitly reports `not_trained`, with null label, probabilities, and model version. `assessment` is a transparent 0-100 observation-support rule with its components and uncertainty; it is not a probability or a verified cause. Reference status is `not_evaluated` for the DBSCAN catalog. The `/live/alerts` endpoint keeps its existing alert envelope and legacy fields, with the same canonical shape nested under `incident`; merge notifications have `incident: null`.

Each incident also includes `candidate_boundary_geojson`, whose `candidate_boundary_role` is always `active_fire_observation_extent`. It is an extent of FIRMS detection centers only. Draw it as a separate observation layer; never treat it as burned area. `detection_count` is the active-fire count and `source` identifies the source feed.

`fire_evidence.evidence` contains `evidence_score` (0-100), an uncalibrated, explainable heuristic, its `tier`, `confidence_reasons[]`, and `missing_evidence[]`. This is not a probability and does not promote an incident status. `fire_evidence.cause.status` remains `insufficient_evidence` unless a separate cause evidence workflow is added. Industrial proximity does not set cause.

`burned_area` is separate from the observation extent. It returns nullable `burned_area_ha`, `burned_area_geojson`, `pre_scene`, `post_scene`, `resolution_m`, `valid_pixel_coverage`, `quality_flags[]`, `reason`, `method_version`, `estimate_version`, provenance and `last_updated`. A null area means unknown; consult `reason` (for example `imagery_not_processed`, `no_post_event_scene`, `clouded_imagery`, `insufficient_valid_pixels`, or `empty_mask`). Do not convert null to zero or display the cluster observation extent as the burned-area polygon.

Sentinel-2 Level-2A estimates are generated by the separate dNBR pipeline documented in [burned-area processing](burned_area.md). Public Planetary Computer access requires no user API key; the collection SAS token is held in memory and signed asset URLs are never included in API responses or stored. Each changed scene pair creates a new estimate version while identical inputs are idempotent. Older versions remain in the database for audit.

Industrial-source items expose a Point geometry, stable source ID, country, active years, per-year source reports, release, URL, and attribution. Example: `/api/v1/industrial-heat-sources?bbox=-125,32,-117,42&active_year=2015`.

## Catalog example

```ts
const query = new URLSearchParams({
  source: "mentor.firms", bbox: "4,36,5,37", frp_min: "20", limit: "25"
})
const response = await fetch(baseUrl + "/api/v1/detections?" + query)
if (!response.ok) throw new Error("Catalog request failed " + response.status)
const { items, total } = await response.json()
```

Errors have a detail field. Expect 403 for disabled or unauthorized imports, 404 for absent IDs, 409 for ambiguous IDs, 422 for invalid parameters and 503 for database or source failure. A failed import response includes run IDs when available. Inspect individual runs even on HTTP 200.

Compose binds only to loopback. CORS_ORIGINS is a JSON array of exact browser origins, initially http://localhost:3000. Browser CORS allows GET. Keep ADMIN_IMPORT_TOKEN empty unless deliberately enabling local POST. Set a long random token, restart, and send it in X-Import-Token using an admin client or Swagger authorization. Never embed it in frontend code. CLI imports need local database access and bypass the HTTP guard. Before public deployment add TLS, real administrator authorization, least-privilege database roles, rate limits and a review of location and audit exposure. CORS alone cannot authorize access.
