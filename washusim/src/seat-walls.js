import {ground} from './geometry.js';

const capHalf=.24;

export function seatWallBarriers(walls,add) {
  for(const {p} of walls)for(let i=1;i<p.length;i++)
    add(...p[i-1],...p[i],capHalf+.13);
}

// Join both edges at bends so the masonry and capstones turn together.
export function buildSeatWalls(s,m,walls) {
  for(const {kind,p} of walls){
    const normals=p.slice(1).map(([x,z],i)=>{
      const dx=x-p[i][0],dz=z-p[i][1],len=Math.hypot(dx,dz);
      return [-dz/len,dx/len];
    });
    const corners=p.map((_,i)=>{
      const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)];
      const divisor=1+a[0]*b[0]+a[1]*b[1];
      return [(a[0]+b[0])/divisor,(a[1]+b[1])/divisor];
    });
    let distance=0;
    for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],dx=p[i][0]-x,dz=p[i][1]-z,len=Math.hypot(dx,dz);
      const count=Math.ceil(len/1.10),a=corners[i-1],b=corners[i];
      const pt=(t,d,h)=>{
        const u=x+t*dx,v=z+t*dz;
        return [u+d*(a[0]+(b[0]-a[0])*t),ground(u,v)+h,v+d*(a[1]+(b[1]-a[1])*t)];
      };
      const height=kind==='brick'?.44:.48;
      const wall=kind==='brick'?m.plazaBrick:m.campusStone;
      const end=(t,d,bottom,top,mat)=>s.quad(mat,pt(t,-d,bottom),pt(t,d,bottom),pt(t,d,top),pt(t,-d,top));
      for(let k=0;k<count;k++){
        const t=k/count,v=(k+1)/count;
        // Narrow mortar beds separate the projecting capstones. Keep the brick
        // underneath continuous and embed it below grade on both sides.
        const joint=.005/len,l=t+(k||i>1?joint:0),r=v-(k+1<count||i<p.length-1?joint:0);
        for(const sign of [-1,1]){
          const body=sign*.205,cap=sign*capHalf;
          s.quad(wall,pt(t,body,-.25),pt(v,body,-.25),pt(v,body,height-.075),pt(t,body,height-.075),
            [(distance+t*len)/2,-.125,(distance+v*len)/2,-.125,(distance+v*len)/2,.18,(distance+t*len)/2,.18]);
          s.quad(m.trim,pt(l,cap,height-.075),pt(r,cap,height-.075),pt(r,cap,height),pt(l,cap,height));
        }
        s.quad(m.dressedStone,pt(l,-capHalf,height),pt(l,capHalf,height),pt(r,capHalf,height),pt(r,-capHalf,height),
          [0,0,0,.48,(r-l)*len,.48,(r-l)*len,0]);
        end(l,capHalf,height-.075,height,m.trim);
        end(r,capHalf,height-.075,height,m.trim);
      }
      if(i===1)end(0,.205,-.25,height-.075,wall);
      if(i===p.length-1)end(1,.205,-.25,height-.075,wall);
      distance+=len;
    }
  }
}
