import * as T from "../vendor/three.module.min.js";
import { ground } from "./geometry.js";

// Store the illumination from each mapped path lamp in a metre-scale texture.
// The falloff includes the angle between the incoming light and the ground.
function lampIrradiance(lamps) {
  const xs=lamps.map(l=>l.x),zs=lamps.map(l=>l.z);
  const west=Math.floor(Math.min(...xs))-32,north=Math.floor(Math.min(...zs))-32;
  const width=Math.ceil(Math.max(...xs))-west+32,height=Math.ceil(Math.max(...zs))-north+32;
  const pixels = new Uint8Array(width * height * 4);
  for (const { x, z, h, street, downlight } of lamps) {
    const cx = x - west,
      cz = z - north,
      r = downlight ? 6 : street ? 30 : 23;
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
        const pool =
          (Math.min(1, (r * r - sq) / (r * 7)) *
            (street ? 1.04 : 0.94) *
            h ** 2.5) /
          (sq * 0.55 + h * h) ** 1.25;
        const k = (v * width + u) * 4;
        if(!pixels[k])pixels[k+1]=Math.round((ground(u+west,v+north)+30)*3);
        pixels[k] = Math.min(255, pixels[k] + Math.round(255 * pool));
      }
  }
  const texture = new T.DataTexture(pixels, width, height, T.RGBAFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return {texture,bounds:new T.Vector4(west,north,width,height)};
}
export function campusLights(scene, lamps, materials) {
  const power = { value: 0 };
  const field=lampIrradiance(lamps),irradiance={value:field.texture};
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
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
    vec2 site=(lampPosition.xz-lampBounds.xy)/lampBounds.zw;vec2 field=texture2D(lampField,clamp(site,0.,1.)).rg;float above=lampPosition.y-(field.g*255./3.-30.);float lift=1.-smoothstep(4.,17.,above);totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.43,1.13,.84)*field.r*lampPower*lift;`,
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
