# Reproducible integrated demo

The demo keeps historical and synthetic data in separate views and databases. Historical Soberanes uses the committed FIRMS/Sentinel-2 replay and an evaluation perimeter loaded only on request. Reconnaissance uses a separate synthetic incident seeded into a dedicated PostGIS database. Synthetic detections are never added to the historical incident or the operational database.

## Start the normal application

Use the project root. On a fresh setup, copy `.env.example` to `.env` and set a local `POSTGRES_PASSWORD`. Keep the existing local `.env` if present. Docker Desktop must be running Linux containers with Compose v2.

```powershell
docker compose up -d --build
docker compose ps
```

The standard services are the PostGIS database, FastAPI at `http://localhost:8000`, and Next.js at `http://localhost:3000`. On a fresh database, migrations run on API startup. To populate the operational incident feed when the mentor archive is available:

```powershell
docker compose exec api python -m app.cli mentor
docker compose exec api python -m app.cli cluster
```

Open the integrated dashboard at [http://localhost:3000](http://localhost:3000). Click **Soberanes 2016** to load the historical replay. It displays 20 FIRMS detections, the observation footprint, and the distinct Sentinel-2 estimate. Turn on **Evaluation Ref** to request the separate CAL FIRE comparison geometry and evaluation metrics. The reference is not fetched for the estimate view.

The checked-in replay records the current historical run: 23,197.6199 ha, 88.6098% valid-pixel coverage, IoU 0.385397, precision 0.919284, and recall 0.398895. Approximately 49.09% of the reference perimeter falls outside the thermal-derived processing AOI. This is a single-case screening diagnostic with substantial omission, not a verified perimeter or a general accuracy result. See [burned-area method and limitations](burned_area.md) and [the evaluation map](assets/soberanes-evaluation.svg).

To reproduce the imagery calculation from the cached historical inputs, use the backend image after it has been built:

```powershell
docker compose run --rm --no-deps api python -m app.imagery.soberanes_demo --root /data/reports/historical/pilot-v1 --output /data/reports/burned-area/soberanes-v1
```

This command needs the cached FIRMS, FRAP, and GeoMAC review inputs under `data/reports/historical/pilot-v1` and internet access to the public Planetary Computer STAC/COG services. It writes generated output under ignored `data/reports/`.

## Start the isolated UAV scenario

In another terminal, start a separate Compose project. It uses its own PostGIS database/volume, backend port 8100, and frontend port 3100. It does not attach to the normal `pgdata` volume.

```powershell
docker compose -p oew-recon-demo -f docker-compose.yml -f compose.demo.yml up -d --build
docker compose -p oew-recon-demo -f docker-compose.yml -f compose.demo.yml ps
```

The demo API migrates its empty database and seeds three explicitly synthetic thermal observations plus a simulated depot and wind source. Open [http://localhost:3100](http://localhost:3100). The default view should display **Synthetic reconnaissance scenario**. Use **Assess reconnaissance**, create the mission only when the decision is `GO` or `GO_REDUCED`, and operate Start/Pause/Resume/Abort and speed controls. The map and panel show simulated telemetry, event history, and return behavior. **Inject synthetic gust** demonstrates adaptive replanning and safe return.

The host ports default to 8100 and 3100. If either is already in use, set `OEW_DEMO_API_PORT` and/or `OEW_DEMO_FRONTEND_PORT` in the shell before the Compose commands; the frontend API URL and CORS allowlist use those values.

Run the same HTTP workflow from inside the demo API container:

```powershell
docker compose -p oew-recon-demo -f docker-compose.yml -f compose.demo.yml exec api python -m app.recon.demo --url http://127.0.0.1:8000/api/v1/
```

The runner checks assessment, mission creation, duplicate rejection, state controls, event cursor resume, synthetic flags, one-time detection replanning, gust-driven return-to-base, terminal landing, and reserve accounting. For API docs, open [http://localhost:8100/docs](http://localhost:8100/docs).

The simulation uses deterministic route physics, but the service clock can advance a mission between UI requests. The runner exercises manual ticks and reports its final state and battery values. All observations and mission output from this scenario remain synthetic/simulated. The demo depot, wind, and fire points are not operational recommendations.

## Automated checks

From the repository root, the frontend build and static checks are:

```powershell
cd frontend
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:e2e
```

The Playwright workflow expects the synthetic demo stack on ports 8100/3100. Python tests and database migration checks are documented in [README.md](../README.md#checks-and-migrations). Database tests use fresh randomly named local test databases and require permission to create and drop databases.

## Stop services

```powershell
docker compose -p oew-recon-demo -f docker-compose.yml -f compose.demo.yml down
docker compose down
```

These commands stop containers and preserve named volumes. Do not add `-v` unless the corresponding database contents are intentionally being discarded.
