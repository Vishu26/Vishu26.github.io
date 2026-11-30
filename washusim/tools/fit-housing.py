"""Rebuild continuously pitched campus roofs from the USGS St. Louis COPC tiles.

python tools/fit-housing.py tile1.laz tile2.laz
Run after fit-roofs.py. Writes the existing packed campus roof format.
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from laspy.copc import Bounds, CopcReader
from pyproj import Transformer
from scipy.spatial import Delaunay, cKDTree
from shapely import contains_xy
from shapely.geometry import Polygon

ASSETS = Path(__file__).resolve().parents[1] / "assets"
X, Z = 86940.646, 111196
to_utm = Transformer.from_crs(4326, 6344, always_xy=True)
to_ll = Transformer.from_crs(6344, 4326, always_xy=True)


def observations(pg, tiles, base):
    xs, zs = np.array(pg.exterior.coords).T
    east, north = to_utm.transform(xs / X - 90.306, 38.648 - zs / Z)
    lo, hi = np.array([min(east), min(north)]) - 2, np.array([max(east), max(north)]) + 2
    parts = []
    for path in tiles:
        with CopcReader.open(path) as src:
            if np.any(src.header.maxs[:2] < lo) or np.any(src.header.mins[:2] > hi):
                continue
            pts = src.query(bounds=Bounds(lo, hi))
        lon, lat = to_ll.transform(pts.x, pts.y)
        x, z, h = (lon + 90.306) * X, (38.648 - lat) * Z, np.asarray(pts.z) - 155
        keep = (pts.return_number == pts.number_of_returns) & np.isin(pts.classification,[1,6])
        keep &= (h > base + 5.5) & (h < base + 40) & contains_xy(pg.buffer(-.42), x, z)
        parts.append(np.c_[x[keep], z[keep], h[keep]])
    return np.concatenate(parts) if parts else np.empty((0,3))


def roof_mesh(pg, raw):
    # Every face shares its edge heights with its neighbors. This avoids the
    # vertical brick risers produced by fitting a series of level terraces to a slope.
    points, rings = [], []
    for ring in [pg.exterior, *pg.interiors]:
        xy = np.array(ring.coords)
        before = len(points)
        for a, b in zip(xy, xy[1:]):
            n = max(1, math.ceil(np.linalg.norm(b-a)/1.45))
            points.extend(a+(b-a)*i/n for i in range(n))
        rings.append(len(points)-before)
    left, top, right, bottom = pg.bounds
    gx,gz = np.meshgrid(np.arange(left+.7,right,1.40), np.arange(top+.7,bottom,1.40))
    inside = contains_xy(pg.buffer(-.38),gx,gz)
    points.extend(zip(gx[inside],gz[inside]))
    points = [tuple(p) for p in points]
    grid = np.array(points)
    seen = {tuple(np.round(p,6)):i for i,p in enumerate(points)}
    indices = []
    def index(p):
        key = tuple(np.round(p,6))
        if key not in seen:
            seen[key] = len(points)
            points.append(p)
        return seen[key]
    for tri in Delaunay(grid).simplices:
        patch = Polygon(grid[tri])
        if pg.covers(patch):
            indices.append(tri)
            continue
        cut = pg.intersection(patch)
        for piece in getattr(cut,"geoms",[cut]):
            if piece.geom_type != "Polygon" or piece.area < .00001:
                continue
            # All footprint vertices already belong to the triangulation, so a
            # clipping edge crossing a simplex splits it into convex pieces.
            ids = [index(p) for p in piece.exterior.coords[:-1]]
            indices.extend((ids[0],a,b) for a,b in zip(ids[1:],ids[2:]))
    points = np.asarray(points)
    dist, nn = cKDTree(raw[:,:2]).query(points,k=18)
    neighborhood = raw[nn]
    design = np.concatenate((neighborhood[:,:,:2]-points[:,None,:2],np.ones((*nn.shape,1))),axis=2)
    samples = neighborhood[:,:,2]
    weights = 1/(.45+dist**2)
    # Robust local planes preserve ridges while rejecting isolated parapet,
    # ground and tree returns along the perimeter.
    keep = np.abs(samples-np.median(samples,axis=1)[:,None])<2.1
    for _ in range(3):
        w = weights * keep
        lhs = np.einsum("nki,nkj,nk->nij",design,design,w) + np.diag([.24,.24,.00001])
        rhs = np.einsum("nki,nk,nk->ni",design,w,samples)
        fit = np.linalg.solve(lhs,rhs[:,:,None])[:,:,0]
        residual = np.abs(np.einsum("nki,ni->nk",design,fit)-samples)
        keep = residual < np.maximum(.38,np.median(residual,axis=1)*1.7)[:,None]
    med = np.median(samples,axis=1)
    height = np.clip(fit[:,2],med-1.4,med+1.4)
    edge = height[:sum(rings)]
    eave = max(np.percentile(edge,15), np.percentile(raw[:,2],87)-8.0)
    height = np.clip(height,eave,np.percentile(raw[:,2],99))
    origin = [round(pg.centroid.x),round(pg.centroid.y)]
    local=np.c_[points[:,0]-origin[0],height,points[:,1]-origin[1]]
    scale=min(400,math.floor(32760/np.max(np.abs(local))))
    xyz = np.rint(local*scale).astype("<i2")
    faces = np.array(indices,dtype="<u2")
    return xyz, faces, rings, round(eave-.035,2),origin,scale

def continuous_pitch(raw):
    # A fragmented fit can turn one continuous slope into dozens of terraces.
    # Keep the sectional model when the observations instead show mostly level
    # decks or frequent sharp height changes (mechanical courts and additions).
    distances,nn=cKDTree(raw[:,:2]).query(raw[:,:2],k=12)
    heights=raw[nn,2]
    spread=np.percentile(heights,85,axis=1)-np.percentile(heights,15,axis=1)
    abrupt=spread>1.8*np.maximum(.8,distances[:,-1])+.30
    pitched=(np.ptp(heights,axis=1)>.46)&~abrupt
    return pitched.mean()>.64 and abrupt.mean()<.047

def main():
    cli=argparse.ArgumentParser(description=__doc__); cli.add_argument("tiles",nargs="+")
    args=cli.parse_args()
    path=ASSETS/"campus.json"; data=json.loads(path.read_text())
    source=(ASSETS/"roofs.bin").read_bytes(); packed=bytearray()
    terrain=data["terrain"]; dem=np.fromfile(ASSETS/"terrain.bin","<i2").reshape(terrain["h"],terrain["w"])/100
    for b in data["buildings"]:
        fit = b.get("surveyMesh") or (b.get("district")=="South 40" and b["name"].endswith(("House","House I","House II","Residence Hall"))
             and len(b.get("facets",[]))>=15 and b.get("roofRise",0)>3)
        candidate=(len(b.get("facets",[]))>=5 and b.get("roofRise",0)>2 and not b.get("lower")
                   and not any("finish" in face for face in b["facets"]))
        if fit or candidate:
            p=Polygon(b["p"],b.get("holes",[]))
            xs,zs=np.array(b["p"]).T
            base=np.median(dem[np.rint((zs-terrain["z"])/terrain["step"]).astype(int),
                               np.rint((xs-terrain["x"])/terrain["step"]).astype(int)])
            raw=observations(p,args.tiles,base)
            if p.is_valid and len(raw)>max(60,p.area*.65) and (fit or continuous_pitch(raw)):
                xyz, faces, rings, eave, origin,scale=roof_mesh(p,raw)
                b.update(roof=[len(packed),len(xyz),len(faces),rings],eave=eave,
                         roofRise=round(xyz[:,1].max()/scale-eave,2),surveyMesh=True,roofOrigin=origin,roofScale=scale)
                b.pop("facets",None)
                packed.extend(xyz.tobytes());packed.extend(faces.tobytes())
                print(b["name"],len(faces),flush=True)
                continue
        if b.get("roof"):
            offset,v,t,_=b["roof"]
            b["roof"][0]=len(packed)
            packed.extend(source[offset:offset+6*(v+t)])
    (ASSETS/"roofs.bin").write_bytes(packed)
    path.write_text(json.dumps(data,separators=(",",":"))+"\n")


if __name__=="__main__":
    main()
