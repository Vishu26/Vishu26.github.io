import { casing, panel } from './openings.js';

// Both photographs are packed as four crops with a four-pixel gutter.
function uv(tile,u,v,size=512){
  return [((tile%2)*256+4+248*u)/size,1-(Math.floor(tile/2)*256+4+248*(1-v))/size];
}
function relief(s,at,mat,tile,l,r,y,t,d,size){
  panel(s,at,mat,l,r,y,t,d,[...uv(tile,0,0,size),...uv(tile,1,0,size),...uv(tile,1,1,size),...uv(tile,0,1,size)]);
}

// Project the photographed masonry around the existing holes. These pieces
// form the exterior wall itself, including the lower stone ledge under each sill.
export function ridgleyWing(s,at,m,len,base,roof,openings){
  const bays=[...openings].sort((a,b)=>a.l-b.l);
  for(let i=0;i<bays.length;i++){
    const o=bays[i],left=i?(bays[i-1].r+o.l)/2:0,right=i+1<bays.length?(o.r+bays[i+1].l)/2:len;
    const limits=[left,o.l,o.r,right],tile=o.photoBay,texX=[4,60,196,252],texY=[508,440,55,4];
    for(let col=0;col<3;col++){
      const a=limits[col],b=limits[col+1];
      const u=x=>(tile*256+texX[col]+(texX[col+1]-texX[col])*(x-a)/(b-a))/1024;
      for(const piece of roof){
        const l=Math.max(a,piece.l),r=Math.min(b,piece.r);
        if(l>=r)continue;
        const levels=x=>[base,o.y,o.t,piece.y(x)],yl=levels(l),yr=levels(r);
        for(let row=0;row<3;row++){
          if(row===1&&col===1)continue;
          const v=1-(512+texY[row])/1024,V=1-(512+texY[row+1])/1024;
          s.quad(m.ridgleyFacing,at(l,yl[row],0),at(r,yr[row],0),at(r,yr[row+1],0),at(l,yl[row+1],0),
            [u(l),v,u(r),v,u(r),V,u(l),V]);
        }
      }
    }
  }
}

export function ridgleyBay(s,at,m,len,base,top,opening){
  const c=len/2,half=len*.48,ledge=top-.28,stone=m.dressedStone,carved=m.ridgleyCarvings;
  const {l,r,y,t}=opening;
  for(const [a,b] of [[c-half,l],[r,c+half]]){
    casing(s,at,stone,a,b,base,ledge,.20,-.02);
    const mid=(a+b)/2;
    casing(s,at,stone,a+.09,b-.09,base+.12,y+.28,.39,.18);
    relief(s,at,carved,1,a+.12,b-.12,base+.18,y+.20,.397,1024);
    for(const u of [mid-.19,mid+.19]){
      s.tube(stone,at(u,y+.32,.31),at(u,ledge-.55,.31),.158,12);
      casing(s,at,stone,u-.20,u+.20,y+.24,y+.39,.495,.15);
      casing(s,at,stone,u-.21,u+.21,ledge-.61,ledge-.28,.49,.14);
      relief(s,at,carved,1,u-.188,u+.188,ledge-.57,ledge-.32,.495,1024);
    }
  }
  casing(s,at,stone,l,r,base,y-.08,.23,-.02);
  relief(s,at,carved,0,l+.035,r-.035,base+.09,y-.14,.237,1024);
  casing(s,at,stone,l,r,t+.05,ledge,.19,-.035);
  relief(s,at,carved,2,l+.08,r-.08,t+.12,ledge-.15,.197,1024);
  casing(s,at,stone,c-half-.10,c+half+.10,ledge-.14,ledge+.10,.46,-.14);
  // The segmental pediment has a stone face, raised curved moulding and a
  // return over the roof. Its center rises above the measured flat parapet.
  const rise=1.26,point=(q,yOff,depth)=>at(c+q*half,ledge+.09+rise*(1-q*q)+yOff,depth);
  for(let k=0;k<24;k++){
    const a=k/12-1,b=(k+1)/12-1;
    s.quad(stone,at(c+a*half,ledge+.08,.245),at(c+b*half,ledge+.08,.245),point(b,0,.245),point(a,0,.245));
    s.quad(m.trim,point(a,-.05,.43),point(b,-.05,.43),point(b,.10,.43),point(a,.10,.43));
    s.quad(stone,point(a,.10,.43),point(b,.10,.43),point(b,.10,-.24),point(a,.10,-.24));
    s.quad(stone,point(a,0,.245),point(b,0,.245),point(b,-.05,.43),point(a,-.05,.43));
  }
  relief(s,at,carved,3,c-.39,c+.39,ledge+.18,ledge+1.23,.257,1024);
}

export function ridgleyRoundel(s,at,m,u,y,front){
  const p=(i,r,d)=>at(u+Math.cos(i*Math.PI/9)*r,y+Math.sin(i*Math.PI/9)*r,d);
  for(let i=0;i<18;i++){
    s.quad(m.dressedStone,p(i,.185,front+.06),p(i+1,.185,front+.06),p(i+1,.25,front+.08),p(i,.25,front+.08));
    s.quad(m.trim,p(i,.25,front+.08),p(i+1,.25,front+.08),p(i+1,.278,front),p(i,.278,front));
  }
}

// Draw the gabled portal around the surveyed doorway. Distances along the
// wall use the existing door's frame so the threshold and ramp still meet.
export function cupplesPortal(s,at,m,o){
  const c=(o.l+o.r)/2,y=o.y,w=o.r-o.l;
  const local=(u,h,d)=>at(c+u,y+h,d),stone=m.dressedStone,carved=m.cupplesCarvings;
  const jamb=w/2+.08,outer=jamb+.46,spring=2.12,head=2.76;
  for(const sign of [-1,1]){
    const center=sign*(jamb+.23);
    casing(s,local,stone,center-.225,center+.225,.035,2.98,.45,-.12);
    for(const [lo,hi,over] of [[.035,.19,.075],[1.93,2.03,.036],[2.57,2.67,.06],[2.91,3.01,.085]])
      casing(s,local,stone,center-.23-over,center+.23+over,lo,hi,.50+over,.21);
    relief(s,local,carved,2,center-.183,center+.183,2.05,2.56,.463);
  }
  for(let i=0;i<22;i++){
    const arc=k=>{const a=k*Math.PI/22;return [Math.cos(a)*jamb,spring+Math.sin(a)*(head-spring)];};
    const [a,h]=arc(i),[b,k]=arc(i+1);
    const tex=(u,v)=>uv(1,(u/jamb+1)/2,(v-spring)/(3.02-spring));
    s.quad(carved,local(a,h,.38),local(b,k,.38),local(b,3.02,.38),local(a,3.02,.38),
      [...tex(a,h),...tex(b,k),...tex(b,3.02),...tex(a,3.02)]);
    s.quad(stone,local(a,h,.38),local(b,k,.38),local(b,k,-.08),local(a,h,-.08));
  }
  const span=outer+.18,peak=3.98;
  casing(s,local,stone,-span,span,3.02,3.18,.53,-.09);
  relief(s,local,carved,3,-span+.06,span-.06,3.04,3.14,.538);
  s.tri(carved,local(-span,3.18,.34),local(span,3.18,.34),local(0,peak,.34),
    [...uv(0,0,0),...uv(0,1,0),...uv(0,.50,1)]);
  for(const u of [-span,span]){
    s.quad(stone,local(u,3.16,.51),local(0,peak-.025,.51),local(0,peak+.09,.51),local(u,3.28,.51));
    s.quad(stone,local(u,3.28,.51),local(0,peak+.09,.51),local(0,peak+.09,-.34),local(u,3.28,-.34));
  }
  // Open balusters flank the central gable beneath the projecting upper bay.
  for(const side of [-1,1]){
    const rail=(u,h,d)=>local(side*u,h,d);
    casing(s,rail,stone,span-.09,3.10,3.12,3.27,.53,.15);
    casing(s,rail,stone,span-.09,3.10,3.76,3.89,.58,.11);
    for(let i=0;i<4;i++){
      const u=span+(3.04-span)*i/3;
      if(i===0||i===3)casing(s,rail,stone,u-.09,u+.09,3.26,3.77,.48,.20);
      else{
        const levels=[[3.26,.093],[3.34,.096],[3.48,.059],[3.58,.10],[3.65,.084],[3.77,.062]];
        for(let j=1;j<levels.length;j++){
          const [lo,r]=levels[j-1],[hi,R]=levels[j];
          const p=(k,h,rad)=>rail(u+Math.cos(k*Math.PI/4)*rad,h,.35+Math.sin(k*Math.PI/4)*rad);
          for(let k=0;k<8;k++)s.quad(stone,p(k,lo,r),p(k+1,lo,r),p(k+1,hi,R),p(k,hi,R));
        }
      }
    }
  }
  s.tube(m.metal,local(0,peak+.04,.48),local(0,peak+.27,.48),.033,6);
  casing(s,local,m.lamp,-.095,.095,peak+.26,peak+.48,.57,.39);
  for(const h of [peak+.24,peak+.47]) casing(s,local,m.metal,-.13,.13,h,h+.045,.61,.35);
}

// A four-light front and two canted cheeks sit above the original entry.
export function cupplesOriel(s,at,m,o,roof){
  const c=(o.l+o.r)/2,base=o.y+4.29,cap=roof-.27;
  if(cap<base+2.1)return;
  const line=[[-3.18,.69],[-1.93,1.53],[1.93,1.53],[3.18,.69]],glassTop=cap-.88;
  for(const [u,d] of [line[0],line[3]]){
    const side=(depth,y,out=0)=>at(c+u+Math.sign(u)*out,y,depth);
    casing(s,side,m.campusStone,-.50,d,base-.24,cap,.015,-.07);
    casing(s,side,m.dressedStone,-.50,d,cap-.08,cap+.08,.12,-.17);
  }
  for(let k=1;k<line.length;k++){
    const [a,b]=line[k-1],[e,f]=line[k],length=Math.hypot(e-a,f-b),dx=(e-a)/length,dz=(f-b)/length;
    const face=(u,y,d=0)=>at(c+a+u*dx-d*dz,y,b+u*dz+d*dx);
    const lights=k===2?4:2,span=length/lights,mid=base+(glassTop-base)*.53;
    casing(s,face,m.dressedStone,0,length,base-.24,base+.08,.13,-.02);
    casing(s,face,m.campusStone,0,length,glassTop,cap,.008,-.13);
    casing(s,face,m.dressedStone,0,length,cap-.08,cap+.08,.12,-.17);
    for(let j=0;j<lights;j++){
      const l=j*span+.075,r=(j+1)*span-.075;
      for(const [low,hi] of [[base+.055,mid],[mid+.06,glassTop]]){
        panel(s,face,m.bay,l,r,low,hi,-.055);
        casing(s,face,m.dressedStone,l-.075,l+.020,low,hi,.046,-.06);
        casing(s,face,m.dressedStone,r-.020,r+.075,low,hi,.046,-.06);
        for(let q=0;q<10;q++){
          const arch=n=>{const a=n*Math.PI/10;return [l+(r-l)*(.5+.5*Math.cos(a)),hi-.18+.18*Math.sin(a)];};
          const [x,y]=arch(q),[X,Y]=arch(q+1);
          s.quad(m.dressedStone,face(x,y,.045),face(X,Y,.045),face(X,hi+.015,.045),face(x,hi+.015,.045));
          s.quad(m.ashlar,face(x,y,-.055),face(X,Y,-.055),face(X,Y,.045),face(x,y,.045));
        }
      }
    }
    casing(s,face,m.dressedStone,0,length,mid-.042,mid+.07,.062,-.045);
    s.quad(m.flashing,face(0,cap+.08,.12),face(length,cap+.08,.12),at(c+e,cap+.10,-.50),at(c+a,cap+.10,-.50));
    s.quad(m.ashlar,face(0,base-.24,.13),face(length,base-.24,.13),at(c+e,base-.24,-.50),at(c+a,base-.24,-.50));
  }
}
