import * as T from "../vendor/three.module.min.js";
import { ground, seeded, SiteGrid } from "./geometry.js";

const TAU = Math.PI * 2;
const v = (x, y, z) => new T.Vector3(x, y, z);

function meshData() {
  return { points: [], normals: [], uv: [], index: [] };
}
function vertex(part, p, normal, u, v) {
  const id = part.points.length / 3;
  part.points.push(...p.toArray());
  part.normals.push(...normal.toArray());
  part.uv.push(u, v);
  return id;
}
function finish(part) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(part.points, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(part.normals, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(part.uv, 2));
  g.setIndex(part.index);
  g.computeBoundingSphere();
  return g;
}
// Joined rings maintain taper through forks and keep longitudinal bark grain continuous.
function bough(part,centers,radii,sides,flared=false){
  const first=part.points.length/3;
  let previous=null,along=0;
  for(let i=0;i<centers.length;i++){
    const point=centers[i],axis=centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(0,i-1)]).normalize();
    const u=previous?previous.clone().addScaledVector(axis,-previous.dot(axis)).normalize()
      :axis.clone().cross(Math.abs(axis.y)>.92?v(1,0,0):v(0,1,0)).normalize();
    const across=axis.clone().cross(u);previous=u;
    if(i)along+=point.distanceTo(centers[i-1]);
    for(let j=0;j<=sides;j++){
      const angle=TAU*j/sides,n=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across,Math.sin(angle));
      const foot=flared&&i<2?1+(.50-.37*i)*(.5+.5*Math.cos(angle*3+.6)):1;
      vertex(part,point.clone().addScaledVector(n,radii[i]*foot),n,j/sides*Math.max(.20,radii[0]*TAU*4.7),along*4.7);
      if(i&&j){const id=first+i*(sides+1)+j,a=id-sides-2;part.index.push(a,a+1,id-1,a+1,id,id-1);}
    }
  }
}
function limb(part,a,b,radius,tip,sides){bough(part,[a,b],[radius,tip],sides);}
// Curved sprays attach to individual branch tips and keep their world orientation.
function spray(part, center, yaw, width, height, tilt) {
  const u = v(Math.cos(yaw), 0, Math.sin(yaw)), out = v(-u.z, 0, u.x);
  const first = part.points.length / 3;
  for (const [x, y, bend, tx, ty] of [
    [-0.5, -0.43, 0, 0, 0], [0.5, -0.43, 0, 1, 0], [0.5, 0.57, tilt, 1, 1],
    [-0.5, 0.57, tilt, 0, 1], [0, 0.05, tilt / 2 + width * 0.19, 0.5, 0.5],
  ]) {
    const p = center.clone().addScaledVector(u, x * width).addScaledVector(out, bend);
    p.y += y * height;
    const n = out.clone().addScaledVector(u, x * 0.9);
    n.y = 0.65 + y * 0.5;
    vertex(part, p, n.normalize(), tx, ty);
  }
  for (let j = 0; j < 4; j++) part.index.push(first + j, first + (j + 1) % 4, first + 4);
}

// The photograph is masked around one fork, with its cut stem at bottom center.
// Seat that end on a modeled branch and curve the spray away from the trunk.
function twigFork(part,base,yaw,span,tilt){
  const height=span*.79,center=base.clone();
  center.y+=.43*height;
  spray(part,center,yaw,span,height,tilt);
}

function treeShape(kind, seed, tier) {
  const detailed=tier===2, distant=tier===0;
  const rng = seeded(seed), twigs = seeded(seed + 157), foliage = seeded(seed + 303);
  const bark = meshData(), leaf = meshData(), winter = meshData();
  const isShrub = kind === 2, evergreen = kind === 4, columnar = kind === 5;
  const radius = columnar ? 0.18 : evergreen ? 0.26 : isShrub ? 0.57 : 0.42;
  const stem = isShrub ? 0.06 : evergreen ? 0.10 : columnar ? 0.18 : 0.27;
  const lean = v((rng() - .5) * .07, .91, (rng() - .5) * .07);
  const trunkWidth=isShrub?.014:evergreen?.018:kind===1?.018:.022;
  const bend=v((rng()-.5)*.065,0,(rng()-.5)*.065);
  const trunkAt=height=>lean.clone().multiplyScalar(height/lean.y).addScaledVector(bend,Math.sin(Math.PI*height/lean.y));
  const levels=distant?[-.018,stem,.91]:[-.018,.040,stem,stem+.21,.72,.91];
  const widths=distant?[1.24,.70,.07]:[1.28,.89,.72,.49,.27,.064];
  bough(bark,levels.map(trunkAt),widths.map(n=>n*trunkWidth),distant?4:detailed?9:6,!distant);
  const count = evergreen ? 21 : columnar ? 19 : isShrub ? 12 : 17;
  for (let j = 0; j < count; j++) {
    const fraction = (j + .5) / count, angle = j * 2.4 + rng() * .64;
    const height = stem + fraction * (.9 - stem);
    const spread = radius * (.82 + rng() * .33) * (evergreen
      ? 1.13 - .98 * fraction
      : .32 + .68 * Math.sin(Math.PI * (.18 + fraction * .79)));
    const start=trunkAt(height);
    const off = v(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(spread);
    const end = start.clone().add(off);
    end.y += evergreen ? -.015 : (.19 + rng() * .18) * (1 - fraction * .79);
    const elbow=start.clone().lerp(end,evergreen?.44:.53);
    elbow.y-=evergreen?-.01:.068*(1-fraction);
    elbow.x-=Math.sin(angle)*.027;elbow.z+=Math.cos(angle)*.027;
    if(!distant)bough(bark,[start,elbow,end],[Math.max(.003,.014*(1-fraction)),.0058,.0015],detailed?5:3);
    const width = (columnar ? .18 : evergreen ? .23 : isShrub ? .49 : .34) * (1.14 - fraction * .33);
    const size = width * (.86 + foliage() * .25);
    if(evergreen){
      // Shingled boughs reach from the leader to the tips. Narrow the upper
      // whorls with the trunk so distant crowns keep one continuous silhouette.
      const yaw=angle-Math.PI/2,fan=.10+.59*(1-fraction);
      const middle=start.clone().lerp(end,.64);
      spray(leaf,middle,yaw,fan,fan*.67,-spread*.29);
      if(!distant)spray(leaf,end,yaw+.39,fan*.60,fan*.41,-spread*.19);
      continue;
    }
    if(distant){
      // Sample the same crown and branch endpoints as the close tree. Branches
      // remain three-dimensional against the sky even after the leaves fall.
      if(j%3===0){
        limb(bark,start,end,Math.max(.004,.012*(1-fraction)),.0012,3);
        const yaw=angle-Math.PI/2;
        spray(leaf,end,yaw,size*1.65,size*(columnar?1.8:1.36),size*.32);
        twigFork(winter,end,yaw,size*.92,size*.27);
      }
      continue;
    }
    const branches = detailed ? 4 : 2;
    for (let n = 0; n < branches; n++) {
      const spin = angle + (n % 2 ? 1 : -1) * (.52 + Math.floor(n / 2) * .72);
      const tip = end.clone().addScaledVector(v(Math.cos(spin),.52,Math.sin(spin)), size * (.23 + (n % 2) * .12));
      if (detailed) {
        limb(bark, elbow, tip, .0035, .0009, 3);
        for (const side of [-1,1]) {
          const bud = tip.clone().add(v(Math.cos(spin + side*.86)*.043,.053+twigs()*.043,Math.sin(spin+side*.86)*.043));
          limb(bark,tip,bud,.0013,.00025,3);
        }
      } else limb(bark,end,tip,.0021,.0007,3);
      const yaw = spin - Math.PI / 2;
      const tall = size * (evergreen ? .74 : columnar ? 1.34 : 1.0);
      spray(leaf,tip,yaw,size * (detailed ? 1 : 1.23),tall,size * (evergreen ? -.42 : .26));
      if(!detailed || n<3)
        twigFork(winter,tip,yaw+.24*Math.sin(j+n),size*(detailed?.48:.66),size*(.16+.05*(n%2)));
    }
  }
  return { bark: finish(bark), leaf: finish(leaf), winter: finish(winter) };
}

export function vegetation(scene, data, tx,planters=[]) {
  const bark = new T.MeshStandardMaterial({color:0xc6c1b6,map:tx["bark-color"],normalMap:tx["bark-normal"],normalScale:new T.Vector2(.65,.65),roughness:.95});
  const canopy = new T.MeshStandardMaterial({ color: 0xc0cf95, map: tx["oak-spray"], roughness: .93,
    alphaTest: .32, alphaToCoverage: true, side: T.DoubleSide });
  const needles = canopy.clone();
  needles.map = tx["fir-spray"];
  needles.color.set(0xcbd8c1);
  const winterWood=new T.MeshStandardMaterial({color:0xb1aba2,map:tx["dormant-twigs"],roughness:.98,
    alphaTest:.40,alphaToCoverage:true,side:T.DoubleSide});
  winterWood.onBeforeCompile=(s,renderer)=>{
    // The normal opaque pass writes alpha=1 after its alpha test. Preserve
    // subpixel coverage so distant forks let the sky show between fine twigs.
    if(renderer.getContext().getContextAttributes()?.antialias){
      s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',
        'if(diffuseColor.a<.18)discard;')
        .replace('#include <opaque_fragment>',
          'gl_FragColor=vec4(outgoingLight,clamp((diffuseColor.a-.12)*1.08,0.,1.));');
    }
  };
  const bloom={value:0};
  const flowers=[0xeae3cd,0xcd88a5].map(tint=>{
    const mat=canopy.clone(),color=new T.Color(tint);
    mat.onBeforeCompile=shader=>{
      shader.uniforms.bloom=bloom;shader.uniforms.flowerTint={value:color};
      shader.fragmentShader='uniform float bloom; uniform vec3 flowerTint;\n'+shader.fragmentShader.replace(
        '#include <map_fragment>',`#include <map_fragment>
        float petal=smoothstep(.05,.31,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,flowerTint*(.60+.40*petal),bloom*petal);`);
    };
    return mat;
  });
  const rng = seeded(714), obj = new T.Object3D(), sets = new Map(), batches = [];
  let dormant = false, prevX = Infinity, prevZ = Infinity;
  // Closely spaced conifers are clipped foundation plantings beside the paths.
  const conifers=new SiteGrid(3);
  for(const t of data.trees)if(t[2]===4)conifers.add(t,t[0]-2,t[1]-2,t[0]+2,t[1]+2);
  const smallTrees=planters.map(({x,z,high})=>[x,z,1,0,high-.05]);
  for (const [x,z,inventoryKind,blossom=0,planter] of [...data.trees,...smallTrees]) {
    const slender=inventoryKind===6;
    const kind=blossom?1:slender?5:inventoryKind;
    const sapling = x > 130 && z > -140 && z < 100;
    const hedge=kind===4 && conifers.at(x,z).some(t=>(t[0]!==x || t[1]!==z) && (t[0]-x)**2+(t[1]-z)**2<2.0**2);
    const monumentCrabapple=blossom===1 && x>424 && x<429 && z>-131 && z<-123;
    const height = (planter!=null?2.45:monumentCrabapple?2.52:blossom?4.65:slender?7.8:kind === 5 ? 10.4 : hedge ? 1.65 : kind === 4 ? 6.8 : kind === 2 ? 2.4 : kind === 1 ? 5.9 : sapling ? 6.3 : 10.8) * (.78 + .45 * rng());
    obj.position.set(x, planter??ground(x,z), z);
    obj.rotation.y = rng() * TAU;
    const spread=height*(slender ? .50 : 1);
    obj.scale.set(spread * (.91+.20*rng()),height,spread * (.91+.20*rng()));
    obj.updateMatrix();
    const variant = Math.abs(Math.round(x * 11 + z * 7)) % 2;
    const key = `${kind}/${variant}/${blossom}`;
    let set = sets.get(key);
    if (!set) sets.set(key, set = {kind,variant,blossom,trees:[]});
    const shade = .79 + rng() * .24;
    set.trees.push({x,z,matrix:obj.matrix.clone(),color:new T.Color().setRGB(shade,shade*(.94+rng()*.08),shade*.93)});
  }
  const shapes=new Map();
  for (const {kind,variant,blossom,trees} of sets.values()) {
    const tiers = [0,1,2].map((tier) => {
      const key=`${kind}/${variant}/${tier}`;
      if(!shapes.has(key))shapes.set(key,treeShape(kind,87+kind*47+variant*11,tier));
      const shape=shapes.get(key);
      const make = (geometry,material) => {
        const mesh = new T.InstancedMesh(geometry,material,trees.length);
        mesh.castShadow = tier>0;
        mesh.receiveShadow = true;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.boundingSphere=new T.Sphere();
        scene.add(mesh);
        return mesh;
      };
      const summer=blossom?flowers[blossom-1]:kind===4?needles:canopy;
      return {shape,summer,wood:make(shape.bark,bark),leaves:make(shape.leaf,summer)};
    });
    batches.push({kind,trees,tiers});
  }
  function update(position) {
    if (Math.hypot(position.x-prevX,position.z-prevZ)<10) return;
    prevX=position.x; prevZ=position.z;
    for (const {trees,tiers} of batches) {
      const counts=[0,0,0];
      for (const t of trees) {
        const d2=(position.x-t.x)**2 + (position.z-t.z)**2;
        if(d2>395**2)continue;
        const near = d2<40**2 ? 2 : d2<130**2 ? 1 : 0;
        const {wood,leaves} = tiers[near], i = counts[near]++;
        wood.setMatrixAt(i,t.matrix);
        leaves.setMatrixAt(i,t.matrix);
        leaves.setColorAt(i,t.color);
      }
      tiers.forEach(({wood,leaves},n) => {
        for (const mesh of [wood,leaves]) {
          mesh.count = counts[n];
          mesh.visible = mesh.count > 0;
          mesh.instanceMatrix.clearUpdateRanges();
          mesh.instanceMatrix.addUpdateRange(0,counts[n]*16);
          mesh.instanceMatrix.needsUpdate = counts[n]>0;
          mesh.boundingSphere.center.copy(position);
          mesh.boundingSphere.radius=[395,130,40][n]+45;
        }
        if (leaves.instanceColor && counts[n]){
          leaves.instanceColor.clearUpdateRanges();
          leaves.instanceColor.addUpdateRange(0,counts[n]*3);
          leaves.instanceColor.needsUpdate=true;
        }
      });
    }
  }
  function season(month) {
    const bare = month >= 11 || month <= 3;
    canopy.color.set(bare ? 0xb79072 : month === 10 ? 0xd3ad65 : 0xc0cf95);
    bloom.value=month===4?.92:0;
    for(const mat of flowers)mat.color.copy(canopy.color);
    if (bare === dormant) return;
    dormant = bare;
    for (const {kind,tiers} of batches) if (kind !== 4)
      for (const {shape,summer,leaves} of tiers){
        leaves.geometry = bare ? shape.winter : shape.leaf;
        leaves.material = bare ? winterWood : summer;
      }
  }
  return { update, season };
}
