"""Exercise the HTTP simulation on an isolated, labeled scenario."""

import argparse
import json

import httpx


def demonstrate(client):
    candidates = (
        client.get("incidents", params={"source": "synthetic-recon-demo", "limit": 1})
        .raise_for_status()
        .json()["items"]
    )
    if not candidates or candidates[0]["source"] != "synthetic-recon-demo":
        raise ValueError("Start the isolated demo with compose.demo.yml first")
    item = candidates[0]
    url = f"incidents/{item['cluster_id']}"
    params = {"run_id": item["run_id"]}
    spread = client.get(url + "/spread", params=params).raise_for_status().json()
    assessment = (
        client.post(url + "/recon/assess", params=params).raise_for_status().json()
    )
    if assessment["decision"] not in ("GO", "GO_REDUCED"):
        raise ValueError(f"Scenario unavailable: {assessment['reasons']}")
    body = {"assessment_id": assessment["assessment_id"]}
    mission = client.post("recon/missions", json=body).raise_for_status().json()
    route = f"recon/missions/{mission['mission_id']}"

    def act(action, **kwargs):
        return client.post(route + "/" + action, **kwargs).raise_for_status().json()

    assert client.post("recon/missions", json=body).status_code == 409
    assert client.post(route + "/pause").status_code == 409
    act("start")
    act("pause")
    assert client.post(route + "/tick").status_code == 409
    act("resume")
    act("speed", json={"multiplier": 2})
    act("tick", params={"seconds": 12})
    coordinates = mission["energy_plan"]["members"][0]
    event = {
        "kind": "detection",
        "longitude": coordinates["lon"] + 0.003,
        "latitude": coordinates["lat"],
    }
    revised = act("demo-input", json=event)
    assert revised["state"] == "ENROUTE"
    act("demo-input", json=event)
    act("tick", params={"seconds": 15})
    returned = act(
        "demo-input",
        json={
            "kind": "wind",
            "wind_speed_kmh": 10,
            "wind_from_deg": 270,
            "gust_kmh": 55,
        },
    )
    assert returned["state"] == "RETURNING"
    final = act("tick", params={"seconds": 3600})
    assert final["state"] == "LANDED" and not final["allowed_actions"]
    samples = client.get(route + "/telemetry").raise_for_status().json()["items"]
    events = client.get(route + "/events").raise_for_status().json()["items"]
    cursor = events[-2]["id"]
    frames = (
        client.get(route + "/telemetry/stream", headers={"Last-Event-ID": str(cursor)})
        .raise_for_status()
        .text
    )
    assert f"id: {events[-1]['id']}\n" in frames and f"id: {cursor}\n" not in frames
    assert all(s["simulated"] and s["synthetic"] for s in samples)
    assert all(e["data"]["simulated"] and e["data"]["synthetic"] for e in events)
    assert (
        sum(
            e["event"] == "replan" and e["data"]["reason"] == "synthetic_detection"
            for e in events
        )
        == 1
    )
    assert samples[-1]["battery_wh"] >= final["energy_plan"]["reserve_wh"]
    return {
        "mission_id": mission["mission_id"],
        "decision": assessment["decision"],
        "synthetic": True,
        "simulated": True,
        "planned_coverage_pct": mission["coverage_pct"],
        "spread_horizons": [h["horizon_hours"] for h in spread["horizons"]],
        "final_state": final["state"],
        "battery_wh": round(samples[-1]["battery_wh"], 2),
        "reserve_wh": final["energy_plan"]["reserve_wh"],
        "telemetry_samples": len(samples),
        "events": len(events),
        "replans": [e["data"]["reason"] for e in events if e["event"] == "replan"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000/api/v1/")
    args = parser.parse_args()
    with httpx.Client(base_url=args.url.rstrip("/") + "/", timeout=45) as client:
        print(json.dumps(demonstrate(client), indent=2))
