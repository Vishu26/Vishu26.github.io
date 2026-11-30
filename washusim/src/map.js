import { paintPlayingSurfaces, paintShelterPads } from "./playing-surfaces.js";
import { places } from "./data.js";
import { contains } from "./geometry.js";
import { seatingSites } from "./outdoors.js";
import { busPlaza } from "./bus-plaza.js";

// Campus x increases eastward. Campus z increases southward, like screen y.
export function northUpView(width, height, [west, north, east, south]) {
  const k = Math.min(width / (east - west), height / (south - north));
  const left = (width - (east - west) * k) / 2;
  const top = (height - (south - north) * k) / 2;
  return {
    width,
    height,
    k,
    point: ([x, z]) => [left + (x - west) * k, top + (z - north) * k],
    world: ([x, y]) => [west + (x - left) / k, north + (y - top) / k],
  };
}
export function campusMapView(width, height, bounds, clockwise) {
  if (!clockwise) return { ...northUpView(width, height, bounds), rotation: 0 };
  const atlas = northUpView(height, width, bounds);
  return {
    width,
    height,
    k: atlas.k,
    rotation: Math.PI / 2,
    point(p) {
      const [x, y] = atlas.point(p);
      return [width - y, x];
    },
    world: ([x, y]) => atlas.world([y, width - x]),
  };
}
function ring(ctx, pts, close = true) {
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}
export function directory(data, garages) {
  const entries = [];
  entries.push({...places.find(p=>p.id==='skinker'),alias:'Skinker MetroLink station engineering entrance Green Hall McKelvey',
    district:'East End',kind:'Landmark'});
  for (const b of data.buildings) {
    if (!b.name || !b.visit || !b.pin) continue;
    if(b.name==='Green Hall'&&b.entryBays?.length===2){
      const [left,right]=b.entryBays,center=left.mouth.map((v,i)=>(v+right.mouth[i])/2);
      entries.push({name:'Skinker arch entrances',alias:'Green Hall engineering gateway',kind:'Entrance',
        district:'East End',pin:center,pos:[402.48,-96.58],target:center});
    }else for(const entry of b.entryBays||[]){
      const {side,mouth,inner,depth}=entry,approach=mouth.map((v,i)=>v+(v-inner[i])*3.4/depth);
      const label=side==='south'?'Tisch Park':side[0].toUpperCase()+side.slice(1);
      entries.push({name:`${b.name} · ${label} entrance`,alias:`${b.name} ${side} door`,kind:"Entrance",
        district:b.district,pin:mouth,pos:approach,target:mouth});
    }
    const special = places.find((p) => p.name === b.name);
    const [approach, door] = b.visit;
    entries.push({
      name: b.officialName && !/^\d+$/.test(b.officialName) ? b.officialName : b.name,
      alias: [b.name,...(b.aliases || [])].join(' '),
      kind: "Building",
      arrivalVia: b.arrivalVia,
      district: b.district === "Off" ? "Campus vicinity" : b.district || "Danforth",
      pos: special?.pos || approach,
      target:
        special?.target ||
        (Math.hypot(approach[0] - door[0], approach[1] - door[1]) > 0.1 ? door : b.pin),
      pin: b.pin,
      p: b.p,
      holes: b.holes,
      id: special?.id,
    });
  }
  for (const g of garages) {
    const a = g.access.find((a) => a.type === "lift") || g.access[0];
    entries.push({
      name: g.name,
      alias:
        g.id === 0
          ? "East End Parking Facility East End Garage Tisch Park"
          : "Danforth University Center DUC Central Garage",
      kind: "Underground parking",
      district: "Danforth",
      deck: g.id,
      pos: a.landing,
      target: g.center,
      pin: g.center,
      p: g.p,
      holes: g.holes,
    });
  }
  for (const z of seatingSites(data)) {
    const p = z.tables[0];
    entries.push({
      name: z.name,
      kind: "Outdoor seating",
      district: "",
      pos: [p[0], p[1] + 1.65],
      target: p,
      pin: p,
      p: z.p,
    });
  }
  for (const [i, p] of data.tables.entries()) {
    entries.push({
      name: `Picnic table · ${p[1] > 220 ? "South 40" : "Central Campus"} ${i + 1}`,
      kind: "Outdoor seating",
      district: "",
      pin: p,
      pos: [p[0], p[1] + 2.2],
      target: p,
    });
  }
  for (const site of data.landscape?.areas || []) {
    if (!site.name) continue;
    const kind = site.kind === "garden" ? "Garden" : site.kind === "lawn" ? "Lawn" : "Recreation";
    entries.push({
      ...site,
      kind,
      target: site.pin,
      district: site.name === "The Swamp" || site.name.startsWith("South 40") ? "South 40" : "Danforth",
    });
  }
  if(data.landscape?.clocktower){
    const {pin,pos}=data.landscape.clocktower;
    entries.push({name:"South 40 Clocktower",alias:"WashU clock tower Shepley Drive",kind:"Landmark",
      district:"South 40",pos,pin,target:pin});
  }
  if(data.landscape?.mallinckrodt){
    const site=data.landscape.mallinckrodt,bus=busPlaza(site);
    entries.push({name:'Mallinckrodt Bus Plaza',alias:'bus station MetroBus Orange Street Forsyth stop 14818',
      district:'Danforth',kind:'Transit stop',pin:bus.aim,pos:bus.point(6.2,-2.2),target:bus.point(-2.9,.2),p:site.shelter});
    entries.push({name:'Bowles Plaza',alias:'Mallinckrodt amphitheater amphitheatre outdoor seating',
      district:'Danforth',kind:'Landmark',pin:[-299.1,30.8],pos:[-296.8,35.1],target:[-304.3,24.9],p:site.court});
    entries.push({name:'Edison Theatre',alias:'Edison Theater Mallinckrodt Center south entrance',
      district:'Danforth',kind:'Entrance',pin:[-298.42,59.35],pos:[-296.8,80.0],target:[-306.2,73.8]});
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}
export function nearbyPlace(entries, p, arrival) {
  const distance = (q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  if (arrival && distance(arrival.pos) < 8) return arrival;
  const stop=entries.find(e=>e.kind==="Transit stop" && distance(e.pin)<12);
  if(stop)return stop;
  const landmark=entries.find(e=>e.kind==="Landmark" && distance(e.pin)<16);
  if(landmark)return landmark;
  const outside = entries.filter((e) => ["Garden", "Lawn", "Recreation"].includes(e.kind));
  const onSite = mapHit(outside, p, 2);
  if (onSite) return onSite;
  let best = null,
    limit = 65;
  for (const e of entries)
    if (e.kind === "Building") {
      const d = distance(e.pin);
      if (d < limit) {
        best = e;
        limit = d;
      }
    }
  return best;
}
export function mapLayer(data, garages) {
  const bounds = data.bounds,
    w = 2200,
    h = Math.round((w * (bounds[3] - bounds[1])) / (bounds[2] - bounds[0]));
  const streets = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = streets.getContext("2d"),
    view = northUpView(w, h, bounds);
  ctx.fillStyle = "#e1e5d7";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(...view.point([0, 0]));
  ctx.scale(view.k, view.k);
  const fill = (p, holes, color) => {
    ctx.beginPath();
    ring(ctx, p);
    for (const h of holes || []) ring(ctx, h);
    ctx.fillStyle = color;
    ctx.fill("evenodd");
  };
  for (const site of data.landscape.areas) {
    if (site.kind === "lawn" || site.kind === "garden")
      fill(site.p, site.holes, site.kind === "lawn" ? "#bdcfae" : "#b8cbad");
  }
  // A single parchment, path and footprint palette continues beyond the campus boundary.
  ctx.drawImage(data.mapPaths, bounds[0], bounds[1], bounds[2] - bounds[0], bounds[3] - bounds[1]);
  paintPlayingSurfaces(ctx, data.landscape.areas, true);
  paintShelterPads(ctx, data.landscape.canopies, "#c4c7ba");
  if(data.landscape.mallinckrodt){
    const {court,shelter,aisles}=data.landscape.mallinckrodt;
    fill(court,null,"#c3a38e");fill(shelter,null,"#819494");
    ctx.strokeStyle="#aba694";ctx.lineWidth=1.25;
    for(const flight of aisles){ctx.beginPath();ring(ctx,flight,false);ctx.stroke();}
  }
  for (const [kind, p] of data.beds) if (kind === "fountain") fill(p, null, "#a0c6c5");
  if (data.works.length) fill(data.works, null, "#d7c9b4");
  for (const building of data.buildings) {
    fill(building.p, building.holes, building.district ? "#c4b8a9" : "#d1c9bb");
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#a59d8e";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    for (const passage of building.passages || []) fill(passage.p, passage.holes, "#ede5d5");
  }
  ctx.restore();
  return { streets, view, bounds, garages, entries: directory(data, garages) };
}

// Headings, marker sizes and hit targets remain in screen pixels at every zoom.
export function zoomMapView(view, center, zoom) {
  const [cx, cy] = view.point(center),
    { width, height } = view;
  return {
    ...view,
    k: view.k * zoom,
    point(p) {
      const [x, y] = view.point(p);
      return [width / 2 + (x - cx) * zoom, height / 2 + (y - cy) * zoom];
    },
    world: ([x, y]) => view.world([cx + (x - width / 2) / zoom, cy + (y - height / 2) / zoom]),
  };
}
const primaryLabels = [
  ["Brookings Hall", "Brookings Hall"],
  ["Olin Library", "Olin Library"],
  ["Francis Olympic Field", "Francis Field"],
  ["South 40 Clocktower", "Clocktower"],
  ["The Swamp", "The Swamp"],
  ["Tao Tennis Center", "Tao Tennis Center"],
  ["Graham Chapel", "Graham Chapel"],
  ["Danforth University Center", "Danforth University Center"],
  ["Kelly Baseball Field", "Kelly Field"],
  ["Skinker MetroLink", "Skinker MetroLink"],
  ["Dardick House", "Dardick House"],
];
function mapLabels(c, layer, view, selected, student) {
  const reserved = [];
  function label(text, point, priority = false, offset = 0) {
    const [x, py] = view.point(point),
      y = py + offset,
      w = c.measureText(text).width,
      left = x - w / 2 - 5,
      right = x + w / 2 + 5;
    if (left < 5 || right > view.width - 5 || y < 13 || y > view.height - 13) return;
    if (reserved.some(([l, t, r, b]) => left < r && right > l && y - 9 < b && y + 9 > t)) return;
    reserved.push([left, y - 9, right, y + 9]);
    c.lineWidth = 3.2;
    c.strokeStyle = "#f4f2e9";
    c.strokeText(text, x, y);
    c.fillStyle = priority ? "#253d33" : "#475447";
    c.fillText(text, x, y);
  }
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  for (const pt of [
    selected?.pin,
    student?.position,
    ...layer.entries.filter((e) => e.kind === "Underground parking").map((e) => e.pin),
  ].filter(Boolean)) {
    const [x, y] = view.point(pt);
    reserved.push([x - 9, y - 9, x + 9, y + 9]);
  }
  c.font = "600 12px system-ui";
  if (selected) label(selected.name, selected.pin, true, -21);
  for (const [text, pt] of [
    ["SOUTH 40", [-675, 315]],
    ["EAST END", [256, -7]],
    ["ATHLETICS", [-712, -64]],
  ])
    label(text, pt, true);
  c.font = "500 11px system-ui";
  for (const [name, text] of primaryLabels) {
    const e = layer.entries.find((q) => q.name === name);
    if (e && e !== selected) label(text, e.pin);
  }
  if (view.k > 0.86)
    for (const e of layer.entries) {
      if ((e.kind === "Building" || e.kind === "Garden") && e !== selected) label(e.name, e.pin);
    }
  c.restore();
}
function arrow(c, x, y, size, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(0, -size);
  c.lineTo(0.68 * size, 0.71 * size);
  c.lineTo(0, 0.39 * size);
  c.lineTo(-0.68 * size, 0.71 * size);
  c.closePath();
  c.lineJoin = "round";
  c.strokeStyle = "#19271f";
  c.lineWidth = size * 0.32;
  c.stroke();
  c.fillStyle = "#fff9e4";
  c.fill();
  c.restore();
}
function badge(c, x, y, tint, label, r) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = tint;
  c.fill();
  c.strokeStyle = "#fff9e2";
  c.lineWidth = 1.5;
  c.stroke();
  c.fillStyle = "white";
  c.font = `bold ${1.35 * r}px system-ui`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(label, x, y);
}
export function garagePlan(c, g, project, scale) {
  c.beginPath();
  ring(c, g.p.map(project));
  for (const h of g.holes || []) ring(c, h.map(project));
  c.fillStyle = "#80877f";
  c.fill("evenodd");
  c.strokeStyle = "#e3decf";
  c.lineWidth = 2;
  c.stroke();
  c.beginPath();
  for (const [a, , d, e] of g.stalls) {
    const u = project(a),
      v = project(e),
      q = project(d);
    c.moveTo(...u);
    c.lineTo(...v);
    c.lineTo(...q);
  }
  c.strokeStyle = "#c2c6b3";
  c.lineWidth = Math.max(0.65, 0.16 * scale);
  c.stroke();
}
export function mapHit(entries, world, k) {
  let best,
    score = Infinity;
  for (const e of entries) {
    const d = Math.hypot(e.pin[0] - world[0], e.pin[1] - world[1]);
    const inside = e.p && contains(...world, e.p) && !(e.holes || []).some((h) => contains(...world, h));
    const rank =
      d * k < 13 ? d * k : inside ? 20 + (e.kind === "Underground parking" ? 20 : 0) : Infinity;
    if (rank < score) {
      score = rank;
      best = e;
    }
  }
  return best;
}
export function paintMap(canvas, layer, view, student, selected = null) {
  const c = canvas.getContext("2d"),
    { width, height } = view;
  c.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  c.fillStyle = "#e1e5d7";
  c.fillRect(0, 0, width, height);
  const [west, north, east, south] = layer.bounds;
  c.save();
  c.translate(...view.point([west, north]));
  c.rotate(view.rotation);
  c.drawImage(layer.streets, 0, 0, (east - west) * view.k, (south - north) * view.k);
  c.restore();
  const scale = Math.max(0.8, width / 900);
  mapLabels(c, layer, view, selected, student);
  for (const e of layer.entries)
    if (e.kind === "Underground parking") {
      const [x, y] = view.point(e.pin);
      badge(c, x, y, "#426870", "P", 6.5 * scale);
    }
  if (selected) {
    if (selected.p) {
      c.beginPath();
      ring(c, selected.p.map(view.point));
      for (const hole of selected.holes || []) ring(c, hole.map(view.point));
      c.fillStyle = "#a33b3440";
      c.fill("evenodd");
      c.strokeStyle = "#963e34";
      c.lineWidth = 2 * scale;
      c.stroke();
    }
    const [x, y] = view.point(selected.pin);
    c.beginPath();
    c.arc(x, y, 7 * scale, 0, 2 * Math.PI);
    c.strokeStyle = "#fff8de";
    c.lineWidth = 4 * scale;
    c.stroke();
    c.strokeStyle = "#8e2c27";
    c.lineWidth = 2 * scale;
    c.stroke();
  }
  if (student) {
    const [x, y] = view.point(student.position);
    arrow(c, x, y, Math.max(9, 10 * scale), view.rotation - student.heading);
  }
}
