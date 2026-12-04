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
