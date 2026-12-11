/* Firebase carries descriptions only. All lobby and match packets use the worker or RTC. */
let firebaseModules;
function loadRoomModules(){
  const base='https://www.gstatic.com/firebasejs/10.14.1/';
  return firebaseModules??=Promise.all(['firebase-app.js','firebase-auth.js','firebase-database.js'].map(file=>import(base+file))).catch(error=>{firebaseModules=null;throw error;});
}
const warmRoomModules=()=>{loadRoomModules().catch(()=>{});};
if(window.requestIdleCallback)window.requestIdleCallback(warmRoomModules,{timeout:3000});
else setTimeout(warmRoomModules,1000);
// Share one anonymous authentication task between startup presence and room entry.
let gameFirebaseSession;
function getGameFirebaseSession(){
  return gameFirebaseSession??=(async()=>{
    const [app,auth,api]=await loadRoomModules();
    const instance=app.getApps().length?app.getApp():app.initializeApp(window.GAME_FIREBASE_CONFIG);
    const session=auth.getAuth(instance);
    await auth.setPersistence(session,auth.browserSessionPersistence).catch(()=>auth.setPersistence(session,auth.inMemoryPersistence));
    await session.authStateReady();
    const user=session.currentUser?.isAnonymous?session.currentUser:(await auth.signInAnonymously(session)).user;
    return {uid:user.uid,api,db:api.getDatabase(instance)};
  })().catch(error=>{gameFirebaseSession=null;throw error;});
}
window.createFirebasePeer=function(mp){
  const links=new Map(), cleanups=[];
  const directInvitations=new Map();
  let directAdmissionId=null,relayOnly=false;
  let db,api,uid,request,host,invite,worker,closed=false,roomRef,signals,lease,retry,deadline=0,owned=false,disconnectOp,registration=null,admissions,ownAdmission,admissionTimer,admissionId,approved=false;

  let diagnostics=null,diagnosticsAt=0,readingDiagnostics=false,connectionEpoch=0;
  const STATE_QUEUE_LIMIT=8192;
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const status=(message)=>{if(!closed)mp.status(message,true);};
  const fail=err=>status('P2P 연결 오류 · '+(err.code||err.message));
  const denied=err=>/permission[_ .-]?denied/i.test(String(err?.code||err?.message||err));
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const leaseKey=()=>`firebase-room-lease:${uid}:${request.code}`;
  function savedInvite(){try{const value=sessionStorage.getItem(leaseKey());return /^[0-9a-f]{32}$/.test(value||'')?value:null;}catch{return null;}}
  function saveInvite(){try{sessionStorage.setItem(leaseKey(),invite);}catch{}}
  function clearInvite(){try{if(savedInvite()===invite)sessionStorage.removeItem(leaseKey());}catch{}}
  function bounded(promise,ms,message){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
  const release=l=>{if(!l)return;connectionEpoch++;diagnostics=null;links.delete(l.id);clearTimeout(l.timeout);clearTimeout(l.disconnectTimer);l.unsubscribe?.();l.pc.close();};
  function post(from,data){
    if(from===uid&&data.type==='start'){
      try{data={...data,lotusLayout:JSON.parse(localStorage.getItem('lotus-location-editor-v1')),pearlLayout:JSON.parse(localStorage.getItem('pearl-location-editor-v1'))};}catch{}
    }
    worker?.postMessage({type:'packet',from,local:from===uid,data});}
  function transmit(l,data,encoded){
    if(l?.dc?.readyState!=='open')return false;
    // Discard superseded periodic status snapshots under backpressure. Keep reliable control messages unchanged.
    if((data.type==='state'||data.type==='state_base'||data.type==='state_changes')&&
      l.dc.bufferedAmount>=STATE_QUEUE_LIMIT)return false;
    if(data.type==='move'&&data.periodic&&l.motion?.readyState==='open'){
      if(l.motion.bufferedAmount>2048)return false;
      try{l.motion.send(JSON.stringify(data));return true;}catch{return false;}
    }
    if(data.type==='move'&&data.periodic&&l.dc.bufferedAmount>4096)return false;
    try{l.dc.send(encoded??JSON.stringify(data));return true;}catch{return false;}
  }
  const poseKeys=['x','y','z','footY','yaw','pitch','moveAck','respawnIn','spikeAction'];
  const poseSet=new Set(poseKeys);
  function splitState(state){
    const {players,serverAt,timer,...room}=state;
    // Compare wire values so nested changes and removed fields stay detectable.
    const metadata=[room,...players].map((row,index)=>{
      const fields=Object.create(null);
      for(const [key,value] of Object.entries(row)){
        if(value!==undefined&&(index===0||!poseSet.has(key)))fields[key]=JSON.stringify(value);
      }
      return fields;
    });
    return {metadata,poses:players.map(p=>poseKeys.map(k=>p[k])),changesByPrevious:new WeakMap(),
      lifecycle:JSON.stringify([room.code,room.round,room.phase,players.map(p=>[p.id,p.life,p.alive,p.team])])};
  }
  function sendState(l,state,parts){
    // A new snapshot can regenerate a skipped baseline or delta.
    // Keep the reliable queue available for actions and ping replies.
    if(l.dc.bufferedAmount>=STATE_QUEUE_LIMIT)return;
    const seq=(l.stateSeq||0)+1;
    l.stateSeq=seq;
    if(!l.sentState||l.sentState.lifecycle!==parts.lifecycle){
      if(transmit(l,{type:'state_base',seq,state})){
        l.sentState=parts;l.stateRevision=seq;
      }
      return;
    }
    let changes=parts.changesByPrevious.get(l.sentState);
    if(!changes){
      changes=[];
      parts.metadata.forEach((row,i)=>{
        const old=l.sentState.metadata[i];
        for(const k of Object.keys(row))if(row[k]!==old[k])changes.push([i,k,row[k]]);
        for(const k of Object.keys(old))if(!(k in row))changes.push([i,k]);
      });
      parts.changesByPrevious.set(l.sentState,changes);
    }
    if(changes.length){
      if(!transmit(l,{type:'state_changes',seq,changes}))return;
      l.stateRevision=seq;l.sentState=parts;
    }
    if(l.motion.bufferedAmount>=STATE_QUEUE_LIMIT)return;
    try{l.motion.send(JSON.stringify({type:'poses',seq,rev:l.stateRevision,at:state.serverAt,timer:state.timer,rows:parts.poses}));}catch{}
  }
  function receivePoses(l,f){
    if(!Number.isSafeInteger(f.seq)||!Number.isSafeInteger(f.rev)||f.seq<=(l.seenState||0))return;
    if(f.rev>(l.receivedRevision||0)){
      if(!l.futurePose||f.seq>l.futurePose.seq)l.futurePose=f;
      return;
    }
    const base=l.baseState;
    if(f.rev!==l.receivedRevision||!base||!Array.isArray(f.rows)||f.rows.length!==base.players.length||
      !Number.isFinite(f.at)||!Number.isFinite(f.timer)||!f.rows.every(row=>Array.isArray(row)&&row.length===poseKeys.length))return;
    const players=base.players.map((p,i)=>{
      const next={...p};
      poseKeys.forEach((key,j)=>{next[key]=f.rows[i][j]??undefined;});
      return next;
    });
    l.seenState=f.seq;
    mp.receive({...base,serverAt:f.at,timer:f.timer,players});
  }
  function receiveControlState(l,data){
    if(data.type==='state_base'){
      l.baseState=data.state;l.seenState=data.seq;
      mp.receive(data.state);
    }else{
      if(!l.baseState)return;
      const next={...l.baseState,players:l.baseState.players.map(p=>({...p}))};
      for(const [i,k,v] of data.changes){
        const row=i===0?next:next.players[i-1];
        if(v===undefined)delete row[k];else row[k]=JSON.parse(v);
      }
      l.baseState=next;
    }
    l.receivedRevision=data.seq;
    if(l.futurePose&&l.futurePose.rev<=data.seq){
      const pending=l.futurePose;l.futurePose=null;receivePoses(l,pending);
    }
  }
  async function sampleDiagnostics(){
    if(closed||readingDiagnostics||performance.now()-diagnosticsAt<1200)return;
    diagnosticsAt=performance.now();
    const candidates=(host?[...links.values()]:[links.get('host')]).filter(l=>l?.dc?.readyState==='open');
    if(!candidates.length){diagnostics=null;return;}
    const epoch=connectionEpoch;
    readingDiagnostics=true;
    try{
      const results=await Promise.all(candidates.map(async l=>{
        try{
          const stats=await l.pc.getStats();
          let pair;
          for(const r of stats.values()){
            if(r.type==='transport'&&r.selectedCandidatePairId){const selected=stats.get(r.selectedCandidatePairId);if(selected?.state==='succeeded'){pair=selected;break;}}
          }
          if(!pair)for(const r of stats.values())if(r.type==='candidate-pair'&&r.state==='succeeded'&&(r.selected||r.nominated)){pair=r;break;}
          const local=pair&&stats.get(pair.localCandidateId),remote=pair&&stats.get(pair.remoteCandidateId);
          return {queued:l.dc.bufferedAmount+(l.motion?.bufferedAmount||0),rtt:Number.isFinite(pair?.currentRoundTripTime)?Math.round(pair.currentRoundTripTime*1000):null,
            path:pair?(local?.candidateType==='relay'||remote?.candidateType==='relay'?'TURN':'ICE'):null};
        }catch{return null;}
      }));
      if(closed||epoch!==connectionEpoch)return;
      const valid=results.filter(Boolean);
      const measured=valid.filter(v=>v.rtt!=null).sort((a,b)=>b.rtt-a.rtt);
      diagnostics=valid.length?{rtt:measured[0]?.rtt??null,path:measured[0]?.path??null,queued:Math.max(...valid.map(v=>v.queued)),at:performance.now(),peers:valid.length}:null;
    }finally{readingDiagnostics=false;}
  }
  function reconnect(reason){
    if(closed||host)return;
    deadline ||= Date.now()+120000;
    clearTimeout(retry);
    mp.reconnecting=!!mp.token;
    status(reason+' · 직접 연결 재시도 중');
    if(Date.now()>=deadline){
      const inMatch=mp.api?.matchState?.inMatch;
      mp.disconnect();
      if(inMatch)mp.api.openEntryScreen?.();
      mp.status(reason+' · 120초 재접속 시간이 끝났습니다.',true);return;
    }
    retry=setTimeout(()=>guestOffer().catch(e=>reconnect(e.code||e.message)),Math.min(2000,Math.max(0,deadline-Date.now())));
  }
  function lost(l,reason){
    if(links.get(l.id)!==l)return;
    release(l);
    if(host)worker.postMessage({type:'offline',id:l.id});
    else reconnect(reason);
  }
  function attach(l,dc){
    if(dc.label==='motion'){
      l.motion=dc;
      dc.onmessage=e=>{
        if(links.get(l.id)!==l||typeof e.data!=='string'||e.data.length>(host?8192:262144))return;
        let move;try{move=JSON.parse(e.data);}catch{return;}
        if(!host){if(move?.type==='poses')receivePoses(l,move);return;}
        if(move?.type==='move'&&Number.isSafeInteger(move.moveSeq))post(l.id,move);
      };
      return;
    }
    l.dc=dc;
    dc.onopen=()=>{
      if(links.get(l.id)!==l)return;
      clearTimeout(l.timeout);
      if(!host){
        l.timeout=setTimeout(()=>lost(l,'방 참가 또는 재접속 응답 시간 초과'),Math.min(12000,Math.max(0,deadline-Date.now())));
        mp.status('직접 연결 완료 · 방 입장 응답 대기 중');
        const join=mp.token?{type:'resume',code:request.code,token:mp.token}:request;
        if(!transmit(l,{...join,motionChannel:true,compactState:1}))lost(l,'방 참가 요청 전송 실패');
      }
    };
    dc.onmessage=e=>{
      if(links.get(l.id)!==l||typeof e.data!=='string'||e.data.length>(host?8192:262144))return;
      let data;try{data=JSON.parse(e.data);}catch{return;}
      if(!data||typeof data.type!=='string')return;
      if(host&&data.motionChannel===true&&['join','resume'].includes(data.type)&&!l.motion){
        l.compactState=data.compactState===1;
        try{attach(l,l.pc.createDataChannel('motion',{ordered:false,maxRetransmits:0}));}catch{}
      }
      if(host){if(!['create','host_signal','host_begin'].includes(data.type))post(l.id,data);}
      else {
        if(data.type==='state_base'||data.type==='state_changes'){receiveControlState(l,data);return;}
        if(data.type==='joined'||data.type==='resumed'){
          clearTimeout(l.timeout);clearTimeout(retry);deadline=0;mp.reconnecting=false;
        }
        if(data.type==='state'){l.baseState=null;l.futurePose=null;}
        mp.receive(data);
        if(data.type==='error'&&!mp.token){mp.disconnect();mp.status(data.message||'방 참가 실패',true);}
      }
    };
    dc.onclose=()=>lost(l,'데이터 채널이 닫혔습니다');
  }
  const prepared=new Map();
  function makeConnection(){
    const iceServers=[{urls:'stun:stun.l.google.com:19302'}];
    try{return new RTCPeerConnection({iceServers,iceCandidatePoolSize:1});}
    catch{return new RTCPeerConnection({iceServers});}
  }
  function discardPrepared(id){
    const entry=prepared.get(id);
    if(entry){clearTimeout(entry.timer);entry.pc.close();prepared.delete(id);}
  }
  function prepareConnection(id){
    discardPrepared(id);
    try{const pc=makeConnection();prepared.set(id,{pc,timer:setTimeout(()=>discardPrepared(id),120000)});}catch{}
  }
  function link(id){
    const old=links.get(id);
    if(old){release(old);if(host)worker.postMessage({type:'offline',id});}
    const entry=prepared.get(id),pc=entry?.pc||makeConnection();
    if(entry){clearTimeout(entry.timer);prepared.delete(id);}
    const l={id,pc};links.set(id,l);
    const limit=host?18000:Math.min(18000,Math.max(0,deadline-Date.now()));
    l.timeout=setTimeout(()=>lost(l,'ICE 연결 시간 초과 · 네트워크 연결을 확인하세요'),limit);
    pc.onconnectionstatechange=()=>{
      if(links.get(l.id)!==l)return;
      clearTimeout(l.disconnectTimer);
      if(pc.connectionState==='failed')lost(l,'ICE 연결 끊김 · 네트워크 연결을 확인하세요');
      else if(pc.connectionState==='disconnected')l.disconnectTimer=setTimeout(()=>{
        if(pc.connectionState==='disconnected')lost(l,'ICE 연결 끊김 · 네트워크 연결을 확인하세요');
      },3000);
    };
    return l;
  }
  async function description(l,sdp){
    await l.pc.setLocalDescription(sdp);
    if(l.pc.iceGatheringState!=='complete')await new Promise(resolve=>{
      const done=()=>{clearTimeout(t);l.pc.removeEventListener('icegatheringstatechange',change);resolve();};
      const change=()=>{if(l.pc.iceGatheringState==='complete')done();};
      const t=setTimeout(done,4000);l.pc.addEventListener('icegatheringstatechange',change);
    });
    if(links.get(l.id)!==l)throw Error('이전 연결 시도 종료');
    return l.pc.localDescription.sdp;
  }
  async function guestOffer(){
    if(closed)return;
    if(deadline&&Date.now()>=deadline){reconnect('연결 시간 초과');return;}
    const id=random(),l=link('host'),path=api.child(signals,uid);
    l.pc.ondatachannel=e=>{if(e.channel.label==='motion')attach(l,e.channel);};
    attach(l,l.pc.createDataChannel('match'));
    mp.status('P2P 참가 요청 준비 중');
    const sdp=await description(l,await l.pc.createOffer());
    if(links.get(l.id)!==l||closed)return;
    // Subscribe before publishing so even a very fast reply is observed.
    l.unsubscribe=api.onValue(api.child(path,'answer'),snap=>{
      const a=snap.val();
      if(a?.id!==id||l.pc.signalingState!=='have-local-offer'||l.applyingAnswer)return;
      l.applyingAnswer=true;
      mp.status('방장 응답 수신 · 직접 연결 확인 중');
      l.pc.setRemoteDescription({type:'answer',sdp:a.sdp}).catch(()=>lost(l,'연결 응답 처리 실패'));
    },error=>{
      if(links.get(l.id)===l)lost(l,'방장 응답 읽기 실패 · '+(error.code||error.message));
    });
    try{
      await api.set(api.child(path,'offer'),{id,sdp});
      if(links.get(l.id)===l&&!l.applyingAnswer)mp.status('참가 요청 전송 완료 · 방장 응답 대기 중');
    }catch(error){
      if(links.get(l.id)!==l)return;
      release(l);
      const detail=String(error.code||error.message);
      if(/permission.denied/i.test(detail))throw Error('참가 권한 거부 · 방장 승인 상태 또는 Firebase 규칙을 확인하세요.');
      throw Error('참가 요청 전송 실패 · '+detail);
    }
  }
  async function answer(snap){
    const offer=snap.val()?.offer,id=snap.key;
    if(closed||!offer||links.get(id)?.offer===offer.id||id===uid)return;
    const l=link(id);l.offer=offer.id;
    l.pc.ondatachannel=e=>attach(l,e.channel);
    await l.pc.setRemoteDescription({type:'offer',sdp:offer.sdp});
    const sdp=await description(l,await l.pc.createAnswer());
    if(links.get(id)===l)await api.set(api.child(snap.ref,'answer'),{id:offer.id,sdp});
  }
  function parseRoomCode(code){
    const raw=String(code||'').trim();
    if(!/^\d{2}$/.test(raw))throw Error('방 번호는 숫자 두 자리입니다.');
    return raw;
  }
  const fullCode=()=>request?.code||'';
  const removal=()=>({['rooms/'+request.code]:null,['signals/'+request.code+'/'+invite]:null,['admissions/'+request.code]:null});
  function authorizeInvitation(target,code,id){
    if(closed||!host||!owned||mp.started||request?.code!==code||target===uid||!target||!/^[0-9a-f]{32}$/.test(id))return false;
    for(const [key,value] of directInvitations)if(value.expires<=Date.now())directInvitations.delete(key);
    directInvitations.set(target,{id,expires:Date.now()+600000});
    return true;
  }
  function revokeInvitation(target,id){
    if(!id||directInvitations.get(target)?.id===id)directInvitations.delete(target);
  }
  function renderRequests(snap){
    const panel=document.getElementById('firebase-admission-panel'),list=document.getElementById('firebase-admission-list');
    if(!panel||!list||closed||!host||relayOnly)return;
    panel.hidden=false;list.replaceChildren();
    snap.forEach(child=>{
      const value=child.val(),r=value?.request;
      if(!r||value.grant?.id===r.id)return;
      const direct=directInvitations.get(child.key);
      if(direct&&direct.id===r.id&&direct.expires>Date.now()&&!mp.started&&!window.gameSocial?.isBlocked?.(child.key)){
        // Only the precise, host-issued invitation can authorize this UID.
        directInvitations.delete(child.key);
        prepareConnection(child.key);
        api.set(api.child(child.ref,'grant'),{id:r.id,invite}).catch(e=>{
          discardPrepared(child.key);fail(e);
          if(!closed)api.get(admissions).then(renderRequests).catch(fail);
        });
        return;
      }
      const row=document.createElement('div'),name=document.createElement('span');
      name.textContent=(r.name||'이름 없음')+' ';
      row.append(name);
      for(const yes of [true,false]){
        const button=document.createElement('button');button.type='button';button.textContent=yes?'수락':'거절';
        button.style.cssText='margin:4px;padding:7px;border:1px solid #71818c';
        button.onclick=async()=>{
          if(closed||!host||!owned)return;
          if(yes&&window.gameSocial?.isBlocked?.(child.key))return;
          button.disabled=true;
          if(yes)prepareConnection(child.key);
          try{await api.set(api.child(child.ref,'grant'),{id:r.id,invite:yes?invite:'denied'});}
          catch(e){discardPrepared(child.key);button.disabled=false;fail(e);}
        };row.append(button);
      }
      list.append(row);
    });
    if(!list.childElementCount)list.textContent='참가 요청 없음';
  }
  async function requestAdmission(){
    ownAdmission=api.child(admissions,uid);
    admissionId=directAdmissionId||random();
    const name=Array.from(String(request.name||'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim()).slice(0,16).join('')||'PLAYER';
    const id=admissionId;
    const grant=api.child(ownAdmission,'grant');
    cleanups.push(api.onValue(grant,snap=>{
      const g=snap.val();
      if(closed||approved||g?.id!==id)return;
      if(g.invite==='denied'){mp.disconnect();mp.status('방장이 참가 요청을 거절했습니다.',true);return;}
      if(!/^[0-9a-f]{32}$/.test(g.invite||''))return;
      approved=true;clearTimeout(admissionTimer);invite=g.invite;
      signals=api.ref(db,'signals/'+request.code+'/'+invite);
      deadline=Date.now()+120000;
      guestOffer().catch(e=>reconnect(e.code||e.message));
    },error=>{if(!closed){mp.disconnect();mp.status('참가 승인 읽기 실패 · '+(error.code||error.message),true);}}));
    // The host may be refreshing its lease after returning from the background.
    // Retry the same request ID, never bypass host approval or database rules.
    const until=Date.now()+30000;
    while(!closed&&!approved){
      try{await bounded(api.set(api.child(ownAdmission,'request'),{id,name,updated:api.serverTimestamp()}),12000,'Firebase 응답 시간 초과');break;}
      catch(error){if(closed||approved)return;if(Date.now()>=until){if(denied(error))throw Error('방이 없거나 방장이 연결을 복구 중입니다. 방장 화면에서 방을 다시 열고 참가하세요.');throw error;}mp.status('방 연결 확인 중 · 잠시 후 다시 시도');await pause(2000);}
    }
    if(!approved&&!closed){
      mp.status(directAdmissionId?'초대 확인 및 연결 중…':'방장 승인 대기 중 · 친구에게 승인 버튼을 눌러 달라고 하세요.');
      admissionTimer=setTimeout(()=>{if(!approved&&!closed){mp.disconnect();mp.status('방장 승인 시간이 초과되었습니다.',true);}},120000);
    }
  }
  async function removeOwnedRoom(){
    if(!owned)return;
    try{
      await api.update(api.ref(db),removal());
      owned=false;
      clearInvite();
      await disconnectOp?.cancel();
    }catch(error){
      // Do not cancel the server-side cleanup when a network write fails.
      if(!closed)fail(error);
    }
  }
  function registerRoom(){
    if(closed)return Promise.resolve();
    if(registration)return registration;
    registration=(async()=>{
      await api.set(roomRef,{owner:uid,invite,updated:api.serverTimestamp()});
      owned=true;saveInvite();
      // Temporary transport loss must not erase approved guests. The room lease
      // expires after five minutes; explicit close removes the room and approvals.
      if(closed)await removeOwnedRoom();
    })().finally(()=>{registration=null;});
    return registration;
  }
  async function open(req){
    host=req.type==='create';
    const number=parseRoomCode(req.code);
    const {consent,admissionToken,...payload}=req;
    directAdmissionId=!host&&/^[0-9a-f]{32}$/.test(admissionToken||'')?admissionToken:null;
    request={...payload,code:number};
    invite=host?random():null;
    if(!window.RTCPeerConnection||!window.Worker)throw Error('이 브라우저는 P2P 연결을 지원하지 않습니다.');
    if(!consent)throw Error('P2P 연결 안내를 확인하고 방 생성 또는 참가 버튼을 눌러 주세요.');
    if(!host)prepareConnection('host');
    mp.status('Firebase 인증 및 방 연결 중…');
    const session=await bounded(getGameFirebaseSession(),30000,'Firebase 익명 인증 시간 초과');
    if(closed)return;
    ({uid,api,db}=session);
    if(host)invite=savedInvite()||invite;
    roomRef=api.ref(db,'rooms/'+request.code);
    admissions=api.ref(db,'admissions/'+request.code);
    if(!host){
      const wake=()=>{if(!closed&&approved&&links.get('host')?.dc?.readyState!=='open'&&!links.has('host'))reconnect('네트워크 복구');};
      window.addEventListener('online',wake);
      window.addEventListener('pageshow',wake);
      const visible=()=>{if(!document.hidden)wake();};
      document.addEventListener('visibilitychange',visible);
      cleanups.push(()=>{window.removeEventListener('online',wake);window.removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',visible);});
      await requestAdmission();return;
    }
    signals=api.ref(db,'signals/'+request.code+'/'+invite);
    const hostRuntime = new URL('host-runtime.js?standalone=1&v=buy-practice-leave', document.baseURI);
    hostRuntime.searchParams.set('ascent-mesh-test','1');
    worker=new Worker(hostRuntime);
    worker.onerror=()=>status('방장 경기 엔진 실행 실패');
    // Queue worker events until room registration and the normal listener are ready.
    const earlyEvents=[];
    worker.onmessage=e=>earlyEvents.push(e);
    try{await bounded(registerRoom(),15000,'Firebase 방 생성 응답 시간 초과');}
    catch(error){worker?.terminate();if(denied(error))throw Error('이미 사용 중이거나 이전 연결이 남은 방 번호입니다. 다른 두 자리 방 번호로 시도하세요.');throw error;}
    if(closed)return;
    // Refresh the room lease on reconnect and when returning from the background.
    let wasConnected=true;
    cleanups.push(api.onValue(api.ref(db,'.info/connected'),snap=>{
      const connected=snap.val()===true;
      if(connected&&!wasConnected&&!closed)registerRoom().catch(fail);
      wasConnected=connected;
    },fail));
    const refresh=()=>{if(!closed&&wasConnected)registerRoom().catch(fail);};
    const visible=()=>{if(!document.hidden)refresh();};
    window.addEventListener('online',refresh);
    window.addEventListener('pageshow',refresh);
    document.addEventListener('visibilitychange',visible);
    cleanups.push(()=>{window.removeEventListener('online',refresh);window.removeEventListener('pageshow',refresh);document.removeEventListener('visibilitychange',visible);});
    lease=setInterval(refresh,30000);
    worker.onmessage=e=>{
      const m=e.data;
      if(m.type==='ready'){
        post(uid,request);
        cleanups.push(api.onChildAdded(signals,s=>answer(s).catch(fail),fail),api.onChildChanged(signals,s=>answer(s).catch(fail),fail),api.onValue(admissions,renderRequests,fail));
      }else if(m.type==='failed')status('방장 경기 데이터 로딩 실패');
      else if(m.type==='room_empty'){if(relayOnly)close();}
      else if(m.type==='output')output(m.to,m.data);
      else if(m.type==='snapshots'){
        // Send to guests before the host spends time updating its scene and HUD.
        let localState;
        for(const group of m.groups){
          let encoded,parts;
          for(const id of group.ids){
            if(id===uid){localState=group.data;continue;}
            const peer=links.get(id);
            if(peer?.dc?.readyState!=='open')continue;
            if(peer.compactState&&peer.motion?.readyState==='open'){
              parts??=splitState(group.data);sendState(peer,group.data,parts);continue;
            }
            if(peer.dc.bufferedAmount>=STATE_QUEUE_LIMIT)continue;
            peer.sentState=null;
            encoded??=JSON.stringify(group.data);
            transmit(peer,group.data,encoded);
          }
        }
        if(localState&&!relayOnly)mp.receive(localState);
      }
    };
    for(const event of earlyEvents)worker.onmessage(event);
  }
  function output(id,data){if(id===uid&&relayOnly)return;if(id===uid&&data.type==='status')mp.status(data.message);else if(id===uid)mp.receive(data);else {const l=links.get(id);if(l&&data.type==='state')l.sentState=null;transmit(l,data);}}
  function close(keepRoomRelay=false){
    if(keepRoomRelay&&host&&worker&&!closed&&!relayOnly&&mp.room?.players?.some(p=>p.id!==uid&&p.online!==false)){
      relayOnly=true;
      const panel=document.getElementById('firebase-admission-panel');
      if(panel)panel.hidden=true;
      for(const id of prepared.keys())discardPrepared(id);
      post(uid,{type:'leave'});
      return;
    }
    closed=true;clearTimeout(retry);clearTimeout(admissionTimer);clearInterval(lease);
    const panel=document.getElementById('firebase-admission-panel');if(panel){panel.hidden=true;document.getElementById('firebase-admission-list')?.replaceChildren();}
    const sentLeave=!host&&transmit(links.get('host'),{type:'leave'});
    for(const id of prepared.keys())discardPrepared(id);
    for(const off of cleanups)off();
    for(const l of links.values()){if(sentLeave)setTimeout(()=>release(l),350);else release(l);}
    worker?.terminate();
    if(host&&owned&&!registration)void removeOwnedRoom();
    if(!host&&ownAdmission)void api.remove(ownAdmission).catch(()=>{});
  }
  return {open,close,authorizeInvitation,revokeInvitation,reset(){},sampleDiagnostics,get diagnostics(){return diagnostics&&performance.now()-diagnostics.at<6000?{...diagnostics}:null;},update(){
    const cb=document.getElementById('host-transport-opt');if(cb){cb.checked=true;cb.disabled=true;}
    const el=document.getElementById('host-transport-status');
    if(el)el.textContent=host?'방장 P2P · 두 자리 방 번호':'방장과 직접 연결됨';
  },send(data){if(host){post(uid,data);return true;}return transmit(links.get('host'),data);},
  get directReady(){return host?!!worker:links.get('host')?.dc?.readyState==='open';},
  get joinCode(){return fullCode();},get active(){return true;},get label(){return host?'P2P 방장':'P2P 직접 연결';}};
};
