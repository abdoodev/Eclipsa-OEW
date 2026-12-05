CREATE TABLE recon_depots (
  depot_id varchar PRIMARY KEY,
  name varchar NOT NULL,
  geom geometry(POINT, 4326) NOT NULL,
  max_sustained_wind_kmh double precision NOT NULL DEFAULT 35 CHECK (max_sustained_wind_kmh >= 0),
  max_gust_kmh double precision NOT NULL DEFAULT 45 CHECK (max_gust_kmh >= 0),
  active boolean NOT NULL DEFAULT true,
  synthetic boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ST_IsValid(geom))
);

INSERT INTO recon_depots (depot_id, name, geom, max_sustained_wind_kmh, max_gust_kmh)
SELECT source || ':' || depot_id, name, geom, max_safe_wind_kmh, max_safe_wind_kmh * 1.25
FROM uav_depots
ON CONFLICT (depot_id) DO NOTHING;

INSERT INTO recon_depots (depot_id, name, geom, synthetic)
SELECT 'demo-soberanes-synthetic', 'Synthetic demo depot (Soberanes scenario)',
       ST_SetSRID(ST_MakePoint(-121.65, 36.25), 4326), true
WHERE NOT EXISTS (SELECT 1 FROM recon_depots WHERE active);

CREATE TABLE recon_profiles (
  profile_id varchar PRIMARY KEY,
  version integer NOT NULL CHECK (version > 0),
  config jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO recon_profiles (profile_id, version, config) VALUES (
  'default-sim-v1', 1,
  '{"cruise_airspeed_kmh":48,"battery_capacity_wh":900,"cruise_power_w":450,"sensor_swath_m":600,"rtb_reserve_pct":0.25,"return_safety_factor":1.15,"minimum_ground_speed_kmh":12,"lane_overlap":0.2,"takeoff_landing_overhead_wh":30,"max_coverage_area_km2":80,"arrival_safety_margin_min":15,"priority_weights":{"threat":0.4,"uncertainty":0.3,"growth":0.2,"staleness":0.1},"simulation_step_seconds":60,"wind_max_age_minutes":90}'::jsonb
) ON CONFLICT (profile_id) DO NOTHING;

CREATE TABLE recon_assessments (
  assessment_id uuid PRIMARY KEY,
  run_id uuid NOT NULL,
  cluster_id uuid NOT NULL,
  decision varchar NOT NULL CHECK (decision IN ('GO','GO_REDUCED','HOLD','NO_GO')),
  reasons jsonb NOT NULL,
  priority_score double precision NOT NULL CHECK (priority_score BETWEEN 0 AND 1),
  mission_type varchar,
  input_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, cluster_id) REFERENCES candidate_clusters(run_id, cluster_id)
);
CREATE INDEX ix_recon_assessment_incident ON recon_assessments (run_id, cluster_id, created_at);

CREATE TABLE recon_missions (
  mission_id uuid PRIMARY KEY,
  run_id uuid NOT NULL,
  cluster_id uuid NOT NULL,
  depot_id varchar NOT NULL REFERENCES recon_depots(depot_id),
  state varchar NOT NULL CHECK (state IN ('PLANNED','ENROUTE','SWEEPING','RETURNING','LANDED','HOLDING','GROUNDED','ABORTED','EMERGENCY_LANDING')),
  mission_type varchar NOT NULL CHECK (mission_type IN ('VERIFY','FRONT_TRACKING')),
  route jsonb NOT NULL,
  route_legs jsonb NOT NULL,
  coverage_pct double precision NOT NULL CHECK (coverage_pct BETWEEN 0 AND 100),
  energy_plan jsonb NOT NULL,
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true),
  synthetic_input boolean NOT NULL DEFAULT false,
  simulation_time timestamptz,
  current_waypoint integer NOT NULL DEFAULT 0 CHECK (current_waypoint >= 0),
  leg_progress_seconds double precision NOT NULL DEFAULT 0 CHECK (leg_progress_seconds >= 0),
  paused boolean NOT NULL DEFAULT false,
  speed_multiplier double precision NOT NULL DEFAULT 1 CHECK (speed_multiplier BETWEEN 0.25 AND 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  FOREIGN KEY (run_id, cluster_id) REFERENCES candidate_clusters(run_id, cluster_id)
);
CREATE INDEX ix_recon_mission_state ON recon_missions (state, created_at);
CREATE UNIQUE INDEX uq_recon_one_active_mission_per_incident
  ON recon_missions (run_id, cluster_id)
  WHERE state IN ('PLANNED','ENROUTE','SWEEPING','RETURNING','HOLDING');

CREATE TABLE recon_events (
  event_id bigserial PRIMARY KEY,
  mission_id uuid NOT NULL REFERENCES recon_missions(mission_id),
  event_type varchar NOT NULL,
  payload jsonb NOT NULL,
  simulation_time timestamptz NOT NULL,
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true)
);
CREATE INDEX ix_recon_events_mission_id ON recon_events (mission_id);

CREATE TABLE recon_telemetry (
  telemetry_id bigserial PRIMARY KEY,
  mission_id uuid NOT NULL REFERENCES recon_missions(mission_id),
  simulation_time timestamptz NOT NULL,
  geom geometry(POINT, 4326) NOT NULL,
  altitude_m double precision NOT NULL CHECK (altitude_m >= 0),
  airspeed_kmh double precision NOT NULL CHECK (airspeed_kmh >= 0),
  ground_speed_kmh double precision NOT NULL CHECK (ground_speed_kmh >= 0),
  heading_deg double precision NOT NULL,
  battery_wh double precision NOT NULL CHECK (battery_wh >= 0),
  state varchar NOT NULL,
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true)
);
CREATE INDEX ix_recon_telemetry_mission_id ON recon_telemetry (mission_id);

CREATE INDEX idx_recon_depots_geom ON recon_depots USING gist (geom);
CREATE INDEX idx_recon_telemetry_geom ON recon_telemetry USING gist (geom);
