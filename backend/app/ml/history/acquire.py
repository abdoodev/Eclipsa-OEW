"""Bounded downloads and immutable originals. Only the checked-in manifest supplies URLs."""

import csv
import hashlib
import json
import os
import time
from datetime import UTC, datetime
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile

MANIFEST = json.loads(
    Path(__file__).with_name("manifest.json").read_text(encoding="utf8")
)
ASSETS = {a["id"]: a for a in MANIFEST["assets"]}


def pending_reason(asset):
    if asset["mode"] == "public":
        return "Public asset has not been acquired"
    if asset["mode"] == "earthdata":
        return "NASA Earthdata Login account and local EARTHDATA_TOKEN are required"
    if asset["source"] == "atlas":
        return "Earthdata-protected global annual ZIP; automatic global download disabled. Register an authorized original."
    return "EFFIS historical provider delivery is required using the manifest's exact region and date request"


def canonical(obj):
    return json.dumps(
        obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    )


def sha(data):
    return hashlib.sha256(data).hexdigest()


class SecureRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).scheme != "https":
            raise ValueError("HTTPS redirect required")
        redirect = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirect and urlsplit(newurl).netloc != urlsplit(req.full_url).netloc:
            redirect.remove_header("Authorization")
        return redirect


def get(url, params=None, *, token=None, limit=24_000_000):
    address = url + ("?" + urlencode(params) if params else "")
    req = Request(address, headers={"User-Agent": "Eclipsa-OEW historical pilot/1"})
    if token:
        req.add_unredirected_header("Authorization", "Bearer " + token)
    for attempt in range(3):
        try:
            with build_opener(SecureRedirect()).open(req, timeout=60) as res:
                body = res.read(limit + 1)
                if len(body) > limit:
                    raise ValueError("Response exceeds pilot download limit")
                return body, dict(
                    etag=res.headers.get("ETag"),
                    last_modified=res.headers.get("Last-Modified"),
                )
        except HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise ValueError(f"Provider returned HTTP {exc.code}") from None
        except OSError:
            if attempt == 2:
                raise ValueError("Provider connection failed") from None
        time.sleep(2**attempt)


def validate(asset, body):
    source = asset["source"]
    if source == "firms":
        reader = csv.DictReader(StringIO(body.decode("utf-8-sig")))
        if not {
            "latitude",
            "longitude",
            "acq_date",
            "acq_time",
            "version",
            "satellite",
            "instrument",
            "frp",
        }.issubset(reader.fieldnames or []):
            raise ValueError("Expected a standard FIRMS CSV")
    elif source in ("effis", "fpa", "frap", "geomac"):
        obj = json.loads(body)
        if (
            obj.get("type") != "FeatureCollection"
            or not isinstance(obj.get("features"), list)
            or obj.get("exceededTransferLimit")
        ):
            raise ValueError("Expected a complete GeoJSON feature collection")
    elif source == "mcd64" and body[:4] != b"\x0e\x03\x13\x01":
        raise ValueError("Expected an HDF4 granule. Check Earthdata authorization.")
    elif source == "atlas":
        from io import BytesIO

        with ZipFile(BytesIO(body)) as z:
            if not any(n.lower().endswith(".shp") for n in z.namelist()):
                raise ValueError("Expected the original Atlas shapefile ZIP")


def snapshot(root, asset):
    folder = root / "raw" / asset["id"]
    meta = json.loads((folder / "receipt.json").read_text(encoding="utf8"))
    if meta["asset"] != asset or meta["source"] != MANIFEST["sources"][asset["source"]]:
        raise ValueError("Acquisition manifest changed; use a new snapshot directory")
    for name, digest in meta["sha256"].items():
        if Path(name).name != name or sha((folder / name).read_bytes()) != digest:
            raise ValueError("Historical source checksum mismatch")
    return folder, meta


def acquire(root: Path, asset, *, local=None, delivery=None):
    raw = root / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    folder = raw / asset["id"]
    if folder.exists():
        _, meta = snapshot(root, asset)
        if local and (
            sha(local.read_bytes()) != meta["sha256"][asset["file"]]
            or delivery != meta["delivery"]
        ):
            raise ValueError(
                "Different delivery already present; use a new snapshot directory"
            )
        return meta
    files, headers = {}, {}
    if local:
        if not delivery or not all(
            isinstance(delivery.get(k), str) and delivery[k].strip()
            for k in ("source_url", "release", "license", "attribution")
        ):
            raise ValueError(
                "Local originals require delivery URL, release, license and attribution"
            )
        body = local.read_bytes()
    elif "expected_layer" in asset:
        layer, _ = get(asset["metadata_url"])
        if json.loads(layer).get("name") != asset["expected_layer"]:
            raise ValueError("Unexpected reference layer")
        files["layer.json"] = layer
        query = asset["params"]
        count_query = {
            k: v
            for k, v in query.items()
            if k in ("where", "geometry", "geometryType", "inSR", "spatialRel")
        }
        counts, _ = get(
            asset["url"], dict(count_query, f="json", returnCountOnly="true")
        )
        expected = json.loads(counts)["count"]
        if expected > json.loads(layer)["maxRecordCount"]:
            raise ValueError(
                "Reference extract exceeds one complete page; subdivide the manifest"
            )
        files["count.json"] = counts
        body, headers = get(asset["url"], query)
        validate(asset, body)
        if len(json.loads(body)["features"]) != expected:
            raise ValueError("Incomplete or changing reference result; retry")
    elif asset["mode"] == "public":
        body, headers = get(asset["url"])
    elif asset["mode"] == "earthdata" and os.getenv("EARTHDATA_TOKEN"):
        body, headers = get(asset["url"], token=os.environ["EARTHDATA_TOKEN"])
    else:
        return None
    validate(asset, body)
    files[asset["file"]] = body
    receipt = dict(
        asset=asset,
        source=MANIFEST["sources"][asset["source"]],
        retrieved_at=datetime.now(UTC).isoformat(),
        http=headers,
        delivery=delivery,
        sha256={name: sha(data) for name, data in files.items()},
    )
    with TemporaryDirectory(dir=raw) as tmp:
        stage = Path(tmp) / asset["id"]
        stage.mkdir()
        for name, data in files.items():
            (stage / name).write_bytes(data)
        (stage / "receipt.json").write_text(canonical(receipt), encoding="utf8")
        try:
            stage.rename(folder)
        except OSError:
            if not folder.is_dir():
                raise
            _, existing = snapshot(root, asset)
            if existing["sha256"] != receipt["sha256"]:
                raise ValueError("Concurrent source changes")
            return existing
    return receipt
