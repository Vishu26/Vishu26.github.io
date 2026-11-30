import * as T from "../vendor/three.module.min.js";
import { casing, doorway, panel, wallFace, windowBay } from "./openings.js";
import { ground } from "./geometry.js";

// The three photographed street fronts face the clock plaza. Their residential
// wings continue around the block with ordinary brick ground floors.
export function plazaFrontage(name,mid,exterior){
  if(!["Gregg House","Lien Residence Hall","Zetcher House I"].includes(name))return false;
  const dx=-563.42-mid[0],dz=288.54-mid[2],distance=Math.hypot(dx,dz);
  return distance<44 && dx*(exterior[0]-mid[0])+dz*(exterior[2]-mid[2])>.058*distance;
}

export function shopHead(s,at,m,o,arcade){
  const {l,r,t}=o, width=r-l;
  if(arcade){
    const center=(l+r)/2,rx=width/2,rise=Math.min(.62,rx*.68),spring=t-rise;
    const edge=(a,extra,d)=>at(center+(rx+extra)*Math.cos(a),spring+(rise+extra)*Math.sin(a),d);
    for(let j=0;j<12;j++){
      const a=j*Math.PI/12,b=(j+1)*Math.PI/12;
      s.quad(m.ashlar,edge(a,0,.018),edge(b,0,.018),at(center+rx*Math.cos(b),t+.12,.018),at(center+rx*Math.cos(a),t+.12,.018));
      s.quad(m.dressedStone,edge(a+.005,0,.065),edge(b-.005,0,.065),edge(b-.005,.105,.065),edge(a+.005,.105,.065));
      s.quad(m.trim,edge(a,0,-.14),edge(b,0,-.14),edge(b,0,.065),edge(a,0,.065));
    }
    return;
  }
  // Alternating fabric gores follow the shed roof and its hanging valance.
  const count=Math.max(6,Math.round((width+.18)/.20));
  const top=t+.16, hem=t-.20,reach=.68;
  for(let i=0;i<count;i++){
    const a=l-.09+(width+.18)*i/count,b=l-.09+(width+.18)*(i+1)/count;
    const cloth=i%2?m.awningGreen:m.awningCanvas;
    s.quad(cloth,at(a,top,.025),at(b,top,.025),at(b,hem,reach),at(a,hem,reach));
    s.quad(cloth,at(a,hem,reach),at(b,hem,reach),at(b,hem-.11,reach),at(a,hem-.11,reach));
  }
  for(const u of [l,r])s.tube(m.frame,at(u,hem-.17,.014),at(u,hem,reach-.02),.012,5);
}

export function terraceShops(s,site,m){
  if(!site)return;
  const {front,level}=site;
  s.polygon(m.path,site.p,[],()=>level,2.5);
  for(let i=1;i<front.length;i++){
    const [x,z]=front[i-1],dx=front[i][0]-x,dz=front[i][1]-z,len=Math.hypot(dx,dz);
    const at=(u,y,d=0)=>[x+(u*dx-d*dz)/len,y,z+(u*dz+d*dx)/len];
    const mid=at(len/2,0,.28),base=ground(mid[0],mid[2]);
    const o={l:.19,r:len-.19,y:base+.07,t:Math.min(base+2.76,level-.30),modern:true,glass:m.office,door:i===2||i===5};
    wallFace(s,at,m.ashlar,len,base-.62,level+.25,[o],2.85);
    if(o.door)doorway(s,at,m,o);else windowBay(s,at,m,o);
    shopHead(s,at,m,o,false);
    casing(s,at,m.dressedStone,0,len,level-.12,level+.07,.09,-.12);
    for(const y of [level+.50,level+1.02])s.tube(m.metal,at(0,y),at(len,y),.022,7);
    const bars=Math.ceil(len/.15);
    for(let j=0;j<bars;j++)s.tube(m.metal,at(j*len/bars,level+.25),at(j*len/bars,level+1.02),j===0?.025:.008,5);
  }
  // The return beside the stair closes the exposed end below the terrace.
  const a=front.at(-1),b=site.stair.at(-1);
  s.quad(m.ashlar,[a[0],ground(...a)-.2,a[1]],[b[0],ground(...b)-.2,b[1]],
    [b[0],level,b[1]],[a[0],level,a[1]]);
}

export function entrancePlaques(buildings){
  const labels=new Map();
  for(const b of buildings){
    if(!b.visit||!b.district||b.district==="Off"||!b.name||/^\d/.test(b.name))continue;
    labels.set(b,(b.officialName&&!/^\d/.test(b.officialName)?b.officialName:b.name));
  }
  const cv=document.createElement("canvas"),cellW=384,cellH=64,cols=5;
  const rows=Math.ceil(labels.size/cols)||1;
  cv.width=cellW*cols;cv.height=cellH*rows;
  const c=cv.getContext("2d"),rects=new Map();
  let i=0;
  for(const [b,text] of labels){
    const col=i%cols,row=Math.floor(i++/cols),x=col*cellW,y=row*cellH;
    c.fillStyle="#25463e";c.fillRect(x,y,cellW,cellH);
    c.strokeStyle="#afafa0";c.lineWidth=1.5;c.strokeRect(x+7,y+6,cellW-14,cellH-12);
    c.fillStyle="#f4f0df";c.font="26px Georgia, serif";c.textAlign="center";c.textBaseline="middle";
    c.fillText(text,x+cellW/2,y+cellH/2+1,cellW-34);
    const u=(x+2)/cv.width,v=1-(y+cellH-2)/cv.height,
      right=(x+cellW-2)/cv.width,top=1-(y+2)/cv.height;
    rects.set(b,[u,v,right,v,right,top,u,top]);
  }
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const enamel=new T.MeshStandardMaterial({map,roughness:.61,side:T.DoubleSide});
  const mainPlaques=new Set();
  return (s,at,m,b,o,len,openings,sign)=>{
    const uv=rects.get(b); if(!uv)return;
    const frontUV=sign<0?uv:[uv[2],uv[1],uv[0],uv[3],uv[6],uv[5],uv[4],uv[7]];
    if(o.court){
      const mid=(o.l+o.r)/2;
      panel(s,at,enamel,mid-.83,mid+.83,o.y+2.77,o.y+2.99,.195,frontUV);
      return;
    }
    if(mainPlaques.has(b))return;
    const door=at((o.l+o.r)/2,0);
    if(Math.hypot(door[0]-b.visit[1][0],door[2]-b.visit[1][1])>1.35)return;
    const low=o.y+1.40,high=low+.16;
    for(const left of [o.r+.18,o.l-1.07]){
      const right=left+.89;
      if(left<.075||right>len-.075||openings.some(w=>left<w.r+.04&&right>w.l-.04&&low<w.t&&high>w.y))continue;
      casing(s,at,m.frame,left,right,low,high,.035,.002);
      panel(s,at,enamel,left,right,low,high,.038,frontUV);
      mainPlaques.add(b);
      break;
    }
  };
}
