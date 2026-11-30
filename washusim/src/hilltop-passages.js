import { clamp, contains, ground } from './geometry.js';
import { casing, wallFace, windowBay } from './openings.js';
import { edgeFrame } from './elevations.js';

// A shallow pointed arch, with the crown, springing and trim in the same frame.
function archHeight(v,r,spring,crown){
  const x=clamp(Math.abs(v)/r,0,1);
  return spring+(crown-spring)*Math.sqrt(1-x)*(1-.28*x);
}
function stoneArch(s,face,m,r,spring,crown,top){
  for(let i=0;i<28;i++){
    const a=-r+2*r*i/28,b=-r+2*r*(i+1)/28;
    const ya=archHeight(a,r,spring,crown),yb=archHeight(b,r,spring,crown);
    s.quad(m.campusStone,face(a,ya,0),face(b,yb,0),face(b,top,0),face(a,top,0),
      [a/3.3,ya/3.3,b/3.3,yb/3.3,b/3.3,top/3.3,a/3.3,top/3.3]);
    for(const [offset,rise,front] of [[.19,.26,.10],[.10,.15,.16],[0,.07,.22]]){
      const q=(v,h,d)=>face(v*(r+offset)/r,h+rise,d);
      s.quad(m.dressedStone,q(a,ya,front),q(b,yb,front),q(b,yb+.10,front),q(a,ya+.10,front));
      s.quad(m.ashlar,q(a,ya,front),q(b,yb,front),q(b,yb,-.16),q(a,ya,-.16));
    }
  }
}

// OSM 911296874 crosses the north tower between Lopata and Sever. The university
// maps its upper footprint separately. Its 2017 lidar roof returns cluster at 24.14 m.
export function severTower(p){
  if(!contains(-32,-111,p))return null;
  const axis=edgeFrame([-33.04,-109.37],[-27.75,-108.75],-1);
  const uv=p.map(axis.project),us=uv.map(q=>q[0]),vs=uv.map(q=>q[1]);
  const ends=[Math.min(...us)+.06,Math.max(...us)-.05];
  const sides=[Math.min(...vs)+.05,Math.max(...vs)-.05];
  const r=2.03, grade=Math.max(...ends.map(u=>{const [x,,z]=axis.at(u,0);return ground(x,z);}));
  const spring=grade+2.51,crown=spring+1.28;
  const headroom=(x,z)=>{
    const [,v]=axis.project([x,z]);return Math.abs(v)<r?archHeight(v,r,spring,crown):spring;
  };
  const blocked=(x,z)=>contains(x,z,p)&&Math.abs(axis.project([x,z])[1])>=r;
  return {p,axis,ends,sides,r,spring,crown,headroom,blocked};
}

export function buildSeverTower(s,t,m){
  const {p,axis,ends,sides,r,spring,crown}=t,roof=24.14;
  const bottom=Math.min(...p.map(q=>ground(...q)))-.45,upper=crown+.48;
  for(const [i,u] of ends.entries()){
    const sign=i?1:-1,face=(v,y,d=0)=>axis.at(u+sign*d,y,v);
    stoneArch(s,face,m,r,spring,crown,upper);
    for(const [l,h] of [[sides[0],-r],[r,sides[1]]]){
      const at=(v,y,d)=>face(l+v,y,d);
      wallFace(s,at,m.campusStone,h-l,bottom,upper,[]);
      for(const [width,depth] of [[.27,.10],[.14,.17]]){
        const v=l<0?-r-width:r;
        casing(s,face,m.dressedStone,v,v+width,bottom,spring+.04,depth,-.20);
      }
    }
    // Two banks of lights in the inhabited storeys above the cross-campus walk.
    const width=sides[1]-sides[0],at=(v,y,d)=>face(sides[0]+v,y,d),rows=[];
    for(const [low,high] of [[upper+.28,upper+2.81],[upper+3.43,roof-.50]])
      for(let j=0;j<3;j++)rows.push({l:(j+.14)*width/3,r:(j+.86)*width/3,y:low,t:high,glass:m.bay,bars:2});
    wallFace(s,at,m.campusStone,width,upper,roof,rows);
    for(const o of rows)windowBay(s,at,m,o);
    casing(s,at,m.dressedStone,0,width,upper+3.00,upper+3.14,.085,-.03);
    casing(s,at,m.trim,0,width,roof-.10,roof+.12,.12,-.03);
  }
  for(const side of sides){
    const outward=side<0?-1:1,at=(x,y,d=0)=>axis.at(ends[0]+x,y,side+outward*d);
    wallFace(s,at,m.campusStone,ends[1]-ends[0],bottom,roof,[]);
  }
  for(const v of [-r,r]){
    const face=(x,y,d=0)=>axis.at(ends[0]+x,y,v-Math.sign(v)*d);
    wallFace(s,face,m.ashlar,ends[1]-ends[0],bottom,crown,[]);
    casing(s,face,m.dressedStone,0,ends[1]-ends[0],spring-.11,spring+.03,.05,-.02);
  }
  const at=axis.at;
  s.quad(m.wood,at(ends[0],crown,-r),at(ends[1],crown,-r),at(ends[1],crown,r),at(ends[0],crown,r));
  for(let u=ends[0]+.4;u<ends[1];u+=1.85)
    casing(s,(v,y,d)=>at(u+d,y,v),m.oakDoor,-r,r,crown-.11,crown,.06,-.06);
  const mid=(ends[0]+ends[1])/2;
  s.tube(m.pole,at(mid,crown,0),at(mid,crown-.48,0),.024,6);
  s.tube(m.lamp,at(mid,crown-.48,0),at(mid,crown-.88,0),.15,6);
  for(let i=0;i<6;i++){
    const u=.15*Math.cos(i*Math.PI/3),v=.15*Math.sin(i*Math.PI/3);
    s.tube(m.pole,at(mid+u,crown-.46,v),at(mid+u,crown-.89,v),.015,4);
  }
  s.polygon(m.roofMembrane,p,[],()=>roof);
}

// Profiles run between the outer faces of the abutments. The springers
// bear on stone jambs, and the same curve controls clearance under the vault.
const links={
  january:[[-17.73,21.79],[-12.64,22.43],1.59,1.86],
  duncker:[[-8.75,-50.13],[-3.69,-49.50],1.60,1.86],
  busch:[ [53.66,47.78],[58.93,48.46],1.52,1.88],
};
export function quadVault(name){
  const [a,b,r,half]=links[name],axis=edgeFrame(a,b,-1);
  const grade=Math.max(...[0,axis.len/2,axis.len].map(u=>{const [x,,z]=axis.at(u,0);return ground(x,z);}));
  const spring=grade+2.15,crown=spring+1.13,ceiling=crown+.47;
  const arch=v=>archHeight(v,r,spring,crown);
  const p=[[0,-half],[axis.len,-half],[axis.len,half],[0,half]].map(([u,v])=>{const [x,,z]=axis.at(u,0,v);return [x,z];});
  return {axis,r,half,spring,crown,ceiling,arch,p,headroom:(x,z)=>arch(axis.project([x,z])[1])};
}
export function buildQuadVault(s,m,vault,wallTop=vault.ceiling,openTop=false){
  const {axis,r,half,spring,ceiling,arch}=vault,N=32;
  for(const [u,sign] of [[0,-1],[axis.len,1]]){
    const face=(v,y,d=0)=>axis.at(u+sign*d,y,v);
    for(let i=0;i<N;i++){
      const a=r*(2*i/N-1),b=r*(2*(i+1)/N-1);
      const A=arch(a),B=arch(b),width=.17,rise=.18;
      const outerA=a*(r+width)/r,outerB=b*(r+width)/r;
      s.quad(m.dressedStone,face(a,A,.095),face(b,B,.095),face(outerB,B+rise,.095),face(outerA,A+rise,.095),
        [a/2,A/2,b/2,B/2,outerB/2,(B+rise)/2,outerA/2,(A+rise)/2]);
      s.quad(m.ashlar,face(a,A,.095),face(a,A,0),face(b,B,0),face(b,B,.095));
      s.quad(m.ashlar,face(outerA,A+rise,0),face(outerB,B+rise,0),face(outerB,B+rise,.095),face(outerA,A+rise,.095));
      s.quad(m.campusStone,face(outerA,A+rise),face(outerB,B+rise),face(outerB,wallTop),face(outerA,wallTop),
        [outerA/3,(A+rise)/3,outerB/3,(B+rise)/3,outerB/3,wallTop/3,outerA/3,wallTop/3]);
    }
    for(const sign of [-1,1]){
      const x=face(sign*r,0),low=ground(x[0],x[2])-.42;
      const jamb=(w,y,d)=>face(sign*(r+w),y,d);
      casing(s,jamb,m.dressedStone,0,.17,low,spring+.18,.095,-.23);
      casing(s,jamb,m.campusStone,.17,half-r,low,wallTop,0,-.24);
    }
  }
  for(let i=0;i<N;i++){
    const a=r*(2*i/N-1),b=r*(2*(i+1)/N-1);
    s.quad(m.ashlar,axis.at(0,arch(a),a),axis.at(axis.len,arch(a),a),axis.at(axis.len,arch(b),b),axis.at(0,arch(b),b),
      [0,a/2.9,axis.len/2.9,a/2.9,axis.len/2.9,b/2.9,0,b/2.9]);
  }
  for(const v of [-1,1]){
    const lo=axis.at(0,spring,v*r),hi=axis.at(axis.len,spring,v*r);
    s.quad(m.ashlar,lo,hi,axis.at(axis.len,ceiling,v*half),axis.at(0,ceiling,v*half));
    if(openTop)s.quad(m.campusStone,axis.at(0,ceiling,v*half),axis.at(axis.len,ceiling,v*half),
      axis.at(axis.len,wallTop,v*half),axis.at(0,wallTop,v*half));
  }
  if(openTop){
    s.polygon(m.dressedStone,vault.p,[],()=>wallTop);
    for(const u of [0,axis.len])casing(s,(v,y,d)=>axis.at(u+(u?1:-1)*d,y,v),m.dressedStone,-half,half,wallTop-.11,wallTop+.04,.105,-.14);
  }
}
