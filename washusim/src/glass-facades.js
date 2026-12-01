import { casing, panel } from './openings.js';
import { ground } from './geometry.js';

// The Kemper footprint records the individual folds in the north gallery wall.
// The glazed lobby turns the corner onto the west entry. The gallery return is stone.
export function facadeFinish(name,x,z){
  if(name==='McKelvey Hall'){
    const dx=x-400.97,dz=z+95.43,c=Math.cos(.124),s=Math.sin(.124),u=dx*c+dz*s,v=dz*c-dx*s;
    if((Math.abs(v-66.23)<.18&&u<-.8&&u>-26.5)||(Math.abs(u+2.9)<.16&&v>47.95&&v<66.6)||
       (Math.abs(u+26.15)<.22&&v>66.1&&v<71.15))return 'engineeringGlass';
  }
  if(name==='Jubel Hall'){
    const dx=x-216.67,dz=z+49.33,c=Math.cos(.124),s=Math.sin(.124),u=dx*c+dz*s,v=dz*c-dx*s;
    if(Math.abs(v)<.055&&u>0&&u<9.28)return 'jubelLobby';
  }
  if(name==='Weil Hall')return 'studio';
  if(name==='Schnuck Pavilion'||name==='Sumers Welcome Center')return 'pavilion';
  if(name==='Hillman Hall'&&x>82.7&&x<134.1&&z<127.2)return 'forum';
  if(name==='Mildred Lane Kemper Art Museum'){
    if(z<63.6)return 'steel';
    if(z<82&&x<281.7&&x>264.8)return 'lobby';
    return 'limestone';
  }
  return 'masonry';
}

export function glazedFloors(s,b,m,base,top){
  const pavilion=['Schnuck Pavilion','Sumers Welcome Center'].includes(b.name);
  const studio=b.name==='Weil Hall',forum=b.name==='Hillman Hall',museum=b.name==='Mildred Lane Kemper Art Museum';
  if(!pavilion&&!studio&&!forum&&!museum)return;
  s.polygon(m.atriumTile,b.p,b.holes||[],(x,z)=>Math.max(base+.01,ground(x,z)+.038),2.6,3);
  if(studio)for(let y=base+4.45;y<top-.7;y+=4.45){
    s.polygon(m.atriumTile,b.p,b.holes||[],()=>y,3);
    s.polygon(m.cream,b.p,b.holes||[],()=>y-.18,3);
  }
  if(pavilion||studio||museum)s.polygon(pavilion?m.wood:m.cream,b.p,b.holes||[],()=>top-.09,3.3);
  if(forum)for(const f of b.facets||[]){
    const [dx,dz,k]=f.plane;
    s.polygon(m.wood,f.p,f.holes||[],(x,z)=>x*dx+z*dz+k-.13,3.3);
  }
}

export function curtainWall(s,near,at,m,len,bottom,base,roof,doors,finish){
  const pavilion=finish==='pavilion',studio=finish==='studio';
  const engineering=finish==='engineeringGlass'||finish==='jubelLobby';
  const jubel=finish==='jubelLobby';
  const glass=jubel?m.jubelGlass:studio||pavilion?m.fritGlass:m.curtainGlass;
  const floor=studio?4.45:pavilion?3.55:4.05;
  const n=Math.max(1,Math.round(len/(studio?1.56:pavilion?1.42:1.68)));
  const grid=Array.from({length:n+1},(_,i)=>len*i/n);
  const cuts=[...new Set([...grid,...doors.flatMap(o=>[o.l,o.r]),...roof.flatMap(o=>[o.l,o.r])])].sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++){
    const l=cuts[i-1],r=cuts[i],mid=(l+r)/2;if(r-l<.001)continue;
    const edge=roof.find(p=>p.l<=mid&&mid<=p.r),yl=edge.y(l),yr=edge.y(r),top=Math.min(yl,yr);
    const door=doors.find(o=>o.l<mid&&mid<o.r);
    const sill=Math.max(bottom,base+.12);
    const sheet=(low,highL,highR)=>{
      if(Math.min(highL,highR)<=low)return;
      s.quad(glass,at(l,low,.012),at(r,low,.012),at(r,highR,.012),at(l,highL,.012),
        [l,low,r,low,r,highR,l,highL]);
    };
    // A continuous metal shoe and the exposed concrete base follow the grade.
    panel(s,at,m.plinth,l,r,bottom,Math.min(sill,door?.y??sill),0);
    if(door){if(door.y>sill)sheet(sill,door.y,door.y);sheet(door.t,yl,yr);}
    else sheet(sill,yl,yr);
    for(let y=base+.10;y<top-.07;y+=floor/2){
      if(y<bottom+.03)continue;
      if(door&&y>=door.y-.04&&y<door.t+.08)continue;
      casing(near,at,m.curtainFrame,l,r,y-.025,y+.025,.048,-.10);
    }
    s.quad(m.curtainFrame,at(l,yl-.12,.046),at(r,yr-.12,.046),at(r,yr+.025,.046),at(l,yl+.025,.046));
    if(engineering){
      // Returns, ceiling edges and a warm interior wall give the glass visible depth.
      const start=Math.max(bottom,base);
      panel(s,at,jubel?m.labWall:m.lobbyWall,l,r,start,top-.12,-3.75);
      for(let y=base;y<top-.20;y+=floor){
        if(y<bottom-.05)continue;
        const floorPoint=(u,d)=>{
          const p=at(u,y,d);
          if(y===base&&finish==='engineeringGlass')p[1]=Math.max(y,ground(p[0],p[2])+.055);
          return p;
        };
        s.quad(m.atriumTile,floorPoint(l,-.018),floorPoint(l,-3.76),floorPoint(r,-3.76),floorPoint(r,-.018));
        if(y>base+.25)casing(near,at,jubel?m.wood:m.cream,l,r,y-.16,y,jubel?-1.58:-.16,-3.7);
        if(jubel && r-l>.38 && y+3.35<top){
          panel(near,at,m.labWallLit,l+.15,r-.13,y+.49,y+2.71,-3.67);
          casing(near,at,m.curtainFrame,l+.12,l+.17,y+.40,y+2.77,-3.60,-3.74);
          casing(near,at,m.ceilingLight,l+.13,r-.13,y+3.31,y+3.35,-2.48,-2.57);
        }
      }
    }
  }
  for(let i=0;i<n;i++){
    const u=grid[i],edge=roof.find(p=>p.l<=u+.0001&&u<=p.r+.0001),top=edge?.y(u);
    if(!Number.isFinite(top))continue;
    const door=doors.find(o=>o.l-.025<u&&u<o.r+.025),low=Math.max(bottom,door?door.t:base+.12);
    if(top>low)casing(near,at,m.curtainFrame,Math.max(0,u-.025),u+.03,low,top,.055,-.16);
    if(engineering&&top>low+.12){
      casing(s,at,jubel?m.dressedStone:m.enamel,Math.max(0,u-.045),u+.053,low+.025,top-(jubel?-.09:.06),jubel?.32:.18,-.025);
      if(jubel && i%2===1)casing(near,at,m.curtainFrame,u+.21,u+.262,low+.025,top-.08,.14,-.025);
    }
    if(i%4===2 && len>6 && !door)
      casing(s,at,pavilion?m.wood:m.enamel,u-.095,u+.095,Math.max(bottom,base),top-.12,-.88,-1.12);
  }
}
