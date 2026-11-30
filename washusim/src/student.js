import * as T from "../vendor/three.module.min.js";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { studentShadow } from "./student-shadow.js";
import { crouchDrop } from "./motion.js";

const TAU=Math.PI*2;
const frontAxle=-.55, rearAxle=.51, wheelbase=rearAxle-frontAxle;
const cloth=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.88,...extra});
function joint(parent,x=0,y=0,z=0){const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o;}
function solid(parent,g,m,x=0,y=0,z=0){const a=new T.Mesh(g,m);a.position.set(x,y,z);a.receiveShadow=true;parent.add(a);return a;}
function oval(p,m,x,y,z,rx,ry,rz){const o=solid(p,new T.SphereGeometry(1,18,12),m,x,y,z);o.scale.set(rx,ry,rz);return o;}
function tube(p,m,points,r){const pts=points.map(a=>new T.Vector3(...a));return solid(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts),Math.max(4,3*pts.length),r,6,false),m);}
function makeBike(root){
  const paint=cloth(0x97463a,{metalness:.45,roughness:.36});
  const bike=joint(root),wheels=[],rubber=cloth(0x292c2b),alloy=cloth(0xbcbfba,{metalness:.64,roughness:.34});
  for(const z of [frontAxle,rearAxle]){const wheel=joint(bike,0,.335,z);wheels.push(wheel);
    wheel.name=z===frontAxle?"Front wheel":"Rear wheel";
    for(const [r,t,mat] of [[.312,.022,rubber],[.284,.011,alloy]])solid(wheel,new T.TorusGeometry(r,t,7,42),mat).rotation.y=Math.PI/2;
    const pos=[];for(let i=0;i<18;i++){const a=i*TAU/18;pos.push((i%2?1:-1)*.026,0,0,0,Math.sin(a)*.28,Math.cos(a)*.28);}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));wheel.add(new T.LineSegments(g,new T.LineBasicMaterial({color:0x797c78})));}
  const downtube=[0,.345,.10],seat=[0,.81,.20],head=[0,.78,-.37];
  for(const points of [[downtube,seat],[head,downtube],[seat,head]])tube(bike,paint,points,.019);
  for(const side of [-1,1]){
    const rear=[side*.061,.335,.51];
    tube(bike,paint,[seat,rear],.012);tube(bike,paint,[downtube,rear],.013);
    tube(bike,paint,[head,[side*.059,.65,-.42],[side*.057,.335,-.55]],.014);
  }
  oval(bike,rubber,0,.835,.16,.093,.031,.14);const crank=joint(bike,0,.345,.1),pedals=[];
  for(const [parent,x,y,z,r] of [[crank,.071,0,0,.082],[bike,.071,.335,.51,.042]]){
    solid(parent,new T.TorusGeometry(r,.006,6,36),alloy,x,y,z).rotation.y=Math.PI/2;
    for(let i=0;i<5;i++){
      const a=i*TAU/5;
      tube(parent,alloy,[[x,y,z],[x,y+r*Math.cos(a),z+r*Math.sin(a)]],.006);
    }
  }
  for(const sign of [-1,1])tube(bike,rubber,[[.071,.345+sign*.082,.10],[.071,.335+sign*.042,.51]],.005);
  for(const side of [-1,1]){
    tube(crank,alloy,[[side*.05,0,0],[side*.095,-side*.149,0]],.013);
    // Each platform turns freely on a spindle at the end of its crank arm.
    const pedal=joint(crank,side*.12,-side*.149,0);
    pedal.name=side<0?"Left pedal":"Right pedal";
    solid(pedal,new T.BoxGeometry(.094,.022,.088),rubber,0,-.011,0);
    pedals.push(pedal);
  }
  function fitBars(model){
    const bars=joint(bike);
    // Fit the stem and grips to this rider's seated reach.
    const palms=["L","R"].map(side=>{
      const at=bone=>bike.worldToLocal(model.getObjectByName(`Rig${side}${bone}`).getWorldPosition(new T.Vector3()));
      const p=at("Hand").lerp(at("Finger2"),.80);p.y-=.023;
      return p;
    });
    const center=palms[0].clone().lerp(palms[1],.5);center.z-=.045;center.x=0;
    tube(bars,alloy,[head,[0,center.y-.06,-.435],center.toArray()],.018);
    for(let i=0;i<2;i++){
      const p=palms[i],dir=i?1:-1;
      tube(bars,alloy,[center.toArray(),[p.x*.56,p.y-.015,p.z-.020],p.toArray()],.012);
      tube(bars,rubber,[[p.x-dir*.059,p.y,p.z-.008],[p.x+dir*.065,p.y,p.z+.008]],.018);
    }
    return bars;
  }
  return {bike,wheels,crank,pedals,fitBars};
}

function groundShadow(scene) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(48,48,4,48,48,47);
  gradient.addColorStop(0,'rgba(32,25,19,.62)');
  gradient.addColorStop(.47,'rgba(32,25,19,.42)');
  gradient.addColorStop(1,'rgba(32,25,19,0)');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const material=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const mesh=new T.Mesh(new T.PlaneGeometry(.82,.63),material);
  mesh.rotation.x=-Math.PI/2;
  mesh.visible=false;
  scene.add(mesh);
  return mesh;
}

export async function loadStudentModels() {
  const loader=new GLTFLoader();
  const load=key=>loader.loadAsync(new URL(`../assets/students/${key}.glb`,import.meta.url).href);
  const [male,female]=await Promise.all([load('male'),load('female')]);
  return {male,female};
}

// Keep the loaded meshes and textures shared, but bind each skin to its own cloned bones.
export function cloneStudentModel(source) {
  const scene = source.scene.clone(true), copies = new Map();
  function pair(original, copy) {
    copies.set(original, copy);
    original.children.forEach((child, i) => pair(child, copy.children[i]));
  }
  pair(source.scene, scene);
  for (const [original, copy] of copies) {
    if (!original.isSkinnedMesh) continue;
    const skeleton = original.skeleton.clone();
    skeleton.bones = original.skeleton.bones.map(bone => copies.get(bone));
    copy.bind(skeleton, original.bindMatrix);
  }
  return {...source, scene};
}

// Place a shoe on a stair tread or its pedal without stretching the leg bones.
function fitLeg(model, side, rider) {
  const bones = ["Thigh","Calf","Foot"].map(part=>model.getObjectByName(`Rig${side}${part}`));
  const [hip,knee,ankle] = bones;
  const toe=model.getObjectByName(`Rig${side}Toe0`);
  const restToe=toe.quaternion.clone();
  const restFoot=rider.getWorldQuaternion(new T.Quaternion()).invert().multiply(ankle.getWorldQuaternion(new T.Quaternion()));
  const sole=rider.worldToLocal(toe.getWorldPosition(new T.Vector3()));
  sole.y=0; // Both shipped shoe meshes rest on the rig's y=0 plane.
  const ankleOffset=rider.worldToLocal(ankle.getWorldPosition(new T.Vector3())).sub(sole);
  const h = new T.Vector3(), k = new T.Vector3(), a = new T.Vector3();
  const target = new T.Vector3(), axis = new T.Vector3(), bend = new T.Vector3();
  const oldDirection = new T.Vector3(), newDirection = new T.Vector3();
  const rotation = new T.Quaternion(), parentRotation = new T.Quaternion(), inverseParent = new T.Quaternion(), footRotation = new T.Quaternion();
  bones.push(toe);
  const original = bones.map(()=>new T.Quaternion());
  let applied = false;
  function aim(bone, from, to) {
    rotation.setFromUnitVectors(from.normalize(),to.normalize());
    bone.parent.getWorldQuaternion(parentRotation);
    rotation.premultiply(inverseParent.copy(parentRotation).invert()).multiply(parentRotation);
    bone.quaternion.premultiply(rotation);
    bone.updateWorldMatrix(false,true);
  }
  function solve(pedal, crouched = false) {
    bones.forEach((b,i)=>original[i].copy(b.quaternion));
    applied = true;
    hip.getWorldPosition(h); knee.getWorldPosition(k);
    const thigh = h.distanceTo(k), shin = k.distanceTo(a);
    axis.subVectors(target,h);
    const reach = T.MathUtils.clamp(axis.length(),Math.abs(thigh-shin)+.001,thigh+shin-.001);
    axis.normalize();
    if(pedal || crouched) bend.set(side==="L"?-.05:.05,0,-1).applyQuaternion(rider.getWorldQuaternion(rotation));
    else bend.subVectors(k,h);
    bend.addScaledVector(axis,-bend.dot(axis));
    if (bend.lengthSq() < .00001) bend.set(0,0,1).applyQuaternion(model.getWorldQuaternion(rotation));
    bend.normalize();
    const along = (thigh*thigh-shin*shin+reach*reach)/(2*reach);
    const height = Math.sqrt(Math.max(0,thigh*thigh-along*along));
    newDirection.copy(axis).multiplyScalar(along).addScaledVector(bend,height);
    aim(hip,oldDirection.subVectors(k,h),newDirection);
    knee.getWorldPosition(k); ankle.getWorldPosition(a);
    aim(knee,oldDirection.subVectors(a,k),newDirection.subVectors(target,k));
    knee.getWorldQuaternion(parentRotation);
    ankle.quaternion.copy(parentRotation.invert()).multiply(footRotation);
    if(pedal)toe.quaternion.copy(restToe);
  }
  return {
    restore() {
      if (applied) bones.forEach((b,i)=>b.quaternion.copy(original[i]));
      applied = false;
    },
    place(floor, rootY, hipOffset) {
      ankle.getWorldPosition(a);
      target.copy(a).sub(hipOffset);
      const offset = floor ? T.MathUtils.clamp(floor(target.x,target.z) - rootY, -.20, .20) : 0;
      if (!hipOffset.lengthSq() && Math.abs(offset) < .006) return;
      target.y += offset;
      ankle.getWorldQuaternion(footRotation);
      solve(false, hipOffset.y < -.04);
    },
    onPedal(pedal) {
      pedal.localToWorld(target.copy(ankleOffset));
      pedal.getWorldQuaternion(footRotation).multiply(restFoot);
      ankle.getWorldPosition(a);
      solve(true);
    },
  };
}

export function createStudent(scene, sources, materials) {
  const root=joint(scene),ride=makeBike(root),shadow=groundShadow(scene),models={};
  root.rotation.order="YXZ";
  const tireShadow=shadow.material.clone(), tireFloors=[0,0];
  const contacts=[frontAxle,rearAxle].map(()=>{
    const patch=shadow.clone();patch.material=tireShadow;patch.scale.set(.20,.44,1);
    scene.add(patch);return patch;
  });
  const horizontal=shadow.quaternion.clone();
  const hipOffset=new T.Vector3(), leanAxis=new T.Vector3(), leanRotation=new T.Quaternion();
  let inGarage=false;
  const projection=materials && studentShadow(materials,sources);
  const surfaces=new Set();
  root.visible=false;
  ride.bike.visible=false;
  let selected=Object.keys(sources)[0],phase=0;
  for (const [name,{scene:model,animations}] of Object.entries(sources)) {
    model.rotation.y=Math.PI;
    root.add(model);
    model.visible=name===selected;
    model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      mesh.receiveShadow=true;
      surfaces.add(mesh.material);
      if (mesh.isSkinnedMesh) mesh.frustumCulled=false;
      // The hair cards already carry an alpha mask. Avoid coverage dithering on moving strands.
      if (mesh.material.alphaTest) mesh.material.alphaToCoverage=false;
    });
    const legs=["L","R"].map(side=>fitLeg(model,side,root));
    const mixer=new T.AnimationMixer(model);
    const actions=Object.fromEntries(animations.map(clip=>{
      const action=mixer.clipAction(clip);
      action.setEffectiveWeight(clip.name==='Idle'?1:0).play();
      return [clip.name,action];
    }));
    for(const name of ['Takeoff','Jump','Land','Cycle'])actions[name].paused=true;
    actions.Idle.setEffectiveWeight(0);actions.Cycle.setEffectiveWeight(1);mixer.update(0);
    const bars=ride.fitBars(model);bars.visible=model.visible;
    actions.Cycle.setEffectiveWeight(0);actions.Idle.setEffectiveWeight(1);mixer.update(0);
    const nativeSpeed = {};
    for (const label of ["Walk","Run"]) {
      const clip = animations.find(c=>c.name===label);
      const distance = sources[name].parser.json.animations.find(a=>a.name===label).extras.metersPerCycle;
      nativeSpeed[label] = distance/clip.duration;
    }
    // Both thighs attach to RigSpine. Lean the next spine joint so the legs stay independent.
    const spine=model.getObjectByName("RigSpine1");
    models[name]={model,mixer,actions,nativeSpeed,legs,bars,spine,head:model.getObjectByName("RigHead"),spineBeforeLean:spine.quaternion.clone()};
  }
  ride.bike.traverse(part=>{ if(part.isMesh)surfaces.add(part.material); });
  return {
    root,
    get head() { return models[selected].head; },
    dispose() {
      for (const {model,mixer} of Object.values(models)) {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
        model.traverse(part => part.skeleton?.dispose());
      }
      const finishes = new Set();
      ride.bike.traverse(part => {
        part.geometry?.dispose();
        if (part.material) finishes.add(part.material);
      });
      for (const material of finishes) material.dispose();
      shadow.geometry.dispose();
      shadow.material.map.dispose();
      shadow.material.dispose();
      tireShadow.dispose();
      for (const item of [root,shadow,...contacts]) item.removeFromParent();
    },
    position(x,height,z,facing,bike,floor,dt) {
      root.position.set(x,height,z);
      root.rotation.y=facing;
      if(!bike){root.rotation.x=0;return;}
      // Both tires follow the grade. Limit changes across a ledge or a stair nosing.
      const sn=Math.sin(facing),cs=Math.cos(facing);
      const front=tireFloors[0]=floor(x+frontAxle*sn,z+frontAxle*cs);
      const rear=tireFloors[1]=floor(x+rearAxle*sn,z+rearAxle*cs);
      const pitch=T.MathUtils.clamp(Math.atan2(front-rear,wheelbase),-.42,.42);
      root.rotation.x=dt?T.MathUtils.damp(root.rotation.x,pitch,24,dt):pitch;
      const center=front+(rear-front)*(-frontAxle/wheelbase);
      root.position.y+=T.MathUtils.clamp(center-floor(x,z),-.14,.14);
    },
    placeIn(layer,indoor){
      inGarage=indoor;
      layer.add(root,shadow,...contacts);
    },
    setConditions(solar,cloud,reflection) {
      projection?.sun(solar,cloud);
      for(const surface of surfaces) surface.envMapIntensity=reflection;
    },
    select(value) {
      selected=value==='female'?'female':'male';
      for(const [name,{model,bars}] of Object.entries(models))model.visible=bars.visible=name===selected;
    },
    shadow(floor,visible,bike,outdoors=true) {
      projection?.update(selected,root.position,visible&&!inGarage,outdoors);
      shadow.visible=visible && (bike || !projection || inGarage);
      const lift=Math.max(0,root.position.y-floor);
      tireShadow.opacity=.88*(1-T.MathUtils.smoothstep(lift,.025,.3));
      for(let i=0;i<contacts.length;i++){
        const patch=contacts[i];
        patch.visible=visible && bike && tireShadow.opacity>.002;
        if(!patch.visible)continue;
        const z=i===0?frontAxle:rearAxle;
        root.localToWorld(patch.position.set(0,.012,z));
        patch.position.y=tireFloors[i]+.014;
        patch.quaternion.copy(root.quaternion).multiply(horizontal);
      }
      if (!shadow.visible) return;
      shadow.position.set(root.position.x,floor+.035,root.position.z);
      shadow.rotation.z=root.rotation.y;
      shadow.scale.set(1+lift*.4,(bike?2.0:1)+lift*.4,1);
      shadow.material.opacity=.92/(1+1.6*lift);
    },
    pose(dt,speed,bike,turn=0,jump,floor,crouch=0) {
      const {model,mixer,actions,nativeSpeed,legs,spine,spineBeforeLean}=models[selected],pace=Math.abs(speed);
      const moving=T.MathUtils.smoothstep(pace,.015,.32),running=T.MathUtils.smoothstep(pace,2,3.05)*(1-crouch);
      const pivot = T.MathUtils.smoothstep(Math.abs(turn),.08,.9)*(1-moving);
      const turnName = turn>=0 ? "TurnLeft" : "TurnRight";
      const weights = bike ? {Cycle:1} : {Idle:1-moving-pivot,Walk:moving*(1-running),Run:moving*running,[turnName]:pivot};
      const stage = {load:"Takeoff",air:"Jump",land:"Land"}[jump?.phase];
      if (!bike && stage) {
        const amount = stage==="Land" ? 1-T.MathUtils.smoothstep(jump.progress,.62,1) : 1;
        for (const key of Object.keys(weights)) weights[key] *= 1-amount;
        weights[stage] = amount;
        actions[stage].time=T.MathUtils.clamp(jump.progress,0,.99999);
      }
      for(const [name,action] of Object.entries(actions)) {
        const target=weights[name]||0;
        action.setEffectiveWeight(dt ? T.MathUtils.damp(action.weight,target,stage ? 45 : 22,dt) : target);
      }
      for (const label of ["Walk","Run"]) actions[label].timeScale=speed/nativeSpeed[label];
      for (const label of ["TurnLeft","TurnRight"])
        actions[label].timeScale=Math.abs(turn)*actions[label].getClip().duration/(Math.PI/2);
      // Higher gearing lets the sprint speed increase without spinning the cranks unnaturally fast.
      if(bike)phase=(phase+dt*speed*.22/(1+.04*pace)+1)%1;
      actions.Cycle.time=phase*actions.Cycle.getClip().duration;
      legs.forEach(leg=>leg.restore());
      spine.quaternion.copy(spineBeforeLean);
      mixer.update(dt);
      spineBeforeLean.copy(spine.quaternion);
      // Lower the hips over the heels. Keep each foot on its animated stride while the knees bend.
      model.position.set(0,-crouchDrop*crouch,.085*crouch);
      hipOffset.copy(model.position).applyQuaternion(root.quaternion);
      if(crouch){
        spine.parent.getWorldQuaternion(leanRotation).invert();
        leanAxis.set(-1,0,0).applyQuaternion(root.quaternion).applyQuaternion(leanRotation);
        spine.quaternion.premultiply(leanRotation.setFromAxisAngle(leanAxis,.36*crouch));
      }
      ride.bike.visible=bike;
      if(bike){
        ride.crank.rotation.x=-phase*TAU;
        ride.pedals.forEach((pedal,i)=>{
          const pitch=.085*Math.sin(phase*TAU+i*Math.PI);
          pedal.rotation.x=pitch-ride.crank.rotation.x;
          legs[i].onPedal(pedal);
        });
        for(const wheel of ride.wheels)wheel.rotation.x-=speed*dt/.33;
      }else if ((!jump || jump.grounded) && (floor || crouch))
        legs.forEach(leg=>leg.place(floor,root.position.y,hipOffset));
    },
  };
}
