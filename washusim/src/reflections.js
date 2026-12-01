// Reproject toward the surrounding facades as the eye moves along the glass.
// The sky is effectively at infinity and needs no positional correction.
export const reflectionShader=`vec3 localPanorama(vec3 ray,vec3 pane,vec3 center,float radius,float row,float lod){
        vec3 offset=pane-center;
        offset*=min(1.,radius*.82/max(.001,length(offset)));
        float along=dot(offset,ray);
        float hit=sqrt(max(.01,radius*radius-dot(offset,offset)+along*along))-along;
        vec3 corrected=normalize(mix(normalize(offset+hit*ray),ray,smoothstep(.13,.52,ray.y)));
        vec2 uv=vec2(atan(corrected.z,corrected.x)*.15915494+.5,
                     (row+clamp(asin(clamp(corrected.y,-1.,1.))*.31830989+.5,.003,.997))*.25);
        return textureLod(reflectionAtlas,uv,lod).rgb;
      }
      vec3 reflectedCampus(vec3 ray,vec3 pane,float lod){
        const vec3 quad=vec3(40.,13.46,-8.),court=vec3(14.,9.50,-117.);
        const vec3 olin=vec3(-146.,14.47,-20.),approach=vec3(119.,7.96,2.);
        vec4 range=vec4(distance(pane.xz,quad.xz),distance(pane.xz,court.xz),
                        distance(pane.xz,olin.xz),distance(pane.xz,approach.xz));
        float nearest=min(min(range.x,range.y),min(range.z,range.w));
        vec4 w=1.-smoothstep(vec4(0.),vec4(12.),range-nearest);
        vec3 color=vec3(0.);
        if(w.x>.001)color+=w.x*localPanorama(ray,pane,quad,52.,3.,lod);
        if(w.y>.001)color+=w.y*localPanorama(ray,pane,court,35.,2.,lod);
        if(w.z>.001)color+=w.z*localPanorama(ray,pane,olin,49.,1.,lod);
        if(w.w>.001)color+=w.w*localPanorama(ray,pane,approach,51.,0.,lod);
        color/=dot(w,vec4(1.));
        float gray=dot(color,vec3(.24,.67,.09));
        return reflectionLight.x*mix(color,vec3(gray*.95,gray,gray*1.02),reflectionLight.y*.72);
      }`;
