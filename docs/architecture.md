# Architecture

```mermaid
flowchart LR
  ZIP[ZIP or local files] --> A[Source adapters]
  NASA[Optional NASA HTTPS] --> A
  A --> R[Capture original record and metadata]
  R --> N[Parse and normalize]
  N --> V[Validate fields and geometry]
  V -->|valid or partial| D[Check natural keys]
  V -->|invalid| Q[Record rejection]
  D --> DB[(PostgreSQL and PostGIS)]
  Q --> DB
  DB --> S[Run summary and JSON report]
  DB -->|Normalized thermal detections| C[CLI spatiotemporal DBSCAN]
  C -->|Candidate snapshots and assignments| DB
  DB --> API[FastAPI response schemas]
  API --> UI[Role-aware Next.js client]
```

The entry points are `backend/app/cli.py` and `backend/app/main.py`. Both use the same ingestion service. Under `backend/app`, core holds settings, db holds sessions and mappings, ingestion holds adapters, validation, normalization and persistence, and api holds catalog queries, operations and authentication. The Next.js client has separate administrator, rescue and citizen routes; only the administrator currently has data-backed catalog views. Public response models live in schemas.py and clustering/schemas.py. Migrations and tests sit beside app.

The [candidate clustering stage](clustering.md) runs explicitly through the CLI after ingestion. The algorithm works on ordinary Python observations. Its service reads one source, builds summaries and publishes the complete snapshot atomically. API requests only read saved results. This keeps computation off the request path and leaves original detections unchanged. Candidates carry no incident classification.

A source yields a Record with a kind, original payload and optional mapped fields. Add a source by implementing the Adapter protocol and registering a local layout or CLI command. Add a new kind only when an existing normalized schema is insufficient. Keep source-specific coordinate conventions at the mapping boundary. A future stream needs finite checkpoints, retry offsets and a run per window. No stream consumer runs today.

This is a synchronous, single-service development stack. Local documents and ingestion report details fit in memory at mentor scale. Batch size bounds database writes. For larger feeds, stream parsing and reports, move execution to a worker, and measure query plans before adding caches. Never make the browser depend on ORM objects. The [role functionality inventory](functionality_inventory.md) distinguishes those ingestion artifacts from operational incident, mission and citizen reports, which are not implemented.
