// Visual-only walking cycle for a neutral preview mannequin.
export function createWalkAnimation(){
 let phase=0,blend=0;
 return function sample(dt, speed){
  dt=Number.isFinite(dt)?Math.min(.05,Math.max(0,dt)):0;
  speed=Number.isFinite(speed)?Math.max(0,Math.min(3,speed)):0;
  const target=speed<.025?0:Math.min(1,speed/1.5);
  blend+=(target-blend)*(1-Math.exp(-dt*10));
  phase=(phase+dt*(2.5+speed*2.5))%(Math.PI*2);
  const swing=Math.sin(phase)*.55*blend;
  return {leftLeg:swing,rightLeg:-swing,leftArm:-swing*.7,rightArm:swing*.7,bob:(1-Math.cos(phase*2))*.025*blend,blend};
 };
}
