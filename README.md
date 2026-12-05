# Eclipsa-OEW · Orbital Earth-Watch

Space-to-Ground Hazard & UAV Recon Radar

Eclipsa Track 2 turns satellite and environmental records into a queryable PostGIS catalog and an integrated operations dashboard. It groups nearby thermal observations into candidate clusters, displays a separate Sentinel-2 burned-area screening estimate, and provides bounded wind/geofence decision support. A software-only simulated UAV workflow supports assessment, route planning, telemetry, and adaptive return behavior. A reviewer still needs to establish a candidate's cause; no aircraft hardware is controlled and no trained hazard classifier is claimed.

## Start locally

Install Docker with Linux containers and Compose v2. Run these commands from the project root. On Windows, Docker Desktop needs a working Linux engine. Check `docker info` before starting.

1. On a fresh checkout copy `.env.example` to `.env`. Keep an existing local configuration. Set **POSTGRES_PASSWORD** to a unique random value. Starting the backend needs no NASA account or cloud service. Leave **ADMIN_IMPORT_TOKEN** empty to disable HTTP imports.
2. Obtain the mentor archive from the team and put it in [data/raw/mentor](data/raw/mentor/README.md). This checkout already has a private local copy if supplied during setup. Never overwrite an original. The ZIP takes precedence over extracted files.
3. Start and import.

```sh
docker compose up -d --build
docker compose logs api
docker compose exec api python -m app.cli mentor
docker compose exec api python -m app.cli cluster
```

The Next.js team can use the versioned REST API under `/api/v1`. CORS defaults to `http://localhost:3000` and is configurable with `CORS_ORIGINS`. The stable incident feed is `GET /api/v1/incidents`; it includes both DBSCAN candidates and isolated watch detections. API schemas are documented in Swagger and [docs/api.md](docs/api.md), independently of ORM models.

The integrated Next.js dashboard is served at [http://localhost:3000](http://localhost:3000). For the isolated synthetic UAV workflow, historical Soberanes replay, evaluation overlay, and reproducible run commands, see [docs/demo.md](docs/demo.md). Reconnaissance assumptions and endpoints are documented in [docs/recon.md](docs/recon.md) and [docs/frontend-recon-contract.md](docs/frontend-recon-contract.md).

Startup waits for PostgreSQL and runs Alembic. Wait for Uvicorn to start before importing. Open [Swagger](http://127.0.0.1:8000/docs), [OpenAPI](http://127.0.0.1:8000/openapi.json) or [database health](http://127.0.0.1:8000/api/v1/health/database). Try [five detections](http://127.0.0.1:8000/api/v1/detections?limit=5). Reports appear in `data/reports/<run_id>.json`. Each replay adds audit history. See the [verified mentor results](docs/validation_report.md) before using grid data.

`docker compose down` preserves the named database volume. Avoid volume removal. Back up before changing database versions. Changing the password in the environment alone does not rotate an initialized database password.

## Inspect candidate thermal clusters

Open [candidate clusters](http://127.0.0.1:8000/api/v1/clusters) or [clustering runs](http://127.0.0.1:8000/api/v1/clustering/runs). The default run groups mentor observations using a 1,500 m radius, a 60-minute window and five observations per core neighborhood including the observation itself. These are provisional settings. See the [algorithm, validation report and tuning comparison](docs/clustering.md). Rerun the cluster command after imports. Unchanged input and parameters reuse the saved result.

The [training-readiness audit](docs/ml-readiness.md) reports verified incidents per class, cluster quality and feature coverage for the mentor snapshot. Run `python -m app.cli ml-audit --run-id <stored-run-uuid>` inside the current backend image to export a versioned dataset under `data/reports/ml/`. The audit stops at dataset preparation.

## Industrial gas-flare reference data

Download the official 2012-2025 individual gas-flare workbook using [data/raw/industrial/README.md](data/raw/industrial/README.md). It is a separate reference layer. Import it after startup with `docker compose exec api python -m app.cli industrial-flares`, then query `/api/v1/industrial-heat-sources` or inspect nearest-source context on `/api/v1/incidents`. Proximity is not ground truth.

## Binary historical pilot and live prototype

The historical pilot keeps northern Algeria and coastal California in August 2015 and August 2016. Its manifest is [backend/app/ml/history/manifest.json](backend/app/ml/history/manifest.json). Acquisition and exports stay under the ignored `data/reports/historical/pilot-v1/` directory. The available public files are four manifest-listed FIRMS country-year archives and two California FPA fire extracts. They produced 31 California candidate clusters, zero matched references, and zero independently verified wildfire-associated or non-fire incidents. No classifier was trained. The returned score is an observation-support prototype, not a validated probability.

Run the manifest acquisition and build the historical match report from the project root.

```sh
docker compose run --rm --no-deps api python -m app.ml.history --root /data/reports/historical/pilot-v1 fetch
docker compose run --rm --no-deps api python -m app.ml.history --root /data/reports/historical/pilot-v1 export
```

The acquisition command reports protected or provider-delivered assets as pending and exits nonzero while any manifest assets remain unavailable. NASA MCD64A1 files require a NASA Earthdata Login account and `EARTHDATA_TOKEN` in the local environment. The global Fire Atlas requires a locally registered authorized original. Historical EFFIS perimeters require a provider delivery matching the request in the manifest. FIRMS archives and US Forest Service extracts need no account.

Replace `VERSION_FROM_EXPORT` with the directory name printed by `export`, then replay one real candidate and inspect the prototype result.

```sh
docker compose run --rm --no-deps api python -m app.ml.live.demo --root /data/reports/historical/pilot-v1 --dataset /data/reports/historical/pilot-v1/exports/VERSION_FROM_EXPORT --state /data/reports/live/state.sqlite
```

The sample command prints the candidate stage, reference status, score components and uncertainty, and writes its alert to the shared live state. The REST feed for a running API is `GET /api/v1/live/alerts`. Benchmark the live path against the mentor detections with the repository's replay tool.

```sh
docker compose run --rm --no-deps api python -m app.ml.live.benchmark --history-root /data/reports/historical/pilot-v1
```

The benchmark reports feature extraction per candidate, optional model inference per candidate and end-to-end latency per 64-row input batch. Without a locally supplied model, model inference counts are zero. The live endpoint and prototype are documented in the generated FastAPI OpenAPI page.

## Checks and migrations

```sh
docker compose exec api alembic upgrade head
docker compose exec api alembic check
docker compose exec api pytest -q
docker compose exec -e RUN_DB_TESTS=1 api pytest -q
docker compose exec api ruff check .
docker compose exec api ruff format --check .
```

Rebuild after source edits. The image contains a snapshot of the backend. Unit tests use small fixtures and mock HTTP. Integration tests create and remove only fresh, randomly named test databases on a local server. They need database creation and extension privileges. The full repeat-import test skips if mentor files are absent. CI uses a disposable Compose stack.

## Native alternative

Use Python 3.12, PostgreSQL 16 with PostGIS available, a dedicated local database and matching credentials. Set DB_HOST, DB_PORT, POSTGRES_DB and POSTGRES_USER as needed in the root environment file. Defaults are 127.0.0.1, 5432, earthwatch and earthwatch. Compose uses its own database on the internal network. The two databases are independent.

From the root in PowerShell, with the virtual environment created once and the database running,

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
cd backend
..\.venv\Scripts\alembic upgrade head
..\.venv\Scripts\python -m app.cli mentor
..\.venv\Scripts\python -m app.cli cluster
$env:RUN_DB_TESTS = "1"
..\.venv\Scripts\python -m pytest -q
..\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

On the original Windows development machine, a separate portable PostgreSQL cluster was prepared under the current user's LocalAppData. It listens only on loopback port 55439 and uses the ignored root environment file. It is independent of Docker and does not start automatically. After a reboot, from the project root, restart that existing installation with the following commands. Other teammates can use Compose directly.

```powershell
$pg = Join-Path $env:LOCALAPPDATA EarthWatchDev
& "$pg\pgsql\bin\pg_ctl.exe" -D "$pg\cluster" -l "$pg\server.log" -o "-p 55439 -h 127.0.0.1" -w start
.\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8001 --no-access-log
```

Stop the native API with Ctrl+C when running in a terminal. Stop that cluster with `& "$pg\pgsql\bin\pg_ctl.exe" -D "$pg\cluster" -w stop`. Keep the cluster and its local credentials together. The native [Swagger page](http://127.0.0.1:8001/docs) uses port 8001.

## Team map

Python 3.12, FastAPI and Pydantic v2 define the API. SQLAlchemy 2, Alembic, GeoAlchemy2 and Shapely handle PostGIS. The standard CSV reader keeps original strings, including blanks and leading zeros. No dataframe inference is needed.

- [Architecture](docs/architecture.md) covers the source boundary, services and storage.
- [Ingestion](docs/ingestion_pipeline.md) covers local and optional NASA adapters, validation, recovery and configuration.
- [Data dictionary](docs/data_dictionary.md) and [database schema](docs/database_schema.md) describe fields, keys and queries.
- [REST contract](docs/api.md) covers filters, errors, CORS and the development import guard.
- [Team workflow](docs/team_workflow.md) covers branches, migrations and review. [Next steps](docs/next_steps.md) lists investigations.

Keep secrets, reports, virtual environments and the supplied archive local. Share the aggregate validation report. Confirm redistribution rights before publishing source records.
