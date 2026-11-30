import { garagePlan, northUpView } from './map.js';

// Canvas coordinates are in native atlas pixels. Both translations and rotation
// are composed around the student's exact position before reaching the compositor.
export function atlasTransform(px, py, scale, yaw, radius) {
  const a = Math.cos(yaw) * scale, b = Math.sin(yaw) * scale;
  return [a, b, -b, a, radius - a * px + b * py, radius - b * px - a * py];
}

function indoorAtlas(garage) {
  const xs = garage.p.map(p => p[0]), zs = garage.p.map(p => p[1]);
  const bounds = [Math.min(...xs)-2, Math.min(...zs)-2, Math.max(...xs)+2, Math.max(...zs)+2];
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((bounds[2]-bounds[0])*4);
  canvas.height = Math.ceil((bounds[3]-bounds[1])*4);
  const view = northUpView(canvas.width, canvas.height, bounds);
  const ctx = canvas.getContext('2d');
  garagePlan(ctx, garage, view.point, view.k);
  return {canvas, view, pins:garage.access.map(a => a.landing), span:66, label:'↑'};
}

export function createMinimap(root, layer) {
  const clip = root.querySelector('#mini-clip'), host = root.querySelector('#mini-layer');
  const north = root.querySelector('#mini-north'), player = root.querySelector('#mini-player');
  const markers = root.querySelector('#mini-markers');
  const atlases = new Map([[null, {canvas:layer.streets, view:layer.view, span:113, label:'P',
    pins:layer.garages.flatMap(g => g.access.map(a => a.surface))}]]);
  let atlas, deck, pins, width = 0, previous;
  new ResizeObserver(([entry]) => {
    width=entry.contentRect.width;
    const pose=previous;previous=null;
    if(pose)update(...pose);
  }).observe(clip);
  function update(x, z, yaw, facing, level) {
    if (deck !== level || !atlas) {
      if (!atlases.has(level)) atlases.set(level, indoorAtlas(layer.garages[level]));
      deck = level;
      atlas = atlases.get(level);
      host.replaceChildren(atlas.canvas);
      clip.style.background = level == null ? '#e1e5d7' : '#414b44';
      pins = atlas.pins.map(() => {
        const tag = document.createElement('i');
        tag.className = 'mini-access';
        tag.textContent = atlas.label;
        return tag;
      });
      markers.replaceChildren(...pins);
      previous = null;
    }
    if (!width || (previous && previous[0] === x && previous[1] === z &&
        previous[2] === yaw && previous[3] === facing)) return;
    previous = [x, z, yaw, facing, level];
    const radius = width/2, k = width/atlas.span;
    const [px, py] = atlas.view.point([x,z]);
    atlas.canvas.style.transform = `matrix(${atlasTransform(px,py,k/atlas.view.k,yaw,radius)})`;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    north.style.transform = `translate3d(${sin*radius*.84}px,${-cos*radius*.84}px,0)`;
    player.style.transform = `rotate(${yaw-facing}rad)`;
    atlas.pins.forEach(([qx,qz], i) => {
      const dx = (qx-x)*k, dz = (qz-z)*k;
      const hidden = dx*dx+dz*dz > (radius-8)**2;
      if (pins[i].hidden !== hidden) pins[i].hidden = hidden;
      if (!hidden) pins[i].style.transform = `translate3d(${cos*dx-sin*dz}px,${sin*dx+cos*dz}px,0)`;
    });
  }
  return update;
}
