globalThis.LotusDoors=(()=>{
  const specs=[
    {x:-4.525,z:52.06,y:3,w:6.05,angle:Math.PI/2,buttons:[[-7.47,55.11],[-1.25,49.02]]},
    {x:-11.946,z:-16.50,y:1.5,w:5.94,angle:0,buttons:[[-7.88,-15.5],[-16.98,-17.46]]}
  ];
  // MP3 starts with a short lead-in, then a closing accent near 10.25s.
  const durationMs=11880,motionStartMs=250,motionEndMs=10250;
  const ease=t=>t*t*t*(10+t*(-15+6*t));
  function startedAt(state){return typeof state==='number'?state:Number(state?.started)||0;}
  function turn(state){return typeof state==='object'&&state?Number(state.turn)||0:0;}
  function canStart(state,now){const at=startedAt(state);return !at||now-at>=durationMs;}
  function begin(state,now){return {started:now,turn:startedAt(state)?1-turn(state):0};}
  function angle(i,state,now){
    const at=startedAt(state);
    if(!at)return specs[i].angle;
    const t=Math.max(0,Math.min(1,(now-at-motionStartMs)/(motionEndMs-motionStartMs)));
    // Two eased 90-degree arcs, joined with zero dwell time.
    const eased=t<=.5?.5*ease(t*2):.5+.5*ease(t*2-1);
    return specs[i].angle-Math.PI*(turn(state)+eased);
  }
  function nearby(p){
    return specs.findIndex(d=>Math.abs(p.y-d.y-1.5)<2.5&&d.buttons.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<3));
  }
  function collide(p,y,times,now){
    specs.forEach((d,i)=>{
      if(y>=d.y+3.85||y+1.72<=d.y)return;
      const a=angle(i,times?.[i],now),c=Math.cos(a),s=Math.sin(a);
      const dx=p.x-d.x,dz=p.z-d.z,x=c*dx-s*dz,z=s*dx+c*dz;
      if(Math.abs(x)>d.w/2+.38||Math.abs(z)>.68)return;
      const push=(Math.sign(z)||1)*.68-z;
      p.x+=s*push;p.z+=c*push;
    });
  }
  return {specs,angle,nearby,collide,durationMs,motionStartMs,motionEndMs,startedAt,canStart,begin};
})();
