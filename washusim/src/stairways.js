import * as T from '../vendor/three.module.min.js';
import { clamp, ground, SiteGrid } from './geometry.js';
import { bowlesSeating, bowlesPlanters } from './mallinckrodt.js';
import { francisStand } from './francis-stand.js';

function flightInfo(row) {
  const [a,b,w,n,y0,y1,rail,east]=row, len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const u=(b[0]-a[0])/len,v=(b[1]-a[1])/len;
  const at=(d,s,y)=>[a[0]+u*d-v*s,y,a[1]+v*d+u*s];
  const level=i=>y0+(y1-y0)*i/n+.04;
  const along=(x,z)=>(x-a[0])*u+(z-a[1])*v;
  const across=(x,z)=>(z-a[1])*u-(x-a[0])*v;
  const height=d=>level(clamp(Math.floor(d/len*n),0,n-1)+.5);
  return {a,b,w,n,len,u,v,y0,y1,rail,east,at,level,along,across,height};
}

// Subtract a convex stair footprint from a terrain triangle. Intersections
// interpolate the original triangle, so the edge on the lawn keeps its grade.
function subtract(poly,distances) {
  if(distances.some(dist=>poly.every(p=>dist(p)<=0)))return [poly];
  const result=[];
  for(const dist of distances){
    const outside=[],inside=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=dist(a),db=dist(b);
      if(da>=0)inside.push(a);
      if(da<=0)outside.push(a);
      if(da*db<0){
        const t=da/(da-db),p=a.map((c,j)=>c+(b[j]-c)*t);
        inside.push(p);outside.push(p);
      }
    }
    if(outside.length>=3)result.push(outside);
    if(inside.length<3)break;
    poly=inside;
  }
  return result;
}

export function stairLayout(data){
  const terrace=data.landscape?.terrace;
  const flights=data.stairs.map(row=>{
    if(terrace&&Math.hypot(row[0][0]-terrace.stair[0][0],row[0][1]-terrace.stair[0][1])<.12){
      const [a,b,w,,bottom]=row;
      return flightInfo([a,b,w,Math.ceil((terrace.level-bottom)/.175),bottom,terrace.level-.04,true,false]);
    }
    return flightInfo(row);
  });
  const grid=new SiteGrid(16);
  for(const f of flights){
    // Join the first and last tread to the cross slope. Consecutive landings
    // already have a physical surface at their shared end.
    f.aprons=[0,f.len].map((d,i)=>{
      const end=i?f.b:f.a;
      if(flights.some(g=>g!==f&&[g.a,g.b].some(p=>Math.hypot(end[0]-p[0],end[1]-p[1])<.45))||
        (terrace && i && Math.hypot(end[0]-terrace.stair[1][0],end[1]-terrace.stair[1][1])<.12))return 0;
      const difference=Math.max(...[-.5,0,.5].map(k=>{
        const [x,,z]=f.at(d,k*f.w,0);return Math.abs(ground(x,z)-f.height(d));
      }));
      return difference<.06?0:clamp(difference*3,.48,2.4);
    });
    const left=-f.aprons[0],right=f.len+f.aprons[1];
    f.strips=Math.ceil(f.w/.48);
    f.outerGrades=[left,right].map(d=>Array.from({length:f.strips+1},(_,i)=>{
      const [x,,z]=f.at(d,f.w*(i/f.strips-.5),0);return ground(x,z);
    }));
    f.apronHeight=(d,s)=>{
      const side=d<0?0:1,end=side?f.len:0,level=f.height(end);
      const t=clamp(Math.abs(d-end)/f.aprons[side],0,1);
      const col=clamp((s/f.w+.5)*f.strips,0,f.strips),i=Math.min(f.strips-1,Math.floor(col));
      const next=Math.min(t,col-i);
      return level+(f.outerGrades[side][i]-level)*(t-next)+(f.outerGrades[side][i+1]-level)*next;
    };
    const corners=[left,right].flatMap(d=>[-f.w/2,f.w/2].map(s=>f.at(d,s,0)));
    f.bounds=[Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[2])),
      Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[2]))];
    f.planes=[p=>f.along(p[0],p[2])-left,p=>right-f.along(p[0],p[2]),
      p=>f.w/2-f.across(p[0],p[2]),p=>f.w/2+f.across(p[0],p[2])];
    const [x,z,X,Z]=f.bounds;
    // A distant terrain cell is at most 8 m on a side.
    grid.add(f,x-8.01,z-8.01,X+8.01,Z+8.01);
  }
  const site=data.landscape?.mallinckrodt,rows=bowlesSeating(site,flights),planters=bowlesPlanters(site,rows);
  const stand=data.landscape?.areas?.some(area=>area.kind==="track") ? francisStand() : null;
  const seating=stand ? [...rows,stand] : rows;
  const seatingGrid=new SiteGrid(16);
  for(const row of seating){
    const [x,z,X,Z]=row.bounds;seatingGrid.add(row,x-8.01,z-8.01,X+8.01,Z+8.01);
  }
  function candidates(x,z,X,Z){
    const cx=(x+X)/2,cz=(z+Z)/2,seats=seatingGrid.at(cx,cz),near=grid.at(cx,cz);
    return (seats.length?near.concat(seats):near).filter(({bounds:b})=>b[0]<X&&b[2]>x&&b[1]<Z&&b[3]>z);
  }
  function clip(triangle,near){
    let parts=[triangle];
    for(const f of near)parts=parts.flatMap(p=>subtract(p,f.planes));
    return parts;
  }
  function trimGeometry(g){
    const pos=g.getAttribute('position'),index=g.getIndex().array;
    const output=[],extra=[];
    for(let i=0;i<index.length;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2];
      const x=pos.getX(a),z=pos.getZ(a),bx=pos.getX(b),bz=pos.getZ(b),cx=pos.getX(c),cz=pos.getZ(c);
      const near=candidates(Math.min(x,bx,cx),Math.min(z,bz,cz),Math.max(x,bx,cx),Math.max(z,bz,cz));
      if(!near.length){output.push(a,b,c);continue;}
      const tri=[a,b,c].map(k=>[pos.getX(k),pos.getY(k),pos.getZ(k)]);
      for(const poly of clip(tri,near)){
        const ids=poly.map(p=>{
          const k=tri.indexOf(p);
          if(k>=0)return index[i+k];
          const id=pos.count+extra.length/3;extra.push(...p);return id;
        });
        for(let j=2;j<ids.length;j++)output.push(ids[0],ids[j-1],ids[j]);
      }
    }
    if(extra.length){
      const positions=new Float32Array(pos.array.length+extra.length);
      positions.set(pos.array);positions.set(extra,pos.array.length);
      const old=g.getAttribute('uv').array,uv=new Float32Array(positions.length/3*2);
      uv.set(old);
      for(let i=0;i<extra.length;i+=3){uv[old.length+i/3*2]=extra[i]/3.8;uv[old.length+i/3*2+1]=extra[i+2]/3.8;}
      g.setAttribute('position',new T.BufferAttribute(positions,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    g.setIndex(output);g.deleteAttribute('normal');g.computeVertexNormals();
  }
  function stairAt(x,z,includeAprons=false){
    let best,highest=-Infinity;
    for(const f of grid.at(x,z)){
      const d=f.along(x,z);
      if(Math.abs(f.across(x,z))>f.w/2||d<0||d>f.len)continue;
      const h=f.height(d);if(h>highest){best=f;highest=h;}
    }
    if(best||!includeAprons)return best;
    return grid.at(x,z).find(f=>Math.abs(f.across(x,z))<=f.w/2&&
      f.along(x,z)>=-f.aprons[0]&&f.along(x,z)<=f.len+f.aprons[1]);
  }
  return {flights,candidates,clip,trimGeometry,stairAt,rows,planters,stand,cutouts:[...flights,...seating]};
}
