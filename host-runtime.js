/* Dedicated browser worker: uses the same room engine as Render. */
'use strict';
self.window=self;
importScripts('lotus-doors.js?v=rotation-audio3','match-plans.js?v=audio22','config.js?v=gate-audio-move','shotgun-pellets.js','shooting-spread.js?v=gate-audio-move','melee-rules.js','server/room-core.js?v=buy-practice-leave');
self.module={exports:{}};
importScripts('server/hit-registry.js?v=remote-pose-sync');
const registry=self.module.exports;
delete self.module;
const rooms=new Map(),peers=new Map();
const standalone=new URL(self.location.href).searchParams.has('standalone');
let core=null,room=null,timer=null;
const useAscentMesh = new URL(self.location.href).searchParams.get('ascent-mesh-test') === '1';
const ground = { ...AscentGround };
let ascentReady, pendingMapStart = null, loadSequence = 0;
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
function sameLoadingRoster(pending) {
  const r=pending.room;
  return !r.started && r.map===pending.map && r.host===pending.host.id &&
    r.players.size===pending.ids.size && [...pending.ids].every(id=>{
      const p=r.players.get(id);return p?.client && !p.client.closed;
    });
}
function cancelMapStart(message) {
  const p=pendingMapStart;
  if(!p)return;
  pendingMapStart=null;clearTimeout(p.timeout);
  for(const player of p.room.players.values())send(player.client,{type:'map_prepare_cancel',id:p.id,message});
}
function maybeStartPrepared() {
  const p=pendingMapStart;
  if(!p)return;
  if(!sameLoadingRoster(p)){cancelMapStart('참가자 또는 맵이 변경되었습니다. 다시 시작해 주세요.');return;}
  if(!p.geometryReady||p.ready.size!==p.ids.size)return;
  pendingMapStart=null;clearTimeout(p.timeout);
  core.receive(p.host,p.data);
  if(!p.room.started)for(const player of p.room.players.values())send(player.client,{type:'map_prepare_cancel',id:p.id,message:'경기를 시작하지 못했습니다.'});
}
function beginMapStart(c,data) {
  if(pendingMapStart)return;
  const r=c.room,map=r.map;
  const ids=new Set([...r.players.keys()]);
  if(r.mode==='duel'&&ids.size>4){send(c,{type:'error',message:'난투는 4명 이하만 가능합니다.'});return;}
  if([...r.players.values()].some(p=>!p.client||p.client.closed)){send(c,{type:'error',message:'연결이 끊긴 참가자가 있습니다. 재접속 후 시작해 주세요.'});return;}
  const layout=map==='lotus'?data.lotusLayout:map==='pearl'?data.pearlLayout:null;
  const p={id:++loadSequence,room:r,map,host:c,data,ids,ready:new Set(),geometryReady:false};
  pendingMapStart=p;
  p.timeout=setTimeout(()=>{if(pendingMapStart===p)cancelMapStart('맵 로딩 시간이 초과되었습니다. 다시 시도해 주세요.');},120000);
  for(const player of r.players.values())send(player.client,{type:'map_prepare',id:p.id,map,layout:layout||null});
  Promise.resolve().then(()=>prepareMap(map,layout)).then(ok=>{
    if(pendingMapStart!==p)return;
    if(!ok){cancelMapStart('방장 맵 준비 실패. 다시 시도해 주세요.');return;}
    if(map==='lotus')r.lotusLayout=layout||undefined;
    if(map==='pearl')r.pearlLayout=layout||undefined;
    p.geometryReady=true;maybeStartPrepared();
  }).catch(error=>{if(pendingMapStart===p)cancelMapStart('맵 준비 실패 · '+error.message);});
}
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
    if(m.type==='offline'){if(pendingMapStart?.ids.has(m.id))cancelMapStart('참가자 연결이 끊겼습니다. 재접속 후 다시 시작해 주세요.');detach(peers.get(m.id),false);return;}
    if(m.type!=='packet'||!m.data||typeof m.data.type!=='string')return;
    let c=peers.get(m.from);
    if(!c){c={id:m.from,room:null,closed:false};peers.set(m.from,c);}
    const data=m.data;
    if(data.type==='create'&&(!m.local||rooms.size))return;
    if(data.type==='join'&&rooms.get(data.code)?.players.has(c.id)){send(c,{type:'error',message:'기존 참가자는 재접속 인증이 필요합니다.'});return;}
    if(data.type==='resume'&&rooms.get(data.code)?.players.get(c.id)?.sessionToken!==data.token){
      send(c,{type:'resume_failed',message:'재접속 인증이 만료되었습니다.'});return;
    }
    if(data.type==='map_prepare_ready'||data.type==='map_prepare_failed'){
      const p=pendingMapStart;
      if(!p||data.id!==p.id||c.room!==p.room||!p.ids.has(c.id)||c.closed)return;
      if(data.type==='map_prepare_failed'){cancelMapStart('참가자의 맵 로딩에 실패했습니다. 다시 시도해 주세요.');return;}
      p.ready.add(c.id);maybeStartPrepared();return;
    }
    if (useAscentMesh && modelMaps.includes(c.room?.map) && data.type==='start' && c.room.host===c.id && !c.room.started) {
      beginMapStart(c,data);return;
    }
    if(pendingMapStart && c.room===pendingMapStart.room && ['set_map','set_mode','team','set_character','leave'].includes(data.type)){
      if(data.type==='leave'||(c.id===pendingMapStart.host.id&&['set_map','set_mode'].includes(data.type)))cancelMapStart('방 설정 또는 참가자가 변경되었습니다. 다시 시작해 주세요.');
      else return;
    }
    core.receive(c,data);
    if(pendingMapStart&&!sameLoadingRoster(pendingMapStart))cancelMapStart('참가자 또는 맵이 변경되었습니다. 다시 시작해 주세요.');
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
    if(r.host===c.id){
      const successor=[...r.players.values()].find(player=>player.client&&!player.client.closed);
      if(successor)r.host=successor.id;
    }
    if(!r.players.size){rooms.delete(r.code);postMessage({type:'room_empty'});return;}
    core.broadcastLobby(r);
  };
  if(immediate)expire();
  else {p.rejoinTimer=setTimeout(expire,120000);core.broadcastLobby(r);}
}

async function loadTestGround(map) {
  if (!self.THREE?.GLTFLoader) importScripts('vendor/ascent-gltf-r128.js');
  const [{ createAscentMeshWorld }, { withAscentGeometry, withLotusGeometry, withPearlGeometry, PEARL_MODEL_OFFSET, withHavenGeometry, HAVEN_MODEL_OFFSET, ASCENT_MODEL_OFFSET }, { ascentGeometryQueries }, buffer] =
    await Promise.all([import('./ascent-mesh-world.mjs?v=haven-rail-audit'), import('./ascent-room-ground.mjs?v=gate-audio-move'),
      import('./ascent-geometry-queries.mjs?v=fixed-perimeters'), import('./map-model-loader.mjs?v=optimized-maps-dec8').then(loader=>loader.loadMapBuffer(map))]);
  const { scene } = await new Promise((ok, fail) => new THREE.GLTFLoader().parse(buffer, '', ok, fail));
  const world = createAscentMeshWorld(THREE, scene, { map, offset: map==='lotus'?[-60,0,0]:map==='pearl'?PEARL_MODEL_OFFSET:map==='haven'?HAVEN_MODEL_OFFSET:ASCENT_MODEL_OFFSET, render: false, radius: .38 });
  const queries=ascentGeometryQueries(THREE,world);
  return (legacy,layout) => (map==='lotus'?withLotusGeometry:map==='pearl'?withPearlGeometry:map==='haven'?withHavenGeometry:withAscentGeometry)(legacy,queries,layout);
}
