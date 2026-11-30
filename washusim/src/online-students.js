import * as T from "../vendor/three.module.min.js";
import { cloneStudentModel, createStudent } from "./student.js";
import { followAngle } from "./motion.js";

export function nameplate(student, name) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = '600 39px ui-monospace, "SFMono-Regular", Consolas, monospace';
  const height = canvas.height = 72;
  ctx.font = font;
  const width = canvas.width = Math.ceil(ctx.measureText(name).width) + 44;
  const glass = ctx.createLinearGradient(0, 0, 0, height);
  glass.addColorStop(0, "rgba(243,246,242,.97)");
  glass.addColorStop(.48, "rgba(207,214,211,.94)");
  glass.addColorStop(1, "rgba(172,182,179,.96)");
  ctx.beginPath();
  ctx.roundRect(2, 2, width-4, height-4, 13);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(56,68,63,.86)";
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(63,77,72,.055)";
  for (let y=5; y<height; y+=4) ctx.fillRect(0,y,width,1);
  ctx.restore();
  ctx.font = font;
  ctx.fillStyle = "#20312c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, width/2, height/2 + 2);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.SpriteMaterial({map, transparent:true, depthWrite:false, toneMapped:false});
  const sprite = new T.Sprite(material);
  sprite.name = "Username";
  sprite.userData.username = name;
  sprite.scale.set(.28 * width/height, .28, 1);
  student.root.add(sprite);
  function follow() {
    student.head.getWorldPosition(sprite.position);
    sprite.position.y += .34;
    student.root.worldToLocal(sprite.position);
  }
  follow();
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
      const peer = peers.get(id);
      if (!peer) { peers.set(id, {pose}); return; }
      if (peer.pose.student !== pose.student || peer.pose.deck !== pose.deck) release(peer);
      peer.pose = pose;
    },
    remove,
    update(dt, scene, deck, viewer, floor) {
      for (const peer of peers.values()) {
        const p = peer.pose;
        if (p.deck !== deck || Math.hypot(p.x-viewer.x,p.z-viewer.z) > (peer.rig ? 240 : 220)) {
          if (peer.rig) release(peer);
          continue;
        }
        if (!peer.rig) {
          peer.rig = createStudent(scene, {[p.student]: cloneStudentModel(sources[p.student])});
          peer.rig.root.name = "Online student";
          peer.rig.root.visible = true;
          peer.x = p.x; peer.y = p.y; peer.z = p.z; peer.facing = p.facing;
        }
        // Smooth ordinary movement. Map travel and floor changes should arrive in one frame.
        const snap = Math.hypot(p.x-peer.x,p.y-peer.y,p.z-peer.z) > 6;
        const blend = snap ? 1 : -Math.expm1(-14 * dt);
        peer.x += (p.x-peer.x)*blend;
        peer.y += (p.y-peer.y)*blend;
        peer.z += (p.z-peer.z)*blend;
        peer.facing = snap ? p.facing : followAngle(peer.facing,p.facing,14,dt);
        const rig = peer.rig;
        rig.position(peer.x, peer.y, peer.z, peer.facing, p.bike, floor, dt);
        rig.pose(dt, p.speed, p.bike, p.turn, {
          phase:p.phase, progress:p.progress, grounded:p.phase !== "air",
        }, floor, p.crouch);
        rig.shadow(floor(peer.x,peer.z), true, p.bike);
        if (peer.label?.name !== p.name) {
          peer.label?.dispose();
          peer.label = nameplate(rig, p.name);
        } else peer.label.follow();
      }
    },
  };
}
