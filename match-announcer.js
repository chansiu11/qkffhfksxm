// Korean match cues derived from the current match state.
window.MatchAnnouncer = (() => {
  // Each recording supplies a cue key, a settings label, and a bundled MP3 path.
  const recordingPrefix = "audio/announcer/YTDown.com_YouTube_Media_gk91SHnxFrs_발로란트-한국어-나레이션-효과음-모음_001_1080p_";
  const recordings = [
    {key:"roundWin",label:"라운드 승리 음악",path:"audio/2026-12-04 19-56-31_[cut_7sec].mp3"},
    {key:"roundLoss",label:"라운드 패배 음악",path:"audio/2026-12-04 19-58-52_[cut_7sec].mp3"},
    {key:"matchWin",label:"대전 승리 음악",path:"audio/YTDown.com_YouTube_Media_gk91SHnxFrs_발로란트-한국어-나레이션-효과음-모음_001_1080p_[cut_9sec].mp3",fallbackPath:"audio/2026-12-04 19-56-31_[cut_7sec].mp3"},
    {key:"matchLoss",label:"대전 패배 음악",path:"audio/YTDown.com_YouTube_Media_gk91SHnxFrs_발로란트-한국어-나레이션-효과음-모음_001_1080p_[cut_10sec].mp3",fallbackPath:"audio/2026-12-04 19-58-52_[cut_7sec].mp3"},
    {key:"thirty",label:"30초 남음",path:"audio/YTDown.com_YouTube_Media_gk91SHnxFrs_발로란트-한국어-나레이션-효과음-모음_001_1080p_[cut_2sec] (9).mp3"},
    {key:"ten",label:"10초 남음",path:"audio/YTDown.com_YouTube_Media_gk91SHnxFrs_발로란트-한국어-나레이션-효과음-모음_001_1080p_[cut_2sec] (8).mp3"},
    {key:"sudden",label:"단판 승부전",path:recordingPrefix+"[cut_1sec].mp3"},
    {key:"flawless",label:"무결점",path:recordingPrefix+"[cut_1sec] (1).mp3"},
    {key:"teamAce",label:"팀 에이스",path:recordingPrefix+"[cut_1sec] (2).mp3"},
    {key:"ace",label:"에이스",path:recordingPrefix+"[cut_1sec] (3).mp3"},
    {key:"clutch",label:"클러치",path:recordingPrefix+"[cut_1sec] (4).mp3"},
    {key:"dropMid",label:"스파이크 중앙 드랍",path:recordingPrefix+"[cut_2sec] (1).mp3"},
    {key:"lastAlly",label:"아군이 한 명 남았습니다",path:recordingPrefix+"[cut_2sec] (2).mp3"},
    {key:"dropA",label:"스파이크 A 지점 드랍",path:recordingPrefix+"[cut_2sec] (3).mp3"},
    {key:"dropB",label:"스파이크 B 지점 드랍",path:recordingPrefix+"[cut_2sec] (4).mp3"},
    {key:"dropC",label:"스파이크 C 지점 드랍",path:recordingPrefix+"[cut_2sec] (5).mp3"},
    {key:"lastEnemy",label:"적군이 한 명 남았습니다",path:recordingPrefix+"[cut_2sec] (6).mp3"},
    {key:"half",label:"전반전 최종 라운드",path:recordingPrefix+"[cut_2sec] (7).mp3"},
    {key:"dropDefense",label:"스파이크 수비팀 시작 지점 드랍",path:recordingPrefix+"[cut_3sec] (1).mp3"},
    {key:"dropAttack",label:"스파이크 공격팀 시작 지점 드랍",path:recordingPrefix+"[cut_3sec].mp3"},
  ];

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

  const priorities={matchWin:4,matchLoss:4,matchEnd:4,thirty:3,ten:3,roundWin:3.5,roundLoss:3.5,attackWin:3,defenseWin:3,defused:3,planted:3,planterDown:3,carrierDown:3,combat:2,lastAlly:2,lastEnemy:2};
  function create({load,start}, clips=recordings) {
    const files=clips.filter(({path})=>/\.mp3$/i.test(path));
    const buffers=new Map();
    let previous=null, current=null;
    const firedTimeCues=new Set();
    function preloadJobs(){
      return files.map(({key,path,fallbackPath})=>async()=>{
        if(buffers.has(key))return true;
        let buffer=null;
        try{buffer=await load(path);}catch(error){console.warn("Audio preload:",path,error);}
        if(!buffer&&fallbackPath)buffer=await load(fallbackPath);
        if(buffer)buffers.set(key,buffer);
        return !!buffer;
      });
    }
    function loadedRecordings(){
      return files.filter(({key})=>buffers.has(key)).map(({key,label})=>[label,buffers.get(key)]);
    }
    function stop(){
      const queue=current;
      current=null;
      queue?.stop?.();
    }
    function play(events,onComplete,onMusicEnd) {
      const keys=events.filter(key=>buffers.has(key));
      if(!keys.length)return false;
      const priority=Math.max(...keys.map(key=>priorities[key]||1));
      if(current&&priority<current.priority)return false;
      stop();
      // Start the result music and the first award voice together, not after
      // the entire music clip. Additional voice announcements stay sequential.
      const music=keys.find(key=>['roundWin','roundLoss','matchWin','matchLoss'].includes(key));
      const voices=music?keys.filter(key=>key!==music):keys;
      if(voices.includes('ace')){voices.splice(voices.indexOf('ace'),1);voices.unshift('ace');}
      const tracks=music?[[music],voices].filter(track=>track.length):[keys];
      const stoppers=new Set();
      const queue={priority,stop:()=>{for(const cancel of stoppers){try{cancel();}catch{}}stoppers.clear();}};
      current=queue;
      let remaining=tracks.length,startedAny=false;
      for(const track of tracks){
        let index=0;
        const advance=()=>{
          if(current!==queue)return;
          while(index<track.length){
            let cancel;
            const ended=()=>{if(cancel)stoppers.delete(cancel);advance();};
            cancel=start(buffers.get(track[index++]),ended);
            if(cancel){startedAny=true;stoppers.add(cancel);return;}
          }
          if(track[0]===music&&track.length===1&&startedAny){
            onMusicEnd?.();
            if(current!==queue)return;
          }
          if(--remaining===0){current=null;if(startedAny)onComplete?.();}
        };
        advance();
      }
      return !!current;
    }
    function watch(next) {
      const last=previous;
      previous=next;
      if(!next){
        if(last)stop();
        firedTimeCues.clear();
        return [];
      }
      const events=[];
      const newRound=!last||next.round!==last.round||next.mode!==last.mode;
      const playing=next.phase==='combat'||next.phase==='planted';
      if(newRound)firedTimeCues.clear();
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
          if(next.side==='defense'&&next.drop&&next.dropKey!==last.dropKey&&next.phase==='combat')events.push(next.drop);
        }
        // Use the same whole-second display as the HUD; avoid replay on clock jitter.
        // The normal round clock is distinct from the post-plant countdown.
        if(next.phase==='combat'){
          const thresholds=[10,30].filter(n=>!firedTimeCues.has(n)&&
            Math.floor(last.timer)>n&&Math.floor(next.timer)<=n&&next.timer>0);
          for(const n of thresholds)firedTimeCues.add(n);
          if(thresholds.length)events.unshift(thresholds[0]===10?'ten':'thirty');
        }
      }
      if(!last&&next.online)events.unshift('found');
      play(events);
      return events;
    }
    return {watch, play, preloadJobs, loadedRecordings, duration:key=>buffers.get(key)?.duration||0, reset(){previous=null;firedTimeCues.clear();stop();}};
  }

  return {create,roundAwards};
})();
