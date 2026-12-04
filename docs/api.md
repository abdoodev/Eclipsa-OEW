# REST contract v1

Prefix every route with `/api/v1`. Swagger is at `/docs` and the machine-readable schema at `/openapi.json`. Use the latter for TypeScript client generation. Public objects expose source identifiers and raw_id audit references. Raw payloads and private run metadata stay in the database.

| Method and path | Result and filters |
|---|---|
| POST /auth/register | Public citizen registration; creates a pending account until email verification is available |
| POST /auth/login | Login with email, password and selected role; returns a short-lived bearer token |
| GET /auth/me | Current verified account for a valid bearer token |
| GET /health | Process status and optional source configuration |
| GET /health/database | Database, PostGIS and run table availability |
| GET /ingestion/runs | Admin only; newest runs first |
| GET /ingestion/runs/{run_id} | Admin only; UUID, provenance, timestamps, status, counters and safe summary |
| GET /detections | Admin only; time, box, satellite, confidence label or numeric confidence_min/max, frp_min/max in MW |
| GET /detections/{detection_id} | Admin only; one detection, optionally disambiguated by source |
| GET /events | Admin only; time, box and exact category ID. One observation must satisfy both spatial and temporal filters |
| GET /environmental-observations | Admin only; time, box and grid_id |
| GET /geofences | Admin only; box, protected polygons |
| GET /depots | Admin only; box, simulated specifications |
| GET /clustering/runs | Admin only; paginated snapshots, newest first |
| GET /clusters | Admin only; paginated candidate summaries |
| GET /clusters/{cluster_id} | Admin only; summary plus members |
| POST /ingestion/import/mentor-dataset | Synchronous local import, one run per file |

Collections return `{items, total, limit, offset}`. Default limit 50, maximum 200, offset starts at zero. Original observation collections follow insertion IDs. All collections accept exact source. Times use offset-aware ISO strings, inclusive start and exclusive end. Encode a literal plus as %2B. Numeric bounds are inclusive. Missing values do not match a range. Use bbox=west,south,east,north for intersections, splitting antimeridian queries. GeoJSON geometry is always longitude first. Nullable measurements must remain distinct from zero.

## Candidate thermal clusters

Use the [cluster CLI](clustering.md) to compute results. All clustering routes are GET only. Start with `GET /api/v1/clustering/runs?source=mentor.firms`. Pass the returned run_id to both list and detail requests for consistent paging. Omitting it selects the newest matching snapshot. A missing snapshot or candidate returns 404. A completed all-noise run returns an empty candidate page.

Each item contains kind, cluster_id, run metadata (ID, source, creation time, algorithm and parameters), detection_count, a GeoJSON center, bbox, first_at, last_at, duration_seconds, frp_count, mean_frp_mw and max_frp_mw. The kind is always candidate_thermal_cluster. The box is [west, south, east, north]. West greater than east denotes antimeridian crossing. Draw an observation extent only. Detail returns the entire members array, which can be large. Resolve a member through the detection endpoint with its run source. Noise and skipped counts are in the run summary.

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

## Authentication

The three roles are `admin`, `rescue`, and `citizen`. `POST /api/v1/auth/register` accepts an email and a password of at least 12 characters; the server always assigns the `citizen` role. It creates a pending, unverified user. Email delivery and verification are not implemented, so pending accounts cannot sign in. There are no default or demo users. Administrator and rescue accounts require authorized provisioning; no user-management endpoint currently exists.

Set `AUTH_TOKEN_SECRET` to a unique random value of at least 32 characters. `POST /api/v1/auth/login` accepts `email`, `password`, and selected `role`. Credentials must match an active, verified account and the role. Success returns a short-lived bearer token. Use it with `GET /api/v1/auth/me` to check the identity. The frontend stores the token in browser `sessionStorage`.

All catalog, cluster, and ingestion-history routes require the `admin` role. Rescue assignment data and published public data do not exist yet, so those interfaces receive no catalog records. The citizen role cannot read raw observations. The import endpoint retains its existing `X-Import-Token` guard and also requires admin authentication. Role-specific screens do not replace backend authorization.

This authentication system is not production-ready: email verification, administrator/rescue account provisioning, password reset, rate limiting, and role-scoped rescue/public data endpoints remain unimplemented.

Compose binds only to loopback. CORS_ORIGINS is a JSON array of exact browser origins, initially http://localhost:3000. Browser CORS allows GET and POST. Keep ADMIN_IMPORT_TOKEN empty unless deliberately enabling local imports. Set a long random token, restart, and send it in X-Import-Token using an admin client or Swagger authorization. Never embed it in frontend code. CLI imports need local database access and bypass the HTTP guard. Before public deployment add TLS, real administrator authorization, least-privilege database roles, rate limits and a review of location and audit exposure. CORS alone cannot authorize access.
