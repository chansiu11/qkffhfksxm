/* Private, consent-based game messages and room requests. */
(function(){
  'use strict';
  let uid,api,db,selected='',online=new Map(),allowed={},blocked={},remoteAllowed=false,unwatch,connected=false,mailReady=false;
  const pending=new Map(),threads=new Map(),seen=new Set(),notices=new Map(),outgoingJoins=new Map(),acceptingJoins=new Set();
  const joinToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  let lastSend=0,initialized=false;
  const el=id=>document.getElementById(id);
  const visible=id=>{const n=el(id);return n&&!n.classList.contains('hidden');};
  const menuVisible=()=>visible('entry-screen')||visible('waiting-lobby')||visible('crosshair-settings');
  const safeName=v=>Array.from(String(v||'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim()).slice(0,16).join('')||'플레이어';
  const name=id=>online.get(id)?.name||threads.get(id)?.name||pending.get(id)?.name||'플레이어';
  function thread(id){if(!threads.has(id))threads.set(id,{name:name(id),items:[]});return threads.get(id);}
  const now=()=>Date.now();
  function hostRoom(){
    const mp=window.MP,code=String(mp?.roomCode||'');
    return visible('waiting-lobby')&&mp?.active&&mp?.myId&&!mp?.started&&window.roomState?.isHost&&/^\d{2}$/.test(code)?code:'';
  }
  function badges(){
    for(const b of document.querySelectorAll('[data-social-inbox]')){
      b.textContent='메시지 / 초대'+(pending.size?' ('+pending.size+')':'');
      b.disabled=!connected||!mailReady;
    }
  }
  function status(s){el('social-status').textContent=s;}
  const noticeLabels={request:'채팅 요청',invite:'방 초대',join:'방 참가 요청'};
  function quietNotices(){
    return !menuVisible()||visible('crosshair-settings')||visible('cheat-modal')||visible('buy-shop-overlay')||
      !el('social-dialog').hidden||!el('social-inbox').hidden;
  }
  function renderNotices(){
    const root=el('social-notices');if(!root)return;
    const quiet=quietNotices();root.classList.toggle('notice-quiet',quiet);
    const recent=[...notices.entries()].filter(([id])=>!blocked[id]).slice(-(quiet?1:2));
    root.replaceChildren(...recent.map(([id,item])=>{
      const card=document.createElement('div');card.className='social-notice';
      const icon=document.createElement('span');icon.className='social-notice-icon';icon.textContent=item.type==='invite'?'↗':item.type==='join'?'＋':'✉';icon.setAttribute('aria-hidden','true');
      const copy=document.createElement('div');copy.className='social-notice-copy';
      const title=document.createElement('strong');title.textContent=noticeLabels[item.type]+' 도착';
      const directJoin=item.type==='join'&&!!hostRoom()&&!!item.admissionToken;
      const directInvite=item.type==='invite';
      const description=document.createElement('span');description.textContent=name(id)+' 님'+(item.type==='invite'?' · '+item.room+'번 방':'')+(directJoin||directInvite?' · 아는 친구만 수락하세요. P2P 연결 시 네트워크 주소가 공유될 수 있습니다.':' · 메시지함에서 확인할 수 있습니다.');
      copy.append(title,description);
      const actions=document.createElement('div');actions.className='social-notice-actions';
      const view=document.createElement('button');view.type='button';view.dataset.open='';view.textContent=directInvite&&window.MP?.active?'방 이동':directJoin||directInvite?'수락':'확인';
      view.disabled=directJoin&&acceptingJoins.has(id);
      view.onclick=async e=>{
        e.stopPropagation();if(quietNotices())return;
        if(directJoin){
          view.disabled=true;
          try{await acceptJoin(id,item);}
          catch(error){description.textContent=error.message||'수락 실패';view.disabled=false;}
          return;
        }
        if(directInvite){try{acceptInvite(id,item);}catch(error){description.textContent=error.message||'입장 실패';}return;}
        notices.delete(id);open(id,name(id));renderNotices();
      };
      const dismiss=document.createElement('button');dismiss.type='button';dismiss.dataset.close='';dismiss.textContent='×';dismiss.setAttribute('aria-label',name(id)+' 님의 알림 닫기');
      dismiss.onclick=e=>{e.stopPropagation();notices.delete(id);renderNotices();};
      actions.append(view,dismiss);card.append(icon,copy,actions);return card;
    }));
  }
  function notifyRequest(id,item){
    if(!noticeLabels[item.type])return;
    notices.delete(id);notices.set(id,item);
    // The inbox keeps all pending requests even when old banners are dropped.
    while(notices.size>8)notices.delete(notices.keys().next().value);
    renderNotices();
  }
  function append(id,kind,value){
    const t=thread(id);t.items.push({kind,value});if(t.items.length>80)t.items.shift();
    if(id===selected)render();
  }
  function render(){
    badges();if(!selected)return;
    const row=online.get(selected),presence=window.gamePresenceView;
    const title=el('social-title');
    title.replaceChildren(document.createTextNode(name(selected)));
    if(presence)title.prepend(presence.statusDot(row));
    el('social-peer-status').textContent=presence?.statusLabel(row)||'';
    const isBlocked=blocked[selected]===true;
    const canChat=connected&&mailReady&&allowed[selected]===true&&remoteAllowed&&!isBlocked;
    const item=pending.get(selected),code=hostRoom();
    const log=el('social-log');
    log.replaceChildren(...thread(selected).items.map(m=>{const line=document.createElement('div');line.className='social-message '+m.kind;line.textContent=m.value;return line;}));log.scrollTop=log.scrollHeight;
    el('social-request').hidden=isBlocked||canChat||item?.type==='request';
    el('social-request').disabled=!connected||!mailReady||!online.has(selected);
    el('social-room').textContent=code?'방 초대':'방 참가 요청';
    el('social-room').hidden=isBlocked;
    el('social-room').disabled=!connected||!mailReady||!online.has(selected);
    el('social-join-consent').hidden=isBlocked;
    el('social-join-consent').textContent=code?'실제로 아는 친구만 초대하세요. 상대가 수락하면 P2P 연결로 네트워크 주소가 공유될 수 있습니다.':'실제로 아는 친구에게만 요청하세요. 버튼을 누르면 P2P 연결에 동의하며, 방장이 수락하면 자동 입장하고 네트워크 주소가 공유될 수 있습니다.';
    el('social-input').disabled=!canChat;el('social-send').disabled=!canChat;
    el('social-block').textContent=isBlocked?'차단 해제':'차단';
    el('social-block').disabled=!connected||!mailReady;
    el('social-pending').hidden=isBlocked||!item||!['request','invite','join'].includes(item.type);
    if(!el('social-pending').hidden){
      el('social-pending-text').textContent=item.type==='invite'?name(selected)+' 님이 '+item.room+'번 방에 초대했습니다. 실제로 아는 친구만 수락하세요. P2P 연결 시 네트워크 주소가 공유될 수 있습니다.'+(window.MP?.active?' 수락하면 현재 방에서 나와 이동합니다.':''):item.type==='join'?name(selected)+' 님이 내 방에 참가하기를 요청했습니다. 실제로 아는 친구만 수락하세요. 수락하면 바로 연결되며 네트워크 주소가 공유될 수 있습니다.':'채팅 요청을 받았습니다. 실제로 아는 친구인지 확인하세요.';
      el('social-accept').textContent=item.type==='invite'&&window.MP?.active?'수락하고 방 이동':'수락';
      el('social-accept').disabled=item.type==='join'&&(!code||acceptingJoins.has(selected));
    }
    status(isBlocked?'차단한 플레이어입니다.':!connected?'Firebase 재연결 중…':!mailReady?'메시지 기능의 Firebase 규칙을 확인하세요.':canChat?'친구와 채팅할 수 있습니다.':'상대가 채팅 요청을 수락하면 대화할 수 있습니다.');
  }
  function inbox(){
    if(!menuVisible())return;
    el('social-inbox').hidden=false;renderNotices();
    const list=el('social-inbox-list');list.replaceChildren();
    for(const [id,item] of pending){
      if(blocked[id])continue;
      const b=document.createElement('button');b.type='button';b.textContent=name(id)+' · '+({invite:'방 초대',join:'방 참가 요청',request:'채팅 요청',chat:'새 메시지',accepted:'채팅 수락',declined:'요청 거절'}[item.type]||'알림');
      b.onclick=()=>{el('social-inbox').hidden=true;open(id,name(id));};list.append(b);
    }
    if(!list.children.length){const p=document.createElement('p');p.textContent='새 알림이 없습니다.';list.append(p);}
  }
  function open(id,label){
    if(!initialized||!menuVisible()||!id||id===uid)return;
    selected=id;thread(id).name=safeName(label||name(id));remoteAllowed=false;
    unwatch?.();
    unwatch=api.onValue(api.ref(db,'socialAllowed/'+id+'/'+uid),s=>{remoteAllowed=s.val()===true;render();},()=>{remoteAllowed=false;render();});
    if(['chat','accepted','declined'].includes(pending.get(id)?.type))pending.delete(id);
    notices.delete(id);el('social-dialog').hidden=false;el('social-input').value='';render();renderNotices();
  }
  function close(){selected='';unwatch?.();unwatch=null;el('social-dialog').hidden=true;renderNotices();}
  async function send(to,type,value='',requestToken=null){
    if(!connected||!mailReady||!to||to===uid||blocked[to])throw Error('연결 상태를 확인하세요.');
    if(now()-lastSend<650&&!(type==='invite'&&requestToken))throw Error('잠시 후 다시 보내세요.');
    lastSend=now();
    const payload={type,name:safeName(window.getGameNickname?.()),created:api.serverTimestamp()};
    if(type==='chat')payload.text=value;
    if(type==='invite'){
      if(hostRoom()!==value)throw Error('방장만 초대할 수 있습니다.');
      // Consent is conveyed by the visible invitation action and its inline notice.
      const peer=window.MP?.firebasePeer;
      const token=requestToken||joinToken();
      if(!peer?.authorizeInvitation?.(to,value,token))throw Error('방 연결을 확인하세요.');
      payload.room=value;
      try{await api.set(api.ref(db,'socialInbox/'+to+'/'+uid+'/'+token),payload);}
      catch(error){peer.revokeInvitation(to,token);throw error;}
      return;
    }
    if(type==='join'){
      if(window.MP?.active||!visible('entry-screen'))throw Error('현재 방에서 나온 후 참가 요청을 보내세요.');
      // The visible request notice explains automatic entry and P2P consent.
      const token=joinToken();
      for(const [id,request] of outgoingJoins)if(request.expires<=now())outgoingJoins.delete(id);
      outgoingJoins.set(to,{token,expires:now()+600000});
      try{await api.set(api.ref(db,'socialInbox/'+to+'/'+uid+'/'+token),payload);}
      catch(error){if(outgoingJoins.get(to)?.token===token)outgoingJoins.delete(to);throw error;}
      return;
    }
    if(type==='declined'&&requestToken){
      await api.set(api.ref(db,'socialInbox/'+to+'/'+uid+'/'+requestToken),payload);return;
    }
    await api.set(api.push(api.ref(db,'socialInbox/'+to+'/'+uid)),payload);
  }
  const grant=(id,yes)=>api.set(api.ref(db,'socialAllowed/'+uid+'/'+id),yes?true:null);
  function consume(snap){
    mailReady=true;
    for(const [from,events] of Object.entries(snap.val()||{})){
      if(!events||typeof events!=='object')continue;
      for(const [key,item] of Object.entries(events)){
        const token=from+'/'+key;
        if(seen.has(token))continue;
        seen.add(token);if(seen.size>1000)seen.delete(seen.values().next().value);
        // Remove delivered envelopes. The chat transcript is only retained locally in memory.
        api.remove(api.ref(db,'socialInbox/'+uid+'/'+from+'/'+key)).catch(()=>{});
        if(!item||blocked[from]||typeof item.created!=='number'||item.created<now()-600000)continue;
        const t=thread(from);t.name=safeName(online.get(from)?.name||item.name);
        if(item.type==='chat'){
          if(allowed[from]!==true||typeof item.text!=='string')continue;
          append(from,'theirs',item.text.slice(0,200));
          if(selected!==from&&!pending.has(from))pending.set(from,{type:'chat',name:t.name});
        }else if(['request','invite','join','accepted','declined'].includes(item.type)){
          if(item.type==='invite'&&!/^\d{2}$/.test(item.room||''))continue;
          const outgoing=outgoingJoins.get(from);
          const matches=outgoing?.token===key&&outgoing.expires>now();
          if(item.type==='invite'&&matches){
            outgoingJoins.delete(from);
            if(visible('entry-screen')&&!window.MP?.active){
              outgoingJoins.clear();pending.delete(from);notices.delete(from);
              close();el('social-inbox').hidden=true;
              window.openEntryScreen?.();
              el('join-code-input').value=item.room;
              window.joinCustomRoom?.(null,key);
              append(from,'system','방 참가 요청이 수락되었습니다. 연결 중입니다.');
              continue;
            }
            // If the player has moved to another room or game, keep the normal
            // invitation instead of interrupting the current session.
          }
          if(item.type==='declined'&&matches)outgoingJoins.delete(from);
          if(['accepted','declined'].includes(item.type)){
            append(from,'system',item.type==='accepted'?'채팅 요청이 수락되었습니다.':'요청이 거절되었습니다.');
            if(selected!==from&&!pending.has(from))pending.set(from,item);
          }else{if(item.type==='invite'||item.type==='join')item.admissionToken=/^[0-9a-f]{32}$/.test(key)?key:null;pending.set(from,item);if(selected!==from||el('social-dialog').hidden)notifyRequest(from,item);}
        }
      }
    }
    render();if(!el('social-inbox').hidden)inbox();
  }
  function acceptInvite(id,item){
    if(pending.get(id)!==item||blocked[id]||!menuVisible())throw Error('유효하지 않은 초대입니다.');
    if(now()-item.created>=600000)throw Error('초대가 만료되었습니다.');
    if(!/^\d{2}$/.test(item.room))throw Error('잘못된 방 번호입니다.');
    pending.delete(id);notices.delete(id);outgoingJoins.clear();
    close();el('social-inbox').hidden=true;window.openEntryScreen?.();
    el('join-code-input').value=item.room;window.joinCustomRoom?.(null,item.admissionToken);badges();
  }
  async function acceptJoin(id,item){
    if(acceptingJoins.has(id))return;
    if(pending.get(id)!==item||blocked[id])throw Error('유효하지 않은 참가 요청입니다.');
    const code=hostRoom();if(!code)throw Error('먼저 온라인 방을 만들어 주세요.');
    if(!item.admissionToken)throw Error('상대방이 사이트를 새로고침한 후 참가 요청을 다시 보내야 합니다.');
    if(now()-item.created>=600000)throw Error('참가 요청이 만료되었습니다. 다시 요청해 주세요.');
    acceptingJoins.add(id);render();
    try{
      await send(id,'invite',code,item.admissionToken);
      if(pending.get(id)===item)pending.delete(id);
      if(notices.get(id)===item)notices.delete(id);
      append(id,'system','참가 요청을 수락했습니다. 상대가 자동으로 연결됩니다.');
      render();renderNotices();if(!el('social-inbox').hidden)inbox();
    }finally{acceptingJoins.delete(id);render();}
  }
  async function run(action){
    const id=selected;if(!id)return;
    try{await action(id);}catch(err){status(/permission/i.test(String(err.code||err.message))?'요청을 보낼 수 없습니다. 상대의 차단·동의 및 Firebase 규칙을 확인하세요.':err.message||'전송 실패');}
  }
  function bind(){
    el('social-close').onclick=close;
    el('social-inbox-close').onclick=()=>{el('social-inbox').hidden=true;renderNotices();};
    el('social-notices').addEventListener('keydown',e=>e.stopPropagation());
    el('social-notices').addEventListener('keyup',e=>e.stopPropagation());
    for(const b of document.querySelectorAll('[data-social-inbox]'))b.onclick=inbox;
    for(const root of [el('social-dialog'),el('social-inbox')]){
      root.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();el('social-inbox').hidden=true;}});
      root.addEventListener('keyup',e=>e.stopPropagation());
      root.addEventListener('click',e=>{if(e.target===root){close();el('social-inbox').hidden=true;}});
    }
    el('social-request').onclick=()=>run(async id=>{await grant(id,true);await send(id,'request');append(id,'system','채팅 요청을 보냈습니다.');});
    el('social-room').onclick=()=>run(async id=>{
      const code=hostRoom();
      await send(id,code?'invite':'join',code);
      append(id,'system',code?'방 초대를 보냈습니다.':'방 참가 요청을 보냈습니다.');
    });
    el('social-block').onclick=()=>run(async id=>{
      if(blocked[id])await api.remove(api.ref(db,'socialBlocked/'+uid+'/'+id));
      else{await api.set(api.ref(db,'socialBlocked/'+uid+'/'+id),true);window.MP?.firebasePeer?.revokeInvitation?.(id);outgoingJoins.delete(id);await grant(id,false);pending.delete(id);threads.delete(id);notices.delete(id);renderNotices();}
      render();
    });
    el('social-form').onsubmit=e=>{
      e.preventDefault();const text=el('social-input').value.trim().slice(0,200);
      if(!text)return;
      void run(async id=>{if(!allowed[id]||!remoteAllowed)return;await send(id,'chat',text);append(id,'mine',text);if(selected===id)el('social-input').value='';});
    };
    el('social-accept').onclick=()=>run(async id=>{
      const item=pending.get(id);if(!item)return;
      if(item.type==='request'){await grant(id,true);await send(id,'accepted');append(id,'system','채팅 요청을 수락했습니다.');}
      else if(item.type==='join'){
        await acceptJoin(id,item);return;
      }else if(item.type==='invite'){
        acceptInvite(id,item);return;
      }
      pending.delete(id);render();
    });
    el('social-decline').onclick=()=>run(async id=>{
      const item=pending.get(id);if(item?.type==='request')await grant(id,false);
      await send(id,'declined','',item?.type==='join'?item.admissionToken:null);pending.delete(id);render();
    });
    const screenObserver=new MutationObserver(()=>{if(!menuVisible()){if(!el('social-dialog').hidden)close();if(!el('social-inbox').hidden)el('social-inbox').hidden=true;}else if(selected)render();renderNotices();});
    for(const id of ['entry-screen','waiting-lobby','crosshair-settings','cheat-modal','buy-shop-overlay','social-dialog','social-inbox']){
      const node=el(id);if(node)screenObserver.observe(node,{attributes:true,attributeFilter:['class','hidden']});
    }
  }
  function connect(session){
    if(initialized)return;
    initialized=true;({uid,api,db}=session);bind();
    api.onValue(api.ref(db,'.info/connected'),s=>{connected=s.val()===true;render();});
    // Load block and consent records before listening for messages.
    Promise.all([api.get(api.ref(db,'socialAllowed/'+uid)),api.get(api.ref(db,'socialBlocked/'+uid))]).then(([a,b])=>{
      allowed=a.val()||{};blocked=b.val()||{};
      api.onValue(api.ref(db,'socialAllowed/'+uid),s=>{allowed=s.val()||{};render();});
      api.onValue(api.ref(db,'socialBlocked/'+uid),s=>{blocked=s.val()||{};render();});
      api.onValue(api.ref(db,'socialInbox/'+uid),consume,error=>{mailReady=false;render();console.warn('Social inbox:',error.code||error.message);});
    }).catch(err=>{mailReady=false;render();console.warn('Social setup:',err.code||err.message);});
  }
  window.gameSocial={connect,open,isBlocked:id=>blocked[id]===true,updatePlayers(rows){online=new Map(rows.map(r=>[r.id,r]));if(selected)render();}};
})();