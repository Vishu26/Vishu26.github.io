import * as T from "../vendor/three.module.min.js";
import { bake, column, ground, seeded, solid } from "./geometry.js";

// Radius of the brick seat wall in the aerial survey of the South 40 plaza.
export const clockPlanterRadius = 2.8;
const clockTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", hourCycle: "h23",
});

function faceTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const c = canvas.getContext("2d");
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const numerals = ["XII","I","II","III","IIII","V","VI","VII","VIII","IX","X","XI"];
  let last;
  function draw(date) {
    const time = clockTime.format(date);
    if (time === last) return;
    last = time;
    const [hour, minute] = time.split(":").map(Number);
    c.setTransform(1,0,0,1,192,192);
    c.fillStyle = "#f6f2e2";
    c.fillRect(-192,-192,384,384);
    c.fillStyle = "#24312d";
    c.strokeStyle = "#394138";
    c.beginPath(); c.arc(0,0,177,0,2*Math.PI); c.stroke();
    c.textAlign = "center"; c.textBaseline = "middle";
    for (let i=0; i<60; i++) {
      c.save(); c.rotate(i*Math.PI/30);
      c.fillRect(-1.25,-175,2.5,i%5===0?8:4);
      if (i%5===0) {
        c.font = "bold 32px Georgia, serif";
        c.fillText(numerals[i/5],0,-139,51);
      }
      c.restore();
    }
    c.font = "92px Georgia, serif";
    c.fillText("U",5,5); c.fillText("W",-3,-4);
    for (const [angle,length,width] of [[(hour+minute/60)*Math.PI/6,95,7],[minute*Math.PI/30,145,4.5]]) {
      c.save(); c.rotate(angle); c.beginPath();
      c.moveTo(0,-length); c.lineTo(width,-length*.55); c.lineTo(2.6,19);
      c.lineTo(-2.6,19); c.lineTo(-width,-length*.55); c.fill(); c.restore();
    }
    c.beginPath(); c.arc(0,0,7,0,Math.PI*2); c.fill();
    texture.needsUpdate = true;
  }
  return {texture,draw};
}

export function buildClocktower(scene, site, m) {
  if (!site) return () => {};
  const [x,z] = site.pin, root = new T.Group();
  root.position.set(x,ground(x,z),z);
  const green=m.metal.clone(); green.color.set(0x294e40);
  const brass=m.brass, r=clockPlanterRadius;
  const profile=(material,points,sides=32)=>solid(root,
    new T.LatheGeometry(points.map(([radius,y])=>new T.Vector2(radius,y)),sides),material);
  const brick=column(root,m.residenceBrick,0,.14,0,r-.06,r-.06,.48,72);
  const uv=brick.geometry.attributes.uv;
  for(let j=0;j<uv.count;j++) uv.setXY(j,uv.getX(j)*5.1,uv.getY(j)*.14);
  profile(m.trim,[[r-.07,.34],[r,.38],[r,.46],[r-.035,.48],[r-.30,.48],[r-.32,.455],[r-.32,.39]],72);
  column(root,m.mulch,0,.387,0,r-.32,r-.32,.022,72);
  const leaves=m.borderPlants.clone(); leaves.vertexColors=false; leaves.color.set(0x58643b);
  const random=seeded(1853);
  for(let i=0;i<145;i++) {
    const radius=Math.sqrt(random()*.92+.055)*(r-.37),a=random()*2*Math.PI;
    const sprig=solid(root,new T.IcosahedronGeometry(1),leaves,Math.sin(a)*radius,.405,Math.cos(a)*radius);
    sprig.rotation.y=a; sprig.scale.set(.13+.09*random(),.065+.08*random(),.12+.10*random());
  }
  profile(green,[[.26,.39],[.28,.44],[.28,.68],[.23,.72],[.23,.83],[.19,.89],
    [.18,1.87],[.22,1.91],[.22,1.99],[.16,2.05],[.14,2.16],[.10,2.22],
    [.078,3.64],[.12,3.69],[.12,3.77],[.094,3.80],[.12,3.95],[.22,4.04],
    [.34,4.10],[.45,4.28],[.48,4.48],[.48,4.93],[.45,5.13],[.37,5.26],
    [.20,5.33],[.16,5.40],[.18,5.44],[.10,5.49],[.06,5.52],[.085,5.58],[.047,5.65],[.001,5.68]]);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    column(root,green,.091*Math.cos(a),2.92,.091*Math.sin(a),.012,.015,1.37,6);
  }
  for(const [y,radius] of [[2.05,.162],[3.71,.125],[4.08,.30],[5.42,.18]])
    profile(brass,[[radius-.015,y-.014],[radius,y-.01],[radius,y+.012],[radius-.015,y+.017]]);
  const dial=faceTexture();
  const face=new T.MeshStandardMaterial({map:dial.texture,emissive:0xffeccc,emissiveMap:dial.texture,roughness:.44});
  for(let i=0;i<4;i++) {
    const side=new T.Group(); side.rotation.y=i*Math.PI/2-.13; root.add(side);
    const ring=solid(side,new T.CylinderGeometry(.462,.477,.098,56),green,0,4.75,.452);
    ring.rotation.x=Math.PI/2;
    solid(side,new T.TorusGeometry(.440,.019,8,64),brass,0,4.75,.507);
    solid(side,new T.CircleGeometry(.428,64),face,0,4.75,.513);
  }
  bake(root,scene);
  return ({now,solar})=>{
    dial.draw(now);
    face.emissiveIntensity=.045+.48*T.MathUtils.smoothstep(-solar.altitude,0,9);
  };
}
