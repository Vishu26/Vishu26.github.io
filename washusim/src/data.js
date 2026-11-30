export const places = [
  {
    id: "brookings",
    name: "Brookings Hall",
    detail: "East End",
    pos: [133, 4.2],
    view: [151, 9.4],
    altitude: 2.7,
    aimHeight: 7.7,
    fov: 49,
    target: [81, -2],
    pin: [81, -2],
    alt: "Brookings Hall framed by autumn trees along the east approach",
  },
  {
    id: "graham",
    name: "Graham Chapel",
    detail: "Chapel Green",
    pos: [-205, -17],
    target: [-250, -26],
    pin: [-251, -26],
    alt: "The limestone-trimmed east window of Graham Chapel",
  },
  {
    id: "olin",
    name: "Olin Library",
    detail: "Central Campus",
    pos: [-124, 1],
    view: [-104, -1],
    target: [-150, -62],
    pin: [-150, -65],
    alt: "The sunlit terraces and glass entrance of Olin Library",
  },
  {
    id: "lopata",
    name: "Lopata Hall",
    detail: "Engineering · Gallery",
    pos: [7.8, -130.57],
    target: [-1.7, -123.75],
    previewTarget: [-31, -127.7],
    view: [-5.5, -124.3],
    altitude: 1.68,
    aimHeight: 2.55,
    fov: 64,
    pin: [-18.4, -125.9],
    alt: "Inside the reconstructed four-story Lopata gallery",
  },
  {
    id: "skinker",
    name: "Skinker MetroLink",
    detail: "Engineering · Green Hall",
    pos: [441.74,-97.60],
    target: [445.73,-128.30],
    view: [446.5,-137.8],
    previewTarget: [400.0,-97.7],
    altitude: 1.76,
    aimHeight: 6.0,
    fov: 42,
    pin: [439.43,-97.90],
    alt: "The curved Danforth Campus sign and Green Hall arch on the walk from Skinker station",
  },
];
let mapPromise;
export function getCampus() {
  return (mapPromise ??= (async () => {
    async function read(file, format) {
      const response = await fetch(`assets/${file}`);
      if (!response.ok) throw new Error(`Could not load ${file}`);
      return response[format]();
    }
    const [data, terrain, roofs, paths, landscape] = await Promise.all([
      read("campus.json", "json"),
      read("terrain.bin", "arrayBuffer"),
      read("roofs.bin", "arrayBuffer"),
      read("map-paths.png", "blob").then(createImageBitmap),
      read("landscape.json","json"),
    ]);
    data.terrain.cm = new Int16Array(terrain);
    data.roofBuffer = roofs;
    data.mapPaths = paths;
    data.landscape = landscape;
    data.lamps.push(...landscape.lamps);
    return data;
  })().catch((e) => {
    mapPromise = null;
    throw e;
  }));
}
