import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkingCollision } from '../src/campus.js';
import { busPlaza } from '../src/bus-plaza.js';
import { garageSites } from '../src/garage.js';
import { campusMapView, directory, mapHit, nearbyPlace, northUpView, zoomMapView } from '../src/map.js';
import { diamondFrame } from '../src/playing-surfaces.js';
import { contains, ground, setTerrain, Surfaces } from '../src/geometry.js';
import { atlasTransform } from '../src/minimap.js';
import { frameScale } from '../src/frame-scale.js';
import { overheadHeight } from '../src/chase-camera.js';
import { groundDetails, terrain } from '../src/groundscape.js';
import { stairLayout } from '../src/stairways.js';
import { trackAprons } from '../src/running-track.js';
import { DoubleSide, MeshBasicMaterial, Raycaster, Scene, Vector3 } from '../vendor/three.module.min.js';

const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url));
const data=JSON.parse(asset('campus.json')),heights=asset('terrain.bin');
data.landscape=JSON.parse(asset('landscape.json'));
data.lamps.push(...data.landscape.lamps);
setTerrain({...data.terrain,cm:new Int16Array(heights.buffer,heights.byteOffset,heights.byteLength/2)});
const sites=garageSites(data),blocked=walkingCollision(data);
test('Danforth and South 40 inventory and all directory arrivals are walkable',()=>{
  for(const [district,total] of [['Danforth',88],['South 40',28]]){
    const ids=data.buildings.filter(b=>b.district===district).map(b=>b.inventory);
    assert.equal(new Set(ids).size,total);
  }
  const entries=directory(data,sites);
  assert.ok(entries.some(e=>e.name==='Parkside Café terrace'));
  for(const e of entries)assert.equal(e.deck==null?blocked(...e.pos):sites[e.deck].blocked(...e.pos),false,e.name);
});
test('the Millbrook map edge and the university directory resolve to a single footprint',()=>{
  const records=data.buildings.filter(b=>[b.name,...(b.aliases||[])].some(n=>/^Millbrook (Apts|Apartment) 4$/.test(n)));
  assert.equal(records.length,1);
  const [entry]=directory(data,sites).filter(e=>e.alias?.includes('Millbrook Apts 4'));
  assert.equal(entry.name,'Millbrook Apartment 4');
  assert.deepEqual(entry.p,records[0].p);
  assert.ok(data.buildings.filter(b=>Number.isInteger(b.storeys)&&b.storeys>0).length>=126);
});
test('the two parking decks have clear landings and solid walls, parked cars and columns',()=>{
  assert.equal(sites.length,2);
  for(const g of sites){
    for(const a of g.access){
      assert.equal(blocked(...a.surface),false,a.label);
      assert.equal(g.blocked(...a.landing),false,a.label);
      assert.ok(g.walkHeight(...a.landing)<ground(...a.landing)-3);
      assert.ok(g.overhead(...a.landing)>g.floor+2.2);
    }
    assert.equal(g.blocked(...data.bounds.slice(0,2)),true);
    for(const [x,z] of [...g.cars,...g.supports]) assert.equal(g.blocked(x,z),true);
  }
});
test('Olin path grade is continuous while the trench and gallery keep their levels',()=>{
  const profile=Array.from({length:9},(_,i)=>ground(-148+i,-26));
  assert.ok(Math.max(...profile)-Math.min(...profile)<.20);
  assert.ok(Math.min(...profile)>11.4);
  assert.ok(Math.abs(ground(354,-170)+9.1)<.05);
  assert.ok(Math.abs(ground(-18,-126)-6.1)<.05);
});
test('fitted roof faces cover each measured footprint including its interior courts',()=>{
  const area=r=>Math.abs(r.reduce((s,[x,z],i)=>{const q=r[(i+1)%r.length];return s+x*q[1]-q[0]*z;},0))/2;
  const net=p=>area(p.p)-(p.holes||[]).reduce((s,r)=>s+area(r),0);
  const fitted=data.buildings.filter(b=>b.facets);
  const meshes=data.buildings.filter(b=>b.surveyMesh), roofs=asset('roofs.bin');
  assert.equal(fitted.length+meshes.length,236);
  for(const name of ['Cupples I Hall','Cupples II Hall','Eads Hall','Gregg House','Zetcher House I']){
    const roof=fitted.find(b=>b.name===name);
    assert.ok(roof?.facets.some(f=>Math.hypot(...f.plane.slice(0,2))>.45),name);
  }
  for(const b of meshes){
    const [offset,v,t,rings]=b.roof;
    const verts=new Int16Array(roofs.buffer,roofs.byteOffset+offset,v*3),tri=new Uint16Array(roofs.buffer,roofs.byteOffset+offset+v*6,t*3);
    const [ox,oz]=b.roofOrigin,scale=b.roofScale||40,pt=i=>[ox+verts[i*3]/scale,oz+verts[i*3+2]/scale];
    assert.ok(Math.hypot(...pt(0).map((x,i)=>x-b.p[0][i]))<.025,b.name);
    assert.ok(rings.reduce((a,c)=>a+c,0)<=v);
    let covered=0;
    for(let i=0;i<t*3;i+=3)covered+=area([pt(tri[i]),pt(tri[i+1]),pt(tri[i+2])]);
    assert.ok(Math.abs(covered-net(b))/net(b)<.001,b.name);
  }
  for(const b of fitted){
    assert.ok(b.facets.every(f=>f.plane.length===3 && f.plane.every(Number.isFinite)));
    const error=Math.abs(b.facets.reduce((s,f)=>s+net(f),0)-net(b));
    assert.ok(error/Math.max(1,net(b))<.0005,b.name);
  }
});
test('the clocktower can be found by either spelling and reached from the Shepley sidewalk',()=>{
  const entries=directory(data,sites),clock=entries.find(e=>e.name==='South 40 Clocktower');
  assert.match(clock.alias,/clock tower/);
  assert.deepEqual(clock.pin,[-563.42,288.54]);
  assert.equal(mapHit(entries,clock.pin,1),clock);
  assert.equal(nearbyPlace(entries,clock.pos,null),clock);
  assert.equal(blocked(...clock.pin),true);assert.equal(blocked(...clock.pos),false);
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    assert.equal(blocked(clock.pin[0]+3.35*Math.cos(a),clock.pin[1]+3.35*Math.sin(a)),false);
  }
  assert.ok(data.landscape.tactile.length>100);
});

test('surveyed pitches rise continuously to the flat decks and the theatre fly tower',()=>{
  function face(name,p){
    const b=data.buildings.find(b=>b.name===name);
    const f=b.facets.find(f=>contains(...p,f.p)&&!f.holes?.some(h=>contains(...p,h)));
    assert.ok(f,`${name} at ${p}`);
    return {f,y:f.plane[0]*p[0]+f.plane[1]*p[1]+f.plane[2]};
  }
  for(const [name,a,b,rise] of [
    ['Danforth University Center',[-381.06,74],[-380.91,72.86],1.15],
    ['Umrath Hall',[-285.37,5.02],[-285.18,3.53],1.54],
    ['Scott Rudolph Hall',[143.90,-146.33],[143.53,-143.35],3.01],
    ['Gregg House',[-577.41,237.69],[-576.04,238.15],1.68],
    ['Mallinckrodt Student Center',[-330.29,65.06],[-332.55,63.09],.98],
  ]){
    const lo=face(name,a),hi=face(name,b);
    assert.equal(lo.f,hi.f,name);
    assert.ok(Math.abs(hi.y-lo.y-rise)<.2,name);
  }
  assert.equal(face('Danforth University Center',[-395,10]).f.finish,'whiteDeck');
  assert.equal(face('Gregg House',[-563.55,220.16]).f.finish,'whiteDeck');
  assert.equal(face('Zetcher House I',[-606.88,330.44]).f.finish,'darkDeck');
  const theatre='Mallinckrodt Student Center';
  assert.equal(face(theatre,[-316,69]).f.finish,'whiteDeck');
  assert.equal(face(theatre,[-276,77]).f.finish,'darkDeck');
  assert.ok(face(theatre,[-330.29,65.06]).y>face(theatre,[-316,69]).y+5);
});

test('the bus shelter and the Bowles seating share their visible and walkable levels',()=>{
  const bus=busPlaza(data.landscape.mallinckrodt),entries=directory(data,sites);
  const stop=entries.find(e=>e.alias?.includes('bus station'));
  assert.equal(stop.name,'Mallinckrodt Bus Plaza');
  assert.equal(mapHit(entries,bus.aim,1),stop);
  const top=overheadHeight(data);
  assert.ok(top(...bus.aim)>bus.roofBase+2 && top(...bus.aim)<bus.roofBase+2.3);
  assert.equal(top(...bus.point(0,-2.5)),Infinity);
  assert.equal(blocked(...bus.point(bus.bus.u,bus.bus.v)),true);
  for(const p of [stop.pos,bus.point(0,-2.5),bus.point(1,-5.9)])assert.equal(blocked(...p),false);
  const mat=new MeshBasicMaterial(),walk=groundDetails(new Scene(),new Proxy({}, {get:()=>mat}),data,undefined,bus);
  assert.ok(Math.abs(walk(...bus.point(0,-2.5))-bus.deck(0,-2.5))<.02);
  assert.equal(walk.stairs.rows.length,21);
  for(const row of walk.stairs.rows){
    const [x,z]=row.p.reduce(([u,v],[x,z])=>[u+x/4,v+z/4],[0,0]);
    assert.ok(Math.abs(walk(x,z)-row.height(x,z))<.008);
  }
  for(const planter of walk.stairs.planters)assert.equal(blocked(planter.x,planter.z),true);
});
test('the mapped South 40 stair climbs to the level terrace and its directory arrival',()=>{
  const terrace=data.landscape.terrace,arrival=directory(data,sites).find(e=>e.name==='South 40 dining terrace');
  const mat=new MeshBasicMaterial();
  const walkHeight=groundDetails(new Scene(),new Proxy({}, {get:()=>mat}),data);
  const path=[...terrace.stair,[-584.3,261.6],[-585.8,264.9],arrival.pos];
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],[endX,endZ]=path[i];
    const steps=Math.ceil(Math.hypot(endX-x,endZ-z)/.12);
    let previous=walkHeight(x,z);
    for(let j=1;j<=steps;j++){
      const px=x+(endX-x)*j/steps,pz=z+(endZ-z)*j/steps,h=walkHeight(px,pz);
      assert.equal(blocked(px,pz),false);
      assert.ok(Math.abs(h-previous)<.18,`Step at ${px}, ${pz}`);
      previous=h;
    }
  }
  assert.equal(walkHeight(...arrival.pos),terrace.level);
  assert.ok(walkHeight(...arrival.pos)-walkHeight(...path[0])>2.4);
});
test('round map centers fractional coordinates and rotates continuously across north at every size',()=>{
  const streets=northUpView(2200,1787,data.bounds);
  const apply=([a,b,c,d,x,y],p)=>[a*p[0]+c*p[1]+x,b*p[0]+d*p[1]+y];
  for(const width of [90,128,148,198]){
    for(const x of [-1039,142.53,529.8]){
      const p=streets.point([x,-37.21]),north=streets.point([x,-38.21]),k=width/113;
      const at=yaw=>atlasTransform(...p,k/streets.k,yaw,width/2);
      for(const angle of [-Math.PI,0,.31,Math.PI,10*Math.PI]){
        const center=apply(at(angle),p);
        assert.ok(Math.hypot(center[0]-width/2,center[1]-width/2)<1e-9);
        const n=apply(at(angle),north);
        assert.ok(Math.abs(n[0]-center[0]-k*Math.sin(angle))<1e-8);
        assert.ok(Math.abs(n[1]-center[1]+k*Math.cos(angle))<1e-8);
      }
      const a=apply(at(Math.PI-.001),north),b=apply(at(-Math.PI+.001),north);
      assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.004);
    }
  }
});
test('the expanded map fits the whole campus, rotates landmarks and inverts clicks at either compass setting',()=>{
  const entries=directory(data,sites);
  const place=name=>entries.find(e=>e.name===name);
  const brookings=place('Brookings Hall'),lopata=place('Lopata Hall'),dardick=place('Dardick House');
  for(const [width,height] of [[820,440],[344,300],[310,510]]){
    for(const clockwise of [true,false]){
      const view=campusMapView(width,height,data.bounds,clockwise);
      const [west,north,east,south]=data.bounds;
      for(const x of [west,east])for(const z of [north,south]){
        const [px,py]=view.point([x,z]);
        assert.ok(px>=-1e-8 && py>=-1e-8 && px<=width+1e-8 && py<=height+1e-8);
      }
      const [x,z]=brookings.pin,[px,py]=view.point(brookings.pin);
      const n=view.point([x,z-100]),e=view.point([x+100,z]);
      if(clockwise){
        assert.equal(n[1],py);assert.ok(n[0]>px);
        assert.equal(e[0],px);assert.ok(e[1]>py);
        assert.ok(view.point(lopata.pin)[0]>px && view.point(dardick.pin)[0]<px);
      }else{
        assert.equal(n[0],px);assert.ok(n[1]<py);
        assert.equal(e[1],py);assert.ok(e[0]>px);
        assert.ok(view.point(lopata.pin)[1]<py && view.point(dardick.pin)[1]>py);
      }
      for(const q of [brookings,lopata,dardick]){
        assert.equal(mapHit(entries,view.world(view.point(q.pin)),view.k),q);
      }
    }
  }
});
test('render scale ignores isolated delays and adapts to sustained frame times with slow recovery',()=>{
  const controller=frameScale(1.5);
  const run=(ms,n)=>Array.from({length:n},()=>controller.sample(ms)).filter(x=>x!==undefined);
  assert.deepEqual(run(16.67,89),[]);
  assert.deepEqual(run(110,1),[]);
  const reduced=run(33.4,180);
  assert.ok(reduced.length>=2 && reduced.every((v,i)=>v>=.8 && (!i||v<reduced[i-1])));
  controller.sample(5000);
  assert.deepEqual(run(16.67,240),[]);
  assert.ok(run(16.67,600).length>0);
});

test('track lanes encircle the field and the two diamonds have walkable, regulation basepaths',()=>{
  const track=data.landscape.areas.find(a=>a.kind==='track'),field=data.landscape.areas.find(a=>a.name==='Francis Olympic Field');
  assert.equal(track.lanes,8);assert.ok(contains(...field.pin,track.holes[0]));
  for(const area of data.landscape.areas.filter(a=>a.home)){
    const {point,base}=diamondFrame(area);
    assert.equal(base,area.kind==='baseball'?27.43:18.29);
    for(const p of [point(0,0),point(base,0),point(base,base),point(0,base)]){
      assert.ok(contains(...p,area.p),area.name);assert.equal(blocked(...p),false,area.name);
    }
  }
  const entries=directory(data,sites),swamp=entries.find(e=>e.name==='The Swamp');
  assert.equal(nearbyPlace(entries,swamp.pos,swamp),swamp);assert.equal(nearbyPlace(entries,swamp.pin,null),swamp);
});

test('the running surface preserves the field-event aprons, grass infield and outer edge',()=>{
  const track=data.landscape.areas.find(a=>a.kind==='track');
  const {mask,region}=trackAprons(track);
  const [west,north,w,h]=region.toArray(),bytes=mask.image.data;
  let inside=0,outside=0;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=west+i+.5,z=north+j+.5;
    const inTrack=contains(x,z,track.p)&&!track.holes.some(r=>contains(x,z,r));
    const ink=bytes[j*w+i];
    if(Math.abs(ink-127.5)<=.5)continue;
    assert.equal(ink>127.5,inTrack);
    if(inTrack)inside++;else outside++;
  }
  assert.ok(inside>3000 && outside>3000);
});

test('Francis grandstand treads and aisles match walking height and clear both terrain detail levels',()=>{
  const c=Math.cos(.118),s=Math.sin(.118),p=(u,v)=>[-740.1+u*c-v*s,54.72+u*s+v*c];
  const g=data.terrain;
  const site={...data,stairs:[],buildings:[],terrain:{...g,x:g.x+8*Math.floor((-752-g.x)/8),
    z:g.z+8*Math.floor((40-g.z)/8),w:73,h:29}};
  const stairs=stairLayout(site),floorScene=new Scene(),landScene=new Scene(),mesh=new Surfaces();
  const m=new Proxy({}, {get:(cache,k)=>cache[k]??=new MeshBasicMaterial({side:DoubleSide})});
  const floor=groundDetails(new Scene(),m,site,stairs);
  stairs.stand.build(mesh,m);mesh.finish(floorScene);floorScene.updateMatrixWorld(true);
  const update=terrain(landScene,m,site,[],stairs);
  landScene.updateMatrixWorld(true);
  const ray=new Raycaster(),down=new Vector3(0,-1,0);
  function hits(scene,x,z,y,range){
    ray.set(new Vector3(x,y,z),down);ray.far=range;
    return ray.intersectObjects(scene.children);
  }
  const aisle=113.9/6+.45;
  const checks=[.4,5,aisle,66,113.55].flatMap(u=>
    [-5.8,-4.1,...Array.from({length:11},(_,i)=>[i+.22,i+.82]).flat().map(t=>-2.8+t*1.08),9.25,10.6].map(v=>p(u,v)));
  for(const camera of [{x:-680,z:55},{x:0,z:650}]){
    update(camera);
    for(const [x,z] of checks){
      const y=floor(x,z),hit=hits(floorScene,x,z,y+.05,.1)[0];
      assert.ok(hit && Math.abs(hit.point.y-y)<.0003,`tread at ${x}, ${z}`);
      assert.equal(hits(landScene,x,z,25,16).length,0,`terrain inside deck at ${x}, ${z}`);
    }
    for(const v of [-6.15,11.1]){
      const [x,z]=p(52,v);
      assert.ok(Math.abs(hits(landScene,x,z,25,16)[0].point.y-ground(x,z))<.001);
    }
  }
  let previous;
  for(let v=-6;v<10.9;v+=.085){
    const [x,z]=p(aisle,v),y=floor(x,z);
    assert.equal(blocked(x,z),false,`aisle at ${v}`);
    if(previous!==undefined)assert.ok(Math.abs(y-previous)<.19);
    previous=y;
  }
  assert.ok(blocked(...p(7,-2.8+.59))); // bench
  assert.ok(blocked(...p(113.9/6,.44))); // aisle rail
});
test('zoom and pan preserve map picking at both compass bearings',()=>{
  const entries=directory(data,sites),destination=entries.find(e=>e.name==='South 40 Sand Volleyball Court');
  for(const rotated of [true,false])for(const zoom of [1,1.6,6]){
    const view=zoomMapView(campusMapView(472,383,data.bounds,rotated),[-724,402],zoom);
    const point=view.world(view.point(destination.pin));assert.ok(Math.hypot(...point.map((v,i)=>v-destination.pin[i]))<1e-9);
    assert.equal(mapHit(entries,point,view.k),destination);
  }
});
test('the outdoor fixtures are solid and the bicycle canopies remain open through the middle',()=>{
  const overhead=overheadHeight(data);
  for(const [,x,z] of data.landscape.fixtures)assert.ok(blocked(x,z));
  for(const [,x,z] of data.landscape.canopies){
    assert.ok(!blocked(x,z));
    assert.ok(Math.abs(overhead(x,z)-ground(x,z)-2.21)<.01);
  }
  for(const {line} of data.landscape.fences){const [a,b]=line;assert.ok(blocked((a[0]+b[0])/2,(a[1]+b[1])/2));}
});

test('parked bicycles sit beside mapped rack hoops and mapped directory and transit signs are solid',()=>{
  const hoops=data.racks.flatMap(([x,z,a,n])=>Array.from({length:n},(_,i)=>{
    const along=(i-(n-1)/2)*1.04;
    return [x+along*Math.cos(a),z-along*Math.sin(a)];
  }));
  const {bicycles,streetSites}=data.landscape;
  assert.ok(bicycles.length>=80);
  for(const [x,z] of bicycles){
    assert.ok(hoops.some(([a,b])=>Math.hypot(x-a,z-b)<.18),`unattached bicycle at ${x}, ${z}`);
    assert.ok(blocked(x,z));
  }
  for(const {kind,p,ref,name} of streetSites){
    assert.ok(blocked(...p),kind);
    if(kind==='bus_stop'){assert.match(ref,/^\d+$/);assert.ok(name);}
  }
});
