// Korean match cues derived from the current match state.
window.MatchAnnouncer = (() => {
  const lines = {
    ready:'장비를 점검하세요. 곧 라운드가 시작됩니다.',
    combat:'준비가 끝났습니다. 라운드를 시작합니다.',
    deathmatch:'개인전 시작. 목표는 마흔 번의 처치입니다.',
    found:'경기가 확정됐습니다.',
    sixty:'남은 시간은 일 분입니다.',
    thirty:'남은 시간은 삼십 초입니다.',
    ten:'남은 시간은 십 초입니다.',
    fiveLeft:'목표까지 다섯 번 남았습니다.',
    tenLeft:'목표까지 열 번 남았습니다.',
    oneLeft:'한 번 더 처치하면 목표 달성입니다.',
    swap:'공격과 수비가 서로 바뀝니다.',
    half:'이번 라운드가 전반전의 마지막입니다.',
    point:'이번 라운드에서 경기 승부가 날 수 있습니다.',
    planted:'설치 완료. 이제 스파이크를 확인하세요.',
    defused:'스파이크 해체를 확인했습니다.',
    drop:'스파이크가 바닥에 떨어졌습니다.',
    dropA:'스파이크가 에이 구역 바닥에 있습니다.',
    dropB:'스파이크가 비 구역 바닥에 있습니다.',
    dropC:'스파이크가 시 구역 바닥에 있습니다.',
    dropAttack:'스파이크가 공격 팀 출발 지점에 있습니다.',
    dropDefense:'스파이크가 수비 팀 출발 지점에 있습니다.',
    dropMid:'스파이크가 중앙 구역에 있습니다.',
    carrierDown:'스파이크를 들고 있던 상대가 쓰러졌습니다.',
    planterDown:'스파이크를 설치한 상대가 쓰러졌습니다.',
    lastAlly:'우리 팀에 남은 인원은 한 명입니다.',
    lastEnemy:'상대 팀에 남은 인원은 한 명입니다.',
    attackWin:'이번 라운드는 공격 팀이 가져갑니다.',
    defenseWin:'이번 라운드는 수비 팀이 가져갑니다.',
    roundWin:'우리 팀이 라운드를 가져갑니다.',
    roundLoss:'상대 팀이 라운드를 가져갑니다.',
    matchWin:'경기 종료. 우리 팀이 이겼습니다.',
    matchLoss:'경기 종료. 상대 팀이 이겼습니다.',
    matchEnd:'경기를 마칩니다.',
    first:'이번 라운드의 첫 처치입니다.',
    triple:'한 라운드에 세 명을 처치했습니다.',
    quad:'한 라운드에 네 명을 처치했습니다.',
    five:'한 라운드에 다섯 명을 처치했습니다.',
    ace:'혼자서 상대 팀 전원을 처치했습니다.',
    teamAce:'팀원 모두가 처치를 기록했습니다.',
    flawless:'팀원 전원이 생존했습니다.',
    clutch:'홀로 남아 라운드를 이겼습니다.',
    agent:'이번 경기에 참가할 캐릭터를 선택하세요.',
    overtime:'승부가 나지 않아 연장전에 들어갑니다.',
    sudden:'다음 라운드에서 최종 승자를 결정합니다.',
    rush:'스파이크 돌격 모드를 시작합니다.',
    streak:'연속 처치를 이어가고 있습니다.'
  };

  function roundAwards(roster,side,casualties){
    const winners=roster.filter(p=>p.team===side);
    const opponents=roster.filter(p=>p.team!==side);
    if(!winners.length||!opponents.length)return [];
    const survivors=winners.filter(p=>p.alive&&!casualties.has(p.id));
    const kills=new Map();
    for(const opponent of opponents){
      const killer=casualties.get(opponent.id);
      if(killer!=null)kills.set(killer,(kills.get(killer)??0)+1);
    }
    const awards=[];
    if(winners.length>1&&survivors.length===1)awards.push('clutch');
    if(winners.some(p=>opponents.length>1&&kills.get(p.id)===opponents.length))awards.push('ace');
    if(winners.length>1&&winners.every(p=>kills.get(p.id)===1)&&winners.length===opponents.length)awards.push('teamAce');
    if(winners.length>1&&survivors.length===winners.length)awards.push('flawless');
    return awards;
  }

  const priorities={matchWin:4,matchLoss:4,matchEnd:4,roundWin:3,roundLoss:3,attackWin:3,defenseWin:3,defused:3,planted:3,planterDown:3,carrierDown:3,combat:2,lastAlly:2,lastEnemy:2};
  const preference='qkffhfksxm-match-announcer';
  function create(speech, Utterance, readPreference, writePreference) {
    let previous=null, current=null, enabled=readPreference()!=='off', preload;
    const findVoice=()=>speech?.getVoices().find(v=>/^ko(?:[-_]|$)/i.test(v.lang));
    function prepare(){
      preload??=new Promise(resolve=>{
        if(!speech||findVoice()||!speech.addEventListener){resolve(true);return;}
        const done=()=>{
          clearTimeout(timer);
          speech.removeEventListener('voiceschanged',check);
          resolve(true);
        };
        const check=()=>{if(findVoice())done();};
        const timer=setTimeout(done,800);
        speech.addEventListener('voiceschanged',check);
      });
      return preload;
    }
    function play(events, manual=false, onError) {
      const keys=events.filter(key=>Object.hasOwn(lines,key));
      if((!manual&&!enabled)||!speech||!Utterance||!keys.length)return false;
      const priority=Math.max(...keys.map(key=>priorities[key]||1));
      if(!manual&&current&&priority<current.priority)return false;
      if(current)speech.cancel();
      const cue=new Utterance(keys.map(key=>lines[key]).join(' '));
      const voice=findVoice();
      if(voice)cue.voice=voice;
      cue.lang='ko-KR';cue.rate=1.12;cue.volume=.72;
      current={cue,priority};
      cue.onend=()=>{if(current?.cue===cue)current=null;};
      cue.onerror=event=>{
        if(current?.cue!==cue)return;
        current=null;
        if(event.error!=='canceled'&&event.error!=='interrupted')onError?.();
      };
      speech.speak(cue);
      return true;
    }
    function stop(){
      if(current)speech?.cancel();
      current=null;
    }
    function watch(next) {
      const last=previous;
      previous=next;
      if(!next){
        if(last)stop();
        return [];
      }
      const events=[];
      const newRound=!last||next.round!==last.round||next.mode!==last.mode;
      const playing=next.phase==='combat'||next.phase==='planted';
      if(newRound&&next.mode==='deathmatch')events.push('deathmatch');
      else if(newRound&&next.phase==='buy'){
        if(last&&next.side!==last.side)events.push('swap');
        if(next.round===next.halfRound)events.push('half');
        if(next.mode==='normal'&&next.target>1&&next.allyScore===next.target-1&&next.enemyScore===next.target-1)
          events.push('sudden');
        else if(next.target>1&&Math.max(next.allyScore,next.enemyScore)===next.target-1)events.push('point');
        if(!events.length)events.push('ready');
      }else if(next.phase==='combat'&&last?.phase==='buy')events.push('combat');
      if(next.phase==='planted'&&last?.phase==='combat'&&!newRound)events.push('planted');
      if(!newRound&&playing&&last.phase===next.phase){
        const crossed=(threshold,before,after)=>before>threshold&&after<=threshold&&after>0;
        if(next.mode==='deathmatch'){
          const remaining=[1,5,10].find(n=>crossed(n,40-last.kills,40-next.kills));
          if(remaining)events.push({1:'oneLeft',5:'fiveLeft',10:'tenLeft'}[remaining]);
        }else{
          if(last.allies>1&&next.allies===1)events.push('lastAlly');
          if(last.enemies>1&&next.enemies===1)events.push('lastEnemy');
          if(next.drop&&next.dropKey!==last.dropKey&&next.phase==='combat')events.push(next.drop);
        }
        const threshold=[10,30,60].find(n=>crossed(n,last.timer,next.timer));
        if(threshold&&!events.length)events.push({10:'ten',30:'thirty',60:'sixty'}[threshold]);
      }
      if(!last&&next.online)events.unshift('found');
      play(events);
      return events;
    }
    return {
      watch, play, prepare, reset(){previous=null;stop();},
      get enabled(){return enabled;},
      setEnabled(value){enabled=value;writePreference(value?'on':'off');if(!value)stop();}
    };
  }

  function mount(doc, root) {
    const announcer=create(root.speechSynthesis,root.SpeechSynthesisUtterance,
      ()=>{try{return root.localStorage.getItem(preference);}catch{return null;}},
      value=>{try{root.localStorage.setItem(preference,value);}catch{}});
    const control=doc.getElementById('match-announcer-enabled');
    const list=doc.getElementById('match-announcer-cues');
    const button=doc.getElementById('match-announcer-preview');
    const status=doc.getElementById('match-announcer-status');
    control.checked=announcer.enabled;
    control.addEventListener('change',()=>announcer.setEnabled(control.checked));
    for(const [key,line] of Object.entries(lines)){
      const option=doc.createElement('option');
      option.value=key;option.textContent=line;list.append(option);
    }
    button.addEventListener('click',()=>{
      const unavailable='브라우저에서 한국어 음성을 재생할 수 없습니다.';
      const played=announcer.play([list.value],true,()=>{status.textContent=unavailable;});
      status.textContent=played?lines[list.value]:unavailable;
    });
    return announcer;
  }
  return {create,mount,roundAwards};
})();
