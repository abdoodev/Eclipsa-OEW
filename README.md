# Eclipsa-OEW · Orbital Earth-Watch

Space-to-Ground Hazard & UAV Recon Radar

Eclipsa Track 2 turns satellite and environmental records into a queryable PostGIS catalog. It groups nearby thermal observations into candidate clusters using their locations and acquisition times. These groups require review before anyone can identify a wildfire. The backend includes a versioned REST API and role-based login for citizen, rescue-team, and administrator accounts. No predictions, alerts, AI or aircraft control are included.

## Start locally

Install Docker with Linux containers and Compose v2. Run these commands from the project root. On Windows, Docker Desktop needs a working Linux engine. Check `docker info` before starting.

1. On a fresh checkout copy `.env.example` to `.env`. Keep an existing local configuration. Set **POSTGRES_PASSWORD** and **AUTH_TOKEN_SECRET** to unique random values. Leave **ADMIN_IMPORT_TOKEN** empty to disable HTTP imports. No demo user accounts or data are seeded; administrator and rescue accounts must be provisioned through an authorized process. Citizen registration is stored as pending because email verification is not configured.
2. Obtain the mentor archive from the team and put it in [data/raw/mentor](data/raw/mentor/README.md). This checkout already has a private local copy if supplied during setup. Never overwrite an original. The ZIP takes precedence over extracted files.
3. Start and import.

```sh
docker compose up -d --build
docker compose logs api
docker compose exec api python -m app.cli mentor
docker compose exec api python -m app.cli cluster
```

Startup waits for PostgreSQL, applies migrations, and starts the API. Open [Swagger](http://127.0.0.1:8000/docs), [OpenAPI](http://127.0.0.1:8000/openapi.json), or [database health](http://127.0.0.1:8000/api/v1/health/database). Catalog and ingestion data routes require an authenticated administrator; no default accounts are created. Ingestion summaries appear in `data/reports/<run_id>.json`, and each replay adds ingestion-run history (not a general user audit log). See the [verified mentor results](docs/validation_report.md) before using grid data.

To start the frontend, open a second terminal at the project root and run:

```sh
cd frontend
npm install
npm run dev
```

Open [the frontend login](http://localhost:3000). Citizen registrations remain pending until email verification is implemented. Administrator and rescue accounts must be provisioned by an authorized backend process before those roles can sign in.

See the [role functionality inventory](docs/functionality_inventory.md) for what each interface can currently do and which workflows still require backend support.

`docker compose down` preserves the named database volume. Avoid volume removal. Back up before changing database versions. Changing the password in the environment alone does not rotate an initialized database password.

## Inspect candidate thermal clusters

Open [candidate clusters](http://127.0.0.1:8000/api/v1/clusters) or [clustering runs](http://127.0.0.1:8000/api/v1/clustering/runs). The default run groups mentor observations using a 1,500 m radius, a 60-minute window and five observations per core neighborhood including the observation itself. These are provisional settings. See the [algorithm, validation report and tuning comparison](docs/clustering.md). Rerun the cluster command after imports. Unchanged input and parameters reuse the saved result.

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
- [Authentication](docs/api.md#authentication) documents account registration, role checks and current limitations.
- [Team workflow](docs/team_workflow.md) covers branches, migrations and review. [Next steps](docs/next_steps.md) lists investigations.

Keep secrets, reports, virtual environments and the supplied archive local. Share the aggregate validation report. Confirm redistribution rights before publishing source records.
