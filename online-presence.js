/* Public-to-signed-in game nickname presence; no room or gameplay data. */
(function(){
  'use strict';
  const consentKey='ascent-presence-consent-v1',expiry=180000;
  let name='',uid='',api,db,ownRef,connected=false,registered=false,stopped=false;
  let started=false,sessionTask=null,connectionSerial=0,serverOffset=0,players={};
  const panels=()=>document.querySelectorAll('[data-online-players]');
  const safeName=value=>Array.from(String(value||'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim().replace(/ +/g,' ')).slice(0,16).join('');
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
      if(latest)rows.push({id:owner,name:safeName(latest.name),me:owner===uid});
    }
    rows.sort((a,b)=>Number(b.me)-Number(a.me)||a.name.localeCompare(b.name,'ko'));
    for(const panel of panels()){
      panel.querySelector('[data-online-count]').textContent=connected&&registered?String(rows.length):'—';
      panel.querySelector('[data-online-state]').textContent=message;
      const list=panel.querySelector('[data-online-list]');
      const items=rows.map(row=>{
        const li=document.createElement('li'),dot=document.createElement('span'),label=document.createElement('span');
        dot.className='presence-dot';label.textContent=row.name+(row.me?' (나)':'');
        if(!row.me&&!panel.classList.contains('startup-roster')){
          const button=document.createElement('button');button.type='button';button.className='social-player';button.append(dot,label);button.onclick=()=>window.gameSocial?.open(row.id,row.name);li.append(button);
        }else li.append(dot,label);
        return li;
      });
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
    if(!connected||!name||!ownRef||stopped)return;
    const serial=connectionSerial;
    try{
      if(!registered){
        await api.onDisconnect(ownRef).remove();
        if(serial!==connectionSerial||!connected||stopped)return;
      }
      await api.set(ownRef,{name,updated:api.serverTimestamp()});
      if(serial!==connectionSerial||!connected||stopped)return;
      registered=true;state('실시간 접속 중');
    }catch(error){
      if(serial!==connectionSerial)return;
      registered=false;state(/permission[_ .-]?denied/i.test(String(error?.code||error))?'접속자 목록 권한 설정 필요':'접속자 등록 실패 · 재연결 중');
    }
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
      setInterval(()=>{render();if(connected&&name)void publish();},45000);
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
