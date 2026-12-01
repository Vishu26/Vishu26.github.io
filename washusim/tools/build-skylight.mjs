// Run with Node from any directory. Bake diffuse skylight against the same
// building shells, recessed entries, bridges and landmark geometry used in play.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshBasicMaterial, Scene } from '../vendor/three.module.min.js';
import { buildings } from '../src/architecture.js';
import { addLandmarks } from '../src/landmarks.js';
import { setTerrain, ground } from '../src/geometry.js';
import { skyGrid as grid } from '../src/skylight.js';

const asset = name => new URL('../assets/' + name, import.meta.url);
const campus = JSON.parse(readFileSync(asset('campus.json')));
campus.landscape = JSON.parse(readFileSync(asset('landscape.json')));
const terrain = readFileSync(asset('terrain.bin')), roofs = readFileSync(asset('roofs.bin'));
setTerrain({...campus.terrain, cm: new Int16Array(terrain.buffer, terrain.byteOffset, terrain.length/2)});
campus.roofBuffer = roofs.buffer.slice(roofs.byteOffset, roofs.byteOffset + roofs.length);
const scene = new Scene();
const materials = new Proxy({}, {get: (cache, name) => cache[name] ??= new MeshBasicMaterial({name})});
buildings(scene, campus, materials);
addLandmarks(scene, materials, campus);
const transparent = new Set(['entryGlazing', 'curtainGlass', 'jubelGlass', 'fritGlass', 'fence', 'usFlag', 'campusFlag']);
const triangles = [];
scene.traverseVisible(object => {
  if (!object.isMesh || transparent.has(object.material.name)) return;
  // Buildings and landmarks have already baked their world transforms.
  const {attributes: {position}, index} = object.geometry;
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const [a,b,c] = [0,1,2].map(k => {
      const j = index ? index.getX(i+k) : i+k;
      return [position.getX(j), position.getY(j), position.getZ(j)];
    });
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    if (Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx) < .16) continue;
    // Paving is a receiver. Storing it as a roof would darken the surface as
    // the trilinear probe lookup crossed its own floor.
    if ([a,b,c].every(([x,y,z]) => y < ground(x,z)+.65)) continue;
    triangles.push(...a,...b,...c);
  }
});
const positions = Float32Array.from(triangles);
triangles.length = 0;
const layerSize = grid.width * grid.depth;
const hits = new Uint8Array(layerSize * grid.layers);
const directions = 64, goldenAngle = Math.PI * (3-Math.sqrt(5));

function accumulate(direction) {
  // An orthographic depth map looking back from one cosine-weighted sky direction.
  const dy = Math.sqrt((direction+.5)/directions), slope = Math.sqrt(1-dy*dy)/dy;
  const sx = slope*Math.cos(direction*goldenAngle), sz = slope*Math.sin(direction*goldenAngle);
  const endY = grid.y + (grid.layers-1)*grid.rise;
  const originX = Math.floor(grid.x - Math.max(sx*grid.y,sx*endY)) - 2;
  const originZ = Math.floor(grid.z - Math.max(sz*grid.y,sz*endY)) - 2;
  const width = Math.ceil((grid.width-1)*grid.step + Math.abs(sx*(endY-grid.y))) + 6;
  const height = Math.ceil((grid.depth-1)*grid.step + Math.abs(sz*(endY-grid.y))) + 6;
  const depths = new Float32Array(width*height).fill(-Infinity);
  // Pixel centers lie on integer metres in the projected plane.
  for(let i=0;i<positions.length;i+=9) {
    const ay=positions[i+1], by=positions[i+4], cy=positions[i+7];
    const ax=positions[i]-sx*ay-originX, az=positions[i+2]-sz*ay-originZ;
    const bx=positions[i+3]-sx*by-originX, bz=positions[i+5]-sz*by-originZ;
    const cx=positions[i+6]-sx*cy-originX, cz=positions[i+8]-sz*cy-originZ;
    const u=bx-ax,v=bz-az,r=cx-ax,s=cz-az,det=u*s-v*r;
    if (Math.abs(det)<.001) continue;
    const loX=Math.max(0,Math.ceil(Math.min(ax,bx,cx))), hiX=Math.min(width-1,Math.floor(Math.max(ax,bx,cx)));
    const loZ=Math.max(0,Math.ceil(Math.min(az,bz,cz))), hiZ=Math.min(height-1,Math.floor(Math.max(az,bz,cz)));
    for(let z=loZ;z<=hiZ;z++) for(let x=loX;x<=hiX;x++) {
      const b=((x-ax)*s-(z-az)*r)/det, c=(u*(z-az)-v*(x-ax))/det;
      if(b<0 || c<0 || b+c>1) continue;
      const j=z*width+x, y=ay+b*(by-ay)+c*(cy-ay);
      if(y>depths[j]) depths[j]=y;
    }
  }
  for(let layer=0;layer<grid.layers;layer++) {
    const y=grid.y+layer*grid.rise, x0=Math.round(grid.x-sx*y-originX), z0=Math.round(grid.z-sz*y-originZ);
    for(let row=0;row<grid.depth;row++) {
      let p=(z0+row*grid.step)*width+x0, k=layer*layerSize+row*grid.width;
      for(let col=0;col<grid.width;col++,p+=grid.step,k++) {
        if(depths[p]>y+.24) hits[k]++;
      }
    }
  }
}
for(let i=0;i<directions;i++) accumulate(i);
const visibility=hits.map(value=>Math.round(255*(1-value/directions)));
const compressed=gzipSync(visibility,{level:9});
writeFileSync(asset('sky-visibility.bin.gz'),compressed);
console.log(`${positions.length/9} triangles, ${directions} directions, ${compressed.length} bytes`);
