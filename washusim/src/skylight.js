import * as T from '../vendor/three.module.min.js';

// Each layer stores the fraction of the sky visible from probes in local metres.
// Array layers keep the campus-wide grid within WebGL 2's mobile texture limits.
export const skyGrid = {
  x: -1100, z: -440, y: -10, step: 2, rise: 2, width: 831, depth: 696, layers: 32,
};

export async function loadSkylight() {
  const response = await fetch('assets/sky-visibility.bin.gz');
  if (!response.ok) throw new Error(`Sky visibility map returned ${response.status}`);
  let bytes = new Uint8Array(await response.arrayBuffer());
  // Static hosts can serve this file as gzip content or as a gzip download.
  // In the former case fetch has already inflated the body.
  if(bytes[0]===0x1f && bytes[1]===0x8b){
    if (typeof DecompressionStream === 'undefined') return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const {width, depth, layers} = skyGrid;
  if (bytes.length !== width * depth * layers) throw new Error('Incomplete sky visibility map');
  const texture = new T.DataArrayTexture(bytes, width, depth, layers);
  texture.format = T.RedFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function applySkylight(materials, texture) {
  if (!texture) return;
  const map = {value: texture}, outside = {value: 1}, g = skyGrid;
  for (const mat of new Set(Object.values(materials))) {
    if (!mat.isMeshStandardMaterial) continue;
    const previous = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `skylight-${key}`;
    mat.onBeforeCompile = shader => {
      previous.call(mat, shader);
      shader.uniforms.skyVisibility = map;
      shader.uniforms.outdoorSkylight = outside;
      shader.vertexShader = 'varying vec3 skyProbePosition;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', `#include <project_vertex>
        // mvPosition includes the transforms of batched and instanced geometry.
        skyProbePosition = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz + cameraPosition;`);
      shader.fragmentShader = `#define CAMPUS_SKYLIGHT
        varying vec3 skyProbePosition;
        uniform float outdoorSkylight;
        uniform highp sampler2DArray skyVisibility;
        float visibleSky(vec3 p) {
          vec2 uv = ((p.xz-vec2(${g.x}.,${g.z}.))/${g.step}.+.5)/vec2(${g.width}.,${g.depth}.);
          float layer = clamp((p.y-(${g.y}.))/${g.rise}.,0.,${g.layers - 1}.);
          float bottom = floor(layer);
          if(outdoorSkylight < .5) return 1.;
          return mix(texture(skyVisibility,vec3(uv,bottom)).r,
                     texture(skyVisibility,vec3(uv,min(bottom+1.,${g.layers - 1}.))).r,fract(layer));
        }\n` + shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
        vec3 skyNormal = inverseTransformDirection(nonPerturbedNormal,viewMatrix);
        float skyAccess = visibleSky(skyProbePosition + 1.45*skyNormal + vec3(0.,.38,0.));
        // Blocked sky still receives a little warm, diffuse bounce from nearby masonry.
        reflectedLight.indirectDiffuse *= mix(vec3(.17,.145,.13),vec3(1.),skyAccess);
        reflectedLight.indirectSpecular *= mix(.16,1.,skyAccess);`);
    };
  }
  return outside;
}
