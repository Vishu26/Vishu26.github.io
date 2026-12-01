// The quarried wall scan covers two metres. Keep the joints, height and surface
// normals registered as the viewer looks along a wall or underneath a vault.
export function quarriedMasonry(material, textures, facadePhoto) {
  material.map = textures['quarried-color'];
  material.normalMap = textures['quarried-normal'];
  material.roughnessMap = textures['quarried-relief'];
  material.normalScale.setScalar(.75);
  for (const map of [material.map, material.normalMap, material.roughnessMap]) map.repeat.setScalar(1.48);
  material.onBeforeCompile = shader => {
    if (facadePhoto) {
      shader.uniforms.facadePhoto = {value:facadePhoto};
      shader.vertexShader = 'varying vec2 facadePhotoUv;\n'+shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        facadePhotoUv=uv;
        vec3 site=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz+cameraPosition;
        // Ridgley's arcade is 7 degrees west of north. Keep individual stones
        // at their physical scale even where the end piers are unusually wide.
        vec2 courses=vec2(dot(site.xz,vec2(-.123,.992)),site.y)*.47;
        vMapUv=courses;vNormalMapUv=courses;vRoughnessMapUv=courses;`);
      shader.fragmentShader = 'uniform sampler2D facadePhoto; varying vec2 facadePhotoUv;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          vec3 photo=texture2D(facadePhoto,facadePhotoUv).rgb;
          vec3 patina=clamp(sqrt(photo/vec3(.29,.24,.19)),vec3(.57),vec3(1.32));
          diffuseColor.rgb*=patina;`);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 masonryUV = vMapUv, masonryDx = dFdx(vMapUv), masonryDy = dFdy(vMapUv);
      vec3 wallN = normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition)));
      #ifdef USE_TANGENT
        mat3 axes = mat3(normalize(vTangent),normalize(vBitangent),wallN);
      #else
        mat3 axes = getTangentFrame(-vViewPosition, wallN, vMapUv);
      #endif
      vec3 view = transpose(axes) * normalize(vViewPosition);
      float closeRange = 1.-smoothstep(8.,22.,length(vViewPosition));
      vec3 relief = textureGrad(roughnessMap,masonryUV,masonryDx,masonryDy).rgb;
      if(closeRange>.001) {
        vec2 ray = view.xy/max(view.z,.35) * (.010*closeRange);
        vec2 first = masonryUV-ray*(1.-relief.b);
        float secondHeight = textureGrad(roughnessMap,first,masonryDx,masonryDy).b;
        masonryUV -= ray*(1.-.5*(relief.b+secondHeight));
        relief = textureGrad(roughnessMap,masonryUV,masonryDx,masonryDy).rgb;
      }
      diffuseColor *= textureGrad(map,masonryUV,masonryDx,masonryDy);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = .50+.45*relief.g;')
      .replace('#include <normal_fragment_maps>', `
        vec3 splitFace = textureGrad(normalMap,masonryUV,masonryDx,masonryDy).xyz*2.-1.;
        splitFace.xy *= normalScale;
        normal = normalize(tbn * splitFace);`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= mix(.46,1.,relief.r);`);
  };
  material.customProgramCacheKey = () => facadePhoto ? 'ridgley-photographic-stone' : 'quarried-stone';
}

// A single linear texture stores scan brightness in red and tangent normal XY
// in green/blue. Project it in physical metres so a narrow molding doesn't
// stretch a whole slab across its face. Curved columns blend adjacent planes.
export function mineralFinish(material, texture, tileSize, contrast, relief) {
  material.onBeforeCompile = shader => {
    shader.uniforms.mineralScan = {value:texture};
    shader.uniforms.mineralFinish = {value:[tileSize,contrast,relief]};
    shader.fragmentShader = `uniform sampler2D mineralScan; uniform vec3 mineralFinish;\n` +
      shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec3 stoneP = (cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz)/mineralFinish.x;
        vec3 stoneDX = dFdx(stoneP), stoneDY = dFdy(stoneP);
        vec3 weights = abs(normalize(cross(stoneDX,stoneDY)));
        weights *= weights; weights *= weights;
        weights /= max(dot(weights,vec3(1.)),.0001);
        vec3 stoneX=vec3(.5), stoneY=vec3(.5), stoneZ=vec3(.5);
        if(weights.x>.001) stoneX=textureGrad(mineralScan,stoneP.zy,stoneDX.zy,stoneDY.zy).rgb;
        if(weights.y>.001) stoneY=textureGrad(mineralScan,stoneP.xz,stoneDX.xz,stoneDY.xz).rgb;
        if(weights.z>.001) stoneZ=textureGrad(mineralScan,stoneP.xy,stoneDX.xy,stoneDY.xy).rgb;
        float grain = dot(weights,vec3(stoneX.r,stoneY.r,stoneZ.r))-.5;
        diffuseColor.rgb *= 1.+grain*mineralFinish.y;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 micro = weights.x*vec3(0.,stoneX.b-.5,stoneX.g-.5)
                   + weights.y*vec3(stoneY.g-.5,0.,stoneY.b-.5)
                   + weights.z*vec3(stoneZ.g-.5,stoneZ.b-.5,0.);
        vec3 viewMicro = mat3(viewMatrix)*micro;
        normal = normalize(normal + (viewMicro-normal*dot(normal,viewMicro))*mineralFinish.z);`);
  };
  material.customProgramCacheKey = () => 'projected-mineral';
}
