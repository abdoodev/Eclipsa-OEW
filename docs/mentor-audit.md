# Mentor dataset review

## Finding

The Phase A result stands: the mentor snapshot contains **14 candidate clusters, 0 independently verified clusters, and 0 verified incidents**. This is an evidence-ledger result; it does not establish that no fires occurred. No labels or thresholds changed.

The reproducible diagnostic is emitted as `candidate-diagnostics.jsonl` by the existing read-only `ml-audit` command. It records each candidate's observation count, UTC endpoints, center, observed-coordinate bounds, FRP distribution, available platform/confidence/day-night fields, searched reference sources, match limits, hits, and verification reason. The human-readable table below is derived from that artifact. Bounds are the envelope of observed points, **not** a fire or burned-area perimeter.

## Original mentor inputs and field coverage

| Input | Original fields | Snapshot coverage and audit notes |
|---|---|---|
| `firms_thermal_detections_15000.csv` | `detection_id`, `latitude`, `longitude`, `acq_time`, `frp_mw`, `confidence`, `satellite`, `daynight` | 15,205 rows; 15,000 accepted, 200 duplicate rows and 5 rejected corrupt rows. The file SHA-256 is `9e3ebf6e39916212370f6a6a8a005f1bedac62c47b7452a8450983a77c0ba043`. The time field mixes ISO `T` (10,957), ISO space (1,346), slash seconds (2,270) and epoch seconds (632); accepted observations span 2026-11-26 23:13:04 through 2026-11-30 23:59:56 UTC. It has 14,959 nonnegative FRP values, 124 negative sentinel values and 122 blank FRP values. Confidence is categorical for 11,641 rows, numeric for 2,957 and blank for 607. There are 1,008 `UNKNOWN` and 5 blank satellite values; `satellite` is the only platform-like field. The source has no separate instrument, product/version, native FIRMS pixel ID, scan/track, provider receipt or timezone declaration. Its IDs and simplified schema are not sufficient to establish that each row is a native FIRMS observation. Naive timestamps are interpreted as UTC by the existing parser; source-level timezone provenance is absent. |
| `eonet_curated_events_5000.json` | Root: `title`, `events`; event: `id`, `title`, `categories`, `geometry`; geometry: `date`, `type`, `coordinates` | 5,000 IDs (`EONET_10000`–`EONET_14999`), each with one dated geometry; 3,789 points and 1,211 polygons, dated 2026-11-27 through 2026-12-01. Categories: 1,288 wildfire, 1,275 flood, 1,225 severe-storm and 1,212 dust/haze events. No candidate matched a geometry. The mentor file is a curated local feed without an independent incident crosswalk or case-review ledger. |
| `wind_and_terrain_grid_6000.csv` | `grid_id`, `lat`, `lon`, `timestamp`, `wind_speed_kmh`, `wind_bearing_deg`, `terrain_slope_deg`, `fuel_dryness_index` | 6,000 rows and 50 grid IDs. The 227 conflicting grid/time keys were excluded by the existing audit. These fields are environmental context, not fire labels. |
| `geofences_and_uav_depots.json` | Root: `protected_geofences`, `uav_depots`; zones: `zone_id`, `name`, `category`, `priority`, `polygon`; depots: `depot_id`, `name`, `lat`, `lon`, `uav_model`, `max_battery_min`, `cruise_airspeed_kmh`, `sensor_swath_m`, `max_safe_wind_kmh`, `mandatory_rtb_reserve_pct` | Four zone records and two depot records. Neither geofence overlap nor depot proximity is incident evidence. |

The source file has no native instrument or scene identifiers with which to independently validate the stated satellite platforms. In particular, high FRP, repeated rows, and the labels in the curated event feed are not independent verification.

## Candidate-by-candidate diagnostic

The `platforms` column reports the imported `satellite` values. Confidence is split into native numeric values and categorical labels; these representations are not combined. FRP is in MW. The query is configured for `mentor.eonet` and `nasa.eonet`, but only `mentor.eonet` (5,000 events) is imported in this snapshot; `nasa.eonet` has no records here. `EONET hits` is the number of eligible dated geometries among the available records.

| Cluster ID | Obs. | First – last observation (UTC) | Center lon, lat; observed bounds west, south – east, north | FRP valid / mean / max | Platform counts | Confidence labels; numeric count | Day / night | EONET hits |
|---|---:|---|---|---|---|---|---|---:|
| `9391f22c-eceb-54e8-9a1e-b712a2c668b7` | 4,059 | 2026-11-26 23:13:04 – 2026-11-30 23:59:56 | 4.22658, 36.66167; 4.11489, 36.56448 – 4.33904, 36.75977 | 3,950 / 110.88 / 421.72 | MODIS_AQUA 1,314; VIIRS_NOAA20 1,382; VIIRS_SNPP 1,363 | high 824; nominal 791; low 807; numeric 1,637 | 2,081 / 1,978 | 0 |
| `40843120-db3d-5501-867c-5934324a276f` | 2,756 | 2026-11-28 00:00:09 – 2026-11-30 23:59:13 | 8.39962, 36.79475; 8.32542, 36.73855 – 8.47216, 36.84963 | 2,756 / 56.98 / 208.86 | VIIRS_SNPP 2,756 | high 1,346; nominal 1,410; numeric 0 | 2,756 / 0 | 0 |
| `71c505fc-8c07-5df1-a4df-84d94c004b12` | 1,793 | 2026-11-28 23:37:44 – 2026-11-30 23:54:19 | 1.47888, 36.07124; 1.41603, 36.02820 – 1.53847, 36.12163 | 1,793 / 40.90 / 165.81 | VIIRS_NOAA20 1,793 | high 1,793; numeric 0 | 1,793 / 0 | 0 |
| `ae42dd4f-532d-5a17-b305-071c142b89ed` | 578 | 2026-11-27 00:06:44 – 2026-11-30 11:07:38 | 6.09209, 31.71039; 6.08982, 31.70834 – 6.09414, 31.71257 | 578 / 43.75 / 55.38 | VIIRS_NOAA20 578 | high 578; numeric 0 | 0 / 578 | 0 |
| `03870972-4f19-5ca0-a4de-6df790084e0d` | 575 | 2026-11-26 23:24:40 – 2026-11-30 23:34:30 | 6.91203, 36.88099; 6.91023, 36.87845 – 6.91417, 36.88336 | 575 / 43.66 / 53.43 | VIIRS_NOAA20 575 | high 575; numeric 0 | 0 / 575 | 0 |
| `9aabf967-385a-536c-9cec-83301fc40463` | 554 | 2026-11-27 00:16:43 – 2026-11-30 11:26:33 | 6.07149, 31.68116; 6.06942, 31.67884 – 6.07368, 31.68327 | 554 / 44.08 / 55.07 | VIIRS_NOAA20 554 | high 554; numeric 0 | 0 / 554 | 0 |
| `be47d4ca-30f7-59ec-a816-9141b12727e8` | 387 | 2026-11-27 00:05:00 – 2026-11-29 06:04:25 | -0.31198, 35.84499; -0.31409, 35.84295 – -0.30918, 35.84745 | 387 / 43.64 / 56.03 | VIIRS_NOAA20 387 | high 387; numeric 0 | 0 / 387 | 0 |
| `dbea9c8b-adf5-5397-ad86-a874842c1aca` | 381 | 2026-11-27 00:02:03 – 2026-11-29 03:59:34 | 9.63393, 28.12045; 9.63216, 28.11852 – 9.63595, 28.12214 | 381 / 43.93 / 57.07 | VIIRS_NOAA20 381 | high 381; numeric 0 | 0 / 381 | 0 |
| `907035b8-8fef-5d2b-95bd-2d19d4b3a805` | 231 | 2026-11-29 07:08:26 – 2026-11-30 19:11:30 | -0.31201, 35.84505; -0.31350, 35.84350 – -0.30998, 35.84640 | 231 / 44.40 / 55.82 | VIIRS_NOAA20 231 | high 231; numeric 0 | 0 / 231 | 0 |
| `d85b3c49-a0b5-5b7e-8bce-3e70d20c4d5e` | 212 | 2026-11-29 04:30:17 – 2026-11-30 08:31:22 | 9.63402, 28.12048; 9.63233, 28.11868 – 9.63572, 28.12195 | 212 / 44.21 / 55.43 | VIIRS_NOAA20 212 | high 212; numeric 0 | 0 / 212 | 0 |
| `a744b0d2-bf59-5ce6-8d41-eaa64451088f` | 93 | 2026-11-30 09:32:27 – 2026-11-30 23:53:53 | 9.63404, 28.12051; 9.63249, 28.11872 – 9.63530, 28.12216 | 93 / 43.57 / 51.89 | VIIRS_NOAA20 93 | high 93; numeric 0 | 0 / 93 | 0 |
| `63de28e4-27ee-5ca6-b6bf-4506a53e108c` | 84 | 2026-11-30 12:16:42 – 2026-11-30 23:41:55 | 6.09204, 31.71030; 6.09044, 31.70845 – 6.09353, 31.71171 | 84 / 43.62 / 52.43 | VIIRS_NOAA20 84 | high 84; numeric 0 | 0 / 84 | 0 |
| `551e5395-758e-5f70-b804-36c20c1e7ba2` | 78 | 2026-11-30 12:36:34 – 2026-11-30 23:59:47 | 6.07157, 31.68121; 6.06999, 31.67921 – 6.07298, 31.68318 | 78 / 43.70 / 52.34 | VIIRS_NOAA20 78 | high 78; numeric 0 | 0 / 78 | 0 |
| `d6ee38c8-7f64-5360-8b47-c7d62f7676c7` | 27 | 2026-11-30 20:24:25 – 2026-11-30 23:52:57 | -0.31189, 35.84500; -0.31331, 35.84366 – -0.30953, 35.84622 | 27 / 42.42 / 52.91 | VIIRS_NOAA20 27 | high 27; numeric 0 | 0 / 27 | 0 |

Every row's exact match reason is: **no dated geometry in the available mentor EONET feed matched both the inclusive 5 km spatial limit and inclusive ±6 hour time limit, and no independent case review was supplied.** The query uses member points, timestamps normalized to aware UTC, and PostGIS `geography` distances. An EONET hit would still be weak contextual evidence, not a verified label.

## Missed-match and reference-coverage review

- **Date boundaries:** mentor event matching expands the candidate interval by six hours and uses inclusive SQL `BETWEEN` bounds; the member-level `ST_DWithin` is also inclusive. Historical review uses inclusive calendar dates and a one-day/2 km discovery margin. The code does not round the mentor times to local dates. No candidate was discarded by an exclusive boundary condition.
- **Timezone conversion:** `timestamp()` parses epoch seconds, ISO forms, and year-first slash timestamps, converts offset-aware inputs to UTC, and treats naive strings as UTC. The event feed's observation dates carry `Z`. The mentor detection file does not document its timezone; therefore the UTC assumption is reproducible but source-level timezone correctness cannot be independently proved.
- **Spatial tolerance and projection:** mentor matching uses PostGIS geography over actual member points, not the cluster envelope, with a 5 km tolerance. The historical perimeter matcher uses a local longitude/latitude scale for a 2 km search in the California and Algeria pilot latitude range; the prefilter is conservative, while the final distance remains an approximation. No specific false-negative example was identified in the local extracts, but this audit did not compare every historical result against a second geodesic implementation. This does not prove zero false negatives outside those extracts.
- **Geometry validity:** historical FRAP and GeoMAC polygons are passed through `make_valid` when needed; source checksums and repair notes are retained. The Soberanes verification ledger pins the relevant source hashes. The mentor EONET import contains 5,000 accepted dated point/polygon geometries.
- **Incident IDs:** FRAP/GeoMAC IRWIN identifiers are stripped of braces and lower-cased before comparison. All four accepted Soberanes clusters retain the same CAL FIRE/IRWIN incident ID and common group ID. Their evidence uses the CAL FIRE final perimeter plus same-day GeoMAC infrared maps; they remain one Soberanes incident, not four independent fires.
- **Reference coverage:** the local historical extract is limited to the California pilot and 2015/2016 GeoMAC maps, plus FPA-FOD records only through 2024. It cannot verify the mentor's North African observations in late November 2026. The project has no per-fire EFFIS extract or regional Civil Protection incident geometry for those candidate times. EFFIS's official statistics page reports annual country totals, not a candidate-level crosswalk ([Algeria statistics](https://forest-fire.emergency.copernicus.eu/apps/effis.statistics/estimates/DZA/)); its public data page says perimeters may be requested/downloaded, but those records are not in this checkout ([EFFIS data and services](https://forest-fire.emergency.copernicus.eu/applications/data-and-services)).

External regional records are retained as **leads only**. A report citing Algerian Civil Protection listed fires in several wilayas on 10–12 November, before these candidate observation windows ([TSA report](https://www.tsa-algerie.com/algerie-les-feux-de-foret-de-retour-54-incendies-en-48-heures/)). A separate report describes a Taourirt/Béjaïa fire on 22 November, but supplies no perimeter or stable incident crosswalk to these observations ([Béjaïa report](https://myalgerie.com/article/?id=571e481e)). Neither source is enough to verify any candidate. We do not infer an incident match from high FRP, persistence, or a broad regional location.

## Reproduce

From the repository root, with the project database running and mentor files in `data/raw/mentor`:

```powershell
docker compose build api
docker compose run --rm --no-deps api python -m app.cli ml-audit --run-id 22171789-a4ca-5ca6-89e2-bc33904ee5c9
```

The command reports the immutable output directory under `data/reports/ml/`. Its `candidate-diagnostics.jsonl` is the full-precision diagnostic table; `cluster-quality.csv`, `eonet-matches.jsonl`, `features.jsonl`, `readiness.json`, and `manifest.json` remain alongside it. The query is read-only.
