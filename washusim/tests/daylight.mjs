import assert from 'node:assert/strict';
import test from 'node:test';
import {daylight, skyHeight, skyWidth} from '../src/daylight.js';

function sun(degrees) {
  const a=degrees*Math.PI/180;
  return {altitude:degrees,direction:[Math.cos(a),Math.sin(a),0]};
}

test('long atmospheric paths warm the direct sun and brighten the sky toward the sun',()=>{
  const high=daylight(sun(50)), low=daylight(sun(4));
  assert.ok(low.direct[0]<high.direct[0]);
  assert.ok(low.direct[0]/low.direct[2]>4*high.direct[0]/high.direct[2]);
  const atHorizon=3*(skyWidth-1);
  assert.ok(low.data[0]>2*low.data[atHorizon]);
  assert.ok(low.ground[0]>0 && low.ground[0]<high.ground[0]);
});

test('overcast removes the direct beam and retains diffuse light on the ground and horizon',()=>{
  const overcast=daylight(sun(45),{cloud:1});
  assert.deepEqual(overcast.direct,[0,0,0]);
  assert.ok(overcast.ground.every(c=>c>.06));
  assert.ok(overcast.fogColor.every(c=>c>.15));
  assert.ok(daylight(sun(45),{cloud:1,mode:'snow'}).ground[0]>overcast.ground[0]*2);
});

test('twilight, the zenith, and an observer in thick fog all produce finite linear radiance',()=>{
  const night=daylight(sun(-25)), dusk=daylight(sun(-3));
  assert.deepEqual(night.direct,[0,0,0]);
  assert.ok(dusk.data[0]>night.data[0]);
  assert.ok(night.ground.every(c=>c>0 && c<.015));
  for(const altitude of [-90,-10,-.5,0,90]) {
    const {data,visibility}=daylight(sun(altitude),{mode:'fog',cloud:.8,visibility:0});
    assert.equal(data.length,skyWidth*skyHeight*3);
    assert.ok(data.every(v=>Number.isFinite(v) && v>=0));
    assert.equal(visibility,50);
  }
});
