import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import test from 'node:test';
import {Scene} from '../vendor/three.module.min.js';
import {closeLawn} from '../src/lawn.js';
import {loadSkylight,skyGrid} from '../src/skylight.js';

const packed=readFileSync(new URL('../assets/sky-visibility.bin.gz',import.meta.url));
const sky=gunzipSync(packed);
function visibility(x,y,z){
  const g=skyGrid;
  const col=Math.round((x-g.x)/g.step), row=Math.round((z-g.z)/g.step),layer=Math.round((y-g.y)/g.rise);
  return sky[(layer*g.depth+row)*g.width+col]/255;
}
test('Brookings vault, Olin porch and open sky have distinct amounts of indirect light',()=>{
  assert.equal(sky.length,skyGrid.width*skyGrid.depth*skyGrid.layers);
  assert.ok(visibility(81,11,-2)<.1);
  assert.ok(visibility(130,7,3)>.90);
  assert.ok(visibility(81,46,-2)>.97);
  assert.ok(visibility(-174,14,-31)<visibility(-146,14,-21)-.20);
});
test('the sky field loads with either static-host gzip delivery mode',async t=>{
  const get=t.mock.method(globalThis,'fetch');
  for(const body of [packed,sky]){
    get.mock.mockImplementationOnce(async()=>new Response(body));
    const texture=await loadSkylight();
    assert.equal(texture.image.data.length,sky.length);
    assert.equal(texture.image.data[390415],sky[390415]);
    texture.dispose();
  }
  get.mock.mockImplementationOnce(async()=>new Response(new Uint8Array(3)));
  await assert.rejects(loadSkylight(),/Incomplete/);
});
test('close grass stays rooted when walking, excludes pavement, and drops away above campus',()=>{
  const scene=new Scene(), snow={value:0},surface={dormant:{value:0},lawnSite:x=>x>=0};
  const update=closeLawn(scene,{m:{},surface,snow},false);
  const mesh=scene.getObjectByName('Close lawn'),g=mesh.geometry;
  function nearOrigin(){
    const roots=g.getAttribute('lawnRoot'),result=[];
    for(let i=0;i<g.instanceCount;i++){
      const x=roots.getX(i),z=roots.getZ(i);
      assert.ok(x>=0);
      if(x<2 && Math.abs(z)<1)result.push([x,z,roots.getW(i)]);
    }
    return result;
  }
  update({x:0,y:2,z:0});
  const starting=nearOrigin();
  assert.ok(starting.length>45 && starting.length<155);
  update({x:5,y:2,z:2});
  assert.deepEqual(nearOrigin(),starting);
  update({x:5,y:40,z:2});assert.equal(mesh.visible,false);
  update({x:5,y:2,z:2});assert.equal(mesh.visible,true);
  update({x:-30,y:2,z:0});assert.equal(mesh.visible,false);
});
