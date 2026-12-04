from datetime import date, datetime
from uuid import uuid4

import httpx
import numpy as np
import pytest
from geoalchemy2.shape import from_shape
from rasterio.crs import CRS
from rasterio.transform import from_origin
from shapely.geometry import Point
from sqlalchemy import select

from app.api.incidents import CauseOut, burned_area_dto, fire_evidence
from app.db.models import BurnedAreaEstimate, Candidate, ClusterRun
from app.imagery.burned_area import (
    DNBR_THRESHOLD,
    Estimate,
    PlanetaryComputerProvider,
    Scene,
    ScenePair,
    calculate_area_ha,
    clean_small_patches,
    estimate_burned_area,
    screen_arrays,
)
from app.imagery.store import save_estimate
from app.ml.features import Member, extract_thermal


class Catalog:
    user_credentials_required = False

    def __init__(self, pre=None, post=None):
        self.pre = pre or []
        self.post = post or []

    def search(self, bbox, start, end):
        return self.pre if end < date(2016, 10, 1) else self.post

    def sign(self, href):
        return href


def item(item_id, acquired_at, cloud):
    return {
        "id": item_id,
        "properties": {
            "datetime": acquired_at,
            "eo:cloud_cover": cloud,
            "proj:epsg": 32610,
            "s2:mgrs_tile": "T10SFF",
            "s2:processing_baseline": "02.12",
        },
        "assets": {
            name: {"href": f"https://example.test/{item_id}/{name}.tif"}
            for name in ("B04", "B08", "B12", "SCL")
        },
    }


def arrays(shape=(4, 4)):
    return (
        np.full(shape, 8000, dtype=np.uint16),
        np.full(shape, 1000, dtype=np.uint16),
        np.full(shape, 1000, dtype=np.uint16),
        np.full(shape, 4, dtype=np.uint8),
        np.full(shape, 2000, dtype=np.uint16),
        np.full(shape, 4000, dtype=np.uint16),
        np.full(shape, 4, dtype=np.uint8),
        np.ones(shape, dtype=bool),
    )


def test_no_post_event_scene_returns_null_area_with_reason():
    pre = item("pre", "2016-07-21T18:39:22Z", 0.7)
    estimate = estimate_burned_area(
        Catalog(pre=[pre]),
        {"type": "Point", "coordinates": [-121.72, 36.26]},
        date(2016, 7, 22),
        date(2016, 10, 13),
    )
    assert estimate.burned_area_ha is None
    assert estimate.geometry is None
    assert estimate.reason == "no_post_event_scene"
    assert estimate.input_fingerprint
    delivered = burned_area_dto(None)
    assert delivered.burned_area_ha is None
    assert delivered.burned_area_geojson is None
    assert delivered.reason == "imagery_not_processed"
    assert delivered.estimate_version is None


def test_fully_clouded_scenes_are_rejected():
    catalog = Catalog(
        pre=[item("pre-cloud", "2016-07-21T18:39:22Z", 99)],
        post=[item("post-cloud", "2016-10-22T18:54:32Z", 99)],
    )
    estimate = estimate_burned_area(
        catalog,
        {"type": "Point", "coordinates": [-121.72, 36.26]},
        date(2016, 7, 22),
        date(2016, 10, 13),
    )
    assert estimate.burned_area_ha is None
    assert estimate.reason == "clouded_imagery"
    assert estimate.provenance["rejected_scenes"][0]["cloud_percent_scene"] == 99


def test_partial_valid_pixel_coverage_is_measured():
    data = list(arrays())
    data[3][:, :2] = 9
    data[6][:, :1] = 10
    result = screen_arrays(*data, min_valid_coverage=0.3)
    assert result.reason is None
    assert result.valid_pixel_coverage == 0.5
    assert np.all(result.mask[:, 2:])


def test_empty_screened_mask_remains_empty():
    data = list(arrays())
    data[1][:] = 8000  # pre-event NDVI is zero
    result = screen_arrays(*data)
    assert result.reason == "empty_mask"
    assert not result.mask.any()


def test_sieve_removes_isolated_noise_but_keeps_nine_pixel_patch():
    mask = np.zeros((12, 12), dtype=bool)
    mask[1:4, 1:4] = True
    mask[9, 9] = True
    cleaned = clean_small_patches(mask, min_pixels=9)
    assert cleaned.sum() == 9
    assert cleaned[2, 2]
    assert not cleaned[9, 9]


def test_hectare_calculation_uses_projected_pixel_area():
    transform = from_origin(0, 100, 20, 20)
    assert calculate_area_ha(25, transform, CRS.from_epsg(32610)) == pytest.approx(1.0)


def test_public_provider_does_not_require_imagery_credentials():
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        assert "authorization" not in request.headers
        assert request.url.path.endswith("/token/sentinel-2-l2a")
        return httpx.Response(
            200,
            json={
                "token": "se=2030-01-01T00%3A00%3A00Z&sig=ephemeral",
                "msft:expiry": "2030-01-01T00:00:00Z",
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    provider = PlanetaryComputerProvider(client)
    assert provider.user_credentials_required is False
    signed = provider.sign("https://example.test/asset.tif")
    assert signed.startswith("https://example.test/asset.tif?se=")
    assert signed.endswith("sig=ephemeral")
    assert provider.sign("https://example.test/asset.tif") == signed
    assert calls == 1
    client.close()


def test_mask_and_fingerprint_are_reproducible():
    data = arrays()
    first = screen_arrays(*data)
    second = screen_arrays(*data)
    assert np.array_equal(first.mask, second.mask)
    assert first.valid_pixel_coverage == second.valid_pixel_coverage
    pre = Scene.from_item(item("pre", "2016-07-21T18:39:22Z", 0.7))
    post = Scene.from_item(item("post", "2016-10-22T18:54:32Z", 7.2))
    pair = ScenePair(pre, post)
    aoi = {"type": "Point", "coordinates": [-121.72, 36.26]}
    from app.imagery.burned_area import fingerprint

    assert fingerprint(pair, aoi, DNBR_THRESHOLD, 9) == fingerprint(
        pair, aoi, DNBR_THRESHOLD, 9
    )


def test_evidence_output_is_not_a_probability():
    members = [
        Member(
            i,
            str(i),
            -121.7 + i / 10000,
            36.2 + i / 10000,
            datetime.fromisoformat(f"2016-08-01T0{i}:00:00+00:00"),
            confidence_label="high",
        )
        for i in range(3)
    ]
    evidence = fire_evidence(
        extract_thermal(members), status="candidate", burned_area_ha=None
    )
    assert evidence.score_kind == "unvalidated_evidence_heuristic_0_100"
    assert evidence.tier != "independently_corroborated"
    assert any("calibrated" in reason for reason in evidence.missing_evidence)
    assert CauseOut(reasons=["cause unknown"]).label is None


def test_estimate_history_is_append_only_and_identical_inputs_are_idempotent(db):
    run_id, cluster_id = uuid4(), uuid4()
    now = datetime.fromisoformat("2016-08-18T05:49:00+00:00")
    db.add(
        ClusterRun(
            run_id=run_id,
            source="fixture",
            algorithm="dbscan-test",
            parameters={},
            summary={},
        )
    )
    db.flush()
    db.add(
        Candidate(
            run_id=run_id,
            cluster_id=cluster_id,
            geom=from_shape(Point(-121.7, 36.2), srid=4326),
            bbox=[-121.7, 36.2, -121.7, 36.2],
            detection_count=1,
            first_at=now,
            last_at=now,
            duration_seconds=0,
            frp_count=0,
            mean_frp_mw=None,
            max_frp_mw=None,
        )
    )
    db.flush()
    first = Estimate(
        burned_area_ha=None,
        geometry=None,
        reason="no_post_event_scene",
        pre_scene=None,
        post_scene=None,
        resolution_m=None,
        valid_pixel_coverage=None,
        quality_flags=[],
        input_fingerprint="a" * 64,
        provenance={},
    )
    saved_first = save_estimate(db, run_id, cluster_id, first)
    assert (
        save_estimate(db, run_id, cluster_id, first).estimate_id
        == saved_first.estimate_id
    )
    second = Estimate(
        burned_area_ha=12.5,
        geometry={
            "type": "Polygon",
            "coordinates": [
                [[-121.7, 36.2], [-121.6, 36.2], [-121.6, 36.3], [-121.7, 36.2]]
            ],
        },
        reason=None,
        pre_scene={"item_id": "pre"},
        post_scene={"item_id": "new-post"},
        resolution_m=20.0,
        valid_pixel_coverage=0.9,
        quality_flags=[],
        input_fingerprint="b" * 64,
        provenance={},
    )
    saved_second = save_estimate(db, run_id, cluster_id, second)
    rows = db.scalars(
        select(BurnedAreaEstimate)
        .where(BurnedAreaEstimate.run_id == run_id)
        .order_by(BurnedAreaEstimate.version)
    ).all()
    assert saved_second.version == 2
    assert [row.version for row in rows] == [1, 2]
    assert rows[0].reason == "no_post_event_scene"
    assert rows[1].burned_area_ha == 12.5
    delivered = burned_area_dto(saved_second)
    assert delivered.estimate_version == 2
    assert delivered.burned_area_ha == 12.5
    assert delivered.burned_area_geojson["type"] == "Polygon"
