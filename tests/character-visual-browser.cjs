// Isolated visual asset check: no room connection or game simulation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const from=html.indexOf('function retargetVisualClips(');
const to=html.indexOf('function loadCharacterVisual(',from);
assert.ok(from>=0&&to>from);
const retarget=html.slice(from,to);
const fingerStart=html.indexOf('const fingerRestCorrections=');
assert.ok(fingerStart>=0&&fingerStart<from);
const fingerSource=html.slice(fingerStart,from);
const baseFrom=html.indexOf('let characterAsset;');
const baseTo=html.indexOf('// Cosmetic character assets',baseFrom);
const poseFrom=html.indexOf('function applyCharacterCarryPreview(');
const poseTo=html.indexOf('const enemyOutlineMaterial=',poseFrom);
assert.ok(baseFrom>=0&&baseTo>baseFrom&&poseFrom>=0&&poseTo>poseFrom);
const baseSource=html.slice(baseFrom,baseTo);
const poseSource=html.slice(poseFrom,poseTo);
const handsFrom=html.indexOf('function buildFirstPersonHands(');
const handsTo=html.indexOf('// Only the current character',handsFrom);
assert.ok(handsFrom>=0&&handsTo>handsFrom);
const handsSource=html.slice(handsFrom,handsTo);
const ids=['jett','sage','omen','reyna','chamber','cypher','kayo','viper','sova','raze','training_bot'];
async function main(){
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/'){
   res.setHeader('Content-Type','text/html');
   res.end('<!doctype html><html><body><script src="/vendor/ascent-gltf-r128.js"></script></body></html>');return;
  }
  const file=path.resolve(root,'.'+url.pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.webp')?'image/webp':'application/octet-stream');
  fs.createReadStream(file).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage();
  page.setDefaultTimeout(120000);
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.addScriptTag({path:path.join(root,'node_modules/three/examples/js/utils/SkeletonUtils.js')});
  await page.addScriptTag({content:baseSource+'\n'+fingerSource+'\n'+retarget+'\n'+handsSource+'\n'+poseSource+'\nwindow.loadCharacterAsset=loadCharacterAsset;window.applyFingerRestCorrections=applyFingerRestCorrections;window.retargetVisualClips=retargetVisualClips;window.buildFirstPersonHands=buildFirstPersonHands;window.applyCharacterCarryPreview=applyCharacterCarryPreview;'});
  const result=await page.evaluate(async ids=>{
   const THREE=window.THREE;
   const loader=new THREE.GLTFLoader();
   const source=await window.loadCharacterAsset();
   if(!source?.clips.get('Idle'))throw Error('Original idle clip missing');
   const motionNames=['Idle','Walk','Run','Strafe','Crouch'];
   for(const name of motionNames)if(!source.clips.has(name))throw Error('Original clip missing: '+name);
   const renderer=new THREE.WebGLRenderer({preserveDrawingBuffer:true,antialias:false});
   renderer.setSize(180,180,false);
   const camera=new THREE.PerspectiveCamera(40,1,.01,1000);
   const gl=renderer.getContext();
   const rows=[],visualSheets=[];
   const digitColors=['#ffd65a','#49e9e8','#67ee8a','#fe90cc','#b69bff'];
   const digitNames=['Thumb','Index','Middle','Ring','Pinky'];
   const cellW=192,cellH=200;
   const makeSheet=()=>{
    const canvas=document.createElement('canvas');canvas.width=cellW*4;canvas.height=cellH*3;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#172231';ctx.fillRect(0,0,canvas.width,canvas.height);
    visualSheets.push(canvas);return canvas;
   };
   function captureJointViews(model,id,row){
    const sheet=visualSheets[Math.floor(row/3)]||makeSheet(),ctx=sheet.getContext('2d');
    const lighting=new THREE.Scene();lighting.background=new THREE.Color(0x172231);
    lighting.add(new THREE.HemisphereLight(0xffffff,0x717171,1.5));
    const light=new THREE.DirectionalLight(0xffffff,1.25);light.position.set(3,4,5);lighting.add(light,model);
    const camera=new THREE.OrthographicCamera();
    renderer.setSize(cellW,cellH,false);
    for(const [sideIndex,side] of ['L','R'].entries()){
     model.updateMatrixWorld(true);
     const wrist=model.getObjectByName('Hand'+side).getWorldPosition(new THREE.Vector3());
     const scale=model.getObjectByName('Forearm'+side).getWorldPosition(new THREE.Vector3()).distanceTo(wrist);
     const cropped=[],p=new THREE.Vector3();
     const bounds=new THREE.Box3();
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const original=mesh.geometry,{position}=original.attributes,idx=original.index;
      const selected=new Uint8Array(position.count);
      for(let i=0;i<position.count;i++){
       p.fromBufferAttribute(position,i);mesh.localToWorld(p);
       const q=p.clone().sub(wrist).divideScalar(scale);
       if(Math.abs(q.x)<.68&&q.y<.13&&q.y>-1.58&&q.z>-.8&&q.z<1.0)selected[i]=1;
      }
      const indices=[];
      for(let i=0;i<(idx?.count??position.count);i+=3){
       const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
       if(selected[a]&&selected[b]&&selected[c]){
        indices.push(a,b,c);
        for(const v of [a,b,c]){p.fromBufferAttribute(position,v);mesh.localToWorld(p);bounds.expandByPoint(p);}
       }
      }
      const g=original.clone();g.setIndex(indices);mesh.geometry=g;cropped.push({mesh,original,g});
     });
     const center=bounds.isEmpty()?wrist.clone().add(new THREE.Vector3(0,-.55*scale,.1*scale)):bounds.getCenter(new THREE.Vector3());
     const size=bounds.isEmpty()?new THREE.Vector3(scale,scale*1.5,scale):bounds.getSize(new THREE.Vector3());
     const h=Math.max(size.y,size.z*cellH/cellW,scale*1.2)*1.22;
     camera.left=-h*cellW/cellH/2;camera.right=-camera.left;camera.top=h/2;camera.bottom=-camera.top;
     camera.near=.001;camera.far=20;
     camera.position.copy(center).add(new THREE.Vector3(side==='L'?-4*scale:4*scale,0,0));
     camera.up.set(0,1,0);camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
     const probe=model.getObjectByName('Thumb1'+side),rest=probe.quaternion.clone();
     for(let pose=0;pose<2;pose++){
      if(pose)probe.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),Math.PI/5);
      model.updateMatrixWorld(true);
      renderer.render(lighting,camera);
      const x=(sideIndex*2+pose)*cellW,y=row%3*cellH;
      ctx.drawImage(renderer.domElement,x,y);
      const project=v=>{const q=v.clone().project(camera);return [x+(q.x+1)*cellW/2,y+(1-q.y)*cellH/2];};
      for(const [i,digit] of digitNames.entries()){
       const joints=[1,2,3].map(n=>model.getObjectByName(digit+n+side));
       if(id==='raze'&&side==='L'&&digit==='Pinky')continue;
       const points=joints.map(b=>project(b.getWorldPosition(new THREE.Vector3())));
       ctx.strokeStyle=digitColors[i];ctx.fillStyle=digitColors[i];ctx.lineWidth=1.6;
       ctx.beginPath();points.forEach(([a,b],n)=>n?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.stroke();
       for(const [n,[a,b]] of points.entries()){
        ctx.beginPath();ctx.arc(a,b,n===1&&digit==='Index'?3.6:2.4,0,Math.PI*2);ctx.fill();
       }
      }
      ctx.fillStyle='rgba(12,18,25,.8)';ctx.fillRect(x,y,cellW,19);
      ctx.fillStyle='#fff';ctx.font='11px sans-serif';ctx.fillText(id+' '+side+' '+(pose?'Thumb1 +36 deg':'rest'),x+5,y+13);
     }
     probe.quaternion.copy(rest);model.updateMatrixWorld(true);
     for(const {mesh,original,g} of cropped){mesh.geometry=original;g.dispose();}
    }
    lighting.remove(model);renderer.setSize(180,180,false);
   }
   for(const id of ids){
    try{
     const asset=await loader.loadAsync('/assets/characters/'+id+'_rigged.glb');
     const model=asset.scene;
     let meshes=0,textured=0,bones=0;
     model.traverse(obj=>{
      if(obj.isBone)bones++;
      if(obj.isSkinnedMesh){
       meshes++;obj.frustumCulled=false;
       for(const m of [].concat(obj.material||[]))if(m.map?.image)textured++;
      }
     });
     model.updateMatrixWorld(true);
     const skinMatrices=[];
     model.traverse(o=>{
      if(o.isSkinnedMesh)skinMatrices.push({mesh:o,before:o.skeleton.bones.map((bone,i)=>bone.matrixWorld.clone().multiply(o.skeleton.boneInverses[i]))});
     });
     const originalDigitSamples=[];
     if(id==='raze')model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const fingerIds=new Set(mesh.skeleton.bones.map((b,i)=>/^Pinky[123]L$/.test(b.name)?i:-1).filter(i=>i>=0));
      const index=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight,position=mesh.geometry.attributes.position;
      const readers=['getX','getY','getZ','getW'];
      mesh.skeleton.update();
      for(let i=0;i<position.count;i++){
       if(!readers.some(get=>fingerIds.has(index[get](i))&&weights[get](i)>0))continue;
       const point=new THREE.Vector3().fromBufferAttribute(position,i);
       originalDigitSamples.push({mesh,i,before:mesh.boneTransform(i,point).clone()});
      }
     });
     const fixedFingers=window.applyFingerRestCorrections(model,id);
     const isolatedFingerInfluences=model.userData.isolatedFingerInfluences||0;
     const digitRepair=model.userData.digitSkinRepair;
     if(!digitRepair?.changed)throw Error('No digit skin vertices repaired');
     const thumbRegion=model.userData.thumbRegionAudit;
     if(!thumbRegion?.L||!thumbRegion?.R)throw Error('Thumb exterior region missing');
     let webVertices=0,webThumbWeight=0;
     model.updateMatrixWorld(true);
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      for(const side of ['L','R']){
       const region=thumbRegion[side],index=new THREE.Vector3(...region.index),lateral=new THREE.Vector3(...region.lateral);
       const wrist=model.getObjectByName('Hand'+side).getWorldPosition(new THREE.Vector3());
       const size=model.getObjectByName('Forearm'+side).getWorldPosition(new THREE.Vector3()).distanceTo(wrist);
       const p=new THREE.Vector3(),pattern=new RegExp('^Thumb[123]'+side+'
     const fingerPattern=/^(Thumb|Index|Middle|Ring|Pinky)([123])([LR])$/;
     const jointMass={};
     let mixedDigits=0,invalidWeights=0;
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {skinIndex,skinWeight}=mesh.geometry.attributes;
      for(let i=0;i<skinIndex.count;i++){
       const families=new Set();let sum=0;
       for(const get of ['getX','getY','getZ','getW']){
        const w=skinWeight[get](i);
        if(w<=0)continue;sum+=w;
        const name=mesh.skeleton.bones[skinIndex[get](i)]?.name,match=fingerPattern.exec(name||'');
        if(match){families.add(match[1]+match[3]);jointMass[name]=(jointMass[name]||0)+w;}
       }
       if(families.size>1)mixedDigits++;
       if(!Number.isFinite(sum)||Math.abs(sum-1)>1e-5)invalidWeights++;
      }
     });
     if(mixedDigits||invalidWeights)throw Error('Digit skin isolation failed: '+JSON.stringify({mixedDigits,invalidWeights}));
     const unusedJoints=[];
     for(const side of ['L','R'])for(const digit of ['Thumb','Index','Middle','Ring','Pinky'])for(let n=1;n<=3;n++){
      const name=digit+n+side;
      if(!(jointMass[name]>0)&&!(id==='raze'&&/^Pinky[123]L$/.test(name)))unusedJoints.push(name);
     }
     if(unusedJoints.length)throw Error('Unweighted digit joints: '+unusedJoints.join(','));
     // Exercise the actual skinned surface, not merely the names and weights.
     const probes=[];
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      const best=new Map(),readers=['getX','getY','getZ','getW'];
      for(let i=0;i<position.count;i++){
       let family=null;
       for(const get of readers){
        const weight=skinWeight[get](i);
        if(weight<=0)continue;
        const name=mesh.skeleton.bones[skinIndex[get](i)]?.name;
        const match=fingerPattern.exec(name||'');
        if(match)family=match[1]+match[3];
       }
       for(const get of readers){
        const weight=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name;
        if(weight<=.05||!name)continue;
        if(!fingerPattern.test(name)&&(!/^Hand[LR]$/.test(name)||family))continue;
        const list=best.get(name)||[];
        if(list.length<4||weight>list[list.length-1].weight){
         list.push({mesh,i,weight,family,name});
         list.sort((a,b)=>b.weight-a.weight);
         if(list.length>4)list.pop();
         best.set(name,list);
        }
       }
      }
      mesh.skeleton.update();
      for(const list of best.values())for(const probe of list){
       const p=new THREE.Vector3().fromBufferAttribute(position,probe.i);
       probes.push({...probe,base:mesh.boneTransform(probe.i,p).clone()});
      }
     });
     let independentJoints=0,maxForeignMotion=0;
     for(const name of Object.keys(jointMass)){
      const bone=model.getObjectByName(name),family=name.slice(0,-2)+name.slice(-1);
      const rest=bone.quaternion.clone();
      bone.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),.12);
      model.updateMatrixWorld(true);
      for(const {mesh} of skinMatrices)mesh.skeleton.update();
      let ownMotion=0;
      for(const probe of probes){
       const p=new THREE.Vector3().fromBufferAttribute(probe.mesh.geometry.attributes.position,probe.i);
       const movement=probe.mesh.boneTransform(probe.i,p).distanceTo(probe.base);
       if(probe.family===family)ownMotion=Math.max(ownMotion,movement);
       else maxForeignMotion=Math.max(maxForeignMotion,movement);
      }
      bone.quaternion.copy(rest);model.updateMatrixWorld(true);
      for(const {mesh} of skinMatrices)mesh.skeleton.update();
      if(!(ownMotion>1e-6))throw Error('Joint does not deform its own skin: '+name);
      independentJoints++;
     }
     if(!Number.isFinite(maxForeignMotion)||maxForeignMotion>1e-5)throw Error('Adjacent finger or palm moves: '+maxForeignMotion);

     if(id==='raze'){
      if(!originalDigitSamples.length||!isolatedFingerInfluences)throw Error('Expected unmapped digit influences');
      for(const {mesh,i,before} of originalDigitSamples){
       const point=new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i);
       mesh.skeleton.update();
       if(mesh.boneTransform(i,point).distanceTo(before)>1e-4)throw Error('Unmapped digit repair changed rest geometry');
       const index=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
       for(const get of ['getX','getY','getZ','getW']){
        if(weights[get](i)>0&&/^Pinky[123]L$/.test(mesh.skeleton.bones[index[get](i)].name))throw Error('Unmapped digit still influences skin');
       }
      }
     }
     if(fixedFingers!==(id==='raze'?27:30))throw Error('Unexpected finger correction count: '+fixedFingers);
     let restError=0;
     for(const {mesh,before} of skinMatrices)mesh.skeleton.bones.forEach((bone,i)=>{
      const after=bone.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]);
      after.elements.forEach((v,k)=>{restError=Math.max(restError,Math.abs(v-before[i].elements[k]));});
     });
     if(!Number.isFinite(restError)||restError>1e-5)throw Error('Rest skin changed: '+restError);
     captureJointViews(model,id,ids.indexOf(id));
     const clips=window.retargetVisualClips(source,model);
     let hands=null;
     if(id!=='training_bot'){
      const groups=window.buildFirstPersonHands({scene:model,clips}, {forward:.019,inward:-.009,along:-.005,angle:.42});
      hands=groups.map(hand=>{
       const meshes=hand.children.filter(o=>o.isMesh);
       const vertices=meshes.reduce((sum,o)=>sum+o.geometry.attributes.position.count,0);
       const textured=meshes.some(o=>o.material.map?.image&&o.geometry.attributes.uv?.count===o.geometry.attributes.position.count);
       const finite=meshes.every(o=>Array.from(o.geometry.attributes.position.array).every(Number.isFinite));
       const metadata=[hand.userData.wrist,hand.userData.palmDirection,hand.userData.palmNormal,hand.userData.gripCenter,hand.userData.gripFrame].every(v=>v?.toArray().every(Number.isFinite));
       for(const root of [hand,hand.forearm])root?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
       return {vertices,textured,finite,metadata};
      });
     }
     const clip=clips.get('Idle');
     if(!clip?.tracks.length)throw Error('No idle animation tracks');
     const mixer=new THREE.AnimationMixer(model);
     const motions={};
     for(const name of motionNames){
      const motion=clips.get(name);
      if(!motion?.tracks.length)throw Error('No matching '+name+' tracks');
      if(motion.tracks.some(t=>!Array.from(t.values).every(Number.isFinite)))throw Error('Invalid '+name+' values');
      const action=mixer.clipAction(motion);
      action.reset().play();mixer.update(Math.min(.2,motion.duration*.3));
      let finite=true;
      model.traverse(o=>{if(o.isBone&&![...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()].every(Number.isFinite))finite=false;});
      if(!finite)throw Error('Invalid '+name+' bone transforms');
      motions[name]=motion.tracks.length;
      action.stop();
     }
     let carryLayers=null;
     {
      const layers=['IdleHeld','WeaponReady','GripL','GripR'];
      carryLayers=Object.fromEntries(layers.map(name=>[name,clips.get(name)?.tracks.length||0]));
      if(Object.values(carryLayers).some(n=>n===0))throw Error('Missing carry preview layer');
      window.applyCharacterCarryPreview({clips},model,mixer);
      if(layers.some(name=>!mixer.clipAction(clips.get(name)).isRunning()))throw Error('Carry preview layer not playing');
     }
     model.updateMatrixWorld(true);
     const bounds=new THREE.Box3().setFromObject(model);
     const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
     if(!Number.isFinite(size.y)||size.y<=0)throw Error('Invalid model bounds');
     const scene=new THREE.Scene();scene.background=new THREE.Color(0x101923);
     scene.add(new THREE.HemisphereLight(0xffffff,0x555555,1.5));
     const light=new THREE.DirectionalLight(0xffffff,1.2);light.position.set(3,4,5);scene.add(light,model);
     const extent=Math.max(size.x,size.y,size.z,.1);
     camera.position.copy(center).add(new THREE.Vector3(extent*.15,extent*.03,extent*2.4));
     camera.lookAt(center);
     renderer.render(scene,camera);
     const pixels=new Uint8Array(180*180*4);gl.readPixels(0,0,180,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     let drawn=0;
     for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>12)drawn++;
     rows.push({id,bones,meshes,textured,idleTracks:clip.tracks.length,motions,hands,carryLayers,fixedFingers,isolatedFingerInfluences,digitRepair,thumbRegion,webVertices,webThumbWeight,mixedDigits,invalidWeights,unusedJoints,independentJoints,maxForeignMotion,restError,drawn});
     mixer.stopAllAction();mixer.uncacheRoot(model);
     const geometries=new Set(),materials=new Set(),textures=new Set();
     model.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[])){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});
     for(const item of [...geometries,...materials,...textures])item.dispose();
    }catch(error){rows.push({id,error:String(error)});}
   }
   renderer.dispose();
   const maps=[];
   for(const id of ['ascent','haven','pearl','lotus']){
    const image=new Image();image.src='/assets/loading/'+id+'.webp';await image.decode();
    maps.push({id,width:image.naturalWidth,height:image.naturalHeight});
   }
   return {rows,maps,visualSheets:visualSheets.map(canvas=>canvas.toDataURL('image/jpeg',.72).split(',')[1])};
  },ids);
  const sheets=result.visualSheets;delete result.visualSheets;
  for(const [index,sheet] of sheets.entries()){
   for(let offset=0;offset<sheet.length;offset+=5000)console.log('JOINT_SHEET '+index+' '+offset+' '+sheet.slice(offset,offset+5000));
  }
  console.log(JSON.stringify(result,null,2));
  for(const row of result.rows){
   assert.ok(!row.error,row.id+': '+row.error);
   assert.ok(row.bones>=51&&row.meshes>0&&row.textured>0&&row.idleTracks>0&&row.drawn>100,row.id+': '+JSON.stringify(row));
   if(row.id!=='training_bot')assert.ok(row.hands?.length===2&&row.hands.every(h=>h.vertices>0&&h.textured&&h.finite&&h.metadata),row.id+' first-person hands: '+JSON.stringify(row.hands));
  }
  assert.equal(result.rows.length,11);
  for(const map of result.maps)assert.ok(map.width>0&&map.height>0,map.id);
  console.log('Browser visual assets: 11 models and 4 images loaded and checked');
 }finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
);
       for(let i=0;i<position.count;i++){
        let handMass=0,thumbMass=0;
        for(const get of ['getX','getY','getZ','getW']){
         const w=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name||'';
         if(name.endsWith(side)&&/^(Hand|Thumb|Index|Middle|Ring|Pinky)/.test(name))handMass+=w;
         if(pattern.test(name))thumbMass+=w;
        }
        if(handMass<.1)continue;
        p.fromBufferAttribute(position,i);mesh.localToWorld(p);p.sub(wrist).divideScalar(size);
        if(p.clone().sub(index).dot(lateral)>region.cutoff-1e-6)continue;
        webVertices++;webThumbWeight=Math.max(webThumbWeight,thumbMass);
       }
      }
     });
     if(!webVertices||webThumbWeight>1e-6)throw Error('Thumb moves protected palm/web vertices: '+webThumbWeight);
     const fingerPattern=/^(Thumb|Index|Middle|Ring|Pinky)([123])([LR])$/;
     const jointMass={};
     let mixedDigits=0,invalidWeights=0;
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {skinIndex,skinWeight}=mesh.geometry.attributes;
      for(let i=0;i<skinIndex.count;i++){
       const families=new Set();let sum=0;
       for(const get of ['getX','getY','getZ','getW']){
        const w=skinWeight[get](i);
        if(w<=0)continue;sum+=w;
        const name=mesh.skeleton.bones[skinIndex[get](i)]?.name,match=fingerPattern.exec(name||'');
        if(match){families.add(match[1]+match[3]);jointMass[name]=(jointMass[name]||0)+w;}
       }
       if(families.size>1)mixedDigits++;
       if(!Number.isFinite(sum)||Math.abs(sum-1)>1e-5)invalidWeights++;
      }
     });
     if(mixedDigits||invalidWeights)throw Error('Digit skin isolation failed: '+JSON.stringify({mixedDigits,invalidWeights}));
     const unusedJoints=[];
     for(const side of ['L','R'])for(const digit of ['Thumb','Index','Middle','Ring','Pinky'])for(let n=1;n<=3;n++){
      const name=digit+n+side;
      if(!(jointMass[name]>0)&&!(id==='raze'&&/^Pinky[123]L$/.test(name)))unusedJoints.push(name);
     }
     if(unusedJoints.length)throw Error('Unweighted digit joints: '+unusedJoints.join(','));
     // Exercise the actual skinned surface, not merely the names and weights.
     const probes=[];
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      const best=new Map(),readers=['getX','getY','getZ','getW'];
      for(let i=0;i<position.count;i++){
       let family=null;
       for(const get of readers){
        const weight=skinWeight[get](i);
        if(weight<=0)continue;
        const name=mesh.skeleton.bones[skinIndex[get](i)]?.name;
        const match=fingerPattern.exec(name||'');
        if(match)family=match[1]+match[3];
       }
       for(const get of readers){
        const weight=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name;
        if(weight<=.05||!name)continue;
        if(!fingerPattern.test(name)&&(!/^Hand[LR]$/.test(name)||family))continue;
        const list=best.get(name)||[];
        if(list.length<4||weight>list[list.length-1].weight){
         list.push({mesh,i,weight,family,name});
         list.sort((a,b)=>b.weight-a.weight);
         if(list.length>4)list.pop();
         best.set(name,list);
        }
       }
      }
      mesh.skeleton.update();
      for(const list of best.values())for(const probe of list){
       const p=new THREE.Vector3().fromBufferAttribute(position,probe.i);
       probes.push({...probe,base:mesh.boneTransform(probe.i,p).clone()});
      }
     });
     let independentJoints=0,maxForeignMotion=0;
     for(const name of Object.keys(jointMass)){
      const bone=model.getObjectByName(name),family=name.slice(0,-2)+name.slice(-1);
      const rest=bone.quaternion.clone();
      bone.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),.12);
      model.updateMatrixWorld(true);
      for(const {mesh} of skinMatrices)mesh.skeleton.update();
      let ownMotion=0;
      for(const probe of probes){
       const p=new THREE.Vector3().fromBufferAttribute(probe.mesh.geometry.attributes.position,probe.i);
       const movement=probe.mesh.boneTransform(probe.i,p).distanceTo(probe.base);
       if(probe.family===family)ownMotion=Math.max(ownMotion,movement);
       else maxForeignMotion=Math.max(maxForeignMotion,movement);
      }
      bone.quaternion.copy(rest);model.updateMatrixWorld(true);
      for(const {mesh} of skinMatrices)mesh.skeleton.update();
      if(!(ownMotion>1e-6))throw Error('Joint does not deform its own skin: '+name);
      independentJoints++;
     }
     if(!Number.isFinite(maxForeignMotion)||maxForeignMotion>1e-5)throw Error('Adjacent finger or palm moves: '+maxForeignMotion);

     if(id==='raze'){
      if(!originalDigitSamples.length||!isolatedFingerInfluences)throw Error('Expected unmapped digit influences');
      for(const {mesh,i,before} of originalDigitSamples){
       const point=new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i);
       mesh.skeleton.update();
       if(mesh.boneTransform(i,point).distanceTo(before)>1e-4)throw Error('Unmapped digit repair changed rest geometry');
       const index=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
       for(const get of ['getX','getY','getZ','getW']){
        if(weights[get](i)>0&&/^Pinky[123]L$/.test(mesh.skeleton.bones[index[get](i)].name))throw Error('Unmapped digit still influences skin');
       }
      }
     }
     if(fixedFingers!==(id==='raze'?27:30))throw Error('Unexpected finger correction count: '+fixedFingers);
     let restError=0;
     for(const {mesh,before} of skinMatrices)mesh.skeleton.bones.forEach((bone,i)=>{
      const after=bone.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]);
      after.elements.forEach((v,k)=>{restError=Math.max(restError,Math.abs(v-before[i].elements[k]));});
     });
     if(!Number.isFinite(restError)||restError>1e-5)throw Error('Rest skin changed: '+restError);
     captureJointViews(model,id,ids.indexOf(id));
     const clips=window.retargetVisualClips(source,model);
     let hands=null;
     if(id!=='training_bot'){
      const groups=window.buildFirstPersonHands({scene:model,clips}, {forward:.019,inward:-.009,along:-.005,angle:.42});
      hands=groups.map(hand=>{
       const meshes=hand.children.filter(o=>o.isMesh);
       const vertices=meshes.reduce((sum,o)=>sum+o.geometry.attributes.position.count,0);
       const textured=meshes.some(o=>o.material.map?.image&&o.geometry.attributes.uv?.count===o.geometry.attributes.position.count);
       const finite=meshes.every(o=>Array.from(o.geometry.attributes.position.array).every(Number.isFinite));
       const metadata=[hand.userData.wrist,hand.userData.palmDirection,hand.userData.palmNormal,hand.userData.gripCenter,hand.userData.gripFrame].every(v=>v?.toArray().every(Number.isFinite));
       for(const root of [hand,hand.forearm])root?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
       return {vertices,textured,finite,metadata};
      });
     }
     const clip=clips.get('Idle');
     if(!clip?.tracks.length)throw Error('No idle animation tracks');
     const mixer=new THREE.AnimationMixer(model);
     const motions={};
     for(const name of motionNames){
      const motion=clips.get(name);
      if(!motion?.tracks.length)throw Error('No matching '+name+' tracks');
      if(motion.tracks.some(t=>!Array.from(t.values).every(Number.isFinite)))throw Error('Invalid '+name+' values');
      const action=mixer.clipAction(motion);
      action.reset().play();mixer.update(Math.min(.2,motion.duration*.3));
      let finite=true;
      model.traverse(o=>{if(o.isBone&&![...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()].every(Number.isFinite))finite=false;});
      if(!finite)throw Error('Invalid '+name+' bone transforms');
      motions[name]=motion.tracks.length;
      action.stop();
     }
     let carryLayers=null;
     {
      const layers=['IdleHeld','WeaponReady','GripL','GripR'];
      carryLayers=Object.fromEntries(layers.map(name=>[name,clips.get(name)?.tracks.length||0]));
      if(Object.values(carryLayers).some(n=>n===0))throw Error('Missing carry preview layer');
      window.applyCharacterCarryPreview({clips},model,mixer);
      if(layers.some(name=>!mixer.clipAction(clips.get(name)).isRunning()))throw Error('Carry preview layer not playing');
     }
     model.updateMatrixWorld(true);
     const bounds=new THREE.Box3().setFromObject(model);
     const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
     if(!Number.isFinite(size.y)||size.y<=0)throw Error('Invalid model bounds');
     const scene=new THREE.Scene();scene.background=new THREE.Color(0x101923);
     scene.add(new THREE.HemisphereLight(0xffffff,0x555555,1.5));
     const light=new THREE.DirectionalLight(0xffffff,1.2);light.position.set(3,4,5);scene.add(light,model);
     const extent=Math.max(size.x,size.y,size.z,.1);
     camera.position.copy(center).add(new THREE.Vector3(extent*.15,extent*.03,extent*2.4));
     camera.lookAt(center);
     renderer.render(scene,camera);
     const pixels=new Uint8Array(180*180*4);gl.readPixels(0,0,180,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     let drawn=0;
     for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>12)drawn++;
     rows.push({id,bones,meshes,textured,idleTracks:clip.tracks.length,motions,hands,carryLayers,fixedFingers,isolatedFingerInfluences,digitRepair,thumbRegion,webVertices,webThumbWeight,mixedDigits,invalidWeights,unusedJoints,independentJoints,maxForeignMotion,restError,drawn});
     mixer.stopAllAction();mixer.uncacheRoot(model);
     const geometries=new Set(),materials=new Set(),textures=new Set();
     model.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[])){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});
     for(const item of [...geometries,...materials,...textures])item.dispose();
    }catch(error){rows.push({id,error:String(error)});}
   }
   renderer.dispose();
   const maps=[];
   for(const id of ['ascent','haven','pearl','lotus']){
    const image=new Image();image.src='/assets/loading/'+id+'.webp';await image.decode();
    maps.push({id,width:image.naturalWidth,height:image.naturalHeight});
   }
   return {rows,maps,visualSheets:visualSheets.map(canvas=>canvas.toDataURL('image/jpeg',.72).split(',')[1])};
  },ids);
  const sheets=result.visualSheets;delete result.visualSheets;
  for(const [index,sheet] of sheets.entries()){
   for(let offset=0;offset<sheet.length;offset+=5000)console.log('JOINT_SHEET '+index+' '+offset+' '+sheet.slice(offset,offset+5000));
  }
  console.log(JSON.stringify(result,null,2));
  for(const row of result.rows){
   assert.ok(!row.error,row.id+': '+row.error);
   assert.ok(row.bones>=51&&row.meshes>0&&row.textured>0&&row.idleTracks>0&&row.drawn>100,row.id+': '+JSON.stringify(row));
   if(row.id!=='training_bot')assert.ok(row.hands?.length===2&&row.hands.every(h=>h.vertices>0&&h.textured&&h.finite&&h.metadata),row.id+' first-person hands: '+JSON.stringify(row.hands));
  }
  assert.equal(result.rows.length,11);
  for(const map of result.maps)assert.ok(map.width>0&&map.height>0,map.id);
  console.log('Browser visual assets: 11 models and 4 images loaded and checked');
 }finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
