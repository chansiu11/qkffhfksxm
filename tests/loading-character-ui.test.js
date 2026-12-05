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
  assert.ok(fs.statSync(path.join(root,'assets/characters',id+'_rigged.glb')).size>0);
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
  const model=readGlb(path.join(root,'assets/characters',id+'_rigged.glb'));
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
