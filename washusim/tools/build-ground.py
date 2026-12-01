"""Bake the walking surface distance fields from WashU sidewalks and the matching OSM extract.

python tools/build-ground.py sidewalks.geojson campus.osm
Requires Pillow, numpy, scipy and shapely 2. Distances are in local campus meters.
"""

import argparse
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import maximum_filter
import shapely as geo
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Polygon, box, shape
from shapely.ops import substring


ASSETS = Path(__file__).resolve().parents[1] / "assets"
NX, NY = 4096, 2048
DISTANCE_RANGE = 1.5


def furniture_visibility(campus, size=(NX, NY)):
    """Diffuse sky left visible at ground level under seats and beside stems."""
    west, north, width, depth = campus["cover"]
    nx, ny = size
    sx, sz = width / nx, depth / ny
    visible = np.ones((ny, nx), dtype=np.float32)

    def patch(x, z, reach):
        ix = min(nx, max(0, int((x - reach - west) / sx)))
        iz = min(ny, max(0, int((z - reach - north) / sz)))
        ex = max(0, min(nx, int((x + reach - west) / sx) + 1))
        ez = max(0, min(ny, int((z + reach - north) / sz) + 1))
        dx = (np.arange(ix, ex) + .5) * sx + west - x
        dz = (np.arange(iz, ez)[:, None] + .5) * sz + north - z
        return visible[iz:ez, ix:ex], dx, dz

    def seat(x, z, yaw, span, across, height, solid):
        target, dx, dz = patch(x, z, span / 2 + across + 4 * height)
        u = np.cos(yaw) * dx - np.sin(yaw) * dz
        v = np.sin(yaw) * dx + np.cos(yaw) * dz
        # Integrate the cosine-weighted solid angle of the underside.
        # The slat gaps still admit skylight even directly below a seat.
        count = int(np.ceil(span / .25))
        area = span * across / (count * 3)
        covered = np.zeros_like(target)
        for a in (np.arange(count) + .5) * span / count - span / 2:
            for b in (-across / 3, 0, across / 3):
                distance2 = height**2 + (u - a)**2 + (v - b)**2
                covered += area * height**2 / (np.pi * distance2**2)
        target *= 1 - solid * np.minimum(1, covered)

    for x, z, yaw, span, *_ in campus["benches"]:
        seat(x, z, yaw, span, .48, .42, .86)
    for x, z in campus["tables"]:
        seat(x, z, -.12, 1.8, .74, .71, .88)
        for side in (-.67, .67):
            seat(x + np.sin(-.12)*side, z + np.cos(-.12)*side, -.12, 1.82, .24, .42, .87)

    def stem(x, z, radius):
        target, dx, dz = patch(x, z, radius * 9)
        distance = np.sqrt(dx*dx + dz*dz)
        angle = np.arcsin(radius / np.maximum(radius, distance))
        target *= 1 - angle / np.pi * np.clip(1 - (distance / (9 * radius))**2, 0, 1)

    for x, z, kind, *_ in campus["trees"]:
        stem(x, z, .06 if kind == 2 else .12 if kind in (1, 4, 6) else .21)
    for x, z, *_ in campus["lamps"]:
        stem(x, z, .105)
    return Image.fromarray(np.rint(255 * visible).astype("uint8"))


def build_surfaces(campus, sidewalks, osm):
    west, north, width, height = campus["cover"]
    extent = box(west, north, west + width, north + height).buffer(2)
    xs, zs = 86940.646, 111196
    projection = [xs, 0, 0, -zs, 90.306 * xs, 38.648 * zs]
    def sidewalk(f):
        g = affine_transform(shape(f["geometry"]), projection)
        if not g.is_valid:
            # Some survey multipolygons export lawn holes as separate, reversed
            # shells. Union/buffer(0) fills them. Reconstruct faces by ring parity.
            g = geo.make_valid(g)
        return g.intersection(extent)
    walks = geo.union_all([sidewalk(f) for f in sidewalks["features"]])
    surveyed_buffer = walks.buffer(.55)
    lanes = {key: [] for key in ("walk", "road", "brick", "pavers")}
    for kind, width, points, area in campus["paths"]:
        if area:
            if len(points) < 3:
                continue
            lane = Polygon(points).buffer(0)
        else:
            line = LineString(points)
            if kind == "walk":
                # Where two maps describe the same walk, use the surveyed edges.
                line = line.difference(surveyed_buffer)
            lane = line.buffer(width / 2, quad_segs=6)
        lanes[kind].append(lane.intersection(extent))
    lanes = {k: geo.union_all(v) for k, v in lanes.items()}
    # Orange Street widens into a boarding bay along the mapped shelter.
    bay = Polygon([(-31,-8.8),(-29,-4.75),(-7,-4.22),(6,-4.15),(11,-7.7),(11,-9.1)])
    lanes["road"] = lanes["road"].union(affine_transform(
        bay, [.992,-.127,.127,.992,-258.57,121.16]))
    for key in ("brick", "pavers"):
        lanes[key] = lanes[key].union(walks.intersection(lanes[key].buffer(1.25)))
    quad = Polygon([(-10, -49), (79, -37), (73, 32), (-17, 22)])
    paved = geo.union_all([walks, lanes["walk"], lanes["brick"], lanes["pavers"]])
    # Clay pavers in the South 40 plaza end at the dining terrace, Shepley
    # sidewalk and north walk. Keep the planting islands in the sidewalk survey.
    clock_plaza = Polygon([(-588.91,278.63),(-581.45,276.65),(-575.85,272.93),
        (-573.52,269.55),(-568.97,270.71),(-565.36,271.18),(-562.8,266.64),
        (-560.81,267.33),(-555.8,276.07),(-554.28,278.05),(-554.28,281.43),
        (-552.42,286.2),(-552.07,290.98),(-553,293.89),(-552.53,295.99),
        (-553.58,298.08),(-589.73,293.77),(-586.23,290.51),(-584.83,288.65),
        (-589.03,287.83),(-590.66,286.09),(-589.73,281.19)])
    brick = lanes["brick"].union(paved.intersection(quad.union(clock_plaza)))
    # The clay paving continues from the quad through the Brookings vault to
    # its east sill. The circular inlay lies beyond it on the pale stone landing.
    tower_axis = [.9921,-.1255,.1255,.9921,81.4,-2.2]
    brick = brick.union(affine_transform(box(-8.5,-4.05,7.62,4.05),tower_axis))
    sill = affine_transform(box(7.62,-4.05,11.0,4.05),tower_axis)
    pavers = lanes["pavers"].union(sill).difference(brick)
    beds = {t: [] for t in ("parking", "scrub", "flowerbed")}
    for kind, ring in campus["beds"]:
        if kind in beds:
            beds[kind].append(Polygon(ring).buffer(0))
    nodes = {n.get("id"): ((float(n.get("lon")) + 90.306) * xs, (38.648 - float(n.get("lat"))) * zs)
             for n in osm.findall("node")}
    concrete_drives = []
    for way in osm.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if tags.get("highway") == "service" and tags.get("surface") in ("concrete","concrete:plates"):
            pts = [nodes[n.get("ref")] for n in way.findall("nd") if n.get("ref") in nodes]
            if len(pts)>1:
                width = tags.get("width","").removesuffix("m").strip()
                span = float(width) if width.replace(".","",1).isdigit() else 4.8
                concrete_drives.append(LineString(pts).buffer(span/2+.13,quad_segs=5))
        bed = tags.get("natural") == "scrub" or tags.get("landuse") == "flowerbed"
        parking = tags.get("amenity") == "parking" and tags.get("parking", "surface") == "surface"
        if not (bed or parking):
            continue
        points = [nodes[n.get("ref")] for n in way.findall("nd") if n.get("ref") in nodes]
        if len(points) >= 4 and points[0] == points[-1]:
            beds["scrub" if bed else "parking"].append(Polygon(points).buffer(0))
    road = lanes["road"].union(geo.union_all(beds["parking"]).difference(paved))
    light_drives = geo.union_all(concrete_drives).intersection(road)
    road = road.difference(light_drives)
    works = Polygon(campus["works"]).buffer(0) if campus["works"] else Polygon()
    passages = []
    for b in campus["buildings"]:
        for p in b.get("passages", []):
            passage = Polygon(p["p"], p.get("holes", [])).buffer(0)
            if p.get("kind") == "greenArch":
                # Carry pavement one terrain texel under the walls so the material
                # transition to the lawn cannot show inside the stone passage.
                passage = passage.buffer(.60).intersection(Polygon(b["p"]))
            passages.append(passage)
    walk = paved.union(geo.union_all(passages)).union(light_drives)
    mulch = geo.union_all(beds["scrub"] + beds["flowerbed"])
    # Build disjoint materials so a path crossing or a narrow lawn island has a single surface.
    occupied = works
    result = {}
    for key, region in (("road", road), ("brick", brick), ("pavers", pavers), ("walk", walk), ("mulch", mulch)):
        region = region.intersection(extent).difference(occupied)
        result[key] = region
        occupied = occupied.union(region)
    result["mulch"] = result["mulch"].union(works)
    stripes, paired_lines = [], []
    for way in osm.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if "crossing" not in (tags.get("footway"), tags.get("cycleway")):
            continue
        marking = tags.get("crossing:markings")
        if marking not in ("lines", "zebra", "ladder:skewed", "yes") and not (marking is None and tags.get("crossing") in ("marked","zebra")):
            continue
        points = [nodes[n.get("ref")] for n in way.findall("nd") if n.get("ref") in nodes]
        if len(points) < 2:
            continue
        line = LineString(points)
        if not extent.intersects(line):
            continue
        width = tags.get("width", "").removesuffix("m").strip()
        span = min(2.2, float(width) / 2) if width.replace(".", "", 1).isdigit() else 1.25
        if marking in ("lines", "ladder:skewed"):
            # The painted edges are narrower than a terrain texel. Store the full
            # crossing corridor so the shader can draw a 21 cm stripe at its zero contour.
            # Carry the end caps past the curb, where the road mask clips the paint.
            def beyond(a, b):
                d = np.subtract(a, b)
                return np.asarray(a) + d / max(np.linalg.norm(d), .001) * .75
            corridor = LineString([beyond(points[0], points[1]), *points, beyond(points[-1], points[-2])])
            paired_lines.append(corridor.buffer(span, cap_style="flat"))
        if marking != "lines":
            for d in np.arange(0.35, line.length - 0.25, 0.95):
                dash = substring(line, d, min(line.length, d + 0.50))
                stripes.append(dash.buffer(span, cap_style="flat"))
    result["crosswalk"] = geo.union_all(stripes).intersection(lanes["road"])
    result["crossing_corridor"] = geo.union_all(paired_lines)
    return result


def map_pavement(regions, bounds):
    """A transparent street layer for both map scales, from the actual terrain faces."""
    x0, z0, x1, z1 = bounds
    k = 2
    mask = Image.new("RGBA", (round((x1-x0)*k), round((z1-z0)*k)))
    for kind, color in (("mulch","#c0c9b3"), ("road","#d9d6cc"), ("walk","#fffaf0"),
                        ("pavers","#f5f0e2"), ("brick","#e5cbb8")):
        channel = Image.new("L", mask.size)
        pen = ImageDraw.Draw(channel)
        for p in sorted(geo.get_parts(regions[kind]),key=lambda p:p.area,reverse=True):
            if p.geom_type != "Polygon":
                continue
            for i, ring in enumerate([p.exterior,*p.interiors]):
                pen.polygon([((x-x0)*k,(z-z0)*k) for x,z in ring.coords], fill=0 if i else 255)
        mask.paste(color,(0,0,*mask.size),channel)
    # Supersampled edges remain smooth as the circular map rotates.
    size=(round((x1-x0)*1.5), round((z1-z0)*1.5))
    return mask.resize(size, Image.Resampling.LANCZOS).quantize(128,method=Image.Quantize.FASTOCTREE)


def distance_map(region, cover):
    x0, z0, width, height = cover
    sx, sz = width / NX, height / NY
    region = geo.union_all([p for p in geo.get_parts(region) if p.geom_type == "Polygon"])
    mask = Image.new("L", (NX, NY))
    outline = Image.new("L", (NX, NY))
    fills, edges = ImageDraw.Draw(mask), ImageDraw.Draw(outline)
    segments = []
    # Paint nested islands after the surrounding polygons.
    for poly in sorted(geo.get_parts(region), key=lambda p: p.area, reverse=True):
        for i, ring in enumerate([poly.exterior, *poly.interiors]):
            coords = np.asarray(ring.coords)
            pixels = [((x - x0) / sx, (z - z0) / sz) for x, z in coords]
            fills.polygon(pixels, fill=0 if i else 255)
            edges.line(pixels, fill=255)
            segments.extend(geo.linestrings(np.stack((coords[:-1], coords[1:]), axis=1)))
    out = np.array(mask)
    if not segments:
        return Image.fromarray(out)
    radius = int(np.ceil(DISTANCE_RANGE / min(sx, sz))) + 1
    near = maximum_filter(np.asarray(outline), 2 * radius + 1) > 0
    iy, ix = np.nonzero(near)
    tree = geo.STRtree(segments)
    geo.prepare(region)
    for j in range(0, len(ix), 48000):
        cols, rows = ix[j:j + 48000], iy[j:j + 48000]
        x, z = x0 + (cols + 0.5) * sx, z0 + (rows + 0.5) * sz
        pts = geo.points(x, z)
        dist = geo.distance(pts, tree.geometries.take(tree.nearest(pts)))
        signed = np.where(geo.contains_xy(region, x, z), dist, -dist)
        out[rows, cols] = np.rint(127.5 + 127.5 * np.clip(signed / DISTANCE_RANGE, -1, 1))
    return Image.fromarray(out)


def walk_joints(campus):
    """Encode distance along each walk as a cyclic coordinate for transverse concrete joints."""
    x0, z0, width, height = campus["cover"]
    sx, sz = width / NX, height / NY
    start, delta, along, pitch, span, length = [], [], [], [], [], []
    mask = Image.new("L", (NX, NY))
    draw = ImageDraw.Draw(mask)
    for kind, w, points, area in campus["paths"]:
        if kind != "walk" or area or len(points) < 2:
            continue
        a = np.array(points[:-1])
        ab = np.diff(points, axis=0)
        ds = np.linalg.norm(ab, axis=1)
        valid = ds > .02
        total = ds.sum()
        if total < 3.2:
            continue
        # Fit whole panels between intersections and curve them with the walk centerline.
        spacing = total / max(1, round(total / np.clip(w * .82, 1.65, 2.75)))
        start.extend(a[valid]); delta.extend(ab[valid])
        along.extend(np.r_[0, np.cumsum(ds)[:-1]][valid])
        pitch.extend([spacing] * sum(valid))
        span.extend([w / 2 + .7] * sum(valid)); length.extend([total] * sum(valid))
        draw.line([((x - x0) / sx, (z - z0) / sz) for x, z in points],
                  fill=255, width=max(2, int((w + 2.3) / min(sx, sz))))
    a, ab, dist, cycle, radius, total = map(np.asarray, (start, delta, along, pitch, span, length))
    ds = np.linalg.norm(ab, axis=1)
    tree = geo.STRtree(geo.linestrings(np.stack((a, a + ab), axis=1)))
    field = np.full((NY, NX, 3), 128, np.uint8)
    iy, ix = np.nonzero(mask)
    for j in range(0, len(ix), 48000):
        cols, rows = ix[j:j+48000], iy[j:j+48000]
        at = np.column_stack((x0 + (cols+.5)*sx, z0 + (rows+.5)*sz))
        k = tree.nearest(geo.points(at))
        offset = at-a[k]
        t = (offset*ab[k]).sum(1).clip(0, ds[k]**2) / ds[k]**2
        lateral = np.linalg.norm(offset-ab[k]*t[:, None], axis=1)
        chain = dist[k]+t*ds[k]
        # Taper joint markings where two independent sidewalk panels meet.
        strength = np.clip(radius[k]-lateral,0,1) * np.clip(np.minimum(chain,total[k]-chain)/.8,0,1)
        phase = chain * 2*np.pi / cycle[k]
        field[rows,cols,0] = np.rint(127.5+strength*127.5*np.cos(phase))
        field[rows,cols,1] = np.rint(127.5+strength*127.5*np.sin(phase))
        field[rows,cols,2] = np.rint(255 * np.clip((cycle[k]-1)/3,0,1))
    return Image.fromarray(field)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("sidewalks", type=Path)
    cli.add_argument("osm", type=Path)
    args = cli.parse_args()
    campus = json.loads((ASSETS / "campus.json").read_text())
    joints = walk_joints(campus)
    joints.putalpha(furniture_visibility(campus, joints.size))
    joints.save(ASSETS / "walk-joints.png", optimize=True)
    regions = build_surfaces(campus, json.loads(args.sidewalks.read_text()), ET.parse(args.osm).getroot())
    map_pavement(regions, campus["bounds"]).save(ASSETS / "map-paths.png", optimize=True)
    for filename, keys in (("ground-cover", ("walk", "road", "brick")), ("ground-detail", ("pavers", "mulch", "crosswalk"))):
        channels = [distance_map(regions[key], campus["cover"]) for key in keys]
        image = Image.merge("RGB", channels)
        if filename == "ground-detail":
            distance = distance_map(regions["crossing_corridor"], campus["cover"])
            image.putalpha(distance.point(lambda d: 255 - round(d / 2)))
        image.save(ASSETS / f"{filename}.png", optimize=True)
