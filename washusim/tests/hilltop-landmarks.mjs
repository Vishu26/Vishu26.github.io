import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DoubleSide, MeshBasicMaterial, Raycaster, Scene, Vector3 } from '../vendor/three.module.min.js';
import { buildings } from '../src/architecture.js';
import { beaumontStage, isBeaumont } from '../src/beaumont.js';
import { walkingCollision } from '../src/campus.js';
import { overheadHeight } from '../src/chase-camera.js';
import { edgeFrame, lowerWindow } from '../src/elevations.js';
import { towerFlags } from '../src/flags.js';
import { ground, setTerrain } from '../src/geometry.js';
import { groundDetails, terrain as buildTerrain } from '../src/groundscape.js';
import { severTower } from '../src/hilltop-passages.js';
import { arcadePiers } from '../src/quad-arcade.js';
import { stairLayout } from '../src/stairways.js';

const asset = name => readFileSync(new URL(`../assets/${name}`, import.meta.url));
const campus = JSON.parse(asset('campus.json'));
const terrain = asset('terrain.bin');
setTerrain({...campus.terrain, cm: new Int16Array(terrain.buffer, terrain.byteOffset, terrain.byteLength / 2)});
const materials = new Proxy({}, {
  get: (cache, name) => cache[name] ??= new MeshBasicMaterial({name, side: DoubleSide}),
});
const building = name => campus.buildings.find(b => b.name === name);
const height = (facet, x, z) => facet.plane[0] * x + facet.plane[1] * z + facet.plane[2];

function sightline(scene, from, to) {
  const direction = new Vector3().subVectors(to, from);
  const length = direction.length();
  return new Raycaster(from, direction.normalize(), 0, length).intersectObjects(scene.children)
    .filter(hit => hit.object.parent.visible);
}

test('the Givens studio pitches meet at one level ridge from end to end', () => {
  const {facets} = building('Givens Hall');
  const north = facets.find(f => f.finish === 'studioNorth');
  const south = facets.find(f => f.finish === 'studioMetal' && f.plane[1] < -.1);
  for (const u of [-23, 0, 23]) {
    const x = 217.5 + Math.cos(.1265) * u - Math.sin(.1265) * 1.7;
    const z = 145.3 + Math.sin(.1265) * u + Math.cos(.1265) * 1.7;
    assert.ok(Math.abs(height(north, x, z) - 14.28) < .002);
    assert.ok(Math.abs(height(north, x, z) - height(south, x, z)) < .002);
    assert.ok(height(north, x, z - 5) < 13.2 && height(south, x, z + 5) < 13.2);
  }
});

test('both Brookings wing roofs stay below the flag tower', () => {
  const {wings} = building('Brookings Hall');
  assert.equal(wings.length, 2);
  for (const wing of wings) {
    const heights = wing.facets.flatMap(f => f.p.map(([x,z]) => height(f,x,z)));
    assert.ok(Math.max(...heights) < 24, wing.name);
  }
});

test('each Brookings flag stays attached and keeps its cloth length as the wind turns', () => {
  const scene = new Scene();
  const mounts = [0, 12].map(x => ({position: new Vector3(x,25,0), material: materials.flag}));
  const flags = towerFlags(scene, mounts);
  for (const [t, speed, direction] of [[0,0,0], [1,4,90], [2,15,220], [4,0,360]]) {
    flags.weather({windSpeed:speed, windDirection:direction});
    flags.frame(t);
    for (const [i, mesh] of scene.children.entries()) {
      assert.ok(mesh.position.equals(mounts[i].position));
      const positions = mesh.geometry.getAttribute('position');
      const {widthSegments, heightSegments, width} = mesh.geometry.parameters;
      for (let row = 0; row <= heightSegments; row++) {
        const first = row * (widthSegments + 1);
        const point = j => new Vector3().fromBufferAttribute(positions, first + j);
        const hoist = point(0);
        assert.ok(Math.abs(Math.hypot(hoist.x, hoist.z) - .055) < 1e-6);
        assert.ok(Math.abs(hoist.y + 1.02 * row / heightSegments) < 1e-6);
        for (let j = 1; j <= widthSegments; j++)
          assert.ok(Math.abs(point(j-1).distanceTo(point(j)) - width / widthSegments) < 1e-6);
      }
    }
    assert.notDeepEqual(scene.children[0].geometry.attributes.position.array,
      scene.children[1].geometry.attributes.position.array);
  }
});

test('January’s arched entry faces the walk and the passage is clear across it', () => {
  const scene = new Scene();
  buildings(scene, {buildings:[building('January Hall')]}, materials);
  scene.updateMatrixWorld(true);
  const eye = (x,z) => new Vector3(x, ground(x,z)+1.68, z);
  const door = sightline(scene, eye(-15.43,21), eye(-14.84,24.93))[0];
  assert.ok(door && [materials.oakDoor, materials.doorGlass, materials.frame].includes(door.object.material),
    `Expected a visible entry, saw ${door?.object.material.name}`);
  assert.equal(sightline(scene, eye(-18.1,21.66), eye(-12.25,22.44)).length, 0);
});

test('the Sever tower leaves walkable headroom between its piers', () => {
  const tower = campus.bridges.map(severTower).find(Boolean);
  const scene = new Scene();
  buildings(scene, {buildings:[], bridges:[tower.p]}, materials);
  scene.updateMatrixWorld(true);
  const eye = (u,v) => {
    const [x,,z] = tower.axis.at(u,0,v);
    return new Vector3(x, ground(x,z)+1.8, z);
  };
  for (const v of [-1.15,0,1.15]) {
    const mid = eye((tower.ends[0]+tower.ends[1])/2,v);
    assert.equal(tower.blocked(mid.x,mid.z), false);
    assert.ok(tower.headroom(mid.x,mid.z) > mid.y+.65);
    assert.equal(sightline(scene, eye(tower.ends[0]-.4,v), eye(tower.ends[1]+.4,v)).length, 0);
  }
  const pier = eye((tower.ends[0]+tower.ends[1])/2,2.25);
  assert.ok(tower.blocked(pier.x,pier.z));
  assert.ok(sightline(scene, eye(tower.ends[0]-.4,2.25), pier).length);
});

test('Sever’s five entrance treads climb to its sill and basement glass clears the local grade', () => {
  const sever = building('Sever Hall');
  const floor = groundDetails(new Scene(), materials, campus);
  const flight = floor.stairAt(-34.4,-75.5);
  assert.equal(flight.n, 5);
  const rise = (flight.y1 - flight.y0) / flight.n;
  const treads = Array.from({length:flight.n}, (_,i) => {
    const [x,,z] = flight.at((i+.5)*flight.len/flight.n,0,0);
    return floor(x,z);
  });
  for (let i=1; i<treads.length; i++)
    assert.ok(Math.abs(treads[i]-treads[i-1]-rise)<.02);
  assert.ok(Math.abs(treads.at(-1)-sever.entryLevel)<.08);
  const exposedGrade = sever.entryLevel-1.6;
  const sill = lowerWindow(sever.entryLevel,3.3,exposedGrade,2,3);
  assert.ok(sill.y>exposedGrade && sill.t<sever.entryLevel);
  assert.equal(lowerWindow(sever.entryLevel,3.3,sever.entryLevel-.4,2,3), null);
});

test('all 17 Ridgley arches open into a continuous aisle between the end vaults', () => {
  const scene = new Scene();
  buildings(scene,{buildings:['Ridgley Hall','January Hall','Duncker Hall'].map(building)},materials);
  scene.updateMatrixWorld(true);
  const blocked=walkingCollision(campus);
  assert.equal(arcadePiers.length,18);
  const xz=([x,,z])=>[x,z];
  const frame=edgeFrame(xz(arcadePiers[0][1]),xz(arcadePiers.at(-1)[1]),1);
  const eye=(u,v)=>{
    const [x,,z]=frame.at(u,0,v);
    return new Vector3(x,ground(x,z)+1.68,z);
  };
  for(let i=0;i<17;i++){
    const u=frame.len*(i+.5)/17;
    assert.equal(sightline(scene,eye(u,.8),eye(u,-1.6)).length,0,`Arch ${i+1}`);
    const mid=eye(u,-.4);assert.equal(blocked(mid.x,mid.z),false);
  }
  assert.equal(sightline(scene,eye(-.9,-1.7),eye(frame.len+1,-1.7)).length,0);
});

test('both terrain detail levels clear the Busch treads and the sloped landing', () => {
  const row=campus.stairs.find(([[x,z]])=>x===58.99&&z===48.5);
  const data={...campus,terrain:{x:44,z:36,step:2,w:15,h:13},stairs:[row],works:[],kerbs:[],beds:[],gates:[]};
  const stairs=stairLayout(data),flight=stairs.flights[0];
  const terrainScene=new Scene(),treadScene=new Scene();
  const update=buildTerrain(terrainScene,materials,data,[],stairs);
  const floor=groundDetails(treadScene,materials,data,stairs);
  const inside=Array.from({length:flight.n},(_,i)=>(i+.5)*flight.len/flight.n);
  for(const [end,depth] of flight.aprons.entries())if(depth)inside.push(end?flight.len+.6*depth:-.6*depth);
  assert.ok(inside.length>flight.n);
  for(const camera of [{x:58,z:47},{x:400,z:400}]){
    update(camera);
    for(const d of inside)for(const s of [-.35,.01,.35]){
      const [x,,z]=flight.at(d,s*flight.w,0);
      const top=new Vector3(x,30,z),below=new Vector3(x,-2,z);
      assert.equal(sightline(terrainScene,top,below).length,0);
      const tread=sightline(treadScene,top,below)[0];
      assert.ok(tread && Math.abs(tread.point.y-floor(x,z))<.0001);
    }
    const [x,,z]=flight.at(flight.len/2,flight.w/2+.2,0);
    assert.ok(sightline(terrainScene,new Vector3(x,30,z),new Vector3(x,-2,z)).length);
  }
});

test('Brookings stair sections have a visible riser where the flight meets a flat landing', () => {
  const data={...campus,stairs:campus.stairs.filter(r=>r[7]),works:[],kerbs:[],beds:[],gates:[]};
  const scene=new Scene(),floor=groundDetails(scene,materials,data);
  const flight=floor.stairAt(110,1.3);
  const end=flight.len;
  const [x,,z]=flight.at(end+.06,0,0),y=(flight.height(end)+floor(x,z))/2;
  const start=new Vector3(...flight.at(end-.10,0,y)),finish=new Vector3(...flight.at(end+.10,0,y));
  assert.ok(sightline(scene,start,finish).some(hit=>hit.object.material===materials.granite));
});

test('the Beaumont wings and stage are open at eye level and both stairways meet the podium', () => {
  const scene=new Scene(),pavilion=campus.buildings.find(isBeaumont),stage=beaumontStage();
  buildings(scene,{buildings:[pavilion]},materials);
  const frame=edgeFrame([24.93,-63.87],[53.41,-60.39],-1);
  const blocked=walkingCollision(campus),overhead=overheadHeight(campus);
  const point=(u,v,h)=>new Vector3(...frame.at(u,h,v));
  const eye=stage.level+1.55;
  assert.equal(sightline(scene,point(.45,5.9,eye),point(28.3,5.9,eye)).length,0);
  for(const [edge,sign] of [[1.35,1],[27.35,-1]]){
    let last;
    for(let i=0;i<7;i++){
      const p=point(edge+sign*(i+.5)*.34,5.9,eye);
      assert.equal(blocked(p.x,p.z),false);
      const floor=stage.floor(p.x,p.z);
      const hit=sightline(scene,p,new Vector3(p.x,floor-.3,p.z))[0];
      assert.ok(hit && Math.abs(hit.point.y-floor)<.0001);
      if(i>0)assert.ok(i<6?floor>last:floor===last);
      const roof=sightline(scene,p,new Vector3(p.x,25,p.z))[0];
      assert.ok(roof && Math.abs(roof.point.y-overhead(p.x,p.z))<.001);
      last=floor;
    }
    assert.equal(last,stage.level);
  }
  const post=point(7.55,13.92,eye);
  assert.ok(blocked(post.x,post.z));
});

test('small garages and the tool shed have external service doors facing their mapped access lanes', () => {
  const service=campus.buildings.filter(b=>['garage','shed'].includes(b.type));
  assert.equal(service.length,16);
  const bytes=asset('roofs.bin'),roofBuffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  for(const b of service){
    const scene=new Scene();
    buildings(scene,{buildings:[b],roofBuffer},materials);
    const [x,z]=b.serviceFront;
    const edge=b.p.findIndex(([px,pz],i)=>{
      const q=b.p[(i+1)%b.p.length];return Math.hypot((q[0]+px)/2-x,(q[1]+pz)/2-z)<.02;
    });
    assert.ok(edge>=0);
    const a=b.p[edge],q=b.p[(edge+1)%b.p.length];
    const frame=edgeFrame(a,q,1);
    const bays=b.type==='garage'?Math.max(1,Math.round(frame.len/3.6)):1;
    const on=frame.at(frame.len/(2*bays),ground(x,z)+1.1);
    const hits=sightline(scene,new Vector3(...frame.at(frame.len/(2*bays),on[1],.5)),
      new Vector3(...frame.at(frame.len/(2*bays),on[1],-.5)));
    assert.ok(hits.some(h=>h.object.material===materials.sash),String(b.serviceFront));
    assert.ok(!scene.children.some(mesh=>[materials.bay,materials.bayLit,materials.office].includes(mesh.material)));
  }
});
