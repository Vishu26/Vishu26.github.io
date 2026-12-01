import {block, column, footingLevel, landmarkFrame, localGround, Surfaces} from './geometry.js';
import {openingGrade} from './elevations.js';
import {casing, doorway, panel} from './openings.js';

function faceFrame(side) {
  const c=[1,0,-1,0][side], s=[0,1,0,-1][side];
  return (u,y,d)=>[c*u+s*d,y,-s*u+c*d];
}

function sunScreen(s,at,m,inscription) {
  const front=35.09, back=34.23, low=6.48, high=12.96;
  const halfPier=.18, innerCorner=34.24;
  const edges=[];
  for(let i=-19;i<=19;i++) {
    const u=i*1.74;
    if(inscription && Math.abs(u)<5.5)continue;
    edges.push([u-halfPier,u+halfPier]);
    casing(s,at,m.dressedStone,u-halfPier,u+halfPier,low,high,front,back);
  }
  if(inscription) {
    edges.push([-5.48,5.48]);
    casing(s,at,m.ashlar,-5.48,5.48,low,high,front,back);
    panel(s,at,m.libraryName,-5.35,5.35,low+.06,high-.06,front+.025);
  }
  // The sunshades fit between the stone uprights. Their inclined noses and
  // shaded undersides are visible from the walk and end at the inscription.
  edges.sort((a,b)=>a[0]-b[0]);
  let left=-innerCorner;
  for(const [right,next] of [...edges,[innerCorner,innerCorner]]){
    if(left===-innerCorner || right===innerCorner){
      panel(s,at,m.recess,left,right,low,high,back);
      for(let y=low+.13;y<high-.06;y+=.29){
        s.quad(m.rail,at(left,y,front-.19),at(right,y,front-.19),at(right,y+.10,front-.44),at(left,y+.10,front-.44));
        panel(s,at,m.enamel,left,right,y-.037,y,front-.19);
      }
      left=next;
      continue;
    }
    for(let row=0;row<5;row++){
      const y=6.58+1.29*row, nose=front-.12;
      s.quad(m.cream,at(left,y,back),at(right,y,back),at(right,y-.10,nose),at(left,y-.10,nose));
      panel(s,at,m.trim,left,right,y-.22,y-.10,nose);
      s.quad(m.trim,at(left,y-.22,nose),at(right,y-.22,nose),at(right,y-.12,back),at(left,y-.12,back));
    }
    left=next;
  }
  casing(s,at,m.trim,-34.24,34.24,6.39,6.48,35.12,32.96);
}

function stackWindows(s,at,m,depth,halfSpan) {
  const back=depth-3.6,glass=depth-.14,innerSpan=halfSpan-(depth-back);
  // Shallow stacks behind the sun screen give the windows a visible interior.
  panel(s,at,m.recess,-innerSpan,innerSpan,6.39,13.01,back);
  for(const y of [6.49,9.47,12.88]){
    s.quad(m.columnTile,at(-halfSpan,y,depth),at(halfSpan,y,depth),at(innerSpan,y,back),at(-innerSpan,y,back));
    panel(s,at,m.enamel,-halfSpan,halfSpan,y-.08,y,depth);
  }
  for(let i=0;i<19;i++){
    const l=-halfSpan+i*2*halfSpan/19,r=-halfSpan+(i+1)*2*halfSpan/19;
    panel(s,at,m.curtainGlass,l,r,6.41,12.87,glass);
    casing(s,at,m.enamel,l,l+.075,6.41,12.87,depth,glass-.06);
    if(i%3===1){
      for(const y of [6.50,9.50]){
        casing(s,at,m.wood,l+.48,r-.29,y,y+1.11,back+.67,back+.34);
        panel(s,at,m.recess,l+.56,r-.37,y+.58,y+1.01,back+.68);
        for(let j=0;j<8;j++){
          const u=l+.63+j*.23;
          panel(s,at,[m.bookRed,m.rail,m.leafGreen][(i+j)%3],u,u+.13,y+.59,y+.85+.048*(j%3),back+.69);
        }
      }
    }
  }
}

function rooftopReadingRoom(p,s,m) {
  const bottom=13.42, top=16.67, radius=11.30;
  column(p,m.atriumTile,0,bottom+.03,0,radius,radius,.06,8);
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4, next=(i+1)*Math.PI/4;
    const x=radius*Math.sin(angle),z=radius*Math.cos(angle);
    const dx=radius*Math.sin(next)-x,dz=radius*Math.cos(next)-z,len=Math.hypot(dx,dz);
    const at=(u,y,d=0)=>[x+(u*dx-d*dz)/len,y,z+(u*dz+d*dx)/len];
    panel(s,at,m.curtainGlass,0,len,bottom+.07,top,-.06);
    for(let j=0;j<3;j++){
      const u=j*len/3;
      casing(s,at,m.enamel,u-.045,u+.045,bottom+.06,top,.06,-.14);
    }
    for(const y of [bottom+.12,bottom+1.12,bottom+2.45,top-.12])
      casing(s,at,m.enamel,0,len,y,y+.067,.032,-.10);
    column(p,m.enamel,x*.88,(top+bottom)/2,z*.88,.11,.11,top-bottom,8);
    const [lx,,lz]=at(len/2,top,-1.12);
    const light=block(p,m.ceilingLight,lx,top-.12,lz,2.3,.055,.17);
    light.rotation.y=-Math.atan2(dz,dx);
  }
  column(p,m.cream,0,16.82,0,12.42,12.62,.32,8);
  column(p,m.flashing,0,17.02,0,12.56,12.62,.10,8);
  column(p,m.slate,0,17.58,0,.55,12.54,1.03,8);
}

export function buildOlinLibrary(p,m,landings,aprons) {
  const s=new Surfaces(), grade=localGround(p);
  const datum=p.matrixWorld.elements[13], porchTop=3.37;
  block(p,m.curb,0,3.52,0,70.50,.30,70.70);
  block(p,m.libraryGlass,0,5.02,0,65.90,2.75,66.20,2.7);
  block(p,m.libraryRoof,0,13.18,0,70.60,.48,70.80);

  const lobby=(u,y,d)=>[4.04+u,y,30.66+d];
  const worldLobby=landmarkFrame(p,lobby);
  // A single finished floor runs through both sets of doors. Its apron meets the
  // measured approach while the recessed interior stays above the highest grade.
  let floor=-Infinity;
  for(let d=-6.55;d<=.01;d+=1.31)for(let u=-3.1;u<=3.11;u+=1.55)
    floor=Math.max(floor,grade(4.04+u,30.66+d));
  floor+=.04;
  landings.flatPad(aprons,worldLobby,m.atriumTile,3.10,6.55,datum+floor);
  const outer={l:-1.64,r:1.64,y:floor,t:floor+2.80,open:true,clear:true};
  landings.add(aprons,worldLobby,m,{...outer,y:datum+floor,ramp:true});
  doorway(s,lobby,m,outer);
  doorway(s,(u,y,d)=>lobby(u,y,d-2.01),m,{...outer,open:false});
  for(const [l,r] of [[-3.10,-1.715],[1.715,3.10]]){
    panel(s,lobby,m.entryGlazing,l,r,floor+.075,porchTop,-.14);
    for(const y of [floor+.025,floor+.91,floor+2.31])
      casing(s,lobby,m.enamel,l,r,y,y+.05,-.08,-.18);
  }
  panel(s,lobby,m.libraryGlass,-3.10,3.10,outer.t+.14,porchTop,-.14);
  for(const u of [-3.10,3.10]) {
    s.quad(m.interior,lobby(u,floor,-6.55),lobby(u,floor,.37),lobby(u,porchTop,.37),lobby(u,porchTop,-6.55));
  }
  panel(s,lobby,m.interior,-3.1,3.1,floor,porchTop,-6.55);
  block(p,m.wood,2.43,floor+.61,25.22,2.63,1.22,.67);
  block(p,m.plinth,2.43,floor+1.26,25.22,2.73,.08,.75);
  // Book displays visible through the vestibule, inside the closed inner doors.
  for(const y of [.32,.76,1.20]) {
    block(p,m.wood,5.72,floor+y,24.52,1.68,.05,.36);
    for(let j=0;j<9;j++) {
      const height=.21+.046*((j+Math.round(y*10))%4);
      block(p,[m.bookRed,m.enamel,m.wood,m.leafGreen][j%4],5.01+j*.14,floor+y+.025+height/2,24.51,.10,height,.24);
    }
  }
  for(const u of [4.89,6.56])block(p,m.wood,u,floor+.74,24.52,.055,1.48,.36);
  for(const d of [25.10,27.25,29.90])block(p,m.ceilingLight,4.04,porchTop-.035,d,1.45,.06,.20);

  const openings=[[[.94,7.14]],[[-28.56,-25.18]],[[-25.02,-21.64],[-5.39,-2.01]],[]];
  for(let side=0;side<4;side++){
    const at=faceFrame(side), depth=side%2 ? 30.55 : 31, span=side%2 ? 31 : 30.55;
    const gaps=openings[side];
    const groundAt=(u,d)=>{const [x,,z]=at(u,0,d);return grade(x,z);};
    // The glass, sloped sill and concrete skirt share edges. A solid slab behind
    // the window used to put concrete and glass in exactly the same plane.
    const cuts=[-span,span,...gaps.flat()];
    for(let u=-28.8;u<span;u+=2.85)if(!gaps.some(([l,r])=>u>=l-.07&&u<=r+.07)){
      cuts.push(u);
      casing(s,at,m.enamel,u-.033,u+.033,groundAt(u,depth)+.13,porchTop,depth+.055,depth-.13);
    }
    cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i];
      if(b-a<.001 || gaps.some(([l,r])=>(a+b)/2>l && (a+b)/2<r))continue;
      const h=groundAt(a,depth)+.15,k=groundAt(b,depth)+.15;
      const foot=depth+.035, glass=depth-.085;
      s.quad(m.plinth,at(a,h-.65,foot),at(b,k-.65,foot),at(b,k,foot),at(a,h,foot),
        [a/2.5,-.26,b/2.5,-.26,b/2.5,0,a/2.5,0]);
      s.quad(m.curb,at(a,h,foot),at(b,k,foot),at(b,k+.025,glass),at(a,h+.025,glass));
      s.quad(m.libraryGlass,at(a,h+.025,glass),at(b,k+.025,glass),at(b,porchTop,glass),at(a,porchTop,glass),
        [a/2.85,h/3,b/2.85,k/3,b/2.85,porchTop/3,a/2.85,porchTop/3]);
      for(const y of [.86,2.31])casing(s,at,m.enamel,a,b,y,y+.05,depth+.014,glass);
    }
    if(side===1 || side===2)for(const [l,r] of gaps) {
      const reach=side===1?34.77:32.99,center=(l+r)/2;
      const frame=(u,y,d)=>at(center+u,y,reach+d),world=landmarkFrame(p,frame);
      const y=openingGrade(world,-1.64,1.64,landings.surface)+.022;
      const door={l:-1.64,r:1.64,y:y-datum,t:y-datum+2.79,button:true};
      doorway(s,frame,m,door);
      landings.add(aprons,world,m,{...door,y});
      for(const x of [-1.69,1.69])s.quad(m.libraryGlass,frame(x,door.y,depth-reach),frame(x,door.y,0),
        frame(x,porchTop,0),frame(x,porchTop,depth-reach));
      panel(s,frame,m.enamel,-1.69,1.69,door.t+.13,porchTop,0);
    }
    for(let u=-30;u<=30;u+=7.5){
      const [x,,z]=at(u,0,33.55),bottom=footingLevel(grade,x,z,.74,.74);
      column(p,m.trim,x,(porchTop+bottom)/2,z,.29,.31,porchTop-bottom,12);
      column(p,m.enamel,x,porchTop-.095,z,.44,.32,.19,12);
    }
    for(let bay=-4;bay<4;bay++){
      const u=(bay+.5)*7.5;
      const [x,,z]=at(u,0,32.62);
      column(p,m.frame,x,porchTop-.035,z,.17,.155,.064,12);
      column(p,m.ceilingLight,x,porchTop-.079,z,.125,.125,.025,12);
    }
    const ribbon=side%2?32.95:33.10;
    for(const y of [3.90,5.12,6.35])casing(s,at,m.enamel,-32.95,32.95,y,y+.085,ribbon+.095,ribbon+.01);
    for(let u=-31.5;u<=31.5;u+=3.50)casing(s,at,m.sash,u-.029,u+.029,3.68,6.39,ribbon+.053,ribbon+.002);
    stackWindows(s,at,m,ribbon,side%2?33.10:32.95);
    sunScreen(s,at,m,side===0);
  }
  for(const x of [-34.67,34.67])for(const z of [-34.67,34.67])
    block(p,m.dressedStone,x,9.68,z,.86,6.56,.86,2.7);
  rooftopReadingRoom(p,s,m);
  s.finish(p);
}
