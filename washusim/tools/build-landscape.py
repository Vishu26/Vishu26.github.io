"""Build the outdoor recreation and fixture inventory from the campus OSM and zone extracts.

python tools/build-landscape.py campus.osm campus-zones.geojson
Run after build-ground.py. Requires Shapely 2 and Pillow. Coordinates are campus
metres, east and south positive.
"""
import argparse
import json
import math
import random
from pathlib import Path
import xml.etree.ElementTree as ET

from shapely.affinity import affine_transform
from shapely import prepare
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box, shape
from shapely.ops import nearest_points, substring, unary_union
from shapely.strtree import STRtree
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / 'assets'
X, Z = 86940.646, 111196


def mallinckrodt_sites(ways, coords):
    def points(way_id):
        pts = coords(ways[str(way_id)])
        return [[round(x, 2), round(z, 2)] for x, z in (pts[:-1] if pts[0] == pts[-1] else pts)]

    return {
        'shelter': points(1379108810),
        'court': points(914012797),
        'aisles': [points(i) for i in range(914012804, 914012808)],
        'planters': [points(i) for i in range(914012798, 914012804)],
    }

def olin_walls(ways, coords):
    # Keep the individual breaks into the bicycle court on the library's south side.
    return [dict(kind='retaining' if way==696812071 else 'brick',
                 p=[[round(x,2),round(z,2)] for x,z in coords(ways[str(way)])])
            for way in [696812071,*range(696812080,696812087)]]


def street_sites(osm, campus):
    extent=box(*campus['bounds'])
    walls=unary_union([Polygon(b['p'],b.get('holes',[])).buffer(0) for b in campus['buildings']])
    walks=unary_union([LineString(p) for k,_,p,area in campus['paths'] if k!='road' and not area])
    roads=unary_union([LineString(p) for k,_,p,area in campus['paths'] if k=='road' and not area])
    positions={n.get('id'):((float(n.get('lon'))+90.306)*X,(38.648-float(n.get('lat')))*Z) for n in osm.findall('node')}
    named_paths=[]
    for way in osm.findall('way'):
        t={tag.get('k'):tag.get('v') for tag in way.findall('tag')}
        if t.get('highway') and t.get('name'):
            pts=[positions[n.get('ref')] for n in way.findall('nd') if n.get('ref') in positions]
            if len(pts)>1:named_paths.append((LineString(pts),t['name']))
    result=[]
    for node in osm.findall('node'):
        tags={t.get('k'):t.get('v') for t in node.findall('tag')}
        kind=tags.get('amenity','')
        if tags.get('information')=='map':kind='directory'
        if tags.get('highway')=='bus_stop' and tags.get('network')=='MetroBus':kind='bus_stop'
        if kind not in ('directory','bus_stop','post_box','library_dropoff','public_bookcase'):continue
        p=Point((float(node.get('lon'))+90.306)*X,(38.648-float(node.get('lat')))*Z)
        if not extent.covers(p) or walls.covers(p) or tags.get('indoor')=='yes':continue
        # These boards and stop 2639 are part of the separately modeled station entrance.
        if tags.get('ref')=='2639' or kind=='directory' and any(p.distance(Point(q))<1 for q in ((435.90,-117.27),(435,-59.85))):continue
        toward=nearest_points(p,roads if kind=='bus_stop' else walks)[1]
        if p.distance(toward)<.12:
            # At a path vertex, face along the approaching walk.
            line=next((LineString(path) for k,_,path,area in campus['paths']
                       if k!='road' and not area and LineString(path).distance(p)<.13),None)
            if line is not None:
                along=line.project(p);toward=line.interpolate(along+2 if along<line.length/2 else max(0,along-2))
        site=dict(kind=kind,p=[round(p.x,2),round(p.y,2)],yaw=round(math.atan2(toward.x-p.x,toward.y-p.y),4))
        if kind=='bus_stop':site.update(ref=tags['ref'],name=tags['name'])
        if kind=='directory':
            site['name']=min(named_paths,key=lambda item:item[0].distance(p))[1]
        result.append(site)
    return result


def parked_bicycles(campus,canopies):
    # These are illustrative parked bicycles at mapped hoops. Preserve a continuous
    # walking lane, the approach to each entrance, and the central aisle of each shelter.
    avoid=[Polygon(b['p'],b.get('holes',[])).buffer(.30) for b in campus['buildings']]
    avoid += [Point(p).buffer(1.75) for b in campus['buildings'] for p in b.get('doors',[])+b.get('approachDoors',[])]
    avoid += [LineString(p).buffer(w/2+.2 if k=='road' else min(.84,w*.30))
              for k,w,p,area in campus['paths'] if not area]
    avoid += [Point(v[:2]).buffer(.53) for v in campus['lamps']+campus['trees']]
    avoid += [Point([x,z]).buffer(.90) for _,x,z,*_ in canopies]
    if campus['works']:avoid.append(Polygon(campus['works']))
    index=STRtree(avoid);extent=box(*campus['bounds']);bikes=[];occupied=[]
    for x,z,yaw,n in campus['racks']:
        rng=random.Random(f'{x},{z}');density=rng.uniform(.15,.52)
        order=list(range(n));rng.shuffle(order)
        for hoop in order[:min(6,round(n*density))]:
            u=(hoop-(n-1)/2)*1.04
            angle=yaw+rng.choice([0,math.pi])+rng.uniform(-.045,.045)
            c,s=math.cos(angle),math.sin(angle);v=rng.uniform(-.10,.10)
            px=x+math.cos(yaw)*u+c*.135+s*v;pz=z-math.sin(yaw)*u-s*.135+c*v
            body=LineString([(px-.84*s,pz-.84*c),(px+.88*s,pz+.88*c)]).buffer(.24,cap_style='flat')
            if not extent.covers(body) or len(index.query(body,predicate='intersects')) or any(body.intersects(b) for b in occupied):continue
            bikes.append([round(px,3),round(pz,3),round(angle,4),rng.randrange(6)])
            occupied.append(body)
    return bikes


def build(osm, zones, campus):
    extent = box(*campus['bounds'])
    nodes = {n.get('id'): ((float(n.get('lon')) + 90.306) * X, (38.648 - float(n.get('lat'))) * Z)
             for n in osm.findall('node')}
    ways = {w.get('id'): w for w in osm.findall('way')}
    def tags(el):
        return {t.get('k'): t.get('v') for t in el.findall('tag')}
    def coords(el):
        return [nodes[n.get('ref')] for n in el.findall('nd') if n.get('ref') in nodes]
    def rounded(p):
        return [round(a, 2) for a in p]
    def ring(p):
        return [rounded(q) for q in list(p.coords)[:-1]]
    def faces(p):
        return {'p': ring(p.exterior), **({'holes': [ring(h) for h in p.interiors]} if p.interiors else {})}
    obstacles = unary_union([Polygon(b['p'], b.get('holes', [])).buffer(0) for b in campus['buildings']])
    walks = unary_union([LineString(p) for k, _, p, area in campus['paths'] if k != 'road' and not area]).difference(obstacles.buffer(.55))
    areas, fixtures, roofs = [], [], []
    def add(kind, p, name=None, approach=None, **details):
        a = dict(kind=kind, **faces(p), **details)
        if name:
            pin = p.representative_point()
            # Start on a mapped public walk beside the feature, facing into it.
            start = nearest_points(walks, Point(approach) if approach else p.boundary)[0]
            a.update(name=name, pin=rounded(pin.coords[0]), pos=rounded(start.coords[0]))
        areas.append(a)
        return a
    # Rectangles and home plates digitised against the georeferenced World Imagery
    # export. The dark infield arc at Kelly surrounds a green turf square.
    add('field',Polygon([(-820.5,97.3),(-708.2,110.8),(-717.9,204.4),(-831.2,190.6)]),
        'Intramural Recreation Fields',(-709,120))
    for rel in osm.findall('relation'):
        t = tags(rel)
        if t.get('name') not in ('Bushyhead Track','The Swamp'):
            continue
        outer, holes = [], []
        for member in rel.findall('member'):
            (holes if member.get('role') == 'inner' else outer).append(coords(ways[member.get('ref')]))
        assert len(outer) == 1
        track = t['name'] == 'Bushyhead Track'
        add('track' if track else 'lawn', Polygon(outer[0], holes), t['name'],
            (-737,47) if track else (-720,386), **({'lanes':int(t['lanes'])} if track else {}))
    sports = {'baseball':('Kelly Baseball Field',(-690,220)), 'softball':('WashU Softball Field',(-820,201)),
              'american_football;soccer':('Francis Olympic Field',(-625,61))}
    tennis = []
    plantings, fences = [], []
    bedmask=Image.open(ASSETS/'ground-detail.png')
    x0,z0,w,h=campus['cover']
    gates=unary_union([Point(nodes[n.get('id')]).buffer(1.35) for n in osm.findall('node')
                       if tags(n).get('barrier') in ('gate','entrance','lift_gate')])
    for way in ways.values():
        t = tags(way); pts = coords(way)
        # Exclude the entry gaps where the mapped paths meet the enclosure.
        if t.get('name')=='Tao Tennis Center' and t.get('barrier')=='fence':
            boundary=LineString(pts)
            fence=boundary.difference(walks.intersection(boundary.envelope.buffer(4)).buffer(1.45).union(gates))
            for line in getattr(fence,'geoms',[fence]):
                if line.length>1:
                    fences.append(dict(line=[rounded(q) for q in line.coords],height=3.05))
        if len(pts)<4 or pts[0]!=pts[-1] or not extent.covers(Point(pts[0])):
            continue
        k, sport = t.get('leisure'), t.get('sport')
        if t.get('landuse')=='flowerbed' or t.get('natural')=='scrub':
            bed=Polygon(pts).buffer(-.44)
            if not bed.is_empty and bed.area>1:
                rand=random.Random(int(way.get('id')));l,n,r,s=bed.bounds
                separation=max(math.sqrt(bed.area/28),1.65 if t.get('landuse')=='flowerbed' else 2.1)
                for row in range(math.ceil((s-n)/separation)):
                    for col in range(math.ceil((r-l)/separation)):
                        x=l+(col+rand.uniform(.18,.82))*separation
                        z=n+(row+rand.uniform(.18,.82))*separation
                        if not bed.covers(Point(x,z)) or not extent.covers(Point(x,z)):continue
                        pixel=(int((x-x0)*bedmask.width/w),int((z-z0)*bedmask.height/h))
                        if bedmask.getpixel(pixel)[1]>167:
                            plantings.append([*rounded([x,z]),round(rand.uniform(.58,1.0),2)])
        if k=='pitch':
            p=Polygon(pts); name, approach=sports.get(sport,(None,None))
            if sport in ('basketball','volleyball') and p.centroid.x < -500:
                name, approach=('South 40 Basketball Court',(-790,418)) if sport=='basketball' else ('South 40 Sand Volleyball Court',(-687,451))
            details = {}
            if sport in ('baseball','softball'):
                details['home'] = [-687.8,203.4] if sport=='baseball' else [-821.1,186.6]
                details['bearing'] = .224 if sport=='baseball' else .125
                # The rear fence follows the padded edge behind home plate.
                # Join two circuits so a section can straddle the way's first node.
                boundary=LineString(pts);d=boundary.project(Point(details['home']))
                circuit=LineString(pts[:-1]+pts[:-1]+pts)
                rear=substring(circuit,d+boundary.length-11,d+boundary.length+11)
                fences.append(dict(line=[rounded(q) for q in rear.simplify(.25).coords],height=5.4))
            a=add(sport,p,name,approach,**details)
            if sport=='tennis': tennis.append(p)
        elif k=='track' and t.get('area')=='yes':
            add('runway',Polygon(pts))
        elif k=='garden' and t.get('name') in ('Elizabeth Danforth Butterfly Garden','Burning Kumquat'):
            add('garden',Polygon(pts),t['name'])
    if tennis:
        boundary=Polygon(coords(next(w for w in ways.values() if tags(w).get('name')=='Tao Tennis Center' and tags(w).get('barrier')=='fence')))
        add('tennis apron',boundary,'Tao Tennis Center',(-645,-116))
    # The nearest mapped public walk for the diamonds is behind Shepley Garage.
    # Use a clear field-side view for travel, and the grandstand at Francis.
    arrivals={'field':[-717.3,111.5],'track':[-712.4,46.9],
              'american_football;soccer':[-684.8,66.2], 'tennis apron':[-690.3,-161.7]}
    for a in areas:
        if a['kind'] in arrivals:a['pos']=arrivals[a['kind']]
        if 'home' in a:
            x,z=a['home']; a['pos']=rounded((x+1.3,z+1.8))
    # A tactile warning strip belongs at the curb end of a crossing. A node
    # tagged on the roadway centerline only describes the whole crossing.
    crossing_ends = {}
    for way in ways.values():
        t = tags(way)
        if 'crossing' not in (t.get('footway'), t.get('cycleway')):
            continue
        refs = [v.get('ref') for v in way.findall('nd') if v.get('ref') in nodes]
        if len(refs) < 2:
            continue
        for end, other in ((refs[0], refs[1]), (refs[-1], refs[-2])):
            x,z = nodes[end]; ex,ez = nodes[other]; length = math.hypot(ex-x,ez-z)
            if length > .05:
                crossing_ends[end] = ((ex-x)/length, (ez-z)/length)
    tactile = []
    clocktower = None
    for n in osm.findall('node'):
        t, pt = tags(n), Point(nodes[n.get('id')]); kind = t.get('amenity')
        if not extent.covers(pt) or t.get('indoor')=='yes' or t.get('location')=='underground':
            continue
        if n.get('id')=='8481914074' and t.get('tower:type')=='clock':
            start = nearest_points(walks, Point(pt.x+8.2,pt.y+10.2))[0]
            clocktower = dict(pin=rounded(pt.coords[0]), pos=rounded(start.coords[0]))
        if t.get('tactile_paving')=='yes' and t.get('barrier')=='kerb' and n.get('id') in crossing_ends:
            dx,dz = crossing_ends[n.get('id')]
            tactile.append([*rounded((pt.x-.34*dx,pt.y-.34*dz)),round(math.atan2(dx,dz),5)])
        if t.get('barrier')=='bollard':
            kind = 'folding_bollard' if t.get('bollard')=='foldable' else 'bollard'
        elif t.get('emergency') in ('phone','fire_hydrant'):
            kind = 'blue_light_phone' if t['emergency']=='phone' else t['emergency']
        if kind in ('waste_basket','recycling','drinking_water','bicycle_repair_station','bbq',
                    'folding_bollard','bollard','blue_light_phone','fire_hydrant') and not obstacles.covers(pt):
            fixtures.append([kind,*rounded(pt.coords[0])])
    terrace = None
    if '915231401' in ways and '915231413' in ways:
        outline = coords(ways['915231401'])[:-1]
        refs = [nd.get('ref') for nd in ways['915231401'].findall('nd')][:-1]
        # The curved storefront faces the clock. The surveyed flat surface
        # above it is 171.7 m NAVD88, reached by the stairs at its east end.
        first,last = (refs.index(i) for i in ('8501572459','8481914079'))
        front = (outline+outline)[first:first+(last-first)%len(outline)+1]
        terrace = dict(p=[rounded(q) for q in outline],front=[rounded(q) for q in front],
                       level=16.7,stair=[rounded(q) for q in coords(ways['915231413'])])
    for f in zones['features']:
        kind=f['properties']['FC_NAME']
        if kind not in ('Covered_Bike_Rack','Shelter'): continue
        p=affine_transform(shape(f['geometry']),[X,0,0,-Z,90.306*X,38.648*Z]); rect=p.minimum_rotated_rectangle
        if not extent.covers(p): continue
        edges=list(zip(rect.exterior.coords,list(rect.exterior.coords)[1:]))
        a,b=max(edges,key=lambda edge:math.dist(*edge)); length=math.dist(a,b)
        roofs.append([kind,*rounded(rect.centroid.coords[0]),round(math.atan2(a[1]-b[1],b[0]-a[0]),5),round(length,2),round(rect.area/length,2)])
    # Fill the western walking routes outside the original light inventory.
    # Set the pole just beyond the pavement edge. Avoid courts, trunks and walls.
    lamps=[]
    existing=[p[:2] for p in campus['lamps']]
    western=box(-910,-205,-477,543)
    forbidden=obstacles.buffer(1.35).union(unary_union([Polygon(a['p'],a.get('holes',[])) for a in areas
        if a['kind'] not in ('lawn','garden')]).buffer(.6))
    trees=MultiPoint([p[:2] for p in campus['trees']]).buffer(1.2,quad_segs=3)
    prepare(trees);prepare(forbidden)
    cover=Image.open(ASSETS/'ground-cover.png')
    def paved(x,z):
        uv=(int((x-x0)*cover.width/w),int((z-z0)*cover.height/h))
        return max(*cover.getpixel(uv),bedmask.getpixel(uv)[0])>117
    for n in osm.findall('node'):
        q=nodes[n.get('id')]
        if tags(n).get('highway')=='street_lamp' and extent.covers(Point(q)) and all(math.dist(q,p)>2 for p in existing):
            lamps.append([*rounded(q),0,0,1,1]);existing.append(q)
    pedestrian_drives=[LineString(coords(w)) for w in ways.values() if tags(w).get('highway')=='service' and tags(w).get('foot')=='designated' and len(coords(w))>1]
    paths=sorted([*pedestrian_drives,*(LineString(p) for kind,_,p,area in campus['paths'] if kind!='road' and not area)],key=lambda l:-l.length)
    for path in paths:
        if path.length<13 or not western.intersects(path): continue
        count=max(1,int(path.length/23))
        for i in range(count):
            d=path.length*(i+.5)/count;p=path.interpolate(d);nx,nz=path.interpolate(d+.2).coords[0]
            dx,dz=nx-p.x,nz-p.y;length=math.hypot(dx,dz)
            if length<.01 or not western.covers(p) or not paved(p.x,p.y):continue
            placed=False
            for side in (1,-1):
                for step in range(1,18):
                    off=side*(step*.5);x=p.x-dz/length*off;z=p.y+dx/length*off
                    if paved(x,z):continue
                    if any((x-a)**2+(z-b)**2<21**2 for a,b in existing):break
                    if forbidden.covers(Point(x,z)) or trees.covers(Point(x,z)):break
                    q=rounded((x,z));lamps.append([*q,0,0,1,0]);existing.append(q);placed=True;break
                if placed:break
    return dict(areas=areas,fixtures=fixtures,streetSites=street_sites(osm,campus),bicycles=parked_bicycles(campus,roofs),canopies=roofs,plantings=plantings,fences=fences,
                lamps=lamps,tactile=tactile,clocktower=clocktower,terrace=terrace,
                mallinckrodt=mallinckrodt_sites(ways,coords),olinWalls=olin_walls(ways,coords))


if __name__ == '__main__':
    cli=argparse.ArgumentParser(description=__doc__); cli.add_argument('osm'); cli.add_argument('zones',type=Path); args=cli.parse_args()
    data=build(ET.parse(args.osm).getroot(),json.loads(args.zones.read_text()),json.loads((ASSETS/'campus.json').read_text()))
    (ASSETS/'landscape.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
