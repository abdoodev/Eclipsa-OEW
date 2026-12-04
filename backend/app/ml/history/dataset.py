"""Prepare one immutable row per candidate and keep incident decisions outside predictors."""

import json
from collections import defaultdict
from dataclasses import replace
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from shapely.geometry import shape

from app.clustering.algorithm import VERSION, Parameters, cluster, identity
from app.ml.features import (
    SCHEMA_VERSION,
    EnvironmentFeatures,
    Thermal,
    extract_thermal,
)

from .acquire import ASSETS, MANIFEST, canonical, pending_reason, sha, snapshot
from .records import Reference, firms_members, match, raster_hits, vector_refs

type BinaryClass = Literal["wildfire_associated", "verified_non_fire"]
type NonWildfireCause = Literal[
    "industrial", "other_non_fire", "agricultural_burn", "prescribed_burn"
]
CLASSES = ("wildfire_associated", "verified_non_fire")
PREDICTOR_FIELDS = sorted(
    (Thermal.model_fields.keys() | EnvironmentFeatures.model_fields.keys())
    - {"centroid_lat", "centroid_lon"}
)


class EvidenceCase(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    source: str = Field(min_length=1)
    source_id: str = Field(min_length=1)
    country: Literal["US", "DZ"]
    start: date
    end: date
    geometry: dict
    proposed_label: BinaryClass
    non_wildfire_cause: NonWildfireCause | None = None
    source_url: str = Field(min_length=1)
    release: str = Field(min_length=1)
    license: str = Field(min_length=1)
    attribution: str = Field(min_length=1)

    @model_validator(mode="after")
    def consistent_cause(self):
        if self.non_wildfire_cause and self.proposed_label != "verified_non_fire":
            raise ValueError("A non-wildfire cause requires a non-wildfire case")
        return self


class EvidencePin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    evidence_source: str
    evidence_id: str
    evidence_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    cluster_id: str = Field(min_length=1)
    evidence_source: str = Field(min_length=1)
    evidence_id: str = Field(min_length=1)
    evidence_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    incident_id: str = Field(min_length=1)
    group_id: str = Field(min_length=1)
    label: BinaryClass
    reviewer: str = Field(min_length=1)
    reviewed_at: AwareDatetime
    rationale: str = Field(min_length=1)
    status: Literal["verified"]
    supporting_evidence: list[EvidencePin] = Field(default_factory=list)
    review_method: Literal["case_review", "same_day_ir_perimeter"] = "case_review"


class UncertainReview(EvidencePin):
    cluster_id: str
    reviewer: str = Field(min_length=1)
    reviewed_at: AwareDatetime
    rationale: str = Field(min_length=1)
    status: Literal["uncertain"]
    supporting_evidence: list[EvidencePin] = Field(default_factory=list)


def immutable(parent, name, files):
    parent.mkdir(parents=True, exist_ok=True)
    dest = parent / name
    with TemporaryDirectory(dir=parent) as tmp:
        stage = Path(tmp) / name
        stage.mkdir()
        for file, data in files.items():
            (stage / file).write_bytes(data)
        if not dest.exists():
            try:
                stage.rename(dest)
                return dest
            except OSError:
                if not dest.is_dir():
                    raise
        if {p.name for p in dest.iterdir()} != set(files) or any(
            (dest / k).read_bytes() != v for k, v in files.items()
        ):
            raise ValueError("Existing immutable artifact has different contents")
    return dest


def collect_case(root, metadata, original):
    case = EvidenceCase.model_validate_json(metadata.read_bytes())
    geom = shape(case.geometry)
    if (
        case.end < case.start
        or geom.is_empty
        or not geom.is_valid
        or geom.geom_type not in ("Polygon", "MultiPolygon", "Point")
    ):
        raise ValueError("Invalid case interval or WGS84 geometry")
    w, s, e, n = geom.bounds
    if not (-180 <= w <= e <= 180 and -90 <= s <= n <= 90):
        raise ValueError("Expected WGS84 geometry")
    body = original.read_bytes()
    if not body:
        raise ValueError("Evidence document is empty")
    key = sha(canonical([case.source, case.source_id]).encode())
    receipt = canonical(
        dict(original_filename=original.name, sha256=sha(body))
    ).encode()
    return immutable(
        root / "cases",
        key,
        {"case.json": metadata.read_bytes(), "original": body, "receipt.json": receipt},
    )


def reviewed_cases(root):
    refs, provenance = [], {}
    for file in sorted((root / "cases").glob("*/case.json")):
        c = EvidenceCase.model_validate_json(file.read_bytes())
        record = json.loads(file.with_name("receipt.json").read_bytes())
        checksum = sha(file.with_name("original").read_bytes())
        if record["sha256"] != checksum:
            raise ValueError("Case original checksum mismatch")
        source = "case/" + c.source
        refs.append(
            Reference(
                source,
                c.source_id,
                c.start,
                c.end,
                shape(c.geometry),
                c.proposed_label,
                c.country,
                non_wildfire_cause=c.non_wildfire_cause,
            )
        )
        provenance[(source, c.source_id)] = dict(
            original=checksum, metadata=sha(file.read_bytes()), **record
        )
    return refs, provenance


def apply_decisions(rows, decisions):
    index = {r["cluster_id"]: r for r in rows}
    seen, identities, aliases, causes = set(), {}, {}, {}
    for item in decisions:
        d = (
            UncertainReview.model_validate(item)
            if item.get("status") == "uncertain"
            else Decision.model_validate(item)
        )
        row = index.get(d.cluster_id)
        if row is None or d.cluster_id in seen:
            raise ValueError("Unknown or duplicate cluster verdict")
        seen.add(d.cluster_id)
        hits = [
            h
            for h in row["matches"]
            if (h["evidence_source"], h["evidence_id"])
            == (d.evidence_source, d.evidence_id)
        ]
        if len(hits) != 1 or hits[0]["evidence_sha256"] != d.evidence_sha256:
            raise ValueError(
                "Verified verdict requires matching, class-specific, pinned evidence"
            )
        supporting = []
        for pin in d.supporting_evidence:
            matched = [
                h
                for h in row["matches"]
                if all(h.get(k) == v for k, v in pin.model_dump().items())
            ]
            if len(matched) != 1:
                raise ValueError(
                    "Supporting evidence must match the pinned cluster evidence"
                )
            supporting.extend(matched)
        if isinstance(d, UncertainReview):
            row["annotation"].update(
                **d.model_dump(mode="json"),
                review_status="uncertain",
                confidence="uncertain",
            )
            continue
        if hits[0]["proposed_label"] != d.label:
            raise ValueError("Verified verdict requires class-specific pinned evidence")
        if d.review_method == "same_day_ir_perimeter":
            primary = hits[0]
            members = set(row["member_ids"])
            if not (
                members
                and primary["evidence_source"] == "frap"
                and primary["event_id"]
                and d.incident_id == primary["event_id"]
                and set(primary["inside_during_interval"]) == members
                and any(
                    h["evidence_source"] == "geomac"
                    and h["event_id"] == primary["event_id"]
                    and h["mapping_method"] == "Infrared Image"
                    and set(h["inside_during_interval"]) == members
                    for h in supporting
                )
            ):
                raise ValueError(
                    "Same-day IR review requires full member coverage for the same fire"
                )
        if identities.setdefault(d.incident_id, (d.group_id, d.label)) != (
            d.group_id,
            d.label,
        ):
            raise ValueError("Conflicting incident class or group")
        cause = hits[0].get("non_wildfire_cause")
        if cause and causes.setdefault(d.incident_id, cause) != cause:
            raise ValueError(
                "Conflicting documented non-wildfire causes for one incident"
            )
        for h in [hits[0], *supporting]:
            key = (
                ("irwin", h["event_id"])
                if h.get("event_id")
                else (h["evidence_source"], h["evidence_id"])
            )
            if aliases.setdefault(key, d.incident_id) != d.incident_id:
                raise ValueError(
                    "One evidence incident cannot become two independent incidents"
                )
        row["annotation"] = {
            **hits[0],
            **d.model_dump(mode="json"),
            "confidence": "verified",
            "review_status": "verified",
        }


def partition(rows, cutoff):
    # Join site/incident groups that share any plausible incident reference.
    # Cells of a burned-area raster do not provide an incident identity.
    parents = {}

    def root(key):
        while parents.setdefault(key, key) != key:
            parents[key] = parents[parents[key]]
            key = parents[key]
        return key

    spans = defaultdict(list)
    for r in rows:
        group = ("cluster", r["cluster_id"])
        a = r["annotation"]
        keys = [("group", a["group_id"])] if a["review_status"] == "verified" else []
        keys.extend(
            (h["evidence_source"], h["evidence_id"])
            for h in r["matches"]
            if h["evidence_source"] != "mcd64"
        )
        keys.extend(("irwin", h["event_id"]) for h in r["matches"] if h.get("event_id"))
        for key in keys:
            parents[root(key)] = root(group)
    for r in rows:
        key = root(("cluster", r["cluster_id"]))
        spans[key].extend([r["first_at"][:10], r["observation_time"][:10]])
        for h in r["matches"]:
            spans[key].extend([h["first"], h["last"]])
    split = []
    for r in rows:
        a = r["annotation"]
        if a["review_status"] != "verified":
            continue
        key = root(("cluster", r["cluster_id"]))
        dates = spans[key]
        side = (
            "development"
            if max(dates) < cutoff
            else "later_test"
            if min(dates) >= cutoff
            else "withheld_crossing"
        )
        split.append(
            dict(
                cluster_id=r["cluster_id"],
                incident_id=a["incident_id"],
                group_id=a["group_id"],
                component=key,
                partition=side,
                label=a["label"],
            )
        )
    return split


def coverage(rows, split):
    cells = defaultdict(list)
    non_wildfire_causes = {}
    for r in rows:
        a = r["annotation"]
        if a["review_status"] == "verified":
            sources = decision_sources(a)
            if a["label"] == "verified_non_fire":
                non_wildfire_causes.setdefault(a["incident_id"], "unspecified")
                if cause := a.get("non_wildfire_cause"):
                    non_wildfire_causes[a["incident_id"]] = cause
        else:
            sources = sorted({h["evidence_source"] for h in r["matches"]}) or ["none"]
        for source in sources:
            cells[
                (
                    a["label"] or "unlabelled",
                    r["country"],
                    r["year"],
                    source,
                    a["confidence"],
                )
            ].append(r)
    counts = []
    for (label, country, year, source, confidence), group in sorted(cells.items()):
        counts.append(
            dict(
                label=label,
                country=country,
                year=year,
                source=source,
                confidence=confidence,
                cluster_rows=len(group),
                verified_incidents=len(
                    {
                        r["annotation"]["incident_id"]
                        for r in group
                        if confidence == "verified"
                    }
                ),
            )
        )

    def support(items):
        return {
            label: len({r["incident_id"] for r in items if r["label"] == label})
            for label in CLASSES
        }

    sides = {
        s: support([r for r in split if r["partition"] == s])
        for s in ("development", "later_test", "withheld_crossing")
    }
    minima = {"training": 30, "validation": 10, "later_test": 20}
    group_counts = {
        side: {
            label: len(
                {
                    tuple(r["component"])
                    for r in split
                    if r["partition"] == side and r["label"] == label
                }
            )
            for label in CLASSES
        }
        for side in sides
    }
    enough = all(
        group_counts["development"][label] >= minima["training"] + minima["validation"]
        and group_counts["later_test"][label] >= minima["later_test"]
        for label in CLASSES
    )
    return dict(
        clusters=len(rows),
        verified_clusters=len(split),
        independent_verified_incidents=support(split),
        independent_non_wildfire_incidents_by_cause={
            cause: sum(c == cause for c in non_wildfire_causes.values())
            for cause in (
                "industrial",
                "other_non_fire",
                "agricultural_burn",
                "prescribed_burn",
                "unspecified",
            )
        },
        by_class_country_year_source_confidence=counts,
        partition_support=sides,
        independent_group_support=group_counts,
        minimum_groups_per_class=minima,
        verification_status_counts={
            "verified_wildfire": sum(
                r["annotation"]["label"] == "wildfire_associated"
                and r["annotation"]["review_status"] == "verified"
                for r in rows
            ),
            "verified_non_fire": sum(
                r["annotation"]["label"] == "verified_non_fire"
                and r["annotation"]["review_status"] == "verified"
                for r in rows
            ),
            "uncertain": sum(
                r["annotation"]["review_status"] == "uncertain" for r in rows
            ),
            "unverified": sum(
                r["annotation"]["review_status"] not in ("verified", "uncertain")
                for r in rows
            ),
        },
        evaluation="requires_sample_size_and_diversity_review" if enough else "blocked",
        clusters_with_evidence=sum(bool(r["matches"]) for r in rows),
    )


def decision_sources(annotation):
    return sorted(
        {annotation["evidence_source"]}
        | {pin["evidence_source"] for pin in annotation.get("supporting_evidence", [])}
    )


def build(root: Path, review_file=None):
    decisions = (
        [
            json.loads(s)
            for s in review_file.read_text(encoding="utf8").splitlines()
            if s.strip()
        ]
        if review_file
        else []
    )
    cases, case_meta = reviewed_cases(root)
    rows, found, receipts = [], {}, {}
    params = Parameters()
    for key, asset in ASSETS.items():
        if (root / "raw" / key).exists():
            folder, meta = snapshot(root, asset)
            found[key] = folder / asset["file"]
            receipts[key] = meta
    slices = []
    for key, path in sorted(found.items()):
        asset = ASSETS[key]
        if asset["source"] != "firms":
            continue
        country, year = asset["country"], asset["year"]
        unique = {}
        duplicates = 0
        for p in firms_members(path, country, year):
            if p.detection_id in unique:
                if unique[p.detection_id] != p:
                    raise ValueError("Conflicting detection identity")
                duplicates += 1
            unique[p.detection_id] = p
        points = [replace(unique[k], key=i) for i, k in enumerate(sorted(unique))]
        assigned = cluster(points, params)
        groups = defaultdict(list)
        for p in points:
            if assigned[p.key].group is not None:
                groups[assigned[p.key].group].append(p)
        slices.append(
            dict(
                country=country,
                year=year,
                detections=len(points),
                duplicates=duplicates,
                clusters=len(groups),
                noise=sum(a.role == "noise" for a in assigned.values()),
            )
        )
        refs = [r for r in cases if r.country == country]
        digests = {
            (r.source, r.id): sha(canonical(case_meta[(r.source, r.id)]).encode())
            for r in refs
        }
        ref_assets = [
            a
            for a in ASSETS.values()
            if a["id"] in found
            and a["year"] == year
            and a["country"] in (country, "both")
        ]
        for a in ref_assets:
            if a["source"] not in ("fpa", "atlas", "effis", "frap", "geomac"):
                continue
            records = vector_refs(
                dict(a, region=country), found[a["id"]], receipts[a["id"]]["delivery"]
            )
            for ref in records:
                ident = (ref.source, ref.id)
                if ident in digests:
                    raise ValueError("Duplicate reference identity in source extract")
                refs.append(ref)
                digests[ident] = receipts[a["id"]]["sha256"][a["file"]]
        for members in groups.values():
            cid = str(identity("nasa.firms.modis.standard", members))
            hits = match(members, refs)
            for h in hits:
                h["evidence_sha256"] = digests[(h["evidence_source"], h["evidence_id"])]
            for a in ref_assets:
                if a["source"] == "mcd64":
                    for h in raster_hits(a, found[a["id"]], members):
                        hits.append(
                            dict(
                                h,
                                evidence_sha256=receipts[a["id"]]["sha256"][a["file"]],
                            )
                        )
            times = [p.utc for p in members]
            rows.append(
                dict(
                    cluster_id=cid,
                    feature_schema_version=SCHEMA_VERSION,
                    country=country,
                    year=year,
                    first_at=min(times).isoformat(),
                    observation_time=max(times).isoformat(),
                    source_asset=key,
                    member_ids=sorted(p.detection_id for p in members),
                    features=extract_thermal(members).model_dump()
                    | EnvironmentFeatures().model_dump(),
                    matches=hits,
                    annotation=dict(
                        label=None,
                        incident_id=None,
                        confidence="weak" if hits else "unknown",
                        review_status="pending" if hits else "unmatched",
                    ),
                )
            )
    rows.sort(key=lambda r: r["cluster_id"])
    apply_decisions(rows, decisions)
    split = partition(rows, MANIFEST["holdout_from"][:10])
    report = coverage(rows, split)
    source_counts = {}
    for source in MANIFEST["sources"]:
        verified = [
            r["annotation"]
            for r in rows
            if r["annotation"]["review_status"] == "verified"
            and source in decision_sources(r["annotation"])
        ]
        source_counts[source] = {
            label: len({a["incident_id"] for a in verified if a["label"] == label})
            for label in CLASSES
        }
    report.update(
        slices=slices,
        pending_assets={
            key: pending_reason(ASSETS[key]) for key in sorted(set(ASSETS) - set(found))
        },
        verified_incidents_by_source_and_class=source_counts,
        source_reference_counts={
            key: len(json.loads(path.read_bytes())["features"])
            for key, path in found.items()
            if ASSETS[key]["source"] in ("fpa", "frap", "geomac")
        },
        training_performed=False,
        readiness_reasons=[
            "Verified examples of both binary classes and independent later-period groups are required.",
            "The pilot's verified sample support is insufficient for a meaningful evaluation.",
        ]
        if report["evaluation"] == "blocked"
        else [
            "Sample size, independence and diversity require review before training."
        ],
    )
    provenance = dict(
        manifest=MANIFEST,
        receipts=receipts,
        cases=[dict(source=k[0], id=k[1], **v) for k, v in sorted(case_meta.items())],
        parameters=params.model_dump(),
        predictor_fields=PREDICTOR_FIELDS,
        algorithm=VERSION,
        feature_schema=SCHEMA_VERSION,
        export_schema="historical-binary-v1",
    )

    def lines(items):
        return "".join(canonical(r) + "\n" for r in items).encode()

    files = {
        "features.jsonl": lines(
            {k: v for k, v in r.items() if k != "matches"} for r in rows
        ),
        "weak-evidence.jsonl": lines(
            dict(cluster_id=r["cluster_id"], **h) for r in rows for h in r["matches"]
        ),
        "verified.jsonl": lines(
            dict(cluster_id=r["cluster_id"], annotation=r["annotation"])
            for r in rows
            if r["annotation"]["review_status"] == "verified"
        ),
        "grouped-split.jsonl": lines(split),
        "coverage.json": (json.dumps(report, indent=2) + "\n").encode(),
        "provenance.json": canonical(provenance).encode(),
    }
    version = (
        "history-v1-"
        + sha(canonical({k: sha(v) for k, v in files.items()}).encode())[:16]
    )
    return immutable(root / "exports", version, files)
