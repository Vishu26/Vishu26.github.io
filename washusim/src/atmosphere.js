import * as T from "../vendor/three.module.min.js";
import { clamp, smooth, seeded } from "./geometry.js";
import { campusLights } from "./night.js";

const skyFragment = `
uniform sampler2D photo;
uniform vec3 sun;
uniform float day,cloud,warm,clock,drift;
varying vec3 dir;
varying vec2 skyUV;
void main(){
  vec3 d=normalize(dir);
  float height=clamp(d.y,0.,1.);
  vec3 clouds=texture2D(photo,vec2(skyUV.x+clock*drift,skyUV.y)).rgb;
  float lum=dot(clouds,vec3(.23,.65,.12));
  vec3 clearSky=mix(vec3(.64,.77,.90),vec3(.076,.23,.52),pow(height,.48));
  vec3 sky=mix(clearSky,clouds,smoothstep(0.,.45,cloud));
  vec3 grey=mix(vec3(.23,.27,.32),vec3(.63,.67,.68),lum);
  sky=mix(sky,grey,smoothstep(.54,1.,cloud));
  float facing=pow(clamp(dot(d.xz,sun.xz)*.5+.5,0.,1.),3.);
  sky=mix(sky,vec3(.85,.28,.083),warm*pow(1.-height,3.)*(.30+.66*facing)*(1.-.60*cloud));
  vec3 night=mix(vec3(.029,.034,.050),vec3(.003,.005,.012),pow(height,.53));
  night=mix(night,vec3(.025,.027,.034)*(.65+lum*.75),cloud*.85);
  vec2 cell=skyUV*vec2(2310.,1155.);
  float star=fract(sin(dot(floor(cell),vec2(17.15,85.31)))*3947.53);
  night+=vec3(.145,.158,.175)*step(.9995,star)*(1.-smoothstep(.05,.48,length(fract(cell)-.5)))*smoothstep(.13,.46,height)*(1.-cloud);
  sky=mix(night,sky,day);
  sky+=vec3(5.2,4.1,2.4)*smoothstep(.99997,.999994,dot(d,sun))*(1.-cloud)*step(-.006,sun.y);
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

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

export function atmosphere(scene, skyTexture, lamps, data) {
  const uniforms = {
    photo: { value: skyTexture },
    sun: { value: new T.Vector3() },
    day: { value: 0 },
    cloud: { value: 0 },
    warm: { value: 0 },
    clock: { value: 0 },
    drift: { value: 0 },
  };
  const sky = new T.Mesh(
    new T.SphereGeometry(1200, 32, 18),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 dir;varying vec2 skyUV;void main(){skyUV=uv;dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: skyFragment,
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  const particles = precipitation(scene);
  const hemi = new T.HemisphereLight();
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
  scene.add(hemi, sunlight, sunlight.target);
  scene.fog = new T.FogExp2();
  let dimLights, shadowMap;
  let shadowX = Infinity, shadowZ = Infinity;
  return {
    update({ solar, report, now }, materials, renderer, trees) {
      dimLights ??= campusLights(
        scene,
        lamps,
        materials,
        data,
      );
      shadowMap = renderer.shadowMap;
      shadowMap.needsUpdate = true;
      const { altitude } = solar,
        day = smooth(-9, 5, altitude),
        sunAbove = smooth(-0.83, 13, altitude);
      const cloud = report?.cloud ?? 0.13,
        wet = report?.mode === "rain",
        fog = report?.mode === "fog",
        snow = report?.mode === "snow";
      const warm = smooth(-8, 0, altitude) * (1 - smooth(1, 19, altitude));
      uniforms.sun.value.fromArray(solar.direction);
      uniforms.day.value = day;
      uniforms.cloud.value = cloud;
      uniforms.warm.value = warm;
      materials.reflections.reflectionLight.value.set(.025+.93*day*(1-.22*cloud),cloud);
      uniforms.drift.value =
        Math.cos(((report?.windDirection ?? 0) * Math.PI) / 180) *
        Math.min(report?.windSpeed ?? 0, 20) *
        0.000009;
      sunlight.color.set(0xfff0d6).lerp(new T.Color(0xffaa69), warm);
      sunlight.intensity = sunAbove * 3.05 * (1 - 0.91 * cloud);
      sunlight.castShadow = altitude > 0 && cloud < 0.94;
      hemi.color
        .set(0xb6c4d4)
        .lerp(new T.Color(wet ? 0xd6dee3 : 0xdce9f5), day);
      hemi.groundColor
        .set(0x858581)
        .lerp(new T.Color(snow ? 0xe2e7e7 : 0xa6a084), day);
      hemi.intensity = 0.57 + day * (0.91 - 0.22 * cloud);
      scene.fog.color
        .set(0x253143)
        .lerp(
          new T.Color(
            fog ? 0xb9c4bf : snow ? 0xc9d1d1 : wet ? 0xa7b4ba : 0xd1dcec,
          ),
          day,
        );
      const visibility =
        report?.visibility ?? (fog ? 280 : wet ? 1800 : snow ? 700 : 15000);
      scene.fog.density = clamp(1.9 / Math.max(50, visibility), 0.0012, 0.039);
      materials.snow.value = snow ? 0.43 + report.intensity * 0.47 : 0;
      const m = materials.m;
      for (const mat of Object.values(m))
        mat.envMapIntensity = 0.017 + day * 0.66;
      for (const k of ["path", "brick", "road", "granite"]) {
        m[k].roughness = wet ? 0.22 : 0.88;
        m[k].metalness = wet ? 0.21 : 0.015;
        m[k].envMapIntensity = wet ? 0.045 + day * 1.22 : 0.016 + day * 0.32;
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
      sky.position.copy(camera.position);
      uniforms.clock.value = time;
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
          .addScaledVector(uniforms.sun.value, 140);
        shadowMap.needsUpdate = sunlight.castShadow;
      }
      particles.frame(camera.position, time);
    },
  };
}
