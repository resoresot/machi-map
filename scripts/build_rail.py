#!/usr/bin/env python3
"""Export the open railway, viaduct, platforms and station from the local OSM survey."""
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from residential_geography import distance_to_segment, geometry, lonlat, road_segments

LOCAL_BRIDGE = {145522643, 145522646}
LOCAL_OPEN = {145522638, 145522639, 145522642, 145527369}
PLATFORMS = {145522652, 145522654}
STATION = 810204724


def at_distance(points, distance):
    for a, b in zip(points, points[1:]):
        length = math.dist(a, b)
        if distance <= length:
            t = distance / length
            return [a[i] + (b[i] - a[i]) * t for i in range(2)]
        distance -= length
    return list(points[-1])


def main():
    src, out = map(Path, sys.argv[1:3])
    features = []
    bridges = []
    for el in json.loads(src.read_text())["elements"]:
        id, tags = el["id"], el.get("tags", {})
        if tags.get("tunnel") == "yes" or not el.get("geometry"):
            continue
        coordinates = [[p["lon"], p["lat"]] for p in el["geometry"]]
        if id == STATION or id in PLATFORMS:
            kind = "station" if id == STATION else "platform"
            geom = {"type": "Polygon", "coordinates": [coordinates]}
        elif tags.get("railway") == "rail":
            kind = "bridge" if id in LOCAL_BRIDGE else "approach" if id in LOCAL_OPEN else "surface"
            geom = {"type": "LineString", "coordinates": coordinates}
            if id in LOCAL_BRIDGE:
                points = geometry(el)
                bridges.append(sorted([points, points[::-1]], key=lambda p: p[0][1])[0])
            if kind == "approach":
                # Direction runs from the bridge end to the tunnel mouth on both tracks.
                bridge_ends = {(139.5224544,35.4408838), (139.5224946,35.4408715),
                               (139.5211353,35.4381834), (139.5211036,35.4381992)}
                if tuple(coordinates[0]) not in bridge_ends:
                    coordinates.reverse()
        else:
            continue
        features.append({"type": "Feature", "geometry": geom, "properties": {"kind": kind, "osm": id}})

    roads = list(road_segments())
    first = bridges[0]
    total = sum(math.dist(a, b) for a, b in zip(first, first[1:]))
    steps = range(13, int(total) - 12, 20)
    for step in steps:
        # Shift a support along the deck if its regular bay is over a road.
        for delta in (0, -3, 3, -6, 6, -9, 9):
            point = at_distance(first, step + delta)
            if all(distance_to_segment(*point, a, b) >= radius + 3.9 for a, b, radius in roads):
                features.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": lonlat(*point)},
                                 "properties": {"kind": "pier"}})
                break
    out.write_text(json.dumps({"type": "FeatureCollection", "attribution": "© OpenStreetMap contributors (ODbL)",
                               "features": features}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
