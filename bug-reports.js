/* Private bug reports; anonymous Firebase UID with server-validated administrator grant. */
(function(){
  'use strict';
  const ADMIN_NAME='눈작은올챙이', ADMIN_LIFETIME=12*60*60*1000;
  let session, connected=false, admin=null, adminWatch, reportWatch, expiryTimer;
  let priorName='', loginPending=false, lastSent=0, dialog, form, details, status, list, heading, logoutButton, currentMode='', previousFocus;
  const isAdmin=()=>!!admin;
  function loginError(error){const code=String(error?.code||error?.message||'');if(/permission[_ .-]?denied/i.test(code)){const step=error?.adminStage;return '관리자 인증 거부 · '+(step==='grant-write'?'권한 기록 쓰기 실패 (bugReportAdmins)':step==='grant-read'?'권한 기록 읽기 실패 (bugReportAdmins)':step==='connect'?'DB 연결 확인 실패':step==='auth'?'익명 인증 실패':'Firebase 권한 거부')+' · '+(window.GAME_FIREBASE_CONFIG?.projectId||'프로젝트 확인 필요');}if(/operation-not-allowed/i.test(code))return 'Firebase 익명 인증이 비활성화되어 있습니다.';if(/network|timeout|연결/i.test(code))return 'Firebase 연결 실패 · 인터넷 연결 후 다시 시도하세요.';return '관리자 인증 실패 · Firebase 인증 설정을 확인하세요.';}
  function waitConnected(api,db){return new Promise((resolve,reject)=>{let unsubscribe,settled=false;const timer=setTimeout(()=>finish(Error('Firebase 연결 시간 초과')),10000);function finish(error){if(settled)return;settled=true;clearTimeout(timer);unsubscribe?.();if(error)reject(error);else resolve();}try{unsubscribe=api.onValue(api.ref(db,'.info/connected'),s=>{if(s.val()===true)finish();},finish);if(settled)unsubscribe?.();}catch(e){finish(e);}});}
  // Punctuation is not valid in ordinary nicknames. Treat ! as a private login input.
  // The actual password is never embedded in this public client or stored as a nickname.
  const isCredential=value=>String(value||'').includes('!');
  function button(label,click){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=click;return b;}
  function say(value){if(status)status.textContent=value;}
  function updateButtons(){
    for(const b of document.querySelectorAll('[data-bug-report]')){b.disabled=!connected;b.textContent='버그 제보';}
    for(const b of document.querySelectorAll('[data-bug-admin]'))b.hidden=!admin;
    for(const b of document.querySelectorAll('[data-bug-admin-logout]'))b.hidden=!admin;
    const form=document.getElementById('developer-login-form');if(form)form.hidden=!!admin;
    document.dispatchEvent(new Event('game-admin-state-change'));
  }
  function clearReportList(){reportWatch?.();reportWatch=null;if(list)list.replaceChildren();}
  function close(){if(dialog?.open)dialog.close();clearReportList();currentMode='';}
  function clearAdmin(){
    const wasAdmin=!!admin;admin=null;adminWatch?.();adminWatch=null;clearTimeout(expiryTimer);
    clearReportList();if(currentMode==='admin')close();
    if(wasAdmin){window.setGameNickname?.(priorName&&priorName!==ADMIN_NAME?priorName:'플레이어');}
    updateButtons();
  }
  async function logout(){
    const active=admin;clearAdmin();
    if(active)try{await active.api.remove(active.api.ref(active.db,'bugReportAdmins/'+active.uid));}
    catch(error){console.warn('Admin grant removal:',error.code||error.message);}
  }
  async function login(password){
    if(loginPending)throw Error('인증 진행 중');
    if(!password||!isCredential(password))throw Error('관리자 인증 입력 오류');
    loginPending=true;
    let stage='auth';
    try{
      const {uid,api,db}=await getGameFirebaseSession();
      stage='connect';
      connect({uid,api,db});
      await waitConnected(api,db);
      stage='proof';
      const proof=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(password)))),b=>b.toString(16).padStart(2,'0')).join('');
      const profileRef=api.ref(db,'bugReportAdmins/'+uid);
      // Only Firebase rules know the configured verifier. Never trust the nickname alone.
      stage='grant-write';
      await api.set(profileRef,{name:ADMIN_NAME,proof,created:api.serverTimestamp()});
      stage='grant-read';
      const profile=(await api.get(profileRef)).val();
      if(profile?.name!==ADMIN_NAME||profile.proof!==proof||!Number.isFinite(profile.created))throw Error('관리자 권한 없음');
      if(!admin)priorName=window.getGameNickname?.()||'';
      adminWatch?.();clearTimeout(expiryTimer);admin={uid,api,db};
      window.setGameNickname?.(ADMIN_NAME);updateButtons();
      expiryTimer=setTimeout(()=>void logout(),ADMIN_LIFETIME);
      adminWatch=api.onValue(profileRef,s=>{const p=s.val();if(p?.name!==ADMIN_NAME||p.proof!==proof)clearAdmin();},()=>clearAdmin());
      return ADMIN_NAME;
    }catch(error){const wrapped=new Error('관리자 인증 실패');wrapped.code=error?.code||error?.message||'';wrapped.adminStage=stage;throw wrapped;}
    finally{loginPending=false;}
  }
  function setup(){
    const css=document.createElement('style');
    css.textContent='[data-bug-report],[data-bug-admin],[data-bug-admin-logout]{display:block;width:100%;min-height:34px;margin:5px 0;padding:7px;border:1px solid #547281;background:#172d39;color:#dff8fa;text-align:left;font-weight:700;cursor:pointer}[data-bug-report]:disabled{opacity:.5;cursor:not-allowed}[data-bug-admin]{color:#38e2c7}[data-bug-admin][hidden],[data-bug-admin-logout][hidden]{display:none}#bug-report-dialog{box-sizing:border-box;width:min(570px,calc(100vw - 24px));max-height:86dvh;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;margin:auto;padding:20px;background:#14232f;border:1px solid #527484;color:#eaf5f6;font:15px system-ui;border-radius:4px}#bug-report-dialog::backdrop{background:#080e17d9}#bug-report-dialog header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:15px}#bug-report-dialog h2{font-size:20px;font-weight:800}#bug-report-dialog button{border:1px solid #547281;padding:9px 12px;background:#223845;color:#eaf5f6;font-weight:700;cursor:pointer}#bug-report-dialog button[type=submit]{background:#38e2c7;color:#10232b}#bug-report-dialog button:disabled{opacity:.5}#bug-report-dialog textarea{display:block;box-sizing:border-box;width:100%;min-height:160px;padding:10px;margin:12px 0;background:#0b1520;color:#fff;border:1px solid #648090;resize:vertical;user-select:text;font-size:16px}#bug-report-dialog p{margin:10px 0;line-height:1.5}#bug-report-dialog small{color:#b8c8d0}#bug-report-list article{padding:12px 0;border-bottom:1px solid #38505f;overflow-wrap:anywhere}#bug-report-list article p{white-space:pre-wrap}#bug-report-dialog [hidden]{display:none!important}';
    document.head.append(css);
    dialog=document.createElement('dialog');dialog.id='bug-report-dialog';dialog.setAttribute('aria-labelledby','bug-report-heading');
    const header=document.createElement('header');heading=document.createElement('h2');heading.id='bug-report-heading';header.append(heading,button('닫기 ×',close));
    form=document.createElement('form');
    const prompt=document.createElement('p');prompt.textContent='버그가 발생한 상황과 상세한 내용을 제보해 주세요. 어떤 맵에서, 어떤 상황에서, 어떤 문제가 발생했는지 자세히 알려주세요.';
    details=document.createElement('textarea');details.required=true;details.maxLength=2000;details.setAttribute('aria-label','버그 상세 내용');details.placeholder='발생한 상황 / 재현 방법 / 예상 결과와 실제 결과';
    const privacy=document.createElement('small');privacy.textContent='실명, 연락처, 학교명, 비밀번호 등 개인정보는 작성하지 마세요.';
    const submit=document.createElement('button');submit.type='submit';submit.textContent='제보 보내기';
    form.append(prompt,details,privacy,document.createElement('br'),submit);
    status=document.createElement('p');status.setAttribute('role','status');
    list=document.createElement('section');list.id='bug-report-list';list.hidden=true;
    logoutButton=button('관리자 로그아웃',()=>void logout());logoutButton.hidden=true;
    dialog.append(header,form,status,list,logoutButton);document.body.append(dialog);
    dialog.addEventListener('close',()=>{clearReportList();currentMode='';previousFocus?.focus();});
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    for(const type of ['keydown','keyup','pointerdown','pointerup','click'])dialog.addEventListener(type,e=>e.stopPropagation());
    form.addEventListener('submit',async e=>{
      e.preventDefault();const text=details.value.trim();
      if(!text){say('상세 내용을 입력해 주세요.');return;}
      if(!connected||!session){say('Firebase 연결을 확인해 주세요.');return;}
      if(Date.now()-lastSent<3000){say('잠시 후 다시 제보해 주세요.');return;}
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        const {api,db,uid}=session;
        const nickname=window.getGameNickname?.()||'플레이어';
        await api.set(api.push(api.ref(db,'bugReports')),{reporterUid:uid,nickname,details:text,created:api.serverTimestamp()});
        lastSent=Date.now();details.value='';say('버그 제보가 접수되었습니다. 감사합니다!');
      }catch(error){say('제보 저장 실패. Firebase 연결 및 규칙을 확인해 주세요.');}
      finally{submit.disabled=false;}
    });
    for(const panel of document.querySelectorAll('[data-online-players]')){
      const report=button('버그 제보',()=>open('report'));report.dataset.bugReport='';report.disabled=true;
      const adminButton=button('버그 제보 열람',()=>open('admin'));adminButton.dataset.bugAdmin='';adminButton.hidden=true;
      const signout=button('관리자 로그아웃',()=>void logout());signout.dataset.bugAdminLogout='';signout.hidden=true;
      panel.querySelector('[data-online-list]')?.before(report,adminButton,signout);
    }
    const developerForm=document.getElementById('developer-login-form'),developerPassword=document.getElementById('developer-password'),developerNotice=document.getElementById('developer-login-status'),developerSubmit=document.getElementById('developer-login-submit');
    if(developerForm&&developerPassword&&developerNotice&&developerSubmit){
      developerForm.addEventListener('submit',async e=>{e.preventDefault();if(loginPending||developerSubmit.disabled)return;const password=developerPassword.value;developerPassword.value='';developerSubmit.disabled=true;developerNotice.textContent='Firebase 관리자 인증 중…';try{await login(password);developerNotice.textContent='개발자 로그인 완료 · 아래 AI 메뉴를 이용하세요.';}catch(error){developerNotice.textContent=loginError(error);}finally{developerSubmit.disabled=false;}});
      document.getElementById('developer-logout')?.addEventListener('click',()=>{void logout();developerNotice.textContent='개발자 로그아웃 완료';});
    }
    // Intercept before the existing nickname change handler sanitizes the credential.
    document.addEventListener('change',async e=>{
      const input=e.target;
      if(input?.id!=='player-nickname'||!isCredential(input.value))return;
      e.stopImmediatePropagation();
      const password=input.value;input.value=window.getGameNickname?.()||'';input.disabled=true;
      const notice=document.getElementById('crosshair-status');
      try{await login(password);input.value=ADMIN_NAME;if(notice)notice.textContent='관리자 인증 완료 · 버그 제보 열람 가능';}
      catch(error){if(notice)notice.textContent=loginError(error);}
      finally{input.disabled=false;input.value=window.getGameNickname?.()||'';}
    },true);
    const observer=new MutationObserver(()=>{if(dialog.open&&['entry-screen','waiting-lobby','asset-loading'].every(id=>{const n=document.getElementById(id);return !n||n.hidden||n.classList.contains('hidden')||getComputedStyle(n).display==='none';}))close();});
    for(const id of ['entry-screen','waiting-lobby','asset-loading']){const n=document.getElementById(id);if(n)observer.observe(n,{attributes:true,attributeFilter:['class','hidden','style']});}
    updateButtons();
  }
  function open(mode){
    if(!dialog||(mode==='admin'&&!admin))return;
    clearReportList();currentMode=mode;
    heading.textContent=mode==='admin'?'버그 제보 열람 · '+ADMIN_NAME:'버그 제보';
    form.hidden=mode==='admin';list.hidden=mode!=='admin';logoutButton.hidden=mode!=='admin';say('');
    if(!dialog.open){previousFocus=document.activeElement;dialog.showModal();}
    if(mode==='report'){details.focus();return;}
    say('제보 불러오는 중…');
    const {api,db}=admin;
    reportWatch=api.onValue(api.ref(db,'bugReports'),snap=>{
      if(currentMode!=='admin'||!admin)return;
      const entries=Object.entries(snap.val()||{}).sort((a,b)=>(b[1]?.created||0)-(a[1]?.created||0));
      say(entries.length?'총 '+entries.length+'건의 제보':'등록된 버그 제보가 없습니다.');
      list.replaceChildren(...entries.map(([,item])=>{
        const row=document.createElement('article'), title=document.createElement('strong'), when=document.createElement('small'), body=document.createElement('p');
        title.textContent=String(item.nickname||'플레이어');when.textContent=' · '+(Number.isFinite(item.created)?new Date(item.created).toLocaleString('ko-KR'):'시간 미상');body.textContent=String(item.details||'');
        row.append(title,when,body);return row;
      }));
    },()=>{clearReportList();say('제보 열람 권한이 없거나 Firebase 연결에 실패했습니다.');clearAdmin();});
  }
  function connect(value){if(session)return;session=value;value.api.onValue(value.api.ref(value.db,'.info/connected'),s=>{connected=s.val()===true;updateButtons();});}
  let cloudModule;
  async function cloudForAdmin(){
    const grant=admin;if(!grant||!connected)throw Error('Firebase 관리자 연결 필요');
    cloudModule??=import('./ai/ai-cloud-store.mjs').catch(e=>{cloudModule=null;throw e;});
    const {createModelCloud}=await cloudModule;
    if(admin!==grant)throw Error('관리자 권한 변경');
    return createModelCloud({api:grant.api,db:grant.db,authorized:()=>admin===grant&&connected});
  }
  window.gameBugReports={connect,isAdmin,isCredential,login,loginError,
    publishAIModel:async(kind,latest,best)=>{const cloud=await cloudForAdmin();return cloud.publish(kind,latest,best);},
    loadAIModel:async(kind,slot)=>{const cloud=await cloudForAdmin();return cloud.load(kind,slot);}
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
// Experimental local NPC learning controls (existing admin state only).
import('./ai/ai-admin-ui.mjs').catch(error=>console.warn('AI settings unavailable',error.message));
