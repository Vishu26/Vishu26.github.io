import {ground, seeded} from './geometry.js';

function atlas(x,y,w,h){
  const l=x/2048,r=(x+w)/2048,t=1-y/2048,b=1-(y+h)/2048;
  return [l,b,r,b,r,t,l,t];
}
export function streetBarriers(sites,add){
  for(const {kind,p:[x,z],yaw} of sites){
    const half=kind==='directory'?.46:kind==='bus_stop'?0:.22;
    const u=half*Math.cos(yaw),v=half*Math.sin(yaw);
    add(x-u,z+v,x+u,z-v,kind==='bus_stop'?.13:kind==='directory'?.15:.25);
  }
}
export function streetFurniture(s,sites,m){
  let board=0,stop=0;
  for(const {kind,p:[x,z],yaw} of sites){
    const c=Math.cos(yaw),a=Math.sin(yaw),y=ground(x,z);
    const at=(u,h,v)=>[x+c*u+a*v,y+h,z-a*u+c*v];
    function face(mat,l,r,b,t,v,uv){
      s.quad(mat,at(l,b,v),at(r,b,v),at(r,t,v),at(l,t,v),uv);
    }
    function box(mat,l,r,b,t,back,front){
      face(mat,l,r,b,t,front);face(mat,r,l,b,t,back);
      for(const u of [l,r])s.quad(mat,at(u,b,front),at(u,b,back),at(u,t,back),at(u,t,front));
      for(const h of [t,b])s.quad(mat,at(l,h,back),at(r,h,back),at(r,h,front),at(l,h,front));
    }
    function tube(mat,p,q,r){s.tube(mat,at(...p),at(...q),r,8);}
    if(kind==='directory'||kind==='bus_stop'){
      const directory=kind==='directory',w=directory?1.02:.40,b=directory?.81:1.81,t=b+w*(directory?596/504:298/196);
      const uv=directory?atlas(4+board%4*512,4+Math.floor(board++/4)*604,504,596)
        :atlas(4+stop%10*204,1212+Math.floor(stop++/10)*308,196,298);
      const depth=directory?.045:.009;
      box(directory?m.frame:m.rail,-w/2,w/2,b-.02,t+.02,-depth,depth);
      face(m.wayfinding,-w*.49,w*.49,b,t,depth+.002,uv);
      if(directory){
        face(m.wayfinding,w*.49,-w*.49,b,t,-depth-.002,uv);
        for(const u of [-.437,.437]){
          box(m.frame,u-.036,u+.036,-.025,b,-.035,.035);
          box(m.rail,u-.067,u+.067,.004,.025,-.09,.09);
        }
        box(m.flashing,-w/2-.018,w/2+.018,t+.021,t+.044,-.069,.069);
      }else{
        box(m.rail,-.027,.027,-.02,t-.09,-.055,-.018);
        for(const h of [b+.06,t-.055])tube(m.rail,[0,h,.012],[0,h,.016],.009);
      }
      continue;
    }
    if(kind==='public_bookcase'){
      const rng=seeded(Math.round((x+1000)*263+z)),colors=[m.rail,m.oakDoor,m.awningGreen,m.sash,m.bookRed,m.postBlue];
      box(m.wood,-.061,.061,-.055,.92,-.06,.06);
      box(m.oakDoor,-.34,.34,.90,1.50,-.17,-.146);
      for(const u of [-.327,.327])box(m.wood,u-.015,u+.015,.90,1.50,-.18,.18);
      for(const h of [.91,1.18,1.49])box(m.wood,-.34,.34,h-.014,h+.014,-.18,.18);
      for(const h of [.926,1.196]){
        let u=-.283;
        for(let i=0;i<11;i++){
          const w=.025+rng()*.026,top=h+.13+rng()*.076,v=.055+rng()*.04;
          box(colors[Math.floor(rng()*colors.length)],u,u+w,h,top,-.065,v);
          face(m.sash,u+.004,u+w-.004,top-.028,top-.024,v+.001);
          u+=w+.007;
        }
      }
      for(const side of [-1,1]){
        const p=side*.386;
        s.quad(m.roofMembrane,at(0,1.67,-.225),at(p,1.515,-.225),at(p,1.515,.225),at(0,1.67,.225));
        s.tri(m.wood,at(0,1.665,.185),at(p,1.505,.185),at(0,1.505,.185));
        box(m.awningGreen,side*.298-.019,side*.298+.019,.925,1.47,.17,.196);
      }
      face(m.entryGlazing,-.278,.278,.967,1.428,.177);
      for(const h of [.945,1.449])box(m.awningGreen,-.302,.302,h-.019,h+.019,.173,.20);
      tube(m.handleMetal,[.264,1.18,.20],[.264,1.18,.231],.015);
      face(m.wayfinding,-.183,.183,1.507,1.575,.188,atlas(1004,1852,492,92));
      continue;
    }
    const returns=kind==='library_dropoff',mat=returns?m.rail:m.postBlue,w=returns?.32:.289,d=.22;
    for(const u of [-w+.045,w-.045])for(const v of [-.15,.15])box(mat,u-.019,u+.019,-.02,.19,v-.023,v+.023);
    box(mat,-w,w,.16,.91,-d,d);
    // The curved mail hood and the shallow sloping lid on the return shed rain.
    const profile=returns?[[-d,1.11],[d,1.02]]:[[-d,.94],[-.19,1.035],[-.11,1.105],[.025,1.127],[.15,1.086],[d,.974]];
    for(let i=1;i<profile.length;i++){
      const [v,h]=profile[i-1],[V,H]=profile[i];
      s.quad(mat,at(-w,h,v),at(w,h,v),at(w,H,V),at(-w,H,V));
      for(const u of [-w,w])s.quad(mat,at(u,.91,v),at(u,.91,V),at(u,H,V),at(u,h,v));
    }
    for(const [v,h] of [profile[0],profile.at(-1)])face(mat,-w,w,.91,h,v);
    face(m.wayfinding,-w*.75,w*.75,.56,.56+w*.28,d+.003,atlas(returns?4:504,1852,492,92));
    face(m.recess,-w*.79,w*.79,.805,.895,d+.003);
    box(mat,-w*.82,w*.82,.889,.907,d,d+.057);
    box(m.handleMetal,-.098,.098,.799,.817,d+.003,d+.027);
    face(m.frame,-w*.77,w*.77,.235,.24,d+.003);
  }
}
