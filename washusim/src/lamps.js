import * as T from "../vendor/three.module.min.js";
import { ground } from "./geometry.js";
function turned(profile, flutes = false) {
  const g = new T.LatheGeometry(
    profile.map(([y, r]) => new T.Vector2(r, y)),
    flutes ? 24 : 16,
  );
  if (flutes) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0.18 && y < 0.92) {
        const r = 1 + 0.055 * Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * 12);
        p.setXYZ(i, p.getX(i) * r, y, p.getZ(i) * r);
      }
    }
    g.computeVertexNormals();
  }
  return g;
}
export function lampFixtures(scene, lamps, m) {
  const batches = new Map(),
    optics = [];
  let distant = false;
  const distantPole = new T.CylinderGeometry(0.065, 0.13, 1, 6),
    distantHead = new T.SphereGeometry(0.18, 6, 4),
    distantStreet = new T.BoxGeometry(0.32, 0.15, 0.62);
  const pole = turned(
    [
      [0, 0.19],
      [0.055, 0.19],
      [0.09, 0.15],
      [0.18, 0.143],
      [0.23, 0.12],
      [0.59, 0.108],
      [0.65, 0.12],
      [0.7, 0.117],
      [0.79, 0.087],
      [0.86, 0.078],
      [3.87, 0.056],
      [3.92, 0.093],
      [3.99, 0.108],
      [4.025, 0.143],
      [4.09, 0.145],
    ],
    true,
  );
  const bowl = turned([
    [4.07, 0.105],
    [4.1, 0.13],
    [4.18, 0.165],
    [4.34, 0.19],
    [4.48, 0.176],
    [4.59, 0.14],
    [4.63, 0.12],
  ]);
  const cap = turned([
    [4.58, 0.144],
    [4.6, 0.181],
    [4.63, 0.185],
    [4.65, 0.144],
    [4.69, 0.13],
    [4.74, 0.07],
    [4.76, 0.046],
    [4.79, 0.054],
    [4.83, 0.026],
    [4.89, 0],
  ]);
  const mast = turned([
    [0, 0.16],
    [0.11, 0.16],
    [0.14, 0.118],
    [6.85, 0.071],
    [6.98, 0.064],
  ]);
  const foot = new T.BoxGeometry(0.38, 0.13, 0.38),
    caseLED = new T.BoxGeometry(0.35, 0.105, 0.67),
    lens = new T.BoxGeometry(0.286, 0.022, 0.55),
    rod = new T.CylinderGeometry(1, 1, 1, 6);
  const o = new T.Object3D(),
    up = new T.Vector3(0, 1, 0);
  function put(g, material, x, y, z, yaw = 0) {
    o.position.set(x, y, z);
    o.rotation.set(0, yaw, 0);
    o.scale.set(1, 1, 1);
    o.updateMatrix();
    save(g, material);
  }
  function save(g, mat) {
    const key = g.uuid + mat.uuid;
    if (!batches.has(key)) batches.set(key, { g, mat, matrix: [], distant });
    batches.get(key).matrix.push(o.matrix.clone());
  }
  function bar(a, b, r) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      v = end.clone().sub(start);
    o.position.copy(start).lerp(end, 0.5);
    o.quaternion.setFromUnitVectors(up, v.clone().normalize());
    o.scale.set(r, v.length(), r);
    o.updateMatrix();
    save(rod, m.pole);
  }
  for (const [x, z, type, bearing, count] of lamps) {
    const y = ground(x, z);
    put(foot, m.plinth, x, y + 0.035, z);
    if (type === 1) {
      put(mast, m.pole, x, y, z);
      for (let j = 0; j < count; j++) {
        const angle = bearing + j * Math.PI,
          dx = Math.sin(angle),
          dz = -Math.cos(angle),
          ax = x + dx * 1.47,
          az = z + dz * 1.47;
        bar([x, y + 6.48, z], [ax, y + 6.99, az], 0.053);
        put(caseLED, m.pole, ax, y + 7, az, -angle);
        put(lens, m.lamp, ax, y + 6.935, az, -angle);
        optics.push({ x: ax, z: az, h: 6.92, y: y + 6.92, street: true });
      }
      continue;
    }
    put(pole, m.pole, x, y, z);
    for (let j = 0; j < count; j++) {
      const ox = count === 1 ? 0 : (j - 0.5) * 0.88;
      if (ox) bar([x, y + 3.84, z], [x + ox, y + 4.09, z], 0.049);
      const cx = x + ox;
      put(bowl, m.lamp, cx, y, z);
      put(cap, m.pole, cx, y, z);
      for (let i = 0; i < 4; i++) {
        const angle = Math.PI / 4 + (i * Math.PI) / 2,
          dx = Math.sin(angle),
          dz = Math.cos(angle);
        bar(
          [cx + 0.122 * dx, y + 4.1, z + 0.122 * dz],
          [cx + 0.188 * dx, y + 4.34, z + 0.188 * dz],
          0.012,
        );
        bar(
          [cx + 0.188 * dx, y + 4.34, z + 0.188 * dz],
          [cx + 0.144 * dx, y + 4.6, z + 0.144 * dz],
          0.012,
        );
      }
      optics.push({ x: cx, z, h: 4.35, y: y + 4.35, street: false });
    }
  }
  // At distance a pole and a lit silhouette replace the turned metalwork.
  distant = true;
  for (const [x, z, type] of lamps) {
    const base = ground(x, z),
      height = type === 1 ? 6.95 : 4.28;
    o.position.set(x, base + height / 2, z);
    o.rotation.set(0, 0, 0);
    o.scale.set(1, height, 1);
    o.updateMatrix();
    save(distantPole, m.pole);
  }
  for (const l of optics)
    put(l.street ? distantStreet : distantHead, m.lamp, l.x, l.y, l.z);
  for (const batch of batches.values()) {
    const { g, mat, matrix } = batch;
    const inst = new T.InstancedMesh(g, mat, matrix.length);
    inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    matrix.forEach((a, i) => inst.setMatrixAt(i, a));
    inst.computeBoundingSphere();
    inst.castShadow = !batch.distant;
    inst.receiveShadow = !batch.distant;
    scene.add(inst);
    batch.mesh = inst;
  }
  let lastX = Infinity,
    lastZ = Infinity;
  function updateLamps({ x, z }) {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < 36) return;
    lastX = x;
    lastZ = z;
    for (const { mesh, matrix, distant } of batches.values()) {
      let count = 0;
      for (const a of matrix) {
        const v = a.elements,
          dist = (v[12] - x) ** 2 + (v[14] - z) ** 2;
        if (distant ? dist > 85 ** 2 && dist < 600 ** 2 : dist <= 85 ** 2)
          mesh.setMatrixAt(count++, a);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { lights: optics, updateLamps };
}
