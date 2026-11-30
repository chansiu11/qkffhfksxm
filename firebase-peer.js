/* Firebase carries descriptions only. All lobby and match packets use the worker or RTC. */
window.createFirebasePeer=function(mp){
  const links=new Map(), cleanups=[];
  let db,api,uid,request,host,invite,worker,closed=false,roomRef,signals,lease,retry,deadline=0;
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
    const sdp=await description(l,await l.pc.createOffer());
    await api.set(api.child(path,'offer'),{id,sdp});
    if(links.get(l.id)!==l)return;
    l.unsubscribe=api.onValue(api.child(path,'answer'),snap=>{
      const a=snap.val();
      if(a?.id===id&&l.pc.signalingState==='have-local-offer')l.pc.setRemoteDescription({type:'answer',sdp:a.sdp}).catch(()=>lost(l,'연결 응답 처리 실패'));
    },fail);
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
  async function open(req){
    request=req;host=req.type==='create';
    if(!/^\d{2}$/.test(req.code))throw Error('방 코드는 숫자 두 자리입니다.');
    if(!window.RTCPeerConnection||!window.Worker)throw Error('이 브라우저는 P2P 연결을 지원하지 않습니다.');
    if(!confirm('신뢰하는 사람과만 직접 연결하세요. 방장이 경기를 관리하며 상대방에게 네트워크 주소가 노출될 수 있습니다. 직접 연결에 동의합니까?'))throw Error('직접 연결 동의를 취소했습니다.');
    invite=host?random():(prompt('방장에게 받은 참가 인증코드를 입력하세요.')||'').trim();
    if(!/^[0-9a-f]{32}$/.test(invite))throw Error('참가 인증코드를 확인하세요.');
    mp.status('Firebase 인증 및 방 연결 중…');
    const [app,auth,database]=await Promise.all(['firebase-app.js','firebase-auth.js','firebase-database.js'].map(file=>import(base+file)));
    if(closed)return;
    const instance=app.getApps().length?app.getApp():app.initializeApp(window.GAME_FIREBASE_CONFIG);
    const session=auth.getAuth(instance);
    await auth.setPersistence(session,auth.inMemoryPersistence);
    const credential=await auth.signInAnonymously(session);
    if(closed)return;
    uid=credential.user.uid;api=database;db=api.getDatabase(instance);
    roomRef=api.ref(db,'rooms/'+req.code);signals=api.ref(db,'signals/'+req.code+'/'+invite);
    if(!host){deadline=Date.now()+120000;await guestOffer();return;}
    const renew=()=>api.set(roomRef,{owner:uid,invite,updated:api.serverTimestamp()});
    await renew();
    if(closed)return;
    lease=setInterval(()=>renew().catch(fail),60000);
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
    if(host&&lease)api.remove(signals).then(()=>api.remove(roomRef)).catch(()=>{});
  }
  return {open,close,reset(){},update(){
    const cb=document.getElementById('host-transport-opt');if(cb){cb.checked=true;cb.disabled=true;}
    const el=document.getElementById('host-transport-status');
    if(el)el.textContent=host?'방장 P2P · 참가 인증코드 '+invite:'방장과 직접 연결됨';
  },send(data){if(host){post(uid,data);return true;}return transmit(links.get('host'),data);},
  get directReady(){return host?!!worker:links.get('host')?.dc?.readyState==='open';},
  get active(){return true;},get label(){return host?'P2P 방장':'P2P 직접 연결';}};
};
