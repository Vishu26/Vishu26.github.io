import * as T from "../vendor/three.module.min.js";
import { ground, clamp, contains, Surfaces, wallRing } from "./geometry.js";

import { panel, casing, wallFace, wallToEave, windowBay, doorway } from "./openings.js";
import { plazaFrontage, shopHead, terraceShops } from "./frontages.js";

import { buildingGrade, edgeFrame, entranceLandings, lowerWindow, openingGrade, passageEdges, perimeterRoof, roofSteps, soffitHeight } from './elevations.js';
import { curtainWall, facadeFinish, glazedFloors } from './glass-facades.js';
import { buildSeverTower, buildQuadVault, quadVault, severTower } from './hilltop-passages.js';
import { arcadeBack, arcadeCeiling, arcadeEdge, arcadeUpper, buildArcade } from './quad-arcade.js';
import { cupplesOriel, cupplesPortal } from './quad-stonework.js';
import { givensRooflights, roofEdge } from './rooflines.js';
import { gatewayFace, greenGateway, engineeringVestibules, jubelBridge, engineeringCanopy } from './engineering-gateway.js';
import { jubelWall, jubelExterior } from './jubel-hall.js';
import { buildBeaumont, isBeaumont } from './beaumont.js';
import { mallinckrodtFace } from './mallinckrodt.js';

const landmarks = new Set(["Brookings Hall", "Graham Chapel", "Olin Library"]);
function profile(b) {
  const n = b.name;
  if(b.type==='garage'||b.type==='shed')return 'outbuilding';
  if(['house','detached','apartments','residential'].includes(b.type)||
    (b.district==='Off'&&/^\d/.test(n)))return 'residential';
  if(n==='Green Hall'||n==='McKelvey Hall')return 'collegiate';
  if(b.district==='South 40' && /House|Residence Hall|Commons/.test(n))return "residential";
  if (/Schnuck|Sumers Welcome/.test(n)) return "pavilion";
  if (/Weil Hall/.test(n)) return "studio";
  if (/Kemper|Steinberg/.test(n)) return "museum";
  if (/Garage|Parking Facility/i.test(n)) return "garage";
  if (/Bixby|Givens/.test(n)) return "atelier";
  if (
    /Brookings|Cupples|Sever|Ridgley|Umrath Hall|Eads|January|Duncker|Busch Hall|Wilson|McMillan Hall|Women.s Building|Brown Hall|Crow Hall|Seigle|Anheuser|Danforth University Center/.test(
      n,
    )
  )
    return "collegiate";
  if (
    /Knight Hall|Bauer|Hillman|Jubel|Brauer|Green Hall|McKelvey|Whitaker|Lopata|Jolley|Urbauer|Laboratory|McDonnell|Wrighton|Rudolph|Rebstock|Louderman/.test(
      n,
    )
  )
    return "academic";
  if (b.built && b.built < 1945 && b.name && !/^\d|House|Apartment/.test(n))
    return "collegiate";
  return b.name && !/House|Apartment|Shed|Facility/.test(n)
    ? "academic"
    : "residential";
}
function elevation(mesh, p, holes, y, mat) {
  mesh.polygon(mat, p, holes || [], () => y, 3);
}

function outbuildingFace(s, detail, frame, b, m, wall, roof, bottom) {
  const {at,len}=frame, openings=[];
  const [u,v]=b.serviceFront?frame.project(b.serviceFront):[-1,Infinity];
  if(u>0 && u<len && Math.abs(v)<.04){
    const garage=b.type==='garage', bays=garage?Math.max(1,Math.round(len/3.6)):1;
    const width=Math.min(len/bays-.36,garage?3.5:1.3);
    for(let i=0;i<bays&&width>.66;i++){
      const center=len*(i+.5)/bays,l=center-width/2,r=center+width/2;
      const y=openingGrade(at,l,r)+.025;
      const cap=Math.min(...roof.filter(p=>p.l<r&&p.r>l).flatMap(p=>[p.y(Math.max(l,p.l)),p.y(Math.min(r,p.r))]));
      const t=Math.min(y+(garage?2.26:2.12),cap-.12);
      if(t-y<1.55)continue;
      openings.push({l,r,y,t});
      const recess=-.12;
      casing(s,at,m.frame,l,r,y,t,recess,0);
      panel(s,at,m.sash,l+.06,r-.06,y+.035,t-.065,recess+.008);
      if(garage)for(let h=y+.41;h<t-.13;h+=.41)
        panel(detail,at,m.coping,l+.06,r-.06,h,h+.022,recess+.012);
      const handle=garage?center:r-.18;
      casing(detail,at,m.handleMetal,handle-.10,handle+.10,y+(garage?.29:.94),y+(garage?.33:.99),recess+.05,recess+.008);
    }
  }
  wallToEave(s,at,wall,roof,bottom,openings);
}
function decodeRoof(b, buffer) {
  if (!b.roof) return null;
  const [offset, v, t, rings] = b.roof;
  const xyz=new Int16Array(buffer,offset,v*3),origin=b.roofOrigin||[0,0],scale=b.roofScale||40;
  const point = (i) => [
    origin[0]+xyz[3 * i] / scale,
    xyz[3 * i + 1] / scale,
    origin[1]+xyz[3 * i + 2] / scale,
  ];
  const edges=[];
  let start = 0;
  for (const count of rings) {
    for (let i = 0; i < count; i++) {
      const a = point(start + i),
        b = point(start + ((i + 1) % count));
      edges.push([[a[0],a[2]],[b[0],b[2]],a[1],b[1]]);
    }
    start += count;
  }
  return {point,edges,index:new Uint16Array(buffer,offset+v*6,t*3)};
}
function roofSurface(s,{point,index},mat){
  for(let i=0;i<index.length;i+=3)s.top(mat,point(index[i]),point(index[i+1]),point(index[i+2]),3.6);
}
// Each fitted face is a single plane. Vertical returns close genuine changes in roof level.
function fittedRoof(s,b,m,wallMat,style,perimeter) {
  for(const f of b.facets){
    const [dx,dz,k]=f.plane, y=(x,z)=>dx*x+dz*z+k;
    if(f.finish==='slatePitch'||f.finish==='shinglePitch'){
      // Lay courses parallel to the eave. Measure the second texture axis
      // along the slope so a steep hip keeps the same slate size as its wing.
      const grade=Math.hypot(dx,dz),nx=dx/grade,nz=dz/grade,stretch=Math.hypot(1,grade);
      const uv=([x,,z])=>[(nz*x-nx*z)/3.6,(nx*x+nz*z)*stretch/3.6];
      const finish=f.finish==='shinglePitch'?m.shingles:b.name==='Simon Hall'?m.brownSlate:m.campusSlate;
      s.polygon(finish,f.p,f.holes||[],y,3.6,Infinity,uv);
      continue;
    }
    const slate=Math.hypot(dx,dz)>.18 && (b.entryBays||['residential','collegiate','atelier'].includes(style));
    const mat=f.finish==='whiteDeck'?m.whiteDeck:f.finish==='darkDeck'?m.darkDeck:f.finish==='flyTower'?m.studioMetal:
      slate && (b.entryBays||b.roofSource==='Skinker aerial and street elevations')?m.engineeringSlate:
      f.finish==='plant'?m.enamel:f.finish==='studioNorth'?m.studioNorth:
      f.finish==='studioMetal'?m.studioMetal:slate?m.slate:m.roofMembrane;
    s.polygon(mat,f.p,f.holes||[],y,3.6);
  }
  for(const [a,c,len] of roofSteps(b.facets,perimeter)){
    const material=Math.max(a[1]-a[3],c[1]-c[3])<.45?m.flashing:wallMat;
    s.quad(material,[a[0],a[3],a[2]],[c[0],c[3],c[2]],c.slice(0,3),a.slice(0,3),
      [0,a[3]/3.3,len/3.3,c[3]/3.3,len/3.3,c[1]/3.3,0,a[1]/3.3]);
  }
}
export function entranceLocations(b,rings) {
  const doors=new Map(rings.map(r=>[r,new Map()]));
  const points=[...b.doors||[],...b.approachDoors||[]];
  // The third north bay is recessed beneath the January–Ridgley link.
  const historic=b.name==='January Hall'?points.push([-15.00,23.90])-1:-1;
  for(const [index,pt] of points.entries()) {
    if(b.name==='Jubel Hall'&&b.entryBays&&!b.entryDetails?.[index]?.parkReturn)continue;
    if(b.portals?.some(([a,c])=>{
      const frame=edgeFrame(a,c,1),[u,n]=frame.project(pt);
      return frame.len<=4.1 && Math.hypot(n,u-clamp(u,0,frame.len))<.6;
    }))continue;
    let best=null, distance=b.arcade?4.8:2.8;
    for (const ring of rings) for(let i=0;i<ring.length;i++) {
      const f=edgeFrame(ring[i],ring[(i+1)%ring.length],1);
      if(f.len<1.03)continue;
      const [s,n]=f.project(pt),u=clamp(s,.51,f.len-.51),d=Math.hypot(u-s,n);
      if(d<distance){best={ring,i,u,len:f.len};distance=d;}
    }
    if(!best)continue;
    const {ring,i,u,len}=best,map=doors.get(ring),row=map.get(i)||[];
    const info=index===historic?{kind:'main',historic:true}:b.entryDetails?.[index]||{},existing=row.find(o=>Math.abs(o.u-u)<.84);
    if(existing){Object.assign(existing,info);continue;}
    row.push({u,len,...info});map.set(i,row);
  }
  for(const rows of doors.values())for(const row of rows.values()){
    row.sort((a,c)=>a.u-c.u);
    for(const [j,o] of row.entries()){
      const secondary=['emergency','exit','service'].includes(o.kind);
      const pair=o.leaves?o.leaves===2:o.kind==='main'||(!secondary&&(o.survey||profile(b)!=='residential'));
      const half=Math.min(pair?1.05:.55,o.u-.035,o.len-o.u-.035);
      const left=Math.max(j?(row[j-1].u+o.u)/2+.025:0,o.u-half);
      const right=Math.min(j+1<row.length?(o.u+row[j+1].u)/2-.025:o.len,o.u+half);
      o.w=right-left;o.center=(left+right)/2;
    }
  }
  return doors;
}
function facade(s,b,ring,hole,base,top,style,m,footing,seq,stone,assigned,details,plaque,levels,exteriorOnly=false) {
  const {landings,storey,roofs,lower}=levels;
  const skinker=b.name==='Green Hall'||b.name==='McKelvey Hall';
  const modern=!["collegiate","residential","atelier"].includes(style);
  const area=ring.reduce((sum,a,i)=>{const v=ring[(i+1)%ring.length];return sum+a[0]*v[1]-v[0]*a[1];},0);
  const sign=(area>0?1:-1)*(hole?-1:1);
  for(let i=0;i<ring.length;i++) {
    if(levels.covered?.get(ring)?.has(i))continue;
    const a=ring[i],end=ring[(i+1)%ring.length],frame=edgeFrame(a,end,sign),{at,len}=frame;
    if(len<.012)continue;
    const mid=at(len/2,0), exterior=at(len/2,0,.12), interior=at(len/2,0,-.12);
    if(b.name==='Green Hall'&&gatewayFace(mid[0],mid[2]))continue;
    const cut=exteriorOnly&&contains(exterior[0],exterior[2],b.p)===contains(interior[0],interior[2],b.p);
    if(cut&&b.entryBays&&b.passages.some(p=>p.kind.endsWith('Vestibule')&&contains(exterior[0],exterior[2],p.p)))continue;
    // The main gallery has a high ceiling. Its individual vestibules have
    // lower roofs and a glazed door head at their own local street elevation.
    const upperPortal=b.name==='Lopata Hall'&&!exteriorOnly&&levels.covered.has(ring);
    const bottom=upperPortal?Math.max(ground(...a),ground(...end))+2.88:footing;
    const roof=(!cut&&roofs?.get(ring)?.[i])||[{l:0,r:len,y:u=>{
      if(!cut)return levels.top;
      const [x,,z]=at(u,0,.05);return soffitHeight(b,x,z,top);
    }}];
    const roofLimit=(l,r)=>Math.min(...roof.filter(p=>p.r>l&&p.l<r).map(p=>Math.min(p.y(Math.max(p.l,l)),p.y(Math.min(p.r,r)))));
    const high=Math.max(...roof.map(p=>Math.max(p.y(p.l),p.y(p.r))));
    if(high<=bottom)continue;
    if(b.name==='Jubel Hall' && !cut && jubelWall(s,m,frame,roof,bottom))continue;
    if(style==='outbuilding'){
      outbuildingFace(s,details(a,end).near,frame,b,m,stone,roof,bottom);
      continue;
    }
    if(b.arcade&&!exteriorOnly&&arcadeEdge(a,end)){arcadeUpper(s,at,m,len,bottom,roof);continue;}
    const galleryBack=cut&&b.arcade&&arcadeBack(a,end);
    const finish=cut?'masonry':facadeFinish(b.name,mid[0],mid[2]),tile=details(a,end);
    const retail=!hole && plazaFrontage(b.name,mid,exterior);
    const sash=style==='residential' && b.district==='South 40' && b.built>=1990;
    const openings=[];
    for(const e of assigned?.get(i)||[]){
      const l=e.center-e.w/2,r=e.center+e.w/2;
      const y=Math.max(bottom,openingGrade(at,l,r,landings.surface)+.022),cap=roofLimit(l,r);
      if(y+2.18>cap)continue;
      const secondary=['service','emergency','exit'].includes(e.kind);
      const wood=!modern&&!secondary&&b.district!=='South 40'&&!skinker&&!b.passageCeiling;
      const pediment=b.name==='Cupples I Hall'&&e.survey===73;
      openings.push({...e,l,r,y,t:Math.min(cap-.02,y+(wood?2.84:secondary?2.23:2.62)),door:true,wood,
        utility:secondary,arch:wood&&!pediment&&!hole,pediment});
    }
    const glazed=['pavilion','studio','forum','lobby','engineeringGlass','jubelLobby'].includes(finish);
    const mallinckrodt=b.name==='Mallinckrodt Student Center'&&mallinckrodtFace(s,tile.near,m,b,a,frame,roof,bottom,openings);
    if(!mallinckrodt && glazed){
      const foot=Math.min(base,...openings.map(o=>o.y),openingGrade(at,len*.5,len*.5));
      curtainWall(s,tile.near,at,m,len,bottom,foot,roof,openings,finish);
    }else if(!mallinckrodt){
      const repeat=style==='garage'?4.8:modern?3.95:3.65;
      const bays=Math.max(1,Math.round(len/repeat)),span=len/bays;
      const conflicts=o=>openings.some(d=>d.door&&o.l<d.r+.19&&o.r>d.l-.19&&o.y<d.t+(d.pediment?.62:.16)&&o.t>d.y-.13);
      for(let j=0;j<bays&&(!cut||galleryBack)&&!['steel','limestone'].includes(finish);j++){
        const u=span*(j+.5),w=Math.min(span-.22,span*(retail?.77:style==='museum'?.43:style==='garage'?.85:modern?.7:.56));
        if(w<.70)continue;
        const l=u-w/2,r=u+w/2,grade=openingGrade(at,l,r),cap=roofLimit(l,r);
        if(lower&&bottom<base-1){
          const o=lowerWindow(base,storey,grade,u,span);
          if(o&&o.y>=bottom&&o.t+.11<cap&&!conflicts(o))openings.push({...o,glass:m.bay});
        }
        for(let f=0;f<levels.floorLimit&&base+f*storey<cap;f++){
          if(style==='museum'&&(f===0||j%4!==1))continue;
          const shop=retail&&f===0;
          const y=Math.max(base+f*storey+(shop?.28:modern?.78:.90),grade+(modern?.14:.20));
          const t=Math.min(base+(f+1)*storey-.49,cap-.36);
          if(y<bottom+.01||t<y+.58)continue;
          const seed=(seq*37+i*11+j*7+f*13)%31;
          const glass=style==='garage'?m.recess:modern?(seed<6?m.officeLit:seed%2?m.office:m.officeCool):(seed<6?m.bayLit:m.bay);
          if(b.name==='Cupples I Hall'&&y>grade+3.5){
            const point=at(u,y);
            if(Math.abs(point[0]-14.1)<3.30&&Math.abs(point[2]+66.35)<.98)continue;
          }
          const o={l,r,y,t,modern,glass,sash,shop,spandrel:b.name==='Sever Hall'&&len>16&&f>0};if(!conflicts(o))openings.push(o);
        }
      }
      const wallMat=cut&&b.arcade?m.ashlar:cut&&b.name==='Lopata Hall'?m.galleryBrick:
        finish==='steel'?m.museumSteel:finish==='limestone'?m.ashlar:stone;
      const course=Math.min(high,base+storey);
      if(retail)wallFace(s,at,m.ashlar,len,bottom,course,openings,2.9);
      wallToEave(s,at,wallMat,roof,retail?course:bottom,openings);
      if(retail&&len>1.4)casing(tile.near,at,m.dressedStone,0,len,course-.09,course+.08,.092,-.01);
      if(finish==='steel'){
        for(const p of roof)for(let y=base+2.7;y<Math.min(p.y(p.l),p.y(p.r))-.2;y+=2.7)
          panel(tile.near,at,m.curtainFrame,p.l,p.r,y-.007,y+.007,.012);
      }
    }
    if(skinker&&!cut&&!glazed&&len>2.2){
      for(const h of [base+.30,base+storey-.07,base+storey*2-.07]){
        if(h<bottom+.2||h+.14>roofLimit(0,len)||openings.some(o=>o.door&&o.y<h&&o.t>h))continue;
        casing(s,at,m.dressedStone,0,len,h,h+.105,.075,-.018);
      }
    }
    for(const o of openings){
      if(o.door){
        doorway(tile.near,at,m,o);
        if(o.pediment){
          cupplesPortal(tile.near,at,m,o);
          cupplesOriel(s,at,m,o,roofLimit(o.l,o.r));
        }
        landings.add(s,at,m,o);plaque(tile.near,at,m,b.owner||b,o,len,openings,sign);
      }
      else windowBay(tile.near,at,m,o);
      if(o.parkReturn){
        for(const u of [o.l,o.r])casing(s,at,m.dressedStone,u-.115,u+.115,o.y-.08,o.t+.29,.18,-.09);
        casing(s,at,m.ashlar,o.l-.23,o.r+.23,o.t+.045,o.t+.35,.19,-.09);
        for(let u=o.l-.16;u<o.r+.22;u+=.105)casing(tile.near,at,m.dressedStone,u,u+.029,o.t+.06,o.t+.325,.203,.178);
      }
      if((skinker||b.entryBays)&&!o.door&&o.t-o.y>1.1){
        for(const u of [o.l,o.r])casing(tile.near,at,m.ashlar,u-.09,u+.09,o.y-.05,o.t+.09,.065,-.03);
        casing(tile.near,at,m.dressedStone,o.l-.13,o.r+.13,o.t+.01,o.t+.16,.094,-.03);
      }
      if(o.spandrel){
        const low=o.y-.84,high=o.y-.12;
        panel(s,at,m.brick,o.l,o.r,low,high,.018,[o.l/2.3,low/2.3,o.r/2.3,low/2.3,o.r/2.3,high/2.3,o.l/2.3,high/2.3]);
        for(const u of [o.l,o.r])casing(tile.near,at,m.dressedStone,u-.058,u+.058,low,o.t+.06,.075,-.03);
      }
      if(o.shop&&o.r-o.l>1)shopHead(tile.near,at,m,o,b.name==='Zetcher House I'&&mid[0]<-572);
      panel(tile.far,at,o.door?(o.wood?m.oakDoor:o.utility?m.metal:m.doorGlass):o.glass,o.l,o.r,o.y,o.t,0);
      if(!o.door&&!modern)panel(tile.far,at,m.trim,o.l-.09,o.r+.09,o.y-.08,o.y+.02,.06);
    }
  }
}
function gallery(s, m, b, base, top) {
  const cs = 0.9924,
    sn = 0.123;
  const at = (u, y, v) => [
    -18.4 + cs * u - sn * v,
    base + y,
    -125.9 + sn * u + cs * v,
  ];
  const panel = (mat, l, r, d, y, h) =>
    s.quad(mat, at(l, y, d), at(r, y, d), at(r, y + h, d), at(l, y + h, d));
  function slab(mat, u, v, y, w, d) {
    s.quad(
      mat,
      at(u - w / 2, y, v - d / 2),
      at(u + w / 2, y, v - d / 2),
      at(u + w / 2, y, v + d / 2),
      at(u - w / 2, y, v + d / 2),
    );
  }
  for (const sign of [-1, 1]) {
    const side = sign * 4.16;
    for (let floor = 1; floor <= 3; floor++) {
      const y = floor * 3.3;
      panel(m.interior, -15.1, 14.2, side, y - 0.32, 0.38);
      slab(m.interior, -0.4, sign * 3.76, y, 29.2, 0.84);
      panel(m.galleryGlass, -15.1, 14.2, sign * 3.35, y + 0.06, 0.91);
      for (let u = -14; u <= 14; u += 3.8)
        s.tube(
          m.rail,
          at(u, y, sign * 3.34),
          at(u, y + 1, sign * 3.34),
          0.035,
          5,
        );
      s.tube(
        m.rail,
        at(-15, y + 1, sign * 3.34),
        at(14, y + 1, sign * 3.34),
        0.038,
        6,
      );
      for (let u = -11.7; u < 12; u += 4.8) {
        panel(m.frame, u, u + 3.6, sign * 4.1, y + 0.47, 2.0);
        panel(m.office, u + 0.075, u + 3.525, sign * 4.08, y + 0.54, 1.86);
      }
    }
    for (let u = -12; u < 13; u += 6.3) {
      s.tube(
        m.columnTile,
        at(u, -0.12, sign * 3.83),
        at(u, 3.04, sign * 3.83),
        0.26,
        8,
      );
    }
  }
  // Textured floor courses, shopfronts and the deep soffits under the gallery decks.
  const floorY = 0.061;
  for (let u = -15; u < 14; u += 1.5)
    for (let v = -3.75; v <= 3.75; v += 1.5)
      slab(m.atriumTile, u, v, floorY, 1.49, 1.49);
  for (const v of [-3, -1.5, 1.5, 3])
    slab(m.tiledJoint, -0.5, v, floorY + 0.003, 29, 0.028);
  for (const sign of [-1, 1]) {
    const v = sign * 4.17;
    for (const [l, r] of [
      [-5.5, -0.8],
      [0.0, 4.5],
      [5.2, 10.3],
    ]) {
      panel(m.frame, l, r, v, 0, 2.65);
      panel(
        sign < 0 ? m.cafeWall : m.lobbyGlass,
        l + 0.085,
        r - 0.085,
        v - sign * 0.04,
        0.12,
        2.4,
      );
      panel(
        sign < 0 ? m.recess : m.galleryAccent,
        l + 0.37,
        r - 0.35,
        v - sign * 0.08,
        0.93,
        1.1,
      );
      slab(m.ashlar, (l + r) / 2, v - sign * 0.26, 0.98, r - l - 0.58, 0.49);
      slab(
        m.ceilingLight,
        (l + r) / 2,
        v - sign * 0.37,
        2.52,
        r - l - 0.8,
        0.1,
      );
    }
    for (let f = 1; f <= 3; f++) {
      const y = f * 3.3;
      slab(m.interior, -0.15, sign * 3.72, y - 0.29, 29.7, 1.32);
      panel(m.interior, -15, 14.7, sign * 3.13, y - 0.28, 0.7);
      for (let u = -12; u <= 12; u += 4)
        slab(m.ceilingLight, u, sign * 3.57, y - 0.31, 0.36, 0.32);
    }
    for (let u = -12; u < 13; u += 6.3) {
      for (let y = 0.29; y < 3; y += 0.46)
        s.tube(
          m.tiledJoint,
          at(u, y, sign * 3.83),
          at(u, y + 0.012, sign * 3.83),
          0.263,
          8,
        );
    }
  }
  // Solid landings, fascia and glass balustrades for the switchback at the western end.
  for (let level = 0; level < 3; level++) {
    const sy = level * 3.3 + 0.12,
      from = level % 2 ? -2.4 : 2.4,
      to = -from;
    for (const edge of [-0.66, 0.66]) {
      const u = -13.8 + edge;
      s.quad(
        m.interior,
        at(u, sy - 0.18, from),
        at(u, sy + 3.12, to),
        at(u, sy + 3.45, to),
        at(u, sy + 0.15, from),
      );
      s.quad(
        m.galleryGlass,
        at(u, sy + 0.17, from),
        at(u, sy + 3.47, to),
        at(u, sy + 4.17, to),
        at(u, sy + 0.87, from),
      );
    }
    slab(m.interior, -13.8, to, sy + 3.3, 2.2, 1.1);
    panel(m.galleryAccent, -15.15, -12.4, to, sy + 3.33, 1.2);
  }
  const ceiling = Math.min(12.5, top - base - 0.28);
  for (let u = -13; u < 14; u += 3.8) {
    slab(m.galleryGlass, u, 0, ceiling, 3.68, 4.4);
    s.tube(
      m.enamel,
      at(u - 1.86, ceiling - 0.09, -2.3),
      at(u - 1.86, ceiling - 0.09, 2.3),
      0.07,
      5,
    );
    for (const v of [-2.65, 2.65])
      slab(m.ceilingLight, u, v, ceiling - 0.14, 0.8, 0.23);
  }
  // Furnish the side bays, leaving the center aisle and doors clear.
  for (const u of [-8, 1, 7])
    for (const side of [-1, 1]) {
      const v = side * 2.85;
      s.tube(m.frame, at(u, 0.03, v), at(u, 0.75, v), 0.065, 8);
      slab(m.ashlar, u, v, 0.77, 0.95, 0.73);
      for (const d of [-0.67, 0.67]) {
        slab(m.chair, u + d, v, 0.45, 0.45, 0.41);
        panel(m.chair, u + d - 0.22, u + d + 0.22, v + side * 0.2, 0.42, 0.44);
        for (const a of [-0.16, 0.16])
          for (const c of [-0.15, 0.15])
            s.tube(
              m.rail,
              at(u + d + a, 0.03, v + c),
              at(u + d + a, 0.45, v + c),
              0.019,
              4,
            );
      }
    }
  for (let level = 0; level < 3; level++) {
    const y = level * 3.3 + 0.12;
    const start = level % 2 ? -2.4 : 2.4,
      end = -start;
    const lane = -13.8;
    for (let k = 0; k < 16; k++) {
      const v = start + ((end - start) * (k + 0.5)) / 16;
      slab(m.interior, lane, v, y + ((k + 1) * 3.3) / 16, 1.23, 0.32);
    }
    for (const edge of [-0.65, 0.65]) {
      s.tube(
        m.rail,
        at(lane + edge, y + 0.93, start),
        at(lane + edge, y + 4.18, end),
        0.036,
        6,
      );
      s.tube(
        m.enamel,
        at(lane + edge, y - 0.05, start),
        at(lane + edge, y + 3.22, end),
        0.095,
        5,
      );
    }
  }
}
// A cut in the footprint creates interior walls. The surviving street-facing edges retain their brick and glazing.
function headers(s, b, m, limit) {
  for (const [a, c] of b.portals || []) {
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (l < 0.15) continue;
    const y = Math.max(ground(...a), ground(...c)) + 2.77;
    if (y >= limit) continue;
    const pt = (p, h) => [p[0], h, p[1]];
    const head=Math.min(limit,y+.14);
    s.quad(m.brickWall, pt(a, y), pt(c, y), pt(c, head), pt(a, head), [
      0,
      0,
      l / 3.3,
      0,
      l / 3.3,
      (head - y) / 3.3,
      0,
      (head - y) / 3.3,
    ]);
    s.tube(m.frame, pt(a, y), pt(c, y), 0.085, 6);
    if(l>1.30 && l<4.1){
      const outward=edgeFrame(a,c,1).at(l/2,0,.12);
      const frame=edgeFrame(a,c,contains(outward[0],outward[2],b.p)?-1:1),entryBase=y-2.77;
      const doorAt=(u,h,d)=>frame.at(u,entryBase+h,d);
      doorway(s,doorAt,m,{l:.06,r:l-.06,y:0,t:2.73,open:true,wood:false});
    }
    for (const p of [a, c])
      s.tube(m.frame, pt(p, ground(...p)), pt(p, y), 0.06, 5);
  }
}
// Submit visible masonry, panes and fittings together by material. Each original
// geographic chunk keeps its own frustum bounds and near/distant visibility.
function batchArchitecture(scene,groups) {
  const materials=new Map();
  for(const group of groups){
    group.userData.draws=[];
    for(const mesh of group.children){
      if(mesh.material.transparent)continue;
      if(!materials.has(mesh.material))materials.set(mesh.material,[]);
      materials.get(mesh.material).push({mesh,group});
    }
  }
  for(const [material,parts] of materials){
    if(parts.length<2)continue;
    const vertices=parts.reduce((sum,{mesh})=>sum+mesh.geometry.attributes.position.count,0);
    const batch=new T.BatchedMesh(parts.length,vertices,0,material);
    batch.castShadow=batch.receiveShadow=true;
    batch.frustumCulled=false; // Bounds for individual chunks are checked inside the draw.
    for(const {mesh,group} of parts){
      mesh.geometry.computeBoundingSphere();
      const id=batch.addGeometry(mesh.geometry);
      batch.setVisibleAt(id,group.visible);
      group.userData.draws.push([batch,id]);
      group.remove(mesh);mesh.geometry.dispose();
    }
    scene.add(batch);
  }
}
export function buildings(scene, data, m, multiDraw=false, plaque=()=>{},landings=entranceLandings()) {
  const s = new Surfaces();
  const walkFloors=new Surfaces();
  const stairs=landings.surface.stairs;
  if(stairs){
    walkFloors.top=(mat,a,b,c,scale)=>{
      const near=stairs.candidates(Math.min(a[0],b[0],c[0]),Math.min(a[2],b[2],c[2]),Math.max(a[0],b[0],c[0]),Math.max(a[2],b[2],c[2]));
      for(const p of stairs.clip([a,b,c],near))for(let i=2;i<p.length;i++)s.top(mat,p[0],p[i-1],p[i],scale);
    };
  }
  terraceShops(s,data.landscape?.terrace,m);
  const tiles=new Map();
  function details(a,b) {
    const key=Math.floor((a[0]+b[0])/220)+','+Math.floor((a[1]+b[1])/220);
    if(!tiles.has(key))tiles.set(key,{near:new Surfaces(Infinity),far:new Surfaces(Infinity),
      west:Infinity,east:-Infinity,north:Infinity,south:-Infinity});
    const tile=tiles.get(key);
    tile.west=Math.min(tile.west,a[0],b[0]);tile.east=Math.max(tile.east,a[0],b[0]);
    tile.north=Math.min(tile.north,a[1],b[1]);tile.south=Math.max(tile.south,a[1],b[1]);
    return tile;
  }
  const shells=data.buildings.flatMap(b=>b.wings?b.wings.map(w=>({...b,...w,name:b.name,lower:null,owner:b})):landmarks.has(b.name)?[]:[b]);
  for (const [id,b] of shells.entries()) {
    if(isBeaumont(b)){buildBeaumont(s,m);continue;}
    const ring = b.p,
      holes = b.holes || [],
      lower = (b.lower||[]).flatMap(g=>[g.p,...(g.holes||[])].map((rr,k)=>({ring:wallRing(rr),hole:k>0}))),
      perimeters=[ring,...holes].map(wallRing),
      split=lower.length?perimeters.map(rr=>passageEdges(rr,lower)):[],
      outer = split.length?split.map(g=>g.ring):perimeters,
      grade=buildingGrade(b,outer,landings.surface),
      {bottom,lower:hasLower,storeys}=grade,
      style = profile(b),
      roof = decodeRoof(b, data.roofBuffer),
      roofEdges=b.facets||roof?perimeterRoof(b,outer,roof?.edges):null;
    // An earth-sheltered roof can be level with the uphill lawn. Its daylight
    // floor follows the exposed downhill frontage.
    const base=roofEdges&&roofEdges.typical-grade.base<2.6&&roofEdges.typical-grade.low>3
      ?grade.low:grade.base;
    const inferred =
      style === "pavilion"
        ? 7.5
        : style === "studio"
          ? 14.2
          : style === "collegiate"
            ? 11.8
              : style === "outbuilding" ? 3.1 : style === "residential"
              ? 6.2
              : style === "museum"
                ? 9.5
                : 13.5;
    const top = b.facets ? b.eave : roof
      ? Math.max(base + 2.6, b.eave - 0.1)
      : base + (style==='studio'?Math.max(b.h||0,inferred):b.name==='Mildred Lane Kemper Art Museum'?9.4:b.h||inferred);
    const lowerTop = (b.arcade?arcadeCeiling():b.name==='January Hall'?quadVault('january').ceiling:b.passageCeiling) ?? (
      b.name === "Lopata Hall"
        ? b.galleryFloor+12.5
        : Math.min(
            (roofEdges?.typical??top) - 0.2,
            Math.max(
              base + 3.75,
              ...(b.passages || []).flatMap((g) =>
                g.p.map((p) => ground(...p) + 3.2),
              ),
            ),
          ));
    const wallMat =
      b.name==='Jubel Hall'?m.jubelStone:b.name==='Green Hall'||b.name==='McKelvey Hall'?m.engineeringStone:
      style === "museum" || style === "atelier"
        ? m.ashlar
        : style === "collegiate"
          ? m.campusStone
          : style === "residential"
            ? (["Gregg House","Lien Residence Hall","Zetcher House I","Zetcher House II"].includes(b.name)
              ? m.plazaBrick : b.district==='South 40'||b.district==='Off'||['house','detached','apartments'].includes(b.type)?m.residenceBrick:m.stone)
            : style==='outbuilding'?m.residenceBrick:m.brickWall;
    const typical=roofEdges?.typical??top;
    // A registry count can include a walkout basement or describe several
    // connected wings. Use it when the exposed eave supports those storeys.
    const registeredHeight=(typical-base)/b.storeys;
    const registered=registeredHeight>=2.55&&registeredHeight<=5.3?b.storeys:null;
    const floors=storeys??registered??clamp(Math.round((typical-base)/(style==='atelier'?4.8:3.75)),1,12);
    const levels={landings,top,storey:b.name==='Lopata Hall'?3.30:clamp((typical-base)/floors,2.8,5.3),
      roofs:roofEdges?.byRing,lower:hasLower,floorLimit:storeys??Infinity,covered:new Map(split.map(g=>[g.ring,g.covered]))};
    const entries=entranceLocations(b,b.lower?lower.map(g=>g.ring):outer);
    for (const [k,rr] of outer.entries()) facade(s,b,rr,k>0,base,top,style,m,b.lower?lowerTop:bottom,id,wallMat,entries.get(rr),details,plaque,levels);
    if(b.lower){
      const groundLevels={...levels,roofs:roofEdges?perimeterRoof(b,lower.map(g=>g.ring),roof?.edges).byRing:null};
      for(const g of lower) facade(s,b,g.ring,g.hole,base,lowerTop,style,m,bottom,id,wallMat,entries.get(g.ring),details,plaque,groundLevels,true);
      for(const g of b.passages){
        if(b.name==='Lopata Hall')s.polygon(m.interior,g.p,g.holes||[],(x,z)=>soffitHeight(b,x,z,lowerTop),3,2);
        else if(g.kind!=='greenArch')elevation(s,g.p,g.holes,g.ceiling??lowerTop,b.arcade?m.wood:m.ashlar);
        // The two end vaults already have continuous paving in the ground survey.
        if(!b.passageCeiling&&!['January Hall','Duncker Hall','Busch Hall'].includes(b.name))
          walkFloors.polygon(b.name==='Lopata Hall'?m.atriumTile:m.floor,g.p,g.holes||[],(x,z)=>ground(x,z)+.035,2.8,1);
      }
      if(b.name==='Green Hall')greenGateway(s,m);
      if(b.entryBays)engineeringVestibules(s,m,b,plaque,landings);
      if(b.name==='Jubel Hall')jubelExterior(s,details(b.p[0],b.p[0]).near,m);
      if(b.name==='January Hall')buildQuadVault(s,m,quadVault('january'),lowerTop);
      if(b.name==='Busch Hall'){const link=quadVault('busch');buildQuadVault(s,m,link,link.ceiling+.18,true);}
      if(b.name==='Lopata Hall'){gallery(s,m,b,b.galleryFloor,lowerTop+.28);headers(s,b,m,lowerTop);}
      if(b.arcade){buildArcade(s,m,lowerTop);buildQuadVault(s,m,quadVault('duncker'),lowerTop);}
    }
    if(b.name==='McKelvey Hall')engineeringCanopy(s,m,landings);
    glazedFloors(s,b,m,base,top);
    if(b.name!=='McMillan Hall Addition')for(const [i,rr] of outer.entries()){
      const pitched=b.roofRise>2.2&&['collegiate','residential'].includes(style);
      roofEdge(s,rr,i>0,roofEdges?.byRing.get(rr),top,pitched,m);
    }
    if(b.name==='Givens Hall'&&b.facets?.some(f=>f.finish==='studioNorth'))givensRooflights(s,b,m);
    if (b.facets) fittedRoof(s,b,m,b.name==='Mallinckrodt Student Center'?m.theatreConcrete:wallMat,style,roofEdges.perimeter);
    else if (roof)
      roofSurface(
        s,
        roof,
        b.name==='McMillan Hall Addition'?m.grass:b.roofRise > 2.8 &&
          ["collegiate", "residential", "atelier"].includes(style)
          ? m.slate
          : m.roofMembrane,
      );
    else {
      elevation(
        s,
        ring,
        holes,
        top,
        style === "residential" ? m.slate : m.roofMembrane,
      );
      if(style==='studio' && b.name==='Weil Hall'){
        // Glazed roof over the Kuehner Family Court. The outline follows Weil's building axes.
        const point=(u,v,h)=>[228.6+.9924*u-.123*v,top+h,96.7+.123*u+.9924*v];
        for(const side of [-1,1]){
          s.quad(m.galleryGlass,point(-5.4,side*8.2,.52),point(5.4,side*8.2,.52),point(5.4,0,1.28),point(-5.4,0,1.28));
          s.quad(m.frame,point(-5.4,side*8.2,.1),point(5.4,side*8.2,.1),point(5.4,side*8.2,.52),point(-5.4,side*8.2,.52));
          for(let i=-3;i<=3;i++)s.tube(m.enamel,point(i*1.8,side*8.2,.54),point(i*1.8,0,1.30),.041,6);
        }
        for(const u of [-5.4,5.4])s.top(m.enamel,point(u,-8.2,.51),point(u,0,1.28),point(u,8.2,.51));
      }
    }
  }
  for (const p of data.bridges || []) {
    const tower=severTower(p);
    if(tower){buildSeverTower(s,tower,m);continue;}
    const level = Math.max(...p.map((v) => ground(...v))) + 3.65;
    if(p.every(([x,z])=>x>217&&x<224&&z<-84&&z>-97)){jubelBridge(s,m,p,level);continue;}
    s.walls(m.stone, p, level, level + 3.15);
    elevation(s, p, [], level, m.interior);
    elevation(s, p, [], level + 3.15, m.slate);
  }
  const shell=new T.Group(),groups=[shell];scene.add(shell);s.finish(shell);walkFloors.finish(shell);
  for(const tile of tiles.values()){
    for(const level of ['near','far']){
      const group=new T.Group();
      tile[level].finish(group);
      tile[level]=group;
      group.visible=level==='near';scene.add(group);groups.push(group);
    }
  }
  if(multiDraw)batchArchitecture(scene,groups);
  function visible(group,value){
    if(group.visible===value)return;
    group.visible=value;
    for(const [batch,id] of group.userData.draws||[])batch.setVisibleAt(id,value);
  }
  let lastX=Infinity,lastZ=Infinity;
  return function updateFacades({x,z}){
    if((x-lastX)**2+(z-lastZ)**2<16)return;
    lastX=x;lastZ=z;
    for(const t of tiles.values()){
      const d=Math.max(0,t.west-x,x-t.east)**2+Math.max(0,t.north-z,z-t.south)**2;
      const near=d<(t.near.visible?110:98)**2;
      visible(t.near,near);visible(t.far,!near);
    }
  };
}
