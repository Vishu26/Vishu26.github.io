import { clamp, ground, seeded, Surfaces } from './geometry.js';

// OSM 697018491/492/493/499. The divider runs south from the mezzanine. The
// east lane contains the stairs and upper ramp. The west lane is the ramp return.
const origin=[439.83,-111.32], south=[-6/Math.hypot(6,46.53),46.53/Math.hypot(6,46.53)];
const bounds={west:-2.67,east:2.62,end:48.55,turn:46.90,stairs:10.95,entry:15.85};
export function stationPoint(u,v){return [origin[0]+south[1]*u+south[0]*v,origin[1]-south[0]*u+south[1]*v];}
function local(x,z){const dx=x-origin[0],dz=z-origin[1];return [south[1]*dx-south[0]*dz,south[0]*dx+south[1]*dz];}
const at=(u,v,y)=>{const [x,z]=stationPoint(u,v);return [x,y,z];};
const outside=(u,v)=>ground(...stationPoint(u,v));
const {west,east,end,turn,stairs,entry}=bounds;
export const stationCutGLSL=`vec2 stationOffset=siteXZ-vec2(${origin.join(',')});
  vec2 stationUV=vec2(dot(stationOffset,vec2(${south[1]},${-south[0]})),dot(stationOffset,vec2(${south.join(',')})));
  if(stationUV.x>${west} && stationUV.x<${east} && stationUV.y>0.0 && stationUV.y<${end}) discard;`;
const intervals=[[0,16],[5.18,0],[6.14,15]];
function profile(){
  const street=outside(east,stairs),topRamp=outside(east,entry),bottom=street-31*.163;
  const turnY=bottom+(topRamp-bottom)*turn/(2*turn-entry);
  return {street,bottom,turnY,topRamp};
}
function laneHeight(u,v,p){
  if(v>=turn)return p.turnY;
  if(u<0)return p.bottom+(p.turnY-p.bottom)*v/turn;
  if(v<=stairs){
    const step=v<5.18?Math.min(16,1+Math.floor(v*16/5.18)):v<6.14?16:Math.min(31,17+Math.floor((v-6.14)*15/(stairs-6.14)));
    return p.bottom+step*.163;
  }
  if(v<entry)return outside(east,v);
  return p.topRamp+(p.turnY-p.topRamp)*(v-entry)/(turn-entry);
}
export function stationFloor(x,z){
  if(x<429||x>444||z<-112||z>-62)return undefined;
  const [u,v]=local(x,z);
  if(u<west||u>east||v<0||v>end)return undefined;
  return laneHeight(u,v,profile());
}
// Inner inscription wall and outer raised planter follow the two mapped curves at the corner.
const planter=[[424.84,-133.28],[426.48,-133.15],[428.06,-132.83],[429.99,-131.88],[431.02,-131.02],[431.87,-129.98],[432.88,-127.72],[433.08,-125.45],[432.86,-124.11],[432.38,-122.82],[431.37,-121.27],[430.46,-120.37]];
const inscription=[[427.17,-131.03],[428.58,-130.28],[429.77,-129.12],[430.55,-127.75],[430.84,-126.77],[430.97,-125.74],[430.76,-123.98],[430.35,-122.94]];
const furniture=[[435.90,-117.27],[435,-59.85],[443.90,-96.0],[441.36,-99.56]];
export function skinkerObstacles(add){
  const bar=(u,v,U,V,r)=>add(...stationPoint(u,v),...stationPoint(U,V),r);
  bar(west,0,west,end,.17);bar(east,0,east,stairs,.17);bar(east,entry,east,end,.17);
  bar(west,end,east,end,.16);bar(west,0,east,0,.16);bar(0,0,0,turn-.4,.14);
  for(const line of [planter,inscription])for(let i=1;i<line.length;i++)add(...line[i-1],...line[i],line===planter?.22:.42);
  for(const p of furniture)add(...p,...p,.17);
}
function stairwell(s,m){
  const p=profile();
  function floorStrip(l,r,a,b,y0,y1,material=m.concrete){
    const P=at(l,a,y0),Q=at(r,a,y0),R=at(r,b,y1),S=at(l,b,y1);
    s.top(material,P,Q,R,2.15);s.top(material,P,R,S,2.15);
  }
  function wall(u,v,U,V,low,Low,high,High,mat=m.concrete){
    const len=Math.hypot(U-u,V-v);
    s.quad(mat,at(u,v,low),at(U,V,Low),at(U,V,High),at(u,v,high),[0,low/2.15,len/2.15,Low/2.15,len/2.15,High/2.15,0,high/2.15]);
  }
  for(const [i,[start,count]] of intervals.entries()){
    const stop=intervals[i+1]?.[0]??stairs;
    if(!count){floorStrip(0,east,start,stop,p.bottom+16*.163,p.bottom+16*.163);continue;}
    for(let j=0;j<count;j++){
      const a=start+(stop-start)*j/count,b=start+(stop-start)*(j+1)/count,y=p.bottom+(j+1+(i?16:0))*.163;
      floorStrip(0,east,a,b,y,y);wall(0,a,east,a,y-.163,y-.163,y,y);
      floorStrip(.06,east-.06,a+.013,a+.041,y+.003,y+.003,m.flashing);
    }
  }
  for(const [l,r,a,b] of [[west,0,0,turn],[0,east,entry,turn],[west,east,turn,end],[0,east,stairs,entry]]){
    const n=Math.ceil((b-a)/2);
    for(let i=0;i<n;i++){
      const v=a+(b-a)*i/n,V=a+(b-a)*(i+1)/n;
      floorStrip(l,r,v,V,laneHeight((l+r)/2,v,p),laneHeight((l+r)/2,V,p));
    }
  }
  function headwall(u,v,U,V,base,tall,rail){
    const length=Math.hypot(U-u,V-v),du=-(V-v)/length*.115,dv=(U-u)/length*.115;
    const n=Math.ceil(length/1.6),point=(f,side)=>[u+(U-u)*f+side*du,v+(V-v)*f+side*dv];
    for(let i=0;i<n;i++){
      const f=i/n,F=(i+1)/n,a=point(f,0),b=point(F,0),y=tall(...a),Y=tall(...b);
      for(const side of [-1,1])wall(...point(f,side),...point(F,side),base(...a),base(...b),y,Y);
      s.quad(m.coping,at(...point(f,-1),y),at(...point(F,-1),Y),at(...point(F,1),Y),at(...point(f,1),y));
      if(!rail)continue;
      for(const h of [.30,.61,.92])s.tube(m.rail,at(...a,y+h),at(...b,Y+h),.028,7);
      s.tube(m.rail,at(...a,y),at(...a,y+.92),.03,7);
      if(i===n-1)s.tube(m.rail,at(...b,Y),at(...b,Y+.92),.03,7);
    }
    for(const f of [0,1]){const a=point(f,0);wall(...point(f,-1),...point(f,1),base(...a),base(...a),tall(...a),tall(...a));}
  }
  const low=()=>p.bottom-.14,edge=(u,v)=>outside(u,v)+.20;
  for(const seg of [[west,0,west,end],[west,end,east,end],[east,0,east,stairs],[east,entry,east,end],[west,0,east,0]])headwall(...seg,low,edge,true);
  headwall(0,0,0,turn-.4,low,(u,v)=>Math.max(laneHeight(-.1,v,p),laneHeight(.1,v,p))+.13,true);
  for(const [side,a,b] of [[.21,0,stairs],[east-.22,0,stairs],[.21,entry,turn],[east-.22,entry,turn],[west+.21,0,turn],[-.21,0,turn]]){
    const n=Math.ceil((b-a)/1.55),h=v=>a===0&&b===stairs?p.bottom+(p.street-p.bottom)*v/stairs:laneHeight(side,v,p);
    for(let i=0;i<n;i++){
      const v=a+(b-a)*i/n,V=a+(b-a)*(i+1)/n;
      s.tube(m.handleMetal,at(side,v,h(v)+.88),at(side,V,h(V)+.88),.026,8);
      s.tube(m.handleMetal,at(side,v,h(v)),at(side,v,h(v)+.88),.021,6);
    }
  }
  // A recessed, illuminated mezzanine threshold terminates the modeled station exterior.
  for(const [l,r] of [[west+.18,-.16],[.16,east-.18]]){
    wall(l,.14,r,.14,p.bottom,p.bottom,p.bottom+2.42,p.bottom+2.42,m.recess);
    wall(l+.1,.15,r-.1,.15,p.bottom+2.18,p.bottom+2.18,p.bottom+2.22,p.bottom+2.22,m.ceilingLight);
  }
}
// Rectangles on the lettering atlas are in pixels, from its upper-left corner.
function tile(x,y,w,h,l=0,r=1){return [(x+w*l)/2048,1-(y+h)/1024,(x+w*r)/2048,1-(y+h)/1024,(x+w*r)/2048,1-y/1024,(x+w*l)/2048,1-y/1024];}
function gatewaySign(s,m){
  const height=ground(430,-127),random=seeded(697018497);
  function curved(line,thickness,y,high,mat){
    const normals=line.map((p,i)=>{const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],len=Math.hypot(b[0]-a[0],b[1]-a[1]);return [(b[1]-a[1])/len,(a[0]-b[0])/len];});
    const pos=(i,t,Y)=>[line[i][0]+normals[i][0]*t,Y,line[i][1]+normals[i][1]*t];
    let meters=0;
    for(let i=1;i<line.length;i++){
      const next=meters+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);
      for(const side of [-1,1])s.quad(mat,pos(i-1,side*thickness,y),pos(i,side*thickness,y),pos(i,side*thickness,high),pos(i-1,side*thickness,high),[meters/2.8,y/2.8,next/2.8,y/2.8,next/2.8,high/2.8,meters/2.8,high/2.8]);
      s.quad(m.dressedStone,pos(i-1,-thickness,high),pos(i,-thickness,high),pos(i,thickness,high),pos(i-1,thickness,high));meters=next;
    }
    for(const i of [0,line.length-1])s.quad(mat,pos(i,-thickness,y),pos(i,thickness,y),pos(i,thickness,high),pos(i,-thickness,high));
    return pos;
  }
  curved(planter,.19,height-.70,height+.27,m.engineeringStone);
  curved(planter,.225,height+.27,height+.35,m.dressedStone);
  s.polygon(m.mulch,[...inscription,...[...planter].reverse()],[],()=>height+.27,1.75);
  const pos=curved(inscription,.34,height-.68,height+1.43,m.engineeringStone);
  curved(inscription,.41,height+1.43,height+1.57,m.dressedStone);
  const lengths=inscription.map((p,i)=>i?Math.hypot(p[0]-inscription[i-1][0],p[1]-inscription[i-1][1]):0);
  const total=lengths.reduce((a,b)=>a+b,0);let d=0;
  for(let i=1;i<inscription.length;i++){
    // Looking southwest, the southeast end is on the reader's left.
    s.quad(m.skinkerSigns,pos(i,.348,height+.56),pos(i-1,.348,height+.56),pos(i-1,.348,height+1.22),pos(i,.348,height+1.22),tile(4,4,2040,204,1-(d+lengths[i])/total,1-d/total));
    d+=lengths[i];
  }
  for(const i of [0,inscription.length-1]){
    const [x,z]=inscription[i],n=8,ring=(radius,y)=>Array.from({length:n},(_,k)=>[x+radius*Math.cos(k*Math.PI/4+.18),y,z+radius*Math.sin(k*Math.PI/4+.18)]);
    const shaft=(r,R,low,high,mat)=>{const a=ring(r,low),b=ring(R,high);for(let j=0;j<n;j++){const k=(j+1)%n;s.quad(mat,a[j],a[k],b[k],b[j],[0,low/2,.20,low/2,.20,high/2,0,high/2]);s.top(mat,b[j],b[k],[x,high,z],2);}};
    shaft(.55,.55,height-.5,height+1.89,m.engineeringStone);shaft(.57,.65,height+1.89,height+2.01,m.ashlar);shaft(.65,.04,height+2.01,height+2.19,m.dressedStone);
  }
  // Dense perennial planting follows the curved bed between the monument and its low curb.
  for(let j=0;j<145;j++){
    const i=1+Math.floor(random()*(inscription.length-1)),along=random(),off=.53+random()*.77;
    const a=pos(i-1,off,0),b=pos(i,off,0),x=a[0]+(b[0]-a[0])*along,z=a[2]+(b[2]-a[2])*along;
    const base=Math.max(ground(x,z),height+.27),h=.14+random()*.22,angle=random()*6.28;
    for(let k=0;k<7;k++){
      const rad=.08+random()*.14,t=angle+k*.9,X=x+Math.cos(t)*rad,Z=z+Math.sin(t)*rad;
      s.tri(j%4?m.leafGreen:m.leafSage,[x,base,z],[X-.026*Math.sin(t),base+h*.74,Z+.026*Math.cos(t)],[X+.055*Math.cos(t),base+h,Z+.055*Math.sin(t)]);
    }
  }
}
function stationSigns(s,m){
  const sign=(pos,width,low,high,yaw,region,post=true)=>{
    const [x,z]=pos,y=ground(x,z),dx=Math.cos(yaw),dz=Math.sin(yaw);
    const at=(u,h,n)=>[x+u*dx+n*dz,y+h,z+u*dz-n*dx];
    if(post)s.tube(m.rail,at(0,-.08,0),at(0,low+.12,0),.057,10);
    for(const d of [-.065,.065]){
      const a=-width/2*Math.sign(d);
      s.quad(m.skinkerSigns,at(-a,low,d),at(a,low,d),at(a,high,d),at(-a,high,d),tile(...region));
    }
    for(const u of [-width/2,width/2])s.quad(m.frame,at(u,low,-.065),at(u,low,.065),at(u,high,.065),at(u,high,-.065));
    s.quad(m.flashing,at(-width/2,high,-.065),at(width/2,high,-.065),at(width/2,high,.065),at(-width/2,high,.065));
  };
  sign(furniture[3],.65,.67,3.44,.13,[4,225,226,779]);
  sign(furniture[2],.41,1.81,2.45,.13,[245,225,268,415]);
  for(const [i,site] of furniture.slice(0,2).entries())sign(site,.83,.82,2.12,i?1.70:.13,[534,225,488,761]);
}
export function buildSkinker(scene,m){
  const s=new Surfaces();stairwell(s,m);gatewaySign(s,m);stationSigns(s,m);s.finish(scene);
}
