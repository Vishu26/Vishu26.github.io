import * as T from '../vendor/three.module.min.js';
import { ground, contains, Surfaces, seeded } from './geometry.js';
import { streetFurniture } from './street-sites.js';
import { parkedBicycles } from './parked-bicycles.js';
import { buildBusPlaza } from './bus-plaza.js';
import { theatreBorder } from './mallinckrodt.js';

// The paved café terrace west of Jubel's entry court has square shades over the tables.
export const parksideShadeTables=[[202.8,-31.5],[204.05,-26.85]];
export const shadeCorners=[[-1.87,-1.87],[1.87,-1.87],[1.87,1.87],[-1.87,1.87]];
export function shadePoint(x,z,u,v){
  const c=Math.cos(-.124),s=Math.sin(-.124);
  return [x+c*u+s*v,z-s*u+c*v];
}

function borderPlant(){
  const rng=seeded(418),points=[],colors=[];
  for(let i=0;i<19;i++){
    const a=i*2.4+rng()*.38,c=Math.cos(a),s=Math.sin(a),radius=.10+.35*rng();
    const h=.21+.35*rng(),w=.018+.024*rng(),shade=.66+.32*rng();
    const leaf=[[c*.03-s*w,0,s*.03+c*w],[c*.03+s*w,0,s*.03-c*w],
      [c*radius*.58+s*w,h*.88,s*radius*.58-c*w],[c*radius*.58-s*w,h*.88,s*radius*.58+c*w],[c*radius,h,s*radius]];
    for(const j of [0,1,2,0,2,3,3,2,4]){points.push(...leaf[j]);const tone=shade*(j<2?.68:1);colors.push(tone,tone,tone*.89);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}

export function seatingSites(data){
  const names=['South 40 dining terrace','Danforth University Center terrace','Knight Center terrace'];
  const zones=data.seating.map(p=>{
    const x=p.reduce((v,q)=>v+q[0],0)/p.length,z=p.reduce((v,q)=>v+q[1],0)/p.length;
    return {p,name:names[x < -500 ? 0 : x < -300 ? 1 : 2],tables:[]};
  });
  zones.push({name:'Parkside Café terrace',p:[[179.3,-27],[195,-25],[194.4,-20.6],[178.8,-22.5]],tables:[]});
  for(const zone of zones){
    const xs=zone.p.map(q=>q[0]),zs=zone.p.map(q=>q[1]);
    const clear=(x,z)=>[[0,0],[1.1,0],[-1.1,0],[0,1.1],[0,-1.1]].every(([u,v])=>contains(x+u,z+v,zone.p));
    for(let z=Math.min(...zs)+1.25;z<Math.max(...zs);z+=3.15)for(let x=Math.min(...xs)+1.3;x<Math.max(...xs);x+=3.4){if(clear(x,z))zone.tables.push([x,z]);}
  }
  zones.push({name:'Parkside Café · east terrace',p:[[200.3,-34],[208.5,-32.9],[206.1,-23.35],[198.65,-24.5]],
    tables:parksideShadeTables,shaded:true});
  return zones.filter(z=>z.tables.length);
}

function cafeShades(s,m){
  for(const [x,z] of parksideShadeTables){
    const floor=ground(x,z);
    const p=(u,h,v)=>{const [px,pz]=shadePoint(x,z,u,v);return [px,floor+h,pz];};
    s.tube(m.enamel,p(0,.74,0),p(0,2.91,0),.044,10);
    for(let i=0;i<4;i++){
      const [u,v]=shadeCorners[i],[U,V]=shadeCorners[(i+1)%4],e=p(u,2.87,v),next=p(U,2.87,V);
      s.tri(m.awningCanvas,p(0,2.99,0),e,next);
      s.tube(m.enamel,e,next,.023,8);
      s.tube(m.enamel,p(0,2.89,0),e,.022,8);
      s.tube(m.enamel,p(0,2.1,0),p(u*.68,2.91,v*.68),.025,8);
    }
  }
}
function warningStrips(surfaces, strips){
  if(!strips?.length)return;
  // One real-size truncated dome per texture repeat. Mipmaps blend the dots at walking distance.
  const size=64,albedo=new Uint8Array(size*size*4),normal=new Uint8Array(albedo.length);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size-.5,v=(y+.5)/size-.5,r=Math.hypot(u,v),i=4*(y*size+x);
    const slope=r>.106&&r<.225?.70:0,tone=r<.225?1:.92;
    const n=new T.Vector3(slope*u/(r||1),slope*v/(r||1),1).normalize();
    albedo.set([149*tone,102*tone,78*tone,255],i);
    normal.set([(n.x+1)*127.5,(n.y+1)*127.5,(n.z+1)*127.5,255],i);
  }
  function repeat(bytes){
    const map=new T.DataTexture(bytes,size,size);
    map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
    map.anisotropy=4;map.needsUpdate=true;return map;
  }
  const color=repeat(albedo);color.colorSpace=T.SRGBColorSpace;
  const plate=new T.MeshStandardMaterial({map:color,normalMap:repeat(normal),roughness:.78,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  plate.userData.castShadow=false;
  for(const [x,z,yaw,surface=ground] of strips){
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    const point=(u,v)=>{
      const px=x+cs*u+sn*v,pz=z-sn*u+cs*v;
      return [px,surface(px,pz)+.013,pz];
    };
    for(let j=0;j<4;j++){
      const a=-.78+j*.39,b=a+.39;
      surfaces.quad(plate,point(a,.30),point(b,.30),point(b,-.30),point(a,-.30),
        [j*6.5,0,(j+1)*6.5,0,(j+1)*6.5,10,j*6.5,10]);
    }
  }
}
export function outdoorFurniture(scene,data,m,bus=null){
  const geometries={box:new T.BoxGeometry(),round:new T.CylinderGeometry(.5,.5,1,18),plant:borderPlant()};
  const batches=new Map(),matrix=new T.Matrix4(),parent=new T.Matrix4(),quat=new T.Quaternion(),pos=new T.Vector3(),size=new T.Vector3(),rotation=new T.Euler(0,0,0,'YXZ');
  function instance(shape,mat,x,y,z,w,h,d,yaw=0,tilt=0){
    quat.setFromEuler(rotation.set(tilt,yaw,0,'YXZ'));matrix.compose(pos.set(x,y,z),quat,size.set(w,h,d)).premultiply(parent);
    const e=matrix.elements,id=shape+mat.id+'/'+Math.floor(e[12]/64)+'/'+Math.floor(e[14]/64);
    if(!batches.has(id))batches.set(id,{shape,mat,items:[]});batches.get(id).items.push(matrix.clone());
  }
  function at(x,z,yaw,height=ground(x,z)){parent.makeRotationY(yaw).setPosition(x,height,z);}
  const slat=m.wood.clone();slat.color.set(0x987552);const green=m.metal.clone();green.color.set(0x426058);
  const hydrant=m.metal.clone();hydrant.color.set(0x95503d);
  const beacon=m.enamel.clone();beacon.color.set(0x61839f);beacon.emissive.set(0x397bd9);beacon.emissiveIntensity=.84;
  const seat=(...a)=>instance('box',slat,...a),metal=(...a)=>instance('box',m.metal,...a),round=(mat,...a)=>instance('round',mat,...a);
  for(const [x,z,scale] of data.landscape.plantings){
    at(x,z,0);instance('plant',m.borderPlants,0,-.018,0,scale,scale,scale,x+z);
  }
  for(const [type,x,z] of data.landscape.fixtures){
    at(x,z,-.125);
    if(type==='waste_basket'||type==='recycling'){
      const shell=type==='recycling'?green:m.metal;
      round(shell,0,.43,0,.54,.78,.54);round(m.rail,0,.826,0,.565,.046,.565);
      round(m.recess,0,.852,0,.33,.012,.33);round(m.metal,0,.055,0,.46,.075,.46);
      for(let i=0;i<12;i++){const a=i*Math.PI/6;metal(.27*Math.sin(a),.43,.27*Math.cos(a),.022,.67,.017,a);}
    }else if(type==='drinking_water'){
      round(green,0,.47,0,.26,.92,.26);round(m.rail,.065,.93,0,.40,.085,.33);
      round(m.recess,.08,.975,0,.26,.01,.22);round(m.rail,.21,1.005,0,.046,.095,.046);
    }else if(type==='bicycle_repair_station'){
      instance('box',green,0,.59,0,.16,1.15,.19);round(m.metal,0,.033,0,.36,.066,.36);
      for(const dx of [-.10,.10])metal(dx,1.11,.17,.035,.037,.59);
      metal(.21,.43,0,.073,.82,.073);metal(.21,.85,0,.26,.035,.045);
    }else if(type==='bbq'){
      metal(0,.45,0,.13,.82,.13);metal(0,.89,0,.62,.18,.45);metal(0,1.02,-.21,.62,.20,.034);
      for(let i=0;i<10;i++)metal((i-4.5)*.056,.985,0,.016,.017,.39);
    }else if(type==='bollard'||type==='folding_bollard'){
      const height=type==='bollard'?.84:.68;
      round(m.rail,0,.025,0,.19,.05,.19);
      round(m.metal,0,height/2,0,.115,height,.115);
      round(m.curb,0,height-.095,0,.118,.041,.118);
      round(m.metal,0,height+.008,0,.114,.016,.114);
    }else if(type==='fire_hydrant'){
      round(hydrant,0,.32,0,.195,.62,.195);
      for(const [y,d,h] of [[.09,.26,.055],[.54,.25,.05],[.66,.22,.1],[.74,.13,.06],[.79,.06,.04]])
        round(hydrant,0,y,0,d,h,d);
      for(const yaw of [0,Math.PI/2,-Math.PI/2]){
        instance('round',hydrant,.132*Math.sin(yaw),.40,.132*Math.cos(yaw),.123,.12,.123,yaw,Math.PI/2);
        instance('round',m.rail,.19*Math.sin(yaw),.40,.19*Math.cos(yaw),.10,.025,.10,yaw,Math.PI/2);
      }
    }else if(type==='blue_light_phone'){
      instance('box',green,0,1.08,0,.24,2.13,.20);
      instance('box',m.rail,0,1.18,.106,.15,.32,.022);
      instance('box',hydrant,0,1.11,.123,.047,.045,.016);
      for(let i=0;i<4;i++)metal(0,1.23+i*.018,.124,.075,.007,.008);
      round(beacon,0,2.21,0,.13,.17,.13);round(m.metal,0,2.302,0,.16,.027,.16);
    }
  }
  const racks=[...data.racks];
  for(const [kind,x,z,yaw,length,width] of data.landscape.canopies){
    at(x,z,yaw);const pitch=.10,half=width/2,edge=2.35;
    for(const side of [-1,1]){
      const y=edge+half*Math.tan(pitch)*.5;
      instance('box',m.roofMembrane,0,y,side*half/2,length,.09,half/Math.cos(pitch),0,side*pitch);
      metal(0,edge-.075,side*(half-.13),length,.13,.085);
      for(const u of [-1,1])metal(u*(length/2-.28),edge/2,side*(half-.26),.078,edge,.078);
    }
    if(kind==='Covered_Bike_Rack'){
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const occupied=data.racks.some(([px,pz,angle,n])=>Array.from({length:n},(_,i)=>{
        const u=(i-(n-1)/2)*1.04,dx=px+Math.cos(angle)*u-x,dz=pz-Math.sin(angle)*u-z;
        return Math.abs(dx*c-dz*s)<length/2 && Math.abs(dx*s+dz*c)<half;
      }).some(Boolean));
      if(!occupied)racks.push([x+s*half*.40,z+c*half*.40,yaw,Math.max(2,Math.floor((length-.75)/1.04))]);
    }
  }
  for(const [x,z,yaw,width,back] of data.benches){
    const n=Math.max(1,Math.ceil(width/2.3)),segment=width/n;
    for(let k=0;k<n;k++){
      const offset=(k+.5-n/2)*segment;at(x+Math.cos(yaw)*offset,z-Math.sin(yaw)*offset,yaw);
      for(let j=0;j<6;j++)seat(0,.445,(j-2.5)*.081,segment-.018,.050,.070);
      if(back)for(let j=0;j<4;j++)seat(0,.57+j*.082,-.235-j*.011,segment-.018,.067,.05,0,-.12);
      for(const side of [-1,1]){
        const dx=side*segment*.34;metal(dx,.238,0,.066,.39,.10);metal(dx,.055,0,.14,.075,.44);metal(dx,.405,0,.09,.058,.5);
        if(back){metal(dx,.626,-.256,.047,.49,.05,0,-.12);metal(dx,.53,.17,.044,.17,.043);metal(dx,.625,0,.045,.046,.38);}
      }
    }
  }
  for(const [x,z] of data.tables){at(x,z,-.12);for(let j=0;j<7;j++)seat(0,.744,(j-3)*.106,1.8,.058,.095);
    for(const dx of [-.61,.61]){metal(dx,.43,0,.07,.10,1.52);for(const side of [-1,1])metal(dx,.37,side*.47,.07,.76,.08,0,side*.48);}
    for(const side of [-1,1])for(const dz of [-.063,.063])seat(0,.445,side*.67+dz,1.82,.058,.112);
  }
  for(const zone of seatingSites(data))for(const [x,z] of zone.tables){at(x,z,-.12,zone.name==='South 40 dining terrace'?data.landscape.terrace?.level:undefined);round(zone.shaded?m.rail:slat,0,.745,0,1.02,.055,1.02);round(m.rail,0,.365,0,.085,.72,.085);round(m.metal,0,.038,0,.51,.06,.51);
    for(let j=0;j<3;j++){const a=j*Math.PI*2/3+.22,dx=Math.sin(a)*.9,dz=Math.cos(a)*.9;
      round(green,dx,.44,dz,.43,.04,.43);instance('box',green,dx+Math.sin(a)*.205,.66,dz+Math.cos(a)*.205,.38,.33,.047,a,-.12);
      for(const u of [-.14,.14])for(const v of [-.13,.13])round(m.rail,dx+u,.22,dz+v,.027,.43,.027);
    }
  }
  const hoops=new Surfaces();for(const [x,z,yaw,n] of racks){const c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<n;i++){const u=(i-(n-1)/2)*1.04,px=x+c*u,pz=z-s*u;const h=ground(px,pz);const profile=[[-.43,0],[-.43,.62],[-.40,.73],[-.32,.8],[-.23,.82],[.23,.82],[.32,.8],[.4,.73],[.43,.62],[.43,0]];
      const p=profile.map(([v,y])=>[px+s*v,h+y,pz+c*v]);for(let k=1;k<p.length;k++)hoops.tube(m.rail,p[k-1],p[k],.025,6);
    }
  }
  const furniture=new T.Group(),strips=[...data.landscape.tactile];
  const theatre=data.buildings.find(b=>b.name==='Mallinckrodt Student Center');
  if(theatre)theatreBorder(hoops,m,theatre.p,([x,y,z],scale)=>{
    at(x,z,0,y);instance('plant',m.borderPlants,0,0,0,scale,scale,scale,x+z);
  });
  if(bus){
    buildBusPlaza(hoops,m,bus);
    for(const u of [2.1,3.66])strips.push([...bus.point(u,-3.44),bus.yaw,(x,z)=>bus.deck(...bus.local(x,z))+.012]);
  }
  warningStrips(hoops,strips);
  streetFurniture(hoops,data.landscape.streetSites||[],m);cafeShades(hoops,m);hoops.finish(furniture);
  const updateBikes=parkedBicycles(scene,data.landscape.bicycles||[]);
  for(const {shape,mat,items} of batches.values()){const mesh=new T.InstancedMesh(geometries[shape],mat,items.length);items.forEach((v,i)=>mesh.setMatrixAt(i,v));mesh.castShadow=mesh.receiveShadow=true;furniture.add(mesh);}
  scene.add(furniture);
  const bounds=furniture.children.map(mesh=>{
    const shape=mesh.isInstancedMesh?mesh:mesh.geometry;
    shape.computeBoundingSphere();
    return {mesh,sphere:shape.boundingSphere};
  });
  let px=Infinity,pz=Infinity;
  return ({x,z})=>{
    if((px-x)**2+(pz-z)**2<25)return;
    px=x;pz=z;
    updateBikes({x,z});
    for(const {mesh,sphere} of bounds)mesh.visible=(sphere.center.x-x)**2+(sphere.center.z-z)**2<(160+sphere.radius)**2;
  };
}
