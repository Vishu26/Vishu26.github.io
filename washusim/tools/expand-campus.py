"""Extend the detailed Danforth core with the university building inventory and mapped public amenities.

Inputs: original core campus.json, OSM XML, WashU zone/building/entry/tree GeoJSONs.
The geometry and directory share the same campus-meter projection as the terrain.
"""
import argparse
import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from collections import Counter
import numpy as np
from shapely import get_parts
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, unary_union
from shapely.strtree import STRtree

X, Z = 86940.646, 111196
BOUNDS = [-1040, -400, 530, 875]
REGION = box(*BOUNDS)
CORE = box(-645, -314, 535, 290)

def xy(lon, lat):
    return [(float(lon) + 90.306) * X, (38.648 - float(lat)) * Z]

def local(f):
    return affine_transform(shape(f['geometry']), [X, 0, 0, -Z, 90.306 * X, 38.648 * Z])

def coords(points):
    return [[round(x, 2), round(z, 2)] for x, z in points]

def rings(poly):
    return dict(p=coords(poly.exterior.coords[:-1]), **({'holes':[coords(h.coords[:-1]) for h in poly.interiors]} if poly.interiors else {}))

def poly(b):
    return Polygon(b['p'], b.get('holes', [])).buffer(0)

def jsonfile(p):
    return json.loads(p.read_text())

def write(data, p):
    p.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False))

def reconcile_buildings(buildings, registry, roads):
    """Discard old map-edge fragments and retain survey information for the facade renderer."""
    def name(b):
        return re.sub(r'\b(?:apts?|apartments?)\b', 'apartment', b['name'].lower()).strip()

    surveyed = [(b, poly(b)) for b in buildings if b.get('inventory')]
    for b in buildings[:]:
        if b.get('inventory') or not b['name']:
            continue
        part = poly(b)
        if part.distance(CORE.boundary) > .02:
            continue
        for full, outline in surveyed:
            if name(b) == name(full) and outline.area > 2*part.area and outline.buffer(.02).covers(part):
                full['aliases'] = list(dict.fromkeys([*full.get('aliases', []), b['name']]))
                buildings.remove(b)
                break

    registry_index = STRtree([g for g,_ in registry])
    road_index = STRtree(roads)
    for b in buildings:
        p = poly(b)
        score, j = max(((p.intersection(registry[j][0]).area / p.union(registry[j][0]).area, j)
                        for j in registry_index.query(p)), default=(0, None))
        if score > .88 and (levels := registry[j][1].get('LEVELS_ABO') or 0) > 0:
            b['storeys'] = int(levels)
        if b.get('type') not in ('shed','garage') or not roads:
            continue
        # The service lanes include private driveways omitted from the walking map.
        # Choose the side of the outbuilding that opens toward vehicle access.
        edges = []
        for a,c in zip(b['p'], b['p'][1:]+b['p'][:1]):
            mid = Point((a[0]+c[0])/2, (a[1]+c[1])/2)
            lane = roads[road_index.nearest(mid)]
            end = nearest_points(mid, lane)[1]
            if a == c or mid.equals(end):
                continue
            ray = LineString([mid,end])
            if ray.intersection(p.buffer(-.08)).is_empty:
                edges.append((ray.length, mid))
        if edges:
            _, mouth = min(edges, key=lambda e:e[0])
            b['serviceFront'] = coords([mouth.coords[0]])[0]

def tree_forms(trees, inventory):
    points=[Point(t[:2]) for t in trees]
    index=STRtree(points)
    for f in inventory['features']:
        name=(f['properties']['SPP_com'] or '').lower()
        if (f['properties']['COND'] or '').lower() in ('removed','dead'):continue
        blossom=2 if 'redbud' in name else 1 if any(s in name for s in ('serviceberry','crabapple','flowering dogwood','dogwood, flowering','dogwood, kousa')) else 0
        columnar = "slender silhouette" in name
        fringe = name == "tree, fringe"
        if not (blossom or columnar or fringe):continue
        p=Point(xy(*f['geometry']['coordinates']));i=index.nearest(p)
        if p.distance(points[i])>=.18:continue
        if blossom:trees[i][3:]=[blossom]
        if columnar or fringe:trees[i][2]=6 if columnar else 1

def main(a):
    data=jsonfile(a.core); data['bounds']=BOUNDS; data['basemap']=BOUNDS; data['cover']=[-1100,-440,1660,1390]
    data['terrain']=dict(x=-1100,z=-440,w=831,h=696,step=2)
    root=ET.parse(a.osm).getroot(); tags=lambda el:{t.get('k'):t.get('v') for t in el.findall('tag')}
    nodes={el.get('id'):xy(el.get('lon'),el.get('lat')) for el in root.findall('node')}
    ways=[(w.get('id'), tags(w), [nodes[n.get('ref')] for n in w.findall('nd') if n.get('ref') in nodes]) for w in root.findall('way')]
    general=[(local(f).buffer(0),f['properties']) for f in jsonfile(a.registry)['features'] if f['geometry'] and REGION.intersects(local(f))]
    zones=[(local(f).buffer(0),f['properties']) for f in jsonfile(a.zones)['features'] if f['geometry'] and f['properties']['FC_NAME']=='Building' and REGION.covers(local(f))]
    buildings=data['buildings']; footprints=[poly(b) for b in buildings]; directory=[]
    for pg,t in zones:
        for part in get_parts(pg):
            if part.geom_type!='Polygon' or part.area<6:continue
            candidates=[(part.intersection(p).area / part.union(p).area,i) for i,p in enumerate(footprints) if part.intersects(p)]
            overlap,i=max(candidates,default=(0,None));alias=(t['BLDG_Alias'] or t['BLDG_NAME']).strip().replace('Mckelvey','McKelvey')
            if alias.isdigit() and t.get('BLDG_ADDR'):
                alias=t['BLDG_ADDR'].strip().title()
            has_old = overlap>.42 or (i is not None and part.intersection(footprints[i]).area/max(1,footprints[i].area)>.83)
            if has_old:
                b=buildings[i]; old=footprints[i]
                if abs(old.area-part.area)>max(8,part.area*.04) and any(abs(a-b)<.1 for a,b in zip(old.bounds,[-645,-314,535,290])):
                    b.pop('holes',None); b.update(rings(part.simplify(.09))); footprints[i]=part
                    for key in ('roof','eave','roofHeight','roofRise'):b.pop(key,None)
                if not b['name'] or b['name'].isdigit():b['name']=alias
            else:
                i=len(buildings); b=dict(name=alias,source='WashU',**rings(part.simplify(.10)));buildings.append(b);footprints.append(part)
            if t['YEAR_BUILT'] and str(t['YEAR_BUILT']).isdigit(): b['built']=int(t['YEAR_BUILT'])
            b['inventory']=t['OBJECTID']; b['district']=t['CAMPUS']; b['officialName']=alias
            # Use mapped stories for additional massing, including the residential colleges.
            matches=[(g.intersection(part).area/part.union(g).area,info) for g,info in general if g.intersects(part)]
            if matches:
                _,info=max(matches,key=lambda m:m[0]); levels=info.get('LEVELS_ABO') or 0
                if levels>0 and 'h' not in b and not b.get('roof'):b['h']=round(levels*(3.05 if t['CAMPUS']=='South 40' else 3.65),2)
    # Named campus structures without a zone record are also indexed. Preserve the detailed bespoke core.
    for pg,t in general:
        name=t['NAME_LONG'] or t['NAME']; district=t['SITE_ID']
        if district in ('Other','Medical','Tyson') or 'underground' in name.lower() or not REGION.covers(pg):continue
        for part in get_parts(pg):
            if part.geom_type!='Polygon' or part.area<13 or any(part.intersection(p).area>min(part.area,p.area)*.43 for p in footprints if part.intersects(p)):continue
            b=dict(name=name,source='WashU',**rings(part.simplify(.12)));buildings.append(b);footprints.append(part)
            if t['LEVELS_ABO']:b['h']=round(t['LEVELS_ABO']*3.5,2)
    paths=data['paths']; existing={(tuple(v[2][0]),tuple(v[2][-1]),len(v[2])) for v in paths}; tracks=[]; benchways=[]; racks=[]; seating=[]; tables=[]; benches=[]
    roads={'residential','service','unclassified','primary','secondary','tertiary','living_street'}; walks={'footway','pedestrian','cycleway','steps','path'}; protections=[]
    for ident,t,pts in ways:
        if len(pts)<2:continue
        line=LineString(pts)
        if not REGION.intersects(line):continue
        q=coords(pts);closed=q[0]==q[-1] and len(q)>3; h=t.get('area:highway') or t.get('highway',''); sf=t.get('surface',''); amenity=t.get('amenity')
        if closed and t.get('leisure') in ('track','pitch'):
            tracks.append([t['leisure'],t.get('sport',''),q[:-1]])
        if (t.get('railway') in ('rail','light_rail') and not t.get('tunnel')) or t.get('waterway') in ('stream','river') or t.get('natural')=='water':protections.append(q)
        if closed and amenity=='outdoor_seating':seating.append(q[:-1]);
        if amenity=='bench':
            for a0,b0 in zip(pts,pts[1:]):
                length=math.dist(a0,b0)
                if length>.5:benchways.append([*[round((x+y)/2,2) for x,y in zip(a0,b0)],round(math.atan2(a0[1]-b0[1],b0[0]-a0[0]),4),round(length,2),int(t.get('backrest')=='yes')])
        if amenity=='bicycle_parking' and closed:
            g=Polygon(pts).buffer(0)
            if g.is_empty:continue
            corners=list(g.minimum_rotated_rectangle.exterior.coords);a0,b0=max(zip(corners,corners[1:]),key=lambda pair:math.dist(*pair));racks.append([*coords([g.representative_point().coords[0]])[0],round(math.atan2(a0[1]-b0[1],b0[0]-a0[0]),3),min(16,max(2,int(math.dist(a0,b0)/1.35)))])
        if h not in roads|walks or t.get('access')=='private' or t.get('indoor')=='yes' or t.get('tunnel') not in (None,'no','building_passage') or t.get('layer','0').startswith('-'):continue
        if (tuple(q[0]),tuple(q[-1]),len(q)) in existing:continue
        kind='road' if h in roads or sf=='asphalt' else 'brick' if sf=='brick' else 'pavers' if sf in ('paving_stones','sett','cobblestone') else 'walk'
        width=12 if h in ('primary','secondary') else 7.6 if h in roads-{'service'} else 4.8 if h=='service' else 3 if h in ('cycleway','pedestrian') else 2.5
        if re.fullmatch(r'[0-9]+(?:\.[0-9]+)?',t.get('width','')):width=max(.7,min(22,float(t['width'])))
        paths.append([kind,width,q,bool(closed and (t.get('area')=='yes' or 'area:highway' in t))]);existing.add((tuple(q[0]),tuple(q[-1]),len(q)))
    walklines=[LineString(p) for k,w,p,area in paths if k!='road' and not area];walktree=STRtree(walklines);parkpoints=[]; entrances=[];lamps={tuple(i[:2]) for i in data['lamps']};trees={tuple(t[:2]) for t in data['trees']}
    for node in root.findall('node'):
        t=tags(node); q=coords([nodes[node.get('id')]])[0];p=Point(q)
        if not REGION.covers(p):continue
        if 'entrance' in t:entrances.append(p)
        if t.get('amenity')=='parking_entrance':parkpoints.append(q)
        if t.get('leisure')=='picnic_table':tables.append(q)
        if t.get('amenity')=='bench':
            direction=t.get('direction','');near=nearest_points(walklines[walktree.nearest(p)],p)[0];dx,dz=near.x-p.x,near.y-p.y
            yaw=math.atan2(dx,dz)
            if re.fullmatch(r'\d+(?:\.\d+)?',direction):yaw=math.pi-math.radians(float(direction))
            benches.append(q+[round(yaw,4),1.8,int(t.get('backrest')!='no')])
        if t.get('amenity')=='bicycle_parking':
            ln=walklines[walktree.nearest(p)];dt=ln.project(p);a0=ln.interpolate(max(0,dt-.5));b0=ln.interpolate(min(ln.length,dt+.5));capacity=t.get('capacity','');racks.append(q+[round(math.atan2(a0.y-b0.y,b0.x-a0.x),3),min(12,max(1,int(capacity)//2)) if capacity.isdigit() else 3]);
        if t.get('highway')=='street_lamp' and not any(math.dist(q,v)<.22 for v in lamps):data['lamps'].append(q+[0,0,1,1])
    for f in jsonfile(a.entries)['features']:entrances.append(local(f))
    tree=STRtree(footprints); e_index=STRtree(entrances);occupied=unary_union(footprints).union(Polygon(data['works'])); freeWalk=unary_union(walklines).difference(occupied.buffer(.5)).intersection(REGION.buffer(-1)); free=list(get_parts(freeWalk));nearWalk=STRtree(free)
    for b,p in zip(buildings,footprints):
        if not b['name']:continue
        if not b.get('doors') and b.get('inventory'):
            pts=[entrances[j] for j in e_index.query(p.boundary.buffer(1.4)) if entrances[j].distance(p.boundary)<1.4];b['doors']=coords([nearest_points(q,p.boundary)[1].coords[0] for q in pts]);
        stops=[Point(v) for v in b.get('doors',[])+b.get('approachDoors',[])] or [p.boundary]
        candidates=[]
        for stop in stops:
            ln=free[nearWalk.nearest(stop)];on,at=nearest_points(ln,stop);candidates.append((on.distance(at),on,at));
        _,on,at=min(candidates,key=lambda c:c[0]);b['visit']=coords([on.coords[0],at.coords[0]]);b['pin']=coords([p.representative_point().coords[0]])[0]
    detailed=box(-645,-314,535,290)
    for f in jsonfile(a.trees)['features']:
        p=local(f);s=(f['properties']['SPP_com'] or '').lower();q=coords([p.coords[0]])[0];
        if detailed.covers(p) or not REGION.contains(p) or not s or any(i in s for i in ('vacant','stump','empty','planting site')) or (f['properties']['COND'] or '').lower() in ('removed','dead') or tuple(q) in trees or occupied.contains(p):continue
        k=4 if any(i in s for i in ('pine','fir,','spruce','arborvitae','juniper','cypress')) else 1 if any(i in s for i in ('dogwood','redbud','plum','crabapple','magnolia')) else 0; data['trees'].append(q+[k]);trees.add(tuple(q))
    garages=[]
    for g,t in general:
        if 'underground' not in t['NAME'].lower():continue
        gates=[p for p in parkpoints if g.distance(Point(p))<4];shell=rings(g.simplify(.18)); access=[]
        for q in gates:
            # Some parking portals lie in an above-ground footprint. Place its surface interaction on a clear approach.
            pt=Point(q); d=pt if occupied.distance(pt)>.55 else nearest_points(free[nearWalk.nearest(pt)],pt)[0];access.append(dict(surface=coords([d.coords[0]])[0],door=q))
        if access:garages.append(dict(name=t['NAME'],**shell,access=access))
    reconcile_buildings(buildings, general, [LineString(q) for _,t,q in ways if len(q)>1 and
                         t.get('highway') in roads and t.get('area')!='yes' and not t.get('tunnel')])
    tree_forms(data['trees'],jsonfile(a.trees))
    data.update(garages=garages,benches=benches+benchways,racks=racks,tables=tables,seating=seating,sports=tracks)
    data['sources']['campusCounts']=dict(Counter(b['district'] for b in buildings if b.get('inventory')));write(data,a.output);write(protections,a.protect)
    print(len(buildings),'buildings;',data['sources']['campusCounts'],len(paths),'paths;',len(data['benches']),'seats;',[(g['name'],g['access']) for g in garages],flush=True)

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    for k in ('core','osm','zones','registry','entries','trees','output','protect'):cli.add_argument(k,type=Path)
    main(cli.parse_args())
