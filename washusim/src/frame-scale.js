// Isolated slow frames (loading, tab changes) do not resize the drawing buffer.
// Recovery requires several healthy windows so sharpness stays steady near a threshold.
export function frameScale(cap) {
  let ratio=cap, elapsed=0, samples=0, slow=0, healthy=0;
  const reset=()=>{elapsed=samples=slow=healthy=0;};
  return {
    reset,
    sample(ms){
      if(ms<=0 || ms>1000){reset();return;}
      elapsed+=ms;samples++;if(ms>23)slow++;
      if(elapsed<1500 || samples<6)return;
      const mean=elapsed/samples;
      healthy=mean<17.6 && slow<samples*.08?healthy+1:0;
      let next=ratio;
      if(mean>26 && slow>samples*.60)next=Math.max(Math.min(.8,cap),ratio*.84);
      else if(healthy>=4)next=Math.min(cap,ratio+.10);
      elapsed=samples=slow=0;
      if(Math.abs(next-ratio)<.01)return;
      ratio=next;healthy=0;
      return ratio;
    },
  };
}
