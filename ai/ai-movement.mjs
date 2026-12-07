// Non-combat NPC locomotion. Coordinates are foot positions in game units.
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const horizontal=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function createWalker({position,physics,maxSpeed=2.4,turnSpeed=3.8,stepHeight=.29}){
  if(!finite(position)||typeof physics?.advance!=='function'||typeof physics?.collision!=='function')throw Error('position and GameMovement required');
  if(![maxSpeed,turnSpeed,stepHeight].every(v=>Number.isFinite(v)&&v>0)||stepHeight>.5)throw Error('invalid walker settings');
  let path=[],index=0,stalled=0;
  const state={position:{...position},velocity:{x:0,z:0},yaw:0,status:'idle',animation:'idle'};
  function setPath(points){
    if(!Array.isArray(points)||!points.every(finite))throw Error('invalid path');
    path=points.map(p=>({...p}));index=0;stalled=0;state.status=path.length?'walking':'idle';
    if(!path.length){state.velocity.x=state.velocity.z=0;state.animation='idle';}
  }
  function tick(dt,mesh){
    if(!Number.isFinite(dt)||dt<=0)return state;
    dt=Math.min(dt,.05);
    if(state.status!=='walking')return state;
    const p=state.position;
    while(index<path.length&&horizontal(p,path[index])<.10&&Math.abs(p.y-path[index].y)<.12)index++;
    if(index===path.length){state.velocity.x=state.velocity.z=0;state.status='arrived';state.animation='idle';return state;}
    const goal=path[index],dx=goal.x-p.x,dz=goal.z-p.z,d=Math.hypot(dx,dz);
    if(d<.001){state.status='blocked';state.velocity.x=state.velocity.z=0;state.animation='idle';return state;}
    const desired=Math.atan2(dx,dz);
    state.yaw=wrap(state.yaw+clamp(wrap(desired-state.yaw),-turnSpeed*dt,turnSpeed*dt));
    const remaining=d+path.slice(index+1).reduce((sum,q,i)=>sum+horizontal(path[index+i],q),0);
    const speed=Math.min(maxSpeed,Math.sqrt(2*5*remaining),d/dt);
    physics.advance(state.velocity,dx/d,dz/d,speed,true,dt);
    let mx=state.velocity.x*dt,mz=state.velocity.z*dt;
    const len=Math.hypot(mx,mz);
    if(len>d){mx*=d/len;mz*=d/len;}
    const x=p.x+mx,z=p.z+mz;
    const floor=mesh.surfaceBelow(x,z,p.y-.035+stepHeight,p.y-.035-stepHeight-.005);
    let progressed=0;
    if(Number.isFinite(floor)&&Math.abs(floor+.035-p.y)<=stepHeight+.005){
      const target={x,y:floor+.035,z};
      const hit=mesh.move(p,target,stepHeight);
      if(hit&&!hit.wall&&!hit.ceiling&&finite(hit.position)&&Math.hypot(hit.position.x-x,hit.position.y-target.y,hit.position.z-z)<.08){
        progressed=horizontal(p,hit.position);state.position={...hit.position};
      }else physics.collision(state.velocity,mx,mz,0,0);
    }else physics.collision(state.velocity,mx,mz,0,0);
    stalled=progressed<.001?stalled+dt:0;
    state.animation=progressed>.001?'walk':'idle';
    if(stalled>.65){state.status='blocked';state.velocity.x=state.velocity.z=0;state.animation='idle';}
    return state;
  }
  return {state,setPath,tick};
}
