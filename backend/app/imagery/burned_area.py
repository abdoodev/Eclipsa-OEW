"""Sentinel-2 NBR change screening and burned-area geometry generation.

The thresholds are a documented screening heuristic. They are not a universal
burn definition and do not establish an incident's cause or official boundary.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from typing import Any, Protocol
from urllib.parse import urlsplit, urlunsplit

import httpx
import numpy as np
from shapely import transform as transform_geometry
from shapely.geometry import GeometryCollection, mapping, shape
from shapely.ops import unary_union

STAC_SEARCH = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
SAS_TOKEN = "https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-2-l2a"
METHOD_VERSION = "s2-dnbr-screen-v2"
COLLECTION = "sentinel-2-l2a"
MAX_SCENE_CLOUD_PERCENT = 60.0
MIN_VALID_COVERAGE = 0.30
MIN_PATCH_PIXELS = 9
DNBR_THRESHOLD = 0.10
PRE_NDVI_THRESHOLD = 0.20
CLOUD_SCL_CLASSES = (0, 1, 3, 8, 9, 10, 11)


class ImageryProviderError(RuntimeError):
    """A provider request or asset read failed; never includes signed URLs."""


class SceneProvider(Protocol):
    user_credentials_required: bool

    def search(
        self, bbox: list[float], start: date, end: date
    ) -> list[dict[str, Any]]: ...

    def sign(self, href: str) -> str: ...


class PlanetaryComputerProvider:
    """Public STAC catalog and public short-lived SAS signer; no user key needed."""

    user_credentials_required = False

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=60.0, follow_redirects=True)
        self._owns_client = client is None
        self._signed: dict[str, tuple[str, datetime]] = {}
        self._collection_token: str | None = None
        self._token_expiry: datetime | None = None
        self._last_sign_at = 0.0

    def close(self) -> None:
        if self._owns_client:
            self.client.close()

    def search(self, bbox: list[float], start: date, end: date) -> list[dict[str, Any]]:
        try:
            response = self.client.post(
                STAC_SEARCH,
                json={
                    "collections": [COLLECTION],
                    "bbox": bbox,
                    "datetime": f"{start.isoformat()}T00:00:00Z/{end.isoformat()}T23:59:59Z",
                    "limit": 100,
                },
            )
            response.raise_for_status()
            return response.json().get("features", [])
        except (httpx.HTTPError, ValueError) as exc:
            raise ImageryProviderError("Sentinel-2 catalog search failed") from exc

    def sign(self, href: str) -> str:
        cached = self._signed.get(href)
        now = datetime.now(timezone.utc)
        if cached and cached[1] > now + timedelta(minutes=5):
            return cached[0]
        for attempt in range(5):
            delay = 0.4 - (time.monotonic() - self._last_sign_at)
            if delay > 0:
                time.sleep(delay)
            try:
                needs_token = (
                    self._collection_token is None
                    or self._token_expiry is None
                    or self._token_expiry
                    <= datetime.now(timezone.utc) + timedelta(minutes=5)
                )
                if needs_token:
                    response = self.client.get(SAS_TOKEN)
                else:
                    response = None
                self._last_sign_at = time.monotonic()
                if response is not None and response.status_code == 429 and attempt < 4:
                    retry_after = response.headers.get("Retry-After")
                    time.sleep(float(retry_after) if retry_after else 2**attempt)
                    continue
                if response is not None:
                    response.raise_for_status()
                    token_data = response.json()
                    token = token_data.get("token")
                    expiry = token_data.get("msft:expiry")
                    if not token or not expiry:
                        raise ImageryProviderError(
                            "Imagery provider returned no collection token"
                        )
                    self._collection_token = token
                    self._token_expiry = datetime.fromisoformat(
                        expiry.replace("Z", "+00:00")
                    )
                if not self._collection_token:
                    raise ImageryProviderError(
                        "Imagery provider returned no collection token"
                    )
                parts = urlsplit(href)
                query = (
                    f"{parts.query}&{self._collection_token}"
                    if parts.query
                    else self._collection_token
                )
                signed_href = urlunsplit(
                    (parts.scheme, parts.netloc, parts.path, query, parts.fragment)
                )
                self._signed[href] = (signed_href, self._token_expiry)
                return signed_href
            except (httpx.HTTPError, ValueError):
                raise ImageryProviderError("Imagery asset signing failed") from None
        raise ImageryProviderError("Imagery asset signing failed after rate limits")


@dataclass(frozen=True)
class Scene:
    item_id: str
    acquired_at: datetime
    cloud_percent: float
    mgrs_tile: str
    epsg: int
    processing_version: str | None
    assets: dict[str, str]

    @classmethod
    def from_item(cls, item: dict[str, Any]) -> Scene | None:
        properties = item.get("properties", {})
        assets = item.get("assets", {})
        selected = {
            key: assets[key]["href"]
            for key in ("B04", "B08", "B12", "SCL")
            if assets.get(key, {}).get("href")
        }
        try:
            acquired = datetime.fromisoformat(
                properties["datetime"].replace("Z", "+00:00")
            )
            cloud = float(properties["eo:cloud_cover"])
            epsg = int(properties["proj:epsg"])
            tile = str(properties["s2:mgrs_tile"])
        except (KeyError, TypeError, ValueError):
            return None
        if acquired.tzinfo is None or len(selected) != 4:
            return None
        return cls(
            item_id=str(item.get("id", "unknown")),
            acquired_at=acquired.astimezone(timezone.utc),
            cloud_percent=cloud,
            mgrs_tile=tile,
            epsg=epsg,
            processing_version=properties.get("s2:processing_baseline"),
            assets=selected,
        )


@dataclass(frozen=True)
class ScenePair:
    pre: Scene
    post: Scene
    rejected_clouded_post_count: int = 0


@dataclass
class Estimate:
    burned_area_ha: float | None
    geometry: dict[str, Any] | None
    reason: str | None
    pre_scene: dict[str, Any] | None
    post_scene: dict[str, Any] | None
    resolution_m: float | None
    valid_pixel_coverage: float | None
    quality_flags: list[str]
    method_version: str = METHOD_VERSION
    threshold: float = DNBR_THRESHOLD
    input_fingerprint: str | None = None
    provenance: dict[str, Any] | None = None

    def payload(self) -> dict[str, Any]:
        return asdict(self)


def scene_pair(
    provider: SceneProvider,
    bbox: list[float],
    event_start: date,
    event_end: date,
    pre_days: int = 60,
    post_days: int = 60,
    max_cloud_percent: float = MAX_SCENE_CLOUD_PERCENT,
) -> ScenePair | None:
    pre_items = provider.search(
        bbox, event_start - timedelta(days=pre_days), event_start - timedelta(days=1)
    )
    post_items = provider.search(
        bbox, event_end + timedelta(days=1), event_end + timedelta(days=post_days)
    )
    pre_scenes = [scene for item in pre_items if (scene := Scene.from_item(item))]
    post_scenes_all = [scene for item in post_items if (scene := Scene.from_item(item))]
    if not pre_scenes or not post_scenes_all:
        return None
    usable_pre = [
        scene for scene in pre_scenes if scene.cloud_percent <= max_cloud_percent
    ]
    usable_post = [
        scene for scene in post_scenes_all if scene.cloud_percent <= max_cloud_percent
    ]
    if not usable_pre or not usable_post:
        return None
    selected_pairs = _select_tile_pairs(
        usable_pre,
        usable_post,
        event_start,
        event_end,
        len(post_scenes_all) - len(usable_post),
    )
    if not selected_pairs:
        return None
    return min(selected_pairs, key=lambda p: _scene_pair_key(p, event_start, event_end))


def _ratio(numerator: np.ndarray, denominator: np.ndarray) -> np.ndarray:
    result = np.zeros(numerator.shape, dtype=np.float32)
    np.divide(numerator, denominator, out=result, where=denominator != 0)
    return result


def candidate_mask(
    pre_nir: np.ndarray,
    pre_red: np.ndarray,
    pre_swir: np.ndarray,
    pre_scl: np.ndarray,
    post_nir: np.ndarray,
    post_swir: np.ndarray,
    post_scl: np.ndarray,
    inside_aoi: np.ndarray,
    *,
    d_nbr_threshold: float = DNBR_THRESHOLD,
    ndvi_threshold: float = PRE_NDVI_THRESHOLD,
) -> tuple[np.ndarray, np.ndarray, float]:
    """Return screened mask, valid pixels, and valid coverage within the AOI."""
    aoi_pixels = int(np.count_nonzero(inside_aoi))
    if not aoi_pixels:
        return (
            np.zeros_like(inside_aoi, dtype=bool),
            np.zeros_like(inside_aoi, dtype=bool),
            0.0,
        )
    valid = (
        inside_aoi
        & ~np.isin(pre_scl, CLOUD_SCL_CLASSES)
        & ~np.isin(post_scl, CLOUD_SCL_CLASSES)
        & ((pre_nir + pre_swir) > 0)
        & ((post_nir + post_swir) > 0)
        & ((pre_nir + pre_red) > 0)
    )
    pre_nbr = _ratio(pre_nir.astype(np.float32) - pre_swir, pre_nir + pre_swir)
    post_nbr = _ratio(post_nir.astype(np.float32) - post_swir, post_nir + post_swir)
    pre_ndvi = _ratio(pre_nir.astype(np.float32) - pre_red, pre_nir + pre_red)
    dnbr = pre_nbr - post_nbr
    raw = valid & (pre_ndvi >= ndvi_threshold) & (dnbr >= d_nbr_threshold)
    coverage = float(np.count_nonzero(valid) / aoi_pixels)
    return raw, valid, coverage


def clean_small_patches(
    mask: np.ndarray, min_pixels: int = MIN_PATCH_PIXELS
) -> np.ndarray:
    """Drop connected mask components smaller than nine 20 m pixels (0.36 ha)."""
    from rasterio.features import sieve

    if not np.any(mask):
        return np.zeros_like(mask, dtype=bool)
    return sieve(mask.astype(np.uint8), size=min_pixels, connectivity=8).astype(bool)


@dataclass(frozen=True)
class ScreenedMask:
    mask: np.ndarray
    valid: np.ndarray
    valid_pixel_coverage: float
    reason: str | None


def screen_arrays(
    pre_nir: np.ndarray,
    pre_red: np.ndarray,
    pre_swir: np.ndarray,
    pre_scl: np.ndarray,
    post_nir: np.ndarray,
    post_swir: np.ndarray,
    post_scl: np.ndarray,
    inside_aoi: np.ndarray,
    *,
    min_valid_coverage: float = MIN_VALID_COVERAGE,
    d_nbr_threshold: float = DNBR_THRESHOLD,
    min_patch_pixels: int = MIN_PATCH_PIXELS,
) -> ScreenedMask:
    raw, valid, coverage = candidate_mask(
        pre_nir,
        pre_red,
        pre_swir,
        pre_scl,
        post_nir,
        post_swir,
        post_scl,
        inside_aoi,
        d_nbr_threshold=d_nbr_threshold,
    )
    if coverage < min_valid_coverage:
        return ScreenedMask(
            np.zeros_like(raw), valid, coverage, "insufficient_valid_pixels"
        )
    cleaned = clean_small_patches(raw, min_patch_pixels)
    return ScreenedMask(
        cleaned,
        valid,
        coverage,
        "empty_mask" if not np.any(cleaned) else None,
    )


def calculate_area_ha(pixel_count: int, transform: Any, crs: Any) -> float:
    """Calculate area from projected pixel area, requiring linear metre units."""
    if pixel_count < 0 or not crs or not crs.is_projected:
        raise ValueError("Area requires a projected raster CRS and non-negative pixels")
    units = str(crs.linear_units).lower()
    if units not in {"metre", "meter"}:
        raise ValueError("Area CRS axes must use metres")
    pixel_area = abs(transform.a * transform.e - transform.b * transform.d)
    if not math.isfinite(pixel_area) or pixel_area <= 0:
        raise ValueError("Raster transform has no positive pixel area")
    return pixel_count * pixel_area / 10_000


def _scene_metadata(scene: Scene) -> dict[str, Any]:
    return {
        "source": "Microsoft Planetary Computer / Sentinel-2 L2A",
        "collection": COLLECTION,
        "item_id": scene.item_id,
        "acquired_at": scene.acquired_at.isoformat().replace("+00:00", "Z"),
        "cloud_percent_scene": scene.cloud_percent,
        "mgrs_tile": scene.mgrs_tile,
        "epsg": scene.epsg,
        "processing_version": scene.processing_version,
        "bands": ["B04", "B08", "B12", "SCL"],
        "signed_asset_urls_stored": False,
    }


def _no_area(
    reason: str, pair: ScenePair | None = None, flags: list[str] | None = None
) -> Estimate:
    return Estimate(
        burned_area_ha=None,
        geometry=None,
        reason=reason,
        pre_scene=_scene_metadata(pair.pre) if pair else None,
        post_scene=_scene_metadata(pair.post) if pair else None,
        resolution_m=20.0 if pair else None,
        valid_pixel_coverage=None,
        quality_flags=flags or [],
        provenance={
            "catalog": STAC_SEARCH,
            "auth_api": SAS_TOKEN,
            "provider_requires_user_credentials": False,
        },
    )


def _read_band(
    provider: SceneProvider,
    href: str,
    crs: Any,
    affine: Any,
    width: int,
    height: int,
    resampling: Any,
) -> np.ndarray:
    import rasterio
    from rasterio.vrt import WarpedVRT

    signed_href = provider.sign(href)
    try:
        with rasterio.open(signed_href) as source:
            with WarpedVRT(
                source,
                crs=crs,
                transform=affine,
                width=width,
                height=height,
                resampling=resampling,
            ) as warped:
                return warped.read(1)
    except Exception:
        raise ImageryProviderError(
            "Unable to read a Sentinel-2 asset; signed URL redacted"
        ) from None


def process_pair(
    provider: SceneProvider,
    pair: ScenePair,
    aoi_geojson: dict[str, Any],
    *,
    valid_regions: list | None = None,
    min_valid_coverage: float = MIN_VALID_COVERAGE,
    d_nbr_threshold: float = DNBR_THRESHOLD,
    min_patch_pixels: int = MIN_PATCH_PIXELS,
) -> Estimate:
    """Read co-registered COG windows, compute dNBR, and polygonize screened pixels."""
    import rasterio
    from pyproj import Transformer
    from rasterio.features import geometry_mask, shapes
    from rasterio.transform import Affine
    from rasterio.vrt import WarpedVRT
    from rasterio.warp import Resampling

    pre_swir_url = provider.sign(pair.pre.assets["B12"])
    try:
        with rasterio.open(pre_swir_url) as base:
            crs = base.crs
            if crs is None or not crs.is_projected:
                return _no_area("unsupported_image_crs", pair)
            pixel_units = str(crs.linear_units).lower()
            if pixel_units not in {"metre", "meter"}:
                return _no_area("unsupported_area_units", pair)
            project = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform
            unproject = Transformer.from_crs(crs, "EPSG:4326", always_xy=True).transform
            aoi_projected = transform_geometry(
                shape(aoi_geojson), project, interleaved=False
            )
            min_x, min_y, max_x, max_y = aoi_projected.bounds
            resolution_x, resolution_y = abs(base.transform.a), abs(base.transform.e)
            left = (
                base.transform.c
                + math.floor((min_x - base.transform.c) / resolution_x) * resolution_x
            )
            top = (
                base.transform.f
                - math.floor((base.transform.f - max_y) / resolution_y) * resolution_y
            )
            width = max(1, math.ceil((max_x - left) / resolution_x))
            height = max(1, math.ceil((top - min_y) / resolution_y))
            affine = Affine(resolution_x, 0, left, 0, -resolution_y, top)
            with WarpedVRT(
                base,
                crs=crs,
                transform=affine,
                width=width,
                height=height,
                resampling=Resampling.average,
                nodata=0,
            ) as warped:
                pre_swir = warped.read(1)
    except ImageryProviderError:
        raise
    except Exception:
        raise ImageryProviderError(
            "Unable to open Sentinel-2 shortwave infrared asset"
        ) from None

    pre_nir = _read_band(
        provider, pair.pre.assets["B08"], crs, affine, width, height, Resampling.average
    )
    pre_red = _read_band(
        provider, pair.pre.assets["B04"], crs, affine, width, height, Resampling.average
    )
    pre_scl = _read_band(
        provider, pair.pre.assets["SCL"], crs, affine, width, height, Resampling.nearest
    )
    post_nir = _read_band(
        provider,
        pair.post.assets["B08"],
        crs,
        affine,
        width,
        height,
        Resampling.average,
    )
    post_swir = _read_band(
        provider,
        pair.post.assets["B12"],
        crs,
        affine,
        width,
        height,
        Resampling.average,
    )
    post_scl = _read_band(
        provider,
        pair.post.assets["SCL"],
        crs,
        affine,
        width,
        height,
        Resampling.nearest,
    )

    inside = geometry_mask(
        [mapping(aoi_projected)], (height, width), affine, invert=True
    )
    screened = screen_arrays(
        pre_nir,
        pre_red,
        pre_swir,
        pre_scl,
        post_nir,
        post_swir,
        post_scl,
        inside,
        min_valid_coverage=min_valid_coverage,
        d_nbr_threshold=d_nbr_threshold,
        min_patch_pixels=min_patch_pixels,
    )
    if valid_regions is not None and screened.valid.any():
        regions = [
            shape(g)
            for g, _ in shapes(
                screened.valid.astype(np.uint8), mask=screened.valid, transform=affine
            )
        ]
        valid_regions.append(
            transform_geometry(unary_union(regions), unproject, interleaved=False)
        )
    cleaned, coverage = screened.mask, screened.valid_pixel_coverage
    flags = []
    if coverage < 0.8:
        flags.append("partial_valid_pixel_coverage")
    if pair.rejected_clouded_post_count:
        flags.append("cloudier_post_scenes_rejected")
    if screened.reason == "insufficient_valid_pixels":
        result = _no_area("insufficient_valid_pixels", pair, flags)
        result.valid_pixel_coverage = round(coverage, 6)
        result.input_fingerprint = fingerprint(
            pair, aoi_geojson, d_nbr_threshold, min_patch_pixels
        )
        return result

    pixel_count = int(np.count_nonzero(cleaned))
    if screened.reason == "empty_mask" or pixel_count == 0:
        result = _no_area("empty_mask", pair, flags)
        result.valid_pixel_coverage = round(coverage, 6)
        result.input_fingerprint = fingerprint(
            pair, aoi_geojson, d_nbr_threshold, min_patch_pixels
        )
        return result

    polygons = [
        shape(geometry)
        for geometry, value in shapes(
            cleaned.astype(np.uint8), mask=cleaned, transform=affine
        )
        if value == 1
    ]
    projected_geometry = unary_union(polygons)
    if projected_geometry.is_empty:
        result = _no_area("empty_mask", pair, flags)
        result.valid_pixel_coverage = round(coverage, 6)
        return result
    geometry = transform_geometry(projected_geometry, unproject, interleaved=False)
    if geometry.geom_type == "Polygon":
        geometry = GeometryCollection([geometry]) if geometry.is_empty else geometry
    if geometry.geom_type not in {"Polygon", "MultiPolygon"}:
        polygons_geo = [
            part
            for part in getattr(geometry, "geoms", [])
            if part.geom_type == "Polygon"
        ]
        geometry = unary_union(polygons_geo)

    estimate = Estimate(
        burned_area_ha=round(calculate_area_ha(pixel_count, affine, crs), 4),
        geometry=mapping(geometry),
        reason=None,
        pre_scene=_scene_metadata(pair.pre),
        post_scene=_scene_metadata(pair.post),
        resolution_m=round(
            math.sqrt(abs(affine.a * affine.e - affine.b * affine.d)), 4
        ),
        valid_pixel_coverage=round(coverage, 6),
        quality_flags=flags,
        threshold=d_nbr_threshold,
        input_fingerprint=fingerprint(
            pair, aoi_geojson, d_nbr_threshold, min_patch_pixels
        ),
        provenance={
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "mask": "pre-event SCL valid and post-event SCL valid; pre-event NDVI >= 0.20; dNBR >= configured threshold",
            "noise_filter": f"8-connected sieve removes components under {min_patch_pixels} pixels",
            "area": "count of retained 20 m projected pixels times affine pixel area, converted to hectares",
            "reference_perimeter_used_for_detection": False,
        },
    )
    return estimate


def fingerprint(
    pair: ScenePair, aoi_geojson: dict[str, Any], threshold: float, min_pixels: int
) -> str:
    normalized = {
        "method": METHOD_VERSION,
        "pre": pair.pre.item_id,
        "post": pair.post.item_id,
        "aoi": aoi_geojson,
        "threshold": threshold,
        "min_pixels": min_pixels,
    }
    payload = json.dumps(
        normalized, sort_keys=True, separators=(",", ":"), allow_nan=False
    )
    return sha256(payload.encode()).hexdigest()


def _scene_pair_key(pair: ScenePair, event_start: date, event_end: date):
    return (
        (event_start - pair.pre.acquired_at.date()).days
        + (pair.post.acquired_at.date() - event_end).days
        + 0.1 * (pair.pre.cloud_percent + pair.post.cloud_percent),
        pair.pre.cloud_percent + pair.post.cloud_percent,
        pair.pre.item_id,
        pair.post.item_id,
    )


def _select_tile_pairs(
    pre_scenes: list[Scene],
    post_scenes: list[Scene],
    event_start: date,
    event_end: date,
    rejected_clouded_post_count: int,
) -> list[ScenePair]:
    tiles = sorted(
        {
            (pre.mgrs_tile, pre.epsg)
            for pre in pre_scenes
            if any(
                post.mgrs_tile == pre.mgrs_tile and post.epsg == pre.epsg
                for post in post_scenes
            )
        }
    )
    results = []
    for tile, epsg in tiles:
        pairs = [
            ScenePair(pre, post, rejected_clouded_post_count)
            for pre in pre_scenes
            for post in post_scenes
            if pre.mgrs_tile == tile
            and pre.epsg == epsg
            and post.mgrs_tile == tile
            and post.epsg == epsg
        ]
        if pairs:
            results.append(
                min(pairs, key=lambda p: _scene_pair_key(p, event_start, event_end))
            )
    return results


def _combine_tile_estimates(
    estimates: list[Estimate],
    valid_regions: list,
    aoi_geojson: dict[str, Any],
    min_valid_coverage: float,
    d_nbr_threshold: float,
    min_patch_pixels: int,
) -> Estimate:
    from pyproj import Transformer

    from_crs = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True).transform
    to_crs = Transformer.from_crs("EPSG:5070", "EPSG:4326", always_xy=True).transform
    aoi = transform_geometry(shape(aoi_geojson), from_crs, interleaved=False)
    valid = unary_union(
        [
            transform_geometry(region, from_crs, interleaved=False)
            for region in valid_regions
        ]
    )
    coverage = valid.intersection(aoi).area / aoi.area
    contributing = [
        item for item in estimates if (item.valid_pixel_coverage or 0.0) > 0
    ]
    pre_items = [item.pre_scene for item in contributing if item.pre_scene]
    post_items = [item.post_scene for item in contributing if item.post_scene]
    tile_records = [
        {
            "pre_scene": item.pre_scene,
            "post_scene": item.post_scene,
            "burned_area_ha_tile": item.burned_area_ha,
            "reason": item.reason,
            "valid_pixel_coverage_of_full_aoi": item.valid_pixel_coverage,
            "quality_flags": item.quality_flags,
            "input_fingerprint": item.input_fingerprint,
        }
        for item in estimates
    ]
    fingerprint_value = sha256(
        json.dumps(
            {
                "method": METHOD_VERSION,
                "tiles": sorted(item.input_fingerprint or "" for item in estimates),
                "aoi": aoi_geojson,
                "threshold": d_nbr_threshold,
                "min_patch_pixels": min_patch_pixels,
            },
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        ).encode()
    ).hexdigest()
    pre = {
        "source": "Microsoft Planetary Computer / Sentinel-2 L2A",
        "items": pre_items,
    }
    post = {
        "source": "Microsoft Planetary Computer / Sentinel-2 L2A",
        "items": post_items,
    }
    flags = sorted(
        {
            flag
            for item in contributing
            for flag in item.quality_flags
            if flag != "partial_valid_pixel_coverage"
        }
    )
    if len(contributing) > 1:
        flags.append("multi_tile_mosaic")
    if len(contributing) < len(estimates):
        flags.append("tile_with_no_valid_pixels")
    if coverage < 0.8:
        flags.append("partial_valid_pixel_coverage")
    provenance = {
        "catalog": STAC_SEARCH,
        "auth_api": SAS_TOKEN,
        "provider_requires_user_credentials": False,
        "reference_perimeter_used_for_detection": False,
        "mosaic_method": "per-MGRS-tile dNBR masks unioned in EPSG:5070",
        "area": "equal-area projected area of the unsimplified unioned mask, converted to hectares",
        "tiles": tile_records,
    }
    if coverage < min_valid_coverage:
        return Estimate(
            None,
            None,
            "insufficient_valid_pixels",
            pre,
            post,
            20.0,
            round(coverage, 6),
            flags,
            input_fingerprint=fingerprint_value,
            provenance=provenance,
        )
    geometries = [shape(item.geometry) for item in estimates if item.geometry]
    if not geometries:
        return Estimate(
            None,
            None,
            "empty_mask",
            pre,
            post,
            20.0,
            round(coverage, 6),
            flags,
            input_fingerprint=fingerprint_value,
            provenance=provenance,
        )
    projected_union = unary_union(
        [
            transform_geometry(geometry, from_crs, interleaved=False)
            for geometry in geometries
        ]
    )
    union_geo = transform_geometry(projected_union, to_crs, interleaved=False)
    return Estimate(
        burned_area_ha=round(projected_union.area / 10_000, 4),
        geometry=mapping(union_geo),
        reason=None,
        pre_scene=pre,
        post_scene=post,
        resolution_m=20.0,
        valid_pixel_coverage=round(coverage, 6),
        quality_flags=flags,
        threshold=d_nbr_threshold,
        input_fingerprint=fingerprint_value,
        provenance=provenance,
    )


def estimate_burned_area(
    provider: SceneProvider,
    aoi_geojson: dict[str, Any],
    event_start: date,
    event_end: date,
    *,
    pre_days: int = 60,
    post_days: int = 60,
    max_scene_cloud_percent: float = MAX_SCENE_CLOUD_PERCENT,
    min_valid_coverage: float = MIN_VALID_COVERAGE,
    d_nbr_threshold: float = DNBR_THRESHOLD,
    min_patch_pixels: int = MIN_PATCH_PIXELS,
) -> Estimate:
    """Search by AOI and event dates, then estimate a distinct imagery mask."""
    from pyproj import Transformer

    # The collection uses UTM tiles. A local UTM projection keeps the search
    # envelope compact while buffering the detection-only AOI by five km.
    centroid = shape(aoi_geojson).centroid
    zone = max(1, min(60, int((centroid.x + 180) // 6) + 1))
    epsg = 32600 + zone if centroid.y >= 0 else 32700 + zone
    project = Transformer.from_crs(
        "EPSG:4326", f"EPSG:{epsg}", always_xy=True
    ).transform
    unproject = Transformer.from_crs(
        f"EPSG:{epsg}", "EPSG:4326", always_xy=True
    ).transform
    buffered = transform_geometry(
        shape(aoi_geojson), project, interleaved=False
    ).buffer(5000)
    bbox = list(transform_geometry(buffered, unproject, interleaved=False).bounds)
    processing_aoi = mapping(transform_geometry(buffered, unproject, interleaved=False))
    request_fingerprint = _request_fingerprint(
        aoi_geojson,
        event_start,
        event_end,
        pre_days,
        post_days,
        max_scene_cloud_percent,
    )
    pre_items = provider.search(
        bbox, event_start - timedelta(days=pre_days), event_start - timedelta(days=1)
    )
    post_items = provider.search(
        bbox, event_end + timedelta(days=1), event_end + timedelta(days=post_days)
    )
    pre_scenes = [scene for item in pre_items if (scene := Scene.from_item(item))]
    post_scenes = [scene for item in post_items if (scene := Scene.from_item(item))]
    if not pre_scenes:
        result = _no_area("no_pre_event_scene")
        result.input_fingerprint = request_fingerprint
        result.provenance = {
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "search_bbox": bbox,
            "rejected_scenes": [],
        }
        return result
    if not post_scenes:
        result = _no_area("no_post_event_scene")
        result.input_fingerprint = request_fingerprint
        result.provenance = {
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "search_bbox": bbox,
            "rejected_scenes": [],
        }
        return result
    usable_pre = [s for s in pre_scenes if s.cloud_percent <= max_scene_cloud_percent]
    usable_post = [s for s in post_scenes if s.cloud_percent <= max_scene_cloud_percent]
    if not usable_post:
        result = _no_area("clouded_imagery")
        result.input_fingerprint = request_fingerprint
        result.provenance = {
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "search_bbox": bbox,
            "rejected_scenes": [
                {
                    "item_id": s.item_id,
                    "acquired_at": s.acquired_at.isoformat(),
                    "cloud_percent_scene": s.cloud_percent,
                }
                for s in sorted(post_scenes, key=lambda s: (s.cloud_percent, s.item_id))
            ],
        }
        return result
    if not usable_pre:
        result = _no_area("clouded_imagery")
        result.input_fingerprint = request_fingerprint
        result.provenance = {
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "search_bbox": bbox,
            "rejected_scenes": [
                {
                    "item_id": s.item_id,
                    "acquired_at": s.acquired_at.isoformat(),
                    "cloud_percent_scene": s.cloud_percent,
                }
                for s in sorted(pre_scenes, key=lambda s: (s.cloud_percent, s.item_id))
            ],
        }
        return result
    selected_pairs = _select_tile_pairs(
        usable_pre,
        usable_post,
        event_start,
        event_end,
        len(post_scenes) - len(usable_post),
    )
    if not selected_pairs:
        result = _no_area("no_co_registered_scene_pair")
        result.input_fingerprint = request_fingerprint
        result.quality_flags = ["no_common_mgrs_tile"]
        result.provenance = {
            "catalog": STAC_SEARCH,
            "provider_requires_user_credentials": False,
            "search_bbox": bbox,
            "pre_scene_ids": sorted(s.item_id for s in usable_pre),
            "post_scene_ids": sorted(s.item_id for s in usable_post),
        }
        return result
    if len(selected_pairs) == 1:
        return process_pair(
            provider,
            selected_pairs[0],
            processing_aoi,
            min_valid_coverage=min_valid_coverage,
            d_nbr_threshold=d_nbr_threshold,
            min_patch_pixels=min_patch_pixels,
        )
    valid_regions = []
    tile_estimates = [
        process_pair(
            provider,
            pair,
            processing_aoi,
            valid_regions=valid_regions,
            min_valid_coverage=0.0,
            d_nbr_threshold=d_nbr_threshold,
            min_patch_pixels=min_patch_pixels,
        )
        for pair in selected_pairs
    ]
    return _combine_tile_estimates(
        tile_estimates,
        valid_regions,
        processing_aoi,
        min_valid_coverage,
        d_nbr_threshold,
        min_patch_pixels,
    )


def _request_fingerprint(
    aoi: dict[str, Any],
    event_start: date,
    event_end: date,
    pre_days: int,
    post_days: int,
    max_cloud: float,
) -> str:
    normalized = {
        "method": METHOD_VERSION,
        "aoi": aoi,
        "event_start": event_start.isoformat(),
        "event_end": event_end.isoformat(),
        "pre_days": pre_days,
        "post_days": post_days,
        "max_scene_cloud_percent": max_cloud,
    }
    payload = json.dumps(
        normalized, sort_keys=True, separators=(",", ":"), allow_nan=False
    )
    return sha256(payload.encode()).hexdigest()
