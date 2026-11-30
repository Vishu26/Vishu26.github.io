import { clamp, contains, ground, SiteGrid } from "./geometry.js";
import { quadVault, severTower } from './hilltop-passages.js';
import { arcadeCeiling, arcadeHeadroom } from './quad-arcade.js';
import { greenHeadroom } from './engineering-gateway.js';
import { beaumontStage, isBeaumont } from './beaumont.js';
import { parksideShadeTables, shadeCorners, shadePoint } from './outdoors.js';
import { busPlaza } from './bus-plaza.js';

// Public passages and the space beneath walkways share the player's ground profile.
export function overheadHeight(data) {
  const surfaces=[];
  const bus=busPlaza(data.landscape?.mallinckrodt);
  if(bus)surfaces.push({p:bus.roof,span:bus.roofBase+2.15});
  for(const b of data.buildings) {
    if(isBeaumont(b))surfaces.push({p:b.p,headroom:beaumontStage().ceiling});
    const lid=b.arcade?arcadeCeiling():null;
    if(b.arcade||b.name==='January Hall'||b.name==='Busch Hall'){
      const vault=quadVault(b.arcade?'duncker':b.name==='January Hall'?'january':'busch');
      surfaces.push({p:vault.p,headroom:vault.headroom});
    }
    for(const part of b.passages || []) {
      const high=Math.max(...part.p.map(v=>ground(...v)));
      const span=lid??(b.name==='January Hall'?quadVault('january').ceiling:b.name==="Lopata Hall" ? b.galleryFloor+12.5 : high+(b.name==="Brookings Hall" ? 2.55 : 3.2));
      surfaces.push({p:part.p,span:part.ceiling??span,headroom:b.arcade?(x,z)=>arcadeHeadroom(x,z,lid):part.kind==='greenArch'?greenHeadroom:null});
    }
    for(const [a,c] of b.portals || []) {
      const length=Math.hypot(c[0]-a[0],c[1]-a[1]);
      if(length<.15)continue;
      const dx=(c[1]-a[1])*.22/length,dz=(a[0]-c[0])*.22/length;
      surfaces.push({p:[[a[0]+dx,a[1]+dz],[c[0]+dx,c[1]+dz],[c[0]-dx,c[1]-dz],[a[0]-dx,a[1]-dz]],
        span:Math.max(ground(...a),ground(...c))+(length>2.7 && length<4.1 ? 2.12 : 2.69)});
    }
  }
  for(const p of data.bridges || []){
    const tower=severTower(p);
    surfaces.push({p,span:Math.max(...p.map(v=>ground(...v)))+3.65,headroom:tower?.headroom});
  }
  for(const [,x,z,yaw,length,width] of data.landscape?.canopies||[]){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const p=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
      const u=i*length/2,v=j*width/2;return [x+c*u+s*v,z-s*u+c*v];
    });
    // The crossbeams set the usable headroom beneath the sloping shelter roof.
    surfaces.push({p,span:ground(x,z)+2.21});
  }
  for(const [x,z] of parksideShadeTables)
    surfaces.push({p:shadeCorners.map(([u,v])=>shadePoint(x,z,u,v)),span:ground(x,z)+2.84});
  const rings = surfaces.map(({p,span,headroom}) => ({
    p,span,headroom,left: Math.min(...p.map(v => v[0])), right: Math.max(...p.map(v => v[0])),
    near: Math.min(...p.map(v => v[1])), far: Math.max(...p.map(v => v[1])),
  }));
  const bySite=new SiteGrid();
  for(const r of rings)bySite.add(r,r.left,r.near,r.right,r.far);
  return (x,z) => {
    let lowest=Infinity;
    for(const r of bySite.at(x,z)) if(x>=r.left && x<=r.right && z>=r.near &&
      z<=r.far && contains(x,z,r.p)) lowest=Math.min(lowest,r.headroom?r.headroom(x,z):r.span);
    return lowest;
  };
}

// Trace the camera boom with enough clearance for the near clipping plane.
// Retraction is immediate when turning at a corner. The return to full length is damped.
export function chaseView(player, yaw, pitch, bike, previous, dt, campus, eyeDrop = 0) {
  const {x,y,z} = player, sin = Math.sin(yaw), cos = Math.cos(yaw);
  const pivot = y + (bike ? 1.43 : 1.39 - eyeDrop);
  const angle = clamp(.28 - pitch, -.32, 1.12);
  const desired = bike ? 4.25 : 3.45;
  const horizontal = Math.cos(angle), vertical = Math.sin(angle);
  let clear = desired;
  const count = Math.ceil(desired / .15);
  for (let i = 1; i <= count; i++) {
    const d = desired * i / count;
    const cx = x + sin * d * horizontal, cz = z + cos * d * horizontal;
    const cy = pivot + d * vertical, floor = campus.walkHeight(cx,cz);
    if (cy < floor + .22 || cy > campus.overhead(cx,cz)-.12 ||
        campus.blocked(cx,cz) || campus.blocked(cx + cos*.14,cz - sin*.14) ||
        campus.blocked(cx - cos*.14,cz + sin*.14)) {
      clear = desired * (i-1) / count;
      break;
    }
  }
  const distance = previous == null || clear <= previous ? clear :
    clear + (previous-clear) * Math.exp(-5.5*dt);
  const inset = clamp((.85-distance)/.85,0,1);
  const cx=x+sin*distance*horizontal,cz=z+cos*distance*horizontal;
  return {
    x:cx, y:Math.min(pivot+distance*vertical+.22*inset,campus.overhead(cx,cz)-.12), z:cz,
    aimX:x-sin*.64, aimY:pivot+Math.tan(pitch-.10)*.64, aimZ:z-cos*.64,
    distance, showStudent:distance > .80,
  };
}
