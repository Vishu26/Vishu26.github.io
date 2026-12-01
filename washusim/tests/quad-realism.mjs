import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {arborSpecimen, specimenShape} from '../src/arboretum.js';
import {initialPhotoName, streamQuadPhotos} from '../src/quad-detail.js';
import {ridgleyWing} from '../src/quad-stonework.js';

const campus = JSON.parse(readFileSync(new URL('../assets/campus.json', import.meta.url)));
test('photographed wall bays meet the sloped roof and leave the window openings clear', () => {
  const faces=[];
  const wall={quad:(_material,a,b,c,d,uv)=>faces.push({a,b,c,d,uv})};
  const roof=[{l:0,r:3,y:x=>7+x/6},{l:3,r:10,y:x=>7.5-(x-3)/10}];
  const openings=[{l:1,r:3.2,y:.8,t:6,photoBay:0},{l:6,r:8.3,y:1,t:5.9,photoBay:2}];
  ridgleyWing(wall,(u,y,d)=>[u,y,d],{},10,0,roof,openings);
  let area=0;
  for (const {a,b,c,d,uv} of faces) {
    assert.ok(a[0]<b[0] && d[1]>a[1] && c[1]>b[1]);
    assert.ok(uv.every((v,i)=>v>0 && v<(i%2?.5:1)));
    for (const o of openings) {
      const overlaps=b[0]>o.l && a[0]<o.r && a[1]<o.t && d[1]>o.y;
      assert.equal(overlaps,false);
    }
    area+=(b[0]-a[0])*(c[1]+d[1]-a[1]-b[1])/2;
  }
  const solid=roof.reduce((a,p)=>a+(p.r-p.l)*(p.y(p.l)+p.y(p.r))/2,0);
  const glass=openings.reduce((a,o)=>a+(o.r-o.l)*(o.t-o.y),0);
  assert.ok(Math.abs(area-(solid-glass))<1e-8);
});

test('the same seven inventory trees retain their crown dimensions across viewing distances', () => {
  const trees = campus.trees.map(([x,z]) => arborSpecimen(x,z)).filter(Boolean);
  assert.deepEqual(trees.map(tree => tree.species).sort(), ['basswood','basswood','basswood','basswood','oak','poplar','walnut']);
  const survey = {walnut:[28.5,.78,21.7,15.3], oak:[20.09,.724,12.4,16.0], poplar:[24.22,.65,15.38,15.8]};
  for (const tree of trees) {
    if (survey[tree.species]) assert.deepEqual([tree.height,tree.dbh,tree.eastWest,tree.northSouth],survey[tree.species]);
    let previousCount=0;
    for (const tier of [0,1,2]) {
      const {leaf,bark,winter} = specimenShape(tree,tier);
      leaf.computeBoundingBox();
      const {min,max}=leaf.boundingBox;
      assert.ok(Math.abs(max.y-tree.height)<.01);
      assert.ok(Math.abs(max.x-min.x-tree.eastWest)<.01);
      assert.ok(Math.abs(max.z-min.z-tree.northSouth)<.01);
      const diameter=[];
      const points=bark.attributes.position;
      for(let i=0;i<points.count;i++)if(Math.abs(points.getY(i)-1.37)<.012)diameter.push(points.getZ(i));
      assert.ok(Math.abs((Math.max(...diameter)-Math.min(...diameter))/tree.dbh-1)<.05);
      const count=leaf.index.count+bark.index.count;
      assert.ok(count>previousCount && winter.index.count>0);
      previousCount=count;
    }
  }
});

test('quad photographs load in range, retain their fallback on failure, and are reused after revisiting', async () => {
  const names=['ridgley-carvings','cupples-carvings','arboretum-foliage'];
  for(const name of names) assert.equal(initialPhotoName(name),`${name}-low`);
  assert.equal(initialPhotoName('bark-color'),'bark-color');
  const textures=Object.fromEntries(names.map(name=>[name,{image:'preview'}]));
  const requests=[];
  let time=0;
  const update=streamQuadPhotos(textures, url => new Promise((resolve,reject)=>requests.push({url,resolve,reject})), ()=>time);
  const far={x:-550,z:300},near={x:14,z:-66},east={x:132,z:4};
  update(far);
  assert.equal(requests.length,0);
  update(east);update(east);
  assert.deepEqual(requests.map(r=>r.url),['assets/materials/arboretum-foliage.webp']);
  requests[0].resolve('leaves');
  update(near);update(near);
  assert.equal(requests.length,3);
  requests[1].reject(new Error('interrupted'));
  requests[2].resolve('detail');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(textures['ridgley-carvings'].image,'preview');
  assert.equal(textures['cupples-carvings'].image,'detail');
  assert.equal(textures['arboretum-foliage'].image,'leaves');
  time=29999;update(near);
  time=30000;update(far);
  assert.equal(requests.length,3);
  update(near);
  assert.equal(requests[3].url,'assets/materials/ridgley-carvings.webp');
  requests[3].resolve('stone');
  await new Promise(resolve=>setImmediate(resolve));
  update(far);update(near);
  assert.equal(requests.length,4);
  assert.ok(names.every(name=>textures[name].needsUpdate));
});
