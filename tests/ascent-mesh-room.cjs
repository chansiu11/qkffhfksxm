const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const createRoomCore = require('../server/room-core.js');
const {loadAscentGeometry} = require('../server/ascent-geometry.js');
const legacy = require('../config.js');
const catalog = require('../server/weapons.json');
(async () => {
  const {withAscentGeometry} = await import('../ascent-room-ground.mjs');
  const geometry = await loadAscentGeometry();
  const ground = withAscentGeometry(legacy,geometry);
  const core = createRoomCore({rooms:new Map(),send:(c,m)=>{c.inbox.push(m);return true;},
    catalog,crypto,ground,recordPosition(){},close(){},sendSnapshot(r,attack,defense) {
      for (const p of r.players.values()) p.client.inbox.push(p.team==='attack'?attack:defense);
    }});
  const attacker = {id:'attack',inbox:[]}, defender = {id:'defense',inbox:[]};
  core.receive(attacker,{type:'create',code:'42',map:'ascent'});
  core.receive(defender,{type:'join',code:'42'});
  const room = attacker.room;
  assert.equal(room,defender.room);
  core.start(room);
  for (const client of [attacker,defender]){
    assert(client.inbox.some(m=>m.type==='joined'&&m.room.mapGeometry==='ascent-model-v1'));
    assert(client.inbox.some(m=>m.type==='started'&&m.mapGeometry==='ascent-model-v1'));
  }
  const snapshot = core.snapshot(room);
  assert.equal(snapshot.mapGeometry,'ascent-model-v1');
  for(const p of snapshot.players) assert(p.footY > 0);
  const p = room.players.get(attacker.id);
  const initialZ = p.z;
  core.receive(attacker,{type:'move',moveSeq:1,x:p.x,z:p.z-.15,y:p.y,footY:p.footY});
  assert.equal(p.moveAck,1);
  assert(p.z<initialZ);
  for (const [site,x,z,y] of [['outside',0,61,3],['A',48,-10,5],['B',-47,-2,1.5]]) {
    room.phase='combat';room.until=Date.now()+60000;room.carrier=p.id;room.spike=null;
    Object.assign(p,{x,z,footY:y,actionFrom:0});
    core.receive(attacker,{type:'spike',held:true});
    const now=Date.now();
    core.step(room,now);
    core.step(room,now+4100);
    if(site==='outside') assert.equal(room.spike,null);
    else {
      assert.equal(room.spike.site,site);
      for (const client of [attacker,defender]) {
        const latest = client.inbox.filter(m=>m.type==='state').at(-1);
        assert.equal(latest.mapGeometry,'ascent-model-v1');
        assert.equal(latest.spike.site,site);
      }
    }
  }
  console.log('Two participants: geometry version, valid spawns, movement, A/B planting and rejection outside sites passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
