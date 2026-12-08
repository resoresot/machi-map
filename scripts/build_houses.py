#!/usr/bin/env python3
"""Build ground-scaled house tiles from OSM footprints and infill within residential blocks.

Usage: python3 -I scripts/build_houses.py data/raw/osm/buildings_20261202.json apps/web/public/data/houses.geojson
"""
from collections import defaultdict
import json
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, label
from scipy.spatial import ConvexHull

sys.path.insert(0, str(Path(__file__).resolve().parent))
from residential_geography import ROOT, geometry, xy, lonlat, road_segments, corridor_ways, read_osm, distance_to_segment
from sunstage_footprints import SUNSTAGE_BUILDING_NAMES

ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"
CAMPUSES = json.loads((ROOT / "packages/map-style/campus-models.json").read_text())
CAMPUS_BUILDINGS = {model["osm"]: (campus, model)
                    for campus, group in CAMPUSES.items() for model in group["buildings"]}
STEP = 2
CELL = 32
# Minimum drawable width and target packing width, in metres.
HOUSE_WIDTHS = (("detail", 9, 13), ("medium", 11, 24), ("coarse", 14, 44))
REGIONAL_SURVEY = "scenery_20261205.json"
SUNSTAGE_ESTATE_WAY = 292511778
RESIDENTIAL_BUILDINGS = {"house", "detached", "semidetached_house", "terrace", "apartments", "residential"}
RESIDENTIAL_STREET_REACH = 42
# The broad roof east of Gyomu Super matches this OSM outline in GSI orthophotos.
GYOMU_EAST_HOUSE_WAY = 1119349880
# Car park behind ボヌール緑園 and グリーンヒルズOGAWA, traced from GSI orthophotography.
# https://maps.gsi.go.jp/#19/35.43881/139.52232/&base=seamlessphoto
STATION_SOUTH_PARKING = [(139.5218557, 35.4389774), (139.5225509, 35.4389817),
                         (139.5225531, 35.4388821), (139.5228503, 35.4388733),
                         (139.5228395, 35.4386251), (139.5225885, 35.4385657),
                         (139.5221937, 35.438556), (139.5221518, 35.4387379),
                         (139.521801, 35.4387387), (139.5218074, 35.4388943)]
# The front row on OSM way 236997703, matched to roof colours in GSI seamless imagery.
# https://maps.gsi.go.jp/#18/35.4407/139.5187/&base=seamlessphoto
KOYASUDANI_ROOFS = {
    # East, on the park side.
    908084377: 6, 908084296: 6, 908084294: 6, 908084289: 6, 908084286: 6, 908084283: 7,
    # West.
    908084378: 6, 908084306: 7, 908084303: 7, 908084301: 6, 908084278: 6, 907776013: 7, 907776010: 6,
}


def segments_by_cell(segments):
    grid = defaultdict(list)
    for a, b, w in segments:
        for i in range(math.floor((min(a[0], b[0]) - 50) / CELL), math.floor((max(a[0], b[0]) + 50) / CELL) + 1):
            for j in range(math.floor((min(a[1], b[1]) - 50) / CELL), math.floor((max(a[1], b[1]) + 50) / CELL) + 1):
                grid[i, j].append((a, b, w))
    return grid


def feature(position, variant, width, **properties):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": lonlat(*position)},
            "properties": {"v": variant, "s": 1, "w": round(width, 2), **properties}}


def collection(features):
    return {"type": "FeatureCollection", "attribution": ATTRIBUTION, "features": features}


def closed_ring(points):
    return len(points) >= 4 and points[0] == points[-1]


def outer_rings(element):
    if element["type"] == "relation":
        return [geometry(part) for part in element.get("members", []) if part.get("role") == "outer"]
    return [geometry(element)]


def inside_footprint(point, ring):
    x, y = point
    return sum((ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay)
               for (ax, ay), (bx, by) in zip(ring, (*ring[1:], ring[0]))) % 2 == 1


def excluded_land(tags):
    return (tags.get("natural") in {"wood", "water", "scrub", "wetland"}
            or tags.get("landuse") in {"forest", "farmland", "farmyard", "orchard", "allotments", "cemetery",
                                      "retail", "commercial", "industrial", "recreation_ground", "reservoir", "railway"}
            or tags.get("amenity") in {"school", "university", "college", "kindergarten", "childcare", "parking",
                                       "bicycle_parking", "motorcycle_parking"}
            or bool(tags.get("parking") or tags.get("leisure") or tags.get("shop"))
            or tags.get("railway") == "station")


def sunstage_sites():
    blocks = json.loads((ROOT / "packages/map-style/sunstage.json").read_text())["blocks"]
    for side in ("e", "w"):
        footprint = np.array([(x + dx, y + dy)
                              for block in blocks if block["id"].startswith(side)
                              for x, y in [xy(block["lon"], block["lat"])] for dx, dy in block["g"]])
        # The housing estate includes the courtyards between the surveyed buildings.
        yield footprint[ConvexHull(footprint).vertices].tolist()


def fill_tier(lod, minimum, target, blocks, room, real, raster, origin, variant_at):
    nearest = np.full(blocks.shape, np.inf)
    features = []

    def place(pos, width, osm=None, apartment=False):
        i, j = raster(pos)
        extras = {"osm": osm} if osm is not None else {}
        features.append(feature(pos, variant_at(pos, osm, apartment), width, lod=lod, **extras))
        extent = math.ceil(target / STEP) + 2
        y = slice(max(0, j - extent), j + extent + 1)
        x = slice(max(0, i - extent), i + extent + 1)
        window = nearest[y, x]
        ys, xs = np.ogrid[y.start:y.start + window.shape[0], x.start:x.start + window.shape[1]]
        np.minimum(window, np.hypot(origin[0] + xs * STEP - pos[0], origin[1] + ys * STEP - pos[1]),
                   out=window, where=blocks[y, x] == blocks[j, i])

    for pos, width, osm, apartment in real:
        i, j = raster(pos)
        # Retain the surveyed frontage at its street-safe width in the overview.
        if blocks[j, i] and (width >= minimum or osm in KOYASUDANI_ROOFS):
            place(pos, width, osm, apartment)

    # A symbol must fit its lot at this tier. Pack wider candidate centres first.
    # Near a boundary prefer a wider centre in the same residential block.
    drawable = (blocks != 0) & (room >= minimum)
    ys, xs = np.nonzero(drawable)
    capacities_grid = np.minimum(room, target)
    capacities = capacities_grid[ys, xs]
    jitter = (xs * 73856093 ^ ys * 19349663) % 65537
    order = np.lexsort((jitter, -np.floor(capacities)))
    reach = target * 0.75
    radius = math.floor(reach / STEP)
    dy, dx = np.mgrid[-radius:radius + 1, -radius:radius + 1]
    distance = np.hypot(dx, dy) * STEP
    dx, dy, distance = dx[distance <= reach], dy[distance <= reach], distance[distance <= reach]
    for k in order:
        i, j, width = int(xs[k]), int(ys[k]), float(capacities[k])
        if nearest[j, i] <= reach:
            continue
        if width < target * 0.9:
            x, y = i + dx, j + dy
            in_grid = (x >= 0) & (x < room.shape[1]) & (y >= 0) & (y < room.shape[0])
            x, y, gaps = x[in_grid], y[in_grid], distance[in_grid]
            widths = capacities_grid[y, x]
            available = drawable[y, x] & (blocks[y, x] == blocks[j, i]) & (nearest[y, x] > widths * 0.62)
            scores = np.where(available, widths - gaps * 0.13, -np.inf)
            best = int(np.argmax(scores))
            i, j, width = int(x[best]), int(y[best]), float(widths[best])
        place(tuple(origin + np.array([i, j]) * STEP), width)

    max_gap = nearest[drawable].max(initial=0)
    if max_gap > reach + 1e-6:
        raise ValueError(f"{lod}: uncovered residential sample")
    print(f"{lod}={len(features)} max_gap={max_gap:.2f}m")
    return features


def main():
    src, out = map(Path, sys.argv[1:3])
    prior = json.loads(out.read_text())["features"] if out.exists() else []
    placements = [f for f in prior if f["properties"]["v"] in (3, 4, 8)]
    survey = read_osm(REGIONAL_SURVEY)
    roads = list(road_segments(survey))
    road_grid = segments_by_cell(roads)
    residential_lines = [
        geometry(el) for el in survey
        if el["tags"].get("highway") in {"residential", "living_street"} and el["tags"].get("tunnel") != "yes"
    ]
    residential_streets = segments_by_cell(
        (a, b, 0) for line in residential_lines for a, b in zip(line, line[1:]) if a != b
    )

    def clearance(x, y):
        cell = math.floor(x / CELL), math.floor(y / CELL)
        return min((distance_to_segment(x, y, a, b) - radius - 0.35 for a, b, radius in road_grid[cell]), default=60)

    colours = defaultdict(list)

    def variant_at(pos, osm, apartment):
        if osm in KOYASUDANI_ROOFS:
            return KOYASUDANI_ROOFS[osm]
        x, y = pos
        cell = math.floor(x / CELL), math.floor(y / CELL)
        seed = ((osm or int(x * 821 + y * 113)) * 2654435761) % 15
        if apartment:
            return 5
        near = [v for i in (-1, 0, 1) for j in (-1, 0, 1) for p, v in colours[cell[0] + i, cell[1] + j]
                if math.dist(pos, p) < 26]
        variant = next((v for v in ((seed + k * 7) % 15 + 9 for k in range(15)) if v not in near), seed + 9)
        colours[cell].append((pos, variant))
        return variant

    models = json.loads((ROOT / "packages/map-style/station-buildings.json").read_text())
    reserved = {m["osmId"] for m in models} | {810204724}
    reserved.update(member["ref"] for el in read_osm("station_buildings_20261204.json") if el["id"] in reserved
                    for member in el.get("members", []) if member["role"] == "outer")
    masks = [[xy(*p) for p in part["ring"]] for m in models for part in m["parts"]]
    landmarks = json.loads((ROOT / "packages/map-style/scenery-landmarks.json").read_text())
    reserved.update(model["osmWay"] for model in landmarks)
    masks.extend([xy(*p) for p in model["ring"]] for model in landmarks)
    masks.extend(sunstage_sites())
    nursery_yards = json.loads((ROOT / "packages/map-style/nursery-yards.json").read_text())
    masks.extend([xy(*point) for point in site["yard"][:-1]] for site in nursery_yards)
    masks.append([xy(*point) for point in STATION_SOUTH_PARKING])
    residential_rings = []
    for _, tags, ring in corridor_ways():
        if not closed_ring(ring):
            continue
        if tags.get("landuse") == "residential":
            residential_rings.append(ring)
        if excluded_land(tags):
            masks.append(ring)
    land_sources = ("green_20261201.json", "rail_20261204.json", "osm_20261201.json", "lines_20261201.json")
    for source in (survey, *(read_osm(filename) for filename in land_sources)):
        for el in source:
            tags = el.get("tags", {})
            if tags.get("landuse") == "residential":
                residential_rings.extend(ring for ring in outer_rings(el) if closed_ring(ring))
            if excluded_land(tags) or el["id"] in (177575975, 810204724, 145522652, 145522654, SUNSTAGE_ESTATE_WAY):
                masks.extend(ring for ring in outer_rings(el) if closed_ring(ring))

    named_campuses, real, seeds = [], [], []
    reviewed = {el["id"]: el for el in json.loads(src.read_text())["elements"]}
    buildings = reviewed.copy()
    # Keep the reviewed central footprints and campus tags when the surveys overlap.
    for el in survey:
        if el["type"] == "way" and "building" in el["tags"]:
            buildings.setdefault(el["id"], el)
    for el in buildings.values():
        ring = geometry(el)
        if not closed_ring(ring):
            continue
        ring = ring[:-1]
        pos = tuple(sum(p[i] for p in ring) / len(ring) for i in (0, 1))
        tags = el.get("tags", {})
        kind, name, osm = tags.get("building", ""), tags.get("name", ""), el["id"]
        entry = CAMPUS_BUILDINGS.get(osm)
        school = kind in ("school", "sports_hall", "university", "college", "kindergarten")
        if entry:
            campus, model = entry
            named_campuses.append({"type": "Feature", "geometry": {"type": "Polygon",
                                   "coordinates": [[lonlat(*p) for p in (*ring, ring[0])]]},
                                  "properties": {"osm": osm, "name": model["name"], "campus": campus, "levels": model["levels"]}})
        if (entry or school or osm in reserved or name in SUNSTAGE_BUILDING_NAMES
                or excluded_land(tags) or kind not in RESIDENTIAL_BUILDINGS | {"yes"}):
            masks.append(ring)
            continue
        span = max(max(p[i] for p in ring) - min(p[i] for p in ring) for i in (0, 1))
        landmark = osm == GYOMU_EAST_HOUSE_WAY
        real.append((pos, span if landmark else min(14, max(11.5, span)), osm, kind, ring))
        # Both surveys use building=yes for ordinary homes. The street and
        # footprint size distinguish likely houses from larger unknown buildings.
        x, y = pos
        cell = math.floor(x / CELL), math.floor(y / CELL)
        residential_footprint = (
            kind == "yes" and 5 <= span <= 20 and not tags.get("amenity")
            and any(distance_to_segment(x, y, a, b) <= RESIDENTIAL_STREET_REACH
                    for a, b, _ in residential_streets[cell])
        )
        if kind in RESIDENTIAL_BUILDINGS or residential_footprint or landmark:
            seeds.append(pos)

    origin = np.floor(np.min(seeds, axis=0) / STEP) * STEP - 50
    width, height = (np.ceil((np.max(seeds, axis=0) - origin) / STEP) + 25).astype(int)
    def raster(p):
        return tuple(np.rint((np.array(p) - origin) / STEP).astype(int))

    def polygon_mask(rings):
        image = Image.new("1", (width, height))
        draw = ImageDraw.Draw(image)
        for ring in rings:
            draw.polygon([raster(p) for p in ring], fill=1)
        return np.asarray(image)

    road_mask = Image.new("1", (width, height))
    draw = ImageDraw.Draw(road_mask)
    for a, b, radius in roads:
        draw.line([raster(a), raster(b)], fill=1, width=math.ceil(2 * radius / STEP))
    railway = json.loads((ROOT / "apps/web/public/data/rail.geojson").read_text())
    for feature in railway["features"]:
        if feature["geometry"]["type"] == "LineString" and feature["properties"]["kind"] in {"surface", "bridge", "approach"}:
            points = [raster(xy(*point)) for point in feature["geometry"]["coordinates"]]
            half_width = math.ceil(8 / STEP)
            draw.line(points, fill=1, width=2 * half_width + 1)
            for i, j in (points[0], points[-1]):
                draw.ellipse((i - half_width, j - half_width, i + half_width, j + half_width), fill=1)
    labels, _ = label(~np.asarray(road_mask))
    sizes = np.bincount(labels.ravel()) * STEP ** 2
    excluded = polygon_mask(masks)
    mask_clearance = distance_transform_edt(~excluded) * STEP - STEP
    surveyed = np.zeros_like(excluded)
    for pos in seeds:
        i, j = raster(pos)
        if not excluded[j, i]:
            surveyed[j, i] = True
    near_houses = distance_transform_edt(~surveyed) * STEP
    seeded_blocks = np.unique(labels[surveyed])
    closed_blocks = np.isin(labels, seeded_blocks) & (sizes[labels] < 23_000)
    # Open-ended roads only support infill around surveyed houses. Closed and
    # surveyed residential blocks support the same infill mask for all three tiers.
    mapped_residential = polygon_mask(residential_rings)
    residential = (mapped_residential | closed_blocks | (near_houses <= 19)) & ~excluded & (labels != 0)
    room = np.zeros((height, width))
    for j, i in zip(*np.nonzero(residential)):
        x, y = origin + np.array([i, j]) * STEP
        room[j, i] = 2 * min(clearance(x, y), mask_clearance[j, i])
    residential &= room >= 4
    blocks, _ = label(residential)

    detail_minimum = HOUSE_WIDTHS[0][1]
    offsets = sorted((math.hypot(dx, dy), dx, dy) for dx in range(-5, 6) for dy in range(-5, 6)
                     if 0 < math.hypot(dx, dy) <= 5)

    def local_width(pos, kind):
        i, j = raster(pos)
        if not (0 <= i < width and 0 <= j < height and residential[j, i]):
            return 0
        if kind == "yes" and near_houses[j, i] > 16 and not mapped_residential[j, i]:
            return 0
        return 2 * min(clearance(*pos), mask_clearance[j, i] - STEP / math.sqrt(2))

    detail = []
    for pos, wide, osm, kind, ring in real:
        available = local_width(pos, kind)
        # A slightly off-centre icon still represents the same mapped home.
        # Look within its footprint for a centre that clears paths and streets.
        if available < detail_minimum and kind in RESIDENTIAL_BUILDINGS:
            x, y = pos
            for _, dx, dy in offsets:
                candidate = (x + dx, y + dy)
                if inside_footprint(candidate, ring):
                    room_here = local_width(candidate, kind)
                    if room_here >= detail_minimum:
                        pos, available = candidate, room_here
                        break
        if available >= detail_minimum:
            detail.append((pos, min(wide, available), osm, kind == "apartments"))

    features = placements.copy()
    landmark_roofs = KOYASUDANI_ROOFS.keys() | {GYOMU_EAST_HOUSE_WAY}
    landmarks = [house for house in detail if house[2] in landmark_roofs]
    tier_houses = {
        "detail": detail,
        "medium": landmarks,
        "coarse": landmarks,
    }
    for lod, minimum, target in HOUSE_WIDTHS:
        colours.clear()
        features.extend(fill_tier(lod, minimum, target, blocks, room, tier_houses[lod],
                                  raster, origin, variant_at))
    out.write_text(json.dumps(collection(features), separators=(",", ":")) + "\n")
    out.with_name("campus_buildings.geojson").write_text(json.dumps(collection(named_campuses), separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
