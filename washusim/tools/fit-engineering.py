"""Rebuild the Skinker-facing roofs from the aerial ridges and the Green Hall street elevation.

Run after fit-roofs.py: python tools/fit-engineering.py assets/campus.json
"""
import json
import math
import sys
from pathlib import Path

from shapely import set_precision
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

OX, OZ = 400.97, -95.43
C, S = math.cos(.124), math.sin(.124)


def polygons(shape):
    if shape.geom_type == 'Polygon':
        if shape.area > .00001:
            yield shape
    elif hasattr(shape, 'geoms'):
        for child in shape.geoms:
            yield from polygons(child)


def ring(r):
    return [[round(x, 4), round(z, 4)] for x, z in r.coords[:-1]]


def record(shape):
    result = {'p': ring(shape.exterior)}
    if shape.interiors:
        result['holes'] = [ring(r) for r in shape.interiors]
    return result


def roof_records(shape, plane):
    # Snapping individual vertices independently can fold a narrow hip back
    # over itself. Resolve topology on the same grid used in the saved survey.
    for region in polygons(set_precision(shape.buffer(0), .0001)):
        yield dict(**record(region), plane=plane)


def site(u, v):
    return [round(OX+C*u-S*v,4), round(OZ+S*u+C*v,4)]


def above(shape, a, b):
    """Part of the polygon where roof plane a is above plane b."""
    dx, dz, k = (i-j for i, j in zip(a, b))
    n = math.hypot(dx, dz)
    if n < .000001:
        return shape if k >= 0 else Polygon()
    u, v = dx/n, dz/n
    x, z = -k*u/n, -k*v/n
    # All footprints in this local frame lie within 100 metres of the origin.
    if abs(k/n) > 200:
        return shape if k > 0 else Polygon()
    clip = Polygon([(x+v*t+u*h, z-u*t+v*h) for t,h in [(-400,0),(400,0),(400,500),(-400,500)]])
    return shape.intersection(clip)


def roof(b):
    shape = affine_transform(Polygon(b['p']), [C,S,-S,C,-C*OX-S*OZ,S*OX-C*OZ])
    green = b['name'] == 'Green Hall'
    deck = 12.57 if green else 11.7
    faces = [(shape,(0,0,deck))]

    def volume(bounds, planes):
        # The lower envelope makes the individual hips and capped ridges. Keep
        # the upper envelope at intersections with a cross gable or another wing.
        nonlocal faces
        mask = shape.intersection(box(*bounds))
        for i, p in enumerate(planes):
            region = mask
            for j, q in enumerate(planes):
                if i != j:
                    region = above(region, q, p)
            if region.is_empty:
                continue
            next_faces = []
            for old, q in faces:
                raised = above(old.intersection(region), p, q)
                next_faces.extend((r,q) for r in polygons(old.difference(raised)))
                next_faces.extend((r,p) for r in polygons(raised))
            faces = next_faces

    def hip(l,r,n,s,eave,peak,pitch):
        volume((l-2,n-2,r+2,s+2),[(pitch,0,eave-l*pitch),(-pitch,0,eave+r*pitch),
               (0,pitch,eave-n*pitch),(0,-pitch,eave+s*pitch),(0,0,peak)])

    def gable(bounds, axis, center, peak, pitch):
        p=(pitch,0) if axis=='x' else (0,pitch)
        volume(bounds,[(*p,peak-center*pitch),(-p[0],-p[1],peak+center*pitch)])

    if green:
        hip(-33.5,-5.55,-26.6,3.7,12.9,17.63,1.04)
        hip(-3.5,18.3,3.9,34.8,12.9,17.63,1.04)
        for v in [-20.2,-5.6]:
            gable((-12,v-4.9,-2,v+4.9),'z',v,17.82,1.12)
        gable((4,-1,19.9,12),'x',11.9,18.0,1.08)
        gable((12,17,21,29),'z',23,17.7,1.10)
        gable((-29,-29,-19,-18),'x',-24,17.55,1.16)
    else:
        hip(-2.9,18.1,39.1,76.8,12.4,17.20,1.04)
        hip(-26.1,10.5,66.25,92.6,12.4,17.20,1.04)
        hip(-3.1,12.7,34.95,42.0,11.8,15.2,1.0)
        for v in [45.5,60.5,69.8]:
            gable((11,v-4.7,20.5,v+4.7),'z',v,16.95,1.1)
        for u in [-20,-8]:
            gable((u-4.5,85,u+4.5,96),'x',u,16.85,1.1)
        # The garden elevations around the glass L terminate in a level metal fascia.
        garden=shape.intersection(box(-26.5,65.95,-1.6,73.6).union(box(-4,47.75,2.2,69)))
        faces=[(r,plane) for region,plane in faces for r in polygons(region.difference(garden))]
        faces.extend((r,(0,0,deck)) for r in polygons(garden))

    groups = {}
    for region, plane in faces:
        groups.setdefault(plane,[]).append(region)
    facets = []
    for (a,bz,k), regions in groups.items():
        dx,dz = a*C-bz*S, a*S+bz*C
        plane = [round(dx,7),round(dz,7),round(k-dx*OX-dz*OZ,5)]
        for region in polygons(unary_union(regions)):
            world = affine_transform(region,[C,-S,S,C,OX,OZ])
            facets.extend(roof_records(world, plane))
    b.update(facets=facets, eave=deck, roofRise=round((18.0 if green else 17.2)-deck,2),
             roofSource='Skinker aerial and street elevations')
    footprint = Polygon(b['p'])
    if green:
        axis = LineString([(408.88,-101.48),(382.16,-81.03)])
        portal = axis.buffer(2.20,cap_style=2)
        arch = footprint.intersection(portal)
        passages = [dict(**record(g),kind='greenArch') for g in polygons(arch)]
        cut = portal
        center = footprint.intersection(axis).interpolate(.5, normalized=True)
        a, z = axis.coords
        dx, dz = (z[0]-a[0])/axis.length, (z[1]-a[1])/axis.length
        def arch_point(along, left):
            return [round(center.x+dx*along+dz*left,4), round(center.y+dz*along-dx*left,4)]
        b['entryBays'] = []
        for side, sign in [('left',1),('right',-1)]:
            half, depth, ceiling = 1.55, 1.80, 1.51
            mouth, inner = 2.20*sign, (2.20+depth)*sign
            # Overlap the cuts slightly so rounding the footprint cannot seal a doorway.
            lobby = Polygon([arch_point(u,v) for u,v in [
                (-half,mouth-.01*sign),(half,mouth-.01*sign),(half,inner),(-half,inner)]])
            cut = cut.union(lobby)
            passages.append(dict(**record(lobby),kind='archVestibule',ceiling=ceiling))
            b['entryBays'].append(dict(side=side,mouth=arch_point(0,mouth),inner=arch_point(0,inner),
                                       half=half,depth=depth,door=1.86,ceiling=ceiling))
        b['passages'] = passages
        b['lower'] = [record(g) for g in polygons(footprint.difference(cut.buffer(.0002)))]
        b['passageCeiling'] = 2.55
    else:
        for key in ['passages','lower','passageCeiling']:
            b.pop(key,None)
    # The garden-facing curtain wall has one entrance, at the right as seen from the path.
    # Preserve the other elevations' entrances and their inventory references.
    retained = [(i,p) for i,p in enumerate(b['doors']) if green or math.dist(p,(382.74,-30.94))>.8]
    details = b.get('entryDetails', {})
    b['doors'] = [p for _,p in retained]
    b['entryDetails'] = {str(j):details[str(i)] for j,(i,_) in enumerate(retained) if str(i) in details}
    if not green:
        garden_door = min(b['doors'], key=lambda p: math.dist(p,(371.02,-32.42)))
        b['visit'] = [site(-21.93,62.7),garden_door]
        b['arrivalVia'] = 'Garden entrance'
    b.pop('courtEntry',None)
    b.pop('approachDoors',None)


def jubel(b):
    # The two WashU features 208/210 locate the same park-facing public entrance.
    # The west door sits in the small recess north of the polygonal stair tower.
    ox,oz=216.67,-49.33
    def world(u,v):return [round(ox+C*u-S*v,4),round(oz+S*u+C*v,4)]
    def transform(poly):return affine_transform(poly,[C,-S,S,C,ox,oz])
    footprint=Polygon(b['p'])
    local=affine_transform(footprint,[C,S,-S,C,-C*ox-S*oz,S*ox-C*oz])
    tower=local.intersection(box(-8.1,-8.5,0.015,1.07))
    wing=local.intersection(box(-11.5,-37,9.29,.03)).difference(tower)
    regions=[(tower,(0,0,15.48))]
    def roof_wing(shape,limits,deck):
        left,top,right,bottom=limits;pitch=.61;eave=11.62
        planes=[(pitch,0,eave-pitch*left),(-pitch,0,eave+pitch*right),
                (0,pitch,eave-pitch*top),(0,-pitch,eave+pitch*bottom),(0,0,deck)]
        for plane in planes:
            zone=shape
            for other in planes:
                if other!=plane:zone=above(zone,other,plane)
            regions.append((zone,plane))
    roof_wing(wing,[-9.4,-36.3,10.8,.1],14.18)
    roof_wing(local.difference(wing.union(tower)),[9.3,-19.62,54.0,7.76],14.55)
    b['facets']=[]
    for region,(ax,az,k) in regions:
        dx,dz=ax*C-az*S,ax*S+az*C
        for r in polygons(transform(region)):
            b['facets'].extend(roof_records(r,[round(dx,7),round(dz,7),round(k-dx*ox-dz*oz,5)]))
    b.update(eave=11.62,roofRise=3.86,roofSource='WashU Jubel exterior and footprint')
    b['entryBays']=[];b['passages']=[];cuts=[]
    # Cardinal side, local center, outward normal, half-width, depth, clear door width.
    for side,u,v,du,dv,half,depth,door in [
            ('south',4.57,0,0,1,4.56,2.55,2.24),('west',-5.54,-13.65,-1,0,1.54,1.66,1.65),
            ('north',6.62,-36.29,0,-1,1.65,1.53,1.75),('east',54.08,-7.77,1,0,1.73,1.74,1.80)]:
        def point(across,out):return world(u+dv*across+du*out,v-du*across+dv*out)
        shape=Polygon([point(-half,1.3),point(half,1.3),point(half,-depth),point(-half,-depth)])
        cuts.append(shape)
        part=next(polygons(footprint.intersection(shape)))
        b['entryBays'].append(dict(side=side,mouth=point(0,0),inner=point(0,-depth),half=half,depth=depth,door=door))
        b['passages'].append(dict(**record(part),kind='jubelVestibule',ceiling=2.81))
    b['passageCeiling']=2.81
    b['lower']=[record(g) for g in polygons(footprint.difference(unary_union(cuts)))]
    b['visit']=[world(4.57,5.1),world(4.57,0)]
    # The park-level photograph shows a second, closed pair of doors in the
    # perpendicular stone wing, in the recess between the two short returns.
    side_door = world(9.55,5.36)
    if side_door not in b['doors']:
        b['doors'].append(side_door)
    b.setdefault('entryDetails', {})[str(b['doors'].index(side_door))] = {
        'kind':'secondary', 'leaves':2, 'parkReturn':True, 'flush':True}


if __name__ == '__main__':
    path = Path(sys.argv[1]); data = json.loads(path.read_text())
    for b in data['buildings']:
        if b['name'] in ['Green Hall','McKelvey Hall']:
            roof(b)
        elif b['name']=='Jubel Hall':
            jubel(b)
    # Drop both pieces of the previously modeled southern shortcut on older bakes.
    old_walks = [['walk',3.15,[site(-12,37.75),site(-5,37.75),site(19,37.75),
                              site(32,37.75),site(39.9,38.2)],False],
                 ['walk',0,[site(u,v) for u,v in [(-4,33.7),(15.8,33.7),(15.8,41.85),(-4,41.85)]],True]]
    data['paths'] = [walk for walk in data['paths'] if walk not in old_walks]
    path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
