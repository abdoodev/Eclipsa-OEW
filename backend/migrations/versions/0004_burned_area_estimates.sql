CREATE TABLE burned_area_estimates (
    estimate_id UUID NOT NULL,
    run_id UUID NOT NULL,
    cluster_id UUID NOT NULL,
    input_fingerprint VARCHAR NOT NULL,
    version INTEGER NOT NULL,
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    method_version VARCHAR NOT NULL,
    burned_area_ha FLOAT,
    burned_area_geom geometry(Geometry, 4326),
    reason VARCHAR,
    pre_scene JSONB,
    post_scene JSONB,
    resolution_m FLOAT,
    valid_pixel_coverage FLOAT,
    quality_flags JSONB NOT NULL,
    provenance JSONB NOT NULL,
    PRIMARY KEY (estimate_id),
    UNIQUE (run_id, cluster_id, input_fingerprint),
    UNIQUE (run_id, cluster_id, version),
    FOREIGN KEY (run_id, cluster_id)
        REFERENCES candidate_clusters (run_id, cluster_id),
    CHECK (burned_area_ha IS NULL OR burned_area_ha >= 0),
    CHECK (version > 0),
    CHECK (valid_pixel_coverage IS NULL OR (valid_pixel_coverage >= 0 AND valid_pixel_coverage <= 1))
);

CREATE INDEX ix_burned_area_latest
    ON burned_area_estimates (run_id, cluster_id, processed_at);
CREATE INDEX idx_burned_area_estimates_burned_area_geom
    ON burned_area_estimates USING gist (burned_area_geom);
