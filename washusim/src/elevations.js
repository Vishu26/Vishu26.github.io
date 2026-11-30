import { clamp, contains, ground, SiteGrid } from './geometry.js';

export function edgeFrame(a, b, sign) {
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  return {len, at:(u,y,d=0)=>[a[0]+dx*u+sign*dz*d,y,a[1]+dz*u-sign*dx*d],
    project:([x,z])=>[(x-a[0])*dx+(z-a[1])*dz,((x-a[0])*dz-(z-a[1])*dx)*sign]};
}

// Split an upper wall only where an arcade or a passage starts or ends. The
// remaining exterior can then be built in one piece from the footing to its roof.
export function passageEdges(ring,lower){
  const result=[],covered=new Set();
  for(let i=0;i<ring.length;i++){
    const a=ring[i],f=edgeFrame(a,ring[(i+1)%ring.length],1);
    const cuts=[0,f.len];
    for(const g of lower)for(const p of g.ring){
      const [u,v]=f.project(p);
      if(Math.abs(v)<.023&&u>.03&&u<f.len-.03)cuts.push(u);
    }
    cuts.sort((a,b)=>a-b);
    for(let j=1;j<cuts.length;j++){
      const l=cuts[j-1],r=cuts[j];if(r-l<.002)continue;
      const p=f.at(l,0);
      const inside=d=>{const [x,,z]=f.at((l+r)/2,0,d);return lower.some(g=>!g.hole&&contains(x,z,g.ring))&&!lower.some(g=>g.hole&&contains(x,z,g.ring));};
      if(inside(.035)!==inside(-.035))covered.add(result.length);
      result.push([p[0],p[2]]);
    }
  }
  return {ring:result,covered};
}

// Follow the roof plane that actually ends on each piece of the exterior wall.
// The lowest roof on a building is often a loading bay or a one-storey addition.
export function perimeterRoof(b,rings,meshEdges=[]) {
  const edges=rings.flatMap(ring=>ring.map((a,i)=>({ring,i,...edgeFrame(a,ring[(i+1)%ring.length],1),pieces:[]})));
  const perimeter=new Set(), byRing=new Map(rings.map(r=>[r,[]]));
  const fit=(a,c,ya,yc)=>{
    const length=Math.hypot(c[0]-a[0],c[1]-a[1]);if(length<.012)return;
    let covered=0;
    for(const e of edges){
      const [u,off]=e.project(a),[v,endOff]=e.project(c);
      if(Math.max(Math.abs(off),Math.abs(endOff))>.028)continue;
      const l=Math.max(0,Math.min(u,v)),r=Math.min(e.len,Math.max(u,v));
      if(r-l<.006)continue;
      e.pieces.push({l,r,y:s=>ya+(yc-ya)*(s-u)/(v-u)});covered+=r-l;
    }
    if(covered>=length-.035)perimeter.add(a);
  };
  for(const segment of meshEdges)fit(...segment);
  for(const facet of b.facets||[]){
    const [dx,dz,k]=facet.plane, roofY=p=>p[0]*dx+p[1]*dz+k;
    for(const loop of [facet.p,...facet.holes||[]])for(let j=0;j<loop.length;j++){
      const a=loop[j],c=loop[(j+1)%loop.length];fit(a,c,roofY(a),roofY(c));
    }
  }
  const lengths=[];
  for(const e of edges){
    const cuts=[0,...e.pieces.flatMap(p=>[p.l,p.r]),e.len].sort((a,b)=>a-b),sections=[];
    for(let i=1;i<cuts.length;i++){
      const l=cuts[i-1],r=cuts[i];if(r-l<.0001)continue;
      const mid=(l+r)/2,match=e.pieces.find(p=>p.l<=mid&&mid<=p.r);
      let y=match?.y;
      if(!y&&b.facets){
        // Some footprint edges collapse into one wall when the survey polygon
        // is cleaned. Probe both sides for the roof that meets the new edge.
        for(const offset of [.045,-.045,.14,-.14]){
          const [x,,z]=e.at(mid,0,offset);
          const face=b.facets.find(f=>contains(x,z,f.p)&&!f.holes?.some(h=>contains(x,z,h)));
          if(face){
            const [dx,dz,k]=face.plane;
            y=u=>{const [X,,Z]=e.at(u,0);return dx*X+dz*Z+k;};
            break;
          }
        }
      }
      if(!y&&r-l<.12){
        const before=e.pieces.find(p=>Math.abs(p.r-l)<.001),after=e.pieces.find(p=>Math.abs(p.l-r)<.001);
        if(before&&after)y=u=>before.y(l)+(after.y(r)-before.y(l))*(u-l)/(r-l);
      }
      y??=()=>b.eave;
      sections.push({l,r,y});lengths.push([y(mid),r-l]);
    }
    byRing.get(e.ring)[e.i]=sections;
  }
  lengths.sort((a,b)=>a[0]-b[0]);let total=0;
  const half=lengths.reduce((sum,p)=>sum+p[1],0)/2;
  const typical=lengths.find(([,len])=>(total+=len)>=half)?.[0]??b.eave;
  return {byRing,perimeter,typical};
}

// The two sides of a roof seam often have different subdivisions. Split at
// the neighbour's endpoints and close only the exposed difference in level.
export function roofSteps(facets,perimeter){
  const grid=new SiteGrid(8),edges=[],steps=[];
  for(const f of facets)for(const ring of [f.p,...f.holes||[]])for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    if(perimeter.has(a)||Math.hypot(a[0]-b[0],a[1]-b[1])<.015)continue;
    const e={a,b,frame:edgeFrame(a,b,1),plane:f.plane};
    edges.push(e);grid.add(e,Math.min(a[0],b[0])-.03,Math.min(a[1],b[1])-.03,Math.max(a[0],b[0])+.03,Math.max(a[1],b[1])+.03);
  }
  const height=(plane,x,z)=>plane[0]*x+plane[1]*z+plane[2];
  for(const e of edges){
    const {frame}=e,neighbors=new Set();
    const n=Math.ceil(frame.len/3);
    for(let j=0;j<=n;j++){const [x,,z]=frame.at(frame.len*j/n,0);for(const other of grid.at(x,z))neighbors.add(other);}
    for(const other of neighbors){
      if(other.plane===e.plane)continue;
      const [a,da]=frame.project(other.a),[b,db]=frame.project(other.b);
      if(Math.max(Math.abs(da),Math.abs(db))>.016)continue;
      let l=Math.max(0,Math.min(a,b)),r=Math.min(frame.len,Math.max(a,b));
      if(r-l<.015)continue;
      const point=u=>{const [x,,z]=frame.at(u,0);return [x,height(e.plane,x,z),z,height(other.plane,x,z)];};
      let A=point(l),B=point(r);
      const h=A[1]-A[3],k=B[1]-B[3];
      if(Math.max(h,k)<.035)continue;
      if(h*k<0){const cross=l+(r-l)*h/(h-k);if(h<0){l=cross;A=point(l);}else{r=cross;B=point(r);}}
      steps.push([A,B,r-l]);
    }
  }
  return steps;
}

export function soffitHeight(b,x,z,ceiling){
  for(const f of b.facets||[])if(contains(x,z,f.p)&&!f.holes?.some(r=>contains(x,z,r))){
    const [dx,dz,k]=f.plane;
    return Math.min(ceiling,x*dx+z*dz+k-.18);
  }
  return ceiling;
}

// The NPS Hilltop inventory describes the visible lower storeys on these sites.
// Brown, Crow, Umrath, Eads and Ridgley have level public elevations.
const lowerStoreys=new Set(['Brookings Hall','Busch Hall','Cupples I Hall','Cupples II Hall',
  'Duncker Hall','January Hall','McMillan Hall','Wilson Hall','Rebstock Hall','Sever Hall',
  "Ann W. Olin Women's Building",'Louderman Hall']);
const twoOnPlateau=new Set(['Sever Hall','January Hall','Duncker Hall','Busch Hall']);
export function buildingGrade(b,rings,surface=ground){
  const grades=[];
  for(const ring of rings)for(let i=0;i<ring.length;i++){
    const f=edgeFrame(ring[i],ring[(i+1)%ring.length],1),n=Math.max(1,Math.ceil(f.len/1.4));
    for(let j=0;j<=n;j++){const [x,,z]=f.at(f.len*j/n,0);grades.push(ground(x,z));}
  }
  grades.sort((a,b)=>a-b);
  const doors=(b.doors||[]).map(p=>surface(...p)).sort((a,b)=>a-b);
  const walkout=doors.length>1&&doors.at(-1)-doors[0]>=2.65&&grades.at(-1)-grades[0]>=2.65;
  const lower=lowerStoreys.has(b.name)||walkout;
  let base=grades[Math.floor((grades.length-1)*(lower?.79:.50))];
  if(walkout)base=Math.max(base,doors.at(-1));
  // The south vestibule in Lopata is one gallery storey above the low entrance.
  // Sever's surveyed five-step flight reaches the principal floor above its lawn.
  if(b.name==='Lopata Hall')base=b.galleryFloor+3.30;
  if(b.name==='Sever Hall')base=b.entryLevel??base;
  return {base,bottom:grades[0]-.65,low:grades[Math.floor((grades.length-1)*.10)],
    lower:lower||b.name==='Lopata Hall',storeys:twoOnPlateau.has(b.name)?2:null};
}

// Include the glass setback, the projecting sill and both jambs on a cross slope.
export function openingGrade(at,l,r,surface=ground){
  let high=-Infinity;
  const n=Math.max(1,Math.ceil((r-l)/.46));
  for(let i=0;i<=n;i++)for(const d of [-.31,0,.16]){
    const [x,,z]=at(l+(r-l)*i/n,0,d);high=Math.max(high,surface(x,z));
  }
  return high;
}

export function lowerWindow(base,storey,grade,u,span){
  const t=base-.28,y=Math.max(base-Math.min(3.9,storey)+.76,grade+.23);
  if(t-y<.48||span<1.35)return null;
  const width=Math.min(1.65,span*.48);
  return {l:u-width/2,r:u+width/2,y,t,lower:true,modern:false,bars:2,rails:t-y>1.25?[.59]:[]};
}

export function entranceLandings(surface=ground){
  const sites=new SiteGrid(12);
  function add(s,at,m,o){
    const l=o.l-.055,r=o.r+.055,back=-.03;
    const probe=at((l+r)/2,0,.34),stairs=surface.stairAt?.(probe[0],probe[2]);
    const lip = stairs || o.flush ? .085 : .35;
    const front = stairs ? .25 : o.flush ? .30 : o.ramp ? 1.48 : 1.04;
    const p=at(l,0,back),q=at(r,0,back),tip=at(l,0,front);
    const f=edgeFrame([p[0],p[2]],[q[0],q[2]],1);
    const sign=Math.sign(f.project([tip[0],tip[2]])[1]),width=r-l;
    const height=(u,d)=>{
      const [x,,z]=at(l+u,0,front), end=surface(x,z)+.015;
      return o.y+.003+(end-o.y-.003)*clamp((d-lip)/(front-lip),0,1);
    };
    // Each strip uses the same two triangles for drawing and walking.
    const breaks=[0,width*.5,width],row=(u,d)=>at(l+u,height(u,d),d);
    for(let i=1;i<breaks.length;i++){
      const a=breaks[i-1],b=breaks[i];
      for(const [d,e] of [[back,lip],[lip,front]]){
        const A=row(a,d),B=row(b,d),C=row(b,e),D=row(a,e);
        s.top(m.path,A,B,C,2.2);s.top(m.path,A,C,D,2.2);
      }
    }
    for(const u of [0,width])for(const [d,e] of [[back,lip],[lip,front]]){
      const a=row(u,d),b=row(u,e);
      s.quad(m.curb,a,b,[b[0],surface(b[0],b[2])-.06,b[2]],[a[0],surface(a[0],a[2])-.06,a[2]]);
    }
    const ends=breaks.map(u=>height(u,front)),corners=[p,q,tip,at(r,0,front)];
    const patch=(x,z)=>{
      const [u,n]=f.project([x,z]),d=n*sign+back;
      if(u<0||u>width||d<back||d>front)return -Infinity;
      const t=clamp((d-lip)/(front-lip),0,1),k=u>width/2?1:0,v=u/(width/2)-k;
      const top=o.y+.003;
      return top+(ends[k+1]-top)*Math.min(t,v)+(ends[k]-top)*Math.max(0,t-v);
    };
    sites.add(patch,Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[2])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[2])));
  }
  function heightAt(x,z){let y=surface(x,z);for(const get of sites.at(x,z))y=Math.max(y,get(x,z));return y;}
  function flatPad(s,at,mat,half,depth,y){
    const a=at(-half,y,0),b=at(half,y,0),c=at(half,y,-depth),d=at(-half,y,-depth);
    s.top(mat,a,b,c,1.75);s.top(mat,a,c,d,1.75);
    const ring=[a,b,c,d].map(p=>[p[0],p[2]]);
    sites.add((x,z)=>contains(x,z,ring)?y:-Infinity,
      Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1])));
  }
  return {surface,add,heightAt,flatPad};
}
