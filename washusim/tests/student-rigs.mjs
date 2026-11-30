import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AnimationClip, AnimationMixer, Bone, Group, QuaternionKeyframeTrack, VectorKeyframeTrack, Vector3 } from "../vendor/three.module.min.js";
import { createStudent } from "../src/student.js";
import { crouchDrop } from "../src/motion.js";

// Read the shipped animation tracks without loading WebGL or decoding skin textures.
async function readRig(name) {
  const bytes=await readFile(new URL(`../assets/students/${name}.glb`,import.meta.url));
  const end=20+bytes.readUInt32LE(12), doc=JSON.parse(bytes.toString("utf8",20,end));
  const root=new Group(), bones=doc.nodes.map(n=>{
    const b=new Bone();
    b.name=n.name;
    if(n.translation)b.position.fromArray(n.translation);
    if(n.rotation)b.quaternion.fromArray(n.rotation);
    return b;
  });
  doc.nodes.forEach((n,i)=>n.children?.forEach(child=>bones[i].add(bones[child])));
  for(const i of doc.scenes[doc.scene].nodes)root.add(bones[i]);
  function floats(index) {
    const acc=doc.accessors[index], view=doc.bufferViews[acc.bufferView];
    assert.equal(acc.componentType,5126);
    return new Float32Array(bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset??0)+(acc.byteOffset??0),
      acc.count*({SCALAR:1,VEC3:3,VEC4:4}[acc.type]));
  }
  const mixer=new AnimationMixer(root);
  const animations=doc.animations.map(source=>{
    const tracks=source.channels.map(({target,sampler})=>{
      const {input,output}=source.samplers[sampler], rotation=target.path==="rotation";
      const Track=rotation?QuaternionKeyframeTrack:VectorKeyframeTrack;
      return new Track(`${bones[target.node].name}.${rotation?"quaternion":"position"}`,floats(input),floats(output));
    });
    return new AnimationClip(source.name,-1,tracks);
  });
  function pose(name,t) {
    const clip=animations.find(a=>a.name===name);
    const action=mixer.clipAction(clip);
    action.play();action.paused=true;action.time=t*clip.duration;mixer.update(0);
    const points=["Rig","RigLFoot","RigRFoot"].map(n=>root.getObjectByName(n).getWorldPosition(new Vector3()));
    action.stop();mixer.uncacheClip(clip);
    return points;
  }
  return {doc,pose,scene:root,animations,parser:{json:doc}};
}

test("each shoe stays on its own pedal while cycling, reversing, stopping, turning and switching riders",async t=>{
  const context={createRadialGradient:()=>({addColorStop(){}}),fillRect(){}};
  globalThis.document={createElement:()=>({getContext:()=>context})};
  t.after(()=>delete globalThis.document);
  const sources={male:await readRig("male"),female:await readRig("female")};
  const rider=createStudent(new Group(),sources);
  const floor=(x,z)=>9+.10*(x+563.4)-.14*(z-288.54);
  for(const name of ["male","female","male"]){
    rider.select(name);
    rider.position(-563.4,floor(-563.4,288.54),288.54,.34,false,floor,0);
    assert.equal(rider.root.rotation.x,0);
    rider.pose(0,0,false,0,undefined,()=>0);
    for(let i=0;i<150;i++){
      const x=-563.4+i*.02,z=288.54+i*.015;
      rider.position(x,floor(x,z),z,.34+i*.021,true,floor,i===0?0:1/30);
      const speed=i<60?4:i<95?0:-3;
      rider.pose(1/30,speed,true);
      const up=new Vector3(0,1,0).applyQuaternion(rider.root.quaternion);
      for(const wheel of ["Front wheel","Rear wheel"]){
        const hub=rider.root.getObjectByName(wheel).getWorldPosition(new Vector3());
        const contact=hub.addScaledVector(up,-.335);
        assert.ok(Math.abs(contact.y-floor(contact.x,contact.z))<.006,"tire lost contact with grade");
      }
      for(const [side,label] of [["L","Left"],["R","Right"]]){
        const bone=part=>sources[name].scene.getObjectByName("Rig"+side+part).getWorldPosition(new Vector3());
        const pedal=rider.root.getObjectByName(label+" pedal");
        const toe=pedal.worldToLocal(bone("Toe0"));
        assert.ok(toe.length()<.006,`${name} ${side} forefoot offset ${toe.toArray()} on frame ${i}`);
        const pivot=pedal.getWorldPosition(new Vector3());
        const normal=pedal.localToWorld(new Vector3(0,1,0)).sub(pivot);
        assert.ok(normal.dot(up)>.995, "pedal platform turned over under the shoe");
        const knee=rider.root.worldToLocal(bone("Calf")),hip=rider.root.worldToLocal(bone("Thigh"));
        assert.ok(knee.z<hip.z-.09,"knee folded backward");
      }
      if(i===60||i===94){
        const pedal=rider.root.getObjectByName("Left pedal");
        const pos=rider.root.worldToLocal(pedal.getWorldPosition(new Vector3()));
        if(i===60)pedal.userData.stop=pos;
        else assert.ok(pos.distanceTo(pedal.userData.stop)<1e-8,"stationary cranks drifted");
      }
    }
  }
});

test("both students lower their head and bend their knees while their feet stay planted",async t=>{
  const context={createRadialGradient:()=>({addColorStop(){}}),fillRect(){}};
  globalThis.document={createElement:()=>({getContext:()=>context})};
  t.after(()=>delete globalThis.document);
  const sources={male:await readRig("male"),female:await readRig("female")};
  const student=createStudent(new Group(),sources);
  const floor=()=>3;
  for(const [name,source] of Object.entries(sources)){
    student.select(name);
    student.position(7,3,-15,.7,false,floor,0);
    const bone=part=>source.scene.getObjectByName("Rig"+part).getWorldPosition(new Vector3());
    const pose=amount=>student.pose(0,0,false,0,undefined,floor,amount);
    pose(0);
    const hips=bone("Pelvis"),head=bone("Head"),feet=[bone("LToe0"),bone("RToe0")];
    for(const amount of [.25,.75,1,.5,0]){
      pose(amount);
      assert.ok(Math.abs(hips.y-bone("Pelvis").y-crouchDrop*amount)<.002);
      assert.ok(head.y-bone("Head").y>=crouchDrop*amount-.002);
      for(const [i,side] of ["L","R"].entries()){
        assert.ok(bone(side+"Toe0").distanceTo(feet[i])<.006,`${name} ${side} foot moved`);
        if(amount===1){
          const knee=student.root.worldToLocal(bone(side+"Calf"));
          const hip=student.root.worldToLocal(bone(side+"Thigh"));
          assert.ok(knee.z<hip.z-.15);
        }
      }
    }
    assert.ok(head.distanceTo(bone("Head"))<.002);
  }
});

for(const student of ["male","female"]) {
  test(`${student} keeps both feet planted through the jump crouch and landing`,async()=>{
    const {doc,pose}=await readRig(student);
    for(const motion of ["Takeoff","Land"]) {
      const [pelvis,left,right]=pose(motion,0);
      const crouch=pose(motion,.45);
      assert.ok(pelvis.y-crouch[0].y>.10);
      for(const t of [.2,.45,.7,.97]){
        const [,l,r]=pose(motion,t);
        assert.ok(l.distanceTo(left)<.008 && r.distanceTo(right)<.008);
      }
    }
    const [,start]=pose("Jump",0),[,apex]=pose("Jump",.5);
    assert.ok(apex.y-start.y>.12);
    const distance=label=>doc.animations.find(a=>a.name===label).extras.metersPerCycle;
    assert.ok(distance("Walk")>1 && distance("Walk")<1.65 && distance("Run")>distance("Walk"));
  });
}
