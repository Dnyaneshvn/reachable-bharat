import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from reachable.events import VerdictSet, dump_event, event_adapter, parse_event

ROOT = Path(__file__).resolve().parents[3]
RUNS = sorted((ROOT / "fixtures" / "runs").glob("*.jsonl"))
SCHEMA = json.loads((ROOT / "packages/run/schema/run-event.schema.json").read_text(encoding="utf-8"))


def test_the_searches_are_here() -> None:
    searches = [p.stem for p in RUNS if not p.stem.startswith("live-")]
    assert searches == ["demo-bn-found", "demo-found", "demo-gu-found", "demo-kn-found", "demo-questions",
                        "demo-referral", "demo-ta-found", "demo-te-found", "demo-widen",
                        "phaltan-declined", "phaltan-net-found", "phaltan-widen",
                        "pune-budget-v1", "pune-budget", "pune-farther", "pune-near",
                        "pune-referral"]  # fmt: skip


@pytest.mark.parametrize("path", RUNS, ids=lambda p: p.stem)
def test_fixture_round_trips_byte_for_byte(path: Path) -> None:
    raw = path.read_bytes()
    events = [parse_event(line) for line in raw.splitlines()]
    assert "".join(dump_event(e) + "\n" for e in events).encode() == raw


def shape(node: dict[str, Any], root: dict[str, Any]) -> Any:  # noqa: ANN401
    """Reduces a JSON Schema node to what both generators agree on, so the two can be compared."""
    while "$ref" in node:
        node = root[node["$ref"].split("/")[1]][node["$ref"].split("/")[2]]
    options = node.get("anyOf") or node.get("oneOf")
    if options:
        shapes = [shape(o, root) for o in options]
        types = {s.get("type") for s in shapes}
        if types == {"integer", "number"}:  # how pydantic writes `int | float`
            return shapes[0] | shapes[1] | {"type": "number"}
        if {"integer", "number", "null"} == types:
            number = [s for s in shapes if s["type"] != "null"]
            shapes = [number[0] | number[1] | {"type": "number"}, {"type": "null"}]
        return {"any": sorted(shapes, key=repr)}
    if "const" in node:
        return {"enum": [node["const"]]}
    if "enum" in node:
        return {"enum": sorted(node["enum"])}
    if node.get("type") == "object":
        required = set(node.get("required", []))
        # `v` and `type` have defaults in Python, for convenience when emitting.
        return {
            name: (name in required or name in ("v", "type"), shape(strip_null(prop, name in required), root))
            for name, prop in node["properties"].items()
        }
    if node.get("type") == "array":
        return {"list": shape(node["items"], root)}
    if isinstance(node["type"], list):  # how the TypeScript generator writes `number | null`
        return {"any": sorted((shape({**node, "type": t}, root) for t in node["type"]), key=repr)}
    if node["type"] == "null":
        return {"type": "null"}
    return {"type": node["type"]} | bounds(node)


def bounds(node: dict[str, Any]) -> dict[str, Any]:
    keys = ("minimum", "maximum", "exclusiveMinimum", "pattern")
    return {k: node[k] for k in keys if k in node}


def strip_null(prop: dict[str, Any], required: bool) -> dict[str, Any]:
    """An optional field is `X | None` in Python and simply absent in TypeScript."""
    if required or "anyOf" not in prop:
        return prop
    rest = [o for o in prop["anyOf"] if o.get("type") != "null"]
    return rest[0] if len(rest) == 1 else {**prop, "anyOf": rest}


def by_type(schema: dict[str, Any], defs: str) -> dict[str, Any]:
    root = {defs: schema[defs]}
    top = schema[defs]["RunEvent"]["anyOf"] if "RunEvent" in schema[defs] else schema["oneOf"]
    shapes = [shape(option, root) for option in top]
    return {s["type"][1]["enum"][0]: s for s in shapes}


def test_models_match_the_shared_schema() -> None:
    ours = by_type(event_adapter.json_schema(), "$defs")
    theirs = by_type(SCHEMA, "definitions")
    assert ours.keys() == theirs.keys()
    for name in theirs:
        assert ours[name] == theirs[name], name


def test_every_type_in_the_contract_doc_has_a_model() -> None:
    doc = (ROOT / "docs/CONTRACT.md").read_text(encoding="utf-8")
    rows = doc.split("## Events")[1].split("## Derived")[0].splitlines()
    documented = {row.split("`")[1] for row in rows if row.startswith("| `") and "." in row.split("`")[1]}
    assert documented == by_type(event_adapter.json_schema(), "$defs").keys()


def test_a_real_phone_number_is_rejected() -> None:
    event = {
        "v": 1,
        "run": "r",
        "seq": 1,
        "at": "2026-12-25T06:00:00.000Z",
        "type": "referral.captured",
        "call_id": "c",
        "from_lead_id": "l",
        "name": "n",
    }
    parse_event(json.dumps(event | {"phone_masked": "+91 98••• ••210"}))
    with pytest.raises(ValidationError):
        parse_event(json.dumps(event | {"phone_masked": "+91 98000 00210"}))


def test_an_unreached_verdict_keeps_its_null() -> None:
    event = VerdictSet(
        run="r",
        seq=1,
        at="2026-12-25T06:00:00.000Z",
        lead_id="l",
        call_id="c",
        has_item="unknown",
        p_yes=None,
    )
    assert '"p_yes":null' in dump_event(event)
    assert "price_inr" not in dump_event(event)
