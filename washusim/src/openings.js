// Facade coordinates are distance along the wall, elevation and distance out from the wall.
export function panel(s, at, mat, l, r, low, high, d, uv) {
  s.quad(mat, at(l,low,d), at(r,low,d), at(r,high,d), at(l,high,d), uv);
}
export function casing(s, at, mat, l, r, low, high, front, back) {
  const uv=mat.map ? [l/2.8,low/2.8,r/2.8,low/2.8,r/2.8,high/2.8,l/2.8,high/2.8] : undefined;
  panel(s,at,mat,l,r,low,high,front,uv);
  for (const u of [l,r]) s.quad(mat,at(u,low,back),at(u,low,front),at(u,high,front),at(u,high,back));
  for (const y of [low,high]) s.quad(mat,at(l,y,back),at(r,y,back),at(r,y,front),at(l,y,front));
}
export function wallFace(s, at, mat, length, bottom, top, openings, scale=3.3) {
  const cuts = [...new Set([0,length,...openings.flatMap(o=>[o.l,o.r])])].sort((a,b)=>a-b);
  function fill(l,r,low,high) {
    if (high-low < .001) return;
    panel(s,at,mat,l,r,low,high,0,[l/scale,low/scale,r/scale,low/scale,r/scale,high/scale,l/scale,high/scale]);
  }
  for (let i=1;i<cuts.length;i++) {
    const l=cuts[i-1], r=cuts[i], mid=(l+r)/2;
    const holes=openings.filter(o=>o.l<mid && mid<o.r).sort((a,b)=>a.y-b.y);
    let low=bottom;
    for (const o of holes) {
      fill(l,r,low,Math.min(o.y,top));
      low=Math.max(low,o.t);
    }
    fill(l,r,low,top);
  }
}
// Cut the openings in the same masonry that reaches the measured roof edge.
export function wallToEave(s,at,mat,roof,bottom,openings){
  for(const p of roof){
    const cuts=[...new Set([p.l,p.r,...openings.flatMap(o=>[o.l,o.r]).filter(x=>x>p.l&&x<p.r)])].sort((a,b)=>a-b);
    for(let j=1;j<cuts.length;j++){
      const l=cuts[j-1],r=cuts[j],mid=(l+r)/2;
      const yl=p.y(l),yr=p.y(r),scale=3.3;
      let low=bottom;
      const fill=(tL,tR)=>{
        if(Math.max(tL,tR)<=low+.001)return;
        s.quad(mat,at(l,low,0),at(r,low,0),at(r,Math.max(low,tR),0),at(l,Math.max(low,tL),0),
          [l/scale,low/scale,r/scale,low/scale,r/scale,tR/scale,l/scale,tL/scale]);
      };
      for(const o of openings.filter(o=>o.l<mid&&mid<o.r).sort((a,b)=>a.y-b.y)){
        fill(Math.min(o.y,yl),Math.min(o.y,yr));low=Math.max(low,o.t);
      }
      fill(yl,yr);
    }
  }
}
function stoneSill(s,at,m,l,r,y,back){
  const L=l-.09,R=r+.09,front=.135;
  // The wash slopes away from the sash. Its projecting nose casts a shadow below the opening.
  s.quad(m.dressedStone,at(L,y+.018,back),at(R,y+.018,back),at(R,y-.014,front),at(L,y-.014,front));
  panel(s,at,m.trim,L,R,y-.10,y-.014,front);
  for(const u of [L,R])s.quad(m.trim,at(u,y-.10,back),at(u,y+.018,back),at(u,y-.014,front),at(u,y-.10,front));
  s.quad(m.trim,at(L,y-.10,back),at(R,y-.10,back),at(R,y-.10,front),at(L,y-.10,front));
}
function reveals(s,at,mat,l,r,y,t,back,lip=0) {
  for (const u of [l,r]) s.quad(mat,at(u,y,lip),at(u,t,lip),at(u,t,back),at(u,y,back));
  for (const h of [y,t]) s.quad(mat,at(l,h,lip),at(r,h,lip),at(r,h,back),at(l,h,back));
}

export function windowBay(s,at,m,o) {
  const {l,r,y,t,modern,glass} = o, w=r-l, h=t-y;
  const metal=o.lower ? m.frame : o.sash ? m.sash : modern ? m.frame : m.trim;
  const setback=o.lower ? -.29 : modern ? -.13 : -.23;
  reveals(s,at,modern ? m.frame : m.ashlar,l,r,y,t,setback);
  panel(s,at,glass,l,r,y,t,setback-.012);
  const bars=o.bars || (w>2.4 ? 3 : w>1.25 ? 2 : 1);
  const width=modern||o.sash||o.lower ? .045 : .095;
  if(o.sash) {
    for(const u of [l,r]) casing(s,at,metal,u-.03,u+.03,y,t,setback+.11,setback);
    for(const v of [y,t]) panel(s,at,metal,l,r,v-.024,v+.024,setback+.098);
  }
  for(let j=1;j<bars;j++){
    const u=l+j*w/bars;
    casing(s,at,metal,u-width/2,u+width/2,y,t,setback+.095,setback);
  }
  const rails=o.rails || [o.sash ? (o.shop?.76:.50) : modern ? .73 : .64];
  for (const f of rails) {
    const v=y+h*f;
    casing(s,at,metal,l,r,v-width/2,v+width/2,setback+.08,setback);
  }
  if(!modern){
    stoneSill(s,at,m,l,r,y,setback);
    casing(s,at,m.trim,l-.045,r+.045,t-.014,t+.077,.035,-.04);
  }
}

function grip(s,at,mat,u,y,front) {
  const x=front+.064;
  casing(s,at,mat,u-.036,u+.036,y+.80,y+1.25,front+.006,front);
  s.tube(mat,at(u,y+.83,x),at(u,y+1.22,x),.020,7);
  for(const h of [.85,1.20])
    s.tube(mat,at(u,y+h,front),at(u,y+h,x),.018,6);
}
function doorLeaf(s,at,m,width,wood,glass,utility) {
  const h=2.13, stile=wood ? .095 : .062, mat=wood ? m.oakDoor : m.frame;
  panel(s,at,utility ? m.metal : wood ? m.oakPanel : glass,0,width,.018,h,0);
  for(const x of [0,width-stile]) casing(s,at,mat,x,x+stile,0,h,.035,-.018);
  for(const [y,t] of [[.015,.16],[.87,.93],[h-.085,h]]) casing(s,at,mat,0,width,y,t,.038,-.018);
  if(wood) {
    const cx=width/2;
    for(const [l,r] of [[.13,cx-.04],[cx+.04,width-.13]])
      if(r-l>.07)casing(s,at,m.oakDoor,l,r,.21,.79,.018,.001);
    panel(s,at,m.doorGlass,stile+.022,width-stile-.022,1.01,2.00,.010);
    casing(s,at,mat,cx-.021,cx+.021,1,2,.035,.009);
    casing(s,at,mat,stile,width-stile,1.645,1.681,.036,.009);
  } else {
    if(utility)panel(s,at,m.doorGlass,.14,width-.15,1.34,1.90,.041);
    casing(s,at,m.handleMetal,stile,width-stile,.035,.16,.025,.005);
    casing(s,at,m.frame,.09,Math.min(width-.1,.36),h-.15,h-.086,.084,.023);
  }
  for(const h0 of [.21,1.06,1.91]) s.tube(m.handleMetal,at(.014,h0,.041),at(.014,h0+.080,.041),.012,6);
  grip(s,at,wood ? m.brass : m.handleMetal,width-.15,0,.04);
}

function stoneArch(s,at,m,l,r,spring,top,back) {
  const cx=(l+r)/2, rx=(r-l)/2, rise=top-spring;
  const count=13, depth=.14, thickness=.18;
  const pt=(angle,extra,d)=>at(cx+(rx+extra)*Math.cos(angle),spring+(rise+extra)*Math.sin(angle),d);
  for(let i=0;i<count;i++) {
    const a=i*Math.PI/count,b=(i+1)*Math.PI/count;
    const v=pt(a,0,back+.015),w=pt(b,0,back+.015);
    s.quad(m.ashlar,v,w,at(cx+rx*Math.cos(b),top+.22,back+.015),at(cx+rx*Math.cos(a),top+.22,back+.015));
    const first=a+.006,last=b-.006,cap=i===(count-1)/2 ? .085 : 0;
    s.quad(m.dressedStone,pt(first,0,depth+cap*.32),pt(last,0,depth+cap*.32),
      pt(last,thickness+cap,depth+cap*.32),pt(first,thickness+cap,depth+cap*.32));
    s.quad(m.trim,pt(first,0,back),pt(last,0,back),pt(last,0,depth),pt(first,0,depth));
    s.quad(m.ashlar,pt(first,thickness+cap,.006),pt(first,thickness+cap,depth),pt(last,thickness+cap,depth),pt(last,thickness+cap,.006));
  }
  for (const u of [l,r]) {
    for(let y=spring-.40;y>spring-2.25;y-=.40)
      casing(s,at,m.dressedStone,u-.105,u+.105,y+.008,y+.395,.13,.041);
    casing(s,at,m.trim,u-.16,u+.16,spring-.10,spring+.005,.19,-.02);
  }
}

// For a through-route both hinged leaves fold beside the jambs, with open space between them.
export function doorway(s,at,m,o) {
  const {l,r,y,t,wood,open=false}=o,w=r-l;
  const depth = open ? -.035 : (wood ? -.37 : -.27);
  const glass = open || o.clear ? m.entryGlazing : m.doorGlass;
  const jamb=wood ? m.ashlar : m.frame;
  if (!open) reveals(s,at,jamb,l,r,y,t,depth);
  for(const u of [l,r]) casing(s,at,jamb,u-.074,u+.074,y-.035,t+.04,.068,depth);
  if (!wood) casing(s,at,jamb,l-.12,r+.12,t,t+.13,.09,depth);
  const head=y+2.19;
  if(t>head+.07) {
    panel(s,at,glass,l+.055,r-.055,head,t,depth);
    for(const u of [(l+r)/2]) casing(s,at,m.frame,u-.025,u+.025,head,t,depth+.045,depth);
    if(wood && o.arch!==false) stoneArch(s,at,m,l,r,head,t,depth);
  }
  casing(s,at,wood ? m.oakDoor : m.frame,l,r,head-.068,head,depth+.052,depth-.035);
  const count=w>1.58 ? 2 : 1;
  const clear=w-.12, leaf=clear/count;
  for(let i=0;i<count;i++) {
    const direction=i===0 ? 1 : -1, hinge=i===0 ? l+.059 : r-.059;
    const towards=open ? .035 : 1;
    const sine=open ? Math.sqrt(1-towards*towards) : 0;
    const frame=(u,h,out)=>at(hinge+direction*(towards*u+sine*out),y+h,depth-sine*u+towards*out);
    doorLeaf(s,frame,m,leaf-.012,wood,glass,o.utility);
    if(count===2&&i===0){
      // The overlapping meeting strip follows this leaf when the doors swing open.
      casing(s,frame,wood?m.oakDoor:m.frame,leaf-.026,leaf+.023,.013,2.13,.044,.034);
    }
  }
  if(o.pediment){
    const cx=(l+r)/2,mat=m.dressedStone,peak=t+.55;
    casing(s,at,mat,l-.25,r+.25,t-.04,t+.13,.22,-.08);
    s.tri(mat,at(l-.25,t+.13,.12),at(r+.25,t+.13,.12),at(cx,peak,.12));
    for(const u of [l-.24,r+.24]){
      s.quad(mat,at(u,t+.15,.21),at(cx,peak+.042,.21),at(cx,peak+.042,-.02),at(u,t+.15,-.02));
      casing(s,at,mat,u-.072,u+.072,y,t-.10,.18,.002);
    }
  }
  if(o.button){
    const u=r-.002; casing(s,at,m.frame,u-.066,u+.066,y+.91,y+1.05,.089,.05);
    casing(s,at,m.handleMetal,u-.045,u+.045,y+.932,y+1.028,.095,.089);
  }
  // A flush threshold works for level entrances and the top of a stair flight.
  s.quad(m.threshold,at(l,y+.012,.075),at(r,y+.012,.075),at(r,y+.012,depth-.07),at(l,y+.012,depth-.07));
}
