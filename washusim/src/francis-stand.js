import { clamp, ground } from "./geometry.js";

// South sideline of Francis Olympic Field, in campus survey metres.
const length = 113.9, sections = 6, bay = length / sections, aisleHalf = .86;
const rows = 11, pitch = 1.08, rise = .37, front = -2.8, rear = front + rows * pitch;
const toe = front - 3.2, crest = rear + 1.8;
const c = Math.cos(.118), s = Math.sin(.118);
function at(u, v, y) {
  return [-740.1 + u * c - v * s, y, 54.72 + u * s + v * c];
}
const along = (x,z) => (x+740.1)*c + (z-54.72)*s;
const across = (x,z) => (z-54.72)*c - (x+740.1)*s;
function grade(u,v) {
  const [x,,z] = at(u,v,0);
  return ground(x,z);
}

export function francisStand() {
  const first = grade(length/2,front) + .10;
  const level = row => first + row * rise;
  const corners = [0,length].flatMap(u => [toe,crest].map(v => at(u,v,0)));
  const xs = corners.map(p=>p[0]), zs = corners.map(p=>p[2]);
  const bounds = [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
  const planes = [p=>along(p[0],p[2]),p=>length-along(p[0],p[2]),
    p=>across(p[0],p[2])-toe,p=>crest-across(p[0],p[2])];

  // The two concourses join level seating to surveyed grade. Collision uses
  // the same diagonal and edge samples as the visible apron triangles.
  const strips = Math.ceil(length/.8);
  const aprons = [[toe,front,first],[crest,rear,level(rows-1)]].map(([edge,deck,y])=>({
    edge, deck, y, grades:Array.from({length:strips+1},(_,i)=>grade(length*i/strips,edge)),
  }));
  const rails=[];
  for(let i=1;i<sections;i++)for(const [start,stop] of [[.55,4.65],[5.75,9.9]])
    rails.push({u:i*bay,start,stop});
  function barriers(add) {
    function segment(u,v,U,V,r) {
      const a=at(u,v,0),b=at(U,V,0);
      add(a[0],a[2],b[0],b[2],r);
    }
    for(let i=0;i<sections;i++){
      const l=i*bay+aisleHalf,r=(i+1)*bay-aisleHalf;
      segment(l,rear,r,rear,.13);
      for(let row=0;row<rows;row++) {
        const v=front+row*pitch+.59;
        segment(l,v,r,v,.24);
      }
    }
    for(const {u,start,stop} of rails)segment(u,front+start*pitch,u,front+stop*pitch,.13);
  }
  function apronHeight(apron,u,v) {
    const col = clamp(u/length*strips,0,strips), i = Math.min(strips-1,Math.floor(col));
    const t = (v-apron.deck)/(apron.edge-apron.deck), diagonal = Math.min(col-i,t);
    return apron.y + (t-diagonal)*(apron.grades[i]-apron.y) + diagonal*(apron.grades[i+1]-apron.y);
  }
  function height(x,z) {
    if(x<bounds[0] || x>bounds[2] || z<bounds[1] || z>bounds[3]) return;
    const u=along(x,z), v=across(x,z);
    if(u<0 || u>length || v<toe || v>crest) return;
    if(v<front || v>=rear) return apronHeight(aprons[v<front?0:1],u,v);
    const step=(v-front)/pitch, row=Math.min(rows-1,Math.floor(step));
    const aisle=Math.abs(u-bay*Math.round(u/bay))<=aisleHalf;
    return level(row)+(aisle && row<rows-1 && step-row>=.5 ? rise/2 : 0);
  }

  function build(mesh,m) {
    const top=(material,a,b,v,w,y)=>{
      const p=at(a,v,y),q=at(a,w,y),r=at(b,w,y),t=at(b,v,y);
      mesh.top(material,p,q,r,2); mesh.top(material,p,r,t,2);
    };
    const face=(material,a,b,v,y0,y1)=>{
      mesh.quad(material,at(a,v,y0),at(a,v,y1),at(b,v,y1),at(b,v,y0),
        [a/2,y0/2,a/2,y1/2,b/2,y1/2,b/2,y0/2]);
    };
    const end=(material,u,v,w,y0,y1)=>{
      mesh.quad(material,at(u,v,y0),at(u,w,y0),at(u,w,y1),at(u,v,y1));
    };
    for(const apron of aprons) {
      for(let i=0;i<strips;i++) {
        const a=length*i/strips,b=length*(i+1)/strips;
        const p=at(a,apron.deck,apron.y),q=at(a,apron.edge,apron.grades[i]);
        const r=at(b,apron.edge,apron.grades[i+1]),t=at(b,apron.deck,apron.y);
        mesh.top(m.concrete,p,q,r,2); mesh.top(m.concrete,p,r,t,2);
        mesh.quad(m.curb,q,r,at(b,apron.edge,r[1]-.5),at(a,apron.edge,q[1]-.5));
      }
      for(const u of [0,length]){
        const p=at(u,apron.edge,u===0?apron.grades[0]:apron.grades[strips]),q=at(u,apron.deck,apron.y);
        mesh.quad(m.curb,p,q,at(u,apron.deck,grade(u,apron.deck)-.55),at(u,apron.edge,p[1]-.55));
      }
    }
    for(let row=0;row<rows;row++) {
      const v=front+row*pitch, w=v+pitch, y=level(row);
      top(m.concrete,0,length,v,w,y);
      if(row) face(m.concrete,0,length,v,y-rise,y);
      for(const u of [0,length]) end(m.curb,u,v,w,Math.min(y,grade(u,v),grade(u,w))-.55,y);
      for(let i=0;i<=sections;i++) {
        const u=i*bay, a=Math.max(0,u-aisleHalf),b=Math.min(length,u+aisleHalf);
        if(row<rows-1) {
          const mid=v+pitch/2, h=y+rise/2;
          top(m.concrete,a,b,mid,w,h); face(m.concrete,a,b,mid,y,h);
          end(m.curb,a,mid,w,y,h); end(m.curb,b,mid,w,y,h);
        }
        if(i===sections) continue;
        const l=b, r=u+bay-aisleHalf, seat=v+.42, back=seat+.34, h=y+.43;
        top(m.enamel,l,r,seat,back,h);
        mesh.quad(m.rail,at(l,seat,h-.06),at(r,seat,h-.06),at(r,back,h-.06),at(l,back,h-.06));
        face(m.flashing,l,r,seat,h-.06,h); face(m.enamel,r,l,back,h-.06,h);
        end(m.enamel,l,seat,back,h-.06,h); end(m.enamel,r,seat,back,h-.06,h);
        for(let j=0;j<6;j++){
          const leg=l+.52+(r-l-1.04)*j/5;
          mesh.tube(m.rail,at(leg,seat+.15,y),at(leg,seat+.15,h-.045),.045,6);
        }
        if(row===rows-1) {
          for(const h of [.51,1.04]) mesh.tube(m.rail,at(l,rear,y+h),at(r,rear,y+h),.032,8);
          for(let j=0;j<=6;j++) {
            const post=l+(r-l)*j/6;
            mesh.tube(m.rail,at(post,rear,y),at(post,rear,y+1.04),.034,8);
          }
        }
      }
    }
    // Leave a break in each center rail so spectators can cross the aisle.
    for(const {u,start,stop} of rails){
      const grip=t=>at(u,front+t*pitch,level(t)+.86);
      mesh.tube(m.rail,grip(start),grip(stop),.033,8);
      for(const t of [start,(start+stop)/2,stop]){
        const v=front+t*pitch, p=at(u,v,0);
        mesh.tube(m.rail,at(u,v,height(p[0],p[2])),grip(t),.027,8);
      }
    }
  }
  return {bounds,planes,height,build,barriers};
}
