import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import test from 'node:test';
import {lampIrradiance} from '../src/night.js';
import {jubelGrid,loadJubelLight,streamJubelDaylight} from '../src/skylight.js';

const lights=[{x:.5,z:.5,y:4.35,h:4.35}];
function at(field,x,z) {
  const {texture,bounds}=field;
  const i=(Math.floor(z-bounds.y)*texture.image.width+Math.floor(x-bounds.x))*4;
  return texture.image.data.subarray(i,i+4);
}
test('trunks block individual lamps, while a light on the other side fills the shadow',()=>{
  const clear={trees:[],lamps:[],benches:[]},tree={...clear,trees:[[3.5,.5,1]]};
  const lit=lampIrradiance(lights,clear),shaded=lampIrradiance(lights,tree);
  const both=lampIrradiance([...lights,{...lights[0],x:9.5}],tree);
  assert.ok(at(shaded,6.5,.5)[0]<at(lit,6.5,.5)[0]/2);
  assert.equal(at(shaded,-5.5,.5)[0],at(lit,-5.5,.5)[0]);
  assert.ok(at(both,6.5,.5)[0]>at(shaded,6.5,.5)[0]);
  assert.ok(at(lit,-5.5,.5)[2]>128 && at(lit,6.5,.5)[2]<128);
});

test('Jubel probes distinguish open sky, grass bounce and the masonry facing the park', async t=>{
  const packed=readFileSync(new URL('../assets/jubel-daylight.bin.gz',import.meta.url));
  const {mock}=t.mock.method(globalThis,'fetch'),g=jubelGrid;
  for(const body of [packed,gunzipSync(packed)]){
    mock.mockImplementationOnce(async()=>new Response(body));
    const tex=await loadJubelLight();
    assert.deepEqual([tex.image.width,tex.image.height,tex.image.depth],[g.width,g.depth,6*g.layers]);
    const probe=(x,y,z,face)=>{
      const cell=(((y-g.y)/g.step+face*g.layers)*g.depth+(z-g.z)/g.step)*g.width+(x-g.x)/g.step;
      return tex.image.data.subarray(cell*4,cell*4+4);
    };
    const sky=probe(256,22,-32,2),grass=probe(256,22,-32,3),stone=probe(236,4,-36,5);
    assert.ok(sky[3]>245 && grass[3]===0 && grass[1]>grass[0]);
    assert.ok(stone[0]>stone[2]+8 && stone[3]<60);
    tex.dispose();
  }
  mock.mockImplementationOnce(async()=>new Response(new Uint8Array(8)));
  await assert.rejects(loadJubelLight(),/Incomplete/);
});

test('the local daylight field loads once near Tisch and retries a failed download', async ()=>{
  let now=0,requests=0;
  const texture={},park={x:220,z:-38};
  const stream=streamJubelDaylight(async()=>{
    if(++requests===1)throw new Error('offline');
    return texture;
  },()=>now);
  stream.update({x:-150,z:-40});assert.equal(requests,0);
  stream.update(park);stream.update(park);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(stream.ready.value,0);stream.update(park);assert.equal(requests,1);
  now=31000;stream.update(park);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(stream.map.value,texture);assert.equal(stream.ready.value,1);
  stream.update(park);assert.equal(requests,2);
});
