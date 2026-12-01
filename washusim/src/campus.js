import { outdoorFurniture, parksideShadeTables } from './outdoors.js';
import {streetBarriers} from './street-sites.js';
import {busPlaza} from './bus-plaza.js';
import {bikeBarrier} from './parked-bicycles.js';
import { athletics } from './athletics.js';
import { francisStand } from './francis-stand.js';
import * as T from "../vendor/three.module.min.js";
import {
  Surfaces,
  SiteGrid,
  ground,
  setTerrain,
  contains,
  clamp,
  seeded,
  block,
  column,
  bake,
  solid,
  wallRing,
} from "./geometry.js";
import { addLandmarks } from "./landmarks.js";
import { seatWallBarriers } from "./seat-walls.js";
import { buildings } from "./architecture.js";
import { stairLayout } from './stairways.js';
import { arcadePiers, inArcadePier } from './quad-arcade.js';
import { entranceLandings } from "./elevations.js";
import { severTower } from "./hilltop-passages.js";
import { groundDetails, terrain } from "./groundscape.js";
import { vegetation } from "./vegetation.js";
import { lampFixtures } from "./lamps.js";
import { buildClocktower, clockPlanterRadius } from "./clocktower.js";
import { entrancePlaques } from "./frontages.js";
import { buildSkinker, skinkerObstacles } from './skinker.js';
import { entranceBarriers } from './engineering-gateway.js';
import { beaumontStage, isBeaumont } from './beaumont.js';
import { mineralFinish, quarriedMasonry } from './stone-finishes.js';
import { initialPhotoName, streamQuadPhotos } from './quad-detail.js';

import { reflectionShader } from './reflections.js';

function exteriorReflection(material,reflections,finish){
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,reflections);
    shader.vertexShader='varying vec2 meters;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n meters=uv;');
    const steel=finish==='steel';
    shader.fragmentShader=`varying vec2 meters;
      uniform sampler2D reflectionAtlas; uniform vec2 reflectionLight; ${reflectionShader}\n`+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eye=normalize(vViewPosition); float incidence=1.-abs(dot(eye,normal));
      vec3 pane=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      float glassMip=clamp(log2(max(1.,length(vViewPosition)*.019))+.48,.48,3.);
      vec3 reflected=reflectedCampus(inverseTransformDirection(reflect(-eye,normal),viewMatrix),pane,glassMip);
      ${steel?`outgoingLight=mix(outgoingLight,reflected,.70+.15*incidence);`:`
      float fresnel=.12+.65*pow(incidence,2.3);
      outgoingLight=mix(outgoingLight,reflected,.52+.42*incidence);
      diffuseColor.a=clamp(diffuseColor.a+fresnel,.2,.91);
      ${finish==='frit'?`vec2 grid=meters*vec2(44.,51.);
      vec2 footprint=fwidth(grid); float fine=1.-smoothstep(.22,.85,max(footprint.x,footprint.y));
      float dotMask=mix(.15,1.-smoothstep(.13,.28,length(fract(grid)-.5)),fine);
      outgoingLight=mix(outgoingLight,vec3(.62,.63,.59)*reflectionLight.x,dotMask*.59);
      diffuseColor.a+=dotMask*.13;`:''}`}
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`exterior-${finish}`;
}
// Trace the line of sight from a glazed opening to the walls of its recessed bay.
function recessedGlass(material, reflections, {door=false,clear=false,sheets=false,leaded=false}={}) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,reflections);
    shader.vertexShader = "varying vec2 paneUV;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n paneUV=uv;");
    shader.fragmentShader = `varying vec2 paneUV;
      uniform sampler2D reflectionAtlas;
      uniform vec2 reflectionLight;
      ${reflectionShader}\n` + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      vec2 uvDX=dFdx(paneUV),uvDY=dFdy(paneUV);
      vec3 posDX=-dFdx(vViewPosition),posDY=-dFdy(vViewPosition);
      float handed=sign(uvDX.x*uvDY.y-uvDY.x*uvDX.y);
      vec3 right=normalize(posDX*uvDY.y-posDY*uvDX.y)*handed;
      vec3 up=normalize(posDY*uvDX.x-posDX*uvDY.x)*handed;
      vec3 view=normalize(vViewPosition);
      vec2 ray=-vec2(dot(view,right),dot(view,up))/max(.12,abs(dot(view,cross(right,up))));
      vec2 startUV=clamp(${sheets?"fract(paneUV)":"paneUV"},.001,.999);
      vec2 travel=mix(-startUV,startUV-1.,step(0.,ray))/-max(abs(ray),vec2(.0001));
      float depth=min(${door ? ".60" : ".79"},min(travel.x,travel.y));
      vec2 room=startUV+depth*ray;
      float atBack=smoothstep(${door ? ".58,.60" : ".77,.79"},depth);
      float sideLight=mix(.46,.91,smoothstep(.02,.37,min(room.x,1.-room.x)))*(.80+.20*room.y);
      float paneShade=mix(.56+.13*room.y,sideLight,atBack);
      float frameSeal=smoothstep(0.,.018,min(min(startUV.x,startUV.y),min(1.-startUV.x,1.-startUV.y)));
      diffuseColor.rgb *= mix(.42,paneShade,frameSeal);`).replace(
      "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= paneShade*frameSeal;").replace(
      "#include <opaque_fragment>",`${leaded ? `
      // Small lights above the Brookings arch are joined by a thin lead lattice.
      vec2 lights=paneUV*vec2(15.,21.), pixel=max(abs(dFdx(lights))+abs(dFdy(lights)),vec2(.003));
      vec2 edge=abs(fract(lights+.5)-.5);
      vec2 came=(1.-smoothstep(max(vec2(0.),.022-.5*pixel),.022+.5*pixel,edge))*min(vec2(1.),.044/pixel);
      float lead=max(came.x,came.y);
      float ripple=fract(sin(dot(floor(lights),vec2(39.2,53.1)))*6305.4)-.5;
      normal=normalize(normal+.022*ripple*(right+up));
      ` : ''}
      vec3 rayWorld=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float fresnel=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
      vec3 pane=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      float glassMip=clamp(log2(max(1.,length(vViewPosition)*.019))+.48,.48,3.);
      vec3 reflectedFacade=reflectedCampus(rayWorld,pane,glassMip);
      float reflectance=${clear ? ".43+.45*fresnel" : ".26+.49*fresnel"};
      // Interior light reaches the viewer through the glass even after sunset.
      outgoingLight=(outgoingLight-totalEmissiveRadiance)*(.37-.19*fresnel)
        +totalEmissiveRadiance*(1.-.32*fresnel)+reflectedFacade*reflectance;
      ${leaded ? `outgoingLight+=vec3(.115,.112,.100)*reflectionLight.x*(.90+ripple*.085);
        outgoingLight*=1.-lead*.58;` : ''}
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`recessed-glass-${door}-${clear}-${sheets}-${leaded}`;
}
export async function loadMaterials(renderer) {
  const loader = new T.TextureLoader();
  const tx = {};
  const scans = [
    "grass",
    "path",
    "stone",
    "slate",
    "road",
    "brick",
    "granite",
    "concrete",
    "mulch",
  ];
  const names = [
    ...scans.flatMap((n) =>
      ["color", "rough", "normal"].map((k) => n + "-" + k),
    ),
    "bark-color", "bark-normal",
    "oak-spray", "dormant-twigs", "arboretum-foliage",
    "fir-spray",
    "sky",
    "rose-stone-color",
    "rose-stone-normal",
    "rose-stone-rough",
    "residence-brick-color",
    "residence-brick-normal",
    "ashlar-color",
    "ashlar-normal",
    "quarried-color", "quarried-normal", "quarried-relief", "cut-stone-detail", "cast-concrete-detail",
    "brookings-carvings", "ridgley-carvings", "cupples-carvings",
    "gallery-tile-color",
    "gallery-tile-normal",
    "gallery-tile-rough",
    "window-reflections",
    "us-flag",
    "campus-flag",
    "athletics-mark",
    "library-inscription",
    "skinker-signs",
    "wayfinding",
    "mallinckrodt-signs","theatre-concrete",
  ];
  await Promise.all(
    names.map(async (n) => {
      const t = await loader.loadAsync("assets/materials/" + initialPhotoName(n) + ".webp");
      if (!["normal","rough","relief","detail"].some(kind=>n.endsWith(kind)))
        t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      if (
        !["canopy", "sapling", "sky", "aerial", "chapel-window","us-flag","campus-flag"].includes(n)
      ) {
        t.wrapS = t.wrapT = T.RepeatWrapping;
      }
      if (n === "sky") t.wrapS = T.RepeatWrapping;
      if (n === "dormant-twigs" || n === "arboretum-foliage") t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
      tx[n] = t;
    }),
  );
  const make = (color, props = {}) =>
    new T.MeshStandardMaterial({
      color,
      roughness: 0.82,
      side: T.DoubleSide,
      ...props,
    });
  const m = {};
  for (const n of scans)
    m[n] = make(0xffffff, {
      map: tx[n + "-color"],
      roughnessMap: tx[n + "-rough"],
      normalMap: tx[n + "-normal"],
      normalScale: new T.Vector2(0.7, 0.7),
    });
  m.libraryGlass=make(0x516666,{roughness:.25,metalness:.40});m.libraryName=make(0xffffff,{map:tx["library-inscription"]});
  m.skinkerSigns=make(0xffffff,{map:tx['skinker-signs'],emissive:0xffffff,emissiveMap:tx['skinker-signs'],emissiveIntensity:.10});
  m.wayfinding=make(0xffffff,{map:tx.wayfinding,roughness:.65,alphaTest:.18});
  m.mallinckrodtSigns=make(0xffffff,{map:tx['mallinckrodt-signs'],alphaTest:.35,roughness:.55});
  m.metroLED=make(0xffffff,{map:tx['mallinckrodt-signs'],emissive:0xffffff,emissiveMap:tx['mallinckrodt-signs'],emissiveIntensity:.38});
  m.theatreConcrete=make(0xfffbed,{map:tx['theatre-concrete'],roughness:.96});
  m.mallinckrodtPanel=make(0xb99c96,{roughness:.89});
  m.transitRed=make(0xaf353b,{roughness:.46});
  m.postBlue=make(0x3b5366,{roughness:.58,metalness:.25});
  m.bookRed=make(0x965449);
  m.leafGreen=make(0x516b46);m.leafSage=make(0x718362);
  m.chapelGlass=make(0x3e4a53,{roughness:.35,metalness:.34});
  m.grass.color.set(0xb3cb92);
  m.trim = make(0xc6b594);
  m.carvedStone=make(0xe6d7c0,{map:tx["brookings-carvings"],bumpMap:tx["brookings-carvings"],bumpScale:.004,roughness:.91});
  for(const hall of ['ridgley','cupples']){
    const relief=tx[hall+'-carvings'];
    m[hall+'Carvings']=make(0xfff9ec,{map:relief,bumpMap:relief,bumpScale:.012,roughness:.91});
  }
  m.cream = make(0xd4c9ad);
  // The enclosed roof slab casts from its back faces. This keeps its sunlit
  // top from shadowing itself while the pavilion still casts onto the roof.
  m.libraryRoof = m.cream.clone();
  m.libraryRoof.side = T.FrontSide;
  m.glass = make(0x526b6b, { metalness: 0.54, roughness: 0.21 });
  m.metal = make(0x323d38, { metalness: 0.4, roughness: 0.48 });
  m.usFlag = make(0xffffff, { map: tx["us-flag"] });
  m.campusFlag = make(0xffffff, { map: tx["campus-flag"] });
  m.lamp = make(0xd3cbad, { emissive: 0xffcc7c, emissiveIntensity: 0.1 });
  m.wood = make(0x80644a);
  m.campusStone = make(0xfff9f3, { map: tx["rose-stone-color"], normalMap: tx["rose-stone-normal"],
    roughnessMap: tx["rose-stone-rough"], normalScale: new T.Vector2(.62,.62) });
  m.atriumTile = make(0xfffcf7, { map: tx["gallery-tile-color"], normalMap: tx["gallery-tile-normal"],
    normalScale: new T.Vector2(.23,.23), roughnessMap: tx["gallery-tile-rough"], roughness: .51 });
  m.cafeWall = make(0xab572c, { roughness: 0.85 });
  m.galleryAccent = make(0x91a94c);
  m.tiledJoint = make(0xa59d8b);
  m.lobbyGlass = make(0x586f66, {
    roughness: 0.25,
    metalness: 0.1,
  });
  m.stone.color.set(0xfffbfc);
  m.chair = make(0x91ac36);
  m.columnTile = make(0x7b7168);
  m.rail = make(0x686962, { metalness: 0.62, roughness: 0.4 });
  m.curb = make(0xacaaa0);
  m.plinth = make(0x8a8276, { map: tx["concrete-color"] });
  m.ashlar = make(0xf9f4ea, { map: tx["ashlar-color"], normalMap: tx["ashlar-normal"],
    normalScale: new T.Vector2(.34,.34) });
  m.dressedStone=m.ashlar.clone();
  m.dressedStone.color.set(0xfffbf1);
  m.engineeringStone=m.campusStone.clone();
  m.engineeringStone.normalScale.set(.35,.35);
  quarriedMasonry(m.campusStone,tx);
  m.jubelStone=m.campusStone.clone();
  m.jubelStone.color.set(0xffe3d3);
  quarriedMasonry(m.jubelStone,tx);
  m.jubelSpandrel=m.dressedStone.clone();
  m.jubelSpandrel.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 p=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      float rib=(dot(p.xz,vec2(.99232,.12368))+dot(p.xz,vec2(-.12368,.99232)))*16.;
      float grooves=.5+.5*cos(rib*6.2831853);
      diffuseColor.rgb*=1.-.19*grooves*(1.-smoothstep(.14,.65,fwidth(rib)));`);
  };
  m.jubelSpandrel.customProgramCacheKey=()=>'jubel-fluted-limestone';
  m.labShade=make(0x97a69b,{roughness:.90});
  m.labWall=make(0x888a7f,{roughness:.89});
  m.labWallLit=make(0xc3bbb0,{roughness:.89,emissive:0xffdfad,emissiveIntensity:0});
  m.ridgleyFacing=m.campusStone.clone();
  quarriedMasonry(m.ridgleyFacing,tx,tx['ridgley-carvings']);
  m.engineeringSlate=m.slate.clone();
  m.campusSlate=m.slate.clone();
  m.brownSlate=m.slate.clone();
  m.brownSlate.color.set(0x9f8179);
  m.shingles=m.slate.clone();
  m.shingles.color.set(0x939994);m.shingles.normalScale.set(.30,.30);
  for(const [mat,finish] of [[m.engineeringStone,'granite'],[m.engineeringSlate,'slate'],[m.campusSlate,'campusSlate']]){
    mat.onBeforeCompile=shader=>{
      if(finish==='granite')shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        vMapUv*=1.62;vNormalMapUv*=1.62;vRoughnessMapUv*=1.62;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        float grain=dot(diffuseColor.rgb,vec3(.30,.58,.12));
        diffuseColor.rgb=${finish==='granite'?'mix(diffuseColor.rgb,(.70*grain+.148)*vec3(1.16,1.0,.93),.82)':
          finish==='campusSlate'?'(.027+grain*.33)*vec3(.68,.87,.85)':'(.066+grain*.60)*vec3(.82,.96,1.00)'};`);
    };
    mat.customProgramCacheKey=()=>`engineering-${finish}`;
  }
  m.brickWall = m.stone.clone();
  m.brickWall.color.set(0xf4e9e9);
  m.galleryBrick=m.brickWall.clone();
  m.galleryBrick.color.set(0xb8a79a);
  m.residenceBrick=make(0xfdf5ec,{map:tx["residence-brick-color"],normalMap:tx["residence-brick-normal"],normalScale:new T.Vector2(.42,.42)});
  for(const t of [m.residenceBrick.map,m.residenceBrick.normalMap])t.repeat.setScalar(3.05);
  m.plazaBrick=m.residenceBrick.clone();
  m.plazaBrick.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      float brickLight=dot(diffuseColor.rgb,vec3(.30,.57,.13));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(brickLight),.40)*vec3(1.35,1.12,.92)+vec3(.090,.057,.033);`);
  };
  m.bay = make(0x576768, { roughness: 0.21, metalness: 0.43 });
  m.bayLit = m.bay.clone();
  m.office = make(0x667b83, { roughness: 0.25, metalness: 0.41 });
  m.officeCool = m.office.clone();
  m.officeCool.color.set(0x8a9ca2);
  m.officeLit = m.office.clone();
  m.enamel = make(0xd2d3c9, { roughness: 0.42, metalness: 0.24 });
  m.sash = make(0xd8d7c8,{roughness:.61});
  m.awningGreen=make(0x52786e,{roughness:.96});
  m.awningCanvas=make(0xd7d8c2,{roughness:.98});
  m.frame = make(0x454e50, { metalness: 0.38, roughness: 0.46 });
  m.oakDoor=make(0x70503a,{roughness:.65}); m.oakPanel=make(0x564030,{roughness:.72});
  m.doorGlass=make(0x52686a,{roughness:.16,metalness:.48});
  m.entryGlazing=make(0xa4bec0,{roughness:.13,metalness:.24,transparent:true,opacity:.26,depthWrite:false});
  m.entryGlazing.forceSinglePass=true;
  const reflections={reflectionAtlas:{value:tx["window-reflections"]},reflectionLight:{value:new T.Vector2(1,0)},parkInLeaf:{value:0}};
  m.towerGlass=m.bay.clone();m.towerGlassLit=m.bayLit.clone();
  for(const glass of [m.towerGlass,m.towerGlassLit])recessedGlass(glass,reflections,{leaded:true});
  for(const glass of [m.bay,m.bayLit,m.office,m.officeLit,m.officeCool]) recessedGlass(glass,reflections);
  m.curtainGlass=make(0x9eafab,{transparent:true,opacity:.23,depthWrite:false,roughness:.17,metalness:.08});
  m.curtainGlass.forceSinglePass=true;
  m.jubelGlass=m.curtainGlass.clone();m.jubelGlass.color.set(0x849d9a);m.jubelGlass.opacity=.30;
  m.fritGlass=m.curtainGlass.clone();m.fritGlass.opacity=.29;
  m.museumSteel=make(0xd4d3cc,{roughness:.19,metalness:.46});
  m.curtainFrame=make(0x666e6b,{roughness:.42,metalness:.50});
  for(const [mat,finish] of [[m.curtainGlass,'clear'],[m.jubelGlass,'clear'],[m.fritGlass,'frit'],[m.museumSteel,'steel']])exteriorReflection(mat,reflections,finish);
  recessedGlass(m.libraryGlass,reflections,{sheets:true});
  recessedGlass(m.doorGlass,reflections,{door:true});
  recessedGlass(m.entryGlazing,reflections,{door:true,clear:true});
  m.brass=make(0xbd9961,{roughness:.32,metalness:.68});
  m.handleMetal=make(0xbec0b7,{roughness:.28,metalness:.68});m.threshold=make(0xa09e94);
  m.recess = make(0x333233);
  m.roofMembrane = make(0xb2aeaa, { map: tx["road-color"] });
  m.whiteDeck = make(0xc0c1bc, { map:tx['concrete-color'],roughness: .91 });
  m.whiteDeck.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float grain=dot(diffuseColor.rgb,vec3(.30,.58,.12));
      float sheet=dot(vMapUv,vec2(-.126,.992))*2.0;
      float seam=1.-smoothstep(.003,.010+min(fwidth(sheet),.08),abs(fract(sheet+.5)-.5));
      diffuseColor.rgb=vec3(.51+.22*grain)*(1.-.048*seam)*vec3(1.,1.,.98);`);
  };
  m.darkDeck = make(0x717674, { map: tx['road-color'], roughness: .91 });
  m.coping=make(0xaaa597,{roughness:.86});
  for(const finish of [m.trim,m.cream,m.dressedStone,m.libraryRoof])
    mineralFinish(finish,tx['cut-stone-detail'],1.53,1.16,.84);
  for(const finish of [m.curb,m.plinth,m.coping,m.mallinckrodtPanel])
    mineralFinish(finish,tx['cast-concrete-detail'],2.71,1.28,.97);
  m.patina=make(0x789a8c,{roughness:.67,metalness:.31});
  m.copperSeam=make(0x638578,{roughness:.72,metalness:.27});
  m.podiumGranite=m.granite.clone();
  m.podiumGranite.color.set(0xc69888);
  m.flashing=make(0x696b67,{roughness:.55,metalness:.35});
  m.studioNorth=make(0x565e5e,{roughness:.76});
  m.studioMetal=make(0xbabdb8,{roughness:.64,metalness:.23});
  m.roofGlass=make(0x465f71,{roughness:.30,metalness:.46});
  m.pole = make(0x353b39, { roughness: 0.43, metalness: 0.58 });
  m.scrub = m.mulch;
  m.borderPlants=make(0x789168,{vertexColors:true,roughness:.94});
  m.interior = make(0xe0ded4, { roughness: 0.67 });
  m.lobbyWall = make(0x747770, { roughness: .88, emissive: 0xffd6a0 });
  m.floor = make(0xd9d2bd, { map: tx["path-color"] });
  m.galleryGlass = make(0x839d9b, { roughness: 0.24, metalness: 0.33 });
  m.ceilingLight = make(0xf9f1df, {
    emissive: 0xffe8b8,
    emissiveIntensity: 1.2,
  });
  const wireTile=document.createElement('canvas');wireTile.width=wireTile.height=64;
  const wires=wireTile.getContext('2d');wires.strokeStyle='#ffffff';wires.lineWidth=2.35;
  wires.beginPath();
  for(const offset of [-64,0,64]){wires.moveTo(offset,0);wires.lineTo(offset+64,64);wires.moveTo(offset+64,0);wires.lineTo(offset,64);}wires.stroke();
  const wire=new T.CanvasTexture(wireTile);wire.wrapS=wire.wrapT=T.RepeatWrapping;wire.repeat.set(8,8);wire.anisotropy=4;
  m.fence=make(0x445348,{map:wire,roughness:.87,transparent:true,depthWrite:false});
  m.fence.userData.castShadow=false;m.fence.forceSinglePass=true;
  m.water = make(0x668e90, { metalness: 0.5, roughness: 0.15 });
  const snow = { value: 0 };
  for (const n of [
    "grass",
    "slate",
    "path",
    "brick",
    "road",
    "scrub",
    "granite",
  ]) {
    m[n].onBeforeCompile = (s) => {
      s.uniforms.uSnow = snow;
      s.fragmentShader = "uniform float uSnow;\n" + s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.84,.84),uSnow*(.82+.13*diffuseColor.g));",
      );
    };
  }
  const images = new T.ImageLoader();
  return { m, tx, snow, reflections, updatePhotoDetail: streamQuadPhotos(tx, url => images.loadAsync(url)) };
}
export function buildCampus(scene, data, m, tx, multiDraw=false) {
  setTerrain(data.terrain);
  const stairs=stairLayout(data);
  const courts=athletics(scene,data,m,tx["athletics-mark"].image,stairs.stand);
  const bus=busPlaza(data.landscape?.mallinckrodt);
  const updateTerrain = terrain(scene, m, data,courts,stairs);
  const walkHeight = groundDetails(scene, m, data,stairs,bus);
  const stage = data.buildings.some(isBeaumont) ? beaumontStage() : null;
  buildSkinker(scene,m);
  const landings=entranceLandings(walkHeight);
  const updateFacades=buildings(scene,data,m,multiDraw,entrancePlaques(data.buildings),landings);
  const flags=addLandmarks(scene,m,data,landings);
  const updateClock=buildClocktower(scene,data.landscape.clocktower,m);
  const updateFurniture=outdoorFurniture(scene, data, m,bus);
  const { lights, updateLamps } = lampFixtures(scene, data.lamps, m);
  for(const b of data.buildings){
    for(const {mouth,inner,ceiling} of b.entryBays||[]){
      const x=mouth[0]*.7+inner[0]*.3,z=mouth[1]*.7+inner[1]*.3;
      const y=(ceiling??b.passageCeiling)-.04;
      lights.push({x,z,y,h:y-walkHeight(x,z),downlight:true});
    }
  }
  if(bus)for(const u of [-2.25,2.25]){
    const [x,z]=bus.point(u,0),y=bus.roofBase+2.37;
    lights.push({x,z,y,h:y-walkHeight(x,z),downlight:true});
  }
  const trees = vegetation(scene, data, tx,stairs.planters);
  return {
    flags,
    trees,
    blocked: walkingCollision(data,stairs.stand),
    lights,
    walkHeight:(x,z)=>Math.max(landings.heightAt(x,z),stage?.floor(x,z)??-Infinity),
    updateLamps,
    updateTerrain,
    updateFacades,
    updateFurniture,
    updateClock,
  };
}
export function walkingCollision(data, stand=data.landscape?.areas?.some(a=>a.kind==="track") ? francisStand() : null) {
  const buildingsBySite=new SiteGrid(),piersBySite=new SiteGrid();
  for(const b of data.buildings){
    if(isBeaumont(b))continue;
    const shells=b.lower?.map(g=>({p:wallRing(g.p),holes:g.holes?.map(wallRing)}))||[b];
    if(!shells.length)continue;
    // Porches can project past the surveyed roof outline.
    const points=shells.flatMap(g=>g.p),xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
    const bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    buildingsBySite.add({bounds,shells},...bounds);
  }
  if(data.buildings.some(b=>b.arcade))for(const [a,b] of arcadePiers)
    piersBySite.add(true,Math.min(a[0],b[0])-.42,Math.min(a[2],b[2])-.42,Math.max(a[0],b[0])+.42,Math.max(a[2],b[2])+.42);
  const outdoor=new SiteGrid();
  const towers=(data.bridges||[]).map(severTower).filter(Boolean);
  function addObstacle(x,z,ex,ez,r){
    outdoor.add({x,z,dx:ex-x,dz:ez-z,r2:r*r},Math.min(x,ex)-r,Math.min(z,ez)-r,Math.max(x,ex)+r,Math.max(z,ez)+r);
  }
  skinkerObstacles(addObstacle);
  stand?.barriers(addObstacle);
  seatWallBarriers(data.landscape?.olinWalls||[],addObstacle);
  if(data.buildings.some(isBeaumont))beaumontStage().barriers(addObstacle);
  for(const [x,z] of parksideShadeTables)addObstacle(x,z,x,z,.54);
  streetBarriers(data.landscape?.streetSites||[],addObstacle);
  const mallinckrodt=data.landscape?.mallinckrodt;
  busPlaza(mallinckrodt)?.barriers(addObstacle);
  for(const p of mallinckrodt?.planters||[]){
    const xs=p.map(q=>q[0]),zs=p.map(q=>q[1]);
    const bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    buildingsBySite.add({bounds,shells:[{p}]},...bounds);
  }
  for(const bike of data.landscape?.bicycles||[])bikeBarrier(bike,addObstacle);
  for(const b of data.buildings)for(const entry of b.entryBays||[])entranceBarriers(entry,addObstacle);
  for(const [,x,z] of data.landscape?.fixtures||[])addObstacle(x,z,x,z,.32);
  if(data.landscape?.clocktower){
    const [x,z]=data.landscape.clocktower.pin;
    addObstacle(x,z,x,z,clockPlanterRadius);
  }
  for(const [x,z] of data.lamps||[])addObstacle(x,z,x,z,.17);
  for(const [,x,z,yaw,length,width] of data.landscape?.canopies||[]){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(const u of [length/2-.28,.28-length/2])for(const v of [width/2-.26,.26-width/2]){
      const a=x+c*u+s*v,b=z-s*u+c*v;addObstacle(a,b,a,b,.16);
    }
  }
  for(const {line} of data.landscape?.fences||[])
    for(let i=1;i<line.length;i++)addObstacle(...line[i-1],...line[i],.18);
  if(data.landscape?.terrace){
    const {front,stair}=data.landscape.terrace;
    for(let i=1;i<front.length;i++)addObstacle(...front[i-1],...front[i],.18);
    // Leave the landing open at the high end of the stair.
    const end=front.at(-1), top=stair.at(-1);
    addObstacle(...end,top[0]+(end[0]-top[0])*.12,top[1]+(end[1]-top[1])*.12,.13);
  }
  function blocked(x, z) {
    const [x0, z0, x1, z1] = data.bounds;
    if (x < x0 || x > x1 || z < z0 || z > z1) return true;
    for(const tower of towers)if(tower.blocked(x,z))return true;
    for(const q of outdoor.at(x,z)){
      const u=x-q.x,v=z-q.z,along=clamp((u*q.dx+v*q.dz)/(q.dx*q.dx+q.dz*q.dz||1),0,1);
      if((u-along*q.dx)**2+(v-along*q.dz)**2<q.r2)return true;
    }
    for (const b of buildingsBySite.at(x,z)) {
      const [a, c, d, e] = b.bounds;
      if (x < a || x > d || z < c || z > e) continue;
      if (
        b.shells.some(
          (part) =>
            contains(x, z, part.p) &&
            !(part.holes || []).some((h) => contains(x, z, h)),
        )
      )
        return true;
    }
    return (
      (piersBySite.at(x,z).length>0 && inArcadePier(x,z)) ||
      (data.works.length > 0 && contains(x, z, data.works))
    );
  }
  return blocked;
}
