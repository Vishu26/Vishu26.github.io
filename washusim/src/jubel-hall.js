import { ground } from './geometry.js';
import { casing, panel, wallToEave } from './openings.js';

const c = Math.cos(.124), s = Math.sin(.124);
const origin = [216.67, -49.33];
const site = (u,y,v) => [origin[0]+c*u-s*v,y,origin[1]+s*u+c*v];
const local = ([x,,z]) => [(x-origin[0])*c+(z-origin[1])*s, (z-origin[1])*c-(x-origin[0])*s];
const elevations = [
  {v:7.71, out:1, bays:[13.30,20.00,26.70,33.40,40.10,46.80,52.00]},
  {v:-19.62, out:-1, bays:[13.30,20.00,26.70,33.40,40.10,46.80]},
];
const floors = [[-.62,2.13],[3.80,6.63],[7.77,10.65]];
const halfWidth = center => center===52 ? 1.04 : 2.25;

// Cut the photographed window groups in the actual stepped perimeter. Some
// surveyed jogs divide a single bay into four different wall segments.
export function jubelWall(surfaces,m,frame,roof,bottom) {
  const {at,len}=frame, [u,v]=local(at(len/2,0));
  const side=elevations.find(e=>Math.abs(v-e.v)<.86 && u>9.55 && u<(e.out===1?53.85:50.85));
  const stairFront=Math.abs(v-1.02)<.08 && u> -4.34 && u<0;
  const stairReturn=u< -4.3 && v> -8.3 && v<1.03 && Math.abs(u-(-4.3+(v-1.02)*.39))<.15;
  if(!side && !stairFront && !stairReturn)return false;
  const holes=[];
  if(side){
    const [start]=local(at(0,0)), [end]=local(at(len,0));
    for(const center of side.bays){
      const half=halfWidth(center);
      if(Math.abs(end-start)<.001){
        if(Math.abs(u-center)<half)for(const [y,t] of floors)holes.push({l:0,r:len,y,t});
        continue;
      }
      const ends=[center-half,center+half].map(value=>(value-start)*len/(end-start)).sort((a,b)=>a-b);
      const l=Math.max(0,ends[0]),r=Math.min(len,ends[1]);
      if(r>l)for(const [y,t] of floors)holes.push({l,r,y,t});
    }
  }
  // Stair glazing and its continuous surround are fitted against this face below.
  wallToEave(surfaces,at,m.jubelStone,roof,bottom,holes);
  return true;
}

function laboratoryBay(mesh,detail,m,at,half,bayIndex,back) {
  for(const [floor,[y,t]] of floors.entries()){
    // The frames stand forward of the masonry and the glass sits inside the
    // opening. The end bays in the surveyed park wall step back half a metre.
    const front=.19,inside=-2.65;
    const nightOn=(bayIndex+2*floor)%4===1;
    const wall=nightOn?m.labWallLit:m.labWall;
    for(const edge of [-half,half]){
      mesh.quad(m.ashlar,at(edge,y,back),at(edge,y,front),at(edge,t,front),at(edge,t,back));
      mesh.quad(wall,at(edge,y,inside),at(edge,y,back),at(edge,t,back),at(edge,t,inside));
    }
    for(const height of [y,t]){
      mesh.quad(m.dressedStone,at(-half,height,back),at(half,height,back),at(half,height,front),at(-half,height,front));
      mesh.quad(wall,at(-half,height,inside),at(half,height,inside),at(half,height,back),at(-half,height,back));
    }
    panel(mesh,at,wall,-half,half,y,t,inside);
    if(half>1.3){
      // Back-wall cabinets and the cross-wall are behind the pane; their
      // silhouettes shift against the glass as the visitor walks past.
      const end=(bayIndex+floor)%2===0 ? -1 : 1;
      const middle=end*half*.41,cabinet=.68*half;
      casing(mesh,at,m.labShade,middle-cabinet*.5,middle+cabinet*.5,y+.07,y+.88,inside+.58,inside+.04);
      casing(detail,at,m.curtainFrame,middle-cabinet*.5-.025,middle+cabinet*.5+.025,y+.87,y+.92,inside+.61,inside+.05);
      casing(detail,at,wall,end*half*.76-.055,end*half*.76+.055,y+.92,t-.025,inside+.78,inside+.02);
    }
    if(nightOn)casing(detail,at,m.ceilingLight,-half*.66,half*.66,t-.065,t-.04,-1.90,-2.06);
    if(floor>0){
      casing(detail,at,m.wood,-half+.11,half-.09,y+.20,y+.29,-1.63,-2.38);
      // Roller shades sit behind individual lights at different heights.
      if((floor+bayIndex)%3!==0){
        const length=.38+((bayIndex+floor*3)%4)*.17;
        panel(mesh,at,m.labShade,-half+.07,-.07,t-length,t-.04,back-.16);
        casing(detail,at,m.curtainFrame,-half+.07,-.07,t-length-.025,t-length,back-.13,back-.18);
      }
    }
    panel(mesh,at,m.jubelGlass,-half,half,y,t,back);
    const lights=half>1.2?4:2;
    for(let j=0;j<=lights;j++){
      const u=-half+2*half*j/lights;
      casing(mesh,at,m.curtainFrame,u-.035,u+.035,y,t,back+.08,back-.025);
      if(j>0 && j<lights && floor>0)casing(mesh,at,m.dressedStone,u-.051,u+.051,y-.04,t+.02,.28,back+.06);
    }
    for(const height of [y+.045,y+(t-y)*.73,t-.035])
      casing(mesh,at,m.curtainFrame,-half,half,height-.029,height+.029,back+.083,back);
    casing(mesh,at,m.dressedStone,-half-.13,half+.13,y-.12,y+.025,front+.04,back);
    const head=floor===2?11.64:floor===1?floors[2][0]-.11:t+.57;
    casing(mesh,at,m.jubelSpandrel,-half-.08,half+.08,t+.015,head,front,0);
    for(const u of [-half,half])
      casing(mesh,at,m.dressedStone,u-.098,u+.098,y-.12,head+(floor===1?0:.13),front+.09,-.10);
    if(floor>0)for(const u of [-half*.5,0,half*.5])
      casing(detail,at,m.dressedStone,u-.046,u+.046,t+.022,head+(floor===2?.16:0),front+.072,front+.005);
  }
}

function stairLights(mesh,m,at,half,foot) {
  casing(mesh,at,m.dressedStone,-half-.14,half+.14,foot,15.46,.13,.012);
  for(const [i,[low,high]] of [[foot+.12,2.42],[2.9,6.45],[7.02,10.56],[11.11,14.78]].entries()){
    panel(mesh,at,i===1?m.officeLit:m.office,-half,half,low,high,.14);
    for(const x of [-half,-half/2,0,half/2,half])
      casing(mesh,at,m.dressedStone,x-.047,x+.047,low-.04,high+.06,.345,.14);
    for(const y of [low+.62,high-.65])
      casing(mesh,at,m.curtainFrame,-half,half,y-.032,y+.032,.181,.142);
    casing(mesh,at,m.jubelSpandrel,-half,half,high+.02,high+(i===3?.56:.42),.225,.14);
  }
  for(const x of [-half-.13,half+.13,-half/2,half/2])
    casing(mesh,at,m.dressedStone,x-.04,x+.04,14.79,15.72,.29,.09);
}

export function jubelExterior(mesh,near,m) {
  for(const side of elevations)for(const [i,center] of side.bays.entries()){
    const at=(u,y,d)=>site(center+u,y,side.v+side.out*d);
    const setback=side.out>0 && (i===2 || i===4) ? -.64 : -.31;
    laboratoryBay(mesh,near,m,at,halfWidth(center),i+(side.out<0?1:0),setback);
  }
  const front=(u,y,d)=>site(-2.15+u,y,1.025+d);
  const [x,,z]=front(0,0,0),foot=ground(x,z)+.12;
  stairLights(mesh,m,front,1.30,foot);
  // The tower turns towards the café terrace. Its narrow side windows and fins
  // extend around the chamfer, where the generic model formerly placed offices.
  const h=Math.hypot(3.60,9.22),tx=3.60/h,tz=9.22/h;
  const side=(u,y,d)=>site(-4.30+tx*(u-1.35)-tz*d,y,1.02+tz*(u-1.35)+tx*d);
  stairLights(mesh,m,side,.92,foot);
  for(const center of [15.6,43.2]){
    const at=(u,y,v)=>site(center+u,y,v-3.50);
    casing(mesh,at,m.flashing,-1.35,1.35,14.52,15.82,3.68,-3.68);
    for(const v of [-2.35,0,2.35]){
      const ring=(angle,r,y)=>at(r*Math.cos(angle),y,v+r*Math.sin(angle));
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8,b=(j+1)*Math.PI/8;
        mesh.quad(m.enamel,ring(a,.91,15.82),ring(b,.91,15.82),ring(b,.75,16.46),ring(a,.75,16.46));
        mesh.tri(m.recess,at(0,16.45,v),ring(a,.75,16.46),ring(b,.75,16.46));
      }
    }
  }
}
