// Isolated visual asset check: no room connection or game simulation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const modelFiles=JSON.parse(html.match(/const characterModelFiles=Object\.freeze\((\{[^\n]+\})\);/)[1]);
const from=html.indexOf('function retargetVisualClips(');
const to=html.indexOf('function loadCharacterVisual(',from);
assert.ok(from>=0&&to>from);
const retarget=html.slice(from,to);
const fingerStart=html.indexOf('const fingerRestCorrections=');
assert.ok(fingerStart>=0&&fingerStart<from);
const fingerSource=html.slice(fingerStart,from);
const baseFrom=html.indexOf('const crispAvatarTextures=');
const baseTo=html.indexOf('// Cosmetic character assets',baseFrom);
const poseFrom=html.indexOf('function applyCharacterCarryPreview(');
const poseTo=html.indexOf('const enemyOutlineMaterial=',poseFrom);
assert.ok(baseFrom>=0&&baseTo>baseFrom&&poseFrom>=0&&poseTo>poseFrom);
const baseSource=html.slice(baseFrom,baseTo);
const poseSource=html.slice(poseFrom,poseTo);
const handsFrom=html.indexOf('const detachedViewHandsIds=');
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
  page.on('console',message=>{
   if(message.type()==='warning'&&message.text().startsWith('Character model unavailable'))console.warn(message.text());
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.addScriptTag({path:path.join(root,'node_modules/three/examples/js/utils/SkeletonUtils.js')});
  await page.addScriptTag({content:'const renderer=new THREE.WebGLRenderer({preserveDrawingBuffer:true,antialias:false});\n'+baseSource+'\n'+fingerSource+'\n'+retarget+'\n'+handsSource+'\n'+poseSource+'\nwindow.loadCharacterAsset=loadCharacterAsset;window.applyFingerRestCorrections=applyFingerRestCorrections;window.retargetVisualClips=retargetVisualClips;window.buildFirstPersonHands=buildFirstPersonHands;window.applyCharacterCarryPreview=applyCharacterCarryPreview;'});
  const shaderErrors=[];
  page.on('console',message=>{
   if(message.type()==='error'&&message.text().includes('Shader Error'))shaderErrors.push(message.text());
  });
  const result=await page.evaluate(async ({ids,modelFiles})=>{
   const THREE=window.THREE;
   const loader=new THREE.GLTFLoader();
   const source=await window.loadCharacterAsset();
   if(!source?.clips.get('Idle'))throw Error('Original idle clip missing');
   const motionNames=['Idle','Walk','Run','Strafe','Crouch'];
   for(const name of motionNames)if(!source.clips.has(name))throw Error('Original clip missing: '+name);
   renderer.setSize(180,180,false);
   const camera=new THREE.PerspectiveCamera(40,1,.01,1000);
   const gl=renderer.getContext();
   const rows=[],visualSheets=[];
   const digitColors=['#ffd65a','#49e9e8','#67ee8a','#fe90cc','#b69bff'];
   const digitNames=['Thumb','Index','Middle','Ring','Pinky'];
   const cellW=192,cellH=200;
   const makeSheet=()=>{
    const canvas=document.createElement('canvas');canvas.width=cellW*6;canvas.height=cellH*2;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#172231';ctx.fillRect(0,0,canvas.width,canvas.height);
    visualSheets.push(canvas);return canvas;
   };
   function captureJointViews(model,id,row){
    const sheet=makeSheet(),ctx=sheet.getContext('2d');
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
     const views=['rest','Thumb1','Index2','Middle2','Ring2','Pinky2'];
     for(const [pose,name] of views.entries()){
      const probe=pose?model.getObjectByName(name+side):null,rest=probe?.quaternion.clone();
      if(probe&&!(id==='raze'&&side==='L'&&name==='Pinky2'))probe.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),Math.PI/5);
      model.updateMatrixWorld(true);
      renderer.render(lighting,camera);
      const x=pose*cellW,y=sideIndex*cellH;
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
      ctx.fillStyle='#fff';ctx.font='11px sans-serif';ctx.fillText(id+' '+side+' '+(pose?name+' +36 deg':'rest'),x+5,y+13);
      if(probe)probe.quaternion.copy(rest);
      model.updateMatrixWorld(true);
     }
     for(const {mesh,original,g} of cropped){mesh.geometry=original;g.dispose();}
    }
    lighting.remove(model);renderer.setSize(180,180,false);
   }
   for(const id of ids){
    try{
     const asset=await loader.loadAsync('/assets/characters/'+modelFiles[id]);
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
     const originalIndexProbes=[];
     model.updateMatrixWorld(true);
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      mesh.skeleton.update();
      for(let i=0;i<position.count;i++){
       let indexMass=0,side=null;
       for(const get of ['getX','getY','getZ','getW']){
        const name=mesh.skeleton.bones[skinIndex[get](i)]?.name||'';
        const match=/^Index[23]([LR])$/.exec(name);
        if(match){indexMass+=skinWeight[get](i);side=match[1];}
       }
       if(indexMass<.8||!side)continue;
       const p=new THREE.Vector3().fromBufferAttribute(position,i);
       originalIndexProbes.push({mesh,i,side,rest:mesh.localToWorld(mesh.boneTransform(i,p)).clone()});
      }
     });
     // Final playable GLBs are already authored; runtime repair metadata applies only to the legacy training bot.
     const finalRig=id!=='training_bot';
     let fixedFingers=0,newDigitRig=null,isolatedFingerInfluences=0,digitRepair=null,longDigitAudit=null,longDigitFitted=0,unresolvedLongDigits=[],thumbRegion=null,thumbTipAudit=null,webVertices=0,webThumbWeight=0;
     if(!finalRig){
     const oldJettBones=id==='jett'?Object.fromEntries(['L','R'].flatMap(side=>['Thumb','Index','Middle','Ring','Pinky'].flatMap(digit=>[1,2,3].map(n=>[digit+n+side,model.getObjectByName(digit+n+side)])))):null;
     fixedFingers=window.applyFingerRestCorrections(model,id);
     newDigitRig=model.userData.newDigitRig||null;
     if(id==='jett'){
      if(newDigitRig?.replaced!==30||newDigitRig.detached!==30)throw Error('Jett original finger bones not fully removed');
      for(const [name,old] of Object.entries(oldJettBones)){
       const next=model.getObjectByName(name);
       if(next===old||!next?.isBone||model.getObjectById(old.id))throw Error('Old Jett bone remains '+name);
       const expected=name.replace(/[123]([LR])$/,(_,side)=>name.endsWith('1'+side)?'':(Number(name.slice(-2,-1))-1)+side);
       const parent=name.slice(-2,-1)==='1'?'Hand'+name.slice(-1):expected;
       if(next.parent?.name!==parent)throw Error('Wrong new Jett joint parent '+name);
      }
     }
     isolatedFingerInfluences=model.userData.isolatedFingerInfluences||0;
     digitRepair=model.userData.digitSkinRepair;
     if(!digitRepair?.changed)throw Error('No digit skin vertices repaired');
     if(!digitRepair.transitions?.softenedVertices)throw Error('No digit boundary transitions applied');
     longDigitAudit=model.userData.longDigitAudit;
     const expectedLong=id==='raze'?7:8;
     if(Object.keys(longDigitAudit||{}).length!==expectedLong)throw Error('Incomplete long digit audit');
     longDigitFitted=Object.values(longDigitAudit).filter(v=>v.fitted).length;
     unresolvedLongDigits=Object.entries(longDigitAudit).filter(([,v])=>!v.fitted).map(([name])=>name);
     for(const [name,v] of Object.entries(longDigitAudit)){
      if(v.fitted&&(!v.pivots?.every(p=>p.length===3&&p.every(Number.isFinite))||!(v.extent>.12)))throw Error('Invalid measured joint centers: '+name);
     }
     thumbRegion=model.userData.thumbRegionAudit;
     if(!thumbRegion?.L||!thumbRegion?.R)throw Error('Thumb exterior region missing');
     webVertices=0;webThumbWeight=0;
     model.updateMatrixWorld(true);
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      for(const side of ['L','R']){
       const region=thumbRegion[side],index=new THREE.Vector3(...region.index),lateral=new THREE.Vector3(...region.lateral),down=new THREE.Vector3(...region.down);
       const wrist=model.getObjectByName('Hand'+side).getWorldPosition(new THREE.Vector3());
       const size=model.getObjectByName('Forearm'+side).getWorldPosition(new THREE.Vector3()).distanceTo(wrist);
       const p=new THREE.Vector3(),pattern=new RegExp('^Thumb[123]'+side+'$');
       for(let i=0;i<position.count;i++){
        let handMass=0,thumbMass=0;
        for(const get of ['getX','getY','getZ','getW']){
         const w=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name||'';
         if(name.endsWith(side)&&/^(Hand|Thumb|Index|Middle|Ring|Pinky)/.test(name))handMass+=w;
         if(pattern.test(name))thumbMass+=w;
        }
        if(handMass<.1)continue;
        p.fromBufferAttribute(position,i);mesh.localToWorld(p);p.sub(wrist).divideScalar(size);
        const delta=p.clone().sub(index);
        const outside=delta.dot(lateral)-THREE.MathUtils.clamp(delta.dot(down),0,region.indexSpan)*region.indexSlope;
        if(outside>region.cutoff-1e-6)continue;
        webVertices++;webThumbWeight=Math.max(webThumbWeight,thumbMass);
       }
      }
     });
     if(!webVertices||webThumbWeight>1e-6)throw Error('Thumb moves protected palm/web vertices: '+webThumbWeight);
     // Test motion of the exterior tip, selected geometrically, not by its assigned bone.
     thumbTipAudit={};
     for(const side of ['L','R']){
      const region=thumbRegion[side];
      const wrist=model.getObjectByName('Hand'+side).getWorldPosition(new THREE.Vector3());
      const size=model.getObjectByName('Forearm'+side).getWorldPosition(new THREE.Vector3()).distanceTo(wrist);
      const tip=new THREE.Vector3(...region.tip),basePoint=new THREE.Vector3(...region.pivots[0]);
      const probes=[];
      model.traverse(mesh=>{
       if(!mesh.isSkinnedMesh)return;
       const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
       mesh.skeleton.update();
       for(let i=0;i<position.count;i++){
        const p=new THREE.Vector3().fromBufferAttribute(position,i),world=mesh.localToWorld(p.clone()).sub(wrist).divideScalar(size);
        if(world.distanceTo(tip)>region.radius*.70)continue;
        let handMass=0,thumbMass=0;
        for(const get of ['getX','getY','getZ','getW']){
         const w=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name||'';
         if(name.endsWith(side)&&/^(Hand|Thumb|Index|Middle|Ring|Pinky)/.test(name))handMass+=w;
         if(new RegExp('^Thumb[123]'+side+'$').test(name))thumbMass+=w;
        }
        if(handMass<.6)continue;
        probes.push({mesh,i,thumbMass,rest:mesh.localToWorld(mesh.boneTransform(i,p)).clone(),distance:world.distanceTo(basePoint)});
       }
      });
      const bone=model.getObjectByName('Thumb1'+side),rest=bone.quaternion.clone();
      bone.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),Math.PI/5);
      model.updateMatrixWorld(true);
      let moving=0,strong=0,max=0,sum=0;
      for(const probe of probes){
       probe.mesh.skeleton.update();
       const p=new THREE.Vector3().fromBufferAttribute(probe.mesh.geometry.attributes.position,probe.i);
       const move=probe.mesh.localToWorld(probe.mesh.boneTransform(probe.i,p)).distanceTo(probe.rest)/size;
       if(move>.025)moving++;
       if(probe.thumbMass>.5)strong++;
       max=Math.max(max,move);sum+=move;
      }
      bone.quaternion.copy(rest);model.updateMatrixWorld(true);
      for(const probe of probes)probe.mesh.skeleton.update();
      thumbTipAudit[side]={fitted:region.fitted,vertices:probes.length,moving,strong,max,mean:probes.length?sum/probes.length:0};
      const indexProbes=originalIndexProbes.filter(p=>p.side===side);
      let maxIndexMotion=0,indexThumbWeight=0;
      bone.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),Math.PI/5);model.updateMatrixWorld(true);
      for(const probe of indexProbes){
       const {mesh,i}=probe;mesh.skeleton.update();
       const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
       const p=new THREE.Vector3().fromBufferAttribute(position,i);
       const q=mesh.localToWorld(mesh.boneTransform(i,p));
       maxIndexMotion=Math.max(maxIndexMotion,q.distanceTo(probe.rest)/size);
       let w=0;
       for(const get of ['getX','getY','getZ','getW']){
        if(new RegExp('^Thumb[123]'+side+'$').test(mesh.skeleton.bones[skinIndex[get](i)]?.name||''))w+=skinWeight[get](i);
       }
       indexThumbWeight=Math.max(indexThumbWeight,w);
      }
      bone.quaternion.copy(rest);model.updateMatrixWorld(true);
      for(const probe of indexProbes)probe.mesh.skeleton.update();
      thumbTipAudit[side].originalIndexVertices=indexProbes.length;
      thumbTipAudit[side].maxOriginalIndexMotion=maxIndexMotion;
      thumbTipAudit[side].originalIndexThumbWeight=indexThumbWeight;
      if(indexThumbWeight>1e-6||maxIndexMotion>1e-3)throw Error('Thumb moves source index surface '+side+': '+maxIndexMotion);
     }
     }
     const fingerPattern=/^(Thumb|Index|Middle|Ring|Pinky)([123])([LR])$/;
     const jointMass={};
     let mixedDigits=0,invalidWeights=0,seamGroups=0,maxSeamDifference=0;
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
      const seamMap=new Map();
      for(let i=0;i<skinIndex.count;i++){
       const jointWeights=new Map();let isHand=false,hasDigit=false;
       for(const get of ['getX','getY','getZ','getW']){
        const w=skinWeight[get](i),index=skinIndex[get](i),name=mesh.skeleton.bones[index]?.name||'';
        if(w<=1e-7)continue;
        jointWeights.set(index,w);
        if(fingerPattern.test(name)){isHand=true;hasDigit=true;}else if(/^Hand[LR]$/.test(name))isHand=true;
       }
       if(isHand){
        const key=[position.getX(i),position.getY(i),position.getZ(i)].map(v=>Math.round(v*1e6)).join(',');
        const old=seamMap.get(key);
        if(old&&(old.hasDigit||hasDigit)){
         seamGroups++;
         for(const index of new Set([...old.weights.keys(),...jointWeights.keys()])){
          maxSeamDifference=Math.max(maxSeamDifference,Math.abs((old.weights.get(index)||0)-(jointWeights.get(index)||0)));
         }
        }else if(!old)seamMap.set(key,{weights:jointWeights,hasDigit});
       }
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
     // Allow small exported weight rounding differences at identical positions.
     if(maxSeamDifference>5e-5)throw Error('Inconsistent weights across a digit texture seam: '+maxSeamDifference);
     const unusedJoints=[];
     for(const side of ['L','R'])for(const digit of ['Thumb','Index','Middle','Ring','Pinky'])for(let n=1;n<=3;n++){
      const name=digit+n+side;
      if(!(jointMass[name]>0))unusedJoints.push(name);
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
     if(independentJoints!==30)throw Error('Incomplete independent joint test: '+independentJoints);
     if(!Number.isFinite(maxForeignMotion)||maxForeignMotion>1e-5)throw Error('Adjacent finger or palm moves: '+maxForeignMotion);

     if(!finalRig&&id==='raze'){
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
     if(!finalRig&&fixedFingers!==30)throw Error('Unexpected finger correction count: '+fixedFingers);
     let restError=0;
     for(const {mesh,before} of skinMatrices)mesh.skeleton.bones.forEach((bone,i)=>{
      const after=bone.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]);
      after.elements.forEach((v,k)=>{restError=Math.max(restError,Math.abs(v-before[i].elements[k]));});
     });
     if(!Number.isFinite(restError)||restError>1e-5)throw Error('Rest skin changed: '+restError);
     // Measure actual triangle-edge distortion rather than only testing bone ownership.
     const edgeMeshes=[];
     model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {position,skinIndex,skinWeight}=mesh.geometry.attributes,index=mesh.geometry.index;
      const active=new Uint8Array(position.count),families=new Array(position.count);
      const reads=['getX','getY','getZ','getW'];
      const p=new THREE.Vector3();
      const base=new Float32Array(position.count*3);
      mesh.skeleton.update();
      for(let i=0;i<position.count;i++){
       let family=null;
       for(const get of reads){
        const w=skinWeight[get](i),name=mesh.skeleton.bones[skinIndex[get](i)]?.name||'';
        if(w<=1e-6)continue;
        const m=fingerPattern.exec(name);
        if(m)family=m[1]+m[3];
       }
       families[i]=family;
       if(family)active[i]=1;
       p.fromBufferAttribute(position,i);mesh.boneTransform(i,p);base.set(p.toArray(),i*3);
      }
      const length=(array,a,b)=>Math.hypot(array[a*3]-array[b*3],array[a*3+1]-array[b*3+1],array[a*3+2]-array[b*3+2]);
      const edges=new Map(),vertexSet=new Set();
      const extent=new THREE.Box3().setFromBufferAttribute(position).getSize(new THREE.Vector3()).length();
      const minLength=extent*.0003;
      for(let i=0;i<(index?.count??position.count);i+=3){
       const triangle=[0,1,2].map(n=>index?index.getX(i+n):i+n);
       for(const [a,b] of [[triangle[0],triangle[1]],[triangle[1],triangle[2]],[triangle[2],triangle[0]]]){
        if(!active[a]&&!active[b])continue;
        const key=Math.min(a,b)+':'+Math.max(a,b);
        if(edges.has(key))continue;
        const rest=length(base,a,b);
        if(rest<minLength)continue;
        edges.set(key,{a,b,rest,familyA:families[a],familyB:families[b]});
        vertexSet.add(a);vertexSet.add(b);
       }
      }
      if(edges.size)edgeMeshes.push({mesh,base,edges:[...edges.values()],vertices:[...vertexSet],length});
     });
     const edgeAudit={};
     for(const side of ['L','R'])for(const digit of ['Thumb','Index','Middle','Ring','Pinky']){
      const family=digit+side;
      for(const joint of [1,2,3]){
       const name=digit+joint+side,bone=model.getObjectByName(name),rest=bone.quaternion.clone();
       bone.rotateOnAxis(new THREE.Vector3(1,1,.5).normalize(),Math.PI/5);
       model.updateMatrixWorld(true);
       let own=[],boundary=[],max=0,extreme=0,worst=null;
       for(const {mesh,base,edges,vertices,length} of edgeMeshes){
        mesh.skeleton.update();
        const p=new THREE.Vector3(),posed=new Float32Array(base.length);
        for(const i of vertices){
         p.fromBufferAttribute(mesh.geometry.attributes.position,i);
         mesh.boneTransform(i,p);posed.set(p.toArray(),i*3);
        }
        for(const e of edges){
         if(e.familyA!==family&&e.familyB!==family)continue;
         const ratio=length(posed,e.a,e.b)/e.rest;
         if(!Number.isFinite(ratio))throw Error('Invalid edge deformation '+name);
         const within=e.familyA===family&&e.familyB===family;
         (within?own:boundary).push(ratio);
         if(ratio>2)extreme++;
         if(ratio>max){
          max=ratio;
          worst={within,rest:e.rest,a:Array.from(base.slice(e.a*3,e.a*3+3)),b:Array.from(base.slice(e.b*3,e.b*3+3)),families:[e.familyA,e.familyB]};
         }
        }
       }
       bone.quaternion.copy(rest);model.updateMatrixWorld(true);
       for(const {mesh} of edgeMeshes)mesh.skeleton.update();
       const p95=values=>{values.sort((a,b)=>a-b);return values.length?values[Math.floor((values.length-1)*.95)]:null;};
       edgeAudit[name]={edges:own.length+boundary.length,withinP95:p95(own),boundaryP95:p95(boundary),max,extreme,worst};
      }
     }
     const worstEdges=Object.entries(edgeAudit).sort((a,b)=>b[1].max-a[1].max).slice(0,5);
     const edgeSummary={joints:Object.keys(edgeAudit).length,edges:Object.values(edgeAudit).reduce((s,v)=>s+v.edges,0),extreme:Object.values(edgeAudit).reduce((s,v)=>s+v.extreme,0),worstEdges};
     if(edgeSummary.joints!==30)throw Error('Incomplete deformation audit');
     captureJointViews(model,id,ids.indexOf(id));
     const clips=window.retargetVisualClips(source,model);
     let hands=null;
     if(id!=='training_bot'){
      const groups=window.buildFirstPersonHands({scene:model,clips,id}, {forward:.019,inward:-.009,along:-.005,angle:.42});
      hands=groups.map(hand=>{
       const meshes=hand.children.filter(o=>o.isMesh);
       const vertices=meshes.reduce((sum,o)=>sum+o.geometry.attributes.position.count,0);
       const textured=meshes.some(o=>o.material.map?.image&&o.geometry.attributes.uv?.count===o.geometry.attributes.position.count);
       const finite=meshes.every(o=>Array.from(o.geometry.attributes.position.array).every(Number.isFinite));
       const metadata=[hand.userData.wrist,hand.userData.palmDirection,hand.userData.palmNormal,hand.userData.gripCenter,hand.userData.gripFrame].every(v=>v?.toArray().every(Number.isFinite));
       const arm=hand.forearm;
       const armMeshes=arm?.children||[];
       const wristBlend=armMeshes.length>0&&armMeshes.every(mesh=>{
        const weights=mesh.geometry.getAttribute('wristWeight');
        return weights?.count===mesh.geometry.getAttribute('position').count&&
         Array.from(weights.array).every(weight=>Number.isFinite(weight)&&weight>=0&&weight<=1);
       })&&armMeshes.some(mesh=>mesh.geometry.getAttribute('wristWeight').array.includes(1));
       const seamScene=new THREE.Scene();
       seamScene.add(hand,arm,new THREE.HemisphereLight(0xffffff,0x555555,1));
       renderer.compile(seamScene,camera);
       for(const root of [hand,arm])root?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
       return {vertices,textured,finite,metadata,wristBlend};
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
     rows.push({id,bones,meshes,textured,idleTracks:clip.tracks.length,motions,hands,carryLayers,fixedFingers,newDigitRig,isolatedFingerInfluences,digitRepair,longDigitAudit,longDigitFitted,unresolvedLongDigits,thumbRegion,thumbTipAudit,webVertices,webThumbWeight,mixedDigits,invalidWeights,seamGroups,maxSeamDifference,unusedJoints,independentJoints,maxForeignMotion,edgeSummary,restError,drawn});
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
  },{ids,modelFiles});
  assert.deepEqual(shaderErrors,[],'First-person wrist shader compilation');
  const sheets=result.visualSheets;delete result.visualSheets;
  for(const [index,sheet] of sheets.entries()){
   for(let offset=0;offset<sheet.length;offset+=5000)console.log('JOINT_SHEET '+index+' '+offset+' '+sheet.slice(offset,offset+5000));
  }
  console.log(JSON.stringify(result,null,2));
  for(const row of result.rows){
   assert.ok(!row.error,row.id+': '+row.error);
   assert.ok(row.bones>=51&&row.meshes>0&&row.textured>0&&row.idleTracks>0&&row.drawn>100,row.id+': '+JSON.stringify(row));
   if(row.id!=='training_bot')assert.ok(row.hands?.length===2&&row.hands.every(h=>h.vertices>0&&h.textured&&h.finite&&h.metadata&&h.wristBlend),row.id+' first-person hands: '+JSON.stringify(row.hands));
  }
  assert.equal(result.rows.length,11);
  for(const map of result.maps)assert.ok(map.width>0&&map.height>0,map.id);
  console.log('Browser visual assets: 11 models and 4 images loaded and checked');
 }finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
