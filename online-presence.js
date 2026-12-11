/* Signed-in nickname presence and coarse room progress, without room codes. */
(function(){
  'use strict';
  const consentKey='ascent-presence-consent-v1',expiry=180000;
  let name='',uid='',api,db,ownRef,connected=false,registered=false,stopped=false;
  let started=false,sessionTask=null,connectionSerial=0,serverOffset=0,players={};
  const panels=()=>document.querySelectorAll('[data-online-players]');
  const safeName=value=>Array.from(String(value||'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim().replace(/ +/g,' ')).slice(0,16).join('');
  const idleMs=180000;
  const mapNames={ascent:'어센트',haven:'헤이븐',pearl:'펄',lotus:'로터스',range:'훈련장'};
  const phases={buy:'구매 단계',combat:'전투 중',planted:'스파이크 설치됨',round_end:'라운드 종료',blast:'스파이크 폭발',post_match:'경기 종료'};
  let lastInput=Date.now(),lastSignature='',lastPublish=0,publishing=false,statusRetryAt=0;
  const count=(value,max)=>Math.min(max,Math.max(0,Math.trunc(Number(value)||0)));
  function currentStatus(){
    const mp=window.MP,room=mp?.active&&mp.room;
    const status={away:Date.now()-lastInput>=idleMs};
    if(!room?.host||!room.players?.some(player=>player.id===mp.myId))return status;
    const playing=Boolean(mp.started&&room.started);
    const match=playing?mp.state:null;
    const map=match?.map||room.map;
    const phase=match?.phase||room.phase;
    const mode=match?.mode||room.mode;
    return {...status,group:String(room.host),host:room.host===mp.myId,
      slots:count(room.players.length,10),playing,map:Object.hasOwn(mapNames,map)?map:'',
      phase:Object.hasOwn(phases,phase)?phase:'',round:count(match?.round,99),
      wins:count(match?.winRounds??room.winRounds,99),attack:count(match?.scores?.attack,99),
      defense:count(match?.scores?.defense,99),deathmatch:mode==='deathmatch',
      minutes:count(Math.ceil(Number(match?.timer)/60),30),
      kills:count(Math.max(0,...(match?.players||[]).map(player=>Number(player.kills)||0)),40)};
  }
  function sharedStatus(s){
    if(!s?.group)return '';
    if(!s.playing)return '대기방 · '+count(s.slots,10)+'/10';
    const map=mapNames[s.map]||'맵 확인 중';
    if(s.deathmatch)return map+' · 데스매치 · 선두 '+count(s.kills,40)+'/40킬 · 약 '+count(s.minutes,30)+'분 남음';
    const round=count(s.round,99);
    return map+' · '+(round?round+'라운드':'경기 시작 중')+
      (phases[s.phase]?' · '+phases[s.phase]:'')+
      (s.wins?' · 공격 '+count(s.attack,99)+' : 수비 '+count(s.defense,99)+' · '+count(s.wins,99)+'선승':'');
  }
  function statusLabel(row){
    if(!row)return '오프라인';
    const s=row.status;
    const detail=sharedStatus(s);
    return [s?.away?'자리 비움':'',detail,s?.host?'방장':''].filter(Boolean).join(' · ')||'초대 가능';
  }
  function statusDot(row){
    const dot=document.createElement('span');
    dot.className='presence-dot '+(!row?'presence-offline':row.status?.away?'presence-away':row.status?.playing?'presence-playing':'presence-online');
    dot.setAttribute('aria-hidden','true');
    return dot;
  }
  window.gamePresenceView={statusLabel,statusDot};
  function registerActivity(event){
    if(!event.isTrusted)return;
    lastInput=Date.now();
  }
  for(const type of ['keydown','pointerdown','pointermove','touchstart','touchmove','wheel'])
    window.addEventListener(type,registerActivity,{capture:true,passive:true});

  let message='Firebase 연결 대기 중…';
  function render(){
    const now=Date.now()+serverOffset,rows=[];
    for(const [owner,connections] of Object.entries(players||{})){
      if(!connections||typeof connections!=='object')continue;
      let latest=null;
      for(const item of Object.values(connections)){
        if(!item||typeof item.updated!=='number'||item.updated<now-expiry||item.updated>now+60000||!safeName(item.name))continue;
        if(!latest||item.updated>latest.updated)latest=item;
      }
      if(latest)rows.push({id:owner,name:safeName(latest.name),me:owner===uid,status:owner===uid?currentStatus():latest.status,updated:latest.updated});
    }
    rows.sort((a,b)=>Number(b.me)-Number(a.me)||a.name.localeCompare(b.name,'ko'));
    for(const panel of panels()){
      panel.querySelector('[data-online-count]').textContent=connected&&registered?String(rows.length):'—';
      panel.querySelector('[data-online-state]').textContent=message;
      const list=panel.querySelector('[data-online-list]');
      const playerItem=row=>{
        const li=document.createElement('li'),dot=statusDot(row),label=document.createElement('span');
        li.title=statusLabel(row);label.textContent=row.name+(row.me?' (나)':'');
        if(!row.me&&!panel.classList.contains('startup-roster')){
          const button=document.createElement('button');button.type='button';button.className='social-player';button.append(dot,label);button.onclick=()=>window.gameSocial?.open(row.id,row.name);li.append(button);
        }else li.append(dot,label);
        return li;
      };
      const items=[],groups=new Map();
      for(const row of rows){
        if(!row.status?.group){items.push(playerItem(row));continue;}
        let group=groups.get(row.status.group);
        if(!group){
          const wrapper=document.createElement('li'),heading=document.createElement('strong'),members=document.createElement('ul');
          wrapper.className='presence-group';wrapper.append(heading,members);items.push(wrapper);
          group={heading,members,latest:row};groups.set(row.status.group,group);
        }
        if(row.status.host||(!group.latest.status.host&&row.updated>group.latest.updated))group.latest=row;
        group.heading.textContent=sharedStatus(group.latest.status);
        group.members.append(playerItem(row));
      }
      if(!items.length){const li=document.createElement('li');li.textContent=connected&&registered?'접속 중인 플레이어 없음':'연결 후 표시됩니다.';items.push(li);}
      list.replaceChildren(...items);
    }
    window.gameSocial?.updatePlayers(rows);
  }
  function state(value){message=value;render();}
  function warm(){
    if(!sessionTask)sessionTask=getGameFirebaseSession().catch(error=>{sessionTask=null;throw error;});
    return sessionTask;
  }
  async function publish(){
    if(!connected||!name||!ownRef||stopped||publishing)return;
    publishing=true;
    const serial=connectionSerial;
    try{
      if(!registered){
        await api.onDisconnect(ownRef).remove();
        if(serial!==connectionSerial||!connected||stopped)return;
      }
      const status=currentStatus(),payload={name,updated:api.serverTimestamp()};
      if(Date.now()>=statusRetryAt){
        try{await api.set(ownRef,{...payload,status});}
        catch(error){
          if(!/permission[_ .-]?denied/i.test(String(error?.code||error)))throw error;
          statusRetryAt=Date.now()+60000;
          if(serial!==connectionSerial||!connected||stopped)return;
          await api.set(ownRef,payload);
        }
      }else await api.set(ownRef,payload);
      lastSignature=JSON.stringify([name,status]);lastPublish=Date.now();
      if(serial!==connectionSerial||!connected||stopped)return;
      registered=true;state('실시간 접속 중');
    }catch(error){
      if(serial!==connectionSerial)return;
      registered=false;state(/permission[_ .-]?denied/i.test(String(error?.code||error))?'접속자 목록 권한 설정 필요':'접속자 등록 실패 · 재연결 중');
    }finally{publishing=false;}
  }
  async function connect(){
    if(started)return;
    started=true;state('Firebase 연결 중…');
    try{
      ({uid,api,db}=await warm());
      window.gameSocial?.connect({uid,api,db});
      window.gameBugReports?.connect({uid,api,db});
      // A new connection record per page protects another tab from our disconnect.
      const connection=api.push(api.ref(db,'onlinePlayers/'+uid)).key;
      ownRef=api.ref(db,'onlinePlayers/'+uid+'/'+connection);
      api.onValue(api.ref(db,'.info/serverTimeOffset'),snap=>{serverOffset=Number(snap.val())||0;});
      api.onValue(api.ref(db,'onlinePlayers'),snap=>{players=snap.val()||{};render();},error=>{
        players={};state('접속자 목록 권한 설정 필요');console.warn('Presence read:',error.code||error.message);
      });
      api.onValue(api.ref(db,'.info/connected'),snap=>{
        connected=snap.val()===true;registered=false;connectionSerial++;
        if(connected){state('접속자 등록 중…');void publish();}
        else{players={};state('Firebase 재연결 중…');}
      });
      setInterval(()=>{
        if(!connected||!name||stopped)return;
        const elapsed=Date.now()-lastPublish;
        const changed=JSON.stringify([name,currentStatus()])!==lastSignature;
        if(elapsed>=45000||(changed&&elapsed>=1000))void publish();
      },1000);
      setInterval(render,45000);
      window.addEventListener('pagehide',()=>{stopped=true;registered=false;connectionSerial++;if(ownRef)api.remove(ownRef).catch(()=>{});});
      window.addEventListener('pageshow',()=>{if(stopped){stopped=false;void publish();}});
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)void publish();});
      window.addEventListener('game-nickname-changed',event=>{const next=safeName(event.detail);if(next&&next!==name){name=next;void publish();}});
    }catch(error){
      started=false;state('Firebase 연결 실패 · 온라인에서 재시도');
      console.warn('Presence auth:',error.code||error.message);
      setTimeout(()=>{if(name&&!stopped)void connect();},10000);
    }
  }
  window.prepareGamePresence=function(){
    const form=document.getElementById('startup-name-form'),input=document.getElementById('startup-nickname'),confirmed=document.getElementById('startup-name-confirmed');
    let accepted=false;
    try{accepted=localStorage.getItem(consentKey)==='1';}catch{}
    input.value=window.getGameNickname?.()||'';
    // Authentication warms during model loading; no nickname is published until confirmed.
    warm().catch(()=>{});
    function accept(value){
      name=safeName(value);
      if(!name || (name==='눈작은올챙이'&&!window.gameBugReports?.isAdmin()))return false;
      window.setGameNickname?.(name);
      try{localStorage.setItem(consentKey,'1');}catch{}
      form.hidden=true;confirmed.hidden=false;confirmed.textContent='닉네임: '+name;
      void connect();return true;
    }
    if(accepted&&accept(input.value))return Promise.resolve();
    form.hidden=false;
    return new Promise(resolve=>{
      form.addEventListener('submit',async event=>{
        event.preventDefault();
        const button=form.querySelector('button[type="submit"]');
        if(button.disabled)return;
        let value=input.value;
        if(window.gameBugReports?.isCredential(value)){
          button.disabled=true;input.value='';
          try{value=await window.gameBugReports.login(value);}
          catch(error){input.setCustomValidity(window.gameBugReports.loginError?.(error)||'관리자 인증 실패. Firebase 규칙 또는 암호를 확인하세요.');input.reportValidity();input.focus();return;}
          finally{button.disabled=false;}
        }
        if(!accept(value)){input.setCustomValidity('사용 가능한 게임 닉네임을 입력하세요.');input.reportValidity();return;}
        resolve();
      });
      input.addEventListener('input',()=>input.setCustomValidity(''));
    });
  };
})();
