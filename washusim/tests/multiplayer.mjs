import assert from "node:assert/strict";
import test from "node:test";
import {Bone, BufferGeometry, Group, MeshBasicMaterial, PerspectiveCamera, Skeleton, SkinnedMesh, Vector3} from "../vendor/three.module.min.js";
import {cloneStudentModel} from "../src/student.js";
import {joinCampus, readPose, username} from "../src/multiplayer.js";
import {nameplate} from "../src/online-students.js";
import {openCampusRelay} from "../src/campus-relay.js";
import {campusTab} from "../src/campus-tab.js";
import {remoteMotion} from "../src/remote-motion.js";

const standing = {
  name:"Rowan", student:"female", x:133, y:4, z:4.2, facing:1.28,
  speed:0, turn:0, deck:null, bike:false, phase:"ground", progress:0, crouch:0,
};

test("simultaneous tabs reserve one campus and a waiting tab can retry after release", async () => {
  let held = false;
  const locks = {async request(name, options, run) {
    assert.equal(options.ifAvailable,true);
    if (held) return run(null);
    held = true;
    try { await run({name}); } finally { held = false; }
  }};
  const tabs = Array.from({length:8}, () => campusTab(locks));
  const results = await Promise.all(tabs.map(t => t.acquire()));
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(results[0].online,true);
  assert.equal(await tabs[0].acquire(),results[0]);
  tabs[1].release();
  assert.equal(await tabs[1].acquire(),null);
  tabs[0].release();
  await Promise.resolve();
  assert.equal((await tabs[1].acquire()).online,true);
  assert.equal(await tabs[0].acquire(),null);
  tabs[1].release();
  assert.equal((await campusTab(null).acquire()).online,false);
  assert.equal((await campusTab({request:async()=>{throw Error("denied");}}).acquire()).online,false);
});

test("remote walking and cycling advance every frame between irregular packets, settle on stop and snap after map travel", () => {
  for (const speed of [1.8, 9.2, -1.2]) {
    const motion=remoteMotion(), pose={...standing,x:0,y:0,z:0,facing:0,speed};
    const arrivals=[0, .29, .61, .87];
    let next=0, previous=0;
    for (let frame=0; frame<=60; frame++) {
      const t=frame/60;
      if (next<arrivals.length && t>=arrivals[next]) {
        motion.receive({...pose,z:-speed*t},t);
        next++;
      }
      const z=motion.sample(t).z;
      if (frame) assert.ok(Math.abs((z-previous) + speed/60)<1e-7);
      previous=z;
    }
    motion.receive({...pose,z:-speed,speed:0},1);
    assert.equal(motion.sample(1.3).z,-speed);
    motion.receive({...pose,z:120},2);
    assert.equal(motion.sample(2).z,120);
    assert.equal(motion.sample(5).z,motion.sample(3).z);
    assert.equal(Math.abs(motion.sample(5).speed),0);
  }
  const turn=remoteMotion();
  turn.receive({...standing,x:0,z:0,facing:0,speed:2,turn:1},0);
  assert.ok(Math.abs(turn.sample(.3).x - 2*(Math.cos(.3)-1)) < 1e-7);
  assert.ok(Math.abs(turn.sample(.3).z + 2*Math.sin(.3)) < 1e-7);
  const crowded=remoteMotion();
  const moving={...standing,z:0,speed:2,facing:0};
  for (const t of [0,.6,1.2]) crowded.receive({...moving,z:-2*t},t);
  assert.ok(Math.abs(crowded.sample(1.78).z + 3.56)<.001);
  const oneRelay = remoteMotion();
  for (const t of [0,1.5,3,4.5]) oneRelay.receive({...moving,z:-9*t,speed:9},t);
  assert.ok(Math.abs(oneRelay.sample(5.95).z + 9*5.95)<.001);
});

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

test("translucent username text fits the canvas and stays small on the screen-right side of the head", t => {
  const drawn = [];
  const ctx = {
    font:"10px sans-serif", measureText(text){return {width:text.length*Number(this.font.match(/(\d+)px/)[1])*.6};},
    strokeText(){}, fillText(text){drawn.push(text);},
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
  root.rotation.y=.7;
  head.position.y=1.6;
  const label=nameplate({root,head},name);
  const sprite=root.getObjectByName("Username");
  assert.deepEqual(drawn,[name]);
  assert.ok(!ctx.font.startsWith("10px") && canvas.width>ctx.measureText(name).width);
  assert.ok(sprite.material.opacity>0 && sprite.material.opacity<1);
  assert.equal(sprite.center.x,0);
  const camera=new PerspectiveCamera(57,1,.12,200);
  for (const [x,z] of [[0,2],[4,0],[0,-30]]) {
    camera.position.set(x,1.6,z);
    camera.lookAt(0,1.6,0);
    camera.updateMatrixWorld();
    label.follow(camera,800);
    const anchor=sprite.getWorldPosition(new Vector3()).project(camera);
    const face=head.getWorldPosition(new Vector3()).project(camera);
    assert.ok(anchor.x>face.x);
    const depth=Math.hypot(x,z);
    const pixels=sprite.scale.y*400*camera.projectionMatrix.elements[5]/depth;
    assert.ok(pixels>0 && pixels<=18.001);
  }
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
    assert.deepEqual(sent,[{...standing,chat:1},{...standing,chat:1}]);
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

test("a peer that disappears without a leave event expires and can reconnect", async t => {
  t.mock.timers.enable({apis:["setInterval","Date"],now:1700000000000});
  const events={}, statuses=[], removed=[];
  const room={
    makeAction:()=>({onReceive(){},onMessage:fn=>{events.pose=fn;},send:async()=>{}}),
    onPeerJoin:fn=>{events.join=fn;}, onPeerLeave(){}, onError(){}, leave:async()=>{},
    ready:Promise.resolve(),
  };
  const close=joinCampus({getPose:()=>standing,onPose(){},onLeave:id=>removed.push(id),onStatus:s=>statuses.push(s)},
    async()=>({joinRoom:()=>room,getRelaySockets:()=>({relay:{readyState:1}})}));
  t.after(close);
  await new Promise(resolve=>setImmediate(resolve));
  events.join({peerId:"guest"});
  const send=pose=>events.pose(pose,{peerId:"guest"});
  send(standing);
  t.mock.timers.tick(9000);
  send(standing);
  t.mock.timers.tick(9000);
  assert.equal(statuses.at(-1),"2 online");
  send({...standing,x:NaN});
  t.mock.timers.tick(3100);
  assert.equal(statuses.at(-1),"1 online");
  assert.deepEqual(removed,["guest"]);
  send(standing);
  assert.equal(statuses.at(-1),"2 online");
});

test("signed heartbeats preserve the same avatar during a transport handoff and keep stale poses out of chat", async t => {
  t.mock.timers.enable({apis:["setInterval","Date"],now:1700000000000});
  const frames=[], sockets=[], handlers={}, actions={}, statuses=[], poses=[], removed=[];
  function endpoint() {
    const socket=new EventTarget();
    socket.readyState=1;
    socket.bufferedAmount=0;
    let listening;
    socket.listening=new Promise(resolve=>{listening=resolve;});
    socket.send=packet=>{
      const [op,value]=JSON.parse(packet);
      if (op==="REQ") { socket.subscription=value; listening(); }
      if (op==="EVENT") for (const other of sockets) {
        if (other!==socket && other.subscription) frames.push([other,JSON.stringify(["EVENT",other.subscription,value])]);
      }
    };
    sockets.push(socket);
    return socket;
  }
  function advance(ms) {
    for (let elapsed=0; elapsed<ms; elapsed+=300) {
      t.mock.timers.tick(300);
      for (const [socket,data] of frames.splice(0)) socket.dispatchEvent(new MessageEvent("message",{data}));
    }
  }
  const local=endpoint(), remote=endpoint();
  const room={
    makeAction:name=>({onReceive(){},onMessage:fn=>{actions[name]=fn;},send:async()=>{}}),
    onPeerJoin:fn=>{handlers.join=fn;}, onPeerLeave:fn=>{handlers.leave=fn;}, onError(){},
    ready:Promise.resolve(), getSelf:async()=>({roomId:"handoff",peerId:"self"}), leave:async()=>{},
  };
  const close=joinCampus({
    getPose:()=>standing, onStatus:s=>statuses.push(s), onPose:id=>poses.push(id), onLeave:id=>removed.push(id),
  },async()=>({joinRoom:()=>room,getRelaySockets:()=>({local})}));
  t.after(close);
  await local.listening;
  const other=await openCampusRelay({
    namespace:`washusim/${new URL("../",import.meta.url).href}/handoff/poses-v1`, selfId:"student",
    getSockets:()=>({remote}), getPose:()=>({...standing,x:null}), isDirect:()=>false, onPose(){}, onLeave(){},
  });
  t.after(()=>other.close());
  advance(12000);
  assert.equal(statuses.at(-1),"1 online");
  assert.deepEqual(poses,[]);
  handlers.join({peerId:"student"});
  const pose={...standing,chat:1};
  actions.student(pose,{peerId:"student"});
  actions.student({...pose,proof:other.proof},{peerId:"student"});
  assert.deepEqual(poses,["student","student"]);
  handlers.leave({peerId:"student"});
  advance(36000);
  assert.equal(await close.sendChat("Still nearby?"),"alone");
  assert.deepEqual(statuses.slice(statuses.indexOf("2 online")),["2 online"]);
  assert.deepEqual(removed,[]);
  other.close();
  advance(300);
  assert.deepEqual(removed,["student"]);
  assert.equal(statuses.at(-1),"1 online");
});

test("chat targets nearby active players on the same level and rechecks range on receipt", async t => {
  t.mock.timers.enable({apis:["setInterval","Date"],now:1700000000000});
  const handlers = {}, actions = {}, received = [], sent = [];
  const room = {
    makeAction(name) {
      return actions[name] = {
        onReceive(fn){ this.accept = fn; }, onMessage(fn){ this.receive = fn; },
        async send(msg,opts){ if (name === "nearby-chat") sent.push({msg,target:opts.target}); },
      };
    },
    onPeerJoin(fn){handlers.join=fn;}, onPeerLeave(fn){handlers.leave=fn;},
    onError(){}, leave:async()=>{}, ready:Promise.resolve(),
  };
  const me = {...standing, x:0,y:0,z:0};
  const link = joinCampus({
    getPose:()=>me, onPose(){}, onLeave(){}, onStatus(){}, onChat:(...args)=>received.push(args),
  },async()=>({joinRoom:()=>room,getRelaySockets:()=>({})}));
  t.after(link);
  await new Promise(resolve=>setImmediate(resolve));
  for (const [peerId, pose] of Object.entries({
    near:{x:25}, far:{x:25.01}, above:{y:35}, garage:{deck:0}, old:{chat:0},
  })) {
    handlers.join({peerId});
    actions.student.receive({...me,chat:1,name:peerId,...pose},{peerId});
  }
  const chat = actions["nearby-chat"];
  assert.equal(chat.accept({byteLength:3500}),false);
  assert.equal(await link.sendChat(" \nHi  <everyone> "),"sent");
  assert.deepEqual(sent.map(s=>s.target),["near"]);
  assert.equal(sent[0].msg.text,"Hi <everyone>");
  assert.equal(await link.sendChat("again"),"wait");
  const msg = {id:1,x:25,y:0,z:0,deck:null,text:"Near!"};
  chat.receive(msg,{peerId:"far"});
  chat.receive(msg,{peerId:"garage"});
  chat.receive({...msg,x:30},{peerId:"near"});
  chat.receive({...msg,deck:1},{peerId:"near"});
  chat.receive({...msg,text:"x".repeat(161)},{peerId:"near"});
  assert.deepEqual(received,[]);
  chat.receive(msg,{peerId:"near"}); chat.receive(msg,{peerId:"near"});
  assert.deepEqual(received,[["near","Near!"]]);
  me.x = -100;
  t.mock.timers.tick(1000);
  chat.receive({...msg,id:2},{peerId:"near"});
  assert.equal(await link.sendChat("Anyone here?"),"alone");
  me.x = 0;
  t.mock.timers.tick(7000);
  chat.receive({...msg,id:3},{peerId:"near"});
  assert.equal(await link.sendChat("Gone?"),"alone");
  assert.equal(received.length,1);
  assert.equal(sent.length,1);
  link();
  assert.equal(await link.sendChat("After leaving"),"offline");
});

test("isolated sessions exchange encrypted poses over relays, prefer a direct link, and remove departed avatars", async t => {
  t.mock.timers.enable({apis:["setInterval","Date"],now:1700000000000});
  const clients=[], events=[], frames=[];
  function connect(selfId, name) {
    const socket = new EventTarget();
    socket.readyState=1;
    socket.bufferedAmount=0;
    const state={socket, received:[], chats:[], left:[], direct:false, pose:{...standing,name}};
    clients.push(state);
    socket.send = packet => {
      const [op,value]=JSON.parse(packet);
      if (op==="REQ") state.subscription=value;
      if (op==="EVENT") {
        events.push(value);
        for (const client of clients) if (client.subscription && client.socket.readyState===1) {
          frames.push([client,JSON.stringify(["EVENT",client.subscription,value])]);
        }
      }
    };
    state.open=openCampusRelay({
      namespace:"campus relay test", selfId, getSockets:()=>({relay:socket}), getPose:()=>state.pose,
      isDirect:()=>state.direct, onPose:(key,p)=>state.received.push([key,p]), onLeave:k=>state.left.push(k),
      onChat:(key,msg)=>state.chats.push([key,msg]),
    });
    return state;
  }
  function advance(ms) {
    for (let elapsed=0; elapsed<ms; elapsed+=600) {
      t.mock.timers.tick(600);
      for (const [client,data] of frames.splice(0)) client.socket.dispatchEvent(new MessageEvent("message",{data}));
    }
  }
  const regular=connect("rtc-a","Rowan"), privateTab=connect("rtc-b","Sage");
  const [a,b]=await Promise.all([regular.open,privateTab.open]);
  t.after(()=>{a.close();b.close();});
  advance(10800);
  assert.equal(regular.received.at(-1)?.[1].name,"Sage");
  assert.equal(privateTab.received.at(-1)?.[1].name,"Rowan");
  assert.equal(a.identify("rtc-b",b.proof),regular.received.at(-1)[0]);
  assert.equal(a.identify("wrong-endpoint",b.proof),null);
  assert.ok(events.every(e => !/Rowan|Sage|"facing"/.test(e.content)));
  const away = connect("rtc-c","Away"), c = await away.open;
  t.after(()=>c.close());
  advance(7200);
  const msg = {id:1,text:"Meet by Brookings",x:133,y:4,z:4.2,deck:null};
  assert.equal(a.sendChat([b.proof[0]],msg),true);
  const frame = events.at(-1);
  assert.deepEqual(Object.keys(JSON.parse(frame.content)[2]),[b.proof[0]]);
  assert.ok(!frame.content.includes(msg.text));
  advance(600);
  assert.deepEqual(privateTab.chats,[[a.proof[0],msg]]);
  assert.deepEqual(away.chats,[]);
  privateTab.socket.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(["EVENT",privateTab.subscription,frame])}));
  assert.equal(privateTab.chats.length,1);
  c.close();
  advance(600);
  const relayed=regular.received.length;
  regular.direct=privateTab.direct=true;
  privateTab.pose.x+=4;
  advance(6000);
  assert.equal(regular.received.length,relayed);
  // A can no longer hear B on WebRTC. B can still hear A and must switch its outbound path.
  regular.direct=false;
  advance(6600);
  assert.equal(regular.received.at(-1)[1].x,privateTab.pose.x);
  assert.equal(b.needsFallback(a.proof[0]),true);
  assert.equal(a.needsFallback(b.proof[0]),false);
  privateTab.direct=false;
  const start=events.length;
  for (let i=0; i<300; i++) { privateTab.pose.x+=.1; advance(600); }
  const times=events.slice(start).filter(e=>e.pubkey===b.proof[0]).map(e=>e.created_at);
  assert.ok(times.length>90);
  for (const time of times) assert.ok(times.filter(s=>s>=time&&s<time+60).length<60);
  // A write rejection must leave this socket subscribed to B's updates during the cooldown.
  const lastWrite=events.findLast(e=>e.pubkey===a.proof[0]);
  regular.socket.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(["OK",lastWrite.id,false,"rate-limited: too many events"])}));
  const writes=events.filter(e=>e.pubkey===a.proof[0]).length;
  privateTab.pose.x+=2;
  advance(7200);
  assert.equal(regular.received.at(-1)[1].x,privateTab.pose.x);
  assert.equal(events.filter(e=>e.pubkey===a.proof[0]).length,writes);
  const oldPose=events.findLast(e=>e.pubkey===b.proof[0] && e.content.includes('"poses"'));
  b.close();
  advance(600);
  assert.deepEqual(regular.left,[c.proof[0],b.proof[0]]);
  const count=regular.received.length;
  regular.socket.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(["EVENT",regular.subscription,oldPose])}));
  assert.equal(regular.received.length,count);
});
