const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('window.MatchMapLoading='));
assert.ok(script,'loading UI script found');
function fixture(){
 const elements=new Map(),timers=new Map(),images=[],errors=[];
 let next=0;
 const window={MP:{status:(...args)=>errors.push(args)}};
 vm.runInNewContext(script,{window,document:{getElementById(id){if(!elements.has(id))elements.set(id,{style:{},hidden:true,textContent:''});return elements.get(id);}},Image:class{set src(v){images.push(v);}},assetCacheReady:{then(fn){fn();}},setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(id){timers.delete(id);}});
 return {ui:window.MatchMapLoading,elements,timers,images,errors};
}
test('all four loading images are available and cached by path',()=>{
 const f=fixture();
 for(const id of ['ascent','haven','pearl','lotus']){
  assert.ok(fs.statSync(path.join(root,'assets/loading',id+'.webp')).size>0);
  f.ui.show(id);
  assert.equal(f.elements.get('match-map-loading').hidden,false);
  assert.match(f.elements.get('match-map-loading').style.backgroundImage,new RegExp(id+'\\.webp'));
 }
 assert.equal(f.images.length,4);
 f.ui.hide();
 assert.equal(f.elements.get('match-map-loading').hidden,true);
});
test('pending request timeout displays error and closes overlay',()=>{
 const f=fixture();f.ui.show('ascent',true);
 assert.equal(f.timers.size,1);[...f.timers.values()][0]();
 assert.equal(f.elements.get('match-map-loading').hidden,true);
 assert.equal(f.errors.length,1);
});
test('confirmed preparation stays visible and reports waiting status',()=>{
 const f=fixture();f.ui.show('haven',true);f.ui.show('haven');
 assert.equal(f.timers.size,0);
 f.ui.setDetail('ready');f.ui.hidePendingRequest();
 assert.equal(f.elements.get('match-map-loading').hidden,false);
 assert.equal(f.elements.get('match-map-loading-detail').textContent,'ready');
 f.ui.hide();assert.equal(f.elements.get('match-map-loading').hidden,true);
});
test('all character files and selection UI exist',()=>{
 for(const id of ['jett','sage','omen','reyna','chamber','cypher','kayo','viper','sova','raze','training_bot']){
  assert.ok(fs.statSync(path.join(root,'assets/characters',id+(id==='training_bot'?'_rigged.glb':'_rigged_repainted.glb'))).size>0);
 }
 for(const id of ['room-character-select','range-character-dialog','range-character-preview','range-character-choice']){
  assert.ok(html.includes('id="'+id+'"'));
 }
});


test('inline classic scripts parse as JavaScript',()=>{
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
 let checked=0;
 for(const [i,m] of scripts.entries()){
  if(/\bsrc\s*=/i.test(m[1])||/\btype\s*=\s*["'](?:module|application\/[^"']+)["']/i.test(m[1])||!m[2].trim())continue;
  assert.doesNotThrow(()=>new vm.Script(m[2],{filename:'index-inline-'+i+'.js'}));
  checked++;
 }
 assert.ok(checked>0);
});
function readGlb(file){
 const b=fs.readFileSync(file);
 assert.equal(b.toString('ascii',0,4),'glTF',file);
 assert.equal(b.readUInt32LE(4),2,file);
 assert.equal(b.readUInt32LE(8),b.length,file);
 const n=b.readUInt32LE(12);
 assert.equal(b.readUInt32LE(16),0x4e4f534a,file);
 assert.ok(n>0&&20+n<=b.length,file);
 return JSON.parse(b.toString('utf8',20,20+n).trim());
}
test('uploaded GLB rigs match the actual Three.js runtime naming rules',()=>{
 // Use the bundled runtime, not an approximation of its sanitization rules.
 const context=vm.createContext({console});
 vm.runInContext(fs.readFileSync(path.join(root,'vendor/ascent-gltf-r128.js'),'utf8'),context);
 const sanitize=name=>context.THREE.PropertyBinding.sanitizeNodeName(name);
 assert.equal(sanitize('Hand.L'),'HandL');
 assert.equal(sanitize('Hand.R'),'HandR');
 const required=['Hips','Spine','Chest','Neck','Head',
  ...['L','R'].flatMap(side=>[
   ...['Clavicle','UpperArm','Forearm','Hand','Thigh','Shin','Foot','Toe'].map(name=>name+side),
   ...['Thumb','Index','Middle','Ring','Pinky'].flatMap(name=>[1,2,3].map(n=>name+n+side))
  ])];
 assert.equal(required.length,51);
 const incompatible=[];
 for(const id of ['jett','sage','omen','reyna','chamber','cypher','kayo','viper','sova','raze','training_bot']){
  const model=readGlb(path.join(root,'assets/characters',id+(id==='training_bot'?'_rigged.glb':'_rigged_repainted.glb')));
  const nodes=model.nodes||[],skins=model.skins||[];
  assert.ok(skins.length,id+' skin');
  const joints=new Set(skins.flatMap(s=>s.joints||[]));
  assert.equal(joints.size,51,id+' joints');
  for(const j of joints)assert.ok(Number.isInteger(j)&&nodes[j],id+' valid joint index');
  const names=new Set([...joints].map(j=>sanitize(nodes[j].name)));
  assert.equal(names.size,joints.size,id+' unique runtime names');
  const missing=required.filter(name=>!names.has(name));
  assert.ok(nodes.some(n=>Number.isInteger(n.mesh)&&Number.isInteger(n.skin)&&skins[n.skin]),id+' skinned mesh');
  console.log(id+': '+joints.size+' joints, '+names.size+' unique runtime names; missing '+JSON.stringify(missing));
  if(missing.length)incompatible.push(id+': '+missing.join(', '));
 }
 assert.deepEqual(incompatible,[],'Runtime rig names differ');
});
test('loading images have valid WebP signatures',()=>{
 for(const id of ['ascent','haven','pearl','lotus']){
  const b=fs.readFileSync(path.join(root,'assets/loading',id+'.webp'));
  assert.equal(b.toString('ascii',0,4),'RIFF',id);
  assert.equal(b.toString('ascii',8,12),'WEBP',id);
  assert.equal(b.readUInt32LE(4)+8,b.length,id);
 }
});


// Verify the actual preparation barrier in isolation, with no match simulation.
const hostSource=fs.readFileSync(path.join(root,'host-runtime.js'),'utf8');
const barrierStart=hostSource.indexOf('function sameLoadingRoster(');
const barrierEnd=hostSource.indexOf('const forbidden=',barrierStart);
assert.ok(barrierStart>=0&&barrierEnd>barrierStart);
function barrierFixture(){
 const messages=[],starts=[],timers=new Map(),geometry=[];
 let timerId=0;
 const room={started:false,map:'ascent',host:'host',mode:'normal',players:new Map()};
 for(const id of ['host','guest1','guest2']){
  const client={id,room,closed:false};room.players.set(id,{client});
 }
 const context=vm.createContext({
  send(client,data){if(client)messages.push({id:client.id,data});},
  core:{receive(client,data){starts.push({client,data});room.started=true;}},
  prepareMap(){return new Promise(resolve=>geometry.push(resolve));},
  setTimeout(fn){timers.set(++timerId,fn);return timerId;},
  clearTimeout(id){timers.delete(id);}
 });
 vm.runInContext('let pendingMapStart=null,loadSequence=0;\n'+hostSource.slice(barrierStart,barrierEnd)+
  '\nthis.barrier={beginMapStart,cancelMapStart,maybeStartPrepared,get pending(){return pendingMapStart;}};',context);
 const barrier=context.barrier;
 const host=room.players.get('host').client;
 const begin=()=>barrier.beginMapStart(host,{type:'start'});
 const ready=id=>{if(barrier.pending){barrier.pending.ready.add(id);barrier.maybeStartPrepared();}};
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 return {barrier,room,messages,starts,timers,geometry,begin,ready,flush};
}
test('map barrier waits for all three devices and host geometry',async()=>{
 const f=barrierFixture();f.begin();await f.flush();
 assert.equal(f.messages.filter(m=>m.data.type==='map_prepare').length,3);
 f.ready('host');f.ready('guest1');f.ready('guest1');
 assert.equal(f.starts.length,0);
 f.geometry[0](true);await f.flush();assert.equal(f.starts.length,0);
 f.ready('guest2');assert.equal(f.starts.length,1);
 assert.equal(f.barrier.pending,null);assert.equal(f.timers.size,0);
});
test('map barrier cancels on roster change without starting',async()=>{
 const f=barrierFixture();f.begin();await f.flush();
 f.ready('host');f.room.players.get('guest2').client.closed=true;
 f.barrier.maybeStartPrepared();
 assert.equal(f.barrier.pending,null);
 assert.equal(f.messages.filter(m=>m.data.type==='map_prepare_cancel').length,3);
 f.geometry[0](true);await f.flush();
 assert.equal(f.starts.length,0);
});
test('map barrier timeout clears pending preparation and ignores old geometry',async()=>{
 const f=barrierFixture();f.begin();await f.flush();
 [...f.timers.values()][0]();
 assert.equal(f.barrier.pending,null);
 f.begin();await f.flush();
 assert.equal(f.barrier.pending.id,2);
 f.geometry[0](true);await f.flush();
 assert.equal(f.barrier.pending.geometryReady,false);
 f.geometry[1](true);await f.flush();
 f.ready('host');f.ready('guest1');f.ready('guest2');
 assert.equal(f.starts.length,1);
});


test('character assignment reserves one distinct choice per participant',()=>{
 const source=fs.readFileSync(path.join(root,'server/room-core.js'),'utf8');
 const from=source.indexOf('function roomUsers(r)');
 const to=source.indexOf('function emitRoom(',from);
 assert.ok(from>=0&&to>from);
 const context=vm.createContext({});
 vm.runInContext(source.slice(from,to)+'\nthis.selection={characterIds,availableCharacters,randomCharacter};',context);
 const {characterIds,availableCharacters,randomCharacter}=context.selection;
 assert.equal(characterIds.length,10);
 const room={players:new Map()};
 for(let i=0;i<10;i++){
  const id='p'+i,character=randomCharacter(room,id);
  assert.ok(characterIds.includes(character));
  assert.ok(![...room.players.values()].some(p=>p.character===character));
  room.players.set(id,{id,character});
 }
 assert.equal(new Set([...room.players.values()].map(p=>p.character)).size,10);
 assert.equal(availableCharacters(room,'new').length,0);
 const current=room.players.get('p0').character;
 assert.equal(randomCharacter(room,'p0',current),current);
 room.players.delete('p1');
 assert.notEqual(randomCharacter(room,'p0',current),current);
});


// Anatomical audit of rest-pose finger chains and assigned skin vertices.
test('finger joints are distinct and connected to the corresponding hand',()=>{
 const context=vm.createContext({console});
 vm.runInContext(fs.readFileSync(path.join(root,'vendor/ascent-gltf-r128.js'),'utf8'),context);
 const T=context.THREE;
 const names=['Thumb','Index','Middle','Ring','Pinky'];
 const ids=['legacy','jett','sage','omen','reyna','chamber','cypher','kayo','viper','sova','raze','training_bot'];
 const issues=[];
 for(const id of ids){
  const filename=id==='legacy'?'kayo-grip.glb':id+(id==='training_bot'?'_rigged.glb':'_rigged_repainted.glb');
  const file=path.join(root,'assets/characters',filename);
  const model=readGlb(file),buffer=fs.readFileSync(file),nodes=model.nodes;
  const bin=20+buffer.readUInt32LE(12)+8;
  const parent=new Map();
  nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent.set(c,i)));
  const world=new Map();
  function matrix(i){
   if(world.has(i))return world.get(i);
   const n=nodes[i];
   const local=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(
    new T.Vector3(...(n.translation||[0,0,0])),new T.Quaternion(...(n.rotation||[0,0,0,1])),new T.Vector3(...(n.scale||[1,1,1])));
   if(parent.has(i))local.premultiply(matrix(parent.get(i)));
   world.set(i,local);return local;
  }
  const skin=model.skins[0],joints=skin.joints;
  const byName=new Map(joints.map(i=>[T.PropertyBinding.sanitizeNodeName(nodes[i].name),i]));
  const pos=i=>new T.Vector3().setFromMatrixPosition(matrix(i));
  const mass=new Float64Array(joints.length);
  const means=joints.map(()=>new T.Vector3());
  function accessor(id){
   const a=model.accessors[id],v=model.bufferViews[a.bufferView],size=({5121:1,5123:2,5125:4,5126:4})[a.componentType];
   const width=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type],stride=v.byteStride||width*size;
   const offset=bin+(v.byteOffset||0)+(a.byteOffset||0);
   return {count:a.count,get(i,c){
    const p=offset+i*stride+c*size;
    let n=a.componentType===5121?buffer.readUInt8(p):a.componentType===5123?buffer.readUInt16LE(p):a.componentType===5125?buffer.readUInt32LE(p):buffer.readFloatLE(p);
    if(a.normalized)n/=a.componentType===5121?255:a.componentType===5123?65535:1;
    return n;
   }};
  }
  nodes.forEach((node,ni)=>{
   if(node.skin!==0||!Number.isInteger(node.mesh))return;
   for(const primitive of model.meshes[node.mesh].primitives){
    const a=primitive.attributes;
    if(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined)continue;
    const j=accessor(a.JOINTS_0),w=accessor(a.WEIGHTS_0),p=accessor(a.POSITION);
    const point=new T.Vector3();
    for(let i=0;i<j.count;i++){
     point.set(p.get(i,0),p.get(i,1),p.get(i,2)).applyMatrix4(matrix(ni));
     for(let k=0;k<4;k++){
      const index=j.get(i,k),weight=w.get(i,k);
      if(weight>0&&means[index]){mass[index]+=weight;means[index].addScaledVector(point,weight);}
     }
    }
   }
  });
  const result={};
  for(const side of ['L','R']){
   const hand=byName.get('Hand'+side);
   if(hand===undefined){issues.push(id+' missing hand '+side);continue;}
   const wrist=pos(hand);
   const scale=pos(byName.get('Forearm'+side)).distanceTo(wrist)||1;
   const q=v=>v.toArray().map(x=>Math.round(x*1000)/1000);
   result[side]={wrist:q(wrist),fingers:{}};
   for(const name of names){
    const chain=[1,2,3].map(n=>byName.get(name+n+side));
    if(chain.some(i=>i===undefined)){issues.push(id+' missing '+name+side);continue;}
    const expected=[hand,chain[0],chain[1]];
    const linked=chain.every((i,n)=>parent.get(i)===expected[n]);
    const relative=chain.map(i=>q(pos(i).sub(wrist).divideScalar(scale)));
    const lengths=[pos(chain[0]).distanceTo(pos(chain[1])),pos(chain[1]).distanceTo(pos(chain[2]))].map(x=>Math.round(x/scale*1000)/1000);
    const weights=chain.map(i=>Math.round(mass[joints.indexOf(i)]));
    const centers=chain.map(i=>{const k=joints.indexOf(i);return mass[k]?q(means[k].clone().divideScalar(mass[k]).sub(wrist).divideScalar(scale)):null;});
    if(!linked||lengths.some(x=>x<=0))issues.push(id+' invalid chain '+name+side);
    result[side].fingers[name]={linked,relative,lengths,weights,centers};
   }
  }
  if(id==='raze'){
   for(const side of ['L','R']){
    const hand=byName.get('Hand'+side),wrist=pos(hand),length=pos(byName.get('Forearm'+side)).distanceTo(wrist);
    const bins=Array.from({length:12},()=>new Map());
    nodes.forEach((node,ni)=>{
     if(node.skin!==0||!Number.isInteger(node.mesh))return;
     for(const primitive of model.meshes[node.mesh].primitives){
      const a=primitive.attributes,p=accessor(a.POSITION),j=accessor(a.JOINTS_0),w=accessor(a.WEIGHTS_0);
      for(let i=0;i<p.count;i++){
       const v=new T.Vector3(p.get(i,0),p.get(i,1),p.get(i,2)).applyMatrix4(matrix(ni)).sub(wrist).divideScalar(length);
       if(v.y>-.2||v.y<-1.45||Math.abs(v.x)>.6||v.z<-.6||v.z>.8)continue;
       const options=Array.from({length:4},(_,k)=>({name:T.PropertyBinding.sanitizeNodeName(nodes[joints[j.get(i,k)]].name),w:w.get(i,k)})).sort((a,b)=>b.w-a.w);
       const best=options[0].name;
       if(!best.endsWith(side)||!/^(Hand|Thumb|Index|Middle|Ring|Pinky)/.test(best))continue;
       const b=Math.min(11,Math.floor((-v.y-.2)/.1)),z=Math.round(v.z/.05)*.05;
       const key=z.toFixed(2);
       const old=bins[b].get(key)||{count:0,names:{},x:0};
       old.count++;old.x+=v.x;old.names[best]=(old.names[best]||0)+1;bins[b].set(key,old);
      }
     }
    });
    console.log('RAZE_CROSS_SECTION '+side+' '+JSON.stringify(bins.map(b=>Object.fromEntries([...b].sort((a,b)=>Number(a[0])-Number(b[0])).map(([z,v])=>[z,{n:v.count,x:Math.round(v.x/v.count*100)/100,j:Object.entries(v.names).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0])}])))));
   }
  }
  console.log('FINGER_AUDIT '+id+' '+JSON.stringify(result));
 }
 assert.deepEqual(issues,[]);
});
