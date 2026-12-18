"""Produz os dados públicos locais a partir de KML, CKAN e Overpass (ODbL)."""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

source = Path(sys.argv[1])
target = Path('public/data')
target.mkdir(parents=True, exist_ok=True)


def read(name):
    return json.loads((source/name).read_text(encoding='utf8'))


def save(name, data):
    (target/name).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf8')


def area(ring):
    return abs(sum(p[0]*q[1]-p[1]*q[0] for p, q in zip(ring, ring[1:])))


def interior(ring):
    # Ponto representativo na faixa interna mais larga perto do meio.
    south, north = min(p[0] for p in ring), max(p[0] for p in ring)
    choices = []
    for i in range(3, 8):
        lat = south + (north-south)*i/10
        xs = sorted(x + (lat-y)*(u-x)/(v-y)
                    for (y, x), (v, u) in zip(ring, ring[1:]) if (y > lat) != (v > lat))
        choices.extend(((b-a)/(1+abs(i-5)*.25), lat, (a+b)/2)
                       for a, b in zip(xs[::2], xs[1::2]))
    _, lat, lon = max(choices)
    return [round(lat, 5), round(lon, 5)]


def simplify(line, tol):
    if len(line) < 3:
        return line
    (x, y), (u, v) = line[0], line[-1]
    dx, dy = u-x, v-y
    def distance(pt):
        a, b = pt[0]-x, pt[1]-y
        t = min(1, max(0, (a*dx+b*dy) / (dx*dx+dy*dy or 1)))
        return math.hypot(a-t*dx, b-t*dy)
    dist, i = max((distance(p), i) for i, p in enumerate(line[1:-1], 1))
    if dist <= tol:
        return [line[0], line[-1]]
    return simplify(line[:i+1], tol)[:-1]+simplify(line[i:], tol)


def label(name):
    name = name.title().strip().replace('Jd .', 'Jd. ').replace('Vl.Cintra', 'Vl. Cintra')
    for abbr, full in [('Jd.', 'Jardim'), ('Vl.', 'Vila'), ('Cj.', 'Conjunto'), ('Pq.', 'Parque')]:
        name = name.replace(abbr, full)
    for word in ('De', 'Do', 'Da', 'Dos', 'Das'):
        name = name.replace(' '+word+' ', ' '+word.lower()+' ')
    for old, new in {'Marica':'Maricá','Sabauna':'Sabaúna','Cesar':'César','Braz Cubas':'Brás Cubas',
                     'Cezar':'Cézar','Taiacupeba':'Taiaçupeba','Taboao':'Taboão','Arua':'Aruã',
                     'Civico':'Cívico','Sao ':'São ','Nautico':'Náutico','Jundiai':'Jundiaí',
                     'Olimpico':'Olímpico','Paratei':'Parateí','Esperanca':'Esperança','Angelo':'Ângelo',
                     'Uniao':'União','Sebastiao':'Sebastião','Joao':'João','Tiete':'Tietê'}.items():
        name = name.replace(old, new)
    return name


districts, names, borders = [], {}, {}
for place in ET.parse(source/'mogi-abairramento.kml').findall('.//{*}Placemark'):
    tags = {item.attrib['name']:item.text.strip() for item in place.findall('.//{*}SimpleData')}
    # O código municipal 051 se repete em Parque Morumbi e Vila Nova União.
    name = tags['NOME']
    code = re.sub('[^a-z0-9]+', '-', name.lower()).strip('-')
    polygons = []
    for geom in place.findall('.//{*}outerBoundaryIs/{*}LinearRing/{*}coordinates'):
        ring = [tuple(round(float(v), 5) for v in p.split(',')[:2][::-1]) for p in geom.text.split()]
        polygons.append(ring)
    pos = interior(max(polygons, key=area))
    names[name] = code
    districts.append(dict(id=code, name=label(name), center=pos))
    borders[code] = [p for ring in polygons if len(p:=simplify(ring, .00009)) > 3]

rows = read('mogi-cep-ckan.json')['result']
streets = [dict(id=r['CEP'].replace('-', ''), name=r['Logradouro'].strip(),
                alias=r['Bairro'].strip(), district=names[r['bairro_tratado_final_CIGAI'].strip()])
           for r in rows['records']]
assert len(streets) == rows['total'] == len(set(r['id'] for r in streets))
assert len(districts) == len(names) == len(borders) and all(borders.values())
print(len(streets), 'CEPs e', len(districts), 'bairros')
for d in districts:
    if d['name'] in ('Ponte Grande','Centro','Mogilar','Nova Mogilar','Jundiapeba','Jardim Maricá',
                     'Vila Industrial','Rodeio','Sabaúna','Botujuru','Cocuera','Jardim Planalto'):
        print(d)
save('locations.json', dict(districts=districts, streets=streets))
save('borders.json', borders)

layers = defaultdict(list)
for way in read('osm-mogi.json')['elements']:
    tags = way['tags']
    h = tags.get('highway', '')
    if h:
        key = 'main' if h.startswith(('trunk','primary','motorway')) else 'avenue' if h.startswith(('secondary','tertiary')) else 'road'
    elif 'railway' in tags:
        key = 'rail'
    elif 'waterway' in tags:
        key = 'river' if tags.get('name') == 'Rio Tietê' else 'stream'
    elif way['nodes'][0] != way['nodes'][-1]:
        continue
    elif tags.get('natural') == 'water':
        key = 'water'
    else:
        key = 'park'
    line = [(round(p['lat'],5), round(p['lon'],5)) for p in way['geometry']]
    line = simplify(line, .000025)
    if len(line) >= (4 if key in ('water','park') else 2):
        layers[key].append(line)
save('base.json', layers)
print({k:len(v) for k,v in layers.items()})
