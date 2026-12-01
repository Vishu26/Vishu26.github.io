import { clamp, seeded } from './geometry.js';
import { TAU, v, meshData, vertex, bough, finish, twigFork } from './tree-mesh.js';

// The planting positions are the existing WashU inventory records. Heights,
// trunk diameters at breast height, and E-W / N-S crown diameters are metres.
const sites=new Map();
function specimen(x,z,species,seed,height,dbh,eastWest,northSouth){
  sites.set(`${x},${z}`,{species,seed,height,dbh,eastWest,northSouth});
}
// Arbor Walk #153 and the three other young Brookings grafts. The inventory
// has no dimensions for these. Their modeled sizes follow the site photograph.
specimen(67.41,-29.28,'basswood',153,4.15,.081,2.57,2.72);
specimen(62.04,20.05,'basswood',154,3.88,.075,2.48,2.27);
specimen(2.34,-38.64,'basswood',155,4.32,.086,2.77,2.58);
specimen(-4.88,11.44,'basswood',156,4.02,.079,2.39,2.61);
// Arbor Walk #13 (2024), #18 (2023) and #80 (2023).
specimen(-27.81,-33.75,'poplar',13,24.22,.65,15.38,15.80);
specimen(48.77,46.29,'walnut',18,28.5,.78,21.7,15.3);
specimen(-92.14,-4.32,'oak',80,20.09,.724,12.4,16.0);
export const arborSpecimen=(x,z)=>sites.get(`${x},${z}`);

const forms={
  basswood:{tile:0,fork:.31,leaders:4,sweep:.30,tip:.18},
  poplar:{tile:1,fork:.24,leaders:6,sweep:.30,tip:.21},
  walnut:{tile:2,fork:.32,leaders:5,sweep:.64,tip:.095},
  oak:{tile:3,fork:.18,leaders:5,sweep:.72,tip:.14},
};

// A curved shoot extends from a real twig in three dimensions. Two texture
// scales retain distinct individual leaves near a player and a canopy at range.
function leafyShoot(part,base,dir,length,width,twist,tile,coarse){
  const axis=dir.clone().normalize(),cross=axis.clone().cross(v(0,1,0)).normalize().applyAxisAngle(axis,twist);
  const normal=cross.clone().cross(axis).normalize();if(normal.y<0)normal.negate();
  const first=part.points.length/3;
  for(const [u,t,bend] of [[0,0,0],[1,0,0],[1,1,.075],[0,1,.075],[.5,.51,.14]]){
    const p=base.clone().addScaledVector(axis,length*t).addScaledVector(cross,(u-.5)*width).addScaledVector(normal,bend*width);
    const n=normal.clone().addScaledVector(cross,(u-.5)*.72);n.y+=.65;
    vertex(part,p,n.normalize(),(tile+.004+u*.992)/4,((coarse?0:1)+.004+t*.992)/2);
  }
  for(let i=0;i<4;i++)part.index.push(first+i,first+(i+1)%4,first+4);
}

export function specimenShape(tree,tier){
  const {species,seed,height:h,dbh,eastWest:ew,northSouth:ns}=tree,form=forms[species];
  const wood=meshData(),leaf=meshData(),winter=meshData(),rng=seeded(seed*191+97);
  const low=tier===0,close=tier===2,young=species==='basswood',branchSides=close?7:low?3:5;
  const R=dbh/2,angle0=rng()*TAU,lean=v((rng()-.5)*ew*.12,0,(rng()-.5)*ns*.12);
  const polar=(a,r,y)=>v(Math.cos(a)*r*ew*.5,y*h,Math.sin(a)*r*ns*.5);
  const bole=y=>lean.clone().multiplyScalar(y*y).add(v(0,y*h,0));
  const segment=(points,radii,sides=branchSides,flare=false)=>bough(wood,points,radii,sides,flare,.72);
  const fork=form.fork,leaderTop=species==='poplar'?.95:young?.87:.72;
  // The DBH ring is independent of the basal flare and crown envelope.
  const levels=[-.12/h,.18/h,1.37/h,fork+.085,(fork+leaderTop)/2,leaderTop].sort((a,b)=>a-b);
  const radius=y=>y<=0?1.4*R:y*h<=.18?1.22*R:y<=1.37/h?R:R*Math.max(.055,1-(y-1.37/h)/(leaderTop-1.37/h));
  segment(levels.map(bole),levels.map(radius),low?6:close?14:9,true);
  const leaders=form.leaders,small=young?.56:Math.max(1.45,Math.min(2.5,ew*.135));
  const limbs=young?4:6,twigs=young?3:5;
  for(let i=0;i<leaders;i++){
    const az=angle0+TAU*(i+rng()*.38)/leaders,bias=.85+rng()*.24;
    const split=fork+.145*(i/leaders),start=bole(split);
    const elbow=polar(az-.17,.18*bias,split+.125),knee=polar(az+.10,.40*bias,split+.24);
    const head=polar(az+.21,form.sweep*bias,.83+rng()*.085);
    segment([start,elbow,knee,head],[R*(.53+rng()*.13),R*.50,R*.36,R*.045]);
    for(let j=0;j<limbs;j++){
      const level=(j+.32)/limbs,a=az+(j%2?1:-1)*(.23+.43*rng());
      const source=j<limbs/2?elbow.clone().lerp(knee,level):knee.clone().lerp(head,level*.84);
      const reach=(.87+.11*Math.sin(level*Math.PI)-level*level*(1-form.tip))*(.9+rng()*.13)*bias;
      const y=fork+.14+level*(.94-fork-.14)+.065*rng();
      const outside=polar(a,reach,y),knuckle=source.clone().lerp(outside,.62);
      knuckle.y-=small*(species==='oak'?.50:.16);
      segment([source,knuckle,outside],[R*(.23-.14*level),R*.115,R*.026],low?3:5);
      for(let t=0;t<twigs;t++){
        const spin=a+(t-(twigs-1)/2)*.48+(rng()-.5)*.47;
        const side=polar(spin,.13+rng()*.14,0);side.y=small*(-.15+.70*rng());
        const tip=outside.clone().add(side),join=knuckle.clone().lerp(outside,.35+.52*t/(twigs-1));
        if(!low||t%2===0)segment([join,tip],[R*.069,R*.009],3);
        const textureRng=seeded(seed+((i*6+j)*5+t)*83);
        // All distance tiers consume the same branch scaffold. At a distance
        // broad sprigs cover adjacent twigs, leaving the same gaps between limbs.
        if(low && t%2)continue;
        const sprays=low?2:young?(close?3:2):(close?7:4);
        for(let k=0;k<sprays;k++){
          const yaw=spin+(k-2)*.91+textureRng()*.48;
          const dir=v(Math.cos(yaw),.16+.98*textureRng(),Math.sin(yaw));
          const attach=join.clone().lerp(tip,(k+.8)/(sprays+.12));
          const length=small*(.72+.48*textureRng())*(low?1.40:close?1:1.13);
          leafyShoot(leaf,attach,dir,length,length*(.77+.26*textureRng()),(textureRng()-.5)*1.4,form.tile,!young||low);
          if(close&&k%2===0){
            const bud=attach.clone().addScaledVector(dir.normalize(),length*.64);
            segment([attach,bud],[R*.021,R*.003],3);
            twigFork(winter,bud,yaw+.7,length*.71,.18*length);
          }
        }
        if(!close)twigFork(winter,tip,spin,small*(low?1.23:.98),small*.19);
      }
    }
  }
  // Fit the leafy envelope to the measured compass axes while preserving the
  // trunk diameter below the crown. Positions stay in world-space metres.
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,top=0;
  for(let i=0;i<leaf.points.length;i+=3){const x=leaf.points[i],y=leaf.points[i+1],z=leaf.points[i+2];
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);top=Math.max(top,y);}
  const sx=ew/(maxX-minX),sz=ns/(maxZ-minZ),pivot=Math.max(1.4,h*fork*.65),sy=(h-pivot)/(top-pivot);
  for(const part of [wood,leaf,winter])for(let i=0;i<part.points.length;i+=3){
    const y=part.points[i+1],blend=clamp((y-pivot)/Math.max(.36,h*.10),0,1);
    part.points[i]*=1+(sx-1)*blend;part.points[i+1]=y>pivot?pivot+(y-pivot)*sy:y;part.points[i+2]*=1+(sz-1)*blend;
  }
  return {bark:finish(wood),leaf:finish(leaf),winter:finish(winter)};
}
