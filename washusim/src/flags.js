import * as T from '../vendor/three.module.min.js';

// Work in metres from the halyard. Integrate unit tangents so a gust can lift
// or turn the fly without changing the length of the cloth or moving the hoist.
export function towerFlags(scene, mounts) {
  const width=1.86, height=1.02, cols=16, rows=5, ds=width/cols;
  let bearing=0, speed=0, targetBearing=0, targetSpeed=0, last=null;
  const flags=mounts.map(({position,material},i)=>{
    const geometry=new T.PlaneGeometry(width,height,cols,rows);
    geometry.attributes.position.setUsage(T.DynamicDrawUsage);
    geometry.attributes.normal.setUsage(T.DynamicDrawUsage);
    geometry.boundingSphere=new T.Sphere(new T.Vector3(),width+height+.1);
    const mesh=new T.Mesh(geometry,material);
    mesh.name=i?'Brookings university flag':'Brookings United States flag';
    mesh.position.copy(position);
    mesh.receiveShadow=true;
    scene.add(mesh);
    return geometry;
  });
  function weather(report){
    targetSpeed=Math.min(18,Math.max(0,report?.windSpeed||0));
    if(targetSpeed>.15&&Number.isFinite(report?.windDirection))
      targetBearing=report.windDirection*Math.PI/180+Math.PI;
    if(last===null){bearing=targetBearing;speed=targetSpeed;}
  }
  function frame(t){
    const dt=last===null?0:Math.min(2,Math.max(0,t-last));
    last=t;
    const gain=1-Math.exp(-dt*.95);
    bearing+=Math.atan2(Math.sin(targetBearing-bearing),Math.cos(targetBearing-bearing))*gain;
    speed+=(targetSpeed-speed)*gain;
    const force=speed/(speed+2.5);
    for(const [i,g] of flags.entries()){
      const pos=g.attributes.position;
      for(let row=0;row<=rows;row++){
        const v=row/rows;
        let x=.055*Math.sin(bearing),z=-.055*Math.cos(bearing),y=-height*v;
        pos.setXYZ(row*(cols+1),x,y,z);
        for(let j=1;j<=cols;j++){
          const u=(j-.5)/cols, phase=u*8.5-t*(1.0+force*4)+i*1.73+v*.62;
          const yaw=bearing+(.32+.48*force)*Math.sin(phase)*Math.sqrt(u)+.17*Math.sin(phase*.57+v*2);
          const dip=(1.30-1.20*force)*Math.min(1,.48+3*u)+.13*Math.sin(phase+.7)*u;
          const reach=ds*Math.cos(dip);
          x+=reach*Math.sin(yaw);z-=reach*Math.cos(yaw);y-=ds*Math.sin(dip);
          pos.setXYZ(row*(cols+1)+j,x,y,z);
        }
      }
      pos.needsUpdate=true;
      g.computeVertexNormals();
    }
  }
  return {weather,frame};
}
