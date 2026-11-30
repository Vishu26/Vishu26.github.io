import assert from "node:assert/strict";
import test from "node:test";
import { chaseView, overheadHeight } from "../src/chase-camera.js";
import { approachSpeed, crouchDrop, followAngle, jumpMotion, travelPace } from "../src/motion.js";

test("camera follows a turn across north by the shortest arc at any frame rate", () => {
  const rad=degrees=>degrees*Math.PI/180, start=rad(165), target=rad(-165);
  const afterFrame=followAngle(start,target,4.4,1/60);
  assert.ok(afterFrame>start && afterFrame<rad(195));
  for(const fps of [20,60,120]) {
    let view=start;
    for(let i=0;i<fps;i++) view=followAngle(view,target,4.4,1/fps);
    assert.ok(Math.abs(rad(195)-view)<rad(.5));
    assert.ok(Math.abs(view-followAngle(start,target,4.4,1))<1e-10);
  }
});

const terrain={walkHeight:()=>0,overhead:()=>Infinity,blocked:()=>false};
const player={x:0,y:0,z:0};
test("a wall immediately shortens the orbit and release extends it smoothly", () => {
  const open=chaseView(player,.6,.05,false,null,0,terrain);
  const wall={...terrain,blocked:(x,z)=>z>=1.05};
  const tight=chaseView(player,.6,.05,false,open.distance,.016,wall);
  assert.ok(tight.z<1.05 && tight.distance<open.distance);
  const releasing=chaseView(player,.6,.05,false,tight.distance,.016,terrain);
  assert.ok(releasing.distance>tight.distance && releasing.distance<open.distance);
});

test("the camera clears rising terrain and stays below a covered doorway", () => {
  const slope={...terrain,walkHeight:(x,z)=>Math.max(0,z*.87)};
  const a=chaseView(player,0,.1,false,null,0,slope);
  assert.ok(a.y>=slope.walkHeight(a.x,a.z)+.21);
  const overhead=overheadHeight({buildings:[{portals:[[[-1.75,.45],[1.75,.45]]]}]});
  const b=chaseView(player,0,-.8,false,null,0,{...terrain,overhead});
  assert.ok(b.y<=2.00 && b.distance<1);
});

test("crouching lowers the chase camera and its target together", () => {
  const original=chaseView(player,.72,.1,false,null,0,terrain);
  const lowered=chaseView(player,.72,.1,false,null,0,terrain,crouchDrop);
  for(const key of ["y","aimY"]) assert.ok(Math.abs(original[key]-lowered[key]-crouchDrop)<1e-9);
  for(const key of ["x","z","distance"]) assert.equal(lowered[key],original[key]);
});

test("Shift increases walking and cycling pace and crouched walking stays slow", () => {
  assert.equal(travelPace(false,false,0),1.8);
  assert.equal(travelPace(false,true,0),4.5);
  assert.equal(travelPace(true,false,0),9.2);
  assert.equal(travelPace(true,true,0),11.8);
  assert.equal(travelPace(false,true,1),.95);
  assert.ok(travelPace(false,false,.5)>.95 && travelPace(false,false,.5)<1.8);
});

test("walking and cycling jumps land on the current floor and cannot stack in midair", () => {
  for(const bike of [false,true]) {
    const jump=jumpMotion();jump.launch(bike);
    let height=1.5,peak=height;
    for(let i=0;i<160;i++) {
      if(i===32) {assert.equal(jump.phase,"air");const before=jump.velocity;jump.launch(bike);assert.equal(jump.velocity,before);}
      height=jump.step(height,1.5+(i>15?.12:0),Infinity,1/120);
      peak=Math.max(height,peak);
    }
    const launchFloor=bike?1.5:1.62;
    const expectedRise=bike?.29:.56;
    assert.ok(Math.abs(peak-launchFloor-expectedRise)<.01);
    assert.equal(height,1.62);
    assert.equal(jump.phase,"ground");
  }
});

test("the feet stay down during windup and landing recovery at different frame rates", () => {
  for(const fps of [24,60,144]) {
    const jump=jumpMotion();
    jump.launch(false);
    let y=0,peak=0,time=0;
    const transitions=[];
    for(let i=0;i<fps*1.2;i++) {
      const phase=jump.phase;
      y=jump.step(y,0,Infinity,1/fps);
      time+=1/fps;
      if(jump.phase!==phase)transitions.push([jump.phase,time]);
      if(jump.phase==="load" || jump.phase==="land")assert.equal(y,0);
      peak=Math.max(peak,y);
    }
    assert.deepEqual(transitions.map(([phase])=>phase),["air","land","ground"]);
    assert.ok(Math.abs(transitions[0][1]-.14)<=1/fps);
    assert.ok(Math.abs(transitions[1][1]-.774)<=1/fps);
    assert.ok(transitions[2][1]-transitions[1][1]>=.24-1e-8);
    assert.ok(Math.abs(peak-.5626)<.005);
  }
});

test("walking builds speed and brakes without overshooting the requested pace", () => {
  const walk=travelPace(false,false,0);
  for(const fps of [24,60,144]) {
    let speed=0;
    assert.ok(approachSpeed(0,walk,1/fps)>0 && approachSpeed(0,walk,1/fps)<walk);
    for(let i=0;i<fps/2;i++)speed=approachSpeed(speed,walk,1/fps);
    assert.equal(speed,walk);
    for(let i=0;i<fps/4;i++)speed=approachSpeed(speed,0,1/fps);
    assert.equal(speed,0);
    assert.ok(approachSpeed(-walk,walk,1/fps)<0);
  }
});
test("low headroom ends the ascent, and teleport resets a jump", () => {
  const jump=jumpMotion();jump.launch(false);
  let height=0;
  for(let i=0;i<90;i++){height=jump.step(height,0,.28,1/90);assert.ok(height<=.28);}
  assert.ok(jump.grounded);
  jump.launch(false);jump.reset();
  assert.equal(jump.step(0,4,Infinity,0),4);
});
