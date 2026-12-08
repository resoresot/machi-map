#!/usr/bin/env python3
"""Extract the surveyed OSM rings and selected street-facing edges for the station buildings."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OSM = ROOT / "data/raw/osm"
OUTPUT = ROOT / "packages/map-style/station-buildings.json"
# Street-facing side in the original OSM vertex order. Multipolygons retain their outbuildings.
BUILDINGS = (
    ("XYSTUS", "relation", 11162344, 5, 543224508, 2),
    ("PRADO", "relation", 11162345, 4, 810480582, 3),
    # AMNIS is inferred: the eastern member of PRADO's relation lies between
    # the western PRADO building (with プラード動物病院) and G・F.
    ("AMNIS", "relation", 11162345, 4, 810480583, 6),
    ("ARCUS", "way", 810480576, 3, 810480576, 9),
    ("OBERISK", "way", 543224510, 4, 543224510, 2),
    ("LOGGIA", "way", 543224512, 4, 543224512, 3),
    ("G・F", "way", 810480581, 6, 810480581, 7),
    ("相鉄ライフ緑園都市", "way", 543224505, 2, 543224505, 7),
    ("緑園アーバンプラザ", "way", 543224509, 2, 543224509, 6),
)
RETAIL = {543224505, 543224509}


def main():
    elements = {}
    for archive in ("buildings_20261202.json", "station_buildings_20261204.json"):
        for element in json.loads((OSM / archive).read_text())["elements"]:
            elements[element["type"], element["id"]] = element
    result = []
    for name, kind, osm_id, floors, front_way, front_index in BUILDINGS:
        element = elements[kind, osm_id]
        members = ([(m["ref"], m["geometry"]) for m in element["members"] if m["role"] == "outer"]
                   if kind == "relation" else [(osm_id, element["geometry"])])
        if osm_id == 11162345:
            members = [(ref, ring) for ref, ring in members if ref == front_way]
        parts = []
        for ref, coordinates in members:
            ring = [[p["lon"], p["lat"]] for p in coordinates]
            if len(ring) < 4 or ring[0] != ring[-1]:
                raise ValueError(f"Unexpected OSM ring {ref}")
            ring.pop()
            parts.append({"ring": ring, "front": front_index if ref == front_way else None})
        building = {"name": name, "osmId": front_way if name == "AMNIS" else osm_id, "floors": floors, "parts": parts}
        if osm_id in RETAIL:
            building["kind"] = "retail"
        result.append(building)
    OUTPUT.write_text("[\n" + ",\n".join("  " + json.dumps(part, ensure_ascii=False, separators=(",", ":"))
                                             for part in result) + "\n]\n")


if __name__ == "__main__":
    main()
