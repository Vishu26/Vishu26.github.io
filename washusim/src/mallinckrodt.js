import {contains, ground} from './geometry.js';
import {casing, panel, wallToEave} from './openings.js';

export function signRect(x,y,w,h,left=0,right=1){
  const l=(x+left*w)/1024,r=(x+right*w)/1024,b=1-(y+h)/1024,t=1-y/1024;
  return [l,b,r,b,r,t,l,t];
}

export function mallinckrodtFace(s,near,m,b,a,frame,roof,bottom,doors){
  const edge=b.p.indexOf(a),{at,len}=frame;
  if(edge>=18 && edge<30){
    // The cantilevered auditorium is blind concrete. Its sign crosses the
    // joints of two chord segments on the southeast curve.
    const cap=Math.max(...roof.map(p=>p.y((p.l+p.r)/2)));
    panel(s,at,m.theatreConcrete,0,len,bottom,cap,0,[0,bottom/2,len/2,bottom/2,len/2,cap/2,0,cap/2]);
    s.quad(m.flashing,at(0,cap+.03,.03),at(len,cap+.03,.03),at(len,cap+.03,-.40),at(0,cap+.03,-.40));
    for(const y of [14.9,18.55,22.2,cap-.055])
      panel(near,at,m.flashing,0,len,y,y+.025,.009);
    if(edge>=23){
      let start=0;
      for(let j=23;j<edge;j++)start+=Math.hypot(b.p[j+1][0]-b.p[j][0],b.p[j+1][1]-b.p[j][1]);
      const width=6.65,from=5.5,l=Math.max(0,from-start),r=Math.min(len,from+width-start);
      if(l<r)panel(s,at,m.mallinckrodtSigns,l,r,19.78,21.93,.044,
        signRect(0,0,768,248,(start+l-from)/width,(start+r-from)/width));
      for(const station of [from+1.4,from+width-1.4]){
        const u=station-start;
        if(u<0||u>=len)continue;
        const foot=at(u,cap,-.095),elbow=at(u,cap+.22,-.095),head=at(u,cap+.10,.49);
        near.tube(m.flashing,foot,elbow,.028,6);
        near.tube(m.flashing,elbow,head,.028,6);
        near.tube(m.flashing,head,at(u,cap+.045,.55),.065,8);
      }
    }
    return true;
  }
  if(edge===3){
    // Broad pink panels alternate with narrow panes above the Bowles Plaza doors.
    wallToEave(s,at,m.libraryGlass,roof,bottom,doors);
    const n=Math.round(len/3.65);
    for(let j=0;j<n;j++){
      const l=j*len/n,r=(j+1)*len/n;
      casing(s,at,m.mallinckrodtPanel,l+.06,r-.98,15.04,17.43,.15,.015);
      panel(near,at,m.frame,r-.96,r-.06,16.03,16.08,.036);
      for(let u=l+.04;u<r;u+=(r-l)/2){
        const door=doors.find(o=>u>=o.l-.04&&u<=o.r+.04);
        casing(near,at,m.frame,u-.023,u+.023,door?door.t:bottom,14.94,.055,-.01);
      }
    }
    casing(s,at,m.flashing,0,len,14.87,15.04,.38,-.02);
    return true;
  }
  return false;
}

export function theatreBorder(s,m,outline,plant){
  const wall=outline.slice(23,31);
  let previous;
  for(const [i,[x,z]] of wall.entries()){
    const a=wall[Math.max(0,i-1)],b=wall[Math.min(wall.length-1,i+1)];
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=(a[1]-b[1])/length,nz=(b[0]-a[0])/length;
    const width=.65+.92*Math.sin(Math.PI*i/(wall.length-1));
    const at=d=>{const X=x+nx*d,Z=z+nz*d;return [X,ground(X,Z)+.19,Z];};
    const inner=at(.07),outer=at(width),lip=at(width-.13);
    if(previous){
      const [oldInner,oldLip,oldOuter]=previous;
      s.top(m.mulch,oldInner,inner,lip,1.3);s.top(m.mulch,oldInner,lip,oldLip,1.3);
      s.quad(m.curb,oldLip,lip,outer,oldOuter);
      s.quad(m.curb,outer,oldOuter,[oldOuter[0],oldOuter[1]-.22,oldOuter[2]],[outer[0],outer[1]-.22,outer[2]]);
      for(const t of [.12,.37,.65,.88]){
        const center=mix(mix(oldInner,oldLip,.50),mix(inner,lip,.50),t);
        plant(center,.64+.24*Math.sin(i*1.9+t*7));
      }
    }
    if(i===0||i===wall.length-1)
      s.quad(m.curb,inner,outer,[outer[0],outer[1]-.22,outer[2]],[inner[0],inner[1]-.22,inner[2]]);
    previous=[inner,lip,outer];
  }
}

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function planeHeight([x,y,z],[X,Y,Z],[u,h,v],px,pz){
  const det=(X-x)*(v-z)-(Z-z)*(u-x);
  return y+((px-x)*(v-z)-(pz-z)*(u-x))*(Y-y)/det+((X-x)*(pz-z)-(Z-z)*(px-x))*(h-y)/det;
}

// Each seating bank occupies the gap between two real stair flights. Its
// ends follow their individual elevations, including the plaza crossfall.
export function bowlesSeating(site,flights){
  if(!site)return [];
  const aisles=site.aisles.map(([a])=>flights.find(f=>Math.hypot(f.a[0]-a[0],f.a[1]-a[1])<.08));
  const rows=[];
  for(let i=1;i<aisles.length;i++){
    const a=aisles[i-1],b=aisles[i];if(!a||!b)continue;
    const inner=(f,g,t,h)=>f.at(t*f.len,Math.sign(f.across(...g.a))*f.w/2,h);
    const levels=7;
    for(let k=0;k<levels;k++){
      const t=k/levels,end=(k+1)/levels;
      const ya=a.height(end*a.len),yb=b.height(end*b.len);
      const xyz=[inner(a,b,t,ya),inner(b,a,t,yb),inner(b,a,end,yb),inner(a,b,end,ya)];
      const p=xyz.map(([x,,z])=>[x,z]);
      const front=[a,b].map(f=>k?f.height(t*f.len):f.y0);
      const planes=p.map(([x,z],j)=>{
        const [X,Z]=p[(j+1)%4],center=mix(p[0],p[2],.5);
        const side=(a,b)=>(X-x)*(b-z)-(Z-z)*(a-x),sign=Math.sign(side(...center));
        return pt=>sign*side(pt[0],pt[2]);
      });
      const xs=p.map(v=>v[0]),zs=p.map(v=>v[1]);
      rows.push({xyz,p,front,planes,bounds:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)],
        height(x,z){const tri=contains(x,z,[p[0],p[1],p[2]])?[xyz[0],xyz[1],xyz[2]]:[xyz[0],xyz[2],xyz[3]];
          return planeHeight(...tri,x,z);}});
    }
  }
  return rows;
}

export function bowlesPlanters(site,rows){
  return (site?.planters||[]).map(p=>{
    const x=p.reduce((s,v)=>s+v[0],0)/p.length,z=p.reduce((s,v)=>s+v[1],0)/p.length;
    const high=Math.max(...p.map(([x,z])=>rows.find(r=>contains(x,z,r.p))?.height(x,z)??ground(x,z)))+.62;
    return {p,x,z,high};
  });
}
export function buildBowles(s,m,rows,planters){
  for(const {xyz:[a,b,c,d],front} of rows){
    s.top(m.concrete,a,b,c,2.5);s.top(m.concrete,a,c,d,2.5);
    s.quad(m.plinth,[a[0],front[0],a[2]],[b[0],front[1],b[2]],b,a);
    const A=mix(a,d,.056),B=mix(b,c,.056);
    s.quad(m.coping,[a[0],a[1]+.004,a[2]],[b[0],b[1]+.004,b[2]],
      [B[0],B[1]+.004,B[2]],[A[0],A[1]+.004,A[2]]);
    for(const [l,r] of [[a,d],[c,b]])
      s.quad(m.plinth,l,r,[r[0],Math.min(r[1]-.5,ground(r[0],r[2])),r[2]],[l[0],Math.min(l[1]-.5,ground(l[0],l[2])),l[2]]);
  }
  for(const {p,x,z,high} of planters){
    s.walls(m.plazaBrick,p,high-1.25,high,1.3);
    const inset=p.map(q=>mix(q,[x,z],.14));
    s.polygon(m.coping,p,[inset],()=>high);
    s.polygon(m.mulch,inset,[],()=>high-.045,.9);
  }
}
