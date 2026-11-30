import { edgeFrame } from './elevations.js';
import { ground } from './geometry.js';

// The survey outline has a lower cross wing and a taller canopy facing the
// quad. Heights come from the fitted lidar roof. The post layout and podium
// stairs are reconstructed from the view toward Cupples I.
const axis = edgeFrame([24.93,-63.87], [53.41,-60.39], -1);
const roofs = [
  [0,6.23,0,10.47,15.83,16.56],
  [22.53,28.70,0,10.47,15.83,16.56],
  [6.23,22.53,0,3.15,15.83,16.26],
  [6.23,22.53,3.15,16.20,16.63,17.20],
];
const piers = [
  [1.65,1.45,15.83],[1.65,8.75,15.83],[27.05,1.45,15.83],[27.05,8.75,15.83],
  [7.55,1.45,15.83],[21.2,1.45,15.83],[7.55,5.05,16.63],[21.2,5.05,16.63],
  [7.55,13.92,16.63],[21.2,13.92,16.63],
];
export const isBeaumont = b => b?.officialName === 'Beaumont Pavilion' || b?.name === 'Beaumont Pavillion';

export function beaumontStage() {
  const at=axis.at, grade=(u,v)=>{const [x,,z]=at(u,0,v);return ground(x,z);};
  const level=grade(14.4,8)+.78;
  const slabs=[[3.05,25.65,.65,9.95,level],[6.55,22.22,9.95,15.80,level]];
  const flights=[];
  for(const [edge,sign] of [[1.35,1],[27.35,-1]]){
    // Each side flight opens onto the lawn and meets the stage at its top riser.
    const foot=grade(edge,5.3);
    for(let i=0;i<5;i++){
      const a=edge+sign*.34*i,b=edge+sign*.34*(i+1);
      flights.push([Math.min(a,b),Math.max(a,b),3.35,7.35,foot+(level-foot)*(i+1)/6]);
    }
  }
  const surfaces=[...slabs,...flights];
  function floor(x,z){
    if(x<21||x>54||z< -65||z> -44)return -Infinity;
    const [u,v]=axis.project([x,z]);
    for(const [l,r,n,s,y] of surfaces)if(u>=l&&u<=r&&v>=n&&v<=s)return y;
    return -Infinity;
  }
  function ceiling(x,z){
    const [u,v]=axis.project([x,z]);
    for(const [l,r,n,s,y] of roofs)if(u>=l&&u<=r&&v>=n&&v<=s)return y-.19;
    return Infinity;
  }
  function barriers(add){
    const line=(a,b,c,d,r)=>{
      const p=at(a,0,b),q=at(c,0,d);add(p[0],p[2],q[0],q[2],r);
    };
    for(const [u,v] of piers)line(u,v-.23,u,v+.23,.34);
    for(const [l,r,n,s] of slabs){
      if(n<1){
        line(l,n,r,n,.065);
        for(const u of [l,r]){
          line(u,n,u,3.30,.065);line(u,7.40,u,s,.065);
        }
        line(l,s,6.55,s,.065);line(22.22,s,r,s,.065);
      }else{
        line(l,n,l,s,.065);line(r,n,r,s,.065);line(l,s,r,s,.065);
      }
    }
  }
  return {level, surfaces, floor, ceiling, barriers};
}

export function buildBeaumont(mesh,m) {
  const {surfaces,floor}=beaumontStage(),at=axis.at;
  const rect=(l,r,n,s,h)=>[[l,n],[r,n],[r,s],[l,s]].map(([u,v])=>at(u,h,v));
  const tile=(mat,points)=>mesh.quad(mat,...points,points.flatMap(([x,,z])=>[x/2.5,z/2.5]));
  function sides(mat,lower,upper){
    for(let i=0;i<4;i++){
      const j=(i+1)%4,len=Math.hypot(upper[j][0]-upper[i][0],upper[j][2]-upper[i][2]);
      mesh.quad(mat,lower[i],lower[j],upper[j],upper[i],
        [0,lower[i][1]/2.7,len/2.7,lower[j][1]/2.7,len/2.7,upper[j][1]/2.7,0,upper[i][1]/2.7]);
    }
  }
  for(const [l,r,n,s,y] of surfaces){
    const top=rect(l,r,n,s,y);
    tile(m.granite,top);
    // Only exposed risers and fascia are visible between adjacent slabs.
    for(const [cross,from,to,edge,sign] of [[false,l,r,n,-1],[false,l,r,s,1],[true,n,s,l,-1],[true,n,s,r,1]]){
      const p=(d,out,h)=>cross?at(edge+sign*out,h,d):at(d,h,edge+sign*out);
      const seams=surfaces.flatMap(box=>cross?box.slice(2,4):box.slice(0,2));
      const cuts=[from,...new Set(seams.filter(d=>d>from&&d<to)),to].sort((a,b)=>a-b);
      for(let i=1;i<cuts.length;i++){
        const start=cuts[i-1],end=cuts[i],mid=p((start+end)/2,.004,0);
        const neighbor=floor(mid[0],mid[2]);
        if(neighbor>=y-.001)continue;
        const a=p(start,0,y),b=p(end,0,y);
        const foot=q=>[q[0],Math.max(ground(q[0],q[2])-.05,neighbor),q[2]];
        const A=foot(a),B=foot(b);
        mesh.quad(m.podiumGranite,A,B,b,a,[start/2,A[1]/2,end/2,B[1]/2,end/2,y/2,start/2,y/2]);
        if(Math.min(y-A[1],y-B[1])>.35){
          const face=(d,h)=>p(d,.026,h);
          const band=y-.13;
          mesh.quad(m.podiumGranite,face(start,band),face(end,band),face(end,y),face(start,y),
            [start/2,band/2,end/2,band/2,end/2,y/2,start/2,y/2]);
          tile(m.granite,[a,b,face(end,y),face(start,y)]);
          tile(m.podiumGranite,[p(start,0,band),p(end,0,band),face(end,band),face(start,band)]);
        }
      }
    }
  }
  for(const [l,r,n,s,eave,top] of roofs){
    const rim=rect(l,r,n,s,eave),soffit=rect(l,r,n,s,eave-.19);
    tile(m.ashlar,soffit);sides(m.patina,soffit,rim);
    const inset=Math.min(1.12,(s-n)*.28);
    const crown=rect(l+inset,r-inset,n+inset,s-inset,top);
    sides(m.patina,rim,crown);tile(m.patina,crown);
    for(const [v,dir] of [[n,1],[s,-1]]){
      const count=Math.floor((r-l)/.65);
      for(let i=1;i<count;i++){
        const t=i/count;
        mesh.tube(m.copperSeam,at(l+(r-l)*t,eave+.014,v),
          at(l+inset+(r-l-2*inset)*t,top+.014,v+dir*inset),.018,5);
      }
    }
  }
  for(const [u,v,h] of piers){
    const foot=at(u,0,v),from=Math.max(ground(foot[0],foot[2])-.03,floor(foot[0],foot[2]));
    const rectAt=(w,y)=>rect(u-w,u+w,v-.40,v+.40,y);
    sides(m.dressedStone,rectAt(.32,from),rectAt(.32,h-.19));
    sides(m.ashlar,rectAt(.37,from),rectAt(.37,from+.17));
    sides(m.ashlar,rectAt(.37,h-.39),rectAt(.37,h-.19));
  }
}
