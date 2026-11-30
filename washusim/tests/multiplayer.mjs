import assert from "node:assert/strict";
import test from "node:test";
import {Bone, BufferGeometry, Group, MeshBasicMaterial, Skeleton, SkinnedMesh} from "../vendor/three.module.min.js";
import {cloneStudentModel} from "../src/student.js";
import {joinCampus, readPose, username} from "../src/multiplayer.js";
import {nameplate} from "../src/online-students.js";

const standing = {
  name:"Rowan", student:"female", x:133, y:4, z:4.2, facing:1.28,
  speed:0, turn:0, deck:null, bike:false, phase:"ground", progress:0, crouch:0,
};

test("public names and poses are bounded before reaching a student model", () => {
  assert.equal(username("  Rene\u0301e\u202e   青  "), "Renée 青");
  assert.equal(Array.from(username("🦊".repeat(24))).length,20);
  assert.deepEqual(readPose({...standing, name:"  Rowan ", unused:17}), standing);
  for (const bad of [{y:NaN}, {x:Infinity}, {turn:9}, {name:{}}, {student:"__proto__"}, {phase:"other"}, {deck:3}]) {
    assert.equal(readPose({...standing,...bad}),null);
  }
});

test("each student animates independent bones while sharing geometry and materials", () => {
  const scene = new Group(), head = new Bone();
  const skin = new SkinnedMesh(new BufferGeometry(),new MeshBasicMaterial());
  scene.add(skin,head);
  skin.bind(new Skeleton([head]));
  const a=cloneStudentModel({scene}).scene, b=cloneStudentModel({scene}).scene;
  assert.equal(a.children[0].skeleton.bones[0],a.children[1]);
  a.children[1].position.y=1;
  assert.equal(b.children[1].position.y,0);
  assert.equal(head.position.y,0);
  assert.equal(a.children[0].geometry,skin.geometry);
  assert.equal(b.children[0].material,skin.material);
});

test("an LCD nameplate fits the full username after the canvas resets its font", t => {
  const ctx = {
    font:"10px sans-serif", measureText(text){return {width:text.length*(this.font.includes("39px")?24:6)};},
    createLinearGradient:()=>({addColorStop(){}}), beginPath(){}, roundRect(){}, fill(){}, stroke(){},
    save(){}, clip(){}, fillRect(){}, restore(){}, fillText(){},
  };
  const canvas = {getContext:()=>ctx};
  for (const prop of ["width","height"]) {
    let size=0;
    Object.defineProperty(canvas,prop,{get:()=>size,set:n=>{size=n;ctx.font="10px sans-serif";}});
  }
  globalThis.document={createElement:()=>canvas};
  t.after(()=>delete globalThis.document);
  const root=new Group(), head=new Bone(), name="ABCDEFGHIJKLMNOPQRST";
  root.add(head);
  const label=nameplate({root,head},name);
  assert.ok(canvas.width>=ctx.measureText(name).width+40);
  assert.equal(root.getObjectByName("Username").userData.username,name);
  label.dispose();
  assert.equal(root.getObjectByName("Username"),undefined);
});

test("stationary players announce on join and leave without stale peers or callbacks", async () => {
  const events={}, sent=[], received=[], gone=[], statuses=[];
  let leaves=0;
  const action={
    onReceive:fn=>{events.accept=fn;}, onMessage:fn=>{events.pose=fn;},
    async send(value){sent.push(value);},
  };
  const room={
    makeAction:()=>action, ready:Promise.resolve(),
    onPeerJoin:fn=>{events.join=fn;}, onPeerLeave:fn=>{events.left=fn;}, onError:()=>{},
    async leave(){leaves++;},
  };
  const transport={joinRoom:()=>room,getRelaySockets:()=>({relay:{readyState:1}})};
  const close=joinCampus({
    getPose:()=>standing, onPose:(id,p)=>received.push([id,p]), onLeave:id=>gone.push(id), onStatus:s=>statuses.push(s),
  },async()=>transport);
  try {
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(events.accept({byteLength:10000}),false);
    events.join({peerId:"one"});
    await Promise.resolve();
    events.join({peerId:"two"});
    assert.deepEqual(sent,[standing,standing]);
    events.pose(standing,{peerId:"stranger"});
    events.pose({...standing,z:NaN},{peerId:"one"});
    events.pose(standing,{peerId:"one"});
    events.pose(standing,{peerId:"two"});
    assert.deepEqual(received.map(([id])=>id),["one","two"]);
    assert.equal(statuses.at(-1),"3 online");
    events.left({peerId:"one"});
    assert.deepEqual(gone,["one"]);
    assert.equal(statuses.at(-1),"2 online");
  } finally { close(); }
  close();
  events.pose(standing,{peerId:"two"});
  assert.equal(received.length,2);
  assert.deepEqual(gone,["one","two"]);
  assert.equal(leaves,1);
});
