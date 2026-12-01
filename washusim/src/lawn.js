import * as T from '../vendor/three.module.min.js';
import {ground, seeded} from './geometry.js';

// Derive a compact occupancy grid from the same surveyed edge distances the
// terrain shader uses. Close blades stop just inside the lawn at a pavement edge.
export function lawnSites(data, cover, detail) {
  const [west,north,width,height]=data.cover;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width); canvas.height=Math.ceil(height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const {width:w,height:h}=canvas, cells=new Uint8Array(w*h);
  const pixels=image=>{
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(image,0,0,w,h);
    return ctx.getImageData(0,0,w,h).data;
  };
  const paving=pixels(cover), beds=pixels(detail);
  for(let i=0;i<cells.length;i++){
    const j=4*i;
    cells[i]=Math.max(paving[j],paving[j+1],paving[j+2],beds[j],beds[j+1])<79;
  }
  ctx.clearRect(0,0,w,h);
  ctx.scale(w/width,h/height);ctx.translate(-west,-north);
  function exclude(rings){
    ctx.beginPath();
    for(const ring of rings){
      ctx.moveTo(...ring[0]);
      for(let i=1;i<ring.length;i++) ctx.lineTo(...ring[i]);
      ctx.closePath();
    }
    ctx.fill('evenodd');ctx.stroke();
  }
  for(const b of data.buildings)for(const part of [b,...(b.lower||[])])
    exclude([part.p,...(part.holes||[])]);
  for(const area of data.landscape.areas)if(area.kind!=='lawn')exclude([area.p,...(area.holes||[])]);
  for(const [kind,ring] of data.beds)if(kind==='fountain')exclude([ring]);
  for(const [,x,z,angle,length,span] of data.landscape.canopies){
    ctx.save();ctx.translate(x,z);ctx.rotate(angle);ctx.fillRect(-length/2-.4,-span/2-.4,length+.8,span+.8);ctx.restore();
  }
  for(const [a,b,span] of data.stairs){
    ctx.lineWidth=span+1;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
  const obstacles=ctx.getImageData(0,0,w,h).data;
  for(let i=0;i<cells.length;i++)if(obstacles[i*4+3])cells[i]=0;
  return (x,z)=>{
    const i=Math.floor((x-west)*w/width),j=Math.floor((z-north)*h/height);
    return i>=0 && i<w && j>=0 && j<h && cells[i+j*w]!==0;
  };
}

// Each world-grid cell keeps its own jitter, rotation and height across patch
// updates. An outer ring is already under the soil when its cells are recycled.
function cellHash(x,z){
  let h=Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return (h^(h>>>16))>>>0;
}
export function closeLawn(scene, materials, compact) {
  const {surface,snow,m}=materials;
  const pitch=compact?.27:.20, radius=compact?8:12, reach=Math.ceil((radius+3)/pitch);
  const max=(2*reach+1)**2, rng=seeded(2531);
  const points=[], normals=[], colors=[], indices=[];
  for(let b=0;b<7;b++){
    const yaw=rng()*Math.PI*2, dx=Math.cos(yaw),dz=Math.sin(yaw);
    const offset=Math.sqrt(rng())*.094, x=dx*offset,z=dz*offset;
    const h=.035+rng()*.058,half=.003+rng()*.004,lean=.013+rng()*.037;
    const start=points.length/3, tint=.76+.36*rng();
    for(const [height,side,bend,brightness] of [[0,-1,0,.49],[0,1,0,.49],[.58,-.69,.33,.95],[.58,.69,.33,.95],[1,0,1,1.14]]){
      points.push(x+dx*bend*lean-dz*side*half,height*h,z+dz*bend*lean+dx*side*half);
      normals.push(-dx*.19, .982,-dz*.19);
      colors.push(.131*tint*brightness,.198*brightness,.058*brightness);
    }
    indices.push(start,start+1,start+2,start+2,start+1,start+3,start+2,start+3,start+4);
  }
  const g=new T.InstancedBufferGeometry();
  for(const [key,array] of [['position',points],['normal',normals],['color',colors]])
    g.setAttribute(key,new T.Float32BufferAttribute(array,3));
  g.setIndex(indices);
  const anchors=new T.InstancedBufferAttribute(new Float32Array(max*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('lawnRoot',anchors);
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.95});
  mat.onBeforeCompile=s=>{
    s.uniforms.turfDormancy=surface.dormant;
    s.uniforms.turfSnow=snow;
    s.uniforms.walkJoints={value:surface.joints};
    s.uniforms.coverRegion={value:surface.region};
    s.vertexShader=`attribute vec4 lawnRoot;
      uniform float turfSnow;
      uniform sampler2D walkJoints;
      uniform vec4 coverRegion;
      varying float groundVisibility;
      `+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        groundVisibility=texture2D(walkJoints,(lawnRoot.xz-coverRegion.xy)/coverRegion.zw).a;
        float height=.62+fract(lawnRoot.w*19.674)*.80;
        float reach=1.-smoothstep(${radius-3}.,${radius}.,distance(cameraPosition,lawnRoot.xyz));
        mat2 turn=mat2(cos(lawnRoot.w),sin(lawnRoot.w),-sin(lawnRoot.w),cos(lawnRoot.w));
        transformed.xz=turn*position.xz+lawnRoot.xz;
        transformed.y=lawnRoot.y-.013+position.y*height*reach*(1.-turfSnow);`);
    s.fragmentShader='uniform float turfDormancy;varying float groundVisibility;\n'+s.fragmentShader
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=groundVisibility;')
      .replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=mix(vec3(1.),vec3(1.20,.88,.73),turfDormancy);')
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n normal*=faceDirection;nonPerturbedNormal=normal;');
  };
  m.lawnBlades=mat;
  const mesh=new T.Mesh(g,mat);
  mesh.name='Close lawn'; mesh.frustumCulled=false;mesh.receiveShadow=true;
  mesh.visible=false;scene.add(mesh);
  let lastI=Infinity,lastJ=Infinity;
  return pos=>{
    const i=Math.round(pos.x/2),j=Math.round(pos.z/2);
    // A map preview or rooftop does not need close blades at ground level.
    if(pos.y>ground(pos.x,pos.z)+radius){mesh.visible=false;lastI=Infinity;return;}
    if(i===lastI && j===lastJ)return;
    lastI=i;lastJ=j;
    const cx=Math.round(2*i/pitch),cz=Math.round(2*j/pitch);
    let count=0;
    for(let v=-reach;v<=reach;v++)for(let u=-reach;u<=reach;u++){
      if(u*u+v*v>reach*reach)continue;
      const row=cz+v,col=cx+u,hash=cellHash(col,row);
      const x=(col+((hash&255)+.5)/256)*pitch,z=(row+(((hash>>>8)&255)+.5)/256)*pitch;
      if(surface.lawnSite(x,z))anchors.setXYZW(count++,x,ground(x,z),z,(hash>>>16)*.000095874);
    }
    anchors.clearUpdateRanges();anchors.addUpdateRange(0,count*4);anchors.needsUpdate=count>0;
    g.instanceCount=count;mesh.visible=count>0;
  };
}
