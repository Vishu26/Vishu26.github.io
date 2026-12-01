import * as T from "../vendor/three.module.min.js";
import { ground, clamp, contains, Surfaces, SiteGrid } from "./geometry.js";
import { paintPlayingSurfaces, paintShelterPads } from "./playing-surfaces.js";
import { trackShader, trackUniforms } from "./running-track.js";
import { stationCutGLSL, stationFloor } from './skinker.js';
import { stairLayout } from './stairways.js';
import { buildBowles } from './mallinckrodt.js';
import { lawnSites } from './lawn.js';
import { addReflectionShader } from './reflections.js';

// The two distance fields describe the surveyed pavement edges, planted beds and crossings.
// Texture arrays keep all six scanned surfaces in a single terrain draw per tile.
export async function landscapeMaterial(m, tx, data, snow, reflections) {
  const loader = new T.TextureLoader();
  const [coverage, detail, joints, inlay] = await Promise.all([
    ...["ground-cover", "ground-detail", "walk-joints"].map(n => loader.loadAsync(`assets/${n}.png`)),
    loader.loadAsync("assets/materials/brookings-inlay.webp"),
  ]);
  inlay.colorSpace = T.SRGBColorSpace;
  inlay.anisotropy = tx["granite-color"].anisotropy;
  for (const map of [coverage, detail, joints]) {
    map.flipY = false;
    map.anisotropy = 4;
  }
  const names = ["grass", "concrete", "road", "brick", "path", "mulch"];
  const sportSheet=document.createElement("canvas");
  const corners=data.landscape.areas.flatMap(a=>a.p);
  for(const [,x,z,,length,span] of data.landscape.canopies){
    const r=Math.hypot(length,span)/2;corners.push([x-r,z-r],[x+r,z+r]);
  }
  const xs=corners.map(p=>p[0]),zs=corners.map(p=>p[1]);
  const west=Math.floor(Math.min(...xs))-3,north=Math.floor(Math.min(...zs))-3;
  const width=Math.ceil(Math.max(...xs))-west+3,height=Math.ceil(Math.max(...zs))-north+3;
  const scale=2;
  sportSheet.width=Math.ceil(scale*width);sportSheet.height=Math.ceil(scale*height);
  const pen=sportSheet.getContext("2d");
  pen.scale(sportSheet.width/width,sportSheet.height/height);pen.translate(-west,-north);
  const track=data.landscape.areas.find(area=>area.kind==="track");
  const trackMaps=track && trackUniforms(track);
  paintPlayingSurfaces(pen,data.landscape.areas.filter(area=>area!==track));
  paintShelterPads(pen,data.landscape.canopies,'#b2b1a7');
  const sportGround=new T.CanvasTexture(sportSheet);
  sportGround.flipY=false;sportGround.colorSpace=T.SRGBColorSpace;sportGround.anisotropy=4;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  function pixels(image) {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  function array(normal) {
    const size = normal ? 768 : 1024;
    canvas.width = canvas.height = size;
    const bytes = new Uint8Array(size * size * 4 * names.length);
    names.forEach((n, i) => {
      let pix = pixels(tx[`${n}-${normal ? "normal" : "color"}`].image);
      if (normal) {
        const rough = pixels(tx[`${n}-rough`].image);
        for (let j = 3; j < pix.length; j += 4) pix[j] = rough[j - 3];
      }
      bytes.set(pix, i * size * size * 4);
    });
    const t = new T.DataArrayTexture(bytes, size, size, names.length);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.magFilter = T.LinearFilter;
    t.anisotropy = tx["grass-color"].anisotropy;
    if (!normal) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  const color = array(false),
    normal = array(true),
    wet = { value: 0 }, dormant = {value:0};
  const mat = new T.MeshStandardMaterial({
    map: tx["grass-color"],
    normalMap: tx["grass-normal"],
    roughness: 0.9,
  });
  const region = new T.Vector4(...data.cover);
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      cover: { value: coverage },
      details: { value: detail },
      walkJoints: { value: joints },
      brookingsInlay: { value: inlay },
      sportGround: { value: sportGround },
      sportRegion: {value:new T.Vector4(west,north,width,height)},
      ...trackMaps,
      ...reflections,
      groundColor: { value: color },
      groundNormal: { value: normal },
      region: { value: region },
      snow,
      wet,
      dormant,
    });
    s.vertexShader =
      "varying vec2 siteXZ;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n siteXZ=position.xz;",
      );
    s.fragmentShader =
      `varying vec2 siteXZ;
      uniform vec4 region, sportRegion;
      uniform sampler2D cover, details, walkJoints, sportGround, brookingsInlay;
      uniform highp sampler2DArray groundColor, groundNormal;
      uniform float snow, wet, dormant;
      uniform sampler2D reflectionAtlas;
      uniform vec2 reflectionLight;
      ${track ? trackShader : ""}

      // Explicit UV gradients keep mip selection stable across material boundaries.
      float landNoise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        vec4 n=fract(sin(dot(i,vec2(43.21,17.13))+vec4(0.,43.21,17.13,60.34))*1758.43);
        return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
      }
      vec4 groundSample(highp sampler2DArray tex, vec3 c, vec2 d, float lawn, float grassBlend,
                        vec2 axes, vec2 dx, vec2 dy, vec2 ax, vec2 ay, bool normals) {
        vec4 value = vec4(0.);
        if (lawn > .001) {
          vec4 a=textureGrad(tex,vec3(siteXZ/2.1,0.),dx/2.1,dy/2.1);
          mat2 swivel=mat2(.6,.8,-.8,.6);
          vec4 b=textureGrad(tex,vec3(swivel*siteXZ/1.79+.37,0.),swivel*dx/1.79,swivel*dy/1.79);
          if(normals) b.xy=.5+.5*(transpose(swivel)*(2.*b.xy-1.));
          value+=lawn*mix(a,b,grassBlend);
        }
        if (c.r > .001) value += c.r * textureGrad(tex, vec3(axes / 2.15, 1.), ax/2.15, ay/2.15);
        if (c.g > .001) value += c.g * textureGrad(tex, vec3(siteXZ / 3.7, 2.), dx/3.7, dy/3.7);
        if (c.b > .001) value += c.b * textureGrad(tex, vec3(axes / 1.68, 3.), ax/1.68, ay/1.68);
        if (d.r > .001) value += d.r * textureGrad(tex, vec3(axes / 2.5, 4.), ax/2.5, ay/2.5);
        if (d.g > .001) value += d.g * textureGrad(tex, vec3(siteXZ / 2.35, 5.), dx/2.35, dy/2.35);
        return value;
      }
      float jointLine(float position, float pitch, float halfWidth) {
        float footprint = max(fwidth(position), .001);
        float offset = abs(fract(position / pitch + .5) - .5) * pitch;
        return (1. - smoothstep(max(0.,halfWidth-.5*footprint), halfWidth+.5*footprint,offset))
             * min(1., 2.*halfWidth/footprint) * (1.-smoothstep(.22,.7,footprint/pitch));
      }\n` + addReflectionShader(s.fragmentShader);
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `${stationCutGLSL}
      vec2 siteUV = (siteXZ-region.xy)/region.zw;
      bool inside = all(greaterThanEqual(siteUV,vec2(0.))) && all(lessThanEqual(siteUV,vec2(1.)));
      vec3 edge = (texture2D(cover,siteUV).rgb-.5)*3.;
      vec4 detailSample = texture2D(details,siteUV);
      vec3 detailEdge = (detailSample.rgb-.5)*3.;
      vec2 dx=dFdx(siteXZ), dy=dFdy(siteXZ);
      float aa = clamp(.65*max(length(dx),length(dy)),.018,1.48);
      vec3 c = inside ? smoothstep(vec3(-aa),vec3(aa),edge) : vec3(0.);
      vec3 d = inside ? smoothstep(vec3(-aa),vec3(aa),detailEdge) : vec3(0.);
      float total=dot(c,vec3(1.))+d.r+d.g;
      float lawn=max(0.,1.-total);
      c /= max(1.,total); d.rg /= max(1.,total);
      mat2 bearing=mat2(.9921,-.1255,.1255,.9921);
      vec2 axes=bearing*siteXZ, ax=bearing*dx, ay=bearing*dy;
      float grassBlend=smoothstep(.27,.72,landNoise(siteXZ*.22));
      vec4 surface=groundSample(groundColor,c,d.rg,lawn,grassBlend,axes,dx,dy,ax,ay,false);
      vec4 nr=groundSample(groundNormal,c,d.rg,lawn,grassBlend,axes,dx,dy,ax,ay,true);
      vec4 jointField=texture2D(walkJoints,siteUV);
      vec2 phase=2.*jointField.rg-1.;
      float mapped=smoothstep(.12,.68,length(phase)), cycle=1.+3.*jointField.b;
      // Around zero, sin(phase) has a stable screen-space derivative across the seam.
      float cut=phase.y*cycle/(6.28318*max(.1,length(phase)));
      float footprint=max(fwidth(cut),.001);
      float sawCut=(1.-smoothstep(.003,.006+footprint*.5,abs(cut)))*min(1.,.011/footprint)*step(.1,phase.x);
      float plazaCuts=max(jointLine(axes.x,2.55,.005),jointLine(axes.y,2.55,.005));
      float seams=mix(plazaCuts,sawCut,mapped);
      // Stretcher course along the brick / lawn seam, as in the quad photograph.
      float border=c.b*(1.-smoothstep(.103-aa,.103+aa,edge.b));
      float perimeterSeam=(1.-smoothstep(.002,.009+aa*.45,abs(edge.b-.105)))*min(1.,.015/aa);
      float det=ax.x*ay.y-ax.y*ay.x;
      vec2 grad=vec2(dFdx(edge.b)*ay.y-dFdy(edge.b)*ax.y,ax.x*dFdy(edge.b)-ay.x*dFdx(edge.b));
      vec2 tangent=abs(grad.yx)/max(abs(det),.00001);
      float headJoint=mix(jointLine(axes.y,.21,.003),jointLine(axes.x,.21,.003),smoothstep(.4,.7,tangent.x));
      // Natural differences in drainage and growth span several scan tiles.
      float growth=.48*landNoise(siteXZ*.071)+.35*landNoise(siteXZ*.38)+.17*landNoise(siteXZ*1.45);
      float grassTone=.77+.43*growth;
      float turfMargin=1.-smoothstep(.015,.15,-max(edge.r,max(edge.b,detailEdge.r)));
      vec3 tint=mix(vec3(1.),mix(vec3(.94,1.03,.96),vec3(.91,.91,.82),turfMargin)*grassTone,lawn);
      vec3 clayBorder=mix(surface.rgb,vec3(.35,.192,.145),.55);
      diffuseColor.rgb=mix(surface.rgb,clayBorder*(1.-headJoint*.38),border)*tint;
      // The paving circles are centered on the plaza medallion, west of the post clock.
      vec2 plaza=siteXZ-vec2(-571.42,290.40);
      float radial=length(plaza);
      if(c.b>.001 && radial<29.){
        float bandDistance=min(abs(radial-3.50),min(abs(radial-7.42),abs(radial-12.48)));
        float band=1.-smoothstep(.135-aa,.135+aa,bandDistance);
        float grain=dot(surface.rgb,vec3(.30,.58,.12));
        vec3 buff=vec3(.55,.416,.296)*(.70+1.50*grain);
        float bandRadius=radial<5.46?3.50:radial<9.95?7.42:12.48;
        float arc=atan(plaza.y,plaza.x)*bandRadius;
        float joint=jointLine(arc,6.283185*bandRadius/round(6.283185*bandRadius/.105),.0028);
        buff*=1.-.083*(1.-smoothstep(3.36,3.52,radial));
        diffuseColor.rgb=mix(diffuseColor.rgb,buff*mix(vec3(1.),vec3(.70,.68,.69)*(1.-joint*.33),band),c.b);
      }
      // Keep the scan's fine aggregate and blade detail without harsh flecks on a long walk.
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.37,.352,.314),c.r*.33);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.185,.085),lawn*.12);
      diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.16,.90,.69),vec3(.79,1.08,.88),smoothstep(.28,.71,growth)),lawn);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.18,.93,.79),dormant*lawn);
      diffuseColor.rgb *= (1.-c.b*perimeterSeam*.18)*(1.-c.r*seams*.29);
      vec4 pitch=texture2D(sportGround,(siteXZ-sportRegion.xy)/sportRegion.zw);
      ${track ? "float trackInk=runningTrack(siteXZ,dx,dy,pitch);" : ""}
      if(pitch.a>.001){
        bool turf=pitch.g>pitch.r*1.12;
        vec3 grainUV=vec3(siteXZ/(turf?1.45:1.1),turf?0.:1.);
        float freq=turf?1.45:1.1;
        float grain=textureGrad(groundColor,grainUV,dx/freq,dy/freq).g;
        float variation=turf?.76+1.45*grain:.58+1.04*grain;
        diffuseColor.rgb=mix(diffuseColor.rgb,pitch.rgb*variation,pitch.a);
        ${track ? "diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.80,.74)*(.92+.18*grain),trackInk);" : ""}
        vec4 micro=textureGrad(groundNormal,grainUV,dx/freq,dy/freq);
        nr=mix(nr,mix(vec4(.5,.5,1.,.92),micro,.7),pitch.a);
      }
      float film=0., damp=wet;
      if(wet>.001){
        #ifdef CAMPUS_SKYLIGHT
          damp*=smoothstep(.10,.68,visibleSky(skyProbePosition+vec3(0.,1.3,0.)));
        #endif
        float hollows=.58*landNoise(axes*.57)+.30*landNoise(axes*1.8)+.12*landNoise(axes*4.9);
        vec3 grade=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));
        float flatness=abs(inverseTransformDirection(grade,viewMatrix).y);
        float hard=(1.-lawn-d.g)*(1.-pitch.a);
        film=damp*hard*smoothstep(.965,.998,flatness)*smoothstep(.50,.71,hollows+.07*c.g);
      }
      diffuseColor.rgb *= 1.-damp*(.10+.15*c.g)-film*.24;
      float railDistance=abs((.75-detailSample.a)*6.);
      float railAA=clamp(.55*max(length(dx),length(dy)),.012,.4);
      float paint=(1.-smoothstep(.105-railAA,.105+railAA,railDistance))*min(1.,.105/railAA)*c.g;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.77,.78,.71),max(paint,d.b)*.9);
      // Granite inlay on the upper east landing. Its book faces the ascending stairs.
      vec2 landing=siteXZ-vec2(96.43,-.825);
      vec2 inlayUV=.5+vec2(dot(landing,vec2(.123,-.9924)),dot(landing,vec2(-.9924,-.123)))/4.8;
      vec2 inlayDx=dFdx(inlayUV),inlayDy=dFdy(inlayUV);
      if(max(abs(landing.x),abs(landing.y))<2.48){
        vec4 emblem=textureGrad(brookingsInlay,inlayUV,inlayDx,inlayDy);
        diffuseColor.rgb=mix(diffuseColor.rgb,emblem.rgb*(1.-damp*.17),emblem.a);
        nr=mix(nr,vec4(.5,.5,1.,.54),emblem.a*.92);
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.86),snow*(.78+.12*lawn));`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      "float roughnessFactor=mix(mix(.60+.37*nr.a,.48+.28*lawn,damp),.115,film);",
    );
    s.fragmentShader = s.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      "vec3 groundN=nr.xyz*2.-1.;groundN.xy*=mix(.32,.49,lawn)*(1.-.91*film);normal=normalize(tbn*groundN);",
    );
    s.fragmentShader=s.fragmentShader.replace('#include <aomap_fragment>',`#include <aomap_fragment>
      reflectedLight.indirectDiffuse*=jointField.a;
      reflectedLight.indirectSpecular*=mix(.45,1.,jointField.a);`);
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      if(film>.025){
        vec3 eye=normalize(vViewPosition);
        vec3 worldRay=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
        vec3 p=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        float fresnel=.025+.85*pow(1.-abs(dot(eye,normal)),4.);
        vec3 reflection=reflectedCampus(worldRay,p,mix(3.3,1.6,film));
        outgoingLight=mix(outgoingLight,reflection,film*fresnel);
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `campus-ground-and-fields-v8-${Boolean(track)}`;
  m.terrain = mat;
  return { wet, dormant, joints, region, lawnSite:lawnSites(data,coverage.image,detail.image) };
}
// Retain the survey triangles at foundations where an eight-metre approximation
// would visibly move the ground up a wall or down past an entrance.
function foundationCells({terrain:g, buildings=[]}, stand) {
  const cols=Math.ceil((g.w-1)/4), rows=Math.ceil((g.h-1)/4), size=4*g.step;
  const marked=new Uint8Array(cols*rows);
  function mark(x,z) {
    const col=Math.floor((x-g.x)/size), row=Math.floor((z-g.z)/size);
    if(col>=0 && row>=0 && col<cols && row<rows) marked[row*cols+col]=1;
  }
  for(const building of buildings) for(const part of [building,...(building.lower||[])]) {
    for(const ring of [part.p,...(part.holes||[])]) for(let k=0;k<ring.length;k++){
      const a=ring[k],b=ring[(k+1)%ring.length];
      const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/g.step));
      for(let n=0;n<=steps;n++){
        const x=a[0]+(b[0]-a[0])*n/steps,z=a[1]+(b[1]-a[1])*n/steps;
        for(const dx of [-g.step,g.step]) for(const dz of [-g.step,g.step]) mark(x+dx,z+dz);
      }
    }
  }
  for(let k=0;k<marked.length;k++){
    if(!marked[k])continue;
    const i=k%cols*4,j=Math.floor(k/cols)*4,w=Math.min(4,g.w-1-i),h=Math.min(4,g.h-1-j);
    const elevation=(u,v)=>ground(g.x+(i+u)*g.step,g.z+(j+v)*g.step);
    const nw=elevation(0,0),ne=elevation(w,0),sw=elevation(0,h),se=elevation(w,h);
    let error=0;
    for(let v=0;v<=h;v++) for(let u=0;u<=w;u++){
      const x=u/w,z=v/h;
      const coarse=x+z<=1 ? nw+x*(ne-nw)+z*(sw-nw) : se+(1-x)*(sw-se)+(1-z)*(ne-se);
      error=Math.max(error,Math.abs(coarse-elevation(u,v)));
    }
    marked[k]=error>.08;
  }
  if(stand) {
    const [west,north,east,south]=stand.bounds;
    for(let z=north-size;z<=south+size;z+=size)
      for(let x=west-size;x<=east+size;x+=size)mark(x,z);
  }
  return (i,j)=>i>=0 && j>=0 && i<g.w-1 && j<g.h-1 && !!marked[Math.floor(j/4)*cols+Math.floor(i/4)];
}
// Both tile boundaries and transitions to a finer cell share every edge vertex.
function distantTerrain(grid, i, j, w, h, refined) {
  const coords = [],
    uvs = [],
    faces = [],
    indices = new Map();
  function vertex(u, v) {
    const key = u + "," + v;
    if (indices.has(key)) return indices.get(key);
    const x = grid.x + (i + u) * grid.step,
      z = grid.z + (j + v) * grid.step,
      n = coords.length / 3;
    coords.push(x, ground(x, z), z);
    uvs.push(x / 3.8, z / 3.8);
    indices.set(key, n);
    return n;
  }
  function edge(points, u, v, e, f, subdivide) {
    const count = subdivide ? Math.max(Math.abs(e - u), Math.abs(f - v)) : 1;
    for (let n = 0; n < count; n++)
      points.push(vertex(u + ((e - u) * n) / count, v + ((f - v) * n) / count));
  }
  for (let v = 0; v < h; v += 4)
    for (let u = 0; u < w; u += 4) {
      const e = Math.min(u + 4, w),
        f = Math.min(v + 4, h),
        ring = [];
      if(refined(i+u,j+v)){
        for(let y=v;y<f;y++) for(let x=u;x<e;x++){
          const nw=vertex(x,y),ne=vertex(x+1,y),sw=vertex(x,y+1),se=vertex(x+1,y+1);
          faces.push(nw,sw,ne,sw,se,ne);
        }
        continue;
      }
      edge(ring, u, v, u, f, u === 0 || refined(i+u-4,j+v));
      edge(ring, u, f, e, f, f === h || refined(i+u,j+f));
      edge(ring, e, f, e, v, e === w || refined(i+e,j+v));
      edge(ring, e, v, u, v, v === 0 || refined(i+u,j+v-4));
      if (ring.length === 4) {
        faces.push(ring[0], ring[1], ring[3], ring[1], ring[2], ring[3]);
      } else {
        const mid = vertex((u + e) / 2, (v + f) / 2);
        for (let k = 0; k < ring.length; k++)
          faces.push(mid, ring[k], ring[(k + 1) % ring.length]);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
export function terrain(scene, m, data, courts=[], stairs=stairLayout(data)) {
  const grid = data.terrain,
    refined = foundationCells(data,stairs.stand),
    stride = 64,
    tiles = [];
  for (let j = 0; j < grid.h - 1; j += stride)
    for (let i = 0; i < grid.w - 1; i += stride) {
      const w = Math.min(stride, grid.w - 1 - i),
        h = Math.min(stride, grid.h - 1 - j),
        g = new T.PlaneGeometry(w * grid.step, h * grid.step, w, h).rotateX(
          -Math.PI / 2,
        );
      const x = grid.x + i * grid.step,
        z = grid.z + j * grid.step;
      g.translate(x + (w * grid.step) / 2, 0, z + (h * grid.step) / 2);
      const pos = g.attributes.position,
        uv = g.attributes.uv;
      for (let k = 0; k < pos.count; k++) {
        const px = pos.getX(k),
          pz = pos.getZ(k);
        pos.setY(k, ground(px, pz));
        uv.setXY(k, px / 3.8, pz / 3.8);
      }
      g.computeVertexNormals();
      const low = distantTerrain(grid, i, j, w, h, refined),
        tile = new T.Mesh(low, m.terrain);
      if((stairs.cutouts??stairs.flights).some(({bounds:b})=>b[0]<x+w*grid.step&&b[2]>x&&b[1]<z+h*grid.step&&b[3]>z)){
        stairs.trimGeometry(g);stairs.trimGeometry(low);
      }
      tile.receiveShadow = true;
      scene.add(tile);
      tiles.push({
        tile,
        g,
        low,
        x,
        z,
        e: x + w * grid.step,
        f: z + h * grid.step,
        courts:courts.filter(c=>c.left<x+w*grid.step && c.right>x && c.top<z+h*grid.step && c.bottom>z),
      });
    }
  let lastX=Infinity,lastZ=Infinity;
  return ({ x, z }) => {
    if((lastX-x)**2+(lastZ-z)**2<1)return;
    lastX=x;lastZ=z;
    for(const c of courts){
      const dist=Math.hypot(Math.max(0,c.left-x,x-c.right),Math.max(0,c.top-z,z-c.bottom));
      c.surface.visible=dist<190;
      c.surface.material.opacity=1-T.MathUtils.smoothstep(dist,145,190);
    }
    for (const t of tiles) {
      const d =
        Math.max(0, t.x - x, x - t.e) ** 2 + Math.max(0, t.z - z, z - t.f) ** 2;
      t.tile.geometry = d < 135 ** 2 || t.courts.some(c=>c.surface.visible) ? t.g : t.low;
    }
  };
}
function slopeWall(s, m, q, len, low, high) {
  const edge = 0.24;
  for (const side of [-1, 1])
    s.quad(
      m.ashlar,
      q(0, low - 0.14, side * edge),
      q(len, high - 0.14, side * edge),
      q(len, high + 0.55, side * edge),
      q(0, low + 0.55, side * edge),
      [0, 0, len / 2, 0, len / 2, 0.36, 0, 0.36],
    );
  s.quad(
    m.trim,
    q(0, low + 0.61, -0.28),
    q(len, high + 0.61, -0.28),
    q(len, high + 0.61, 0.28),
    q(0, low + 0.61, 0.28),
  );
  for (const [d, y] of [
    [0, low],
    [len, high],
  ])
    s.quad(
      m.ashlar,
      q(d, y - 0.14, -edge),
      q(d, y - 0.14, edge),
      q(d, y + 0.55, edge),
      q(d, y + 0.55, -edge),
    );
}
export function groundDetails(scene, m, data, stairs=stairLayout(data),bus=null) {
  const terrace=data.landscape?.terrace;
  const terraceBounds=terrace && new T.Box2().setFromPoints(terrace.p.map(([x,z])=>new T.Vector2(x,z)));
  const surf = new Surfaces();
  buildSeatWalls(surf,m,data.landscape?.olinWalls||[]);
  buildBowles(surf,m,stairs.rows,stairs.planters);
  const lopata = data.buildings.find(b=>b.name==="Lopata Hall");
  for (const f of stairs.flights) {
    const { w, n, len, at, level, y0, y1, rail, east } = f;
    const mat = east ? m.granite : m.concrete;
    function cheek(p,q){
      // A cut on the uphill side exposes a retaining face above the tread.
      // Extend underneath it as well on the downhill side of a cross slope.
      const edge=p=>[p[0],ground(p[0],p[2]),p[2]];
      surf.quad(mat,p,q,edge(q),edge(p));
    }
    for(const [i,depth] of f.aprons.entries()){
      const d=i?len:0,out=d+(i?depth:-depth),level=f.height(d);
      for(let j=0;j<f.strips;j++){
        const l=w*(j/f.strips-.5),r=w*((j+1)/f.strips-.5);
        const a=at(d,l,level),b=at(d,r,level);
        if(!depth){
          // A flat landing and its neighboring flight meet half a riser apart.
          const [x,,z]=at(d+(i?.025:-.025),(l+r)/2,0);
          const neighbor=stairs.stairAt(x,z);
          const h=neighbor?.height(neighbor.along(x,z));
          if(h!==undefined && h>=level)continue;
          const edge=p=>[p[0],h??(terrace && contains(x,z,terrace.p)?terrace.level:ground(p[0],p[2])),p[2]];
          const A=edge(a),B=edge(b);
          surf.quad(mat,a,b,B,A,[l/2.8,level/2.8,r/2.8,level/2.8,r/2.8,B[1]/2.8,l/2.8,A[1]/2.8]);
          continue;
        }
        const c=at(out,r,f.outerGrades[i][j+1]),e=at(out,l,f.outerGrades[i][j]);
        surf.top(mat,a,b,c,2.8);surf.top(mat,a,c,e,2.8);
        if(j===0)cheek(a,e);
        if(j===f.strips-1)cheek(b,c);
      }
    }
    if (east && f.a[0] < 119) {
      for (const side of [-1, 1]) {
        const off = side * (w * 0.5 + 0.17),
          low = f.y0 + 0.02,
          high = f.y1 + 0.02;
        const q = (d, h, v) => at(d, off + v, h);
        slopeWall(surf, m, q, len, low, high);
      }
    }
    for (let i = 0; i < n; i++) {
      const d0 = (len * i) / n,
        d1 = (len * (i + 1)) / n,
        ya = level(i + 0.5),
        yb = level(i + 1.5),
        a = at(d0, -w / 2, ya),
        b = at(d0, w / 2, ya),
        c = at(d1, w / 2, ya),
        d = at(d1, -w / 2, ya);
      surf.top(mat, a, b, c, 2.8);
      surf.top(mat, a, c, d, 2.8);
      if (i + 1 < n) {
        const rise=yb-ya;
        surf.quad(mat, c, d, at(d1, -w / 2, yb), at(d1, w / 2, yb),
          [w/2.8,ya/2.8,0,ya/2.8,0,yb/2.8,w/2.8,yb/2.8]);
        if (Math.abs(rise)>.055) {
          const high=Math.max(ya,yb),nose=d1-Math.sign(rise)*.018;
          surf.quad(mat,at(nose,-w/2,high-.018),at(nose,w/2,high-.018),
            at(d1,w/2,high),at(d1,-w/2,high),[0,0,w/2.8,0,w/2.8,.014,0,.014]);
        }
      }
      for (const side of [-1, 1]) {
        const v = (w / 2) * side,
          p = at(d0, v, ya),
          q = at(d1, v, ya);
        cheek(p,q);
      }
    }
    if (rail && n > 1) {
      for (const side of [-1, 1]) {
        const s = side * (w / 2 - 0.24);
        const y = (d) => y0 + ((y1 - y0) * d) / len + 0.96;
        surf.tube(m.rail, at(0, s, y(0)), at(len, s, y(len)), 0.034, 7);
        const posts = Math.max(1, Math.ceil(len / 1.85));
        for (let i = 0; i <= posts; i++) {
          const d = (i / posts) * len;
          surf.tube(m.rail, at(d, s, f.height(d)-.045), at(d, s, y(d)), 0.027, 6);
        }
      }
    }
  }
  for (const line of data.kerbs) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.ceil(d / 1.35);
      for (let j = 0; j < n; j++) {
        const at = (t) => {
          const x = a[0] + (b[0] - a[0]) * t,
            z = a[1] + (b[1] - a[1]) * t;
          return [x, ground(x, z) + 0.062, z];
        };
        surf.tube(m.curb, at(j / n), at((j + 1) / n), 0.085, 5);
      }
    }
  }
  if (data.works.length) {
    const ring = data.works;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.ceil(len / 2.8);
      for (let j = 0; j < n; j++) {
        const at = (k, h) => {
          const x = a[0] + ((b[0] - a[0]) * k) / n,
            z = a[1] + ((b[1] - a[1]) * k) / n;
          return [x, ground(x, z) + h, z];
        };
        surf.quad(
          m.fence,
          at(j, 0.13),
          at(j + 1, 0.13),
          at(j + 1, 1.85),
          at(j, 1.85),
          [0, 0, len / n, 0, len / n, 1.8, 0, 1.8],
        );
        surf.tube(m.rail, at(j, 0), at(j, 1.97), 0.035, 6);
        surf.tube(m.rail, at(j, 1.87), at(j + 1, 1.87), 0.028, 6);
      }
    }
  }
  for (const [type, ring] of data.beds)
    if (type === "fountain")
      surf.polygon(m.water, ring, [], (x, z) => ground(x, z) + 0.075, 3, 2);
  for (const [x,z,bearing] of data.gates || []) {
    const along=Math.cos(bearing), across=Math.sin(bearing);
    const at=(u,v,h)=>[x+u*along-v*across,ground(x,z)+h,z+u*across+v*along];
    for(const side of [-1,1]) {
      const hinge=side*1.52;
      surf.tube(m.pole,at(hinge,0,0),at(hinge,0,1.36),.068,8);
      for(const h of [.24,.96])
        surf.tube(m.rail,at(hinge,0,h),at(hinge,1.43,h),.025,8);
      for(let n=0;n<=6;n++)
        surf.tube(m.pole,at(hinge,1.43*n/6,.17),at(hinge,1.43*n/6,1.12),.016,6);
    }
  }
  surf.finish(scene);
  function walkHeight(x,z){
    const standFloor=stairs.stand?.height(x,z);
    if(standFloor!==undefined)return standFloor;
    if(bus && x>-269 && x<-249 && z>115 && z<125){
      const [u,v]=bus.local(x,z);
      if(bus.padRise(u,v)>0)return bus.deck(u,v)+.012;
    }
    if(x>-312 && x<-291 && z>18 && z<35){
      const row=stairs.rows.find(r=>contains(x,z,r.p));
      if(row)return row.height(x,z);
    }
    const station=stationFloor(x,z);
    if(station!==undefined)return station;
    const f=stairs.stairAt(x,z,true);
    if(f){
      const d=f.along(x,z);
      return d<0||d>f.len?f.apronHeight(d,f.across(x,z)):f.height(d);
    }
    const height=ground(x,z);
    if(terraceBounds && x>=terraceBounds.min.x && x<=terraceBounds.max.x &&
       z>=terraceBounds.min.y && z<=terraceBounds.max.y && contains(x,z,terrace.p))
      return terrace.level;
    if(lopata && x > -35 && x < -3 && z > -133 && z < -118) {
      const u=(x+18.4)*.9924+(z+125.9)*.123, v=-(x+18.4)*.123+(z+125.9)*.9924;
      if(u >= -15.74 && u <= 14.25 && Math.abs(v)<4.49 &&
         lopata.passages?.some(p=>contains(x,z,p.p))) return Math.max(height,lopata.galleryFloor+.061);
    }
    return height;
  }
  walkHeight.stairAt=stairs.stairAt;
  walkHeight.stairs=stairs;
  return walkHeight;
}
import {buildSeatWalls} from './seat-walls.js';
