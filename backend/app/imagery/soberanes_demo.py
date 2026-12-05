"""Run the cached historical Soberanes case against public Sentinel-2 imagery."""

import argparse
import json
from datetime import date
from pathlib import Path

from pyproj import Transformer
from shapely import make_valid
from shapely import transform as transform_geometry
from shapely.geometry import MultiPoint, Point, mapping, shape
from shapely.ops import unary_union

from app.core.config import settings
from app.imagery.burned_area import PlanetaryComputerProvider, estimate_burned_area
from app.ml.history.acquire import ASSETS, snapshot
from app.ml.history.records import firms_members, vector_refs

SOBERANES_CLUSTERS = {
    "202ff9a7-96d7-52fb-a783-de881414d1ea",
    "23e23f2f-f689-5d16-a231-b61e234cd751",
    "55bd5e0e-55f2-5e2b-ad26-41f399612d6f",
    "86535059-2e6d-5059-9f64-05c0386401d5",
}
SOBERANES_INCIDENT = "eb4671d6-4d4d-431a-a6a7-0b2c1a7fdf8a"
SOBERANES_PERIMETER = "230302d0-2ba7-46d0-b870-525ae2e9c7a9"
SOBERANES_EVENT_START = date(2016, 7, 22)
SOBERANES_EVENT_END = date(2016, 10, 13)


def geojson_feature(geometry, properties):
    return {"type": "Feature", "geometry": mapping(geometry), "properties": properties}


def _polygons(geometry):
    if geometry.geom_type == "Polygon":
        return [geometry]
    if geometry.geom_type == "MultiPolygon":
        return list(geometry.geoms)
    return [
        part for part in getattr(geometry, "geoms", []) if part.geom_type == "Polygon"
    ]


def _path(geometry, bounds, width, height, pad, simplify_m=30):
    min_x, min_y, max_x, max_y = bounds
    scale = min(
        (width - 2 * pad) / (max_x - min_x), (height - 2 * pad) / (max_y - min_y)
    )
    draw = (
        geometry.simplify(simplify_m, preserve_topology=True)
        if simplify_m
        else geometry
    )

    def xy(point):
        x, y = point[:2]
        return pad + (x - min_x) * scale, height - pad - (y - min_y) * scale

    parts = []
    for polygon in _polygons(draw):
        for ring in [polygon.exterior, *polygon.interiors]:
            points = [xy(point) for point in ring.coords]
            if not points:
                continue
            parts.append(
                f"M {points[0][0]:.1f} {points[0][1]:.1f} "
                + " ".join(f"L {x:.1f} {y:.1f}" for x, y in points[1:])
                + " Z"
            )
    return " ".join(parts), scale, xy


def render_svg(reference, burned, points, output, area_ha, pre, post, iou, coverage):
    project = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True).transform
    reference_projected = transform_geometry(reference, project, interleaved=False)
    burned_projected = (
        transform_geometry(burned, project, interleaved=False) if burned else None
    )
    points_projected = [
        transform_geometry(point, project, interleaved=False) for point in points
    ]
    layers = [reference_projected, *points_projected]
    if burned_projected:
        layers.append(burned_projected)
    bounds = unary_union(layers).bounds
    min_x, min_y, max_x, max_y = bounds
    width, height, pad = 1200, 850, 50
    _, scale, xy = _path(reference_projected, bounds, width, height, pad)
    ref_path, _, _ = _path(reference_projected, bounds, width, height, pad)
    burn_path = (
        _path(burned_projected, bounds, width, height, pad)[0]
        if burned_projected
        else ""
    )
    missed = (
        reference_projected.difference(burned_projected)
        if burned_projected
        else reference_projected
    )
    extra = (
        burned_projected.difference(reference_projected) if burned_projected else None
    )
    missed_path = _path(missed, bounds, width, height, pad)[0]
    extra_path = (
        _path(extra, bounds, width, height, pad)[0] if extra is not None else ""
    )
    coverage_label = f"{coverage:.2%}" if coverage is not None else "unavailable"
    circles = []
    for point in points_projected:
        x, y = xy(point.coords[0])
        circles.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.5" fill="#111827"/>')
    x_label = f"{area_ha:.2f} ha" if area_ha is not None else "not available"
    overlap_label = f"IoU {iou:.3f}" if iou is not None else "IoU unavailable"

    def dates(metadata):
        if not metadata:
            return "none"
        items = metadata.get("items", [metadata])
        return "/".join(item.get("acquired_at", "unknown")[:10] for item in items)

    pre_label = dates(pre)
    post_label = dates(post)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">
<rect width="100%" height="100%" fill="#f8fafc"/>
<text x="50" y="32" font-family="Arial,sans-serif" font-size="22" font-weight="bold" fill="#111827">Soberanes Fire: Sentinel-2 burned-area screening</text>
<path d="{ref_path}" fill="#cbd5e1" fill-opacity="0.22" stroke="#334155" stroke-width="2" stroke-dasharray="8 5" fill-rule="evenodd"/>
<path d="{burn_path}" fill="#e11d48" fill-opacity="0.55" stroke="#9f1239" stroke-width="0.8" fill-rule="evenodd"/>
<path d="{missed_path}" fill="#407bb5" fill-opacity=".65" fill-rule="evenodd"/>
<path d="{extra_path}" fill="#f59e0b" fill-opacity=".9" fill-rule="evenodd"/>
{"".join(circles)}
<g font-family="Arial,sans-serif" font-size="14" fill="#111827">
<rect x="50" y="{height - 105}" width="{width - 100}" height="62" rx="8" fill="white" stroke="#cbd5e1"/>
<rect x="68" y="{height - 85}" width="16" height="16" fill="#e11d48" fill-opacity="0.65"/><text x="92" y="{height - 72}">dNBR candidate mask (screened imagery estimate)</text>
<line x1="475" y1="{height - 77}" x2="510" y2="{height - 77}" stroke="#334155" stroke-width="2" stroke-dasharray="8 5"/><text x="520" y="{height - 72}">CAL FIRE perimeter (evaluation reference only)</text>
<circle cx="950" cy="{height - 77}" r="4" fill="#111827"/><text x="965" y="{height - 72}">FIRMS points</text>
<text x="68" y="{height - 53}">Estimate: {x_label} | pre: {pre_label} | post: {post_label} | {overlap_label} | map simplified for display</text>
<text x="68" y="{height - 24}">Blue: missed reference area | Orange: estimate outside reference | Rose: overlap | Valid pixel coverage: {coverage_label}</text>
</g></svg>'''
    output.write_text(svg, encoding="utf-8")


def reviewed_feature_export(root: Path):
    """Read a reviewed member-ID export without loading perimeter geometry."""
    for features_path in sorted(
        (root / "exports").glob("history-v1-*/features.jsonl"), reverse=True
    ):
        rows = [
            json.loads(line)
            for line in features_path.read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        selected = [row for row in rows if row["cluster_id"] in SOBERANES_CLUSTERS]
        if {row["cluster_id"] for row in selected} != SOBERANES_CLUSTERS:
            continue
        if all(
            row["annotation"].get("incident_id") == SOBERANES_INCIDENT
            and row["annotation"].get("review_status") == "verified"
            for row in selected
        ):
            return features_path.parent, selected
    raise ValueError(
        "Run the Phase A history export with the committed review ledger before the demo"
    )


def run(root: Path, output_dir: Path):
    export_dir, selected = reviewed_feature_export(root)

    member_ids = {member_id for row in selected for member_id in row["member_ids"]}
    firms_asset = ASSETS["firms-US-2016"]
    firms_folder, firms_receipt = snapshot(root, firms_asset)
    firms_path = firms_folder / firms_asset["file"]
    members = {
        member.detection_id: member
        for member in firms_members(firms_path, "US", 2016)
        if member.detection_id in member_ids
    }
    if members.keys() != member_ids:
        raise ValueError(
            f"Historical FIRMS cache is missing {len(member_ids - members.keys())} reviewed member rows"
        )
    points = [Point(member.lon, member.lat) for member in members.values()]
    aoi = MultiPoint(
        [(member.lon, member.lat) for member in members.values()]
    ).convex_hull

    provider = PlanetaryComputerProvider()
    try:
        estimate = estimate_burned_area(
            provider,
            mapping(aoi),
            SOBERANES_EVENT_START,
            SOBERANES_EVENT_END,
        )
    finally:
        provider.close()

    # The official perimeter is loaded only after image-mask generation.
    frap_asset = ASSETS["frap-US-2016"]
    frap_folder, frap_receipt = snapshot(root, frap_asset)
    references = vector_refs(
        dict(frap_asset, region="US"),
        frap_folder / frap_asset["file"],
        frap_receipt["delivery"],
    )
    reference = next((row for row in references if row.id == SOBERANES_PERIMETER), None)
    if reference is None:
        raise ValueError("Cached CAL FIRE reference perimeter was not found")
    if reference.start != SOBERANES_EVENT_START or reference.end != SOBERANES_EVENT_END:
        raise ValueError(
            "Cached reference dates differ from the documented event interval"
        )
    reference_geometry = make_valid(reference.geometry)

    evaluation = {
        "reference_source": "CAL FIRE FRAP Soberanes final perimeter",
        "reference_id": SOBERANES_PERIMETER,
        "reference_sha256": frap_receipt["sha256"][frap_asset["file"]],
        "incident_id": SOBERANES_INCIDENT,
        "observation_source_sha256": firms_receipt["sha256"][firms_asset["file"]],
        "reference_used_for_detection_or_mask": False,
        "reference_area_ha_epsg_5070": None,
        "intersection_area_ha_epsg_5070": None,
        "mask_area_ha_epsg_5070": None,
        "intersection_over_union": None,
        "precision_mask_inside_reference": None,
        "recall_reference_covered_by_mask": None,
        "area_difference_ha_estimate_minus_reference": None,
        "aoi_definition": "convex hull of the four committed Soberanes clusters' 20 FIRMS detection centers; 5 km processing buffer; no perimeter geometry used",
    }
    project = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True).transform
    reference_projected = transform_geometry(
        reference_geometry, project, interleaved=False
    )
    evaluation["reference_area_ha_epsg_5070"] = round(
        reference_projected.area / 10000, 4
    )
    if estimate.geometry:
        burned_geometry = make_valid(shape(estimate.geometry))
        burned_projected = transform_geometry(
            burned_geometry, project, interleaved=False
        )
        intersection_area = burned_projected.intersection(reference_projected).area
        union_area = burned_projected.union(reference_projected).area
        estimate_area_equal = burned_projected.area
        reference_area_equal = reference_projected.area
        # Reconstruct the estimator's fixed 5 km buffer in the local UTM CRS.
        local = Transformer.from_crs(4326, 32610, always_xy=True).transform
        equal_area = Transformer.from_crs(32610, 5070, always_xy=True).transform
        footprint = transform_geometry(
            transform_geometry(aoi, local, interleaved=False).buffer(5000),
            equal_area,
            interleaved=False,
        )
        evaluation.update(
            reference_outside_processing_aoi_fraction=round(
                reference_projected.difference(footprint).area / reference_area_equal, 6
            ),
            mask_area_ha_epsg_5070=round(estimate_area_equal / 10000, 4),
            intersection_area_ha_epsg_5070=round(intersection_area / 10000, 4),
            intersection_over_union=round(intersection_area / union_area, 6)
            if union_area
            else None,
            precision_mask_inside_reference=round(
                intersection_area / estimate_area_equal, 6
            )
            if estimate_area_equal
            else None,
            recall_reference_covered_by_mask=round(
                intersection_area / reference_area_equal, 6
            )
            if reference_area_equal
            else None,
            area_difference_ha_estimate_minus_reference=round(
                estimate.burned_area_ha - reference_projected.area / 10000, 4
            ),
        )
    else:
        burned_geometry = None
    output_dir.mkdir(parents=True, exist_ok=True)
    report = {
        "case": "Soberanes Fire",
        "reviewed_clusters": sorted(SOBERANES_CLUSTERS),
        "reviewed_cluster_count": len(selected),
        "reviewed_member_count": len(member_ids),
        "official_incident_id": SOBERANES_INCIDENT,
        "event_start": SOBERANES_EVENT_START.isoformat(),
        "event_end": SOBERANES_EVENT_END.isoformat(),
        "aoi_geojson": mapping(aoi),
        "detections": [
            {
                "detection_id": m.detection_id,
                "source": "NASA FIRMS",
                "geometry": mapping(Point(m.lon, m.lat)),
                "acq_time": m.time.isoformat(),
                "frp_mw": m.frp,
                "satellite": m.satellite,
                "daynight": m.daynight,
                "confidence_numeric": m.confidence_numeric,
                "confidence_label": m.confidence_label,
            }
            for m in sorted(members.values(), key=lambda m: (m.time, m.detection_id))
        ],
        "estimate": estimate.payload(),
        "evaluation": evaluation,
        "export_directory": str(export_dir),
    }
    (output_dir / "soberanes-evaluation.json").write_text(
        json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    if burned_geometry:
        burned = geojson_feature(
            burned_geometry,
            {
                "layer": "burned_area_estimate",
                "burned_area_ha": estimate.burned_area_ha,
                "method_version": estimate.method_version,
                "pre_scene": estimate.pre_scene,
                "post_scene": estimate.post_scene,
            },
        )
    else:
        burned = None
    (output_dir / "soberanes-burned-area.geojson").write_text(
        json.dumps(
            {"type": "FeatureCollection", "features": [burned] if burned else []},
            sort_keys=True,
        )
        + "\n",
        encoding="utf-8",
    )
    (output_dir / "soberanes-reference-evaluation.geojson").write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    geojson_feature(
                        reference_geometry,
                        {
                            "layer": "official_perimeter_evaluation_only",
                            "incident_id": SOBERANES_INCIDENT,
                        },
                    )
                ],
            },
            sort_keys=True,
        )
        + "\n",
        encoding="utf-8",
    )
    render_svg(
        reference_geometry,
        burned_geometry,
        points,
        output_dir / "soberanes-evaluation.svg",
        estimate.burned_area_ha,
        estimate.pre_scene,
        estimate.post_scene,
        evaluation["intersection_over_union"],
        estimate.valid_pixel_coverage,
    )
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root", type=Path, default=settings().report_dir / "historical/pilot-v1"
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=settings().report_dir / "burned-area/soberanes-v1",
    )
    args = parser.parse_args()
    report = run(args.root, args.output)
    estimate = report["estimate"]
    print(
        json.dumps(
            {
                "output": str(args.output),
                "burned_area_ha": estimate["burned_area_ha"],
                "reason": estimate["reason"],
                "pre_scene": estimate["pre_scene"],
                "post_scene": estimate["post_scene"],
                "evaluation": report["evaluation"],
            },
            sort_keys=True,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
