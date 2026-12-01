import * as T from "../vendor/three.module.min.js";

// Signed metres to the surveyed field-event aprons, including the grass holes.
// A distance map keeps straight boundaries sharp between samples.
export function trackAprons(site) {
  const rings=[site.p,...(site.holes||[])],segments=[];
  const xs=site.p.map(p=>p[0]),zs=site.p.map(p=>p[1]);
  const west=Math.floor(Math.min(...xs))-4,north=Math.floor(Math.min(...zs))-4;
  const w=Math.ceil(Math.max(...xs))-west+4,h=Math.ceil(Math.max(...zs))-north+4;
  for(const ring of rings) for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i],[X,Z]=ring[(i+1)%ring.length];
    const dx=X-x,dz=Z-z,den=dx*dx+dz*dz;
    if(den)segments.push({x,z,Z,dx,dz,den});
  }
  const bytes=new Uint8Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=west+i+.5,z=north+j+.5;
    let inside=false,best=4;
    for(const p of segments){
      const u=x-p.x,v=z-p.z;
      if((p.z>z)!==(p.Z>z) && u<v*p.dx/p.dz)inside=!inside;
      const t=Math.max(0,Math.min(1,(u*p.dx+v*p.dz)/p.den));
      best=Math.min(best,(u-t*p.dx)**2+(v-t*p.dz)**2);
    }
    bytes[j*w+i]=Math.round(127.5+(inside?1:-1)*63.75*Math.sqrt(best));
  }
  const mask=new T.DataTexture(bytes,w,h,T.RedFormat);
  mask.minFilter=mask.magFilter=T.LinearFilter;
  mask.needsUpdate=true;
  return {mask,region:new T.Vector4(west,north,w,h)};
}

export function trackUniforms(site) {
  const {mask,region}=trackAprons(site);
  // Only the finish numerals need a bitmap. Each lane has its own 96px glyph.
  const side=96,canvas=document.createElement("canvas");
  canvas.width=side; canvas.height=site.lanes*side;
  const c=canvas.getContext("2d");
  c.fillStyle="white"; c.textAlign="center"; c.textBaseline="middle";
  c.font=`bold ${side*.78}px sans-serif`;
  for(let i=0;i<site.lanes;i++) c.fillText(String(i+1),side/2,(i+.50)*side);
  const numbers=new T.CanvasTexture(canvas);
  numbers.flipY=false; numbers.anisotropy=8;
  return {trackApron:{value:mask},trackRegion:{value:region},trackNumbers:{value:numbers},trackLanes:{value:site.lanes}};
}

export const trackShader=`
  uniform sampler2D trackApron, trackNumbers;
  uniform vec4 trackRegion;
  uniform float trackLanes;
  const float lanePitch=1.10, lineWidth=.05, innerRadius=34.48, halfStraight=44.8;
  // Integral of the finite set of lane stripes. Differencing the two ends of
  // a pixel footprint preserves subpixel paint coverage on distant bends.
  float accumulatedStripe(float offset){
    float start=offset+.5*lineWidth;
    float count=clamp(floor(start/lanePitch),0.,trackLanes);
    return count*lineWidth+clamp(start-count*lanePitch,0.,lineWidth);
  }
  float intervalCoverage(float t,float lo,float hi,float pixel){
    return clamp((min(t+.5*pixel,hi)-max(t-.5*pixel,lo))/pixel,0.,1.);
  }
  float runningTrack(vec2 site,vec2 dx,vec2 dy,inout vec4 pitch){
    vec2 uv=(site-trackRegion.xy)/trackRegion.zw;
    if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) return 0.;
    const float c=cos(.122), s=sin(.122);
    const mat2 bearing=mat2(c,-s,s,c);
    vec2 p=bearing*(site-vec2(-677.96,11.56)), px=bearing*dx, py=bearing*dy;
    vec2 radial=vec2(p.x-clamp(p.x,-halfStraight,halfStraight),p.y);
    float r=length(radial), d=r-innerRadius, outer=lanePitch*trackLanes;
    vec2 direction=radial/max(r,.001);
    float pixel=max(.001,abs(dot(px,direction))+abs(dot(py,direction)));
    float lanes=(accumulatedStripe(d+.5*pixel)-accumulatedStripe(d-.5*pixel))/pixel;
    float apron=(texture2D(trackApron,uv).r-.5)*4.;
    float sitePixel=clamp(max(length(dx),length(dy)),.005,3.);
    float rubber=max(clamp(.5+apron/sitePixel,0.,1.),intervalCoverage(d,-.13,outer+.13,pixel));
    float alpha=pitch.a+(1.-pitch.a)*rubber;
    pitch.rgb=mix(pitch.rgb,vec3(.3916,.1144,.0762),rubber/max(.0001,alpha));
    pitch.a=alpha;

    vec2 span=max(abs(px)+abs(py),vec2(.001));
    float finish=intervalCoverage(p.x,halfStraight-.025,halfStraight+.025,span.x)
                *intervalCoverage(p.y,innerRadius,innerRadius+outer,span.y);
    vec2 size=vec2(1.,outer);
    vec2 glyph=(p-vec2(halfStraight-1.75,innerRadius))/size;
    float number=0.;
    if(all(greaterThanEqual(glyph,vec2(0.))) && all(lessThanEqual(glyph,vec2(1.))))
      number=textureGrad(trackNumbers,glyph,px/size,py/size).a;
    return clamp(max(max(lanes,finish),number),0.,1.);
  }`;
