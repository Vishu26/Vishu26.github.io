// Bake after build-skylight.mjs. Each probe gathers diffuse light reflected
// once by the surrounding campus, divided into six directional hemispheres.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {asset,lightScene,transparent} from './light-scene.mjs';
import {contains,ground} from '../src/geometry.js';
import {jubelGrid as g,skyGrid} from '../src/skylight.js';

const {scene,campus}=lightScene();
const sky=gunzipSync(readFileSync(asset('sky-visibility.bin.gz')));
function visibleSky(x,y,z){
  const i=Math.round((x-skyGrid.x)/skyGrid.step),j=Math.round((z-skyGrid.z)/skyGrid.step);
  const k=Math.max(0,Math.min(skyGrid.layers-1,Math.round((y-skyGrid.y)/skyGrid.rise)));
  return sky[(k*skyGrid.depth+j)*skyGrid.width+i]/255;
}

const cell=.55, reach=22, west=g.x-reach,north=g.z-reach,bottom=g.y-5;
const width=Math.ceil(((g.width-1)*g.step+2*reach)/cell);
const depth=Math.ceil(((g.depth-1)*g.step+2*reach)/cell);
const height=Math.ceil(((g.layers-1)*g.step+reach+5)/cell);
const shells=new Uint8Array(width*depth*height);
// Approximate diffuse reflectance in linear RGB. Glass transmits the rays.
const palette=[[0,0,0],[.36,.19,.14],[.56,.50,.40],[.19,.20,.18],[.11,.13,.14],
  [.35,.34,.30],[.24,.13,.07],[.075,.13,.046],[.35,.31,.25],[.078,.079,.075]];
function surfaceId(name){
  if(/jubelStone|engineeringStone|campusStone|brickWall|residenceBrick/.test(name))return 1;
  if(/ashlar|dressedStone|Spandrel|cream|trim/.test(name))return 2;
  if(/frame|metal|slate|roof|glass|office|bay|recess/i.test(name))return 4;
  if(/wood|lobbyWall/.test(name))return 6;
  return 5;
}
scene.traverseVisible(obj=>{
  if(!obj.isMesh || transparent.has(obj.material.name))return;
  const {position}=obj.geometry.attributes,index=obj.geometry.index,id=surfaceId(obj.material.name);
  for(let i=0;i<(index?.count??position.count);i+=3){
    const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
    const ax=position.getX(a),ay=position.getY(a),az=position.getZ(a);
    const bx=position.getX(b),by=position.getY(b),bz=position.getZ(b);
    const cx=position.getX(c),cy=position.getY(c),cz=position.getZ(c);
    if(Math.max(ax,bx,cx)<west || Math.min(ax,bx,cx)>=west+width*cell ||
       Math.max(az,bz,cz)<north || Math.min(az,bz,cz)>=north+depth*cell)continue;
    const spans=Math.max(1,Math.ceil(Math.max(Math.hypot(bx-ax,by-ay,bz-az),
      Math.hypot(cx-ax,cy-ay,cz-az),Math.hypot(cx-bx,cy-by,cz-bz))/(cell*.68)));
    for(let u=0;u<=spans;u++)for(let v=0;v<=spans-u;v++){
      const p=u/spans,q=v/spans;
      const x=Math.floor((ax+p*(bx-ax)+q*(cx-ax)-west)/cell);
      const y=Math.floor((ay+p*(by-ay)+q*(cy-ay)-bottom)/cell);
      const z=Math.floor((az+p*(bz-az)+q*(cz-az)-north)/cell);
      if(x>=0&&x<width&&z>=0&&z<depth&&y>=0&&y<height)shells[(y*depth+z)*width+x]=id;
    }
  }
});
const paths=campus.paths.filter(([,w,points])=>points.some(([x,z])=>
  x>west-w-24 && x<west+width*cell+w+24 && z>north-w-24 && z<north+depth*cell+w+24));
function onPath(x,z,w,line,polygon){
  if(polygon)return contains(x,z,line);
  for(let i=1;i<line.length;i++){
    const [ax,az]=line[i-1],dx=line[i][0]-ax,dz=line[i][1]-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
    if((x-ax-t*dx)**2+(z-az-t*dz)**2<w*w*.25)return true;
  }
  return false;
}
for(let j=0;j<depth;j++)for(let i=0;i<width;i++){
  const x=west+(i+.5)*cell,z=north+(j+.5)*cell,y=Math.floor((ground(x,z)-bottom)/cell);
  const path=paths.find(([,w,line,polygon])=>onPath(x,z,w,line,polygon));
  const id=path?(path[0]==='road'?9:path[0]==='brick'?1:8):7;
  for(let k=0;k<=y;k++)shells[(k*depth+j)*width+i] ||= id;
}

const count=128, goldenAngle=Math.PI*(3-Math.sqrt(5)), strides=g.width*g.depth*g.layers;
const rays=[],norm=new Float64Array(6);
for(let i=0;i<count;i++){
  const y=1-2*(i+.5)/count,r=Math.sqrt(1-y*y),a=i*goldenAngle,x=r*Math.cos(a),z=r*Math.sin(a);
  const weights=[x,-x,y,-y,z,-z].map(v=>Math.max(0,v));
  weights.forEach((v,k)=>norm[k]+=v);
  rays.push({x,y,z,weights});
}
const result=new Uint8Array(4*6*strides);
for(let layer=0;layer<g.layers;layer++)for(let j=0;j<g.depth;j++)for(let i=0;i<g.width;i++){
  const px=g.x+i*g.step,py=g.y+layer*g.step,pz=g.z+j*g.step, sums=new Float64Array(24);
  for(const ray of rays){
    let id=0,skyAccess=0;
    for(let t=cell*.65;t<reach;t+=cell*.72){
      const x=px+t*ray.x,y=py+t*ray.y,z=pz+t*ray.z;
      const row=Math.floor((y-bottom)/cell);
      if(row<0 || row>=height)break;
      id=shells[(row*depth+Math.floor((z-north)/cell))*width+Math.floor((x-west)/cell)];
      if(id){
        // Look up sky at the visible side of the hit, outside its shell.
        skyAccess=visibleSky(x-1.4*ray.x,y+.6-1.4*ray.y,z-1.4*ray.z);
        break;
      }
    }
    // Beyond the local field, the campus lawn is the lower hemisphere.
    if(!id && ray.y<0){id=7;skyAccess=1;}
    const rgb=palette[id];
    for(let face=0;face<6;face++){
      const w=ray.weights[face],a=face*4;
      sums[a]+=w*rgb[0]*skyAccess;sums[a+1]+=w*rgb[1]*skyAccess;sums[a+2]+=w*rgb[2]*skyAccess;
      if(!id)sums[a+3]+=w;
    }
  }
  for(let face=0;face<6;face++){
    const k=4*(face*strides+(layer*g.depth+j)*g.width+i);
    for(let channel=0;channel<4;channel++)result[k+channel]=Math.round(255*sums[face*4+channel]/norm[face]);
  }
}
const packed=gzipSync(result,{level:9});
writeFileSync(asset('jubel-daylight.bin.gz'),packed);
console.log(`${strides} probes, ${count} rays per probe, six lobes, ${packed.length} compressed bytes`);
