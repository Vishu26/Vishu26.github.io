"""Fit WashU Entry points and OSM exterior door tags to the current campus footprints.

Usage: python fit-entrances.py campus.json Entry.geojson campus.osm output.json [Sidewalks.geojson]
Uses the public Entry layer in EPSG:4326 and the same OSM extract as expand-campus.py.
"""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from shapely import get_parts
from shapely.affinity import affine_transform
from shapely.geometry import Point, Polygon, LineString, shape
from shapely.ops import nearest_points, unary_union
from shapely.strtree import STRtree


def point(lon, lat):
    return Point((float(lon) + 90.306) * 86940.646, (38.648 - float(lat)) * 111196)


def words(s):
    return ' '.join(re.findall(r'[a-z0-9]+', s.lower()))


# Earlier names used by the university's accessible-entrance inventory.
ALIASES = {'south 40 house': ['zetcher house i', 'zetcher house ii'],
           'south 40 house ii': ['zetcher house ii'], 'dunker': ['duncker hall'],
           'malinckrodt student center': ['mallinckrodt student center'],
           'charles knight center': ['charles f knight center'], 'thomas eliot house': ['eliot house'],
           'thomas eliot house b': ['eliot b house'], 'monsanto': ['bayer laboratory'],
           'lab science building': ['wrighton hall'], 'power house': ['power plant hilltop'],
           'brookings south': ['brookings hall'], 'brookings north': ['brookings hall'],
           'whitemore house': ['whittemore house']}


def same_site(location, b):
    name = words(location or '')
    candidates = [words(b[k]) for k in ('name', 'officialName') if b.get(k)]
    accepted = ALIASES.get(name, [name])
    return any(a and f' {a} ' in f' {c} ' for a in accepted for c in candidates)


def sidewalk_ends(polygon,paved):
    """Where a narrow surveyed walk meets a wall, measure its center at the jamb."""
    ring=polygon.exterior
    sign=1 if ring.is_ccw else -1
    for a,b in zip(ring.coords, list(ring.coords)[1:]):
        dx,dz=b[0]-a[0],b[1]-a[1]; length=math.hypot(dx,dz)
        if length<1.5: continue
        ux,uz=dx/length,dz/length
        def pt(u,v):
            return Point(a[0]+u*ux+v*uz*sign,a[1]+u*uz-v*ux*sign)
        line=LineString([pt(-5,.35),pt(length+5,.35)])
        for strip in get_parts(paved.intersection(line)):
            if strip.geom_type!='LineString' or not 1.03<strip.length<4.4: continue
            mid=line.project(strip.interpolate(.5,normalized=True))-5
            if not .55<mid<length-.55: continue
            if (all(paved.covers(pt(mid,v)) for v in (.13,.85,1.45,2.0))
                and all(not paved.covers(pt(mid+side*(strip.length/2+.60),1.4)) for side in (-1,1))):
                yield pt(mid,0)


def main(campus, entries, osm, output, sidewalks=None):
    data = json.loads(campus.read_text())
    buildings = data['buildings']
    polygons = [Polygon(b['p'], b.get('holes', [])).buffer(0) for b in buildings]
    walls = [p.boundary for p in polygons]
    index = STRtree(walls)
    added_to_empty = set()

    def record(i, q, info, merge):
        b = buildings[i]
        doors = b.setdefault('doors', [])
        at = nearest_points(walls[i], q)[0]
        gap, k = min(((Point(p).distance(at), k) for k, p in enumerate(doors)), default=(100, 0))
        if gap > merge:
            if not doors and not b.get('approachDoors'):
                added_to_empty.add(i)
            k = len(doors)
            doors.append([round(at.x, 2), round(at.y, 2)])
        if info:
            b.setdefault('entryDetails', {}).setdefault(str(k), {}).update(info)

    for f in json.loads(entries.read_text())['features']:
        q = point(*f['geometry']['coordinates'][:2]); tags = f['properties']
        possible = [(walls[i].distance(q), int(i)) for i in index.query(q.buffer(7))
                    if same_site(tags['LOCATION'], buildings[i]) and walls[i].distance(q) <= 7]
        if possible:
            _, i = min(possible)
            info = {'survey': tags['OBJECTID']}
            if tags.get('RAMPS') == 'Yes': info['ramp'] = True
            record(i, q, info, 1.05)

    for n in ET.parse(osm).getroot().findall('node'):
        tags = {t.get('k'): t.get('v') for t in n.findall('tag')}
        if 'entrance' not in tags or tags.get('indoor') == 'yes' or 'railway' in tags:
            continue
        q = point(n.get('lon'), n.get('lat'))
        i = int(index.nearest(q))
        if walls[i].distance(q) > 1.45: continue
        info = {'kind': tags['entrance']} if tags['entrance'] != 'yes' else {}
        if tags.get('automatic_door') == 'button': info['button'] = True
        if tags.get('door:wings') in ('1', '2'): info['leaves'] = int(tags['door:wings'])
        record(i, q, info, .95)

    # At unnamed doorways use a mapped approach only when a footway terminates
    # against a wall and its final segment points into the footprint.
    if sidewalks:
        paving=[affine_transform(shape(f['geometry']),[86940.646,0,0,-111196,90.306*86940.646,38.648*111196]).buffer(0)
                for f in json.loads(sidewalks.read_text())['features'] if f.get('geometry')]
        paving_index=STRtree(paving)
    for i,b in enumerate(buildings):
        if b.get('doors') or b.get('approachDoors') or b.get('district') not in ('Danforth','South 40'): continue
        if b['name']=='McMillan Hall Addition' or re.search('Plant|Garage|Pavill?ion|Shed', b['name'], re.I): continue
        for kind, _, path, area in data['paths']:
            if area or kind == 'road' or len(path)<2: continue
            for a,e in [(path[1],path[0]),(path[-2],path[-1])]:
                q=Point(e)
                if walls[i].distance(q)>1.25 or polygons[i].covers(Point(a)): continue
                dx,dz=e[0]-a[0],e[1]-a[1]; length=math.hypot(dx,dz)
                if length<.60: continue
                at=nearest_points(walls[i],q)[0]
                # Crossing a half-meter inset eliminates tangents and corners.
                if polygons[i].buffer(-.45).covers(Point(at.x+.68*dx/length,at.y+.68*dz/length)):
                    record(i,at,{'approach':True},1.2)
        if sidewalks and not b.get('doors') and polygons[i].geom_type=='Polygon':
            paved=unary_union([paving[k] for k in paving_index.query(polygons[i].buffer(3))])
            for q in sidewalk_ends(polygons[i],paved): record(i,q,{'approach':True},1.2)

    # Sever's five south steps ascend toward the door. The 2 m DEM smooths
    # the top into the building. Lidar returns put the foot at 11.4 m and
    # resolve the rising lower steps. Model the five risers at 14 cm.
    sever=next((b for b in buildings if b['name']=='Sever Hall'),None)
    if sever:
        for flight in data['stairs']:
            if Point(flight[1]).distance(Point(-34.20,-77.09))<.22:
                flight[4:6]=[11.40,round(11.40+flight[3]*.14,2)]
                sever['entryLevel']=flight[5]

    if added_to_empty:
        # Directory arrivals stay on a footway outside buildings and fenced works.
        occupied = unary_union([*polygons, Polygon(data['works'])]).buffer(.52)
        walks = unary_union([LineString(p) for kind, _, p, area in data['paths'] if kind != 'road' and not area]).difference(occupied)
        for i in added_to_empty:
            b = buildings[i]
            if not b.get('visit'): continue
            door, approach = nearest_points(unary_union([Point(q) for q in b['doors']]), walks)
            b['visit'] = [[round(p.x, 2), round(p.y, 2)] for p in [approach, door]]
    # WashU identifies the connection to the earth-sheltered addition inside
    # McMillan's stair/elevator tower. The western lawn is level with its roof.
    parent=next((b for b in buildings if b['name']=='McMillan Hall'),None)
    annex=next((b for b in buildings if b['name']=='McMillan Hall Addition'),None)
    if parent and annex and not annex.get('doors'):
        annex.pop('approachDoors',None)
        annex['visit']=parent['visit'];annex['arrivalVia']=parent['name']
    output.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False))


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
