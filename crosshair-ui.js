/* Crosshair editor and share-code import. */
(function () {
  'use strict';
  const KEY='ascent-crosshair-code-v1';
  const NICKNAME_KEY='ascent-player-nickname-v1';
  const normalizeNickname=value=>Array.from(String(value||'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim().replace(/ +/g,' ')).slice(0,16).join('');
  let nickname='';
  try{nickname=normalizeNickname(localStorage.getItem(NICKNAME_KEY));if(nickname==='눈작은올챙이')nickname='';}catch(_){}
  window.getGameNickname=()=>nickname;
  window.normalizeGameNickname=normalizeNickname;
  window.setGameNickname=value=>{
    const admin=window.gameBugReports?.isAdmin()===true;
    const next=admin?'눈작은올챙이':normalizeNickname(value);
    if(!next||(!admin&&next==='눈작은올챙이'))return nickname;
    nickname=next;
    if(!admin)try{localStorage.setItem(NICKNAME_KEY,nickname);}catch(_){}
    const input=document.getElementById('player-nickname');
    if(input&&input.value!==nickname)input.value=nickname;
    window.dispatchEvent(new CustomEvent('game-nickname-changed',{detail:nickname}));
    return nickname;
  };
  function saveNickname(input){
    // Publish a committed nickname, not every intermediate keystroke.
    window.setGameNickname(input.value);
  }
  let profile=null,lastErrorFrame=0,movementOffset=0;
  let editorSection='P';
  const editorFields=[];
  const controlStyle='bg-[#0b131d] border border-white/25 rounded px-2 py-1';
  const get=(id)=>document.getElementById(id);
  const isOpen=()=>!get('crosshair-settings').classList.contains('hidden');
  function renderAll() {
    if (!profile) return;
    CrosshairProfiles.render(get('crosshair'),profile,{ads:!!window.ascentScoped});
    CrosshairProfiles.render(get('crosshair-preview'),profile,{ads:editorSection==='A'});
    const dot=get('scope-crosshair-dot');
    if(dot){const scope=profile.sniper;dot.style.cssText='display:'+(scope.shown&&scope.size>0?'block':'none')+';background:'+scope.color+';opacity:'+scope.alpha+';width:'+scope.size+'px;height:'+scope.size+'px;border:0';}
  }
  function apply(code, message='조준점 코드 적용 완료 · 설정은 이 브라우저에 저장됩니다.') {
    const next=CrosshairProfiles.parse(code);
    profile=next;
    try {localStorage.setItem(KEY,next.code);} catch (_) {}
    get('crosshair-code').value=next.code;
    renderAll();
    editorFields.forEach(sync=>sync());
    const status=get('crosshair-status');
    status.textContent=message;
    status.style.color='#38e2c7';
  }
  function editFields(section, changes) {
    return CrosshairProfiles.updateCode(profile.code,section,changes);
  }
  function buildEditor() {
    const root=get('crosshair-details');
    const mode=document.createElement('select');
    mode.className=controlStyle;
    mode.append(new Option('기본 조준점','P'),new Option('조준 시 조준점','A'));
    const modeLabel=document.createElement('label');
    modeLabel.className='flex flex-wrap items-center justify-between gap-2';
    modeLabel.append('편집 대상',mode);
    root.append(modeLabel);
    mode.addEventListener('change',()=>{
      editorSection=mode.value;
      editorFields.forEach(sync=>sync());
      renderAll();
    });

    const same=document.createElement('input');
    same.type='checkbox';
    const sameLabel=document.createElement('label');
    sameLabel.className='flex items-center gap-2';
    sameLabel.append(same,'조준 시 기본 조준점 사용');
    root.append(sameLabel);
    same.addEventListener('change',()=>{
      let code=editFields('root',{p:same.checked?1:0});
      if(!same.checked&&!profile.ads)code=CrosshairProfiles.updateCode(code,'A',{c:8,u:profile.primary.color.slice(1)});
      apply(code,'조준점 설정 저장 완료');
    });
    editorFields.push(()=>{
      sameLabel.classList.toggle('hidden',editorSection!=='A');
      same.checked=profile.usePrimaryForAds;
    });

    function group(name, open=false) {
      const details=document.createElement('details');
      details.open=open;
      details.className='border border-white/20 rounded p-3';
      const heading=document.createElement('summary');
      heading.className='cursor-pointer font-bold';
      heading.textContent=name;
      const fields=document.createElement('div');
      fields.className='grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3';
      details.append(heading,fields);
      root.append(details);
      return fields;
    }
    function field(group,label,type,read,write,limits=[],available=()=>true) {
      const row=document.createElement('label');
      row.className='flex items-center justify-between gap-2 text-sm';
      const input=document.createElement('input');
      input.type=type;
      input.className=controlStyle;
      if(type==='number'){
        [input.min,input.max,input.step]=limits;
        input.inputMode='decimal';
        input.classList.add('w-20');
      }
      row.append(label,input);
      group.append(row);
      const sync=()=>{
        const primary=editorSection==='P'||profile.usePrimaryForAds;
        const settings=primary?profile.primary:(profile.ads||profile.primary);
        if(type==='checkbox')input.checked=read(settings);
        else input.value=read(settings);
        input.disabled=(editorSection==='A'&&primary)||!available(settings);
      };
      editorFields.push(sync);
      input.addEventListener(type==='color'?'input':'change',()=>{
        if(input.disabled){sync();return;}
        const value=type==='checkbox'?Number(input.checked):type==='number'?input.valueAsNumber:input.value;
        if(type==='number'&&(!Number.isFinite(value)||!input.checkValidity())){sync();return;}
        apply(editFields(editorSection,write(value)), '조준점 설정 저장 완료');
      });
    }

    const general=group('색상 · 윤곽선 · 가운데 점',true);
    field(general,'색상','color',p=>p.color,color=>({c:8,u:color.slice(1)}));
    field(general,'윤곽선','checkbox',p=>p.outline>0,value=>value?{h:1,o:1}:{h:0});
    field(general,'윤곽선 불투명도','number',p=>p.outline,value=>({o:value}),[0,1,.01]);
    field(general,'윤곽선 두께','number',p=>p.outlineThickness,value=>({t:value}),[0,6,1]);
    field(general,'가운데 점','checkbox',p=>p.dot,value=>({d:value}));
    field(general,'점 크기','number',p=>p.dotSize,value=>({z:value}),[1,16,1],p=>p.dot);
    field(general,'점 불투명도','number',p=>p.dotAlpha,value=>({a:value}),[0,1,.01],p=>p.dot);

    field(general,'연사 시 윗선 숨기기','checkbox',p=>p.fadeTop,value=>({f:value}));
    field(general,'발사 오차 간격 고정','checkbox',p=>p.overrideFiringOffset,value=>({m:value}));
    for(const [prefix,part,title] of [['0','inner','안쪽 선'],['1','outer','바깥쪽 선']]){
      const box=group(title,prefix==='0');
      const line=(label,type,setting,suffix,limits=[],available=()=>true)=>
        field(box,label,type,p=>p[part][setting],value=>({[prefix+suffix]:value}),limits,p=>available(p[part]));
      line('표시','checkbox','shown','b');
      line('가로 길이','number','length','l',[0,30,1]);
      line('가로·세로 길이 따로 설정','checkbox','independentAxis','g');
      line('세로 길이','number','verticalLength','v',[0,30,1],l=>l.independentAxis);
      line('두께','number','thickness','t',[0,12,1]);
      line('중심 간격','number','offset','o',[0,40,1]);
      line('불투명도','number','alpha','a',[0,1,.01]);
      line('이동 오차','checkbox','moveError','m');
      line('이동 오차 배율','number','moveMultiplier','s',[0,5,.01],l=>l.moveError);
      line('발사 오차','checkbox','fireError','f');
      line('발사 오차 배율','number','fireMultiplier','e',[0,5,.01],l=>l.fireError);
    }
  }
  window.openCrosshairSettings=function(event){
    if(event?.preventDefault)event.preventDefault();
    const dialog=get('crosshair-settings');
    if(!dialog)return;
    dialog.classList.remove('hidden');
    try { if(document.pointerLockElement) document.exitPointerLock(); }catch(_){}
    get('mouse-sensitivity').focus();
  };
  window.closeCrosshairSettings=function(event){
    if(event?.preventDefault)event.preventDefault();
    get('crosshair-settings')?.classList.add('hidden');
  };
  window.isCrosshairSettingsOpen=isOpen;
  window.setCrosshairScoped=function(isScoped){
    window.ascentScoped=!!isScoped;
    if(profile) CrosshairProfiles.render(get('crosshair'),profile,{ads:!!window.ascentScoped});
  };
  window.updateCrosshairErrors=function(errors,now=performance.now()){
    if(now-lastErrorFrame<16||!profile)return;
    const elapsed=Math.min(100,now-lastErrorFrame);
    lastErrorFrame=now;
    movementOffset+=(errors.movement-movementOffset)*(1-Math.exp(-elapsed/38));
    CrosshairProfiles.errorOffset(get('crosshair'),movementOffset,errors.firing,errors.fade);
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const nicknameInput=get('player-nickname');
    if(nicknameInput){nicknameInput.value=nickname;nicknameInput.addEventListener('change',()=>{saveNickname(nicknameInput);nicknameInput.value=nickname;});}
    buildEditor();
    get('crosshair-form').addEventListener('submit',e=>{
      e.preventDefault();
      try{apply(get('crosshair-code').value.trim());}
      catch(err){const status=get('crosshair-status');status.textContent=err.message;status.style.color='#ff8c8c';}
    });
    get('crosshair-reset').addEventListener('click',()=>apply(CrosshairProfiles.DEFAULT));
    get('crosshair-close').addEventListener('click',window.closeCrosshairSettings);
    get('crosshair-settings').addEventListener('pointerdown',e=>{
      if(e.target===e.currentTarget)window.closeCrosshairSettings();
    });
    try{apply(localStorage.getItem(KEY)||CrosshairProfiles.DEFAULT);}
    catch(_){apply(CrosshairProfiles.DEFAULT);}
  });
})();