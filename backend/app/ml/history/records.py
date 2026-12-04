"""Read-only adapters for the pilot. One raster cell is evidence, never an incident."""

import csv
import json
import math
import subprocess
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree

from shapely import make_valid
from shapely.affinity import scale
from shapely.geometry import Point, shape
from shapely.ops import unary_union
from shapely.validation import explain_validity

from app.ingestion.normalize import detection
from app.ml.features import Member

from .acquire import MANIFEST, canonical, sha


def member(record, key=0):
    values = detection(record, [])
    return Member(
        key,
        values["detection_id"],
        float(record["longitude"]),
        float(record["latitude"]),
        values["acq_time"],
        values["frp_mw"],
        values["confidence_numeric"],
        values["confidence_label"],
        values["daynight"],
        values["satellite"],
    )


def firms_members(path, country, year):
    w, s, e, n = MANIFEST["regions"][country]
    with path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            day = date.fromisoformat(row["acq_date"])
            if day.year != year or day.month != 8:
                continue
            lon, lat = float(row["longitude"]), float(row["latitude"])
            if not (w <= lon <= e and s <= lat <= n):
                continue
            clock = row["acq_time"].zfill(4)
            if len(clock) != 4 or not clock.isdecimal():
                raise ValueError("Invalid FIRMS acquisition time")
            stamp = f"{day}T{clock[:2]}:{clock[2:]}Z"
            ident = sha(
                canonical(
                    ["firms", lon, lat, stamp, row["satellite"], row["instrument"]]
                ).encode()
            )
            yield member(
                dict(row, detection_id=ident, acq_time=stamp, frp_mw=row["frp"])
            )


@dataclass(frozen=True)
class Reference:
    source: str
    id: str
    start: date
    end: date
    geometry: object
    proposed_label: str | None
    country: str
    event_id: str | None = None
    name: str | None = None
    mapping_method: str | None = None
    geometry_repair: str | None = None
    non_wildfire_cause: str | None = None


def as_date(value):
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, UTC).date()
    return date.fromisoformat(str(value)[:10])


def vector_refs(asset, path, delivery=None):
    source = asset["source"]
    if source == "atlas":
        # Read selected polygons through GDAL's ZIP virtual filesystem, without extraction.
        west, south, east, north = MANIFEST["regions"][asset["region"]]
        command = [
            "ogr2ogr",
            "-f",
            "GeoJSON",
            "/vsistdout/",
            "/vsizip/" + path.resolve().as_posix(),
            "-spat_srs",
            "EPSG:4326",
            "-spat",
            str(west - 0.04),
            str(south - 0.04),
            str(east + 0.04),
            str(north + 0.04),
            "-t_srs",
            "EPSG:4326",
        ]
        collection = json.loads(
            subprocess.run(command, check=True, capture_output=True).stdout
        )
    else:
        collection = json.loads(path.read_bytes())
    for f in collection["features"]:
        p = f["properties"]
        event_id = name = method = None
        if source == "fpa":
            id_, start, end = p["fod_id"], p["discovery_date"], p["cont_date"]
            label = "wildfire_associated"
        elif source == "frap":
            id_, start, end = p["GlobalID"], p["ALARM_DATE"], p["CONT_DATE"]
            event_id, name = p["IRWINID"], p["FIRE_NAME"]
            label = "wildfire_associated"
        elif source == "geomac":
            id_ = f"{asset['year']}/{p['OBJECTID']}"
            start = end = p["perimeterdatetime"]
            event_id, name, method = p["irwinid"], p["incidentname"], p["mapmethod"]
            label = "wildfire_associated"
        elif source == "atlas":
            p = {k.lower(): v for k, v in p.items()}
            id_ = f"{asset['year']}/{p['tile_id']}/{p['fire_id']}"
            start, end = p["start_date"], p["end_date"]
            label = None
        else:
            fields = delivery["fields"]
            id_, start, end = (p[fields[k]] for k in ("id", "start", "end"))
            label = None
        if id_ is None or not str(id_).strip():
            raise ValueError("Missing reference ID")
        g = shape(f["geometry"])
        repair = None
        if source in ("geomac", "frap") and not g.is_valid:
            repair = explain_validity(g)
            g = make_valid(g)
            if g.geom_type == "GeometryCollection":
                g = unary_union(
                    [
                        part
                        for part in g.geoms
                        if part.geom_type in ("Polygon", "MultiPolygon")
                    ]
                )
        if (
            g.is_empty
            or not g.is_valid
            or g.geom_type not in ("Point", "Polygon", "MultiPolygon")
        ):
            raise ValueError("Invalid reference geometry")
        first, last = as_date(start), as_date(end if end is not None else start)
        if last < first:
            raise ValueError("Reversed reference dates")
        yield Reference(
            source,
            str(id_),
            first,
            last,
            g,
            label,
            asset.get("region", asset["country"]),
            str(event_id).strip("{}").lower() if event_id else None,
            name,
            method,
            repair,
        )


def match(members, refs):
    hits = []
    max_km = MANIFEST["review_search"]["max_distance_km"]
    max_days = MANIFEST["review_search"]["max_date_gap_days"]
    for ref in refs:
        best = None
        inside = []
        for p in members:
            day = p.utc.date()
            gap = max(0, (ref.start - day).days, (day - ref.end).days)
            if gap > max_days:
                continue
            # Local tangent-plane approximation for these midlatitude pilot boxes.
            point = Point(p.lon, p.lat)
            sx = 111.195 * math.cos(math.radians(p.lat))
            if point.distance(ref.geometry) * min(sx, 111.195) > max_km:
                continue
            if ref.geometry.covers(point):
                km = 0.0
                if gap == 0:
                    inside.append(p.detection_id)
            else:
                km = scale(ref.geometry, sx, 111.195, origin=(p.lon, p.lat)).distance(
                    point
                )
            if km <= max_km:
                witness = (km, gap, p.detection_id)
                if best is None or witness < best:
                    best = witness
        if best is not None:
            hits.append(
                dict(
                    evidence_source=ref.source,
                    evidence_id=ref.id,
                    first=str(ref.start),
                    last=str(ref.end),
                    distance_km=best[0],
                    time_difference_days=best[1],
                    witness=best[2],
                    proposed_label=ref.proposed_label,
                    confidence="weak",
                    review_status="pending",
                    **(
                        {"non_wildfire_cause": ref.non_wildfire_cause}
                        if ref.non_wildfire_cause
                        else {}
                    ),
                    **(
                        dict(
                            event_id=ref.event_id,
                            event_name=ref.name,
                            mapping_method=ref.mapping_method,
                            geometry_repair=ref.geometry_repair,
                            inside_during_interval=sorted(inside),
                        )
                        if ref.source in ("frap", "geomac")
                        else {}
                    ),
                )
            )
    return sorted(hits, key=lambda h: (h["evidence_source"], h["evidence_id"]))


def raster_hits(asset, path: Path, members):
    """Sample only observed pixels in the granule, retaining native pixel IDs and QA."""
    if not members:
        return []
    info = json.loads(
        subprocess.run(
            ["gdalinfo", "-json", str(path)], capture_output=True, check=True
        ).stdout
    )
    datasets = info["metadata"]["SUBDATASETS"]
    coords = "".join(f"{p.lon} {p.lat}\n" for p in members)
    samples = {}
    for field in ("Burn Date", "Burn Date Uncertainty", "QA"):
        name = next(
            v
            for k, v in datasets.items()
            if k.endswith("_NAME")
            and v.rsplit(":", 1)[-1].replace("_", " ").strip('"') == field
        )
        # GDAL emits one LocationInfo XML element per input coordinate.
        out = subprocess.run(
            ["gdallocationinfo", "-xml", "-wgs84", name],
            input=coords,
            text=True,
            capture_output=True,
            check=True,
        )
        locations = ElementTree.fromstring("<rows>" + out.stdout + "</rows>")
        if len(locations) != len(members):
            raise ValueError("Incomplete GDAL pixel sampling result")
        samples[field] = [
            (r.get("pixel"), r.get("line"), r.findtext(".//Value")) for r in locations
        ]
    hits = {}
    for i, p in enumerate(members):
        x, y, value = samples["Burn Date"][i]
        qa = samples["QA"][i][2]
        uncertainty = samples["Burn Date Uncertainty"][i][2]
        if value is None or qa is None or uncertainty is None:
            continue
        doy = int(value)
        if not 1 <= doy <= 366 or int(qa) & 7 != 3:
            continue
        day = date(asset["year"], 1, 1) + timedelta(days=doy - 1)
        gap = abs((p.utc.date() - day).days)
        if gap > 1:
            continue
        id_ = f"{path.stem}/{x}/{y}"
        hit = dict(
            evidence_source="mcd64",
            evidence_id=id_,
            first=str(day),
            last=str(day),
            distance_km=0.0,
            time_difference_days=gap,
            witness=p.detection_id,
            qa=int(qa),
            burn_date_uncertainty_days=int(uncertainty),
            proposed_label=None,
            confidence="weak",
            review_status="pending",
        )
        if id_ not in hits or (gap, p.detection_id) < (
            hits[id_]["time_difference_days"],
            hits[id_]["witness"],
        ):
            hits[id_] = hit
    return [hits[k] for k in sorted(hits)]
