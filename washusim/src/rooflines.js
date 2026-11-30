import { edgeFrame } from './elevations.js';

// Return the two roof edges at a corner to their common mitre. Limit its
// projection at acute notches in the survey outline.
export function roofEdge(s,ring,hole,sections,top,pitched,m){
  const area=ring.reduce((sum,[x,z],i)=>{const q=ring[(i+1)%ring.length];return sum+x*q[1]-q[0]*z;},0);
  const sign=(area>0?1:-1)*(hole?-1:1);
  const edges=ring.map((p,i)=>edgeFrame(p,ring[(i+1)%ring.length],sign));
  const normals=edges.map(f=>{const a=f.at(0,0),b=f.at(0,0,1);return [b[0]-a[0],b[2]-a[2]];});
  const corners=normals.map((b,i)=>{
    const j=(i+ring.length-1)%ring.length,a=normals[j],dot=a[0]*b[0]+a[1]*b[1];
    const scale=1/Math.max(.32,1+dot);
    return [(a[0]+b[0])*scale,(a[1]+b[1])*scale];
  });
  const courses=edges.map((e,i)=>sections?.[i]??[{l:0,r:e.len,y:()=>top}]);
  for(const [i,e] of edges.entries()){
    const j=(i+1)%ring.length,previous=(i+ring.length-1)%ring.length;
    const at=(u,y,d)=>{
      const a=e.at(u,y),t=u/e.len;
      a[0]+=d*(corners[i][0]*(1-t)+corners[j][0]*t);
      a[2]+=d*(corners[i][1]*(1-t)+corners[j][1]*t);
      return a;
    };
    const section=(u,y)=>pitched?
      [at(u,y,0),at(u,y-.045,.19),at(u,y-.19,.19),at(u,y-.17,0)]:
      [at(u,y-.10,-.19),at(u,y+.21,-.19),at(u,y+.23,.085),at(u,y-.11,.085)];
    for(const [k,p] of courses[i].entries()){
      const a=section(p.l,p.y(p.l)),b=section(p.r,p.y(p.r));
      for(let n=0;n<3;n++)s.quad(pitched&&n===0?m.flashing:m.coping,a[n],b[n],b[n+1],a[n+1]);
      const before=k?courses[i][k-1]:courses[previous].at(-1),after=courses[i][k+1]||courses[j][0];
      if(before&&Math.abs(before.y(before.r)-p.y(p.l))>.05)s.quad(m.coping,...a);
      if(after&&Math.abs(after.y(after.l)-p.y(p.r))>.05)s.quad(m.coping,...b);
    }
  }
}

// The five banks of north lights and three narrower south lights are visible
// on the aerial of Givens. Anchor every curb and pane to the fitted studio pitch.
export function givensRooflights(s,b,m){
  const c=Math.cos(.1265),sn=Math.sin(.1265);
  function bank(l,r,n,h,face,rows){
    const [dx,dz,k]=face.plane;
    const at=(u,v,offset)=>{
      const x=217.5+c*u-sn*v,z=145.3+sn*u+c*v;
      return [x,dx*x+dz*z+k+offset,z];
    };
    const rect=(mat,l,r,n,h,d)=>s.quad(mat,at(l,n,d),at(l,h,d),at(r,h,d),at(r,n,d));
    const ring=[[l,n],[l,h],[r,h],[r,n]], lip=.105;
    for(let i=0;i<4;i++){
      const a=ring[i],b=ring[(i+1)%4];s.quad(m.flashing,at(...a,0),at(...b,0),at(...b,.18),at(...a,.18));
    }
    rect(m.enamel,l,r,n,n+lip,.18);rect(m.enamel,l,r,h-lip,h,.18);
    rect(m.enamel,l,l+lip,n+lip,h-lip,.18);rect(m.enamel,r-lip,r,n+lip,h-lip,.18);
    const cols=Math.max(2,Math.round((r-l)/1.2));
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const x=l+lip+(r-l-2*lip)*i/cols,z=n+lip+(h-n-2*lip)*j/rows;
      const X=l+lip+(r-l-2*lip)*(i+1)/cols,Z=n+lip+(h-n-2*lip)*(j+1)/rows;
      rect(m.roofGlass,x,X,z,Z,.145);
      if(i)rect(m.sash,x-.025,x+.025,z,Z,.174);
      if(j)rect(m.sash,x+(i?.025:0),X-(i<cols-1?.025:0),z-.024,z+.024,.174);
    }
  }
  const north=b.facets.find(f=>f.finish==='studioNorth'),south=b.facets.find(f=>f.finish==='studioMetal'&&f.plane[1]<-.1);
  for(const [l,r] of [[-21.90,-15.05],[-12.40,-5.35],[-2.75,1.03],[4.00,11.10],[13.45,20.60]])
    bank(l,r,-4.92,r-l<4?-.92:.82,north,3);
  for(const u of [-10.3,-2.3,5.4])bank(u,u+5.8,4.1,5.15,south,1);
}
