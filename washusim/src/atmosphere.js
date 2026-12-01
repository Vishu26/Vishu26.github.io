import * as T from "../vendor/three.module.min.js";
import { smooth, seeded } from "./geometry.js";
import { campusLights } from "./night.js";
import { outdoorSky } from "./sky-light.js";

function precipitation(scene) {
  const count = 1700,
    random = seeded(182),
    base = Float32Array.from(
      { length: count * 3 },
      (_, i) => random() * (i % 3 === 1 ? 23 : 56),
    );
  function geometry(length) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(length), 3).setUsage(
        T.DynamicDrawUsage,
      ),
    );
    return g;
  }
  const rain = new T.LineSegments(
    geometry(count * 6),
    new T.LineBasicMaterial({
      color: 0xbac9ce,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  );
  const snow = new T.Points(
    geometry(count * 3),
    new T.PointsMaterial({
      size: 0.084,
      color: 0xf3f6f2,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    }),
  );
  snow.material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <color_fragment>",
      "#include <color_fragment>\n if(length(gl_PointCoord-.5)>.5) discard;",
    );
  };
  rain.visible = snow.visible = false;
  rain.frustumCulled = snow.frustumCulled = false;
  scene.add(rain, snow);
  let driftX = 0,
    driftZ = 0,
    used = count;
  const wrap = (v, w) => v - w * Math.floor(v / w);
  return {
    update(report, day) {
      rain.visible = report?.mode === "rain";
      snow.visible = report?.mode === "snow";
      if (!rain.visible && !snow.visible) return;
      const angle = (report.windDirection * Math.PI) / 180,
        speed = Math.min(report.windSpeed, 18) * (rain.visible ? 0.65 : 0.45);
      driftX = -Math.sin(angle) * speed;
      driftZ = Math.cos(angle) * speed;
      used = Math.round((0.15 + 0.85 * report.intensity) * count);
      (rain.visible ? rain : snow).geometry.setDrawRange(
        0,
        used * (rain.visible ? 2 : 1),
      );
      rain.material.opacity = 0.18 + day * 0.2;
      snow.material.opacity = 0.45 + day * 0.4;
    },
    frame(c, time) {
      if (!rain.visible && !snow.visible) return;
      const wet = rain.visible,
        attribute = (wet ? rain : snow).geometry.attributes.position,
        arr = attribute.array,
        speed = wet ? 15 : 1.5;
      for (let i = 0; i < used; i++) {
        const k = i * 3,
          j = wet ? i * 6 : k;
        const x =
          c.x -
          28 +
          wrap(
            base[k] +
              time * driftX -
              c.x +
              (wet ? 0 : Math.sin(time + i) * 0.4),
            56,
          );
        const z = c.z - 28 + wrap(base[k + 2] + time * driftZ - c.z, 56),
          y = c.y - 4 + wrap(base[k + 1] - time * speed - c.y, 23);
        arr[j] = x;
        arr[j + 1] = y;
        arr[j + 2] = z;
        if (wet) {
          arr[j + 3] = x - driftX * 0.038;
          arr[j + 4] = y + 0.57;
          arr[j + 5] = z - driftZ * 0.038;
        }
      }
      attribute.needsUpdate = true;
    },
  };
}

// Station visibility is the distance at which contrast falls to 2%. Mix the
// airlight in scene-linear radiance, ahead of the display transform.
function aerialPerspective(scene, materials, airlight) {
  const surfaces=new Set(Object.values(materials));
  scene.traverse(object=>{
    if(object.material)
      for(const mat of [].concat(object.material))surfaces.add(mat);
  });
  for(const mat of surfaces){
    if(!mat?.fog || mat.isShaderMaterial)continue;
    const previous=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>`outdoor-air-${key}`;
    mat.onBeforeCompile=(shader,renderer)=>{
      previous.call(mat,shader,renderer);
      shader.uniforms.campusAir=airlight;
      const outdoor='#if defined(USE_FOG) && !defined(FOG_EXP2)';
      shader.vertexShader=shader.vertexShader.replace('#include <fog_vertex>',`#include <fog_vertex>
        ${outdoor}
          vFogDepth=length(mvPosition.xyz);
        #endif`);
      shader.fragmentShader='uniform vec3 campusAir;\n'+shader.fragmentShader
        .replace('#include <tonemapping_fragment>',`${outdoor}
          float transmission=exp(-3.912*vFogDepth/fogFar);
          gl_FragColor.rgb=mix(campusAir,gl_FragColor.rgb,transmission);
        #endif
        #include <tonemapping_fragment>`)
        .replace('#include <fog_fragment>',`#ifdef FOG_EXP2
          #include <fog_fragment>
        #endif`);
    };
  }
}

export function atmosphere(scene, skyTexture, lamps, data) {
  const sky = outdoorSky(scene, skyTexture);
  const particles = precipitation(scene);
  const sunlight = new T.DirectionalLight();
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunlight.shadow.camera, {
    left: -80,
    right: 80,
    top: 80,
    bottom: -80,
    near: 1,
    far: 310,
  });
  sunlight.shadow.bias = -0.00028;
  sunlight.shadow.normalBias = 0.045;
  scene.add(sunlight, sunlight.target);
  scene.fog = new T.Fog(0xffffff,0,16000);
  const airlight={value:scene.fog.color};
  let dimLights, shadowMap;
  let shadowX = Infinity, shadowZ = Infinity;
  return {
    update({ solar, report, now }, materials, renderer, trees) {
      if(!dimLights){
        dimLights=campusLights(scene,lamps,materials,data);
        aerialPerspective(scene,materials.m,airlight);
      }
      shadowMap = renderer.shadowMap;
      const light = sky.update(solar, report, renderer);
      const { altitude } = solar, day = smooth(-9, 5, altitude);
      const wet = report?.mode === "rain", snow = report?.mode === "snow";
      sunlight.color.fromArray(light.direct);
      sunlight.intensity = 1;
      sunlight.castShadow = Math.max(...light.direct) > .015;
      shadowMap.needsUpdate = true;
      materials.reflections.reflectionLight.value.set(light.reflectedLight, light.cloud);
      scene.fog.color.fromArray(light.fogColor);
      scene.fog.far = light.visibility;
      materials.snow.value = snow ? 0.43 + report.intensity * 0.47 : 0;
      const m = materials.m;
      for (const k of ["path", "brick", "road", "granite"]) {
        m[k].roughness = wet ? 0.22 : 0.88;
        m[k].metalness = wet ? 0.21 : 0.015;
      }
      m.grass.roughness = wet ? 0.48 : 0.86;
      m.trim.color.set(wet ? 0xb5a58c : 0xc6b594);
      materials.surface.wet.value = wet ? 1 : 0;
      dimLights.dim(1 - smooth(-4, 2.5, altitude), renderer);
      const month = Number(
        new Intl.DateTimeFormat("en", {
          month: "numeric",
          timeZone: "America/Chicago",
        }).format(now),
      );
      trees.season(month);
      materials.surface.dormant.value=month>=11||month<=3?1:0;
      materials.reflections.parkInLeaf.value=1-materials.surface.dormant.value;
      m.borderPlants.color.set(month>=11||month<=3?0xb5a07a:0x789168);
      particles.update(report, day);
      renderer.toneMappingExposure = 1.06 + day * 0.01;
    },
    frame(camera, time) {
      dimLights?.follow(camera.position);
      sky.frame(camera.position, time);
      const p = camera.position;
      if (
        shadowMap &&
        (shadowMap.needsUpdate ||
          Math.hypot(p.x - shadowX, p.z - shadowZ) > 7)
      ) {
        shadowX = p.x;
        shadowZ = p.z;
        sunlight.target.position.copy(p);
        sunlight.target.position.y -= 2;
        sunlight.position
          .copy(sunlight.target.position)
          .addScaledVector(sky.sun, 140);
        shadowMap.needsUpdate = sunlight.castShadow;
      }
      particles.frame(camera.position, time);
    },
  };
}
