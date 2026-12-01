import * as T from "../vendor/three.module.min.js";
import { cloneStudentModel, createStudent } from "./student.js";
import { remoteMotion } from "./remote-motion.js";

export function nameplate(student, name) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = '500 46px ui-monospace, "SFMono-Regular", Consolas, monospace';
  const height = canvas.height = 64;
  ctx.font = font;
  const width = canvas.width = Math.ceil(ctx.measureText(name).width) + 12;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(32,40,37,.72)";
  ctx.strokeText(name, width/2, height/2);
  ctx.fillStyle = "#f2f4f3";
  ctx.fillText(name, width/2, height/2);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.SpriteMaterial({map, transparent:true, opacity:.78, depthWrite:false, toneMapped:false});
  const sprite = new T.Sprite(material);
  sprite.name = "Username";
  sprite.userData.username = name;
  sprite.center.set(0, .5);
  student.root.add(sprite);
  const head = new T.Vector3(), axis = new T.Vector3();
  function follow(camera, viewportHeight) {
    student.head.getWorldPosition(head);
    const depth = -sprite.position.copy(head).applyMatrix4(camera.matrixWorldInverse).z;
    const unitsPerPixel = 2 * Math.max(camera.near, depth) / (viewportHeight * camera.projectionMatrix.elements[5]);
    const size = Math.min(.16, 18 * unitsPerPixel);
    sprite.scale.set(size * width/height, size, 1);
    sprite.position.copy(head)
      .addScaledVector(axis.setFromMatrixColumn(camera.matrixWorld, 0), .13 + Math.min(.04, 2 * unitsPerPixel))
      .addScaledVector(axis.setFromMatrixColumn(camera.matrixWorld, 1), .085);
    student.root.worldToLocal(sprite.position);
  }
  return {
    name, follow,
    dispose() { sprite.removeFromParent(); map.dispose(); material.dispose(); },
  };
}

export function onlineStudents(sources) {
  const peers = new Map();
  function release(peer) {
    peer.label?.dispose();
    peer.rig?.dispose();
    peer.label = peer.rig = null;
  }
  function remove(id) {
    const peer = peers.get(id);
    if (peer) { release(peer); peers.delete(id); }
  }
  return {
    receive(id, pose) {
      let peer = peers.get(id);
      if (!peer) {
        peer = {motion:remoteMotion()};
        peers.set(id, peer);
      } else if (peer.pose.student !== pose.student || peer.pose.deck !== pose.deck) release(peer);
      peer.pose = pose;
      peer.motion.receive(pose, performance.now()/1000);
    },
    remove,
    update(dt, scene, deck, viewer, floor, camera, viewportHeight) {
      // Spread the cost of cloning and rigging students who arrive together over several frames.
      let builtStudent = false;
      const now = performance.now()/1000;
      for (const peer of peers.values()) {
        const p = peer.pose;
        if (p.deck !== deck || Math.hypot(p.x-viewer.x,p.z-viewer.z) > (peer.rig ? 240 : 220)) {
          if (peer.rig) release(peer);
          continue;
        }
        if (!peer.rig) {
          if (builtStudent) continue;
          peer.rig = createStudent(scene, {[p.student]: cloneStudentModel(sources[p.student])});
          builtStudent = true;
          peer.rig.root.name = "Online student";
          peer.rig.root.visible = true;
        }
        const rig = peer.rig;
        const {x,y,z,facing,speed,turn} = peer.motion.sample(now);
        rig.position(x, y, z, facing, p.bike, floor, dt);
        rig.pose(dt, speed, p.bike, turn, {
          phase:p.phase, progress:p.progress, grounded:p.phase !== "air",
        }, floor, p.crouch);
        rig.shadow(floor(x,z), true, p.bike);
        if (peer.label?.name !== p.name) {
          peer.label?.dispose();
          peer.label = nameplate(rig, p.name);
        }
        peer.label.follow(camera, viewportHeight);
      }
    },
  };
}
