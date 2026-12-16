/* Fictional game locomotion. Units are game-world metres and seconds. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.GameMovement=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const settings=Object.freeze({groundAccel:54,groundBrake:72,airAccel:7.5,airSteerAccel:15,airCap:1.04,landingKeep:.20,hopLandingKeep:1,landingRecoverySeconds:.20,landingAccelScale:.05,landingHopMs:10,jumpBufferMs:120,jumpSpeed:7.6});
  const landingRecovery=new WeakMap();
  const landingHop=new WeakMap();
  function clampSpeed(v,max){
    const speed=Math.hypot(v.x,v.z);
    if(speed>max&&speed>0){const scale=max/speed;v.x*=scale;v.z*=scale;}
  }
  function approach(v,x,z,amount){
    const dx=x-v.x,dz=z-v.z,d=Math.hypot(dx,dz);
    if(d<=amount){v.x=x;v.z=z;}
    else if(d>0){v.x+=dx*amount/d;v.z+=dz*amount/d;}
  }
  function advance(v,wx,wz,max,grounded,dt,locked=false){
    dt=Math.max(0,Math.min(.05,dt));max=Math.max(0,max);
    const remaining=landingRecovery.get(v)||0;
    const recoveryDt=Math.min(dt,remaining);
    const normalDt=dt-recoveryDt;
    const nextRemaining=remaining-recoveryDt;
    if(nextRemaining>1e-9)landingRecovery.set(v,nextRemaining);else landingRecovery.delete(v);
    if(locked){v.x=v.z=0;return;}
    if(recoveryDt>0){
      const start=1-remaining/settings.landingRecoverySeconds;
      const end=1-nextRemaining/settings.landingRecoverySeconds;
      // Integrate a quadratic ramp over the frame, independent of frame rate.
      const meanSquare=(start*start+start*end+end*end)/3;
      const scale=settings.landingAccelScale+(1-settings.landingAccelScale)*meanSquare;
      advanceStep(v,wx,wz,max,grounded,recoveryDt,scale);
    }
    if(normalDt>0)advanceStep(v,wx,wz,max,grounded,normalDt,1);
  }
  function advanceStep(v,wx,wz,max,grounded,dt,accelScale){
    const magnitude=Math.min(1,Math.hypot(wx,wz));
    if(grounded){
      const opposing=v.x*wx+v.z*wz<0;
      const slowing=magnitude<.001||opposing||Math.hypot(v.x,v.z)>max*magnitude+.01;
      approach(v,wx*max,wz*max,(slowing?settings.groundBrake:settings.groundAccel*accelScale)*dt);
      clampSpeed(v,max);
    }else{
      // Keep momentum on neutral input. Direction changes are more responsive
      // than straight-line acceleration, with a bounded horizontal speed.
      if(magnitude>.001){
        const speed=Math.hypot(v.x,v.z);
        const alignment=speed>.001?Math.max(-1,Math.min(1,(v.x*wx+v.z*wz)/(speed*magnitude))):1;
        const turnWeight=Math.min(1,1-alignment);
        const acceleration=settings.airAccel+(settings.airSteerAccel-settings.airAccel)*turnWeight;
        approach(v,wx*max,wz*max,acceleration*accelScale*dt);
      }
      clampSpeed(v,max*settings.airCap);
    }
  }
  function land(v,bufferedHop=false,now=performance.now()){
    landingHop.set(v,{time:now,x:v.x,z:v.z});
    if(bufferedHop){landingRecovery.delete(v);return;}
    v.x*=settings.landingKeep;v.z*=settings.landingKeep;
    landingRecovery.set(v,settings.landingRecoverySeconds);
  }
  function hasBufferedJump(p,now){return Number.isFinite(p.jumpQueuedUntil)&&p.jumpQueuedUntil>0&&now<=p.jumpQueuedUntil;}
  function collision(v,dx,dz,actualX,actualZ){
    const cx=actualX-dx,cz=actualZ-dz,d=Math.hypot(cx,cz);
    if(d<.0001)return;
    const nx=cx/d,nz=cz/d,into=v.x*nx+v.z*nz;
    if(into<0){v.x-=nx*into;v.z-=nz*into;}
  }
  function queueJump(p,now){p.jumpQueuedUntil=now+settings.jumpBufferMs;p.jumpInputAt=now;}
  function consumeJump(p,now,allowed=true){
    if(!allowed){p.jumpQueuedUntil=0;return false;}
    if(!hasBufferedJump(p,now)){p.jumpQueuedUntil=0;return false;}
    if(!p.onGround)return false;
    const hop=landingHop.get(p.vel);
    if(hop&&Number.isFinite(p.jumpInputAt)&&p.jumpInputAt>=hop.time-settings.jumpBufferMs&&p.jumpInputAt<=hop.time+settings.landingHopMs){
      p.vel.x=hop.x;p.vel.z=hop.z;landingRecovery.delete(p.vel);
    }
    landingHop.delete(p.vel);
    p.jumpQueuedUntil=0;p.vel.y=settings.jumpSpeed;p.onGround=false;
    p.audioJumped=true;p.audioPeak=p.footY;p.audioAirTime=0;
    return true;
  }
  function reset(p){
    p.vel.x=p.vel.y=p.vel.z=0;p.onGround=true;p.jumpQueuedUntil=0;p.jumpInputAt=undefined;landingRecovery.delete(p.vel);landingHop.delete(p.vel);
  }
  return {settings,advance,land,collision,queueJump,hasBufferedJump,consumeJump,reset};
});
