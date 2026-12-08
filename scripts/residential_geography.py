"""Metre-space OSM geometry used for placing scenery and clearing streets."""
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OSM = ROOT / "data/raw/osm"
ORIGIN = (139.523, 35.44)
MX, MY = 111320 * math.cos(math.radians(35.44)), 110540


def xy(lon, lat):
    return (lon - ORIGIN[0]) * MX, (lat - ORIGIN[1]) * MY


def lonlat(x, y):
    return [round(ORIGIN[0] + x / MX, 7), round(ORIGIN[1] + y / MY, 7)]


def geometry(el):
    return [xy(p["lon"], p["lat"]) for p in el.get("geometry", [])]


def read_osm(filename):
    return json.loads((OSM / filename).read_text())["elements"]


def corridor_ways():
    root = ET.parse(OSM / "shiki_corridor_20261202.osm").getroot()
    nodes = {node.attrib["id"]: xy(float(node.attrib["lon"]), float(node.attrib["lat"])) for node in root.iter("node")}
    for way in root.iter("way"):
        tags = {tag.attrib["k"]: tag.attrib["v"] for tag in way.iter("tag")}
        ring = [nodes[ref.attrib["ref"]] for ref in way.iter("nd")]
        yield int(way.attrib["id"]), tags, ring


def road_segments(survey=()):
    roads = {element["id"]: (element["tags"], geometry(element)) for element in survey
             if "highway" in element.get("tags", {})}
    roads.update({element["id"]: (element["tags"], geometry(element)) for element in read_osm("roads_20261204.json")})
    for id, tags, points in corridor_ways():
        if "highway" in tags:
            roads[id] = tags, points
    widths = {"motorway": 10, "trunk": 9, "primary": 8, "secondary": 8, "tertiary": 6,
              "residential": 3.7, "unclassified": 3.7, "service": 2.5, "living_street": 3.2,
              "pedestrian": 3.8, "footway": 1.7, "steps": 1.7, "path": 1.3, "cycleway": 2, "track": 2}
    for tags, points in roads.values():
        radius = widths.get(tags["highway"])
        if radius and tags.get("tunnel") not in ("yes", "building_passage"):
            yield from ((a, b, radius) for a, b in zip(points, points[1:]) if a != b)


def distance_to_segment(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    squared = dx * dx + dy * dy
    t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / squared)) if squared else 0
    return math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
