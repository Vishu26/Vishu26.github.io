import {clamp,ground} from './geometry.js';
import {casing,panel} from './openings.js';
import {signRect} from './mallinckrodt.js';

// Along the long edge is eastbound on Orange Street. Positive v is the
// passenger side of the coach, toward the shelter and Forsyth Boulevard.
export function busPlaza(site){
  if(!site)return null;
  const p=site.shelter,[,west,east]=p;
  const length=Math.hypot(east[0]-west[0],east[1]-west[1]);
  const c=(east[0]-west[0])/length,s=(east[1]-west[1])/length;
  const x=p.reduce((sum,q)=>sum+q[0],0)/4,z=p.reduce((sum,q)=>sum+q[1],0)/4;
  const point=(u,v)=>[x+c*u-s*v,z+s*u+c*v];
  const local=(X,Z)=>[(X-x)*c+(Z-z)*s,(Z-z)*c-(X-x)*s];
  const padRise=(u,v)=>.095*clamp(Math.min(6.0-Math.abs(u),v+4.25,1.65-v)/.45,0,1);
  const deck=(u,v)=>ground(...point(u,v))+padRise(u,v);
  const roofBase=deck(0,0);
  const benches=[[-3.95,-1.25],[.20,2.76]];
  const bus={u:-9.45,v:-5.9,half:6.05,width:1.26};
  function barriers(add){
    const line=(l,v,r,w,radius)=>add(...point(l,v),...point(r,w),radius);
    line(-4.34,.59,4.34,.59,.12);
    for(const u of [-4.34,4.34])line(u,-.45,u,.59,.12);
    for(const [l,r] of benches)line(l+.10,.29,r-.10,.29,.28);
    line(bus.u-bus.half+bus.width,bus.v,bus.u+bus.half-bus.width,bus.v,bus.width+.04);
    for(const side of [-1,1])line(bus.u+side*(bus.half-.44),bus.v-.95,bus.u+side*(bus.half-.44),bus.v+.95,.45);
  }
  return {point,local,deck,padRise,roofBase,benches,bus,barriers,roof:p,
    aim:point(.4,.1),yaw:-Math.atan2(s,c)};
}

function solid(s,at,mat,l,r,y,t,back,front){
  casing(s,at,mat,l,r,y,t,front,back);
  panel(s,at,mat,r,l,y,t,back);
}

function parkedMetroBus(s,m,plaza){
  const {point,bus}=plaza,{u,v,half,width}=bus;
  // A single rigid body rests on the plane through its axles.
  const axleGrade=d=>ground(...point(u+d,v));
  const rear=axleGrade(-3.55),pitch=(axleGrade(3.32)-rear)/6.87;
  const at=(d,h,w)=>{const [x,z]=point(u+d,v+w);return [x,rear+pitch*(d+3.55)+h,z];};
  const box=(mat,l,r,y,t,b,f)=>solid(s,at,mat,l,r,y,t,b,f);
  const tube=(mat,a,b,r)=>s.tube(mat,at(...a),at(...b),r,8);
  const cross=(d,y,w)=>at(d,y,w);
  const fore=(w,h,d=0)=>cross(half+d,h,-w);
  const aft=(w,h,d=0)=>cross(-half-d,h,w);
  const lamp=(frame,w,mat)=>casing(s,frame,mat,w-.145,w+.145,.63,.77,.052,.008);
  const outline=[[-width,.37],[-width,2.88],[-1.20,3.02],[-1.05,3.11],[1.05,3.11],[1.20,3.02],[width,2.88],[width,.37]];
  for(const [i,[w,y]] of outline.entries()){
    const [W,Y]=outline[(i+1)%outline.length];
    // The sides are cut out below the window belt around the two wheel wells.
    if(Math.abs(w-W)<.001)continue;
    s.quad(m.enamel,at(-half,y,w),at(half,y,w),at(half,Y,W),at(-half,Y,W));
  }
  for(const d of [-half,half]){
    const center=at(d,1.6,0);
    for(let i=0;i<outline.length;i++){
      const [w,y]=outline[i],[W,Y]=outline[(i+1)%outline.length];
      s.tri(m.enamel,center,at(d,y,w),at(d,Y,W));
    }
  }
  for(const side of [-1,1]){
    const shell=(d,h,offset=0)=>at(d,h,side*(width+offset));
    const fill=(mat,l,r,y,t,d=.005)=>panel(s,shell,mat,l,r,y,t,d);
    fill(m.frame,-half,half,1.19,2.94,0);
    fill(m.enamel,-half,half,.98,1.23);
    fill(m.transitRed,-half,half,1.08,1.175,.011);
    const axles=[-3.55,3.32];
    let left=-half;
    for(const d of axles){
      fill(m.enamel,left,d-.57,.37,.984);
      for(let j=0;j<12;j++){
        const rim=k=>[d-.57*Math.cos(k*Math.PI/12),.46+.53*Math.sin(k*Math.PI/12)];
        const [a,y]=rim(j),[b,t]=rim(j+1);
        s.quad(m.enamel,shell(a,y),shell(b,t),shell(b,1.0),shell(a,1.0));
      }
      left=d+.57;
      const wheel=(rad,depth,from,mat)=>{
        const w=side*from,W=w+side*depth;
        s.tube(mat,at(d,.49,w),at(d,.49,W),rad,24);
        for(let j=0;j<24;j++){
          const p=k=>at(d+rad*Math.cos(k*Math.PI/12),.49+rad*Math.sin(k*Math.PI/12),W);
          s.tri(mat,at(d,.49,W),p(j),p(j+1));
        }
      };
      wheel(.49,.25,.99,m.recess);wheel(.273,.028,1.24,m.rail);wheel(.123,.027,1.268,m.frame);
      for(let j=0;j<8;j++){const a=j*Math.PI/4;
        tube(m.handleMetal,[d+.202*Math.cos(a),.49+.202*Math.sin(a),side*1.263],[d+.202*Math.cos(a),.49+.202*Math.sin(a),side*1.286],.017);}
    }
    fill(m.enamel,left,half,.37,.984);
    const bays=side===1?[[-5.71,-4.33],[-4.24,-2.73],[-2.66,-1.33],[.02,1.43],[1.50,2.93],[3.0,4.34]]:
      Array.from({length:8},(_,i)=>[-5.78+i*1.44,-4.42+i*1.44]);
    for(const [l,r] of bays){
      fill(m.doorGlass,l,r,1.33,2.75,.012);
      fill(m.flashing,l,r,2.35,2.38,.018);
    }
    if(side===1){
      for(const [l,r] of [[-1.27,-.07],[4.45,5.86]]){
        fill(m.frame,l,r,.30,2.83,.017);
        for(const [a,b] of [[l+.07,(l+r)/2-.038],[(l+r)/2+.038,r-.07]])
          fill(m.doorGlass,a,b,.54,2.69,.024);
        fill(m.brass,l+.06,r-.06,.335,.366,.026);
      }
      panel(s,shell,m.metroLED,2.24,4.27,2.42,2.73,.029,signRect(0,256,768,102));
    }
    const label=side===1?signRect(0,372,768,114):signRect(0,372,768,114,1,0);
    panel(s,shell,m.mallinckrodtSigns,-5.82,-4.32,.70,.93,.021,label);
    for(let j=0;j<9;j++)fill(m.flashing,-5.77,-4.72,.40+j*.032,.415+j*.032,.027);
  }
  for(const [face,back] of [[fore,false],[aft,true]]){
    casing(s,face,m.frame,-1.26,1.26,.29,.48,.065,-.03);
    casing(s,face,m.frame,-1.24,1.24,1.03,2.98,.018,-.018);
    panel(s,face,m.doorGlass,-1.15,1.15,1.11,back?2.70:2.47,.026);
    for(const side of [-1,1])lamp(face,side*1.00,back?m.transitRed:m.lamp);
    for(const w of [-.91,-.12,0,.12,.91])panel(s,face,m.brass,w-.041,w+.041,2.98,3.015,.012);
  }
  panel(s,fore,m.metroLED,-1.12,1.12,2.53,2.88,.036,signRect(0,256,768,102));
  panel(s,fore,m.mallinckrodtSigns,-.29,.29,.49,1.035,.028,signRect(780,256,242,238));
  for(const side of [-1,1]){
    panel(s,fore,side<0?m.transitRed:m.postBlue,side<0?-1.25:.52,side<0?-.52:1.25,.82,1.03,.029);
    s.tube(m.frame,fore(side*.88,1.15,.041),fore(side*.30,1.92,.048),.016,6);
    tube(m.frame,[5.58,2.69,side*1.24],[5.85,2.51,side*1.52],.024);
    box(m.frame,5.75,5.94,2.08,2.49,side*1.52-.06,side*1.52+.06);
  }
  for(const h of [.47,.78,.92])s.tube(m.frame,fore(-.78,h,.115),fore(.78,h,.115),.018,8);
  for(const w of [-.78,0,.78])s.tube(m.frame,fore(w,.47,.115),fore(w,.92,.115),.018,8);
  box(m.roofMembrane,-4.84,-1.70,3.09,3.32,-.96,.96);
  for(let j=0;j<12;j++)box(m.flashing,-4.66+.21*j,-4.62+.21*j,3.32,3.334,-.77,.77);
}

export function buildBusPlaza(s,m,plaza){
  if(!plaza)return;
  const {point,deck,roofBase,benches}=plaza;
  const at=(u,y,v)=>{const [x,z]=point(u,v);return [x,roofBase+y,z];};
  const box=(mat,l,r,y,t,b,f)=>solid(s,at,mat,l,r,y,t,b,f);
  // The pad eases into the approach at both ends. Small panels follow the
  // local cross slope without bridging the terrain at the boarding edge.
  const padPoint=(u,v)=>{const [x,z]=point(u,v);return [x,deck(u,v)+.012,z];};
  for(let i=0;i<24;i++)for(let j=0;j<12;j++){
    const l=-6+i*.5,r=l+.5,a=-4.25+5.9*j/12,b=a+5.9/12;
    s.top(m.concrete,padPoint(l,a),padPoint(r,a),padPoint(r,b),2.6);
    s.top(m.concrete,padPoint(l,a),padPoint(r,b),padPoint(l,b),2.6);
  }
  const posts=[-4.34,-2.17,0,2.17,4.34];
  for(const u of posts){
    const foot=deck(u,.59)-roofBase;
    box(m.frame,u-.035,u+.035,foot,2.23,.55,.63);
    box(m.rail,u-.075,u+.075,foot+.015,foot+.047,.50,.68);
  }
  for(const y of [.19,.99,2.17]){
    box(m.frame,-4.34,4.34,y,y+.045,.58,.636);
    for(const u of [-4.34,4.34])box(m.frame,u-.033,u+.033,y,y+.045,-.45,.61);
  }
  for(const u of [-4.34,4.34]){
    box(m.frame,u-.034,u+.034,deck(u,-.45)-roofBase,2.20,-.48,-.42);
    s.quad(m.entryGlazing,at(u,.25,-.41),at(u,.25,.54),at(u,2.16,.54),at(u,2.16,-.41));
  }
  for(let j=1;j<posts.length;j++)panel(s,at,m.entryGlazing,posts[j-1]+.038,posts[j]-.038,.25,2.17,.59);
  for(const [l,r] of benches){
    const level=deck((l+r)/2,.20)-roofBase;
    for(let j=0;j<6;j++)box(m.rail,l,r,level+.44,level+.48,-.02+j*.066,.034+j*.066);
    for(let j=0;j<3;j++)box(m.rail,l,r,level+.59+j*.096,level+.65+j*.096,.35,.405);
    for(const u of [l+.35,r-.35]){
      box(m.frame,u-.048,u+.048,level,level+.46,.12,.22);
      box(m.frame,u-.16,u+.16,level+.01,level+.035,-.05,.31);
      box(m.frame,u-.024,u+.024,level+.44,level+.86,.35,.38);
    }
  }
  box(m.frame,-.97,-.33,.89,1.93,.51,.575);
  panel(s,at,m.mallinckrodtSigns,-.95,-.35,.91,1.91,.505,signRect(0,506,496,514,1,0));
  const h=v=>2.22+.27*(1-(v/.77)**2);
  for(let i=0;i<8;i++){
    const v=-.77+i*.1925,V=v+.1925;
    s.quad(m.patina,at(-4.53,h(v),v),at(4.53,h(v),v),at(4.53,h(V),V),at(-4.53,h(V),V));
    for(const u of posts)s.tube(m.frame,at(u,h(v)-.03,v),at(u,h(V)-.03,V),.026,6);
  }
  for(const v of [-.77,.77])box(m.frame,-4.55,4.55,2.15,2.23,v-.028,v+.028);
  for(const u of [-2.25,2.25])box(m.lamp,u-.55,u+.55,2.39,2.42,-.08,.08);
  parkedMetroBus(s,m,plaza);
}
