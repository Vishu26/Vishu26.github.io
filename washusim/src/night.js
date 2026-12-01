import * as T from "../vendor/three.module.min.js";
import { ground, SiteGrid } from "./geometry.js";

// Project nearby trunks, poles and bench seats along the ray from each lamp.
// Keep each lamp's visibility separate so a second fixture can fill its shadow.
function furnitureShadows(data) {
  const grid=new SiteGrid(32);
  function add(x,z,h,w,depth,yaw=0) {
    grid.add({x,z,h,w,depth,cos:Math.cos(yaw),sin:Math.sin(yaw)},x-32,z-32,x+32,z+32);
  }
  for(const [x,z,kind] of data.trees)add(x,z,3,.16+(kind===4?.09:.04),.20);
  for(const [x,z] of data.lamps)add(x,z,3.4,.12,.12);
  for(const [x,z,yaw,width] of data.benches)add(x,z,.48,width/2,.25,yaw);
  return grid;
}
function shadowStamp(lamp,r,blockers) {
  const size=r*2+1,west=Math.floor(lamp.x)-r,north=Math.floor(lamp.z)-r;
  const mask=new Float32Array(size*size).fill(1);
  for(const b of blockers.at(lamp.x,lamp.z)){
    const dx=b.x-lamp.x,dz=b.z-lamp.z,d=Math.hypot(dx,dz);
    if(d>r+b.w)continue;
    const stretch=d<.50?1:Math.min(4,lamp.h/Math.max(lamp.h-b.h,.7));
    const ex=lamp.x+dx*stretch,ez=lamp.z+dz*stretch;
    const margin=(b.w+b.depth)*stretch+.85;
    for(let j=Math.max(0,Math.floor(Math.min(b.z,ez)-margin-north));j<=Math.min(size-1,Math.ceil(Math.max(b.z,ez)+margin-north));j++)
      for(let i=Math.max(0,Math.floor(Math.min(b.x,ex)-margin-west));i<=Math.min(size-1,Math.ceil(Math.max(b.x,ex)+margin-west));i++){
        const x=west+i+.5,z=north+j+.5;
        const t=d>.01 ? Math.max(1,Math.min(stretch,((x-lamp.x)*dx+(z-lamp.z)*dz)/(d*d))) : 1;
        const ox=x-(lamp.x+t*dx),oz=z-(lamp.z+t*dz);
        const a=Math.max(0,Math.abs(b.cos*ox-b.sin*oz)-b.w*t);
        const h=Math.max(0,Math.abs(b.sin*ox+b.cos*oz)-b.depth*t);
        const softness=.70+.15*(t-1),edge=Math.min(1,Math.hypot(a,h)/softness);
        mask[j*size+i]=Math.min(mask[j*size+i],.20+.80*edge);
      }
  }
  return {mask,size,west,north};
}

export function lampIrradiance(lamps,data) {
  const xs=lamps.map(l=>l.x),zs=lamps.map(l=>l.z);
  const west=Math.floor(Math.min(...xs))-32,north=Math.floor(Math.min(...zs))-32;
  const width=Math.ceil(Math.max(...xs))-west+32,height=Math.ceil(Math.max(...zs))-north+32;
  const pixels = new Uint8Array(width * height * 4);
  const blockers=furnitureShadows(data);
  for (const lamp of lamps) {
    const {x,z,h,street,downlight}=lamp;
    const cx = x - west,
      cz = z - north,
      r = downlight ? 6 : street ? 30 : 23;
    const shade=shadowStamp(lamp,r,blockers);
    for (
      let v = Math.max(0, Math.floor(cz - r));
      v < Math.min(height, cz + r + 1);
      v++
    )
      for (
        let u = Math.max(0, Math.floor(cx - r));
        u < Math.min(width, cx + r + 1);
        u++
      ) {
        const sq = (u + 0.5 - cx) ** 2 + (v + 0.5 - cz) ** 2;
        if (sq > r * r) continue;
        const k = (v * width + u) * 4;
        const py=ground(u+west+.5,v+north+.5),heightToLamp=Math.max(.35,lamp.y-py);
        const range=Math.sqrt(sq+heightToLamp**2);
        const visibility=shade.mask[(v+north-shade.north)*shade.size+u+west-shade.west];
        const energy=visibility*Math.min(1,(r*r-sq)/(r*6))*(street?1.08:.96)*h*h/(range*range);
        const prior=pixels[k]/(255-pixels[k]),sum=prior+energy;
        if(sum<=0)continue;
        const encode=(old,delta)=>Math.round(127.5*(1+((old/127.5-1)*prior+delta/range*energy)/sum));
        pixels[k+2]=encode(pixels[k+2],cx-u-.5);
        pixels[k+3]=encode(pixels[k+3],cz-v-.5);
        pixels[k+1]=Math.round((py+30)*3);
        pixels[k]=Math.min(254,Math.round(255*sum/(1+sum)));
      }
  }
  const texture = new T.DataTexture(pixels, width, height, T.RGBAFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return {texture,bounds:new T.Vector4(west,north,width,height)};
}
export function campusLights(scene, lamps, materials, data) {
  const power = { value: 0 };
  const field=lampIrradiance(lamps,data),irradiance={value:field.texture};
  const m = materials.m;
  for (const key of [
    "terrain",
    "lawnBlades",
    "concrete",
    "granite",
    "brick",
    "floor",
    "stone",
    "brickWall",
    "residenceBrick",
    "borderPlants",
    "ashlar",
    "trim",
    "cream",
    "plinth",
    "curb",
    "recess",
    "enamel",
    "interior",
    "roofMembrane",
    "slate",
    "rail",
    "frame",
    "metal",
    "wood",
    "fence",
    "oakDoor",
    "doorGlass",
    "campusStone",
    "engineeringStone",
    "jubelStone",
    "jubelSpandrel",
    "engineeringSlate",
    "dressedStone",
    "wayfinding",
    "galleryGlass",
  ]) {
    const mat = m[key],
      previous = mat.onBeforeCompile,
      originalKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `lamps-${key}-${originalKey}`;
    mat.onBeforeCompile = (shader) => {
      previous(shader);
      Object.assign(shader.uniforms, {
        lampField: irradiance,
        lampPower: power,
        lampBounds:{value:field.bounds},
      });
      shader.vertexShader =
        "varying vec3 lampPosition;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
           lampPosition=cameraPosition+(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;`,
        );
      shader.fragmentShader =
        "uniform sampler2D lampField; uniform vec4 lampBounds; uniform float lampPower; varying vec3 lampPosition;\n" +
        shader.fragmentShader.replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
          if(lampPower>.001) {
            vec2 site=(lampPosition.xz-lampBounds.xy)/lampBounds.zw;
            vec4 field=texture2D(lampField,clamp(site,0.,1.));
            vec2 horizontal=field.ba*2.-1.;
            vec3 direction=vec3(horizontal.x,sqrt(max(.03,1.-dot(horizontal,horizontal))),horizontal.y);
            vec3 receiver=inverseTransformDirection(normal,viewMatrix);
            float above=lampPosition.y-(field.g*85.-30.);
            float lift=1.-smoothstep(1.2,10.,above);
            float incidence=max(0.,dot(receiver,direction));
            float irradiance=field.r/max(.015,1.-field.r);
            reflectedLight.directDiffuse+=material.diffuseColor*vec3(.74,.59,.44)*
              (irradiance*lampPower*lift*(.035+.965*incidence));
          }`,
        );
    };
  }
  m.libraryGlass.emissive.set(0xefbc85);
  const spots = [];
  function flood(x, z, targetX, targetZ, height, intensity, color, width) {
    const light = new T.SpotLight(color, 0, 75, width, 0.85, 2);
    light.position.set(x, ground(x, z) + 1.1, z);
    light.target.position.set(
      targetX,
      ground(targetX, targetZ) + height,
      targetZ,
    );
    scene.add(light, light.target);
    spots.push({ light, intensity });
  }
  flood(99, -12, 88, -6, 12, 1850, 0xffddb0, 0.74);
  flood(99, 11, 88, 4, 12, 1950, 0xffd3a2, 0.76);
  flood(64, 0, 74, -2, 10, 1300, 0xffd6a8, 0.85);
  flood(-222, -28, -232, -24, 9, 1900, 0xffe0bb, 0.8);
  flood(-136, -12, -150, -34, 7, 1400, 0xffdda7, 1.04);
  const position = new T.Float32BufferAttribute(
    lamps.filter(l=>!l.downlight).flatMap(({ x, z, y }) => [x, y, z]),
    3,
  );
  const haloGeometry = new T.BufferGeometry();
  haloGeometry.setAttribute("position", position);
  const haloMat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { power, pixels: { value: 600 } },
    vertexShader: `uniform float pixels;void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.z+=.28;gl_Position=projectionMatrix*p;gl_PointSize=clamp(pixels*projectionMatrix[1][1]*.72/-p.z,4.,80.);}`,
    fragmentShader: `uniform float power;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>=1.)discard;gl_FragColor=vec4(1.,.76,.46,power*.29*pow(1.-r,3.));}`,
  });
  const halos = new T.Points(haloGeometry, haloMat);
  scene.add(halos);
  const closeLights = Array.from({ length: 2 }, () => {
    const light = new T.PointLight(0xffdfad, 0, 24, 2);
    scene.add(light);
    return light;
  });
  let lastX = Infinity,
    lastZ = Infinity;
  function follow(camera) {
    if (
      power.value < 0.003 ||
      Math.hypot(camera.x - lastX, camera.z - lastZ) < 2.2
    )
      return;
    lastX = camera.x;
    lastZ = camera.z;
    let first = null,
      second = null,
      d1 = Infinity,
      d2 = Infinity;
    for (const l of lamps) {
      const d = (l.x - camera.x) ** 2 + (l.z - camera.z) ** 2;
      if (d < d1) {
        second = first;
        d2 = d1;
        first = l;
        d1 = d;
      } else if (d < d2) {
        second = l;
        d2 = d;
      }
    }
    [first, second].forEach((l, i) => {
      if (!l) return;
      closeLights[i].position.set(l.x, l.y - 0.16, l.z);
      closeLights[i].intensity = power.value * (l.downlight ? 27 : l.street ? 87 : 54);
    });
  }
  function dim(value, renderer) {
    power.value = value;
    lastX = Infinity;
    for (const l of closeLights) l.visible = value > 0.003;
    m.bayLit.emissiveMap = m.bay.map;
    m.bayLit.emissive.set(0xffc38c);
    m.bayLit.emissiveIntensity = value * 0.38;
    m.towerGlassLit.emissive.copy(m.bayLit.emissive);
    m.towerGlassLit.emissiveIntensity=m.bayLit.emissiveIntensity;
    m.officeLit.emissive.set(0xffcc9a);
    m.officeLit.emissiveIntensity = value * 0.4;
    m.interior.emissive.set(0xffe6c8);
    m.interior.emissiveIntensity = 0.14 + 0.11 * value;
    m.lobbyWall.emissiveIntensity = .007 + .09 * value;
    m.labWallLit.emissiveIntensity=.008+.29*value;
    m.floor.emissive.set(0xb2a286);
    m.floor.emissiveIntensity = 0.12 + 0.07 * value;

    for (const { light, intensity } of spots) {
      light.visible = value > 0.003;
      light.intensity = intensity * value;
    }
    m.libraryGlass.emissiveIntensity = 0.105 * value;
    m.lamp.emissiveIntensity = 0.04 + value * 4.2;
    m.glass.emissive.set(0xb6a080);
    m.glass.emissiveIntensity = 0.18 * value;
    halos.visible = value > 0.003;
    haloMat.uniforms.pixels.value = renderer.domElement.height;
  }
  return { dim, follow };
}
