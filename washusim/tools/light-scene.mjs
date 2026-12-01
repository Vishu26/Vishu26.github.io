import { readFileSync } from 'node:fs';
import { MeshBasicMaterial, Scene } from '../vendor/three.module.min.js';
import { buildings } from '../src/architecture.js';
import { addLandmarks } from '../src/landmarks.js';
import { setTerrain } from '../src/geometry.js';

export const asset = name => new URL('../assets/' + name, import.meta.url);
export const transparent = new Set(['entryGlazing','curtainGlass','jubelGlass','fritGlass','fence','usFlag','campusFlag']);

export function lightScene() {
  const campus=JSON.parse(readFileSync(asset('campus.json')));
  campus.landscape=JSON.parse(readFileSync(asset('landscape.json')));
  const terrain=readFileSync(asset('terrain.bin')), roofs=readFileSync(asset('roofs.bin'));
  setTerrain({...campus.terrain,cm:new Int16Array(terrain.buffer,terrain.byteOffset,terrain.length/2)});
  campus.roofBuffer=roofs.buffer.slice(roofs.byteOffset,roofs.byteOffset+roofs.length);
  const scene=new Scene();
  const materials=new Proxy({}, {get:(cache,name)=>cache[name]??=new MeshBasicMaterial({name})});
  buildings(scene,campus,materials);
  addLandmarks(scene,materials,campus);
  return {scene,campus};
}
