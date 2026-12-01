import { edgeFrame } from './elevations.js';
import { ground } from './geometry.js';
import { casing, panel, wallToEave, windowBay } from './openings.js';
import { ridgleyBay, ridgleyRoundel, ridgleyWing } from './quad-stonework.js';

// Inner faces of the two mapped end turrets, looking along the arcade from Duncker.
const axis=edgeFrame([-4.06,-45.89],[-11.99,18.22],1);
const count=17,span=axis.len/count,halfPier=.29,r=span/2-halfPier,back=-.67,front=.09;
const positions=Array.from({length:count+1},(_,i)=>i*span);
export const arcadePiers=positions.map(u=>[axis.at(u,0,back),axis.at(u,0,front)]);
export function arcadeCeiling(){
  return Math.max(...positions.map(u=>{const [x,,z]=axis.at(u,0);return ground(x,z);})) + 4.10;
}
export function arcadeHeadroom(x,z,ceiling){
  const [u,v]=axis.project([x,z]);
  if(u<0||u>axis.len||v<back||v>front)return ceiling-.17;
  const d=(u%span)-span/2;
  return ceiling-r-.43+Math.sqrt(Math.max(0,r*r-d*d));
}
export function inArcadePier(x,z){
  const [u,v]=axis.project([x,z]);
  return u>=-halfPier&&u<=axis.len+halfPier&&v>=back-.06&&v<=front+.06&&Math.abs(u-Math.round(u/span)*span)<=halfPier+.05;
}
export function arcadeEdge(a,b) {
  const [u,v]=axis.project(a),[U,V]=axis.project(b);
  // The middle window projects from the rest of the wall. Keep the short
  // returns, and the octagonal turret faces on either end, in the normal shell.
  return Math.min(u,U)>-.035&&Math.max(u,U)<axis.len+.035&&
    Math.abs(v-V)<.035 && Math.min(v,V)>-.05&&Math.max(v,V)<.66;
}
export function arcadeBack(a,b){
  return [a,b].every(p=>{const [u,v]=axis.project(p);return u>=-5&&u<=axis.len+4&&Math.abs(v+2.87)<.12;});
}
function solid(s,at,m,l,r,y,t,front,back){
  casing(s,at,m,l,r,y,t,front,back);panel(s,at,m,l,r,y,t,back);
}

export function arcadeUpper(s,at,m,len,base,roof){
  const start=at(0,0),end=at(len,0),u=axis.project([start[0],start[2]])[0];
  const sign=Math.sign(axis.project([end[0],end[2]])[0]-u),openings=[];
  const central=Math.abs(u+sign*len/2-axis.len/2)<.15;
  for(let i=0;i<count;i++){
    const center=(span*(i+.5)-u)*sign,half=central?1.29:span*.283,l=center-half,r=center+half;
    if(l<.02||r>len-.02)continue;
    const ymax=Math.min(...roof.filter(p=>p.r>l&&p.l<r).flatMap(p=>[p.y(Math.max(l,p.l)),p.y(Math.min(r,p.r))]));
    const t=Math.min(base+(central?5.75:5.24),ymax-(central?1.12:.67));
    if(t>base+1.1)openings.push({l,r,y:base+(central?.89:.47),t,bars:central?3:2,rails:[.54],glass:i%6===0?m.bayLit:m.bay,photoBay:i%4});
  }
  if(central||!openings.length)wallToEave(s,at,m.campusStone,roof,base,openings);
  else ridgleyWing(s,at,m,len,base,roof,openings);
  for(const o of openings){
    windowBay(s,at,m,o);
    for(const u of [o.l,o.r])casing(s,at,m.dressedStone,u-.065,u+.065,o.y-.05,o.t+.08,.073,-.06);
    if(!central){
      const center=(o.l+o.r)/2,cross=o.y+(o.t-o.y)*.54;
      casing(s,at,m.dressedStone,center-.076,center+.076,o.y,o.t,.042,-.18);
      casing(s,at,m.dressedStone,o.l,o.r,cross-.081,cross+.081,.056,-.18);
    }
    if(central)ridgleyBay(s,at,m,len,base,Math.max(...roof.flatMap(p=>[p.y(p.l),p.y(p.r)])),o);
  }
  for(const p of roof){
    const y=p.y(p.l),z=p.y(p.r);
    s.quad(m.dressedStone,at(p.l,y-.28,.05),at(p.r,z-.28,.05),at(p.r,z,.05),at(p.l,y,.05));
  }
  if(central)return;
  for(let i=0;i<2*count;i++){
    const l=((i+.25)*span/2-u)*sign,r=((i+.83)*span/2-u)*sign;
    const L=Math.min(l,r),R=Math.max(l,r),p=roof.find(p=>p.l<=L&&p.r>=R);
    if(L<0||R>len||!p)continue;
    const y=p.y((L+R)/2);solid(s,at,m.ashlar,L,R,y-.11,y+.35,.07,-.23);
  }
}

export function buildArcade(s,m,ceiling){
  const at=axis.at,spring=ceiling-r-.43;
  for(const u of positions){
    const [x,,z]=at(u,0),foot=ground(x,z);
    solid(s,at,m.ashlar,u-halfPier,u+halfPier,foot-.78,spring,front,back);
    solid(s,at,m.dressedStone,u-.36,u+.36,foot-.15,foot+.16,.15,back-.06);
    solid(s,at,m.dressedStone,u-.37,u+.37,spring-.11,spring+.04,.16,back-.07);
    if(u>0&&u<axis.len)ridgleyRoundel(s,at,m,u,ceiling-.55,front);
  }
  for(let j=0;j<count;j++){
    const center=(j+.5)*span;
    // One solid spandrel, bonded to its piers, with a continuous rear face
    // and a barrel reveal. The outer moulding is bedded into the spandrel.
    const arch=(t,rad,d)=>at(center+rad*Math.cos(t),spring+rad*Math.sin(t),d);
    for(let k=0;k<20;k++){
      const a=k*Math.PI/20,b=(k+1)*Math.PI/20;
      for(const d of [front,back]){
        const A=arch(a,r,d),B=arch(b,r,d);
        s.quad(m.ashlar,A,B,[B[0],ceiling,B[2]],[A[0],ceiling,A[2]],
          [(center+r*Math.cos(a))/3,A[1]/3,(center+r*Math.cos(b))/3,B[1]/3,(center+r*Math.cos(b))/3,ceiling/3,(center+r*Math.cos(a))/3,ceiling/3]);
      }
      s.quad(m.ashlar,arch(a,r,front),arch(a,r,back),arch(b,r,back),arch(b,r,front));
      s.quad(m.dressedStone,arch(a,r,front+.055),arch(b,r,front+.055),arch(b,r+.14,front+.055),arch(a,r+.14,front+.055));
      for(const rad of [r,r+.14])s.quad(m.dressedStone,arch(a,rad,front+.055),arch(b,rad,front+.055),arch(b,rad,front),arch(a,rad,front));
    }
    const a=center-r,b=center+r;
    for(const [l,h] of [[j*span,a],[b,(j+1)*span]])solid(s,at,m.ashlar,l,h,spring,ceiling,front,back);
    const depth=j===Math.floor(count/2)?.68:.18;
    solid(s,at,m.dressedStone,j*span,(j+1)*span,ceiling-.14,ceiling+.07,depth,-.76);
    solid(s,at,m.wood,j*span+.03,j*span+.19,ceiling-.17,ceiling-.012,back,-2.91);
  }
  for(const d of [-1.35,-2.20])
    solid(s,at,m.wood,0,axis.len,ceiling-.115,ceiling-.014,d+.05,d-.05);
}
