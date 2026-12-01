import * as T from "../vendor/three.module.min.js";
import { getCampus } from "./data.js";
import { ground, clamp } from "./geometry.js";
import { buildCampus, loadMaterials } from "./campus.js";
import { landscapeMaterial } from "./groundscape.js";
import { atmosphere } from "./atmosphere.js";
import { cloneStudentModel, createStudent, loadStudentModels } from "./student.js";
import { nameplate, onlineStudents } from "./online-students.js";
import { guestName, joinCampus } from "./multiplayer.js";
import { garageSites, garageEntrances, buildGarage } from "./garage.js";
import { chaseView, overheadHeight } from "./chase-camera.js";
import { approachSpeed, crouchDrop, followAngle, jumpMotion, standingHeight, travelPace } from "./motion.js";
import { frameScale } from "./frame-scale.js";
import { applySkylight, loadSkylight, streamJubelDaylight } from "./skylight.js";
import { closeLawn } from "./lawn.js";
export async function createWorld(view, onPosition, onLoss, onView=()=>{}, onNetwork=()=>{}, onChat=()=>{}) {
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  const cap=Math.min(devicePixelRatio,matchMedia("(pointer: coarse)").matches?1.45:1.75);
  const resolution=frameScale(cap);
  renderer.setPixelRatio(cap);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  let materials, data, studentModels, skylight;
  try {
    [materials, data, studentModels, skylight] = await Promise.all([
      loadMaterials(renderer),
      getCampus(),
      loadStudentModels(),
      loadSkylight().catch(error => { console.warn("Campus skylight unavailable", error); return null; }),
    ]);
  } catch (e) {
    renderer.dispose();
    throw e;
  }
  view.replaceChildren(renderer.domElement);
  const camera = new T.PerspectiveCamera(69, 1, 0.12, 1800);
  camera.rotation.order = "YXZ";
  const { m, tx } = materials;
  tx.sky.mapping = T.EquirectangularReflectionMapping;
  scene.environment = tx.sky;
  materials.surface = await landscapeMaterial(m, tx, data, materials.snow,materials.reflections);
  const updateLawn=closeLawn(scene,materials,matchMedia("(pointer: coarse)").matches);
  const jubelLight=streamJubelDaylight();
  const outside = applySkylight(m, skylight, jubelLight);
  const campus = buildCampus(scene, data, m, tx,renderer.extensions.has("WEBGL_multi_draw")),
    sky = atmosphere(scene, tx.sky, campus.lights, data);
  campus.overhead = overheadHeight(data);
  const sites=garageSites(data), decks=new Map();
  const liftWall=garageEntrances(scene,sites,m);
  let deck=null, sunAltitude=0;
  const walking={
    blocked:(x,z)=>deck?deck.blocked(x,z):campus.blocked(x,z)||liftWall(x,z),
    overhead:(x,z)=>(deck??campus).overhead(x,z),
    walkHeight:(x,z)=>(deck??campus).walkHeight(x,z),
  };
  function enterLayer(id){
    deck=id==null?null:sites[id];
    if(outside) outside.value=deck?0:1;
    if(deck&&!decks.has(id))decks.set(id,buildGarage(deck,m));
    student.placeIn(deck?decks.get(id).scene:scene,Boolean(deck));
  }
  function nearbyAccess(){
    let nearest=null,limit=deck?5.6:4.8;
    for(const site of deck?[deck]:sites)for(const a of site.access){
      const p=deck?a.landing:a.surface,d=Math.hypot(player.x-p[0],player.z-p[1]);
      if(d<=limit){limit=d;nearest={site,a};}
    }
    return nearest;
  }
  function reportPosition(){
    const hit=nearbyAccess();
    onPosition([player.x, player.z],facing,{deck:deck?.id??null,action:hit?(deck?'Return to campus':'Enter garage'):'',location:deck?.name});
  }
  function renderView(){
    if(deck){const interior=decks.get(deck.id);interior.follow(player.x,player.z,sunAltitude);renderer.render(interior.scene,camera);return;}
    materials.updatePhotoDetail(camera.position);
    jubelLight.update(camera.position);
    campus.trees.update(camera.position);campus.updateTerrain(camera.position);campus.updateLamps(camera.position);
    updateLawn(camera.position);
    campus.updateFacades(camera.position);campus.updateFurniture(camera.position);
    campus.flags.frame(elapsed);
    sky.frame(camera,elapsed);renderer.render(scene,camera);
  }
  const player = new T.Vector3();
  const localModels = Object.fromEntries(Object.entries(studentModels).map(([k, v]) => [k, cloneStudentModel(v)]));
  const student = createStudent(scene,localModels,m), others = onlineStudents(studentModels);
  let appearance = "male", label = null, leaveRoom = null, speedNow = 0;
  let thirdPerson = true, boomDistance = null, facing = 0, orbitHold=0;
  const jump=jumpMotion();
  let advanceSpeed = 0, cameraFloor;
  let crouchWanted = false, crouch = 0;
  let yaw = 0,
    pitch = 0,
    active = false,
    paused = false,
    preview = null,
    previewAge = 0,
    bike = false,
    frame = 0,
    last = 0,
    elapsed = 0,
    lastPosition = -1,
    distance = 0;
  const keys = new Set(),
    joy = { x: 0, y: 0 };
  const canvas = renderer.domElement;
  function connect() {
    if (!active || preview || !label || leaveRoom) return;
    leaveRoom = joinCampus({
      getPose() {
        const still = paused || document.hidden;
        return {
          name: label.name, student: appearance, deck: deck?.id ?? null, bike,
          x: +player.x.toFixed(2), y: +player.y.toFixed(2), z: +player.z.toFixed(2),
          facing: +Math.atan2(Math.sin(facing),Math.cos(facing)).toFixed(3),
          speed: still ? 0 : +speedNow.toFixed(2), turn: still ? 0 : +turnRate.toFixed(2),
          phase: jump.phase, progress: +jump.progress.toFixed(2), crouch: +crouch.toFixed(2),
        };
      },
      onPose: others.receive, onLeave: others.remove, onStatus: onNetwork, onChat,
    });
  }
  function disconnect() { leaveRoom?.(); leaveRoom = null; }
  function leaveGame() {
    disconnect();
    label?.dispose();
    label = null;
  }
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    active = false;
    leaveGame();
    cancelAnimationFrame(frame);
    onLoss();
  });
  let viewportHeight = 1;
  function resize() {
    const w = view.clientWidth,
      h = view.clientHeight;
    if (!w || !h) return;
    viewportHeight = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(view);
  function look(dx, dy) {
    yaw -= dx * 0.003;
    if(!thirdPerson)facing=yaw;
    pitch = clamp(pitch - dy * 0.0027, -1.34, 1.34);
    orbitHold=1.25;
  }
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (!active || paused || preview || e.button !== 0) return;
    view.focus({ preventScroll: true });
    if (document.pointerLockElement === canvas) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (
      !drag ||
      e.pointerId !== drag.id ||
      paused ||
      document.pointerLockElement === canvas
    )
      return;
    look(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const endDrag = () => (drag = null);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);
  canvas.addEventListener("dblclick", () => {
    if (
      active &&
      !preview &&
      !paused &&
      canvas.requestPointerLock &&
      !matchMedia("(pointer: coarse)").matches
    ) {
      try {
        canvas.requestPointerLock()?.catch(() => {});
      } catch {
        /* Drag remains available. */
      }
    }
  });
  document.addEventListener("mousemove", (e) => {
    if (active && !paused && document.pointerLockElement === canvas)
      look(e.movementX, e.movementY);
  });
  const moveKeys = [
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ShiftLeft",
    "ShiftRight",
    "KeyC",
    "Space",
  ];
  window.addEventListener("keydown", (e) => {
    if (
      !active ||
      preview ||
      paused ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      !moveKeys.includes(e.code) ||
      e.target.closest("input,dialog,button")
    )
      return;
    if (e.code === "Space") {
      if (!e.repeat) launchJump();
    } else if (e.code === "KeyC") {
      if (!e.repeat && !bike && jump.phase === "ground") crouchWanted = !crouchWanted;
    } else keys.add(e.code);
    e.preventDefault();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", resetInput);
  document.addEventListener("visibilitychange", () => {
    resetInput();
    resolution.reset();
    last = 0;
  });
  function resetInput() {
    keys.clear();
    joy.x = joy.y = 0;
    advanceSpeed = 0;
    drag = null;
  }
  const down = (...names) => names.some((n) => keys.has(n));
  function launchJump() {
    if (!active || paused || preview) return;
    if (crouch && player.y + standingHeight > walking.overhead(player.x,player.z)) return;
    crouchWanted = false;
    jump.launch(bike);
  }
  function follow(dt, speed, turning = 0) {
    const p = player;
    speedNow = speed;
    // Ease over stair risers while the collision capsule stays on its actual tread.
    cameraFloor = !dt || cameraFloor === undefined || !jump.grounded ? p.y :
      p.y + clamp(cameraFloor-p.y,-.16,.16)*Math.exp(-17*dt);
    student.position(p.x,cameraFloor,p.z,facing,bike,walking.walkHeight,dt);
    student.pose(dt,speed,bike,turning,jump,walking.walkHeight,crouch);
    const eyeDrop = crouchDrop * crouch;
    if (thirdPerson) {
      const c = chaseView(student.root.position,yaw,pitch,bike,boomDistance,dt,walking,eyeDrop);
      boomDistance = c.distance;
      camera.position.set(c.x,c.y,c.z);
      camera.lookAt(c.aimX,c.aimY,c.aimZ);
      student.root.visible = c.showStudent;
    } else {
      student.root.visible = false;
      const bob = bike ? 0 : Math.sin(distance*2.9)*.033*Math.min(1,Math.abs(speed)/2.8);
      camera.position.set(p.x,cameraFloor+(bike ? 1.85 : 1.68-eyeDrop)+bob,p.z);
      camera.rotation.set(pitch,yaw,0,"YXZ");
    }
    camera.updateMatrixWorld();
    if (student.root.visible) label?.follow(camera, viewportHeight);
    student.shadow(walking.walkHeight(p.x,p.z),student.root.visible,bike,!Number.isFinite(walking.overhead(p.x,p.z)));
  }
  let turnRate=0;
  function advance(dt) {
    const forward = clamp(
      (down("KeyW", "ArrowUp") ? 1 : 0) -
      (down("KeyS", "ArrowDown") ? 1 : 0) -
      joy.y,-1,1);
    const side = (down("KeyD") ? 1 : 0) - (down("KeyA") ? 1 : 0) + joy.x;
    const arrowTurn = Number(down("ArrowLeft"))-Number(down("ArrowRight"));
    const turn=clamp(arrowTurn-side,-1,1);
    turnRate = turn * (bike ? 1.85 : 2.20);
    facing += turnRate*dt;
    orbitHold=Math.max(0,orbitHold-dt);
    if (!drag && (!thirdPerson || Math.abs(turn)>.04 || orbitHold===0)) {
      yaw=followAngle(yaw,facing,4.4,dt);
      if(thirdPerson)pitch += (.025-pitch)*-Math.expm1(-2.1*dt);
    }
    const p = player;
    if (crouchWanted || crouch > 0) {
      const needed = clamp((p.y + standingHeight - walking.overhead(p.x,p.z)) / crouchDrop, 0, 1);
      const target = crouchWanted ? 1 : needed;
      crouch += clamp(target-crouch, -4.5*dt, 5.5*dt);
    }
    const fast = forward > 0 && down("ShiftLeft","ShiftRight");
    const pace = travelPace(bike, fast, crouch);
    const controlTime = dt * (jump.grounded ? 1 : .39);
    advanceSpeed = approachSpeed(advanceSpeed, pace*forward*(forward < 0 ? .70 : 1), controlTime, bike);
    const dx = -Math.sin(facing)*advanceSpeed*dt, dz = -Math.cos(facing)*advanceSpeed*dt;
    const x0 = p.x,
      z0 = p.z;
    const clearance = bike ? 1.70 : standingHeight - crouchDrop*crouch;
    const canMove=(x,z)=>{
      if (walking.blocked(x,z)) return false;
      const ceiling = walking.overhead(x,z);
      if (!Number.isFinite(ceiling)) return true;
      const floor = walking.walkHeight(x,z);
      return (jump.grounded ? floor : Math.max(p.y,floor)) + clearance <= ceiling + .001;
    };
    if (dx && canMove(p.x + dx, p.z)) p.x += dx;
    if (dz && canMove(p.x, p.z + dz)) p.z += dz;
    const traveled = Math.hypot(p.x-x0,p.z-z0);
    distance += traveled;
    const floor=walking.walkHeight(p.x,p.z);
    const ceiling=jump.phase==="air" || jump.phase==="load" ? walking.overhead(p.x,p.z)-clearance : Infinity;
    p.y=jump.step(p.y,floor,ceiling,dt);
  }
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  function tick(t) {
    if (!active) return;
    if (!document.hidden && !paused) drawFrame(t);
    frame = requestAnimationFrame(tick);
  }
  function drawFrame(t) {
    const gap=last?t-last:0;
    if(preview && last && gap<1000/24-1)return;
    last=t;
    const dt=Math.min(.12,Math.max(0,gap/1000));
    elapsed+=dt;
    if(preview){
      previewAge+=dt;
      const drift=reducedMotion.matches?0:Math.sin(previewAge*.035)*8;
      const origin=preview.view||preview.pos;
      const x=origin[0]+(preview.id==='olin'?drift:0),z=origin[1]+(preview.id==='olin'?0:drift*.56);
      camera.position.set(x,ground(x,z)+(preview.altitude??2.2),z);
      const [tx,tz]=preview.previewTarget||preview.target;
      camera.lookAt(tx,ground(tx,tz)+(preview.aimHeight??6.8),tz);
      renderView();return;
    }
    const ratio=resolution.sample(gap);
    if(ratio)renderer.setPixelRatio(ratio);
    const from=distance, steps=Math.max(1,Math.ceil(dt*60));
    for(let i=0;i<steps;i++)advance(dt/steps);
    follow(dt,(dt?(distance-from)/dt:0)*(advanceSpeed<0?-1:1),turnRate);
    others.update(dt, deck ? decks.get(deck.id).scene : scene, deck?.id ?? null, player, walking.walkHeight, camera, viewportHeight);
    onView(player.x,player.z,yaw,facing,deck?.id??null);
    renderView();
    if(t-lastPosition>200){
      reportPosition();
      lastPosition = t;
    }
  }
  function teleport(place, spread = false) {
    resetInput();
    enterLayer(place.deck);
    let [x, z] = place.pos;
    // Keep new arrivals within a few steps of their chosen entrance, on reachable ground.
    if (spread) {
      const startHeight = walking.walkHeight(x,z);
      for (let i=0; i<12; i++) {
        const angle = Math.random()*Math.PI*2, r = .9 + Math.random()*1.3;
        const dx = r*Math.cos(angle), dz = r*Math.sin(angle);
        if ([.25,.5,.75,1].every(t => {
          const px=x+t*dx, pz=z+t*dz, h=walking.walkHeight(px,pz);
          return !walking.blocked(px,pz) && Math.abs(h-startHeight)<.45 && walking.overhead(px,pz)-h>standingHeight;
        })) { x+=dx; z+=dz; break; }
      }
    }
    player.set(x, walking.walkHeight(x, z), z);
    yaw = Math.atan2(x - place.target[0], z - place.target[1]);
    pitch = thirdPerson ? .025 : place.id === "lopata" ? 0 : .105;
    facing = yaw;
    boomDistance = null;
    orbitHold = 0;
    crouchWanted = false;
    crouch = 0;
    jump.reset();
    distance = 0;
    follow(0,0);
    lastPosition = -1000;
    reportPosition();
    onView(x,z,yaw,facing,deck?.id??null);
    last=0;resolution.reset();
  }
  function pause(v) {
    paused = v;
    resetInput();
    if (v && document.pointerLockElement === canvas) document.exitPointerLock();
    last = 0;
    resolution.reset();
  }
  function beginFrames(renderNow) {
    active = true;
    paused = false;
    last = 0;
    cancelAnimationFrame(frame);
    if (renderNow) drawFrame(performance.now());
    frame = requestAnimationFrame(tick);
  }
  return {
    teleport,
    pause,
    beginChat() {
      resetInput();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
    sendChat(text) { return leaveRoom?.sendChat(text) ?? "offline"; },
    interact(){
      if(!active||paused||preview)return;
      const hit=nearbyAccess();if(!hit)return;
      const {site,a}=hit;
      teleport(deck?{pos:a.surface,target:a.exitTarget}:
        {deck:site.id,pos:a.landing,target:site.center});
    },
    selectStudent(value) {
      appearance = value === "female" ? "female" : "male";
      student.select(appearance);
    },
    setPerspective(value) {
      thirdPerson = value !== "first";
      boomDistance = null;
      if (active && !preview) {
        camera.fov = thirdPerson ? 57 : 69;
        camera.updateProjectionMatrix();
        follow(0,0);
      }
    },
    preview(place, { renderNow = false } = {}) {
      leaveGame();
      enterLayer(null);
      preview = place;
      student.root.visible = false;
      student.shadow(0,false,bike);
      previewAge = 0;
      camera.fov = place.fov || 55;
      camera.updateProjectionMatrix();
      resetInput();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      resize();
      beginFrames(renderNow);
    },
    joystick(x, y) {
      joy.x = x;
      joy.y = y;
    },
    jump: launchJump,
    pace(v) {
      const headroom = walking.overhead(player.x,player.z) - player.y;
      if (v && headroom < 1.70) return bike;
      bike = v;
      crouchWanted = false;
      crouch = bike ? 0 : clamp((standingHeight-headroom)/crouchDrop, 0, 1);
      return bike;
    },
    setConditions(conditions) {
      sunAltitude=conditions.solar.altitude;
      campus.updateClock(conditions);
      campus.flags.weather(conditions.report);
      sky.update(conditions, materials, renderer, campus.trees);
      student.setConditions(conditions.solar,conditions.report?.cloud??.13,m.campusStone.envMapIntensity);
    },
    start(place, { renderNow = false, username = guestName(), online = true } = {}) {
      leaveGame();
      label = nameplate(student, username);
      preview = null;
      camera.fov = thirdPerson ? 57 : 69;
      camera.updateProjectionMatrix();
      teleport(place, true);
      resize();
      beginFrames(renderNow);
      if (online) connect();
      else onNetwork("Solo");
      view.focus({ preventScroll: true });
    },
    stop() {
      leaveGame();
      active = false;
      pause(true);
      cancelAnimationFrame(frame);
    },
  };
}
