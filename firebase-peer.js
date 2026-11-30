/* Firebase carries descriptions only. All lobby and match packets use the worker or RTC. */
window.createFirebasePeer=function(mp){
  const links=new Map(), cleanups=[];
  let db,api,uid,request,host,invite,worker,closed=false,roomRef,signals,lease,retry,deadline=0,owned=false,disconnectOp,registration=null;
  const base='https://www.gstatic.com/firebasejs/10.14.1/';
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const status=(message)=>{if(!closed)mp.status(message,true);};
  const fail=err=>status('P2P 연결 오류 · '+(err.code||err.message));
  const release=l=>{if(!l)return;links.delete(l.id);clearTimeout(l.timeout);clearTimeout(l.disconnectTimer);l.unsubscribe?.();l.pc.close();};
  function post(from,data){worker?.postMessage({type:'packet',from,local:from===uid,data});}
  function transmit(l,data){
    if(l?.dc?.readyState!=='open')return false;
    if(['move','state'].includes(data.type)&&l.dc.bufferedAmount>24576)return false;
    try{l.dc.send(JSON.stringify(data));return true;}catch{return false;}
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
    l.dc=dc;
    dc.onopen=()=>{
      if(links.get(l.id)!==l)return;
      clearTimeout(l.timeout);
      if(!host){
        l.timeout=setTimeout(()=>lost(l,'방 참가 또는 재접속 응답 시간 초과'),Math.min(12000,Math.max(0,deadline-Date.now())));
        mp.status('직접 연결 완료 · 방 입장 응답 대기 중');
        if(!transmit(l,mp.token?{type:'resume',code:request.code,token:mp.token}:request))lost(l,'방 참가 요청 전송 실패');
      }
    };
    dc.onmessage=e=>{
      if(links.get(l.id)!==l||typeof e.data!=='string'||e.data.length>(host?8192:262144))return;
      let data;try{data=JSON.parse(e.data);}catch{return;}
      if(!data||typeof data.type!=='string')return;
      if(host){if(!['create','host_signal','host_begin'].includes(data.type))post(l.id,data);}
      else {
        if(data.type==='joined'||data.type==='resumed'){
          clearTimeout(l.timeout);clearTimeout(retry);deadline=0;mp.reconnecting=false;
        }
        mp.receive(data);
        if(data.type==='error'&&!mp.token){mp.disconnect();mp.status(data.message||'방 참가 실패',true);}
      }
    };
    dc.onclose=()=>lost(l,'데이터 채널이 닫혔습니다');
  }
  function link(id){
    const old=links.get(id);
    if(old){release(old);if(host)worker.postMessage({type:'offline',id});}
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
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
      if(/permission.denied/i.test(detail))throw Error('참가 권한 거부 · 방장이 현재 복사한 전체 코드를 확인하고 다시 참가하세요.');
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
  function parseRoomCode(type,code){
    const raw=String(code||'').trim().toLowerCase();
    if(type==='create'){
      if(!/^\d{2}$/.test(raw))throw Error('방 번호는 숫자 두 자리입니다.');
      return {number:raw,secret:random()};
    }
    const match=/^(\d{2})-([0-9a-f]{32})$/.exec(raw);
    if(!match)throw Error('방장이 복사한 전체 방 코드를 붙여넣어 주세요.');
    return {number:match[1],secret:match[2]};
  }
  const fullCode=()=>request&&invite?request.code+'-'+invite:'';
  const removal=()=>({['rooms/'+request.code]:null,['signals/'+request.code+'/'+invite]:null});
  async function removeOwnedRoom(){
    if(!owned)return;
    try{
      await api.update(api.ref(db),removal());
      owned=false;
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
      owned=true;
      if(closed){await removeOwnedRoom();return;}
      // Atomic cleanup: both paths are protected by the existing owner rules.
      disconnectOp=api.onDisconnect(api.ref(db));
      await disconnectOp.update(removal());
      if(closed)await removeOwnedRoom();
    })().finally(()=>{registration=null;});
    return registration;
  }
  async function open(req){
    host=req.type==='create';
    const parsed=parseRoomCode(req.type,req.code);
    const {consent,...payload}=req;
    request={...payload,code:parsed.number};
    invite=parsed.secret;
    if(!window.RTCPeerConnection||!window.Worker)throw Error('이 브라우저는 P2P 연결을 지원하지 않습니다.');
    if(!consent&&!confirm('신뢰하는 사람과만 직접 연결하세요. 상대방에게 네트워크 주소가 노출될 수 있습니다. 동의합니까?'))throw Error('직접 연결 동의를 취소했습니다.');
    mp.status('Firebase 인증 및 방 연결 중…');
    const [app,auth,database]=await Promise.all(['firebase-app.js','firebase-auth.js','firebase-database.js'].map(file=>import(base+file)));
    if(closed)return;
    const instance=app.getApps().length?app.getApp():app.initializeApp(window.GAME_FIREBASE_CONFIG);
    const session=auth.getAuth(instance);
    await auth.setPersistence(session,auth.inMemoryPersistence);
    const credential=await auth.signInAnonymously(session);
    if(closed)return;
    uid=credential.user.uid;api=database;db=api.getDatabase(instance);
    roomRef=api.ref(db,'rooms/'+request.code);signals=api.ref(db,'signals/'+request.code+'/'+invite);
    if(!host){deadline=Date.now()+120000;await guestOffer();return;}
    await registerRoom();
    if(closed)return;
    // onDisconnect is one-shot. Restore the lease and cleanup registration
    // whenever Firebase reconnects; keep existing direct peers alive.
    let wasConnected=true;
    cleanups.push(api.onValue(api.ref(db,'.info/connected'),snap=>{
      const connected=snap.val()===true;
      if(connected&&!wasConnected&&!closed)registerRoom().catch(fail);
      wasConnected=connected;
    },fail));
    lease=setInterval(()=>{if(wasConnected&&!closed)registerRoom().catch(fail);},60000);
    worker=new Worker('host-runtime.js?standalone=1&v=round-loot1');
    worker.onerror=()=>status('방장 경기 엔진 실행 실패');
    worker.onmessage=e=>{
      const m=e.data;
      if(m.type==='ready'){
        post(uid,request);
        cleanups.push(api.onChildAdded(signals,s=>answer(s).catch(fail),fail),api.onChildChanged(signals,s=>answer(s).catch(fail),fail));
      }else if(m.type==='failed')status('방장 경기 데이터 로딩 실패');
      else if(m.type==='output')output(m.to,m.data);
      else if(m.type==='snapshots')for(const group of m.groups)for(const id of group.ids)output(id,group.data);
    };
  }
  function output(id,data){if(id===uid)mp.receive(data);else transmit(links.get(id),data);}
  function close(){
    closed=true;clearTimeout(retry);clearInterval(lease);
    if(!host)transmit(links.get('host'),{type:'leave'});
    for(const off of cleanups)off();
    for(const l of links.values())release(l);
    worker?.terminate();
    if(host&&owned&&!registration)void removeOwnedRoom();
  }
  return {open,close,reset(){},update(){
    const cb=document.getElementById('host-transport-opt');if(cb){cb.checked=true;cb.disabled=true;}
    const el=document.getElementById('host-transport-status');
    if(el)el.textContent=host?'방장 P2P · 방 코드 복사 버튼으로 공유':'방장과 직접 연결됨';
  },send(data){if(host){post(uid,data);return true;}return transmit(links.get('host'),data);},
  get directReady(){return host?!!worker:links.get('host')?.dc?.readyState==='open';},
  get joinCode(){return fullCode();},get active(){return true;},get label(){return host?'P2P 방장':'P2P 직접 연결';}};
};
