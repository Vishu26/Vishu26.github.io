"""Recover campus slate pitches, ridges and flat decks from the St. Louis 3DEP returns.

Run after fit-housing.py: python tools/refine-rooflines.py tile1.laz tile2.laz
"""
import argparse
import json
import math
import runpy
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.ndimage import convolve
from scipy.spatial import cKDTree
from shapely import contains_xy, get_parts, union_all
from shapely.geometry import MultiLineString, Polygon, box
from shapely.ops import linemerge, polygonize

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / "assets"
observations = runpy.run_path(str(HERE / "fit-housing.py"))["observations"]
roof_records = runpy.run_path(str(HERE / "fit-engineering.py"))["roof_records"]

# The flat deck finishes are visible in the campus orthophoto. Dark or
# weathered tops often continue over a clipped hip or around a courtyard.
WHITE = {"Danforth University Center", "Anheuser-Busch Hall", "Brauer Hall",
         "Somers Family Hall", "Umrath Hall", "Charles F. Knight Center",
         "Whitaker Hall", "Village East", "Village House", "Lopata House",
         "Gregg House","Lien Residence Hall","Nemerov House","Dardick House",
         "Danforth House","Shepley House","Wheeler House","Eliot House",
         "Umrath House","Risa Commons"}
HALLS = WHITE | {"Wrighton Hall", "McDonnell Hall", "McMillan Hall", "Scott Rudolph Hall",
                 "Seigle Hall", "Simon Hall", "Ann W. Olin Women's Building",
                 "Busch Hall", "Brown Hall", "Crow Hall", "Rebstock Hall",
                 "Whittemore House", "Harbison House", "Blewett Hall", "Knight Hall"}
RESIDENCES = {"Gregg House","Lien Residence Hall","Nemerov House","Dardick House",
              "Liggett House","Shepley House","Wheeler House","Danforth House",
              "Koenig House","Eliot House","Umrath House","Eliot B House",
              "Zetcher House I","Zetcher House II","Risa Commons"}
HALLS |= RESIDENCES | {"Cupples I Hall","Cupples II Hall","Eads Hall"}


def plane_fits(points):
    """Find planes supported both by the returns and their local surface normals."""
    xy, heights = points[:, :2], points[:, 2]
    _, nn = cKDTree(xy).query(xy, k=14)
    local = np.concatenate((xy[nn] - xy[:, None], np.ones((*nn.shape, 1))), axis=2)
    h = heights[nn]
    keep = abs(h - np.median(h, axis=1)[:, None]) < 1.8
    for _ in range(3):
        lhs = np.einsum("nki,nkj,nk->nij", local, local, keep) + np.diag([.025, .025, .00001])
        rhs = np.einsum("nki,nk,nk->ni", local, h, keep)
        fit = np.linalg.solve(lhs, rhs[:, :, None])[:, :, 0]
        residual = abs(np.einsum("nki,ni->nk", local, fit) - h)
        keep = residual < .20
    slope = fit[:, :2]
    reliable = (keep.sum(axis=1) >= 10) & (abs(fit[:, 2]-heights) < .23) & (np.linalg.norm(slope, axis=1) < 2.7)
    remain = reliable.copy()
    planes, seeds = [], []
    rng = np.random.default_rng(8)
    design = np.c_[xy, np.ones(len(points))]
    minimum = max(18, int(.0025 * len(points)))
    while remain.sum() > minimum and len(planes) < 60:
        ids = np.flatnonzero(remain)
        take = rng.choice(ids, min(145, len(ids)), replace=False)
        samples = rng.choice(ids, min(2200, len(ids)), replace=False)
        slopes = slope[take].copy()
        slopes[np.linalg.norm(slopes, axis=1) < .065] = 0
        intercept = heights[take] - np.einsum("ij,ij->i", slopes, xy[take])
        candidates = np.c_[slopes, intercept]
        error = abs(np.einsum("ij,kj->ik", design[samples], candidates) - heights[samples,None])
        votes = (error < .22) & (abs(slope[samples,0,None]-slopes[:,0]) < .25) & (abs(slope[samples,1,None]-slopes[:,1]) < .25)
        best = votes.sum(axis=0).argmax()
        p = candidates[best]
        for _ in range(2):
            deviation = abs(np.einsum("ij,j->i", design, p) - heights)
            selected = remain & (deviation < .25) & (np.linalg.norm(slope-p[:2],axis=1) < .36)
            if selected.sum() < minimum:
                break
            p = np.linalg.lstsq(design[selected], heights[selected], rcond=None)[0]
            if np.linalg.norm(p[:2]) < .07:
                p = np.array([0.,0.,np.median(heights[selected])])
        if selected.sum() < minimum:
            break
        planes.append(p)
        seeds.append(np.flatnonzero(selected))
        remain[selected] = False
    return np.asarray(planes), seeds


def partition(building, raw):
    footprint = Polygon(building["p"], building.get("holes", []))
    center = np.array(footprint.centroid.coords[0])
    vec = np.diff(footprint.exterior.coords, axis=0)
    theta = np.angle(np.sum(np.linalg.norm(vec,axis=1)**2 * np.exp(4j*np.arctan2(vec[:,1],vec[:,0])))) / 4
    axes = np.array([[math.cos(theta), -math.sin(theta)], [math.sin(theta), math.cos(theta)]])
    points = raw.copy()
    points[:, :2] = np.einsum("ij,jk->ik", raw[:, :2]-center, axes)
    planes, seeds = plane_fits(points)
    if len(planes) < 2:
        raise ValueError(f"Insufficient roof planes for {building['name']}")
    outline = (np.asarray(footprint.exterior.coords)-center) @ axes
    step = .85
    us, vs = [np.arange(a-2*step,b+2.5*step,step) for a,b in zip(outline.min(axis=0),outline.max(axis=0))]
    U, V = np.meshgrid(us,vs)
    grid = np.c_[U.ravel(), V.ravel()]
    _, near = cKDTree(points[:, :2]).query(grid, k=7)
    # Support must be local. A distant parallel wing can intersect a sample's
    # elevation while having no bearing on the pitch at this location.
    h = np.median(points[near,2],axis=1)
    energy = []
    for plane, support in zip(planes,seeds):
        distances,_ = cKDTree(points[support,:2]).query(grid,k=3)
        delta = abs(grid[:,0]*plane[0]+grid[:,1]*plane[1]+plane[2]-h)
        energy.append(.55*distances.mean(axis=1) + np.minimum(delta,5))
    energy = np.array(energy).reshape(len(planes),*U.shape)
    labels = np.argmin(energy,axis=0)
    for _ in range(2):
        votes = np.array([convolve((labels==i).astype(float),np.ones((3,3)),mode="nearest") for i in range(len(planes))])
        labels = (energy - .19*votes).argmin(axis=0)

    # Trace interfaces once for both faces. Along a hip or ridge their two
    # equations give the exact intersection. Roof-level changes keep a wall.
    borders = defaultdict(list)
    different = (labels[:-1,:-1]!=labels[1:,:-1]) | (labels[:-1,:-1]!=labels[:-1,1:]) | (labels[:-1,:-1]!=labels[1:,1:])
    for row,col in zip(*np.nonzero(different)):
        crossings = []
        corners = [(row,col),(row,col+1),(row+1,col+1),(row+1,col)]
        for (j,i),(jj,ii) in zip(corners,corners[1:]+corners[:1]):
            a,b = labels[j,i],labels[jj,ii]
            if a == b:
                continue
            x,z = us[i],vs[j]
            dx,dz = us[ii]-x,vs[jj]-z
            gx,gz,k = planes[a]-planes[b]
            denom = gx*dx+gz*dz
            t = -(gx*x+gz*z+k)/denom if abs(denom)>.035 else .5
            t = np.clip(t,.025,.975) if -.45<t<1.45 else .5
            crossings.append((tuple(sorted((a,b))), (round(x+dx*t,6), round(z+dz*t,6))))
        if len(crossings)==2:
            borders[crossings[0][0]].append([crossings[0][1],crossings[1][1]])
        else:
            junction = (round(us[col]+step/2,6),round(vs[row]+step/2,6))
            for key,point in crossings:
                borders[key].append([junction,point])
    frame = box(round(us[0],6), round(vs[0],6), round(us[-1],6), round(vs[-1],6))
    lines = [frame.boundary]
    for segments in borders.values():
        lines.extend(part.simplify(.63) for part in get_parts(linemerge(MultiLineString(segments))))
    groups = defaultdict(list)
    local = Polygon(outline, [(np.asarray(loop.coords)-center)@axes for loop in footprint.interiors])
    for shape in polygonize(union_all(lines)):
        for clipped in get_parts(shape.intersection(local)):
            if clipped.geom_type!="Polygon" or clipped.area < .00002:
                continue
            l,t,r,b = clipped.bounds
            rows,cols = np.nonzero((U>=l)&(U<=r)&(V>=t)&(V<=b))
            inside = contains_xy(clipped, U[rows,cols], V[rows,cols])
            votes = labels[rows[inside],cols[inside]]
            if not len(votes):
                x,z = clipped.representative_point().coords[0]
                i = labels[round((z-vs[0])/step),round((x-us[0])/step)]
            else:
                i = np.bincount(votes).argmax()
            groups[i].append(clipped)
    facets = []
    for i, shapes in groups.items():
        normal = axes @ planes[i,:2]
        plane = [*normal, planes[i,2]-np.dot(normal,center)]
        plane = [round(float(v),7) for v in plane]
        if np.linalg.norm(normal)>.16:
            finish = "shinglePitch" if building["name"] in RESIDENCES else "slatePitch"
        else:
            finish = "whiteDeck" if building["name"] in WHITE else "darkDeck"
        for shape in get_parts(union_all(shapes)):
            if shape.geom_type!="Polygon":
                continue
            def world(ring):
                return np.array(ring.coords) @ axes.T + center
            pg = Polygon(world(shape.exterior), [world(h) for h in shape.interiors])
            facets.extend(dict(f,finish=finish) for f in roof_records(pg,plane))
    return facets


def theatre(building):
    p = building["p"]
    footprint = Polygon(p)
    # The auditorium and its raked fly tower project from the white service
    # deck. The campus store occupies the dark southeast roof to its east.
    tower = Polygon([(-326.3,45.0),(-336.9,57.15),(-333.7,71.0),(-315.1,50.1)])
    auditorium = Polygon([(-334.9,76.3),(-333.7,70.5),(-315.1,49.6),(-298.75,51.7),
                           p[30],*p[29:17:-1],(-333.9,77.3)])
    store = Polygon([*p[31:48],(-296.0,59.62)])
    west = Polygon([(-352.8,34.3),(-340.45,35.8),(-346.6,87.6),(-358.3,86.0)])
    north = Polygon([(-280.0,14.2),(-264.5,16.0),(-267.3,36.3),(-281.5,34.6)])
    def enclosure(x,z,length,width):
        return Polygon([(x+.992*u-.122*v,z+.122*u+.992*v) for u,v in
                        [(-length/2,-width/2),(length/2,-width/2),(length/2,width/2),(-length/2,width/2)]])
    rem, facets = footprint, []
    for pg,plane,finish in [(tower,[-.247402,-.216298,-38.47435],"flyTower"),
            (enclosure(-299.7,43.2,21.5,3.1),[0,0,24.1],"darkDeck"),
            (enclosure(-338.65,40.55,3.05,4.25),[0,0,23.86],"flyTower"),
            (enclosure(-343.1,82.6,3.2,4.0),[0,0,23.86],"flyTower"),
            (enclosure(-260.9,87.65,4.2,2.8),[0,0,21.65],"whiteDeck"),
            (auditorium,[0,0,23.85],"whiteDeck"),(store,[0,0,18.46],"darkDeck"),
            (west,[0,0,18.78],"whiteDeck"),(north,[0,0,18.55],"whiteDeck"),
            (footprint,[0,0,20.76],"whiteDeck")]:
        section = rem.intersection(pg)
        facets.extend(dict(f,finish=finish) for f in roof_records(section,plane))
        rem = rem.difference(pg)
    return facets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tiles",nargs="+")
    args = parser.parse_args()
    path = ASSETS/"campus.json"
    data = json.loads(path.read_text())
    t = data["terrain"]
    dem = np.fromfile(ASSETS/"terrain.bin","<i2").reshape(t["h"],t["w"])/100
    for b in data["buildings"]:
        if b["name"]=="Mallinckrodt Student Center":
            facets = theatre(b)
        elif b["name"] in HALLS and (b.get("facets") or b.get("surveyMesh")):
            pg = Polygon(b["p"], b.get("holes",[]))
            x,z = np.array(b["p"]).T
            base = np.median(dem[np.rint((z-t["z"])/t["step"]).astype(int),np.rint((x-t["x"])/t["step"]).astype(int)])
            facets = partition(b, observations(pg,args.tiles,base))
        else:
            continue
        footprint = Polygon(b["p"],b.get("holes",[]))
        patches = [Polygon(f["p"],f.get("holes",[])) for f in facets]
        if footprint.symmetric_difference(union_all(patches)).area > footprint.area*.0001:
            raise ValueError(f"Incomplete roof for {b['name']}")
        b["facets"] = facets
        for key in ("roof","roofOrigin","roofScale","surveyMesh"):
            b.pop(key,None)
        heights = [x*f["plane"][0]+z*f["plane"][1]+f["plane"][2] for f in facets for x,z in f["p"]]
        b["eave"] = round(min(heights),2)
        b["roofRise"] = round(max(heights)-b["eave"],2)
        print(b["name"], len(facets), flush=True)
    source = (ASSETS/"roofs.bin").read_bytes()
    packed = bytearray()
    for b in data["buildings"]:
        if "roof" in b:
            offset,v,t,_ = b["roof"]
            b["roof"][0] = len(packed)
            packed.extend(source[offset:offset+6*(v+t)])
    (ASSETS/"roofs.bin").write_bytes(packed)
    path.write_text(json.dumps(data,separators=(",",":"))+"\n")


if __name__=="__main__":
    main()
