import * as T from "../vendor/three.module.min.js";
import { ground, Surfaces } from "./geometry.js";
import { courtFrame, outline, diamondFrame } from "./playing-surfaces.js";

function sportsNet() {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 64;
  const c = tile.getContext("2d");
  c.fillStyle = "#e3e3d7";
  c.fillRect(0, 0, 3, 64);
  c.fillRect(0, 0, 64, 3);
  const mesh = new T.CanvasTexture(tile);
  mesh.wrapS = mesh.wrapT = T.RepeatWrapping;
  const net = new T.MeshStandardMaterial({
    map: mesh,
    color: 0x4d5750,
    roughness: 0.95,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  net.userData.castShadow = false;
  net.forceSinglePass = true;
  return net;
}
const stand = { x: -740.1, z: 54.72, angle: 0.118, length: 113.9, rows: 10, pitch: 0.91, rise: 0.255 };
function standPoint(u, v, h) {
  const c = Math.cos(stand.angle),
    s = Math.sin(stand.angle);
  const x = stand.x + u * c - v * s,
    z = stand.z + u * s + v * c;
  return [x, ground(x, z) + h, z];
}
export function standHeight(x, z) {
  const c = Math.cos(stand.angle),
    s = Math.sin(stand.angle),
    dx = x - stand.x,
    dz = z - stand.z;
  const u = dx * c + dz * s,
    v = dz * c - dx * s;
  if (u < 0 || u > stand.length || v < 0 || v >= stand.rows * stand.pitch) return -Infinity;
  return ground(x, z) + 0.12 + Math.floor(v / stand.pitch) * stand.rise;
}
function grandstand(mesh, m) {
  // Concrete tread and riser strips follow the south sideline. Transverse aisles
  // interrupt the aluminum bench rows and connect the concourse with the field.
  const { length, rows, pitch, rise } = stand,
    sections = 6,
    span = length / sections;
  for (let row = 0; row < rows; row++) {
    const v = row * pitch,
      h = 0.12 + row * rise;
    for (let i = 0; i < sections; i++) {
      const a = i * span,
        b = (i + 1) * span,
        at = (u, d, y) => standPoint(u, v + d, h + y);
      mesh.quad(m.curb, at(a, 0, 0), at(a, pitch, 0), at(b, pitch, 0), at(b, 0, 0));
      mesh.quad(m.curb, at(a, 0, -rise), at(a, 0, 0), at(b, 0, 0), at(b, 0, -rise));
      mesh.quad(
        m.enamel,
        at(a + 0.75, 0.4, 0.32),
        at(a + 0.75, 0.66, 0.32),
        at(b - 0.75, 0.66, 0.32),
        at(b - 0.75, 0.4, 0.32),
      );
      mesh.quad(
        m.rail,
        at(a + 0.75, 0.4, 0.24),
        at(a + 0.75, 0.4, 0.32),
        at(b - 0.75, 0.4, 0.32),
        at(b - 0.75, 0.4, 0.24),
      );
      if (row === rows - 1) {
        mesh.quad(m.curb, at(a, pitch, -h), at(b, pitch, -h), at(b, pitch, 0), at(a, pitch, 0));
        mesh.tube(m.rail, at(a, pitch, 0.93), at(b, pitch, 0.93), 0.032, 6);
        for (let post = 0; post < 6; post++) {
          const u = a + (span * post) / 6;
          mesh.tube(m.rail, at(u, pitch, 0), at(u, pitch, 0.93), 0.027, 6);
        }
      }
    }
    for (const u of [0, length])
      mesh.quad(
        m.curb,
        standPoint(u, v, 0),
        standPoint(u, v + pitch, 0),
        standPoint(u, v + pitch, h),
        standPoint(u, v, h),
      );
  }
}
function markDiamond(c, site) {
  const { base } = diamondFrame(site),
    b = Math.cos(site.bearing),
    s = Math.sin(site.bearing),
    [x, z] = site.home;
  c.transform(b, s, s, -b, x, z);
  c.lineWidth = 0.1;
  c.beginPath();
  c.moveTo(125, 0);
  c.lineTo(0, 0);
  c.lineTo(0, 125);
  c.stroke();
  c.fillStyle = c.strokeStyle;
  for (const [u, v] of [
    [base, 0],
    [base, base],
    [0, base],
  ])
    c.fillRect(u - 0.2, v - 0.2, 0.4, 0.4);
  c.rotate(Math.PI / 4);
  const mound = site.kind === "baseball" ? 18.44 : 13.11;
  c.fillRect(mound - 0.075, -0.305, 0.15, 0.61);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0.23, -0.216);
  c.lineTo(0.43, -0.216);
  c.lineTo(0.43, 0.216);
  c.lineTo(0.23, 0.216);
  c.closePath();
  c.fill();
  for (const v of [-1.34, 0.3]) c.strokeRect(-0.61, v, 1.82, 1.04);
  if (site.kind === "softball") {
    c.beginPath();
    c.arc(mound, 0, 2.44, 0, Math.PI * 2);
    c.stroke();
  }
}
function markTrack(c, site) {
  // The polygon includes the field-event apron at each end. Racing lanes follow
  // the tangent oval through it, independent of the outline of the apron.
  c.translate(-677.96, 11.56);
  c.rotate(0.122);
  const half = 44.8,
    inner = 34.48,
    lane = 1.1;
  for (let i = 0; i <= site.lanes; i++) {
    const r = inner + i * lane;
    c.beginPath();
    c.moveTo(-half, -r);
    c.lineTo(half, -r);
    c.arc(half, 0, r, -Math.PI / 2, Math.PI / 2);
    c.lineTo(-half, r);
    c.arc(-half, 0, r, Math.PI / 2, Math.PI * 1.5);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(half, inner);
  c.lineTo(half, inner + lane * site.lanes);
  c.stroke();
  c.font = "bold .77px sans-serif";
  c.fillStyle = c.strokeStyle;
  c.textAlign = "center";
  for (let i = 0; i < site.lanes; i++) c.fillText(String(i + 1), half - 1.25, inner + (i + 0.78) * lane);
}
function paintMark(c,image,center,angle,width){
  const height=width*image.height/image.width;
  c.save();
  c.translate(...center);
  c.rotate(angle);
  c.globalAlpha=.86;
  c.drawImage(image,-width/2,-height/2,width,height);
  c.restore();
}
export function athletics(scene, data, m, wordmark) {
  const fittings = new Surfaces(),
    posts = new T.MeshStandardMaterial({ color: 0xe3ba51, roughness: 0.66 });
  const rim = new T.MeshStandardMaterial({ color: 0xa94d2d, roughness: 0.64 }),
    netMesh = sportsNet(),
    areas = [];
  grandstand(fittings, m);
  for (const { line, height } of data.landscape.fences) {
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [ex, ez] = line[i],
        length = Math.hypot(ex - x, ez - z),
        n = Math.ceil(length / 3.2);
      const at = (j, h) => {
        const u = x + ((ex - x) * j) / n,
          v = z + ((ez - z) * j) / n;
        return [u, ground(u, v) + h, v];
      };
      for (let j = 0; j < n; j++) {
        fittings.quad(m.fence, at(j, 0.06), at(j + 1, 0.06), at(j + 1, height), at(j, height), [
          0,
          0,
          length / n,
          0,
          length / n,
          height,
          0,
          height,
        ]);
        fittings.tube(m.rail, at(j, 0), at(j, height + 0.025), 0.034, 6);
        fittings.tube(m.rail, at(j, height), at(j + 1, height), 0.029, 6);
      }
      if (i === line.length - 1) fittings.tube(m.rail, at(n, 0), at(n, height + 0.025), 0.034, 6);
    }
  }
  for (const site of data.landscape.areas) {
    const sport = site.kind,
      ring = site.p;
    if (
      ![
        "field",
        "track",
        "baseball",
        "softball",
        "tennis",
        "basketball",
        "volleyball",
        "soccer",
        "american_football;soccer",
      ].includes(sport)
    )
      continue;
    const frame = courtFrame(ring),
      { step, x: gx, z: gz } = data.terrain;
    const xs = ring.map((q) => q[0]),
      zs = ring.map((q) => q[1]);
    const grid = (v, o, round) => o + round((v - o) / step) * step;
    const left = grid(Math.min(...xs) - 1, gx, Math.floor),
      right = grid(Math.max(...xs) + 1, gx, Math.ceil);
    const top = grid(Math.min(...zs) - 1, gz, Math.floor),
      bottom = grid(Math.max(...zs) + 1, gz, Math.ceil);
    const w = right - left,
      h = bottom - top,
      k = Math.min(32, 2048 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * k);
    canvas.height = Math.ceil(h * k);
    const c = canvas.getContext("2d");
    c.scale(canvas.width / w, canvas.height / h);
    c.translate(-left, -top);
    c.beginPath();
    outline(c, ring);
    for (const hole of site.holes || []) outline(c, hole);
    c.clip("evenodd");
    if (sport === "field") {
      const softball = data.landscape.areas.find((a) => a.kind === "softball");
      c.beginPath();
      c.rect(left, top, w, h);
      outline(c, softball.p);
      c.clip("evenodd");
    }
    c.strokeStyle = "#efeee3";
    c.lineWidth = 0.105;
    const line = (x, z, u, v) => {
      c.beginPath();
      c.moveTo(x, z);
      c.lineTo(u, v);
      c.stroke();
    };
    const arc = (x, z, r, start = 0, end = Math.PI * 2) => {
      c.beginPath();
      c.arc(x, z, r, start, end);
      c.stroke();
    };
    const center = frame.point(0, 0);
    const at = (u, v, height) => {
      const [x, z] = frame.point(u, v);
      return [x, ground(x, z) + height, z];
    };
    function net(width, height, depth, sag) {
      for (const v of [-width / 2, width / 2])
        fittings.tube(m.pole, at(0, v, 0), at(0, v, height + 0.05), 0.043, 8);
      const cordHeight = (v) => height - sag * (1 - ((2 * v) / width) ** 2);
      for (let i = 0; i < 8; i++) {
        const a = width * (i / 8 - 0.5),
          b = a + width / 8,
          ya = cordHeight(a),
          yb = cordHeight(b);
        fittings.quad(netMesh, at(0, a, ya - depth), at(0, b, yb - depth), at(0, b, yb), at(0, a, ya), [
          a * 14,
          0,
          b * 14,
          0,
          b * 14,
          depth * 14,
          a * 14,
          depth * 14,
        ]);
        fittings.quad(m.enamel, at(0, a, ya - 0.041), at(0, b, yb - 0.041), at(0, b, yb), at(0, a, ya));
      }
    }
    if (sport === "track") markTrack(c, site);
    else if (site.home) {
      if(sport==="softball")paintMark(c,wordmark,diamondFrame(site).point(30.5,30.5),site.bearing+Math.PI/4,13.3);
      markDiamond(c, site);
    }
    else {
      c.translate(...center);
      c.rotate(frame.angle);
      let l = frame.length - 0.16,
        b = frame.width - 0.16;
      if (sport === "tennis") {
        l = Math.min(23.77, l);
        b = Math.min(10.97, b);
        const singles = Math.min(8.23, b);
        c.lineWidth = 0.068;
        c.strokeRect(-l / 2, -b / 2, l, b);
        for (const side of [-1, 1]) {
          line(-l / 2, (side * singles) / 2, l / 2, (side * singles) / 2);
          line(side * 6.4, -singles / 2, side * 6.4, singles / 2);
          line((side * l) / 2, 0, side * (l / 2 - 0.11), 0);
        }
        line(-6.4, 0, 6.4, 0);
        net(b + 1.83, 1.07, 0.86, 0.156);
      } else if (sport === "volleyball") {
        l = Math.min(16, l);
        b = Math.min(8, b);
        c.strokeStyle = "#566b78";
        c.lineWidth = 0.055;
        c.strokeRect(-l / 2, -b / 2, l, b);
        net(b + 1, 2.38, 0.98, 0.035);
      } else if (sport === "basketball") {
        l = Math.min(28.65, l);
        b = Math.min(15.24, b);
        c.lineWidth = 0.075;
        c.strokeRect(-l / 2, -b / 2, l, b);
        line(0, -b / 2, 0, b / 2);
        arc(0, 0, 1.8);
        for (const side of [-1, 1]) {
          const end = (side * l) / 2,
            u = end - side * 1.57;
          c.strokeRect(Math.min(end, end - side * 5.8), -1.83, 5.8, 3.66);
          arc(end - side * 5.8, 0, 1.83);
          const angle = side === 1 ? Math.PI / 2 : -Math.PI / 2;
          arc(u, 0, 6.25, angle, angle + Math.PI);
          for (const v of [-6.25, 6.25]) line(end, v, u, v);
          const board = end - side * 1.2;
          fittings.tube(m.rail, at(end + side * 0.7, 0, 0), at(end + side * 0.7, 0, 3.4), 0.075, 8);
          fittings.tube(m.rail, at(end + side * 0.7, 0, 3.4), at(board, 0, 3.4), 0.055, 8);
          fittings.quad(
            m.enamel,
            at(board, -0.9, 2.9),
            at(board, 0.9, 2.9),
            at(board, 0.9, 3.95),
            at(board, -0.9, 3.95),
          );
          const corners = [
            [-0.305, 3.05],
            [0.305, 3.05],
            [0.305, 3.51],
            [-0.305, 3.51],
          ];
          corners.forEach(([v, h], i) => {
            const [v2, h2] = corners[(i + 1) % 4];
            fittings.tube(
              rim,
              at(board - side * 0.023, v, h),
              at(board - side * 0.023, v2, h2),
              0.014,
              5,
            );
          });
          for (let j = 0; j < 12; j++) {
            const a = (j * Math.PI) / 6,
              d = ((j + 1) * Math.PI) / 6;
            const hoop = at(u + 0.23 * Math.cos(a), 0.23 * Math.sin(a), 3.05);
            fittings.tube(rim, hoop, at(u + 0.23 * Math.cos(d), 0.23 * Math.sin(d), 3.05), 0.015, 5);
            fittings.tube(
              m.enamel,
              hoop,
              at(u + 0.13 * Math.cos(d), 0.13 * Math.sin(d), 2.68),
              0.006,
              4,
            );
          }
        }
      } else if (sport.includes("american_football")) {
        l = 109.73;
        b = 48.77;
        c.strokeRect(-l / 2, -b / 2, l, b);
        c.fillStyle = c.strokeStyle;
        c.font = "bold 2.5px sans-serif";
        c.textAlign = "center";
        for (let yd = 10; yd <= 110; yd++) {
          const x = (yd / 120 - 0.5) * l;
          if (yd % 5 === 0) {
            line(x, -b / 2, x, b / 2);
          } else {
            for (const side of [-1, 1]) line(x, side * 5.8, x, side * 6.38);
          }
          if (yd % 10 === 0 && yd > 10 && yd < 110)
            for (const side of [-1, 1]) {
              c.save();
              c.translate(x, side * 16);
              if (side < 0) c.rotate(Math.PI);
              c.fillText(String(Math.min(yd - 10, 110 - yd)), 0, 0.85);
              c.restore();
            }
        }
        for (const side of [-1, 1]) {
          const u = (side * l) / 2;
          fittings.tube(posts, at(u + side * 1.4, 0, 0), at(u, 0, 3.05), 0.095, 8);
          fittings.tube(posts, at(u, -2.82, 3.05), at(u, 2.82, 3.05), 0.062, 8);
          for (const v of [-2.82, 2.82]) fittings.tube(posts, at(u, v, 3.05), at(u, v, 9.1), 0.044, 6);
        }
        paintMark(c,wordmark,[0,0],Math.cos(frame.angle)<0?Math.PI:0,13.2);
        c.strokeStyle = "#c0bea0";
        c.lineWidth = 0.075;
        c.strokeRect(-53, -30, 106, 60);
        line(0, -30, 0, 30);
        arc(0, 0, 9.15);
      } else {
        if (sport === "field") {
          l = Math.min(l - 5, 101);
          b = Math.min(b - 4, 68);
          c.lineWidth = 0.09;
        }
        c.strokeRect(-l / 2, -b / 2, l, b);
        line(0, -b / 2, 0, b / 2);
        arc(0, 0, Math.min(9.15, b * 0.17));
        if (sport === "field")
          for (const side of [-1, 1]) {
            c.strokeRect((side * l) / 2, -20.16, -side * 16.5, 40.32);
            c.strokeRect((side * l) / 2, -9.16, -side * 5.5, 18.32);
          }
      }
    }
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 8;
    const paint = new T.MeshStandardMaterial({
      map: texture,
      roughness: 0.94,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    paint.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float coverage=diffuseColor.a/max(.001,opacity);
        float footprint=max(length(dFdx(vMapUv)*vec2(textureSize(map,0))),length(dFdy(vMapUv)*vec2(textureSize(map,0))));
        float aa=clamp(.65*fwidth(coverage),.035,.45);
        diffuseColor.a=opacity*mix(smoothstep(.42-aa,.42+aa,coverage),coverage,smoothstep(.25,1.,footprint));`,
      );
    };
    // Use the same triangulation as walking collision, including sloped field edges.
    const g = new T.PlaneGeometry(w, h, w / step, h / step).rotateX(-Math.PI / 2);
    g.translate((left + right) / 2, 0, (top + bottom) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) + 0.015);
    g.computeVertexNormals();
    const surface = new T.Mesh(g, paint);
    surface.receiveShadow = true;
    scene.add(surface);
    areas.push({ left, top, right, bottom, surface });
  }
  fittings.finish(scene);
  return areas;
}
