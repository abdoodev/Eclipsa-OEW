# Burned-area estimation

The imagery pipeline is separate from FIRMS clustering. FIRMS pixels indicate active thermal detections. The image result is a distinct, retrospective estimate of vegetation change. Neither layer is an official fire perimeter or cause determination.

## Provider and method

The current provider adapter implements the `SceneProvider` protocol with Microsoft Planetary Computer's public STAC catalog and Sentinel-2 L2A collection. The catalog and collection token endpoint require no user credentials, as described in the [Planetary Computer STAC docs](https://planetarycomputer.microsoft.com/api/stac/v1/docs) and [SAS access docs](https://planetarycomputer.microsoft.com/docs/concepts/sas/). A short-lived collection SAS token stays in memory and is added to asset URLs only for raster reads; the implementation does not log or persist signed URLs or the token. Catalog item IDs, collection, acquisition dates, scene cloud cover, MGRS tile, EPSG, processing baseline, asset band names and source endpoints are recorded instead.

The AOI is the convex hull of active-fire detection centers, expanded by 5 km for catalog search and processing. It is built without a fire perimeter. For a candidate, pass a real event start/end window. The search accepts pre-event scenes from 60 days before start through the day before it, and post-event scenes from the day after end through 60 days later. It selects a same-tile, same-CRS pair with scene cloud cover no higher than 60%, prioritizing acquisition dates nearest the event and then lower cloud cover. When the AOI spans MGRS tiles, a pair is chosen for each tile. Scene-wide cloud percentage is only a first filter; local clouds and shadows are removed using Sentinel-2 SCL classes 0, 1, 3, 8, 9, 10 and 11.

The implementation reads B04, B08, B12 and SCL COG windows. It computes pre-event and post-event NBR from B08/B12 and their difference (dNBR). The screening mask requires valid SCL pixels in both scenes, pre-event NDVI of at least 0.20 from B08/B04, and dNBR of at least 0.10. These fixed thresholds are an MVP screening heuristic, not universal ground truth. An 8-connected sieve drops components under nine 20 m pixels (0.36 ha). When an AOI spans MGRS tiles, it selects a clear same-tile pre/post pair per tile and unions the masks in EPSG:5070; otherwise it measures retained pixel count times the projected affine pixel area. Mask polygons are transformed to WGS 84 only for storage and delivery.

`valid_pixel_coverage` is the fraction of the AOI raster cells that pass both SCL masks and nonzero-band checks. Coverage below 0.30 returns `insufficient_valid_pixels`; coverage under 0.80 is flagged as partial. Empty screened masks return `empty_mask`. Missing post imagery returns `no_post_event_scene`; all-clouded scenes return `clouded_imagery`. These cases have a null area and geometry.

The output is a screening estimate. Spectral changes from drought, harvest, seasonal vegetation, soil exposure, cloud-mask gaps, co-registration and fires outside the target incident can produce omissions or false positives. Scene-wide cloud percentages do not equal AOI cloud coverage. This MVP does not assign burn severity, validate universal thresholds, or determine fire cause.

## Database, API and updates

Migration `0004` adds `burned_area_estimates`. Rows are keyed by run and cluster and carry a monotonically increasing version, unique input fingerprint, nullable area and geometry, scene metadata, pixel resolution, valid coverage, quality flags, method version, provenance and processing time. Reprocessing identical scenes and settings returns the same row. A newer post-event scene changes the fingerprint and appends a new version; the earlier version remains available. `GET /api/v1/incidents` exposes the latest estimate under `burned_area`, distinct from `candidate_boundary_geojson`.

Use an explicit event interval when estimating a live candidate. The command writes the result to Postgres:

```powershell
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.imagery.estimate_candidate --run-id <run-uuid> --cluster-id <cluster-uuid> --event-start 2026-11-26 --event-end 2026-11-30
```

The command's AOI uses only the candidate's active-fire detections. Never use the thermal hull as a burned-area polygon.

## Soberanes historical demonstration

The reproducible demo uses the locally cached August 2016 FIRMS rows and the four Phase A verified Soberanes clusters grouped under one CAL FIRE/IRWIN incident. It derives the AOI from the 20 member detection centers and uses the documented fire dates, July 22 through October 13, 2016. The dNBR mask is generated before the CAL FIRE FRAP polygon is loaded by the evaluation stage. That perimeter is used only for intersection, IoU, precision/recall and area-difference calculations, and for the reference outline in the map.

```powershell
docker compose run --rm --no-deps -v ./backend:/srv/backend:ro api python -m app.imagery.soberanes_demo --root /data/reports/historical/pilot-v1 --output /data/reports/burned-area/soberanes-v1
```

The output directory contains an estimate/evaluation JSON record, a burned-area-only GeoJSON layer, a separate official-perimeter evaluation GeoJSON layer, and an SVG map. The map simplifies polygons for display only; area and evaluation use the unsimplified rasterized output.

The runtime dependencies are Rasterio 1.5.2 (COG window access and polygonization) and pyproj 3.8.0 (projection for the AOI and delivered geometry), plus the existing NumPy and Shapely dependencies. Rasterio's manylinux wheel needs `libexpat1`, included in the API image. The Sentinel-2 collection is public, so there is no credential environment variable to set. Network access to Planetary Computer and its temporary signed assets is required. The cached Soberanes FIRMS, FRAP and GeoMAC review inputs are needed for the historical evaluation; a database run is not used as a perimeter input.

## Integrated historical replay

The current `s2-dnbr-screen-v2` run estimates **23,197.6199 ha**. Valid coverage across the two partially overlapping tiles is **88.6098%**. Version 2 unions the valid-pixel footprints before dividing by the buffered AOI area. Version 1 summed the tile fractions and reported 95.5308%. The burn mask and scene choices are the same. IoU is 0.385397, precision 0.919284 and recall 0.398895. Fully 49.0918% of the reference area lies outside the thermal-derived processing window. Increasing sensitivity within that window alone cannot recover those omissions. These figures describe one historical case.

The dashboard serves the 20 actual FIRMS observations and a simplified display mask from the committed replay. The separate evaluation request delivers the CAL FIRE outline. The SVG shows overlap, excess estimate and missed area. See [the diagnostic map](assets/soberanes-evaluation.svg).
