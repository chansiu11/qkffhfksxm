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
