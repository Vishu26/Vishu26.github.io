import { parkedCars } from './parked-cars.js';
import * as T from '../vendor/three.module.min.js';
import { contains, ground, Surfaces, SiteGrid, block, column, bake } from './geometry.js';

const axis=.124, c=Math.cos(axis), s=Math.sin(axis);
const toSite=(x,z)=>[x*c-z*s,x*s+z*c];
const toGrid=([x,z])=>[x*c+z*s,-x*s+z*c];
const solidInside=(g,x,z)=>contains(x,z,g.p) && !(g.holes||[]).some(h=>contains(x,z,h));
function nearestInside(g,at,avoid=[]) {
  for (let r=0;r<=14;r+=.65) for(let j=0;j<24;j++) {
    const a=j*Math.PI/12,x=at[0]+r*Math.cos(a),z=at[1]+r*Math.sin(a);
    if ([[0,0],[.75,0],[-.75,0],[0,.75],[0,-.75]].every(([u,v])=>solidInside(g,x+u,z+v)) && avoid.every(p=>Math.hypot(p[0]-x,p[1]-z)>1.3)) return [x,z];
  }
  throw Error(`No walkable landing at ${g.name}`);
}
const layouts=new WeakMap();
export function garageSites(data) {
  if(layouts.has(data))return layouts.get(data);
  const sites=data.garages.map((g,id)=>{
    const east=g.name.startsWith('East');
    const access=g.access.map((p,i)=>({...p,label:east?(i===0?'Forest Park Parkway entrance':'Forsyth Boulevard entrance'):'Central garage entrance',type:'portal'}));
    if(east) access.push({surface:[147.39,-36.59],door:[142.53,-37.2],label:'Tisch Park elevator',type:'lift'});
    const floor=Math.min(...g.p.map(p=>ground(...p)),...access.map(a=>ground(...a.door)))-5.1;
    const center=east?[196,7]:[-389,10];
    const supports=[],stalls=[],origin=toGrid(center), corners=g.p.map(toGrid);
    const ux=corners.map(p=>p[0]-origin[0]), vz=corners.map(p=>p[1]-origin[1]);
    const at=(x,z)=>toSite(x+origin[0],z+origin[1]);
    for(let row=Math.floor(Math.min(...vz)/16);row<=Math.ceil(Math.max(...vz)/16);row++){
      const z=row*16;
      for(let t=Math.floor(Math.min(...ux)/2.7);t<=Math.ceil(Math.max(...ux)/2.7);t++){
        const x=t*2.7;
        for(const side of [-1,1]){
          const pts=[[x,z],[x+2.7,z],[x+2.7,z+side*4.8],[x,z+side*4.8]].map(p=>at(...p));
          if(pts.every(p=>solidInside(g,...p)) && access.every(a=>Math.hypot(a.door[0]-pts[0][0],a.door[1]-pts[0][1])>6))stalls.push(pts);
        }
        const p=at(x,z);
        if(t%3===0 && [[-.8,-.8],[.8,.8]].every(([dx,dz])=>solidInside(g,p[0]+dx,p[1]+dz)) && access.every(a=>Math.hypot(a.door[0]-p[0],a.door[1]-p[1])>5))supports.push(p);
      }
    }
    for(const a of access){
      const dx=a.type==='lift'?c:a.door[0]-center[0],dz=a.type==='lift'?s:a.door[1]-center[1],length=Math.hypot(dx,dz);
      a.exitTarget=[a.surface[0]+dx/length*6,a.surface[1]+dz/length*6];
      const inward=a.type==='lift'?[a.door[0]+4.9*c,a.door[1]+4.9*s]:a.door;
      a.landing=nearestInside(g,inward,supports);
    }
    const cars=[];
    for(const [i,pts] of stalls.entries()){
      const chance=Math.sin((i+51)*(id+17)*12.9898)*43758.5453;
      if(chance-Math.floor(chance)>.24)continue;
      const x=pts.reduce((v,p)=>v+p[0]/4,0),z=pts.reduce((v,p)=>v+p[1]/4,0);
      if(access.some(a=>Math.hypot(x-a.landing[0],z-a.landing[1])<6.3))continue;
      cars.push([x,z,Math.atan2(pts[3][0]-pts[0][0],pts[3][1]-pts[0][1])]);
    }
    const lift=access.find(a=>a.type==='lift');
    const carsBySite=new SiteGrid(12),postsBySite=new SiteGrid(12);
    for(const p of cars)carsBySite.add(p,p[0]-2.6,p[1]-2.6,p[0]+2.6,p[1]+2.6);
    for(const p of supports)postsBySite.add(p,p[0]-.54,p[1]-.54,p[0]+.54,p[1]+.54);
    const blocked=(x,z)=>!solidInside(g,x,z)||(lift && Math.abs((x-lift.door[0])*c+(z-lift.door[1])*s)<1.58 && Math.abs(-(x-lift.door[0])*s+(z-lift.door[1])*c)<1.26)||carsBySite.at(x,z).some(([cx,cz])=>Math.abs(c*(x-cx)+s*(z-cz))<1.04 && Math.abs(-s*(x-cx)+c*(z-cz))<2.25)||postsBySite.at(x,z).some(p=>Math.abs(x-p[0])<.54 && Math.abs(z-p[1])<.54);
    return {...g,id,access,supports,stalls,cars,center,floor,blocked,walkHeight:()=>floor,overhead:()=>floor+4.2};
  });
  layouts.set(data,sites);
  return sites;
}
function sign(text,bg='#245343') {
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=128;const ctx=canvas.getContext('2d');
  ctx.fillStyle=bg;ctx.fillRect(0,0,640,128);ctx.fillStyle='#fbf7e8';ctx.font='600 52px Helvetica, Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,320,66,606);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;return new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:.23,roughness:.69});
}
function plaque(group,mat,x,y,z,width,yaw) {
  const face=new T.Mesh(new T.PlaneGeometry(width,width/5),mat);face.position.set(x,y,z);face.rotation.y=yaw;group.add(face);
}
export function garageEntrances(scene,sites,m) {
  const fixtures=new T.Group();
  for (const site of sites){
    const plate=sign(site.id===0?'East End Garage':'Danforth Underground');
    for(const a of site.access){const [x,z]=a.door;const h=ground(x,z),group=new T.Group();group.position.set(x,h,z);fixtures.add(group);
      if(a.type==='lift'){
        group.rotation.y=-axis;
        for(const dx of [-1.08,1.08])for(const dz of [-1,1])block(group,m.rail,dx,1.45,dz,.10,2.9,.10);
        block(group,m.galleryGlass,0,1.45,0,2.1,2.85,1.9);block(group,m.ashlar,0,2.91,0,2.45,.19,2.27);
        for(const dx of [-.41,.41])block(group,m.handleMetal,1.085,1.12,dx,.075,2.22,.80);
        plaque(group,sign('P  ↓   Elevator'),1.135,2.55,0,2,Math.PI/2);
      }else{
        group.rotation.y = site.id===0 ? (a.door[1]<0?Math.PI:0)-axis : -Math.PI/2-axis;
        for(const dx of [-3.25,3.25]) block(group,m.cloisterWall,dx,1.53,0,.36,3.22,2.85,2);
        block(group,m.cloisterWall,0,3.14,0,6.86,.45,2.85,2);plaque(group,plate,0,3.13,1.44,3.45,0);
        for(const dx of [-2.62,2.62])column(group,m.rail,dx,.45,1.25,.074,.09,.9,10);
      }
    }
  }
  bake(fixtures,scene);
  const lift=sites.flatMap(g=>g.access).find(a=>a.type==='lift');
  return (x,z)=>Boolean(lift && Math.abs(c*(x-lift.door[0])+s*(z-lift.door[1]))<1.16 &&
    Math.abs(-s*(x-lift.door[0])+c*(z-lift.door[1]))<1.08);
}
function stripe(surf,mat,a,b,y,w=.11){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!len)return;const dx=(b[1]-a[1])*w/(2*len),dz=(a[0]-b[0])*w/(2*len);
  surf.quad(mat,[a[0]+dx,y,a[1]+dz],[b[0]+dx,y,b[1]+dz],[b[0]-dx,y,b[1]-dz],[a[0]-dx,y,a[1]-dz]);
}
function floorShadows(site) {
  const xs=site.p.map(p=>p[0]),zs=site.p.map(p=>p[1]);
  const x=Math.floor(Math.min(...xs)),z=Math.floor(Math.min(...zs)),k=4;
  const w=Math.ceil(Math.max(...xs)-x),h=Math.ceil(Math.max(...zs)-z);
  const canvas=document.createElement('canvas');canvas.width=w*k;canvas.height=h*k;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(k,k);ctx.translate(-x,-z);
  function shade(cx,cz,yaw,rx,rz,opacity){
    ctx.save();ctx.translate(cx,cz);ctx.rotate(-yaw);ctx.scale(rx,rz);
    const g=ctx.createRadialGradient(0,0,.14,0,0,1);g.addColorStop(0,`rgba(0,0,0,${opacity})`);g.addColorStop(.64,`rgba(0,0,0,${opacity*.67})`);g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  for(const [cx,cz,yaw] of site.cars)shade(cx,cz,yaw,1.38,2.87,.78);
  for(const [cx,cz] of site.supports)shade(cx,cz,0,1.2,1.25,.43);
  const texture=new T.CanvasTexture(canvas);texture.flipY=false;
  return {map:{value:texture},bounds:{value:new T.Vector4(x,z,w,h)}};
}
export function buildGarage(site,m) {
  const scene=new T.Scene();scene.background=new T.Color(0x777a72);scene.fog=new T.FogExp2(0x8a8c80,.0055);
  const floor=site.floor,high=floor+4.6,surf=new Surfaces(),fixtures=new T.Group();
  const slab=new T.MeshStandardMaterial({color:0xbdbbb5,map:m.concrete.map,normalMap:m.concrete.normalMap,normalScale:new T.Vector2(.12,.12),roughness:.77,side:T.DoubleSide});
  const formwork=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`float grain=dot(texture2D(map,vMapUv).rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb*=.78+.51*grain;`);};
  slab.onBeforeCompile=formwork;const lid=slab.clone();lid.onBeforeCompile=formwork;lid.color.set(0xb0afaa);const paint=new T.MeshStandardMaterial({color:0xf1e6ca,roughness:.84,side:T.DoubleSide});
  const well=site.access.find(a=>a.type==='lift');
  const circle=well?Array.from({length:48},(_,i)=>[well.door[0]+4.4*Math.cos(i*Math.PI/24),well.door[1]+4.4*Math.sin(i*Math.PI/24)]):null;
  const shade=floorShadows(site),deckSlab=slab.clone();
  deckSlab.onBeforeCompile=shader=>{
    formwork(shader);
    Object.assign(shader.uniforms,{parkingShade:shade.map,deckBounds:shade.bounds});
    shader.vertexShader='varying vec2 slabPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nslabPoint=position.xz;');
    shader.fragmentShader='varying vec2 slabPoint; uniform sampler2D parkingShade; uniform vec4 deckBounds;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\ndiffuseColor.rgb*=texture2D(parkingShade,(slabPoint-deckBounds.xy)/deckBounds.zw).r;');
  };
  surf.polygon(deckSlab,site.p,site.holes||[],()=>floor,5);surf.polygon(lid,site.p,[...site.holes||[],...circle?[circle]:[]],()=>high,4);
  let aperture;
  if(circle){
    surf.walls(lid,circle,high,high+2.8);aperture=new T.MeshBasicMaterial({color:0x9da8a8,side:T.DoubleSide});surf.polygon(aperture,circle,[],()=>high+2.83);
    for(let i=0;i<circle.length;i+=8){const a=circle[i],b=circle[(i+24)%circle.length];surf.tube(m.frame,[a[0],high+2.7,a[1]],[b[0],high+2.7,b[1]],.045,6);}
  }
  for(const ring of [site.p,...site.holes||[]])surf.walls(lid,ring,floor,high,4);
  for(const [a,b,c,d] of site.stalls){stripe(surf,paint,a,d,floor+.014);stripe(surf,paint,c,d,floor+.014);}
  const code=sign('P1','#52665b'),exit=sign('↑   EXIT','#246443');
  for(const [i,[x,z]] of site.supports.entries()){
    const p=new T.Group();p.position.set(x,floor,z);p.rotation.y=-axis;fixtures.add(p);
    block(p,lid,0,2.27,0,.62,4.54,.64,2);block(p,slab,0,4.27,0,1.38,.62,1.39,2);
    if(i%3===0)plaque(p,code,0,2.32,.327,.58,0);
    // Light strips and formwork follow the column grid on both sides of each aisle.
    for(const dz of [-2.6,2.6]){block(p,m.frame,0,4.43,dz,2.1,.15,.24);block(p,m.ceilingLight,0,4.34,dz,2.02,.055,.17);}
    if(site.supports.some(q=>Math.hypot(q[0]-x-8.1*c,q[1]-z-8.1*s)<.2))block(p,lid,4.05,4.34,0,8.1,.5,.42,2);
  }

  for(const a of site.access){const [x,z]=a.landing; const g=new T.Group();g.position.set(x,floor,z);g.rotation.y=-axis;fixtures.add(g);
    // A sign is visible from either side of the walk to the exit.
    plaque(g,exit,0,3.48,0,2.6,0);plaque(g,exit,0,3.48,-.03,2.6,Math.PI);
    if(a.type==='lift'){
      const d=new T.Group();const [u,v]=toGrid([a.door[0]-x,a.door[1]-z]);d.position.set(u,0,v);g.add(d);
      block(d,lid,0,2.25,0,2.9,4.5,2.25,2);for(const dx of [-.47,.47])block(d,m.handleMetal,1.47,1.19,dx,.08,2.38,.92);
      plaque(d,sign('Tisch Park  ↑'),1.52,2.67,0,2.2,Math.PI/2);
      for(let i=0;i<12;i++) {const angle=i*2*Math.PI/12;const dx=Math.cos(angle)*4,dz=Math.sin(angle)*4;if(solidInside(site,x+dx,z+dz))column(g,m.ceilingLight,dx,4.43,dz,.11,.11,.10);}
    }

  }
  surf.finish(scene);bake(fixtures,scene);
  scene.add(new T.HemisphereLight(0xfff9ef,0x979ca0,1.05),new T.AmbientLight(0xf0eee8,.26));const key=new T.DirectionalLight(0xfff3df,.74);key.position.set(-18,26,9);scene.add(key);
  parkedCars(scene,site.cars,floor,m);
  const fixed=site.supports.map(([x,z])=>[x+2.6*s,z-2.6*c]).concat(site.access.map(a=>a.landing));
  const lamps=Array.from({length:3},()=>new T.PointLight(0xffeed5,61,19,2));scene.add(...lamps);
  const daylight=new T.PointLight(0xe1edff,0,28,2);if(well){daylight.position.set(well.door[0],high,well.door[1]);scene.add(daylight);}
  let lastX=Infinity,lastZ=Infinity;
  return {scene,follow(x,z,altitude){
    if(well){const day=T.MathUtils.smoothstep(altitude,-6,12);daylight.intensity=day*175;aperture.color.setScalar(.042+day*1.6);}
    if(Math.hypot(x-lastX,z-lastZ)<1.5)return;lastX=x;lastZ=z;
    const near=fixed.map(p=>[p,(p[0]-x)**2+(p[1]-z)**2]).sort((a,b)=>a[1]-b[1]);
    lamps.forEach((lamp,i)=>{const [pt]=near[i];lamp.position.set(pt[0],high-.3,pt[1]);});
  }};
}
