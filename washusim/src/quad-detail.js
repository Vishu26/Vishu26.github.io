// Each photograph has a small texture for the distant view. The bounds are
// the buildings' centers or the extent of the seven inventoried trees, in metres.
const photos = {
  'ridgley-carvings': {west: -7, east: -7, north: -14, south: -14, range: 95},
  'cupples-carvings': {west: 14, east: 14, north: -66, south: -66, range: 85},
  'arboretum-foliage': {west: -93, east: 68, north: -39, south: 47, range: 84},
};

export function initialPhotoName(name) {
  return Object.hasOwn(photos, name) ? `${name}-low` : name;
}

export function streamQuadPhotos(textures, loadImage, now = () => performance.now()) {
  const remaining = new Map(Object.entries(photos).map(([name, site]) => [name, {site, retryAt: 0}]));
  return ({x, z}) => {
    if (!remaining.size) return;
    const time = now();
    for (const [name, state] of remaining) {
      if (time < state.retryAt) continue;
      const {west, east, north, south, range} = state.site;
      const dx = Math.max(west - x, 0, x - east), dz = Math.max(north - z, 0, z - south);
      if (dx * dx + dz * dz > range * range) continue;
      state.retryAt = Infinity;
      loadImage(`assets/materials/${name}.webp`).then(image => {
        // The material and its bump map keep sharing the same Three.js texture.
        textures[name].image = image;
        textures[name].needsUpdate = true;
        remaining.delete(name);
      }).catch(() => { state.retryAt = now() + 30000; });
    }
  };
}
