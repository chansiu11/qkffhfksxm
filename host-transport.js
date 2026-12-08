/* Optional trusted-room host transport; no credentials or IPs are persisted. */
(function(){
'use strict';
const CONTROL=new Set(['create','join','resume','leave','host_opt','host_signal','host_input','host_output','host_abort','host_finish','host_alive']);
const poseFields=['x','y','z','footY','yaw','pitch','moveAck','respawnIn','spikeAction'];
const poseFieldSet=new Set(poseFields);
function prepareSnapshot(state){
  const {serverAt,timer,players,...rest}=state;
  const metadata=players.map(player=>Object.fromEntries(Object.entries(player).filter(([key])=>!poseFieldSet.has(key))));
  return {signature:JSON.stringify({...rest,players:metadata}),
    poses:players.map(player=>poseFields.map(key=>player[key]))};
}
function expandSnapshot(base,delta){
  if(!base||!Array.isArray(delta)||delta[0]!==base.serverAt||!Number.isFinite(delta[1])||
    delta[1]<=base.serverAt||!Number.isFinite(delta[2])||!Array.isArray(delta[3])||
    delta[3].length!==base.players.length)return null;
  const players=[];
  for(let i=0;i<base.players.length;i++){
    const row=delta[3][i];
    if(!Array.isArray(row)||row.length!==poseFields.length)return null;
    const player={...base.players[i]};
    poseFields.forEach((key,j)=>{player[key]=row[j];});
    players.push(player);
  }
  return {...base,serverAt:delta[1],timer:delta[2],players};
}
function make(mp){
  let room=null,worker=null,workerReady=false,mode=false,enabled=false,epoch=0,lastWorkerAt=0,healthTimer=null;
  const links=new Map(),early=[];
  let invitationDismissed=false,requestWasOn=false,withdrawing=false;
  const privacyNotice='신뢰하는 참가자끼리만 직접 연결하세요. WebRTC 연결에서는 상대방에게 네트워크 주소가 노출될 수 있습니다. 방장이 경기를 제어하며 연결이 끊기면 방장과 재연결할 수 없으면 경기가 종료될 수 있습니다.';
  let diagnostics=null,reading=false,lastRead=0,lastProbeRoute=null;
  const workerProbes=new Map();
  function noteWorkerProbe(from,data){
    if(data?.type!=='ping'||!Number.isFinite(data.seq))return;
    workerProbes.set(from+':'+data.seq,performance.now());
    while(workerProbes.size>32)workerProbes.delete(workerProbes.keys().next().value);
  }
  function annotateWorkerProbe(to,data){
    if(data?.type!=='pong')return data;
    const key=to+':'+data.seq,start=workerProbes.get(key);
    workerProbes.delete(key);
    return start===undefined?data:{...data,workerRttMs:Math.round(performance.now()-start)};
  }
  function selectedPair(stats){
    let pair=null;
    for(const r of stats.values()){
      if(r.type==='transport'&&r.selectedCandidatePairId){
        const candidate=stats.get(r.selectedCandidatePairId);
        if(candidate&&candidate.state==='succeeded'){pair=candidate;break;}
      }
    }
    if(!pair)for(const r of stats.values()){
      if(r.type==='candidate-pair'&&r.state==='succeeded'&&(r.selected||r.nominated)){pair=r;break;}
    }
    if(!pair)return null;
    const local=stats.get(pair.localCandidateId),remote=stats.get(pair.remoteCandidateId);
    return {rtt:Number.isFinite(pair.currentRoundTripTime)?Math.round(pair.currentRoundTripTime*1000):null,
      path:local?.candidateType==='relay'||remote?.candidateType==='relay'?'TURN':local?.candidateType==='host'&&remote?.candidateType==='host'?'HOST/HOST':'ICE',
      protocol:local?.protocol||null};
  }
  async function sampleDiagnostics(){
    const now=performance.now();
    if(reading||now-lastRead<1400)return;
    lastRead=now;
    const link=mode?(isHost()?[...links.values()].find(directAvailable):links.get(room?.host)):null;
    if(!directAvailable(link)){diagnostics=null;return;}
    const generation=epoch;
    reading=true;
    try{
      const info=selectedPair(await link.pc.getStats());
      if(generation===epoch&&mode&&links.get(link.id)===link)
        diagnostics={...info,queued:link.dc.bufferedAmount+(link.stateChannel?.bufferedAmount??0),at:performance.now()};
    }catch(_){diagnostics=null;}
    finally{reading=false;}
  }
  const raw=m=>mp.rawSend(m);
  function clearLink(id){const l=links.get(id);if(!l)return;links.delete(id);try{l.pc.close();}catch(_){}}
  function maintainHost(){
    if(!mode||!isHost())return;
    const now=performance.now();
    if(worker&&now-lastWorkerAt<15000)raw({type:'host_alive',run:room.hostRun});
    for(const p of room.players){
      if(p.id===mp.myId||!p.direct||p.online===false)continue;
      const link=links.get(p.id);
      if(!link){
        try{createLink(p.id,true);}catch(_){}
      }else{
        const failed=link.pc.connectionState==='failed';
        const usable=link.dc?.readyState==='open'&&!failed&&link.pc.connectionState!=='disconnected';
        if(usable){link.unstableSince=null;continue;}
        link.unstableSince??=now;
        if(now-link.lastOfferAt<12000||(!failed&&now-link.unstableSince<4000))continue;
        if(link.dc?.readyState==='closed'||link.pc.connectionState==='closed'){
          clearLink(p.id);
          try{createLink(p.id,true);}catch(_){}
        }else sendOffer(link,true);
      }
    }
  }
  function stopWorker(){clearInterval(healthTimer);healthTimer=null;workerProbes.clear();if(worker)worker.terminate();worker=null;workerReady=false;}
  function reset(){epoch++;invitationDismissed=false;requestWasOn=false;withdrawing=false;diagnostics=null;lastProbeRoute=null;mode=false;enabled=false;room=null;early.length=0;for(const id of [...links.keys()])clearLink(id);stopWorker();}
  function hostRequested(){return !!room?.players.find(p=>p.id===room.host)?.direct;}
  function readyIds(){return [...links.values()].filter(l=>l.dc?.readyState==='open').map(l=>l.id);}
  function overDuelLimit(){return room?.mode==='duel'&&room.players.length>4;}
  function canStart(){return !!room&&!room.started&&isHost()&&!overDuelLimit()&&(enabled===hostRequested())&&(!hostRequested()||(workerReady&&room.players.every(p=>p.direct&&p.online!==false&&(p.id===mp.myId||readyIds().includes(p.id)))));}
  function report(){
    const requested=hostRequested(),host=isHost(),total=room?.players.length||0;
    const agreed=room?.players.filter(p=>p.direct).length||0;
    const open=[...links.values()].filter(l=>l.dc?.readyState==='open').length;
    const el=document.getElementById('host-transport-status');
    if(el)el.textContent=mode?'방장 호스트 연결':requested?
      '직접 연결 동의 '+agreed+'/'+total+(host?' · 연결 '+(open+(workerReady&&enabled?1:0))+'/'+total:''):'Render 서버 연결';
    const cb=document.getElementById('host-transport-opt');
    if(cb){cb.checked=enabled;cb.disabled=!room||!!room.started||(!host&&!requested);}
    const label=document.getElementById('host-transport-label');
    if(label)label.textContent=host?'방 전체에 직접 연결 요청 (참가자별 동의 필요)':'직접 연결에 동의';
    const invite=document.getElementById('host-consent-invite');
    if(invite)invite.hidden=!room||!!room.started||host||!requested||enabled||invitationDismissed;
    const start=document.getElementById('online-start-btn');
    if(start&&room){const allowed=canStart();start.disabled=!allowed;start.style.opacity=allowed?'1':'0.65';start.textContent=!host?'방장의 시작을 기다리는 중':overDuelLimit()?'난투는 4명 이하만 가능합니다.':allowed?'경기 시작하기  →':requested||enabled?'P2P 동의 및 연결 대기 중':'설정 확인 중';}
    const detail=document.getElementById('host-consent-detail');
    if(detail)detail.textContent=requested&&!host&&!enabled&&invitationDismissed?'직접 연결에 동의하지 않았습니다. 원하면 위 옵션으로 동의할 수 있습니다.':requested&&host?'모든 참가자의 동의 및 연결 준비 후 시작할 수 있습니다. Render로 시작하려면 직접 연결 요청을 끄세요.':'';
  }
  function setEnabled(value,explicitConsent=false){
    if(mode||!room||room.started)return false;
    if(value&&!isHost()&&!hostRequested()){report();return false;}
    if(value&&!explicitConsent&&!window.confirm(privacyNotice+' 동의하시겠습니까?')){report();return false;}
    if(value&&(!window.RTCPeerConnection||!window.Worker)){mp.status('이 브라우저에서는 직접 연결을 사용할 수 없습니다.',true);report();return false;}
    if(!raw({type:'host_opt',enabled:!!value})){report();return false;}
    enabled=!!value;
    if(!isHost())invitationDismissed=true;
    if(!enabled){for(const id of [...links.keys()])clearLink(id);stopWorker();}
    report();return true;
  }
  function respondToInvitation(accepted){
    if(!room||room.started||isHost()||!hostRequested()||enabled)return;
    if(accepted){setEnabled(true,true);}
    else{invitationDismissed=true;report();}
  }
  function getWorker(){
    if(worker)return;
    const runtime = new URL('host-runtime.js?v=immediate-result-audio1', document.baseURI);
    if (room?.mapGeometry === 'ascent-model-v1') runtime.searchParams.set('ascent-mesh-test','1');
    try{worker=new Worker(runtime);}catch(_){return;}
    const activeWorker=worker;
    worker.onmessage=e=>{
      if(worker!==activeWorker)return;
      const m=e.data;lastWorkerAt=performance.now();
      if(m.type==='ready'){workerReady=true;report();}
      else if(m.type==='failed'){stopWorker();if(mode)raw({type:'host_abort'});report();}
      else if(m.type==='snapshots'&&mode){
        for(const {ids,data} of m.groups){
          const remote=ids.filter(id=>id!==mp.myId);
          if(ids.includes(mp.myId))mp.receive(data);
          if(!remote.length)continue;
          const prepared=prepareSnapshot(data), packet={kind:'output',data,run:room.hostRun};
          for(const id of remote)route(id,packet,prepared);
        }
      }
      else if(m.type==='output'&&mode){const data=annotateWorkerProbe(m.to,m.data);if(m.to===mp.myId)mp.receive(data);else route(m.to,{kind:'output',data});}
      else if(m.type==='finished'&&mode){raw({type:'host_finish'});mode=false;stopWorker();report();}
    };
    worker.onerror=()=>{if(worker!==activeWorker)return;stopWorker();if(mode)raw({type:'host_abort'});report();};
  }
  function isHost(){return room?.host===mp.myId;}
  function directAvailable(link){
    return link?.dc?.readyState==='open'&&!['disconnected','failed','closed'].includes(link.pc.connectionState);
  }
  function route(to,packet,prepared){
    const link=links.get(to);
    const data=packet.data;
    const stateKey=data.type==='state'?`${data.round}:${data.phase}`:null;
    // The first snapshot of each phase travels with reliable game events.
    const fast=stateKey&&link?.lastStateKey===stateKey&&link.stateChannel?.readyState==='open';
    const compact=!!(prepared&&link?.compactState&&link.stateChannel?.readyState==='open');
    const delta=compact&&fast&&link.baseline?.signature===prepared.signature&&data.serverAt-link.baseline.at<2000;
    const dc=(compact?delta:fast)?link.stateChannel:link?.dc;
    const run=room?.hostRun;
    const replaceable=data.type==='state'||data.type==='move';
    if(directAvailable(link)&&dc.readyState==='open'){
      if(replaceable&&dc.bufferedAmount>8192)return false;
      try{
        if(delta)dc.send(JSON.stringify({run,delta:[link.baseline.at,data.serverAt,data.timer,prepared.poses]}));
        else if(compact){
          dc.send(prepared.encodedBaseline??=JSON.stringify({kind:'output',run,data,baseline:true}));
          link.baseline={at:data.serverAt,signature:prepared.signature};
        }else if(prepared)dc.send(prepared.encodedFull??=JSON.stringify({...packet,run}));
        else dc.send(JSON.stringify({...packet,run}));
        if(stateKey)link.lastStateKey=stateKey;
        if(data.type==='ping')lastProbeRoute='P2P';
        return true;
      }catch(_){}
    }
    if(stateKey&&link){link.baseline=null;link.lastStateKey=null;}
    if(data.type==='ping')lastProbeRoute='RELAY';
    if(packet.kind==='input')return raw({type:'host_input',run,data});
    return raw({type:'host_output',run,to,data});
  }
  function deliver(from,packet){
    if(!packet||!packet.data||typeof packet.data.type!=='string')return;
    if(!mode){if(packet.kind==='output'&&early.length<64)early.push([from,packet]);return;}
    if(packet.run!==room?.hostRun)return;
    if(packet.kind==='input'&&isHost()&&room.players.some(p=>p.id===from)&&!CONTROL.has(packet.data.type)){
      noteWorkerProbe(from,packet.data);
      worker?.postMessage({type:'input',from,data:packet.data});
    }else if(packet.kind==='output'&&!isHost()&&from===room.host&&!CONTROL.has(packet.data.type)&&!['host_begin','host_fallback','hello','joined','resumed','resume_failed'].includes(packet.data.type)){
      const link=links.get(from), data=packet.data;
      if(packet.baseline===true&&link&&data.type==='state'&&Array.isArray(data.players)&&
        data.serverAt>(link.receivedBaseline?.serverAt??-Infinity))link.receivedBaseline=data;
      mp.receive(data);
    }
  }
  function attach(link,dc){
    const stateOnly=dc.label==='snapshots';
    if(!stateOnly&&dc.label!=='room'){dc.close();return;}
    if(stateOnly)link.stateChannel=dc;
    else link.dc=dc;
    dc.onopen=()=>{
      if(!stateOnly){
        link.lastStateKey=null;
        link.baseline=null;
        link.receivedBaseline=null;
      }
      report();
    };
    dc.onclose=report;
    dc.onmessage=e=>{
      if(links.get(link.id)!==link||typeof e.data!=='string'||e.data.length>65536)return;
      try{
        const packet=JSON.parse(e.data);
        if(packet.delta){
          if(!stateOnly||isHost()||packet.run!==room?.hostRun)return;
          const data=expandSnapshot(link.receivedBaseline,packet.delta);
          if(data)deliver(link.id,{kind:'output',run:packet.run,data});
          return;
        }
        if(stateOnly&&(packet.kind!=='output'||packet.data?.type!=='state'))return;
        deliver(link.id,packet);
      }catch(_){}
    };
  }
  function sendDescription(link,kind){
    const {pc,id,session,offerId}=link;
    link.descriptionSent=raw({type:'host_signal',to:id,signal:{kind,session,offerId,stateChannel:true,compactState:true,sdp:pc.localDescription.toJSON()}});
    if(link.descriptionSent)for(const candidate of link.localIce.splice(0))sendCandidate(link,candidate);
  }
  function sendCandidate(link,candidate){
    raw({type:'host_signal',to:link.id,signal:{kind:'ice',session:link.session,offerId:link.offerId,candidate}});
  }
  function sendOffer(link,restart=false){
    link.lastOfferAt=performance.now();
    const {pc,id}=link;
    link.chain=link.chain.then(async()=>{
      if(links.get(id)!==link||pc.signalingState==='closed')return;
      if(pc.signalingState==='have-local-offer')await pc.setLocalDescription({type:'rollback'});
      if(pc.signalingState!=='stable')return;
      link.offerId++;
      link.descriptionSent=false;
      link.localIce.length=0;
      await pc.setLocalDescription(await pc.createOffer({iceRestart:restart}));
      sendDescription(link,'offer');
    }).catch(()=>{if(links.get(id)===link&&link.dc?.readyState!=='open')clearLink(id);});
  }
  function createLink(id,offer,session=null){
    if(links.has(id))return links.get(id);
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
    const link={id,pc,dc:null,stateChannel:null,lastStateKey:null,ice:[],localIce:[],chain:Promise.resolve(),
      lastOfferAt:0,unstableSince:null,session:offer?crypto.randomUUID():session,offerId:0,remoteOfferId:null,descriptionSent:false};
    links.set(id,link);
    pc.onicecandidate=e=>{
      if(!e.candidate||links.get(id)!==link)return;
      const candidate=e.candidate.toJSON();
      if(link.descriptionSent)sendCandidate(link,candidate);
      else if(link.localIce.length<32)link.localIce.push(candidate);
    };
    pc.ondatachannel=e=>{if(links.get(id)===link)attach(link,e.channel);};
    pc.onconnectionstatechange=report;
    if(offer){
      attach(link,pc.createDataChannel('room',{ordered:true}));
      sendOffer(link);
    }
    return link;
  }
  function update(lobby){
    if(room&&room.code!==lobby.code)reset();
    const oldHost=room?.host;
    const geometryChanged=room?.mapGeometry!==lobby.mapGeometry;
    room=lobby;
    if(geometryChanged && !room.started)stopWorker();
    if(mode&&!room.hostMode)fallback();
    if(oldHost&&oldHost!==room.host&&!mode){for(const id of [...links.keys()])clearLink(id);stopWorker();}
    const me=room.players.find(p=>p.id===mp.myId);
    const requested=hostRequested(),hostChanged=!!oldHost&&oldHost!==room.host;
    if(hostChanged||requested!==requestWasOn)invitationDismissed=false;
    requestWasOn=requested;
    enabled=!!me?.direct;
    // A previous consent is not transferable to a different host.
    if(!room.started&&enabled&&!isHost()&&(!requested||hostChanged||withdrawing)){
      if(!withdrawing){withdrawing=raw({type:'host_opt',enabled:false});}
      enabled=false;for(const id of [...links.keys()])clearLink(id);stopWorker();
      report();return;
    }
    if(!me?.direct)withdrawing=false;
    if(!enabled||!window.RTCPeerConnection){report();return;}
    const eligible=room.players.filter(p=>p.id!==mp.myId&&p.direct&&(isHost()||p.id===room.host));
    for(const id of [...links.keys()])if(!eligible.some(p=>p.id===id))clearLink(id);
    if(isHost()&&!room.started){getWorker();for(const p of eligible)if(!links.has(p.id))try{createLink(p.id,true);}catch(_){}}
    report();
  }
  function signal(m){
    if(!enabled||!room||!room.players.some(p=>p.id===m.from&&p.direct)||(m.from!==room.host&&!isHost()))return;
    const s=m.signal;
    const session=s.session??null;
    let link=links.get(m.from);
    if(s.kind==='offer'&&!isHost()&&link&&(link.session!==session||link.dc?.readyState==='closed')){
      clearLink(m.from);link=null;
    }
    if(!link){
      if(s.kind==='answer'||s.kind==='ice'&&session)return;
      try{link=createLink(m.from,false,session);}catch(_){return;}
    }
    if(session&&link.session!==session)return;
    const l=link;
    l.chain=l.chain.then(async()=>{
      if(links.get(m.from)!==l)return;
      if(s.kind==='ice'){
        if(s.offerId!=null&&s.offerId!==(isHost()?l.offerId:l.remoteOfferId))return;
        if(l.pc.remoteDescription&&l.pc.signalingState!=='have-local-offer'){
          // Late or invalid candidates cannot tear down the active connection.
          await l.pc.addIceCandidate(s.candidate).catch(()=>{});
        }else if(l.ice.length<32)l.ice.push(s);
      }else if(s.kind==='offer'||s.kind==='answer'){
        if((s.kind==='offer'&&isHost())||(s.kind==='answer'&&!isHost()))return;
        if(s.kind==='answer'&&(l.pc.signalingState!=='have-local-offer'||s.offerId!=null&&s.offerId!==l.offerId))return;
        if(s.kind==='offer'){
          if(s.offerId!=null&&l.remoteOfferId!=null&&s.offerId<=l.remoteOfferId)return;
          l.remoteOfferId=s.offerId??null;
          l.offerId=s.offerId??0;
          l.descriptionSent=false;
          l.localIce.length=0;
        }
        await l.pc.setRemoteDescription(s.sdp);
        l.compactState=s.compactState===true;
        for(const queued of l.ice.splice(0)){
          if(queued.offerId==null||queued.offerId===l.offerId)
            await l.pc.addIceCandidate(queued.candidate).catch(()=>{});
        }
        if(s.kind==='offer'){
          await l.pc.setLocalDescription(await l.pc.createAnswer());
          sendDescription(l,'answer');
        }else if(s.stateChannel===true&&!l.stateChannel){
          attach(l,l.pc.createDataChannel('snapshots',{ordered:false,maxRetransmits:0}));
        }
      }
    }).catch(()=>{if(links.get(m.from)===l&&l.dc?.readyState!=='open')clearLink(m.from);});
  }
  function begin(lobby){
    room=lobby;mode=true;diagnostics=null;lastProbeRoute=null;mp.rtt=null;mp.jitter=0;mp.pingSent.clear();
    mp.rttSamples=[];
    for(const link of links.values()){link.baseline=null;link.lastStateKey=null;link.receivedBaseline=null;}
    report();
    if(isHost()){
      if(!workerReady){raw({type:'host_abort'});return;}
      worker.postMessage({type:'init',room:lobby});
      healthTimer??=setInterval(maintainHost,2000);
    }else for(const [from,p] of early.splice(0))deliver(from,p);
  }
  function fallback(){diagnostics=null;lastProbeRoute=null;mode=false;early.length=0;stopWorker();mp.rtt=null;mp.jitter=0;mp.pingSent.clear();report();}
  function send(m){
    if(m.type==='start'&&!mode&&isHost()){
      if(!canStart()){report();return false;}
      return raw({...m,hostReady:hostRequested()&&workerReady,ready:readyIds()});
    }
    if(!mode||CONTROL.has(m.type))return raw(m);
    if(isHost()){if(!worker)return false;noteWorkerProbe(mp.myId,m);worker.postMessage({type:'input',from:mp.myId,data:m});return true;}
    return route(room.host,{kind:'input',data:m});
  }
  return {reset,update,signal,begin,fallback,send,setEnabled,respondToInvitation,sampleDiagnostics,
    get diagnostics(){return mode&&diagnostics&&performance.now()-diagnostics.at<6000?{...diagnostics,probeRoute:lastProbeRoute}:null;},
    get probeRoute(){return mode?lastProbeRoute:null;},
    relayInput:m=>deliver(m.from,{kind:'input',run:m.run,data:m.data}),
    relayOutput:m=>deliver(room?.host,{kind:'output',run:m.run,data:m.data}),
    left:id=>{clearLink(id);worker?.postMessage({type:'left',id});},
    get directReady(){return mode&&(isHost()?!!worker:directAvailable(links.get(room?.host)));},
    get active(){return mode;},
    get label(){
      if(!mode)return 'Render';
      if(!isHost()){
        const link=links.get(room?.host);
        if(!directAvailable(link))return 'P2P 복구 중';
        return diagnostics?.path==='TURN'?'P2P · TURN 중계':'P2P 직접 연결';
      }
      const peers=room.players.filter(p=>p.id!==mp.myId&&p.online!==false);
      const direct=peers.filter(p=>directAvailable(links.get(p.id))).length;
      return direct===peers.length?'P2P 방장 '+direct+'/'+peers.length:
        'P2P 방장 · 연결 복구 '+direct+'/'+peers.length;
    }};
}
window.createHostTransport=make;
})();
