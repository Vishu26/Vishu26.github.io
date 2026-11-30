import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { walkingCollision } from "../src/campus.js";
import { places } from "../src/data.js";
import { buildings } from "../src/architecture.js";
import { facadeFinish } from "../src/glass-facades.js";
import { directory } from "../src/map.js";
import { ground, setTerrain } from "../src/geometry.js";
import { overheadHeight } from "../src/chase-camera.js";
import { DoubleSide, MeshBasicMaterial, Raycaster, Scene, Vector3 } from "../vendor/three.module.min.js";

const campus = JSON.parse(
  readFileSync(new URL("../assets/campus.json", import.meta.url), "utf8"),
);
campus.landscape = JSON.parse(
  readFileSync(new URL("../assets/landscape.json", import.meta.url), "utf8"),
);
campus.lamps.push(...campus.landscape.lamps);
const terrainBytes=readFileSync(new URL('../assets/terrain.bin',import.meta.url));
setTerrain({...campus.terrain,cm:new Int16Array(terrainBytes.buffer,terrainBytes.byteOffset,terrainBytes.byteLength/2)});
const blocked = walkingCollision(campus);
function walk(route) {
  let [x, z] = route[0];
  assert.equal(blocked(x, z), false);
  for (const [endX, endZ] of route.slice(1)) {
    const n = Math.ceil(Math.hypot(endX - x, endZ - z) / 0.12),
      dx = (endX - x) / n,
      dz = (endZ - z) / n;
    for (let step = 0; step < n; step++) {
      // The player slides separately along each axis on every frame.
      assert.equal(blocked(x + dx, z), false, `Wall at ${x + dx}, ${z}`);
      x += dx;
      assert.equal(blocked(x, z + dz), false, `Wall at ${x}, ${z + dz}`);
      z += dz;
    }
  }
}

test("Lopata east entrance, gallery and south stairs connect to the Olin south doors in both directions", () => {
  const route = [
    places.find((p) => p.id === "lopata").pos,
    [4.75, -128.46],
    [-1.7, -123.75],
    [-18.4, -125.9],
    [-1.7, -123.75],
    [-0.31, -116.01],
    [1.2, -108],
    [2, -106],
    [-4.9, -105.8],
    [-27.75, -108.75],
    [-33.04, -109.37],
    [-38.38, -109.96],
    [-45.05, -110.77],
    [-45.46, -107.52],
    [-53.91, -101.24],
    [-107.8, -63.01],
    [-112.6, -63.8],
    [-114.2, -60.4],
    [-116.2, -45.3],
    [-119.0, -23.7],
    [-144.5, -26.8],
    [-151.49, -29.31],
    [-150.09, -35.6],
  ];
  walk(route);
  walk([...route].reverse());
  assert.equal(
    blocked(-17, -137),
    true,
    "Wall beside the hall must stay solid",
  );
});
test("every start location places the viewer on accessible ground", () => {
  for (const p of places) assert.equal(blocked(...p.pos), false, p.name);
});
test("walking straight ahead from the Lopata starting point enters the gallery",()=>{
  const {pos,target}=places.find(p=>p.id==="lopata");
  walk([pos,target]);
});

test("the built facade leaves the Lopata east and south door openings clear at eye level",()=>{
  const binary=name=>{
    const bytes=readFileSync(new URL("../assets/"+name,import.meta.url));
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  };
  const lopata=campus.buildings.find(b=>b.name==="Lopata Hall");
  const scene=new Scene();
  const materials=new Proxy({}, {get:(store,key)=>store[key]??=new MeshBasicMaterial({side:DoubleSide})});
  buildings(scene,{buildings:[lopata],roofBuffer:binary("roofs.bin")},materials);
  scene.updateMatrixWorld();
  for(const [a,b] of lopata.portals.slice(0,2)) {
    const across=new Vector3(b[0]-a[0],0,b[1]-a[1]).normalize();
    const normal=new Vector3(-across.z,0,across.x);
    for(const t of [.34,.50,.66]){
      const x=a[0]+t*(b[0]-a[0]),z=a[1]+t*(b[1]-a[1]);
      const start=new Vector3(x,ground(x,z)+1.52,z).addScaledVector(normal,-.32);
      const ray=new Raycaster(start,normal,0,.64);
      assert.equal(ray.intersectObjects(scene.children).length,0,`obstruction at ${x}, ${z}`);
    }
  }
});

// OSM way IDs and centerlines from the November 2026 campus extract.
const mappedPassages = [
  [
    "696812045",
    [
      [73.06, -2.94],
      [89.66, -1.03],
    ],
  ],
  [
    "696835418",
    [
      [-304.58, 3.11],
      [-303.05, -8.68],
    ],
  ],
  [
    "697027386",
    [
      [400.97, -95.43],
      [390.1, -87.11],
    ],
  ],
  [
    "697249229",
    [
      [-139.85, 117.77],
      [-137.06, 94.81],
    ],
  ],
  [
    "697249231",
    [
      [-134.48, 73.59],
      [-132.95, 60.21],
      [-132.73, 58.33],
    ],
  ],
  [
    "704153633",
    [
      [-308.53, -141.19],
      [-321.02, -142.42],
    ],
  ],
  [
    "911296874",
    [
      [-27.75, -108.75],
      [-33.04, -109.37],
      [-38.38, -109.96],
    ],
  ],
  [
    "911296881",
    [
      [-110.55, -167.28],
      [-110.46, -169.36],
      [-110.62, -171.65],
      [-111.57, -177.8],
    ],
  ],
  [
    "911296884",
    [
      [6.22, 103.58],
      [11.36, 104.3],
    ],
  ],
  [
    "911296910",
    [
      [58.99, 48.5],
      [53.62, 47.81],
    ],
  ],
  [
    "911296924",
    [
      [-35.48, 105.86],
      [-30.92, 106.38],
    ],
  ],
  [
    "911296928",
    [
      [-46.92, 70.75],
      [-58.7, 69.04],
    ],
  ],
  [
    "1308664194",
    [
      [-118.12, -168.21],
      [-117.92, -168.92],
      [-117.39, -170.2],
      [-116.69, -171.48],
      [-111.57, -177.8],
    ],
  ],
  [
    "1308664195",
    [
      [-111.57, -177.8],
      [-109.91, -183.86],
    ],
  ],
  [
    "1333090162",
    [
      [-8.73, -50.2],
      [-5.7, -49.85],
      [-3.71, -49.62],
    ],
  ],
  [
    "1333090164",
    [
      [-17.67, 21.72],
      [-14.95, 22.08],
      [-12.69, 22.38],
    ],
  ],
];
for (const [osmId, line] of mappedPassages) {
  test(`OSM building passage ${osmId} stays open`, () => {
    walk(line);
    walk([...line].reverse());
  });
}

const approach = places.find(p=>p.id==='skinker');
const halls=campus.buildings.filter(b=>['Green Hall','McKelvey Hall'].includes(b.name));
const green=halls.find(b=>b.name==='Green Hall'),mckelvey=halls.find(b=>b.name==='McKelvey Hall');
const site=(u,v)=>[400.97+u*Math.cos(.124)-v*Math.sin(.124),-95.43+u*Math.sin(.124)+v*Math.cos(.124)];
const portalCenter=[395.54,-91.27]; // Midpoint of OSM way 697027386 inside Green Hall.

test('Skinker station connects through the diagonal arch to the garden entrance; the southern frontage is solid',()=>{
  const corner=[approach.pos,[445.73,-128.30],[440.47,-125.85],[432.14,-119.77],[400.97,-95.43],
    [390.10,-87.11],[387.78,-85.32],[389.22,-82.85],[387.66,-70.25],[383.18,-36.8],mckelvey.visit[0],site(-21.93,66.02)];
  walk(corner);walk([...corner].reverse());
  for(const v of [34.25,37.75,41.30])assert.equal(blocked(...site(7,v)),true,`southern cut at ${v}`);
  const entry=directory(campus,[]).find(e=>e.name==='Skinker arch entrances');
  walk([entry.pos,entry.target]);assert.ok(Math.hypot(entry.pin[0]-portalCenter[0],entry.pin[1]-portalCenter[1])<.1);
});

test('turning left or right inside the vault enters a separate vestibule with a solid inner door',()=>{
  assert.deepEqual(green.entryBays.map(e=>e.side).sort(),['left','right']);
  const overhead=overheadHeight(campus);
  for(const {mouth,inner,door,half,depth,side} of green.entryBays){
    const dx=(inner[0]-mouth[0])/depth,dz=(inner[1]-mouth[1])/depth;
    const point=(d,u=0)=>[mouth[0]+d*dx-u*dz,mouth[1]+d*dz+u*dx];
    const sign=side==='left'?1:-1;
    assert.ok(Math.hypot(mouth[0]-portalCenter[0]-sign*.608*2.2,mouth[1]-portalCenter[1]-sign*.794*2.2)<.10);
    const inside=point(depth-.23);
    walk([portalCenter,mouth,inside]);walk([inside,mouth,portalCenter]);
    assert.equal(blocked(...point(depth+.10)),true);
    assert.equal(blocked(...point(0,(half+door/2)/2)),true);
    assert.ok(overhead(...inside)-ground(...inside)>2.18);
  }
});

function engineeringScene(){
  const scene=new Scene();
  const materials=new Proxy({}, {get:(obj,key)=>obj[key]??=new MeshBasicMaterial({side:DoubleSide})});
  const update=buildings(scene,{buildings:halls},materials);scene.updateMatrixWorld(true);
  function hits(a,b,height){
    update({x:a[0],z:a[1]});
    const shown=[];scene.traverseVisible(node=>{if(node.isMesh)shown.push(node);});
    const p=new Vector3(a[0],ground(...a)+height,a[1]),q=new Vector3(b[0],ground(...b)+height,b[1]);
    return new Raycaster(p,q.clone().sub(p).normalize(),0,p.distanceTo(q)).intersectObjects(shown,false);
  }
  return {hits,materials};
}
test('rendered arch is clear down its length, opens on both sides and is the only passage from Skinker',()=>{
  const {hits}=engineeringScene();
  for(const u of [-.60,0,.60]){
    const start=[403+.609*u,-96.98+.793*u],end=[388+.609*u,-85.50+.793*u];
    assert.equal(hits(start,end,1.68).length,0,'Green barrel vault at '+u);
    assert.ok(hits(site(24,37.75+u),site(-9,37.75+u),1.68).length>0,'southern exterior wall');
  }
  for(const {side,mouth,inner} of green.entryBays){
    const point=f=>mouth.map((x,i)=>x+f*(inner[i]-x));
    assert.equal(hits(portalCenter,point(.82),1.62).length,0,side+' outer door');
    assert.ok(hits(point(.83),point(1.18),1.62).length>0,side+' inner door');
  }
});

test('the station has 31 physical risers and a continuous separate ramp with an open switchback',async()=>{
  const {stationPoint,stationFloor}=await import('../src/skinker.js');
  const pointHeight=(u,v)=>stationFloor(...stationPoint(u,v));
  const stairs=new Set(Array.from({length:1200},(_,i)=>pointHeight(1.2,.03+i*.009)).map(h=>h.toFixed(3)));
  assert.equal(stairs.size,31);
  walk([stationPoint(-1.3,.28),stationPoint(-1.3,47.65),stationPoint(1.25,47.65),stationPoint(1.25,13.65),approach.pos]);
  walk([stationPoint(1.25,.28),stationPoint(1.25,13.45),approach.pos]);
  assert.ok(Math.abs(pointHeight(1.25,46.89)-pointHeight(-1.3,46.89))<.012);
  assert.ok(Math.abs(pointHeight(1.25,.06)-pointHeight(-1.3,.06))<.17);
  assert.ok(Math.abs(pointHeight(1.25,12.25)-ground(...stationPoint(2.63,12.25)))<.025);
  assert.ok(Math.abs(pointHeight(-1.3,44)-pointHeight(-1.3,4))/40<1/12);
  assert.ok(Math.abs(pointHeight(1.25,44)-pointHeight(1.25,18))/26<1/12);
  assert.equal(blocked(...stationPoint(0,23)),true);assert.equal(blocked(...stationPoint(0,47.6)),false);
  assert.equal(stationFloor(424,-123),undefined);
});

test('each distinct Jubel survey point has a reachable vestibule and a visible inner door',()=>{
  const b=campus.buildings.find(b=>b.name==='Jubel Hall');
  const arrivals=directory(campus,[]).filter(e=>e.kind==='Entrance'&&e.name.startsWith('Jubel Hall'));
  assert.deepEqual(b.entryBays.map(e=>e.side).sort(),['east','north','south','west']);
  assert.equal(arrivals.length,4);
  const scene=new Scene();
  const materials=new Proxy({}, {get:(obj,key)=>obj[key]??=new MeshBasicMaterial({side:DoubleSide})});
  const update=buildings(scene,{buildings:[b]},materials);
  scene.updateMatrixWorld(true);
  for(const {mouth,inner,side,door,depth,half} of b.entryBays){
    assert.ok(b.doors.some(p=>Math.hypot(p[0]-mouth[0],p[1]-mouth[1])<1),side+' survey point');
    const arrival=arrivals.find(e=>e.target===mouth);
    const direction=new Vector3(inner[0]-mouth[0],0,inner[1]-mouth[1]).normalize();
    const p=(d,w=0)=>[mouth[0]+direction.x*d-direction.z*w,mouth[1]+direction.z*d+direction.x*w];
    walk([arrival.pos,mouth,p(depth-.24)]);walk([p(depth-.24),mouth,arrival.pos]);
    assert.equal(blocked(...p(depth+.15)),true,side+' rear wall');
    assert.equal(blocked(...p(0,(half+door/2)/2)),true,side+' sidelight');
    update({x:mouth[0],z:mouth[1]});
    const visible=[];scene.traverseVisible(mesh=>{if(mesh.isMesh)visible.push(mesh);});
    for(const across of [-.24,0,.24]){
      const [x,z]=p(-1,across);
      const ray=new Raycaster(new Vector3(x,ground(...mouth)+1.5,z),direction,0,depth+1.35);
      const hit=ray.intersectObjects(visible,false)[0];
      assert.ok(hit&&Math.abs(hit.distance-(1+depth))<.3,`${side} inner door at ${hit?.distance}, offset ${across}`);
    }
  }
});

test('McKelvey has continuous curtain glazing on the left and one door on the right as seen from the garden',()=>{
  for(const [u,v,finish] of [[-17,66.23,'engineeringGlass'],[-2.9,54,'engineeringGlass'],[15,60,'masonry']]){
    assert.equal(facadeFinish('McKelvey Hall',...site(u,v)),finish);
  }
  const gardenDoors=mckelvey.doors.filter(([x,z])=>Math.abs((z+95.43)*Math.cos(.124)-(x-400.97)*Math.sin(.124)-66.23)<.18);
  assert.deepEqual(gardenDoors,[[371.02,-32.42]]);
  const arrival=directory(campus,[]).find(e=>e.kind==='Building'&&e.alias==='McKelvey Hall');
  assert.deepEqual(arrival.target,gardenDoors[0]);assert.equal(blocked(...arrival.pos),false);
  const {hits,materials}=engineeringScene();
  for(const [u,mat] of [[-10.45,materials.curtainGlass],[-9.78,materials.curtainGlass],[-22.19,materials.doorGlass]]){
    const hit=hits(site(u,64.25),site(u,67.05),1.60)[0];
    assert.ok(hit,`unfilled garden bay at ${u}`);
    assert.equal(hit.object.material,mat,`wrong rendered surface at ${u}`);
  }
});
