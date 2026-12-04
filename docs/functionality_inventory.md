# Role functionality inventory

This inventory compares the requested three-role product with the checked-in
database, API and frontend. It distinguishes imported observations and
algorithmic candidates from reviewed incidents, assignments and public
information. A screen is not considered implemented just because it appears in
the navigation.

## Status and priority

- **Available**: backed by an existing API and data model.
- **Partial**: some underlying data or interface exists, but not the requested
  end-to-end workflow.
- **Unavailable**: no corresponding supported data model or API exists.
- **P0**: blocks a credible end-to-end role demonstration.
- **P1**: needed for a usable or safely deployable product.
- **P2**: follow-up capability after the core workflows exist.

“Demo impact” describes whether a project demonstration can show the requested
behavior today, not whether a stub page is visible.

## Shared account and data foundation

| Capability | Status and affected interface | Database/API evidence | Action required | Priority / demo impact |
|---|---|---|---|---|
| Three-role sign-in and route selection | Partial; login and `/admin`, `/rescue`, `/citizen` | `user_accounts` stores email, role, password hash, verification and active flags. Login checks role and returns a bearer token; protected catalog APIs enforce `admin`. | Provision verified administrator and rescue accounts through an authorized process. Add scoped API capabilities before enabling those roles for operational use. | P0 / High |
| Citizen account creation and email confirmation | Partial; registration form | Registration stores a citizen with `is_verified=false`. There is no mail sender, verification token or verification endpoint; pending accounts cannot log in. | Implement verification delivery and token lifecycle, then test activation and expiry. | P0 / High |
| Account administration, recovery and profile data | Unavailable; admin and profile screens | No list/create/disable/reset endpoint; no name, preferences, assigned team or region fields. | Define an authorized provisioning and account-recovery workflow, then add only the required fields and endpoints. | P1 / High |
| Data provenance and source history | Available in backend; admin ingestion screen is read-only | Ingestion runs and raw source records preserve source, file, status, counts and provenance. The API exposes run history to admins. | Keep provenance visible when adding workflows; do not treat source records as verified incidents. | P1 / Moderate |
| Real project input data | Partial; admin data views | Import and query paths exist, but the current `data/raw/mentor/` directory contains no mentor dataset. External FIRMS/EONET support is optional. | Supply authorized project data and run the documented import before demonstrating populated counts. | P0 / High |

## Administrator

| Capability | Status and affected interface | Database/API evidence | Action required | Priority / demo impact |
|---|---|---|---|---|
| Catalog overview and record tables | Available, read-only; administrator overview and data screens | APIs expose detections, candidate clusters, natural events, environmental observations, protected zones, depot specifications and ingestion runs. Backend restricts these routes to admins. | Import real data; retain labels that distinguish measurements, candidates and simulated specifications. | P0 / High |
| Data ingestion and candidate clustering | Partial; admin history view, backend CLI/API | Ingestion and clustering can be run by existing backend commands; the UI only browses results and history. HTTP import also requires admin authentication and its configured import token. | Add an operator workflow only if needed; surface failures and run provenance. | P1 / Moderate |
| Fire-risk score or prediction | Unavailable; overview/analysis | Environmental values are stored as measurements; no risk formula, prediction model or risk API exists. | Specify and validate a domain-approved model before displaying any risk score. | P1 / High |
| Interactive operations map and charts | Unavailable; map navigation item currently displays a detection table | Coordinates and numeric data exist in APIs, but there is no map or chart component. | Implement visualizations against authorized APIs with clear units and candidate/measurement labels. | P2 / Moderate |
| Incident review, classification and status | Unavailable; incident-review navigation item | Candidate clusters and natural-event records exist, but there is no incident entity, review state, severity, confirmation or classification API. | Define the incident lifecycle and review permissions; do not promote clusters to confirmed fires implicitly. | P0 / High |
| Alert creation and management | Unavailable; alerts navigation item | No alert model, recipients, delivery service or API exists. | Define alert triggers, recipients, delivery channels, acknowledgment and audit requirements. | P1 / High |
| Rescue teams, assignments and dispatch | Unavailable; teams navigation item | No team/member, availability, region, incident assignment or dispatch model/API exists. | Define team and assignment workflows plus least-privilege access before integrating rescue views. | P0 / High |
| Drone simulation, missions and telemetry | Partial; virtual drone center | Depot rows contain simulated vehicle specifications only. There are no missions, live locations, telemetry, findings or execution APIs. | Specify a safe simulation contract and separate simulated data from live operational data. | P2 / Moderate |
| Operational incident and mission reports | Unavailable; reports navigation item | No incident or mission report model, authorship, attachments or query API exists. Ingestion/cluster output is not an operational report workflow. | Define report types, ownership, approval and export requirements. | P1 / Moderate |
| Public update publication | Unavailable; public-updates navigation item | No publication state, review workflow or public-safe API exists. | Add an explicit approval and redaction step before publishing any location or incident data. | P1 / High |
| User management and general audit trail | Unavailable; users and audit navigation items | User identity exists; ingestion history is recorded. No admin user-management API or general actor/action audit log exists. | Add auditable provisioning and security-relevant action history. | P1 / High |

## Rescue team member

| Capability | Status and affected interface | Database/API evidence | Action required | Priority / demo impact |
|---|---|---|---|---|
| Assigned incidents and operational map | Unavailable; `/rescue` overview, incidents and map | No membership, region, assignment or incident-status data. Rescue accounts cannot use admin-only catalog endpoints. | Build assignment-scoped endpoints and map layers after the incident and team models are defined. | P0 / High |
| Alerts and response status | Unavailable; alerts and status screens | No alert recipients, acknowledgments, status model or update API. | Define alert delivery and response-state transitions with authorization and audit. | P1 / High |
| Field reports | Unavailable; reports screen | No rescue-authored report model, attachments or ownership checks. | Create report submission/history APIs and validate access by assigned user/team. | P1 / Moderate |
| Rescue profile and team assignment | Partial; profile displays verified identity only | User table has email and role, but no name, team, region or member details. | Add approved profile/team data and provisioning controls. | P1 / Moderate |

## Citizen

| Capability | Status and affected interface | Database/API evidence | Action required | Priority / demo impact |
|---|---|---|---|---|
| Public incident list and map | Unavailable; `/citizen` incidents and map | No reviewed/publication state or public-safe incident endpoint. Raw coordinates and internal observations are not exposed to citizens. | Define what is safe to publish, then add filtered APIs and map views. | P0 / High |
| Citizen incident reporting and report history | Unavailable; report and my-reports screens | Registration exists, but no report submission, ownership, attachment, moderation or history model/API exists. | Define intake, validation, abuse controls, review and personal history before enabling submissions. | P0 / High |
| Verified alerts and notifications | Unavailable; notifications screen | No public notification content, subscriptions, recipient delivery or endpoint exists. | Define a verified information source and delivery/opt-in policy. | P1 / High |
| Safety center | Unavailable; safety screen | No verified regional guidance content or endpoint exists. | Source and maintain approved guidance before publishing safety advice. | P1 / Moderate |
| Citizen profile | Partial; profile displays verified identity only | The API returns email, role and verification status; no name or preference fields exist. | Add only necessary profile fields and account settings. | P2 / Low |

## Implementation and verification notes

- The frontend uses shared role-aware layouts in
  [`RoleDashboard.tsx`](../frontend/src/components/dashboard/RoleDashboard.tsx)
  with separate [administrator](../frontend/src/app/admin/page.tsx),
  [rescue](../frontend/src/app/rescue/page.tsx) and
  [citizen](../frontend/src/app/citizen/page.tsx) routes. Unsupported views
  explicitly state what is missing and do not substitute fake records.
- Backend authorization is enforced in API dependencies; hiding a navigation
  item is not treated as access control. See the [API contract](api.md).
- The database supports imported observations, event records, environmental
  grids, protected areas, simulated depot specifications, candidate-cluster
  snapshots, ingestion history and user identity. It does not currently support
  the operational workflows listed as unavailable above.
- Source files reviewed include the [database models](../backend/app/db/models.py),
  [authentication API](../backend/app/api/auth.py),
  [catalog API](../backend/app/api/catalog.py),
  [cluster API](../backend/app/api/clusters.py),
  [operations API](../backend/app/api/operations.py),
  [ingestion service](../backend/app/ingestion/service.py),
  [login form](../frontend/src/components/auth/LoginForm.tsx) and
  [registration form](../frontend/src/components/auth/RegisterForm.tsx).
- Frontend lint, type-check and production build are the available checks in
  this environment. Backend tests, migrations and end-to-end authorization
  against PostgreSQL/PostGIS still need to run in an environment with Python
  dependencies and a database.
