import * as T from "../vendor/three.module.min.js";
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
let heights;
export function setTerrain(grid) {
  heights = grid;
}
export function ground(x, z) {
  const g = heights;
  if (!g) return 0;
  const u = clamp((x - g.x) / g.step, 0, g.w - 1.001),
    v = clamp((z - g.z) / g.step, 0, g.h - 1.001);
  const i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    k = j * g.w + i;
  const nw = g.cm[k],
    ne = g.cm[k + 1],
    sw = g.cm[k + g.w],
    se = g.cm[k + g.w + 1];
  return (
    (a + b <= 1
      ? nw + a * (ne - nw) + b * (sw - nw)
      : se + (1 - a) * (sw - se) + (1 - b) * (ne - se)) / 100
  );
}
export function contains(x, z, ring) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i],
      [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
      yes = !yes;
  }
  return yes;
}
// The map uses local metres. A lookup in this grid does not allocate in the walking loop.
export class SiteGrid {
  constructor(size=48) { this.size=size; this.cells=new Map(); this.empty=[]; }
  add(item,west,north,east,south) {
    for(let row=Math.floor(north/this.size);row<=Math.floor(south/this.size);row++)
      for(let col=Math.floor(west/this.size);col<=Math.floor(east/this.size);col++){
        const key=row*65536+col;
        if(!this.cells.has(key))this.cells.set(key,[]);
        this.cells.get(key).push(item);
      }
  }
  at(x,z) { return this.cells.get(Math.floor(z/this.size)*65536+Math.floor(x/this.size))||this.empty; }
}
export function seeded(seed) {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
// Batch static triangles by material. A single mesh renders many footprints or path segments.
// Rounding a clipped survey polygon to centimeters can leave a wall running out
// across a doorway and back along the same edge. Collapse these zero-width folds.
export function wallRing(ring) {
  const pts=ring.slice();
  let changed;
  do {
    changed=false;
    for(let i=pts.length-1;i>=0 && pts.length>3;i--) {
      const prev=pts[(i+pts.length-1)%pts.length],cur=pts[i],next=pts[(i+1)%pts.length];
      const ax=cur[0]-prev[0],az=cur[1]-prev[1],bx=next[0]-cur[0],bz=next[1]-cur[1];
      const longest=Math.max(Math.hypot(ax,az),Math.hypot(bx,bz));
      const reversing=ax*bx+az*bz<0;
      const baseline=reversing?longest:Math.hypot(ax+bx,az+bz);
      if(Math.abs(ax*bz-az*bx)<=.015*baseline) {
        pts.splice(i,1);
        changed=true;
      }
    }
  } while(changed);
  return pts;
}

export class Surfaces {
  constructor(tileSize=132) {
    this.parts = new Map();
    this.tileSize = tileSize;
  }
  tri(mat, a, b, c, uv) {
    const key = `${mat.id}/${Math.floor(a[0] / this.tileSize)}/${Math.floor(a[2] / this.tileSize)}`;
    let part = this.parts.get(key);
    if (!part) {
      part = { mat, p: [], u: [] };
      this.parts.set(key, part);
    }
    part.p.push(...a, ...b, ...c);
    part.u.push(
      ...(uv || [a[0] / 4, a[2] / 4, b[0] / 4, b[2] / 4, c[0] / 4, c[2] / 4]),
    );
  }
  quad(mat, a, b, c, d, uv = [0, 0, 1, 0, 1, 1, 0, 1]) {
    this.tri(mat, a, b, c, [...uv.slice(0, 4), ...uv.slice(4, 6)]);
    this.tri(mat, a, c, d, [...uv.slice(0, 2), ...uv.slice(4)]);
  }
  tube(mat, a, b, r, sides = 6) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const axis = end.clone().sub(start).normalize();
    const u = axis
      .clone()
      .cross(
        Math.abs(axis.y) > 0.9
          ? new T.Vector3(1, 0, 0)
          : new T.Vector3(0, 1, 0),
      )
      .normalize();
    const v = axis.clone().cross(u);
    const rim = (p, i) =>
      p
        .clone()
        .addScaledVector(u, r * Math.cos((i * 2 * Math.PI) / sides))
        .addScaledVector(v, r * Math.sin((i * 2 * Math.PI) / sides))
        .toArray();
    for (let i = 0; i < sides; i++)
      this.quad(
        mat,
        rim(start, i),
        rim(start, i + 1),
        rim(end, i + 1),
        rim(end, i),
      );
  }
  top(mat, a, b, c, scale = 4, uvAt = null) {
    if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0)
      [b, c] = [c, b];
    this.tri(mat, a, b, c, uvAt ? [...uvAt(a), ...uvAt(b), ...uvAt(c)] : [
      a[0] / scale,
      a[2] / scale,
      b[0] / scale,
      b[2] / scale,
      c[0] / scale,
      c[2] / scale,
    ]);
  }
  polygon(mat, ring, holes, height, scale = 4, maxEdge = Infinity, uvAt = null) {
    const v = (p) => new T.Vector2(...p);
    const outer = ring.map(v),
      inner = holes.map((h) => h.map(v));
    const tris = T.ShapeUtils.triangulateShape(outer, inner);
    const vertices = [...outer, ...inner.flat()];
    const emit = (a, b, c) => {
      if (Number.isFinite(maxEdge)) {
        const edges = [
          a.distanceToSquared(b),
          b.distanceToSquared(c),
          c.distanceToSquared(a),
        ];
        const length = Math.max(...edges);
        if (length > maxEdge * maxEdge) {
          const i = edges.indexOf(length),
            points = [a, b, c];
          const start = points[i],
            end = points[(i + 1) % 3],
            opposite = points[(i + 2) % 3];
          const middle = start.clone().lerp(end, 0.5);
          emit(start, middle, opposite);
          emit(middle, end, opposite);
          return;
        }
      }
      const xyz = (p) => [p.x, height(p.x, p.y), p.y];
      this.top(mat, xyz(a), xyz(b), xyz(c), scale, uvAt);
    };
    for (const ids of tris) {
      emit(vertices[ids[0]], vertices[ids[1]], vertices[ids[2]]);
    }
  }
  walls(mat, ring, y0, y1, bay = 3.8) {
    let dist = 0;
    const clockwise = T.ShapeUtils.isClockWise(
      ring.map((p) => new T.Vector2(...p)),
    );
    for (let i = 0; i < ring.length; i++) {
      let a = ring[i],
        b = ring[(i + 1) % ring.length];
      if (!clockwise) [a, b] = [b, a];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) continue;
      const u0 = dist / bay,
        u1 = (dist + len) / bay,
        h = (y1 - y0) / 3.5;
      const p = [a[0], y0, a[1]],
        q = [b[0], y0, b[1]],
        r = [b[0], y1, b[1]],
        s = [a[0], y1, a[1]];
      this.tri(mat, p, q, r, [u0, 0, u1, 0, u1, h]);
      this.tri(mat, p, r, s, [u0, 0, u1, h, u0, h]);
      dist += len;
    }
  }
  finish(scene) {
    for (const b of this.parts.values()) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(b.p, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(b.u, 2));
      g.computeVertexNormals();
      const m = new T.Mesh(g, b.mat);
      m.castShadow = b.mat.userData.castShadow!==false;
      m.receiveShadow = true;
      scene.add(m);
    }
    this.parts.clear();
  }
}
export function planarUV(g, scale) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const a = Math.abs(n.getX(i)),
      b = Math.abs(n.getY(i)),
      c = Math.abs(n.getZ(i));
    uv.setXY(
      i,
      (a > c && a > b ? z : x) / scale,
      (b > a && b > c ? z : y) / scale,
    );
  }
  return g;
}
export function solid(parent, g, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function block(parent, mat, x, y, z, w, h, d, scale = 0) {
  const g = new T.BoxGeometry(w, h, d);
  return solid(parent, scale ? planarUV(g, scale) : g, mat, x, y, z);
}
// Landmark groups have horizontal local axes and a fixed architectural datum.
export function localGround(group) {
  group.updateWorldMatrix(true,false);
  const point=new T.Vector3();
  return (x,z)=>{
    point.set(x,0,z).applyMatrix4(group.matrixWorld);
    return ground(point.x,point.z)-point.y;
  };
}
export function landmarkFrame(group,frame) {
  group.updateWorldMatrix(true,false);
  const point=new T.Vector3(), origin=group.matrixWorld.elements[13];
  return (u,y,d=0)=>point.fromArray(frame(u,y-origin,d)).applyMatrix4(group.matrixWorld).toArray();
}
export function footingLevel(grade,x,z,width,depth){
  const nx=Math.ceil(width/2),nz=Math.ceil(depth/2);
  let bottom=Infinity;
  for(let i=0;i<=nx;i++)for(const side of [-1,1])
    bottom=Math.min(bottom,grade(x+width*(i/nx-.5),z+side*depth/2));
  for(let j=0;j<=nz;j++)for(const side of [-1,1])
    bottom=Math.min(bottom,grade(x+side*width/2,z+depth*(j/nz-.5)));
  return bottom-.24;
}
export function column(parent, mat, x, y, z, rt, rb, h, sides = 8) {
  return solid(parent, new T.CylinderGeometry(rt, rb, h, sides), mat, x, y, z);
}
export function roof(parent, mat, x, y, z, width, depth, rise) {
  const s = new T.Shape();
  s.moveTo(-depth / 2, 0);
  s.lineTo(0, rise);
  s.lineTo(depth / 2, 0);
  s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, 0);
  return solid(parent, planarUV(g, 3), mat, x, y, z);
}
export function bake(root, scene) {
  root.updateMatrixWorld(true);
  const batches = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const b = batches.get(o.material) || { p: [], u: [], n: [] };
    batches.set(o.material, b);
    g.applyMatrix4(o.matrixWorld);
    for (const [key, name] of [
      ["p", "position"],
      ["n", "normal"],
      ["u", "uv"],
    ]) {
      const arr = g.attributes[name].array;
      for (let i = 0; i < arr.length; i++) b[key].push(arr[i]);
    }
    g.dispose();
    if (g !== o.geometry) o.geometry.dispose();
  });
  for (const [m, b] of batches) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(b.p, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(b.n, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(b.u, 2));
    const obj = new T.Mesh(g, m);
    obj.castShadow = true;
    obj.receiveShadow = true;
    scene.add(obj);
  }
}
