// Both maps and the lit terrain use these same metre-scale playing surfaces.
export function outline(ctx, ring) {
  ctx.moveTo(...ring[0]);
  for (let i = 1; i < ring.length; i++) ctx.lineTo(...ring[i]);
  ctx.closePath();
}
export function courtFrame(ring) {
  let longest = 0,
    angle = 0;
  ring.forEach(([x, z], i) => {
    const b = ring[(i + 1) % ring.length],
      dx = b[0] - x,
      dz = b[1] - z,
      len = Math.hypot(dx, dz);
    if (len > longest) {
      longest = len;
      angle = Math.atan2(dz, dx);
    }
  });
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const u = ring.map(([x, z]) => x * c + z * s),
    v = ring.map(([x, z]) => -x * s + z * c);
  const middle = (a) => (Math.min(...a) + Math.max(...a)) / 2;
  const cu = middle(u),
    cv = middle(v);
  return {
    angle,
    length: Math.max(...u) - Math.min(...u),
    width: Math.max(...v) - Math.min(...v),
    point: (x, z) => [(x + cu) * c - (z + cv) * s, (x + cu) * s + (z + cv) * c],
  };
}
export function diamondFrame(site) {
  const c = Math.cos(site.bearing),
    s = Math.sin(site.bearing),
    [x, z] = site.home;
  return {
    base: site.kind === "baseball" ? 27.43 : 18.29,
    point: (first, third) => [x + c * first + s * third, z + s * first - c * third],
  };
}
export function paintShelterPads(c, canopies, color) {
  c.fillStyle = color;
  for (const [, x, z, yaw, length, width] of canopies) {
    c.save();
    c.translate(x, z);
    c.rotate(-yaw);
    c.fillRect(-length / 2 - 0.15, -width / 2 - 0.15, length + 0.3, width + 0.3);
    c.restore();
  }
}
const surfaces = {
  field: ["#54805b", "#a1bc94"],
  "american_football;soccer": ["#446d50", "#98b28e"],
  soccer: ["#60845e", "#a6bd98"],
  baseball: ["#4d7454", "#a0b793"],
  softball: ["#4e7554", "#a0b793"],
  track: ["#a85f4e", "#ca9a83"],
  runway: ["#ad6653", "#ca9a83"],
  "tennis apron": ["#536e5c", "#abc0a3"],
  tennis: ["#b16c58", "#c99a88"],
  volleyball: ["#ceba94", "#ddcba7"],
  basketball: ["#6e7b70", "#adb7a9"],
};
export function paintPlayingSurfaces(c, areas, cartographic = false) {
  // Underlays first where the intramural and softball facilities share a field.
  const layers = [
    "field",
    "tennis apron",
    ...Object.keys(surfaces).filter((k) => k !== "field" && k !== "tennis apron"),
  ];
  for (const kind of layers)
    for (const site of areas) {
      if (site.kind !== kind) continue;
      c.save();
      c.beginPath();
      outline(c, site.p);
      for (const h of site.holes || []) outline(c, h);
      c.clip("evenodd");
      const frame = courtFrame(site.p),
        center = frame.point(0, 0);
      c.fillStyle = surfaces[kind][Number(cartographic)];
      c.fillRect(center[0] - 200, center[1] - 200, 400, 400);
      if (kind === "baseball" || kind === "softball") {
        const { base } = diamondFrame(site),
          [x, z] = site.home,
          cs = Math.cos(site.bearing),
          sn = Math.sin(site.bearing);
        c.transform(cs, sn, sn, -cs, x, z);
        if (!cartographic) {
          c.save();
          c.rotate(Math.PI / 4);
          c.fillStyle = "#ffffff0a";
          for (let v = -110; v < 125; v += 10) c.fillRect(-25, v, 180, 5);
          c.restore();
        }
        // The current fields have dark synthetic infields. At Kelly a green
        // square extends between the basepaths. The softball infield is solid.
        const mound = kind === "baseball" ? 18.44 : 13.11;
        c.fillStyle = cartographic ? "#839c83" : "#39473e";
        const offset = mound / Math.SQRT2,
          radius = base + 0.75,
          a = Math.asin(offset / radius);
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(offset, offset, radius, -a, Math.PI / 2 + a);
        c.closePath();
        c.fill();
        if (kind === "baseball") {
          c.fillStyle = surfaces.baseball[Number(cartographic)];
          c.fillRect(1.3, 1.3, base - 2.6, base - 2.6);
          c.beginPath();
          c.arc(mound / Math.SQRT2, mound / Math.SQRT2, 2.72, 0, Math.PI * 2);
          c.fillStyle = cartographic ? "#839c83" : "#38483e";
          c.fill();
        }
      } else if (!cartographic && ["field", "american_football;soccer", "soccer"].includes(kind)) {
        c.translate(...center);
        c.rotate(frame.angle);
        c.fillStyle = "#ffffff0a";
        for (let u = -100; u < 105; u += 9.144) c.fillRect(u, -100, 4.572, 200);
      }
      c.restore();
    }
}
