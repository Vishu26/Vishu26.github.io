import * as T from '../vendor/three.module.min.js';
import {ground} from './geometry.js';

const paint=[0x516d65,0x873f43,0x496376,0xb49767,0x4c5350,0x86979b];
const rubber=0x292b28,alloy=0xb2b6af,dark=0x434947;
const rear=-.51,front=.55,radius=.338;

// Bake one indexed, vertex-colored model for each frame style and distance.
// A campus full of parked bicycles shares these models and their one material.
function model(style,near){
  const pos=[],norm=[],colors=[],indices=[],identity=new T.Matrix4(),tint=new T.Color();
  function part(geometry,color,transform=identity){
    geometry.applyMatrix4(transform);
    const start=pos.length/3,attrs=geometry.attributes;tint.set(color);
    for(let i=0;i<attrs.position.count;i++){
      pos.push(attrs.position.getX(i),attrs.position.getY(i),attrs.position.getZ(i));
      norm.push(attrs.normal.getX(i),attrs.normal.getY(i),attrs.normal.getZ(i));
      colors.push(tint.r,tint.g,tint.b);
    }
    for(const i of geometry.index?.array||Array.from({length:attrs.position.count},(_,i)=>i))indices.push(start+i);
    geometry.dispose();
  }
  function pipe(a,b,r,color,sides=near?7:5){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),delta=B.clone().sub(A);
    const g=new T.CylinderGeometry(r,r,delta.length(),sides,1,true);
    const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    part(g,color,new T.Matrix4().compose(A.lerp(B,.5),rotation,new T.Vector3(1,1,1)));
  }
  function cube(x,y,z,w,h,d,color){part(new T.BoxGeometry(w,h,d).translate(x,y,z),color);}
  function rim(z,y,r,thickness,color,arc=Math.PI*2,start=0,x=0){
    part(new T.TorusGeometry(r,thickness,near?7:4,near?32:18,arc).rotateZ(start).rotateY(Math.PI/2).translate(x,y,z),color);
  }
  const frame=paint[style],city=style%3===1,sport=style%3===0;
  for(const z of [rear,front]){
    rim(z,radius,radius-.022,.022,rubber);
    if(near)rim(z,radius,radius-.05,.009,alloy);
    pipe([-.052,radius,z],[.052,radius,z],.025,dark);
    const count=near?20:6;
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count,b=a+(i%2?.6:-.6);
      pipe([i%2?.032:-.032,radius+.02*Math.sin(b),z+.02*Math.cos(b)],
        [0,radius+(radius-.043)*Math.sin(a),z+(radius-.043)*Math.cos(a)],near?.003:.0045,alloy,3);
    }
    if(near&&city)rim(z,radius,radius+.009,.013,alloy,Math.PI*1.08,-.12);
  }
  const crank=[0,.312,-.055],seat=[0,.791,-.19],head=[0,.788,.344],fork=[0,.673,.388];
  pipe(crank,seat,.023,frame);pipe(crank,fork,.030,frame);pipe(fork,head,.031,frame);
  pipe(city?[0,.478,-.099]:seat,head,.023,frame);
  for(const sign of [-1,1]){
    const dropout=[sign*.046,radius,rear];pipe(dropout,seat,.012,frame);
    pipe(dropout,crank,.014,frame);pipe([sign*.042,radius,front],fork,.016,frame);
  }
  pipe(seat,[0,.875,-.211],.017,alloy);
  const saddle=new T.SphereGeometry(1,12,8).scale(.085,.028,.14).translate(0,.89,-.215);
  part(saddle,style===3?0x664938:rubber);
  pipe(head,[0,.889,.332],.017,alloy);pipe([0,.889,.332],[0,.91,.40],.016,dark);
  const reach=sport?.17:.27;
  pipe([-reach,.91,.40],[reach,.91,.40],.013,alloy);
  for(const side of [-1,1]){
    const u=side*reach,end=[u,city?.944:.912,.304];pipe([u,.91,.40],end,.017,rubber);
    if(sport){pipe([u,.91,.40],[u,.858,.467],.018,rubber);pipe([u,.858,.467],[u,.81,.414],.018,rubber);}
    if(near){
      pipe([u*.8,.905,.394],[u*.9,.856,.352],.007,alloy);
      pipe([u*.66,.89,.395],[u*.68,.69,.401],.004,rubber,4);
      pipe([u*.68,.69,.401],[0,.61,.448],.004,rubber,4);
    }
    const pedal=[side*.063,.312+side*.126,-.055+side*.075];
    pipe([side*.063,.312,-.055],pedal,.011,alloy);cube(side*.105,pedal[1],pedal[2],.090,.024,.067,rubber);
  }
  if(near){
    rim(-.055,.312,.083,.011,dark,2*Math.PI,0,.055);
    for(const h of [-1,1])pipe([.056,.312+.078*h,-.055],[.056,radius+.030*h,rear],.0055,dark,4);
    // The shackle crosses the rack's top and the seat tube. The crossbar closes it on the bicycle side.
    for(const z of [-.193,-.105])pipe([-.17,.849,z],[.051,.762,z],.009,rubber);
    pipe([-.17,.849,-.193],[-.17,.849,-.105],.009,rubber);pipe([.051,.762,-.209],[.051,.762,-.089],.014,dark);
    cube(0,.81,-.301,.032,.033,.015,0xb64e43);
  }
  if(city){
    for(const x of [-.064,.064]){
      pipe([x,.708,-.697],[x,.708,-.301],.010,alloy);
      pipe([x,.708,-.657],[x*.75,radius,rear],.008,alloy);
    }
    for(const z of [-.66,-.51,-.34])pipe([-.064,.708,z],[.064,.708,z],.009,alloy);
  }
  const g=new T.BufferGeometry();g.setIndex(indices);
  for(const [k,v] of [['position',pos],['normal',norm],['color',colors]])g.setAttribute(k,new T.Float32BufferAttribute(v,3));
  return g;
}

export function bikeBarrier([x,z,yaw],add){
  const s=Math.sin(yaw),c=Math.cos(yaw);
  add(x-.72*s,z-.72*c,x+.75*s,z+.75*c,.17);
}
export function parkedBicycles(scene,bikes){
  if(!bikes.length)return ()=>{};
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:.24});
  const obj=new T.Object3D(),batches=[];
  for(let style=0;style<paint.length;style++){
    const sites=bikes.filter(b=>b[3]===style).map(([x,z,yaw])=>{
      const s=Math.sin(yaw),c=Math.cos(yaw),low=ground(x+rear*s,z+rear*c),high=ground(x+front*s,z+front*c);
      obj.position.set(x,low-rear*(high-low)/(front-rear)+.002,z);
      obj.rotation.set(-Math.atan2(high-low,front-rear),yaw,.046,'YXZ');obj.updateMatrix();
      return {x,z,matrix:obj.matrix.clone()};
    });
    if(!sites.length)continue;
    const tiers=[true,false].map(near=>{
      const mesh=new T.InstancedMesh(model(style,near),mat,sites.length);
      mesh.name='Parked bicycles';mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.castShadow=near;mesh.receiveShadow=true;scene.add(mesh);return mesh;
    });
    batches.push({sites,tiers});
  }
  return ({x,z})=>{
    for(const {sites,tiers} of batches){
      const counts=[0,0];
      for(const site of sites){
        const d=(site.x-x)**2+(site.z-z)**2;
        if(d>105**2)continue;
        const level=d<31**2?0:1;tiers[level].setMatrixAt(counts[level]++,site.matrix);
      }
      tiers.forEach((mesh,i)=>{
        mesh.count=counts[i];mesh.visible=counts[i]>0;
        if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
      });
    }
  };
}
