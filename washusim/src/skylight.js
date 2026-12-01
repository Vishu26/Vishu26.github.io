import * as T from '../vendor/three.module.min.js';

// Each layer stores the fraction of the sky visible from probes in local metres.
// Array layers keep the campus-wide grid within WebGL 2's mobile texture limits.
export const skyGrid = {
  x: -1100, z: -440, y: -10, step: 2, rise: 2, width: 831, depth: 696, layers: 32,
};

export const jubelGrid = {x:184, z:-100, y:-4, step:2, width:52, depth:46, layers:14};

async function loadField(file) {
  const response = await fetch(`assets/${file}`);
  if (!response.ok) throw new Error(`${file} returned ${response.status}`);
  let bytes = new Uint8Array(await response.arrayBuffer());
  // Static hosts can serve this file as gzip content or as a gzip download.
  // In the former case fetch has already inflated the body.
  if(bytes[0]===0x1f && bytes[1]===0x8b){
    if (typeof DecompressionStream === 'undefined') return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return bytes;
}

export async function loadSkylight() {
  const bytes=await loadField('sky-visibility.bin.gz');
  if(!bytes)return null;
  const {width, depth, layers} = skyGrid;
  if (bytes.length !== width * depth * layers) throw new Error('Incomplete sky visibility map');
  const texture = new T.DataArrayTexture(bytes, width, depth, layers);
  texture.format = T.RedFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export async function loadJubelLight() {
  const data=await loadField('jubel-daylight.bin.gz');
  if(!data)return null;
  const {width,depth,layers}=jubelGrid;
  if(data.length!==width*depth*layers*6*4)throw new Error('Incomplete Jubel irradiance volume');
  const map=new T.Data3DTexture(data,width,depth,layers*6);
  map.format=T.RGBAFormat;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function streamJubelDaylight(load=loadJubelLight,now=()=>performance.now()){
  const map={value:null},ready={value:0};
  let retryAt=0;
  function update({x,z}){
    if(now()<retryAt || x<jubelGrid.x-38 || z<jubelGrid.z-38 ||
       x>jubelGrid.x+(jubelGrid.width-1)*jubelGrid.step+38 ||
       z>jubelGrid.z+(jubelGrid.depth-1)*jubelGrid.step+38)return;
    retryAt=Infinity;
    load().then(texture=>{
      if(texture){map.value=texture;ready.value=1;}
    }).catch(()=>{retryAt=now()+30000;});
  }
  return {map,ready,update};
}

// The six cosine-weighted lobes store RGB reflected skylight and the visible
// sky in alpha. Glass, stone and pavement all sample the same local transport.
const j=jubelGrid;
const jubelSampling=`
  uniform highp sampler3D jubelDaylight;
  uniform float jubelDaylightReady;
  vec4 sampleJubelLobe(vec3 cell,float face) {
    return texture(jubelDaylight,(cell.xzy+vec3(.5,.5,.5+face*${j.layers}.))/
      vec3(${j.width}.,${j.depth}.,${j.layers*6}.));
  }
  vec3 localDiffuse(vec3 position,vec3 n,vec3 fallback) {
    vec3 cell=(position-vec3(${j.x}.,${j.y}.,${j.z}.))/${j.step}.;
    vec3 edge=min(cell,vec3(${j.width-1}.,${j.layers-1}.,${j.depth-1}.)-cell);
    float fade=smoothstep(0.,2.,min(min(edge.x,edge.y),edge.z));
    if(fade<=0. || outdoorSkylight<.5 || jubelDaylightReady<.5)return fallback;
    vec3 weights=n*n;
    vec4 incoming=weights.x*sampleJubelLobe(cell,step(0.,-n.x))
      +weights.y*sampleJubelLobe(cell,2.+step(0.,-n.y))
      +weights.z*sampleJubelLobe(cell,4.+step(0.,-n.z));
    float openGround=mix(.24,1.,n.y*.5+.5);
    return mix(fallback,clamp((incoming.rgb+incoming.a)/openGround,.055,1.38),fade);
  }`;

export function applySkylight(materials, texture, jubel) {
  if (!texture) return;
  const map = {value: texture}, outside = {value: 1}, g = skyGrid;
  const receivers=new Set(['terrain','jubelStone','jubelGlass','jubelSpandrel','dressedStone','ashlar','atriumTile',
    'labWall','labWallLit','labShade','curtainFrame','wood','enamel','plinth','curb','office','officeLit'].map(k=>materials[k]));
  for (const mat of new Set(Object.values(materials))) {
    if (!mat.isMeshStandardMaterial) continue;
    const previous = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    const local=jubel && receivers.has(mat);
    mat.customProgramCacheKey = () => `skylight-${local?'jubel-':''}${key}`;
    mat.onBeforeCompile = shader => {
      previous.call(mat, shader);
      shader.uniforms.skyVisibility = map;
      shader.uniforms.outdoorSkylight = outside;
      if(local){
        shader.uniforms.jubelDaylight=jubel.map;
        shader.uniforms.jubelDaylightReady=jubel.ready;
      }
      shader.vertexShader = 'varying vec3 skyProbePosition;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', `#include <project_vertex>
        // mvPosition includes the transforms of batched and instanced geometry.
        skyProbePosition = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz + cameraPosition;`);
      shader.fragmentShader = `#define CAMPUS_SKYLIGHT
        varying vec3 skyProbePosition;
        uniform float outdoorSkylight;
        uniform highp sampler2DArray skyVisibility;
        ${local?jubelSampling:''}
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
        vec3 skyFactor=mix(vec3(.17,.145,.13),vec3(1.),skyAccess);
        reflectedLight.indirectDiffuse *= ${local?'localDiffuse(skyProbePosition+.60*skyNormal,skyNormal,skyFactor)':'skyFactor'};
        reflectedLight.indirectSpecular *= mix(.16,1.,skyAccess);`);
    };
  }
  return outside;
}
