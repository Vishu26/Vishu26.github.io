import * as T from '../vendor/three.module.min.js';
import { Surfaces } from './geometry.js';

// Cross sections run from the rear bumper to the hood. The upper sections form
// separate windshields and a roof rather than one rectangular cabin.
export function parkedCars(scene,cars,floor,m){
  const shell=new Surfaces();
  const colors=[0x514143,0xc1bfad,0x344a51,0x888e95,0xdddcd3,0x36403e].map(color=>new T.MeshStandardMaterial({color,metalness:.38,roughness:.32,side:T.DoubleSide}));
  const glass=new T.MeshStandardMaterial({color:0x374b4b,metalness:.33,roughness:.21,side:T.DoubleSide});
  const tyre=new T.MeshStandardMaterial({color:0x242724,roughness:.91});const red=new T.MeshStandardMaterial({color:0x8e322a,roughness:.23});
  const wheelGeo=new T.CylinderGeometry(.31,.31,.18,16).rotateZ(Math.PI/2),rimGeo=new T.CylinderGeometry(.205,.205,.189,12).rotateZ(Math.PI/2);
  const wheels=new T.InstancedMesh(wheelGeo,tyre,cars.length*4),rims=new T.InstancedMesh(rimGeo,m.rail,cars.length*4);let count=0;
  cars.forEach((car,i)=>{
    const [x,z,yaw]=car,c=Math.cos(yaw),s=Math.sin(yaw),paint=colors[i%colors.length],wagon=i%3===1;
    const at=(u,y,v)=>[x+u*c+v*s,floor+y,z-u*s+v*c];
    const band=(y1,y2,v1,v2,u1,u2)=>[at(-u1,y1,v1),at(u1,y1,v1),at(u2,y2,v2),at(-u2,y2,v2)];
    function loft(sections,cap,top){const rows=sections.map(([v,w,b,t])=>[at(-w+.06,b,v),at(w-.06,b,v),at(w,t-.08,v),at(w-.07,t,v),at(-w+.07,t,v),at(-w,t-.08,v)]);
      for(let j=1;j<rows.length;j++)for(let k=0;k<6;k++)shell.quad(k===3?top:cap,rows[j-1][k],rows[j-1][(k+1)%6],rows[j][(k+1)%6],rows[j][k]);
      for(const row of [rows[0],rows.at(-1)])for(let k=1;k<row.length-1;k++)shell.tri(cap,row[0],row[k],row[k+1]);}
    loft([[-2.15,.77,.35,.78],[-1.94,.87,.27,.88],[-.85,.91,.29,.94],[.9,.91,.29,.91],[1.71,.87,.32,.83],[2.12,.79,.36,.70]],paint,paint);
    const back=wagon?-1.79:-1.43,high=wagon?1.54:1.43,rear=wagon?-1.37:-.77;
    shell.quad(glass,...band(.90,high,back,rear,.8,.67));shell.quad(paint,...band(high,high-.035,rear,.42,.67,.65));shell.quad(glass,...band(high-.035,.90,.42,1.03,.65,.81));
    for(const side of [-1,1]){
      const a=at(side*.80,.9,back),b=at(side*.67,high,rear),d=at(side*.65,high-.035,.42),e=at(side*.81,.9,1.03);shell.quad(glass,a,b,d,e);
      for(const [lo,hi] of [[a,b],[at(side*.818,.90,-.13),at(side*.66,high-.01,-.11)],[e,d]])shell.tube(paint,lo,hi,.042,5);
      for(const v of [-1.30,1.31]){const obj=new T.Object3D();obj.position.fromArray(at(side*.845,.32,v));obj.rotation.y=yaw;obj.updateMatrix();wheels.setMatrixAt(count,obj.matrix);rims.setMatrixAt(count++,obj.matrix);}
      shell.quad(m.enamel,at(side*.73,.64,2.126),at(side*.47,.64,2.126),at(side*.48,.73,2.112),at(side*.73,.72,2.112));
      shell.quad(red,at(side*.74,.63,-2.154),at(side*.5,.63,-2.154),at(side*.5,.74,-2.154),at(side*.74,.74,-2.154));
    }
  });shell.finish(scene);scene.add(wheels,rims);
}
