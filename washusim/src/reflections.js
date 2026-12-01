// Reproject toward the surrounding facades as the eye moves along the glass.
// The sky is effectively at infinity and needs no positional correction.
export const reflectionShader=`uniform float parkInLeaf;
      vec4 localPanorama(vec3 ray,vec3 pane,vec3 center,float radius,float row,float lod){
        vec3 offset=pane-center;
        offset*=min(1.,radius*.82/max(.001,length(offset)));
        float along=dot(offset,ray);
        float hit=sqrt(max(.01,radius*radius-dot(offset,offset)+along*along))-along;
        vec3 corrected=normalize(mix(normalize(offset+hit*ray),ray,smoothstep(.13,.52,ray.y)));
        vec2 uv=vec2(atan(corrected.z,corrected.x)*.15915494+.5,
                     (row+clamp(asin(clamp(corrected.y,-1.,1.))*.31830989+.5,.009,.991))/6.);
        vec4 site=textureLod(reflectionAtlas,uv,lod);
        return vec4(site.rgb*site.a,site.a);
      }
      vec3 reflectedCampus(vec3 ray,vec3 pane,float lod){
        const vec3 quad=vec3(40.,13.46,-8.),court=vec3(24.,7.78,-116.);
        const vec3 olin=vec3(-146.,14.47,-20.),approach=vec3(119.,7.96,2.);
        const vec3 tisch=vec3(236.,1.57,-34.);
        vec4 range=vec4(distance(pane.xz,quad.xz),distance(pane.xz,court.xz),
                        distance(pane.xz,olin.xz),distance(pane.xz,approach.xz));
        float parkDistance=distance(pane.xz,tisch.xz);
        float nearest=min(parkDistance,min(min(range.x,range.y),min(range.z,range.w)));
        vec4 w=1.-smoothstep(vec4(0.),vec4(12.),range-nearest);
        float parkWeight=1.-smoothstep(0.,12.,parkDistance-nearest);
        vec4 color=vec4(0.);
        if(parkWeight>.001)color+=parkWeight*localPanorama(ray,pane,tisch,44.,4.+parkInLeaf,lod);
        if(w.x>.001)color+=w.x*localPanorama(ray,pane,quad,52.,3.,lod);
        if(w.y>.001)color+=w.y*localPanorama(ray,pane,court,35.,2.,lod);
        if(w.z>.001)color+=w.z*localPanorama(ray,pane,olin,49.,1.,lod);
        if(w.w>.001)color+=w.w*localPanorama(ray,pane,approach,51.,0.,lod);
        color/=dot(w,vec4(1.))+parkWeight;
        float gray=dot(color.rgb,vec3(.24,.67,.09));
        vec3 site=reflectionLight.x*mix(color.rgb,vec3(gray*.95,gray,gray*1.02),reflectionLight.y*.53);
        #ifdef ENVMAP_TYPE_CUBE_UV
          site+=(1.-color.a)*textureCubeUV(envMap,ray,clamp(.035*lod,.035,.20)).rgb;
        #endif
        return site;
      }`;

// The Three.js chunk declares the prefiltered environment and its sampler.
export function addReflectionShader(fragment) {
  const chunk='#include <envmap_physical_pars_fragment>';
  return fragment.replace(chunk,chunk+'\n'+reflectionShader);
}
