/* Dedicated browser worker: uses the same room engine as Render. */
'use strict';
self.window=self;
importScripts('lotus-doors.js?v=rotation-audio3','match-plans.js?v=audio22','config.js?v=lotus-map1','shotgun-pellets.js','shooting-spread.js?v=weapon-leg-values2','melee-rules.js','server/room-core.js?v=lotus-interactives1');
self.module={exports:{}};
importScripts('server/hit-registry.js?v=remote-pose-sync');
const registry=self.module.exports;
delete self.module;
const rooms=new Map(),peers=new Map();
const standalone=new URL(self.location.href).searchParams.has('standalone');
let core=null,room=null,timer=null;
const useAscentMesh = new URL(self.location.href).searchParams.get('ascent-mesh-test') === '1';
const ground = { ...AscentGround };
let ascentReady, startingAscent = false;
const modelMaps = ['ascent','haven','pearl','lotus'];
function prepareAscent() {
  return ascentReady ??= loadTestGround('ascent').then(attach => {
    Object.assign(ground,attach({...ground}));
    return true;
  }).catch(error => {
    ascentReady = null;
    console.warn('Ascent geometry load failed',error);
    return false;
  });
}
let havenReady;
function prepareHaven() {
  return havenReady ??= loadTestGround('haven').then(attach => {
    Object.assign(ground,attach({...ground}));
    return true;
  }).catch(error => {
    havenReady=null;
    console.warn('Haven geometry load failed',error);
    return false;
  });
}
const editableModels=new Map();
function prepareMap(map,layout){
  if(map==='pearl'||map==='lotus'){
    if(!editableModels.has(map))editableModels.set(map,loadTestGround(map).catch(error=>{editableModels.delete(map);throw error;}));
    return editableModels.get(map).then(attach=>{Object.assign(ground,attach({...ground},layout));return true;});
  }
  return map==='haven'?prepareHaven():prepareAscent();}
const forbidden=new Set(['create','join','resume','leave','start','host_opt','host_signal','host_input','host_output','host_abort','host_finish']);
function send(peer,data){if(!peer||peer.closed)return false;postMessage({type:'output',to:peer.id,data});return true;}
function remove(peer){if(!peer||peer.closed)return;peer.closed=true;peers.delete(peer.id);room?.players.delete(peer.id);if(room)core.broadcastLobby(room);}
fetch('server/weapons.json?v=armory20').then(r=>{if(!r.ok)throw Error('catalog unavailable');return r.json();}).then(async catalog=>{
  if (useAscentMesh && !standalone && !await prepareAscent()) throw Error('Ascent unavailable');
  core=createRoomCore({rooms,send,close:standalone?detach:remove,crypto:{randomBytes(size){const bytes=self.crypto.getRandomValues(new Uint8Array(size));return {toString:()=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')};}},catalog,ground,
    ShotgunPellets,ShootingSpread,MeleeRules,...registry,
    sendSnapshot(r,state,defenseState){
      const attack={ids:[],data:state},defense={ids:[],data:defenseState};
      for(const p of r.players.values())(p.team==='defense'?defense:attack).ids.push(p.id);
      postMessage({type:'snapshots',groups:[attack,defense]});
    }
  });
  postMessage({type:'ready'});
}).catch(()=>postMessage({type:'failed'}));
onmessage=ev=>{
  const m=ev.data;
  if(!core)return;
  if(standalone){
    if(m.type==='offline'){detach(peers.get(m.id),false);return;}
    if(m.type!=='packet'||!m.data||typeof m.data.type!=='string')return;
    let c=peers.get(m.from);
    if(!c){c={id:m.from,room:null,closed:false};peers.set(m.from,c);}
    const data=m.data;
    if(data.type==='create'&&(!m.local||rooms.size))return;
    if(data.type==='join'&&rooms.get(data.code)?.players.has(c.id)){send(c,{type:'error',message:'기존 참가자는 재접속 인증이 필요합니다.'});return;}
    if(data.type==='resume'&&rooms.get(data.code)?.players.get(c.id)?.sessionToken!==data.token){
      send(c,{type:'resume_failed',message:'재접속 인증이 만료되었습니다.'});return;
    }
    if (useAscentMesh && modelMaps.includes(c.room?.map) && data.type === 'start' &&
        c.room.host === c.id && !c.room.started && (['pearl','lotus'].includes(c.room.map)||!ground.geometryVersion?.(c.room.map))) {
      if (startingAscent) return;
      startingAscent = true;
      const currentRoom = c.room;
      send(c,{type:'status',message:'Firebase 연결 완료 · 3D 맵 준비 중…'});
      const requestedMap=currentRoom.map;
      if(requestedMap==='lotus')currentRoom.lotusLayout=data.lotusLayout||undefined;
      if(requestedMap==='pearl')currentRoom.pearlLayout=data.pearlLayout||undefined;
      void prepareMap(requestedMap,requestedMap==='lotus'?currentRoom.lotusLayout:currentRoom.pearlLayout).then(ready => {
        startingAscent = false;
        if (c.closed || c.room !== currentRoom || currentRoom.host !== c.id || currentRoom.started) return;
        if (currentRoom.map !== requestedMap) return;
        if (ready) core.receive(c,data);
        else send(c,{type:'error',message:'3D 맵을 불러오지 못했습니다. 경기 시작을 다시 눌러 주세요.'});
      }).catch(error=>{
        startingAscent=false;
        if(!c.closed && c.room===currentRoom)send(c,{type:'error',message:'3D 맵 준비 실패 · '+error.message});
      });
      return;
    }
    core.receive(c,data);
    if (useAscentMesh && data.type === 'create' && c.room?.map === 'ascent' && !ground.geometryVersion)
      setTimeout(() => { void prepareAscent(); },0);
    if(c.room&&!timer)timer=setInterval(()=>{for(const r of rooms.values())if(r.started)core.step(r,Date.now());},50);
    return;
  }
  if(m.type==='init'&&!room){
    const l=m.room;room={code:l.code,map:l.map,mode:l.mode,host:l.host,winRounds:l.winRounds,players:new Map(),
      started:false,hostMode:true,hostRun:l.hostRun,phase:'waiting',round:1,scores:{attack:0,defense:0},until:0,spike:null,halfDefused:false};
    rooms.set(l.code,room);
    l.players.forEach((u,i)=>{
      const c={id:u.id,room,closed:false,lastMessage:0};
      peers.set(u.id,c);
      const p={id:u.id,client:c,name:u.name,team:u.team,credits:800,direct:true};
      core.spawn(p,i,l.map);room.players.set(u.id,p);
    });
    core.start(room);core.broadcastState(room);
    timer=setInterval(()=>{if(room?.started)core.step(room,Date.now());else{clearInterval(timer);timer=null;postMessage({type:'finished'});}},50);
  }else if(m.type==='input'&&room?.started&&m.data&&typeof m.data.type==='string'&&!forbidden.has(m.data.type)){
    const c=peers.get(m.from);if(c&&!c.closed)core.receive(c,m.data);
  }else if(m.type==='left')remove(peers.get(m.id));
};

function detach(c,immediate){
  if(!c||c.closed)return;
  c.closed=true;
  peers.delete(c.id);
  const r=c.room,p=r?.players.get(c.id);
  if(!p||p.client!==c)return;
  p.client=null;
  p.disconnectedAt=Date.now();
  const expire=()=>{
    if(p.client||r.players.get(c.id)!==p)return;
    r.players.delete(c.id);
    core.broadcastLobby(r);
  };
  if(immediate)expire();
  else {p.rejoinTimer=setTimeout(expire,120000);core.broadcastLobby(r);}
}

async function loadTestGround(map) {
  if (!self.THREE?.GLTFLoader) importScripts('vendor/ascent-gltf-r128.js');
  const [{ createAscentMeshWorld }, { withAscentGeometry, withLotusGeometry, withPearlGeometry, PEARL_MODEL_OFFSET, withHavenGeometry, HAVEN_MODEL_OFFSET, ASCENT_MODEL_OFFSET }, { ascentGeometryQueries }, buffer] =
    await Promise.all([import('./ascent-mesh-world.mjs?v=lotus-interactives1'), import('./ascent-room-ground.mjs?v=lotus-interactives1'),
      import('./ascent-geometry-queries.mjs'), import('./map-model-loader.mjs').then(loader=>loader.loadMapBuffer(map))]);
  const { scene } = await new Promise((ok, fail) => new THREE.GLTFLoader().parse(buffer, '', ok, fail));
  const world = createAscentMeshWorld(THREE, scene, { map, offset: map==='lotus'?[-60,0,0]:map==='pearl'?PEARL_MODEL_OFFSET:map==='haven'?HAVEN_MODEL_OFFSET:ASCENT_MODEL_OFFSET, render: false, radius: .38 });
  const queries=ascentGeometryQueries(THREE,world);
  return (legacy,layout) => (map==='lotus'?withLotusGeometry:map==='pearl'?withPearlGeometry:map==='haven'?withHavenGeometry:withAscentGeometry)(legacy,queries,layout);
}
