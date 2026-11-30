"""Connect the covered Ridgley walk to its two end vaults behind the corner turrets."""
import json
import math
import sys
from pathlib import Path

from shapely import set_precision
from shapely.geometry import Polygon
from shapely.ops import unary_union


def polygons(shape):
    return [shape] if shape.geom_type == 'Polygon' else list(shape.geoms)


def record(shape):
    def ring(line):
        return [[round(x, 4), round(z, 4)] for x, z in line.coords[:-1]]
    result = {'p': ring(shape.exterior)}
    if shape.interiors:
        result['holes'] = [ring(line) for line in shape.interiors]
    return result


def fit(data):
    hall = next(b for b in data['buildings'] if b['name'] == 'Ridgley Hall')
    outer = Polygon(hall['p'])
    (x,z), end = hall['arcade']
    length = math.dist((x,z), end)
    dx, dz = (end[0]-x)/length, (end[1]-z)/length
    def point(u, d):
        return x+dx*u+dz*d, z+dz*u-dx*d
    # The long back wall of the surveyed arcade is 2.90 m inside its pier
    # line. Continue only the gallery aisle behind the two solid end turrets.
    aisle = Polygon([point(u,d) for u,d in [(-2,-2.90),(70,-2.90),(70,-.88),(-2,-.88)]])
    old = [Polygon(p['p'], p.get('holes', [])) for p in hall['passages']]
    court = set_precision(outer.intersection(unary_union([*old, aisle])), .0001)
    hall['lower'] = [record(p) for p in polygons(set_precision(outer.difference(court), .0001)) if p.area>.001]
    hall['passages'] = [record(p) for p in polygons(court) if p.area>.001]
    hall.pop('portals', None)  # Cut boundaries are open spans, without door headers.


if __name__ == '__main__':
    path = Path(sys.argv[1])
    data = json.loads(path.read_text())
    fit(data)
    path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
