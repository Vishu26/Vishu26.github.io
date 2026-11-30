import * as T from "../vendor/three.module.min.js";
import {
  block,
  column,
  solid,
  roof,
  planarUV,
  ground,
  bake,
  Surfaces,
} from "./geometry.js";
import { wallFace, windowBay, casing, doorway, panel as surfacePanel } from "./openings.js";
import { openingGrade, entranceLandings } from './elevations.js';
import { towerFlags } from './flags.js';
const HALF = Math.PI / 2;
function groupAt(parent, x, z, yaw) {
  const g = new T.Group();
  g.position.set(x, ground(x, z), z);
  g.rotation.y = yaw;
  parent.add(g);
  return g;
}
function panel(p, mat, x, y, z, w, h, back = false) {
  const mesh = solid(p, new T.PlaneGeometry(w, h), mat, x, y, z);
  mesh.rotation.y = back ? Math.PI : 0;
}
function merlons(p, m, x, y, z, count, step, side = false) {
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * step;
    block(
      p,
      m,
      x + (side ? 0 : off),
      y,
      z + (side ? off : 0),
      side ? 0.55 : step * 0.6,
      0.72,
      side ? step * 0.6 : 0.55,
    );
  }
}
function pointedTop(s, r, spring, peak) {
  s.lineTo(-r, spring);
  s.quadraticCurveTo(-r * 0.91, spring + (peak - spring) * 0.59, 0, peak);
  s.quadraticCurveTo(r * 0.91, spring + (peak - spring) * 0.59, r, spring);
}
function archWall(p, m, width, height, depth) {
  const r = 3.85;
  const s = new T.Shape();
  s.moveTo(-width / 2, 0);
  s.lineTo(-r, 0);
  pointedTop(s, r, 2.45, 4.58);
  s.lineTo(r, 0);
  s.lineTo(width / 2, 0);
  s.lineTo(width / 2, height);
  s.lineTo(-width / 2, height);
  s.closePath();
  const g = new T.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: false,
    curveSegments: 14,
  });
  g.translate(0, 0, -depth / 2);
  solid(p, planarUV(g, 3.5), m);
}
function archHeight(x,r,spring,rise) {
  // Invert the horizontal coordinate of the same quadratic used by pointedTop.
  const f=Math.max(0,1-Math.abs(x)/r);
  const t=(Math.sqrt(.0324+3.28*f)-.18)/1.64;
  return spring+rise*t*(1.18-.18*t);
}
function archRib(s,at,m,width,spring,rise,front,depth,thick) {
  const r=width/2;
  const lift=x=>archHeight(x,r,spring,rise);
  for(let i=0;i<24;i++){
    const x=-r+width*i/24, end=-r+width*(i+1)/24,y=lift(x),t=lift(end);
    s.quad(m,at(x,y,front),at(end,t,front),at(end,t+thick,front),at(x,y+thick,front));
    s.quad(m,at(x,y,front),at(end,t,front),at(end,t,depth),at(x,y,depth));
    s.quad(m,at(x,y+thick,front),at(end,t+thick,front),at(end,t+thick,depth),at(x,y+thick,depth));
  }
}
function roundel(s,at,m,u,y,r) {
  const point=(a,radius,d)=>at(u+radius*Math.cos(a),y+radius*Math.sin(a),d);
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
    s.quad(m.trim,point(a,r,.04),point(b,r,.04),point(b,.92*r,.15),point(a,.92*r,.15));
    s.quad(m.dressedStone,point(a,.92*r,.15),point(b,.92*r,.15),point(b,.74*r,.10),point(a,.74*r,.10));
    s.tri(m.ashlar,at(u,y,.085),point(a,.74*r,.10),point(b,.74*r,.10));
    if(i%3===0)s.tri(m.dressedStone,at(u,y,.13),point(a,.58*r,.12),point(b,.43*r,.12));
  }
}
function towerShield(p,m,y,z,sign,width,height) {
  const shape=new T.Shape();
  shape.moveTo(-.5,.5);shape.lineTo(.5,.5);shape.lineTo(.47,-.06);
  shape.quadraticCurveTo(.39,-.36,0,-.55);shape.quadraticCurveTo(-.39,-.36,-.47,-.06);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth:.09,bevelEnabled:true,bevelSize:.038,bevelThickness:.024,bevelSegments:2});
  g.scale(width,height,1);
  const shield=solid(p,planarUV(g,2.8),m,0,y,z);
  if(sign<0)shield.rotation.y=Math.PI;
}
function turret(p, m, x, z, h, r) {
  const shaft=column(p, m.campusStone, x, h / 2, z, r, r * 1.04, h, 8);
  const uv=shaft.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2*Math.PI*r/3.3,uv.getY(i)*h/3.3);
  for (let i = 0; i < 8; i += 2) {
    const a = (i * Math.PI) / 4;
    const q = block(
      p,
      m.trim,
      x + Math.sin(a) * r * 0.97,
      h * 0.49,
      z + Math.cos(a) * r * 0.97,
      0.12,
      h * 0.97,
      0.1,
    );
    q.rotation.y = a;
  }
  for (const y of [h * 0.35, h * 0.61, h - 1.65])
    column(p, m.trim, x, y, z, r * 1.11, r * 1.08, 0.25);
  if(r>1.4) {
    const detail=new Surfaces();
    for(let i=0;i<8;i++){
      const a=(i+.5)*Math.PI/4, co=Math.cos(a),sn=Math.sin(a);
      const face=(u,y,d)=>[x+sn*(r*.956+d)+co*u,y,z+co*(r*.956+d)-sn*u];
      for(let y=.05,j=0;y<h-1.7;y+=.67,j++)
        casing(detail,face,m.dressedStone,-.56,-.56+(j%2?.19:.31),y,y+.657,.055,.015);
      if(i%2===0)for(const y of [3.0,6.50,10.85,15.85]){
        casing(detail,face,m.ashlar,-.30,.30,y,y+1.28,.10,.025);
        surfacePanel(detail,face,m.bay,-.20,.20,y+.12,y+1.14,.107);
        casing(detail,face,m.trim,-.022,.022,y+.12,y+1.14,.15,.10);
        casing(detail,face,m.dressedStone,-.34,.34,y-.025,y+.10,.18,.06);
      }
    }
    detail.finish(p);
  }
  column(p, m.trim, x, h - 0.6, z, r * 1.05, r * 1.05, 1.15);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const t = block(
      p,
      m.trim,
      x + Math.sin(a) * r * 0.85,
      h + 0.26,
      z + Math.cos(a) * r * 0.85,
      r * 0.69,
      0.72,
      0.45,
    );
    t.rotation.y = a;
  }
}
function brookings(root, m) {
  const p = groupAt(root, 81.4, -2.2, 1.445);
  const carvings=new Surfaces();
  for (const x of [-5.25, 5.25])
    block(p, m.stone, x, -1.68, 0, 2.8, 3.36, 15, 3.5);
  archWall(p, m.campusStone, 13.2, 17.4, 15);
  for (const sign of [-1, 1]) {
    const face = sign * 7.52;
    const front=(u,y,d)=>[sign*u,y,face+sign*d];
    for(let band=0;band<3;band++)archRib(carvings,front,m.trim,7.70+.28*band,2.45,2.13+.13*band,.30-band*.095,-.12,.18);
    for(const u of [-4.14,4.14])casing(carvings,front,m.ashlar,u-.29,u+.29,0,2.58,.34,-.08);
    const bayAt=(u,y,d)=>front(u-5.46,y,.43+d);
    const holes=[1,2].map((n)=>({l:n===1?.51:5.75,r:n===1?5.18:10.4,y:7.56,t:13.54,glass:n===1?m.bay:m.bayLit,bars:3,rails:[.34,.68]}));
    wallFace(carvings,bayAt,m.campusStone,10.92,6.58,16.97,holes);
    for(const o of holes){
      windowBay(carvings,bayAt,m,o);
      for(const u of [o.l,o.r])casing(carvings,bayAt,m.dressedStone,u-.10,u+.10,o.y-.12,o.t+.12,.17,-.12);
      casing(carvings,bayAt,m.trim,o.l-.15,o.r+.15,o.t+.06,o.t+.29,.14,-.03);
      const pane=(o.r-o.l)/3;
      for(let j=0;j<3;j++)for(const top of [.34,.68,1]){
        const center=o.l+(j+.5)*pane, crown=o.y+(o.t-o.y)*top;
        archRib(carvings,(u,y,d)=>bayAt(center+u,y,d),m.trim,pane-.08,crown-.25,.22,-.095,-.23,.095);
      }
    }
    for(let y=14.1;y<17;y+=1.08)casing(carvings,bayAt,m.trim,5.18,5.71,y,y+.18,.17,-.04);
    towerShield(p,m.dressedStone,5.51,face+sign*.12,sign,1.05,.94);
    for(const side of [-1,1]){
      roundel(carvings,front,m,side*3.34,5.06,.49);
      casing(carvings,front,m.ashlar,side*4.57-.095,side*4.57+.095,0,6.35,.15,-.03);
    }
    for (const y of [6.4, 17.55])
      block(p, m.trim, 0, y, face, 13.4, 0.25, 0.46);
    merlons(p, m.trim, 0, 17.99, face, 7, 1.8);
    block(p, m.trim, 0, 17.97, face, 2.6, 0.72, 0.61);
    for(let i=-3;i<=3;i++){
      const u=i*1.60;
      casing(carvings,front,m.dressedStone,u-.078,u+.078,15.09,17.74,.53,.39);
    }
    towerShield(p,m.dressedStone,16.64,face+sign*.57,sign,.65,.78);
    for (const k of [-1, 1])
      column(p, m.trim, k * 1.18, 18.75, face, 0.03, 0.17, 1.2, 5);
    for (const sx of [-1, 1]) turret(p, m, sx * 6.72, sign * 7.12, 20.2, 1.72);
  }
  // The stone vault is divided into bays. Its ribs continue down the side walls to short capitals.
  for(const z of [-5.1,-1.7,1.7,5.1]){
    const section=(u,y,d)=>[u,y,z+d];
    archRib(carvings,section,m.dressedStone,7.5,2.39,2.08,.12,-.12,.14);
    for(const x of [-3.77,3.77]){
      casing(carvings,section,m.ashlar,x-.095,x+.095,0,2.38,.115,-.115);
      casing(carvings,section,m.dressedStone,x-.14,x+.14,2.29,2.45,.16,-.16);
    }
  }
  for(const side of [-1,1]){
    const inside=(u,y,d)=>[side*(3.85-d),y,side*u];
    // The corridor's side doors are set into projecting stone surrounds.
    doorway(carvings,(u,y,d)=>inside(u,y,d+.43),m,{l:-.92,r:.92,y:.03,t:2.65,wood:true});
  }
  carvings.finish(p);
  p.updateWorldMatrix(true,false);
  return [-1,1].map(sx=>{
    column(p, m.metal, sx * 6.72, 23.56, 7.12, 0.045, 0.06, 6.7);
    return {position:p.localToWorld(new T.Vector3(sx*6.72,26.8,7.12)),material:sx<0?m.usFlag:m.campusFlag};
  });
}
// Landmark meshes are built in local metres. Sample the same world-space walking
// surface as the player before cutting their openings and placing their landings.
function landmarkEntry(group,frame,m,opening,landings,aprons){
  group.updateWorldMatrix(true,false);
  const v=new T.Vector3(), origin=group.getWorldPosition(new T.Vector3()).y;
  const world=(u,y,d=0)=>v.fromArray(frame(u,y-origin,d)).applyMatrix4(group.matrixWorld).toArray();
  const y=openingGrade(world,opening.l,opening.r,landings.surface)+.022;
  landings.add(aprons,world,m,{...opening,y});
  return {...opening,y:y-origin,t:opening.t+y-origin};
}
function chapel(root,m,landings,aprons) {
  const p = groupAt(root, -251.45, -26.3, 1.445);
  block(p, m.stone, 0, 5.3, 0, 15.4, 10.6, 37.7, 3.5);
  const detail=new Surfaces();
  const ridge = new T.Group();
  ridge.rotation.y = HALF;
  p.add(ridge);
  roof(ridge, m.slate, 0, 10.35, 0, 38.6, 15.9, 5.8);
  for (const s of [-1, 1]) {
    const z = 19.3 * s;
    const g = new T.Shape();
    g.moveTo(-7.8, 9.7);
    g.lineTo(0, 16.4);
    g.lineTo(7.8, 9.7);
    g.closePath();
    solid(
      p,
      planarUV(
        new T.ExtrudeGeometry(g, { depth: 0.45, bevelEnabled: false }),
        3.4,
      ),
      m.stone,
      0,
      0,
      z - 0.22,
    );
    for (const x of [-7.45, 7.45]) {
      turret(p, m, x, z, 15.65, 0.92);
      column(p, m.trim, x, 17.1, z, 0, 0.81, 2.75, 6);
    }
    const front=(u,y,d)=>[u*s,y,z+s*(.25+d)];
    const face=(u,y,d)=>front(u-4.7,y,d);
    const opening={l:3.45,r:5.95,y:0,t:2.85,wood:true};
    const west=s===-1;
    const portal=(u,y,d)=>front(u-4.70+(west?.66:0),y,d+(west?2.74:0));
    const door=landmarkEntry(p,portal,m,opening,landings,aprons);
    if(west){
      // The surveyed main door is at the outer face of the projecting west porch.
      wallFace(detail,(u,y,d)=>portal(u+1.85,y,d),m.ashlar,5.70,door.y-.62,3.66,[{...door,l:door.l-1.85,r:door.r-1.85}]);
      for(const u of [1.85,7.55])detail.quad(m.ashlar,portal(u,door.y-.36,0),portal(u,3.66,0),portal(u,3.66,-2.74),portal(u,door.y-.36,-2.74));
      casing(detail,portal,m.dressedStone,1.79,7.61,3.55,3.71,.095,-2.75);
    }
    const width=8.0, spring=10.38, rise=2.86, r=width/2;
    const arch=x=>archHeight(x,r,spring,rise);
    wallFace(detail,face,m.campusStone,9.4,0,13.4,[west?opening:door,{l:.7,r:8.7,y:3.87,t:13.35}]);
    doorway(detail,portal,m,door);
    for(let i=0;i<32;i++){const l=-r+width*i/32,e=-r+width*(i+1)/32,a=arch(l),b=arch(e);
      detail.quad(m.chapelGlass,front(l,3.87,-.22),front(e,3.87,-.22),front(e,b,-.22),front(l,a,-.22));
      detail.quad(m.campusStone,front(l,a,0),front(e,b,0),front(e,13.46,0),front(l,13.46,0));}
    archRib(detail,front,m.trim,width,spring,rise,.16,-.23,.22);
    for(let i=0;i<=8;i++){const u=-r+i; casing(detail,front,m.trim,u-.049,u+.049,3.84,arch(u),-.02,-.24);}
    for(const h of [5.6,8.34,10.18])casing(detail,front,m.trim,-r,r,h,h+.085,-.03,-.22);
    for(const u of [-3,-1,1,3])archRib(detail,(x,y,d)=>front(u+x,y,d),m.trim,1.94,9.69,1.42,-.035,-.16,.066);
    casing(detail,front,m.trim,-4.22,4.22,3.68,3.9,.24,-.22);

    for (let i = -6; i <= 6; i += 2) {
      block(p, m.trim, i, 16.45 - Math.abs(i) * 0.8, z, 0.56, 0.75, 0.6);
    }
    column(p, m.trim, 0, 17.2, z, 0, 0.48, 1.85, 6);
  }
  for (const side of [-1, 1])
    for (let z = -14; z < 18; z += 5.6) {
      block(p, m.trim, side * 7.94, 4.92, z, 0.74, 9.85, 0.7);
      const sideWindow = new T.Group();
      sideWindow.position.set(side * 7.74, 2.1, z + 2.65);
      sideWindow.rotation.y = side * HALF;
      p.add(sideWindow);
      block(sideWindow, m.trim, 0, 3.18, 0, 3.1, 6.35, 0.14);
      block(sideWindow, m.glass, 0, 3.2, 0.1, 2.7, 5.8, 0.12);
      block(sideWindow, m.trim, 0, 3.2, 0.2, 0.12, 5.85, 0.1);
      block(sideWindow, m.trim, 0, 4.9, 0.21, 2.7, 0.15, 0.1);
    }
  // The north-side entry occupies the west return of the mapped side wing.
  const north=(u,y,d)=>[7.31+u,y,4.16-d];
  const entry=landmarkEntry(p,north,m,{l:1.62,r:3.64,t:2.42,wood:false,ramp:true},landings,aprons);
  wallFace(detail,north,m.campusStone,5.32,entry.y-.65,3.58,[entry]);
  doorway(detail,north,m,entry);
  wallFace(detail,(u,y,d)=>[12.63+d,y,4.16+u],m.campusStone,14.55,entry.y-.65,3.58,[]);
  wallFace(detail,(u,y,d)=>[12.63-u,y,18.71+d],m.campusStone,5.32,entry.y-.65,3.58,[]);
  detail.quad(m.slate,[7.31,4.31,4.16],[12.63,3.58,4.16],[12.63,3.58,18.71],[7.31,4.31,18.71]);
  for(const z of [4.16,18.71])detail.tri(m.campusStone,[7.31,3.58,z],[12.63,3.58,z],[7.31,4.31,z]);
  detail.finish(p);
}
function library(root,m,landings,aprons) {
  const entries=new Surfaces();
  const p = groupAt(root, -150.4, -64.8, -0.124);
  // The upper screen extends beyond the glazed ground floor. The main doors sit back under the south porch.
  block(p, m.plinth, 0, -0.92, 0, 61.1, 1.78, 62, 3.5);
  block(p, m.curb, 0, 3.52, 0, 70.5, 0.3, 70.7);
  block(p, m.libraryGlass, 0, 5.02, 0, 65.9, 2.75, 66.2, 2.7);
  block(p, m.glass, 0, 9.7, 0, 66, 6.62, 66.4);
  block(p, m.cream, 0, 13.18, 0, 70.6, 0.48, 70.8);
  block(p, m.atriumTile, 4.04, -0.037, 28.0, 6.2, 0.055, 7.68, 2.2);
  block(p, m.interior, 4.04, 1.63, 24.17, 6.2, 3.24, .13);
  block(p, m.wood, 2.43, .69, 25.22, 2.63, 1.38, .67);
  block(p, m.plinth, 2.43, 1.39, 25.22, 2.73, .075, .75);
  for(const side of [1.0,7.07])
    block(p,m.interior,side,1.69,26.46,.10,3.34,4.54);
  for(const depth of [25.1,27.25])
    block(p,m.ceilingLight,4.04,3.32,depth,2.05,.043,.20);
  function entrance(side,center,depth,open=false) {
    const co=Math.cos(side*HALF),sn=Math.sin(side*HALF);
    const at=(u,y,d)=>[co*(u+center)+sn*(depth+d),y,-sn*(u+center)+co*(depth+d)];
    const opening={l:-1.64,r:1.64,y:.025,t:2.79,wood:false,open,clear:side===0};
    const door=(side===0&&!open)?opening:landmarkEntry(p,at,m,opening,landings,aprons);
    doorway(entries,at,m,door);
    if(!open)casing(entries,at,m.enamel,-1.82,1.82,2.85,2.95,.14,-.09);
    if(side!==0){
      const back=(side===1?30.55:31)-depth,top=Math.max(3.38,door.t+.12);
      for(const u of [-1.69,1.69]){
        entries.quad(m.libraryGlass,at(u,door.y,back),at(u,door.y,0),at(u,top,0),at(u,top,back));
        surfacePanel(entries,at,m.frame,u-.029,u+.029,door.y,top,0);
      }
      surfacePanel(entries,at,m.enamel,-1.72,1.72,door.t+.04,top,.02);
      entries.quad(m.curb,at(-1.72,top,back),at(1.72,top,back),at(1.72,top,.06),at(-1.72,top,.06));
    }
  }
  for (let s = 0; s < 4; s++) {
    const face = new T.Group();
    face.rotation.y = s * HALF;
    p.add(face);
    if (s === 0) {
      panel(face, m.libraryName, 0, 9.7, 35.22, 10.7, 6.48);
      entrance(s,4.04,28.65);entrance(s,4.04,30.66,true);
      block(face,m.ceilingLight,4.04,3.32,29.9,1.12,.045,.29);
    }
    if (s === 1) entrance(s,-26.87,34.77);
    if (s === 2) {
      entrance(s,-3.7,32.98);
      entrance(s,-23.33,33.0);
    }
    const depth=(s%2===0?31:30.55)+.027;
    const span=s%2===0?30.55:31;
    const gaps=s===0?[[.94,7.14]]:s===1?[[-28.56,-25.18]]:s===2?[[-25.02,-21.64],[-5.39,-2.01]]:[];
    let edge=-span;
    for(const [left,right] of [...gaps,[span,span]]){
      const width=left-edge;
      if(width>.01){
        block(face,m.libraryGlass,(edge+left)/2,1.47,depth-.077,width,3.86,.10,2.7);
        for(const y of [.86,2.31])block(face,m.enamel,(edge+left)/2,y,depth+.025,width,.047,.052);
      }
      edge=right;
    }
    for(let x=-28.8;x<30;x+=2.85){if(s===0&&Math.abs(x-4.04)<3.1||s===1&&Math.abs(x+26.9)<2||s===2&&Math.min(Math.abs(x+3.7),Math.abs(x+23.3))<2)continue;
      block(face,m.frame,x,1.66,depth,.055,3.33,.075);}
    for (let x = -30; x <= 30; x += 7.5) {
      block(face, m.trim, x, 1.7, 33.55, 0.62, 3.4, 0.72);
      if (!gaps.some(([left,right])=>left-.08<x&&x<right+.08))
        block(face, m.metal, x, 1.7, 31.08, 0.12, 3.4, 0.14);
    }
    for (let x = -33.5; x <= 34; x += 1.7)
      if (s !== 0 || Math.abs(x) > 5.2)
        block(face, m.cream, x, 9.74, 34.7, 0.37, 6.5, 0.86);
    for (let y = 6.62; y < 13; y += 1.28)
      block(face, m.trim, 0, y, 34.75, 68, 0.22, 0.81);
    for (const y of [3.9, 5.12, 6.35])
      block(face, m.enamel, 0, y, 33.19, 66.1, 0.13, 0.14);
  }
  entries.finish(p);
  column(p, m.glass, 0, 15.0, 0, 11.3, 11.2, 3.5, 8);
  column(p, m.trim, 0, 16.86, 0, 12.4, 12.7, 0.48, 8);
  column(p, m.slate, 0, 17.65, 0, 0.5, 12.44, 1.2, 8);
}
export function addLandmarks(scene,m,data,landings=entranceLandings()) {
  const root = new T.Group();
  const aprons=new Surfaces();
  const mounts=brookings(root,m);
  chapel(root,m,landings,aprons);
  library(root,m,landings,aprons);
  aprons.finish(scene);
  bake(root, scene);
  return towerFlags(scene,mounts);
}
