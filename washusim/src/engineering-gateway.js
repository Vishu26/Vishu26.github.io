import { clamp, ground } from './geometry.js';
import { casing, doorway, panel } from './openings.js';

// The diagonal is a surveyed passage, flanked by two octagonal piers on each elevation.
const front=[400.9926,-95.4434], rear=[390.1174,-87.1201];
const length=Math.hypot(front[0]-rear[0],front[1]-rear[1]);
const nx=(front[0]-rear[0])/length, nz=(front[1]-rear[1])/length;
const half=2.20, spring=2.35, rise=1.16;
const at=(u,y,d)=>[front[0]-nz*u+nx*d,y,front[1]+nx*u+nz*d];
function coordinates(x,z){
  return [-(x-front[0])*nz+(z-front[1])*nx,(x-front[0])*nx+(z-front[1])*nz];
}
function floor(d){return ground(...front)+(ground(...rear)-ground(...front))*clamp(-d/length,0,1);}
export function greenHeadroom(x,z){
  const [u,d]=coordinates(x,z);
  return floor(d)+spring+rise*Math.sqrt(Math.max(0,1-(u/half)**2));
}
export function gatewayFace(x,z){
  const [u,d]=coordinates(x,z);
  return Math.abs(u)<3.59 && (Math.abs(d)<.14 || Math.abs(d+length)<.14);
}
function arch(s,frame,m,w,h,rim,depth,back,count=19){
  const p=(i,r,d)=>frame((w+r)*Math.cos(i*Math.PI/count),(h+r)*Math.sin(i*Math.PI/count),d);
  for(let i=0;i<count;i++){
    const mat=i%5===2?m.cream:m.dressedStone;
    s.quad(mat,p(i,0,depth),p(i+1,0,depth),p(i+1,rim,depth),p(i,rim,depth));
    s.quad(m.ashlar,p(i,0,back),p(i+1,0,back),p(i+1,0,depth),p(i,0,depth));
    s.quad(m.trim,p(i,rim,back),p(i,rim,depth),p(i+1,rim,depth),p(i+1,rim,back));
    if(i>0)s.tube(m.coping,p(i,0,depth+.002),p(i,rim,depth+.002),.009,5);
  }
}
export function greenGateway(s,m){
  // The ceiling, the visible arch rings, and the camera all use this barrel section.
  for(let i=0;i<24;i++){
    const pt=(j,d)=>{const angle=j*Math.PI/24;return at(half*Math.cos(angle),floor(d)+spring+rise*Math.sin(angle),d);};
    s.quad(m.ashlar,pt(i,0),pt(i+1,0),pt(i+1,-length),pt(i,-length),[i/9,0,(i+1)/9,0,(i+1)/9,length/3,i/9,length/3]);
  }
  for(const d of [-2.5,-length+2.5]){
    for(const side of [-1,1]){
      const u=side*(half-.055),y=floor(d)+2.07;
      s.tube(m.frame,at(u,y-.14,d),at(u,y+.14,d),.089,8);
      s.tube(m.lamp,at(u-side*.035,y-.094,d),at(u-side*.035,y+.094,d),.073,8);
    }
  }
  for(const [end,sign] of [[0,1],[-length,-1]]){
    const foot=floor(end), face=(u,h,d)=>at(u,foot+h,end+sign*d);
    const height=12.57-foot, surround=3.62;
    // The two-storey tracery window occupies the space above the open walk.
    const sill=4.15, windowHalf=2.51, windowSpring=9.64, windowRise=1.51;
    const line=(u,w,h,r)=>h+r*Math.sqrt(Math.max(0,1-(u/w)**2));
    for(let i=0;i<48;i++){
      const a=-surround+2*surround*i/48,b=-surround+2*surround*(i+1)/48;
      const stops=[a,...[-windowHalf,-half,half,windowHalf].filter(x=>x>a&&x<b),b];
      for(let j=1;j<stops.length;j++){
        const l=stops[j-1],r=stops[j],mid=(l+r)/2;
        const fill=(mat,L,R,T,U,depth)=>s.quad(mat,face(l,L,depth),face(r,R,depth),face(r,U,depth),face(l,T,depth),[l/3,L/3,r/3,R/3,r/3,U/3,l/3,T/3]);
        const bottom=u=>Math.abs(mid)<half?line(u,half,spring,rise):-.36;
        fill(m.dressedStone,bottom(l),bottom(r),sill,sill,.045);
        if(Math.abs(mid)<windowHalf){
          const head=u=>line(u,windowHalf,windowSpring,windowRise);
          fill(m.engineeringStone,head(l),head(r),height,height,.045);
        }else fill(m.engineeringStone,sill,sill,height,height,.045);
      }
    }
    arch(s,(u,h,d)=>face(u,h+spring,d),m,half,rise,.29,.29,-.19);
    for(const side of [-1,1]){
      const u=side*(half+.15);
      casing(s,face,m.dressedStone,u-.15,u+.15,-.15,spring,.29,-.15);
      const pier=(end===0?.10:.30)+side*4.52;
      const shaft=(width,low,high,mat)=>{
        const sections=[[-1,.28],[-.89,.95],[-.50,1.40],[.50,1.40],[.89,.95],[1,.28]];
        for(let j=1;j<sections.length;j++){
          const point=(i,y)=>face(pier+sections[i][0]*width,y,sections[i][1]*width+.12);
          s.quad(mat,point(j-1,low),point(j,low),point(j,high),point(j-1,high),[0,low/2,.34,low/2,.34,high/2,0,high/2]);
        }
      };
      shaft(1.02,-.35,height+.38,m.dressedStone);
      for(const h of [.75,3.13,height-.40,height+.29])shaft(1.10,h,h+.15,m.cream);
      casing(s,face,m.ashlar,pier-.64,pier+.64,height+.38,height+.73,1.05,-.21);
      for(const edge of [-.41,.41])casing(s,face,m.cream,pier+edge-.055,pier+edge+.055,3.28,height-.39,1.59,1.42);
    }
    // Individual glazed lights, carved heads, transoms and stone mullions retain depth at walking distance.
    const lightWidth=2*windowHalf/6;
    for(let j=0;j<6;j++){
      const l=-windowHalf+j*lightWidth+.055,r=l+lightWidth-.11,mid=(l+r)/2;
      for(let i=0;i<8;i++){
        const point=(k,depth)=>{const u=l+(r-l)*k/8, f=Math.abs((u-mid)/((r-l)/2));return face(u,line(u,windowHalf,windowSpring,windowRise)-.43*f*f,depth);};
        const x=l+(r-l)*i/8,X=x+(r-l)/8;
        s.quad(m.bay,face(x,sill+.09,-.21),face(X,sill+.09,-.21),point(i+1,-.21),point(i,-.21),
          [i/8,0,(i+1)/8,0,(i+1)/8,1,i/8,1]);
        s.tube(m.dressedStone,point(i,.035),point(i+1,.035),.057,7);
        const transom=k=>face(l+(r-l)*k/8,6.76+.36*Math.sin(k*Math.PI/8),.034);
        s.tube(m.dressedStone,transom(i),transom(i+1),.041,6);
      }
      if(j)casing(s,face,m.cream,l-.113,l,sill,line(l,windowHalf,windowSpring,windowRise)-.12,.083,-.24);
    }
    casing(s,face,m.dressedStone,-windowHalf-.12,windowHalf+.12,sill-.17,sill+.09,.20,-.23);
    casing(s,face,m.cream,-windowHalf,windowHalf,7.15,7.32,.105,-.24);
    for(const side of [-1,1]){
      const u=side*(windowHalf+.10);casing(s,face,m.dressedStone,u-.10,u+.10,sill,windowSpring,.16,-.26);
    }
    arch(s,(u,h,d)=>face(u,h+windowSpring,d),m,windowHalf,windowRise,.21,.16,-.24,24);
    for(let i=-3;i<=3;i++){
      const l=i-0.49,r=i+.49,step=Math.abs(i)===3?.13:Math.abs(i)===2?.32:Math.abs(i)===1?.47:.82;
      casing(s,face,m.ashlar,l,r,height-.06,height+step,.10,-.29);
      casing(s,face,m.cream,l-.025,r+.025,height+step,height+step+.10,.16,-.32);
    }
    const crest=(angle,r)=>face(r*Math.cos(angle),height+.16+r*Math.sin(angle),.177);
    for(let i=0;i<24;i++)s.tube(m.trim,crest(i*Math.PI/12,.34),crest((i+1)*Math.PI/12,.34),.037,6);
    for(let i=0;i<8;i++)s.tube(m.dressedStone,crest(i*Math.PI/4,.11),crest(i*Math.PI/4,.27),.045,6);
  }
}

// Measure the glass vestibule and the player's clearances in the same door frame.
function entranceFrame({mouth,inner}){
  const dx=mouth[0]-inner[0],dz=mouth[1]-inner[1],dist=Math.hypot(dx,dz),x=dx/dist,z=dz/dist;
  return (u,y,d)=>[mouth[0]+z*u+x*d,y,mouth[1]-x*u+z*d];
}
export function entranceBarriers(entry,add){
  const frame=entranceFrame(entry),line=(u,d,U,D)=>{
    const a=frame(u,0,d),b=frame(U,0,D);add(a[0],a[2],b[0],b[2],.085);
  };
  for(const side of [-1,1]){
    const half=entry.door/2;
    line(side*half,0,side*entry.half,0);
    line(side*(half-.065),0,side*(half-.10),-Math.min(.99,half-.1));
  }
}
function lettering(s,at,m,index,width,low,high,d){
  const l=(4+index*780)/2048,r=l+767/2048,b=1-2042/2048,t=1-1950/2048;
  panel(s,at,m.wayfinding,-width/2,width/2,low,high,d,[l,b,r,b,r,t,l,t]);
}

export function engineeringVestibules(s,m,b,plaque,landings){
  const underArch=b.name==='Green Hall';
  for(const e of b.entryBays){
    const at=entranceFrame(e),main=e.side==='south',half=e.half,door=e.door/2,d=e.depth;
    const heightAt=(u,v)=>{const p=at(u,0,v);return landings.surface(p[0],p[2]);};
    const sill = underArch ? .018 : .032;
    const y=Math.max(...[-half,0,half].flatMap(u=>[0,-d/2,-d].map(v=>heightAt(u,v))))+sill;
    const top=e.ceiling??b.passageCeiling,head=Math.min(y+(main?2.88:2.54),top-.14);
    const opening={l:-door,r:door,y,t:head,open:true,button:true,ramp:true};
    const rear=(u,Y,v)=>at(u,Y,-d+v+.268);
    const metal=main?m.enamel:m.curtainFrame;
    doorway(s,at,m,opening);
    landings.add(s,at,m,underArch?{...opening,flush:true}:{...opening,l:-half,r:half});
    landings.flatPad(s,at,m.atriumTile,half,d,y+.004);
    function sidelights(frame,depth,front){
      for(const [l,r] of [[-half,-door],[door,half]]){
        panel(s,frame,front?m.entryGlazing:m.doorGlass,l,r,y+.13,head,depth);
        for(const h of [.13,.94,2.13])casing(s,frame,metal,l,r,y+h-.026,y+h+.026,depth+.030,depth-.013);
        const n=Math.max(1,Math.round((r-l)/1.1));
        for(let i=0;i<=n;i++){
          const u=l+(r-l)*i/n;casing(s,frame,metal,u-.032,u+.032,y+.02,head,depth+.035,depth-.034);
        }
      }
    }
    sidelights(at,-.053,true);sidelights(rear,-.26,false);
    doorway(s,rear,m,{...opening,open:false});
    panel(s,rear,m.interior,-half,half,head+.01,top,-.26);
    for(const side of [-1,1]){
      const p=side*(half-.008);
      s.quad(m.ashlar,at(p,y,0),at(p,y,-d),at(p,top,-d),at(p,top,0),[0,0,d/2,0,d/2,(top-y)/2,0,(top-y)/2]);
      s.quad(m.threshold,at(p-side*.006,y,0),at(p-side*.006,y,-d),at(p-side*.006,y+.10,-d),at(p-side*.006,y+.10,0));
    }
    if(top>head+.14)panel(s,at,main?m.curtainGlass:m.sash,-half,half,head+.106,top,.016);
    casing(s,at,metal,-half,half,head,head+.106,.095,-.06);
    for(const v of [-.55,-d+.35]){
      s.quad(m.ceilingLight,at(-.28,top-.015,v-.056),at(.28,top-.015,v-.056),at(.28,top-.015,v+.056),at(-.28,top-.015,v+.056));
    }
    if(underArch){
      for(const side of [-1,1]){
        const u=side*(half+.06);
        casing(s,at,m.dressedStone,u-.065,u+.065,y-.10,top+.025,.095,-.07);
      }
      casing(s,at,m.dressedStone,-half-.13,half+.13,head+.11,top+.04,.099,-.07);
    }else if(main){
      // The inscribed lintel is set into a ribbed limestone band. Its fins
      // continue down beside the sidelights, leaving the door swing clear.
      casing(s,at,m.ashlar,-half,half,top-.16,top+.55,.20,-.11);
      for(let u=-half+.09;u<half-.05;u+=.109){
        if(Math.abs(u)<1.65)continue;
        casing(s,at,m.dressedStone,u,u+.027,top-.085,top+.49,.22,.194);
      }
      casing(s,at,m.dressedStone,-1.66,1.66,top-.11,top+.51,.235,-.11);
      lettering(s,at,m,0,2.64,top+.023,top+.41,.239);
      for(const u of [-half+.07,-2.13,-1.67,1.67,2.13,half-.07])
        casing(s,at,m.dressedStone,u-.07,u+.07,y,top+.79,.31,-.12);
    }else{
      casing(s,at,m.flashing,-half-.09,half+.09,head+.145,head+.219,.48,-.12);
      plaque(s,at,m,b,{...opening,court:true},2*half,[],-1);
    }
  }
}

export function jubelTower(s,m){
  // Narrow glazing rises up the masonry stair tower next to the park entrance.
  const o=[216.67,-49.33],c=Math.cos(.124),a=Math.sin(.124);
  const tower=(u,h,v)=>[o[0]+c*u-a*v,h,o[1]+a*u+c*v];
  const facing=(u,h,d)=>tower(-2.16+u,h,1.024+d),center=facing(0,0,0);
  const foot=ground(center[0],center[2])+.24;
  casing(s,facing,m.dressedStone,-1.46,1.46,foot,15.24,.105,.015);
  panel(s,facing,m.doorGlass,-1.24,1.24,foot+.16,15.02,.111);
  for(const u of [-1.24,-.416,.416,1.24])casing(s,facing,m.enamel,u-.048,u+.048,foot+.16,15.04,.245,.108);
  for(let h=foot+3.25;h<15;h+=3.70){
    casing(s,facing,m.dressedStone,-1.25,1.25,h-.30,h+.03,.198,.116);
    for(let u=-1.2;u<1.24;u+=.104)casing(s,facing,m.enamel,u,u+.022,h-.28,h+.005,.209,.196);
    casing(s,facing,m.enamel,-1.24,1.24,h-1.58,h-1.52,.185,.108);
  }
  // Two rows of exhaust fans break the flat roof deck over the laboratory wing.
  for(const u of [15.6,43.2]){
    const row=(w,y,d)=>tower(u+w,y,-.5+d);
    casing(s,row,m.flashing,-1,1,14.57,15.09,2.95,-2.95);
    for(const v of [-2,0,2]){
      s.tube(m.rail,row(0,15.085,v),row(0,15.42,v),.62,14);
      const hub=row(0,15.43,v);
      for(let i=0;i<14;i++){
        const a=i*Math.PI/7,A=(i+1)*Math.PI/7;
        s.tri(m.recess,hub,row(.6*Math.cos(a),15.42,v+.6*Math.sin(a)),row(.6*Math.cos(A),15.42,v+.6*Math.sin(A)));
      }
    }
  }
}

export function engineeringCanopy(s,m,landings){
  // The projecting fascia spans both the garden entrance and its neighboring window bays.
  const c=Math.cos(.124),a=Math.sin(.124),u0=-15.85,v0=66.22;
  const at=(u,y,d)=>[400.97+c*(u0-u)-a*(v0-d),y,-95.43+a*(u0-u)+c*(v0-d)];
  const p=at(0,0,0),h=landings.surface(p[0],p[2])+3.10;
  casing(s,at,m.enamel,-11.85,10.55,h,h+.24,1.38,-.10);
  s.quad(m.wood,at(-11.83,h-.008,.03),at(10.54,h-.008,.03),at(10.54,h-.008,1.35),at(-11.83,h-.008,1.35));
  lettering(s,at,m,1,2.43,h+.014,h+.229,1.384);
  for(const u of [-8,-3,2,7])s.quad(m.ceilingLight,at(u-.24,h-.012,.69),at(u+.24,h-.012,.69),at(u+.24,h-.012,.77),at(u-.24,h-.012,.77));
}

export function jubelBridge(s,m,ring,level){
  const c=Math.cos(.124),a=Math.sin(.124),ox=220.5,oz=-90.35;
  const at=(u,h,v)=>[ox+c*u-a*v,level+h,oz+a*u+c*v];
  const points=ring.map(([x,z])=>[(x-ox)*c+(z-oz)*a,(z-oz)*c-(x-ox)*a]);
  const north=Math.min(...points.map(p=>p[1])),south=Math.max(...points.map(p=>p[1]));
  const half=(Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])))/2-.08;
  s.polygon(m.ashlar,ring,[],()=>level,2.4);
  s.polygon(m.flashing,ring,[],()=>level+3.15,2.5);
  for(const side of [-1,1]){
    const face=(u,h,d)=>at(side*(half+d),h,u);
    panel(s,face,m.curtainGlass,north,south,.44,2.67,.008);
    for(const [l,h] of [[0,.45],[2.66,3.15]])casing(s,face,m.ashlar,north,south,l,h,.077,-.08);
    const bays=Math.round((south-north)/1.52);
    for(let i=0;i<=bays;i++){
      const v=north+(south-north)*i/bays;
      casing(s,face,m.dressedStone,v-.055,v+.055,0,3.25,.13,-.04);
    }
  }
}
