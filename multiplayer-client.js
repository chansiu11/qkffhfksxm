/* Realtime bridge for the supplied Three.js game. No changes to map geometry or PC/mobile controls. */
(function () {
  'use strict';
  const characterNames=Object.freeze({jett:'제트',sage:'세이지',omen:'오멘',reyna:'레이나',chamber:'체임버',cypher:'사이퍼',kayo:'케이오',viper:'바이퍼',sova:'소바',raze:'레이즈'});
  const MP = {
    active: false, started: false, myId: null, socket: null, api: null,
    state: null, room: null, lastLife: null, lastRound: 0, lastSent: 0, lastSpike: null, spikePlanter:null,
    token: null, roomCode: null, retries: 0, reconnecting: false, reconnectTimer: null,
    disconnecting: false, pingSeq: 0, pingSent: new Map(), rtt: null, jitter: 0,
    lastPing: 0, connectRequest: null, reconnectStarted: 0,
    peers: new Map(),
    install(api) {
      this.api = api;
      this.hostTransport=window.createHostTransport?.(this);
      this.status('온라인 서버에 연결하지 않았습니다.');
      // Fast heartbeat and measured network RTT; never label a prediction as real ping.
      this.heartbeat = setInterval(() => {
        if (this.socket?.readyState !== WebSocket.OPEN&&!this.hostTransport?.directReady) return;
        const seq = ++this.pingSeq;
        this.pingSent.set(seq, performance.now());
        if (this.pingSent.size > 8) this.pingSent.delete(this.pingSent.keys().next().value);
        if(!this.send({type:'ping',seq}))this.pingSent.delete(seq);
        // Expire stale readings rather than keep displaying a previous connection's RTT.
        if(this.lastPingSample&&performance.now()-this.lastPingSample.at>10000){this.rtt=null;this.jitter=0;this.lastPingSample=null;this.rttSamples=[];}
      }, 2500);
      window.addEventListener('online', () => {
        if (this.reconnecting&&!this.firebasePeer) this.scheduleReconnect(100);
      });
    },
    status(message, error = false) {
      for (const id of ['online-status', 'online-lobby-status']) {
        const el = document.getElementById(id);
        if (el) { el.textContent = message; el.style.color = error ? '#ff7785' : '#38e2c7'; }
      }
      const net = document.getElementById('hud-network-stats');
      if (net && this.reconnecting) { net.textContent = '연결 복구 중...'; net.style.color = '#ffd166'; }
    },
    send(value) {return this.hostTransport?this.hostTransport.send(value):this.rawSend(value);},
    rawSend(value) {
      if (this.socket?.readyState === WebSocket.OPEN) {
        // Position packets are replaceable. Never overload a clogged connection.
        const kind=value.type==='host_input'||value.type==='host_output'?value.data?.type:value.type;
        if ((kind==='move'||kind==='state')&&this.socket.bufferedAmount>8192)return false;
        try { this.socket.send(JSON.stringify(value)); return true; } catch (_) { return false; }
      }
      return false;
    },
    disconnect(keepRoomRelay=false) {
      this.pendingBasicStart=null;
      window.MatchMapLoading?.hide();
      this.firebasePeer?.close(keepRoomRelay);
      this.firebasePeer=null;
      this.hostTransport?.reset();
      this.hostTransport=this.legacyHostTransport||this.hostTransport;
      this.api?.resetChat?.();
      this.disconnecting = true;
      clearTimeout(this.reconnectTimer); this.reconnectTimer = null;
      this.reconnecting = false;
      if (this.socket?.readyState === WebSocket.OPEN) this.send({type:'leave'});
      if (this.socket) {
        const ws = this.socket; this.socket = null;
        ws.onclose = null; try { ws.close(); } catch (_) {}
      }
      this.active = false; this.started = false; this.myId = null; this.room=null;
      this.pendingGeometry = null; this.preparedMapStart=null; this.failedGeometryRoom = null; this.meshGeometryReady = false;
      this.state = null; this.lastRound = 0; this.lastLife = null; this.lastSpike = null; this.spikePlanter=null;
      this.lastMoveKey = null;
      this.moveSequence=0;
      this.pendingMoves?.clear();
      this.lastMoveAck=0;
      this.token = null; this.roomCode = null; this.rtt = null;
      this.pingSent.clear(); this.rttSamples=[]; this.lastPingSample=null; this.jitter=0; this.retries = 0;
      this.removePeers();
      this.status('온라인 서버에 연결하지 않았습니다.');
    },
    connect(type, code, winRounds, consent=false, admissionToken=null) {
      if(!window.GAME_FIREBASE_CONFIG?.databaseURL){this.status('Firebase 연결 설정을 확인하세요.',true);return;}
      this.disconnect();
      this.disconnecting=false;
      this.active=true;
      this.legacyHostTransport=this.hostTransport;
      const peer=window.createFirebasePeer(this);
      this.hostTransport=this.firebasePeer=peer;
      peer.open({type,code,winRounds,consent,admissionToken,name:window.getGameNickname?.()||'',mode:document.getElementById('mode-choice')?.value,map:document.getElementById('map-choice')?.value}).catch(err=>{
        if(this.firebasePeer!==peer)return;
        this.disconnect();this.status(err.message,true);
      });
    },
    openSocket(request, recovering) {
      const url = String(window.GAME_SERVER_URL || '').replace(/\/$/, '');
      const wsURL = url.replace(/^http:/,'ws:').replace(/^https:/,'wss:') + '/ws';
      let ws;
      try { ws = new WebSocket(wsURL); }
      catch (err) { this.handleDisconnect('연결을 열 수 없습니다.'); return; }
      this.socket = ws;
      let opened = false;
      const timeout = setTimeout(() => {
        if (this.socket === ws && ws.readyState !== WebSocket.OPEN) ws.close();
      }, recovering ? 13000 : 55000);
      ws.onopen = () => {
        if(this.socket!==ws)return;
        opened = true;
        clearTimeout(timeout);
        this.lastSent = 0;
        this.lastMoveKey = null;
        // On reconnect, preserve the exact player identity, team and equipment.
        this.send(recovering ? {type:'resume',code:this.roomCode,token:this.token} : request);
        this.status(recovering ? '서버 연결 복구 확인 중...' : '연결 성공 · 방 정보 확인 중...');
      };
      ws.onmessage = ev => {
        let data;
        try { data = JSON.parse(ev.data); } catch (_) { return; }
        if (this.socket !== ws) return;
        this.receive(data);
      };
      ws.onerror = () => {
        if (!opened && !recovering) this.status('서버 응답이 없습니다. 다시 연결을 시도합니다...', true);
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        if (this.socket !== ws) return;
        this.socket = null;
        this.handleDisconnect('서버 연결이 일시적으로 끊겼습니다.');
      };
    },
    handleDisconnect(message) {
      if (this.disconnecting || !this.active) return;
      // Keep current scene, health and room instead of kicking a player to menu.
      if (this.token && this.roomCode) {
        if (!this.reconnecting) this.reconnectStarted = performance.now();
        this.reconnecting = true;
        this.status(message + ' 자동 재접속 중...', true);
        this.scheduleReconnect();
      } else {
        if(this.connectRequest && performance.now()<this.initialDeadline){
          this.status('서버 시작 대기 중 · 자동으로 다시 연결합니다.');
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer=setTimeout(()=>{if(this.active&&!this.disconnecting&&!this.socket)this.openSocket(this.connectRequest,false);},2000);
          return;
        }
        this.active = false;
        this.started = false;
        this.status(message + ' 방 참가를 다시 시도하세요.', true);
      }
    },
    scheduleReconnect(delay) {
      clearTimeout(this.reconnectTimer);
      if (!this.reconnecting || this.disconnecting) return;
      if (performance.now()-this.reconnectStarted > 120000&&!this.hostTransport?.directReady) {
        this.reconnecting = false; this.active = false;
        this.status('재접속 실패 · 방 정보를 확인해 주세요.', true);
        if (this.api.matchState.inMatch) this.api.openEntryScreen();
        return;
      }
      const retryDelay = delay ?? Math.min(6000, 800 * (1.65 ** Math.min(this.retries++,5)));
      this.reconnectTimer = setTimeout(() => {
        if (this.reconnecting && !this.disconnecting && this.socket?.readyState !== WebSocket.OPEN)
          this.openSocket({type:'resume',code:this.roomCode,token:this.token},true);
      }, retryDelay);
    },
    receive(data) {
      const a = this.api;
      switch (data.type) {
        case 'host_signal': this.hostTransport?.signal(data);break;
        case 'host_begin': this.hostTransport?.begin(data.room);break;
        case 'host_input': this.hostTransport?.relayInput(data);break;
        case 'host_output': this.hostTransport?.relayOutput(data);break;
        case 'host_complete':
          this.hostTransport?.fallback();
          if(this.started)this.receive({type:'match_end'});
          if(data.reason)this.status(data.reason,true);
          break;
        case 'host_peer_left': this.hostTransport?.left(data.id);break;
        case 'host_fallback':
          this.pendingGeometry=null;
          this.hostTransport?.fallback();this.started=false;this.lastRound=0;this.removePeers();
          this.status('Render 서버로 전환 · 경기 재시작',true);break;
        case 'hello': if (!this.reconnecting) this.myId = data.id; break;
        case 'pong': {
          const start = this.pingSent.get(data.seq);
          if (start !== undefined) {
            this.pingSent.delete(data.seq);
            const elapsed = performance.now()-start;
            if (elapsed > 0 && elapsed < 30000) {
              this.lastPingSample={rtt:Math.round(elapsed),worker:Number.isFinite(data.workerRttMs)&&data.workerRttMs>=0?data.workerRttMs:null,at:performance.now()};
              const samples=this.rttSamples??=[];
              samples.push(elapsed);
              if(samples.length>40)samples.shift();
              if (this.rtt == null) this.rtt = elapsed;
              else {
                this.jitter = this.jitter*0.8 + Math.abs(elapsed-this.rtt)*0.2;
                this.rtt = this.rtt*0.78 + elapsed*0.22;
              }
            }
          }
          break;
        }
        case 'resume_failed': {
          const reason = data.message || '기존 방이 초기화되었습니다.';
          this.disconnect();
          this.status(reason, true);
          if (a.matchState.inMatch) a.openEntryScreen();
          break;
        }
        case 'resumed': {
          a.selectMap?.(data.room.map);
          this.token = data.token; this.roomCode = data.room.code;
          this.reconnecting = false; this.retries = 0;
          clearTimeout(this.reconnectTimer);
          this.myId = data.id;
          const returnToMatch = !!data.started;
          if (returnToMatch && !data.room.mapGeometry && (!this.started || !a.matchState.inMatch)) {
            this.startWithoutGeometry(data.room);
          } else if (!returnToMatch) {
            this.pendingBasicStart=null;
            this.started=false;this.preparedMapStart=null;this.pendingGeometry=null;this.meshGeometryReady=false;this.failedGeometryRoom=null;
            window.MatchMapLoading?.hide();a.openWaitingLobby();
          }
          this.renderLobby(data.room);
          if(data.room.hostMode&&!this.hostTransport?.active)this.hostTransport?.begin(data.room);
          this.status('다시 연결되었습니다 · ROOM #' + data.room.code);
          break;
        }
        case 'buy_gate_correction':
          if(this.started && a.matchState.phase==='buy' && data.round===a.matchState.round &&
             Number.isFinite(data.x) && Number.isFinite(data.z)){
            // A delayed correction may only remove the blocked component.
            // Never rewind movement parallel to the barrier or away from it.
            for(const axis of ['x','z']){
              const attempted=data[axis==='x'?'attemptX':'attemptZ'];
              const corrected=data[axis];
              if(!Number.isFinite(attempted))continue;
              const delta=attempted-corrected;
              if(Math.abs(delta)>.001 && (a.player.pos[axis]-corrected)*delta>0){
                a.player.pos[axis]=corrected;
              }
            }
          }
          break;
        case 'error': window.MatchMapLoading?.hidePendingRequest(); this.status(data.message || '서버 요청 실패', true); break;
        case 'joined':
          a.selectMap?.(data.room.map);
          this.token = data.token || null;
          this.roomCode = data.room.code;
          this.myId = data.id;
          a.roomState.code = data.room.code;
          a.roomState.playerSide = data.team;
          a.roomState.isHost = data.room.host === data.id;
          a.roomState.allowCheats = false;
          a.syncCheatPermissionUI();
          a.openWaitingLobby();
          this.status('온라인 연결됨 · ROOM #' + data.room.code);
          this.renderLobby(data.room);
          break;
        case 'lobby':
          this.renderLobby(data.room);
          break;
        case 'map_prepare': {
          const pending={id:data.id,map:data.map,apply:null};
          this.preparedMapStart=pending;
          const picker=document.getElementById('room-character-select');if(picker)picker.disabled=true;
          this.failedGeometryRoom=null;
          window.MatchMapLoading?.show(data.map);
          this.status('3D 맵을 준비하는 중…');
          Promise.all([
            a.prepareOnlineAscentMesh(data.map,data.layout||null),
            this.prepareRoomModels()
          ]).then(([apply])=>{
            if(this.preparedMapStart!==pending||!this.active)return;
            pending.apply=apply;
            window.MatchMapLoading?.setDetail('내 기기 준비 완료 · 다른 참가자를 기다리는 중…');
            this.status('맵 준비 완료 · 다른 참가자를 기다리는 중');
            if(!this.send({type:'map_prepare_ready',id:pending.id}))throw Error('준비 완료 신호를 보내지 못했습니다.');
          }).catch(error=>{
            if(this.preparedMapStart!==pending)return;
            this.send({type:'map_prepare_failed',id:pending.id});
            this.preparedMapStart=null;
            window.MatchMapLoading?.hide();
            const picker=document.getElementById('room-character-select');if(picker)picker.disabled=!!this.room?.started;
            this.status('3D 맵 준비 실패 · '+error.message,true);
          });
          break;
        }
        case 'map_prepare_cancel':
          if(this.preparedMapStart?.id===data.id||!this.preparedMapStart){
            this.preparedMapStart=null;
            window.MatchMapLoading?.hide();
            const picker=document.getElementById('room-character-select');if(picker)picker.disabled=!!this.room?.started;
            this.status(data.message||'맵 로딩이 취소되었습니다.',true);
          }
          break;
        case 'started':
          if (data.mapGeometry || this.room?.mapGeometry) {
            const pending=this.preparedMapStart;
            if(pending?.apply&&data.mapGeometry?.split('-')[0]===pending.map&&!this.started){
              try{
                pending.apply();
                this.meshGeometryReady=true;
                this.preparedMapStart=null;
                this.started=true;
                a.launchAscentMatchImmediate();
                this.removePeers();
                a.bots.splice(0).forEach(b=>a.scene.remove(b.group));
                this.lastRound=0;
                this.status('3D 경기 진행 중');
              }catch(error){
                this.meshGeometryReady=false;this.started=false;this.preparedMapStart=null;
                window.MatchMapLoading?.hide();
                this.status('3D 맵 시작 실패 · '+error.message,true);
              }
            }
            break;
          }
          if (!this.started) {
            this.startWithoutGeometry();
          }
          break;
        case 'chat':
          a.appendChat(data.name, data.text, data.channel, this.room?.mode==='deathmatch' ? true : !!data.team && data.team !== a.roomState.playerSide);
          break;
        case 'round': break; // The next authoritative snapshot starts the new round once.
        case 'state': this.applyState(data); break;
        case 'purchase': this.applyPurchase(data); break;
        case 'refund_result': this.applyRefund(data); break;
        case 'drop_loadout': {
          for(const slot of ['primary','secondary']){
            const id=data.inventory?.[slot];
            if(a.player[slot]?.id!==id)a.player[slot]=id?a.cloneWeaponInstance(id):null;
          }
          const active=a.WEAPON_CATALOG[data.weapon];
          if(active){
            const held=a.player[active.slot];if(held){held.mag=data.mag;held.reserve=data.reserve;}
            a.player.activeSlot=active.slot;a.viewmodel.setWeapon(active.id);
          }
          a.player.reloading=false;a.player.pendingReloadWeapon=null;a.viewmodel.stopReload();
          a.updateHUD();break;
        }
        case 'inventory':
        case 'ammo_sync': {
          // Equip and combat snapshots must not accidentally finish a running
          // reload; the server sends a dedicated reload_done event for that.
          for (const slot of ['primary','secondary']) {
            const w=a.player[slot];
            if (w?.id === data.weapon) {w.mag=data.mag;w.reserve=data.reserve;}
          }
          a.updateHUD();
          break;
        }
        case 'reload_started': {
          const p = a.player;
          if (p.pendingReloadWeapon === data.weapon &&
              (data.requestId == null || p.reloadId === data.requestId)) {
            p.reloading = true;
            p.reloadServerConfirmed = true;
            if (!a.viewmodel.isReloading) a.viewmodel.beginReload();
          }
          a.updateHUD();
          break;
        }
        case 'reload_done': {
          for (const slot of ['primary','secondary']) {
            const w=a.player[slot];
            if (w?.id===data.weapon){w.mag=data.mag;w.reserve=data.reserve;}
          }
          // Ammo is authoritative; an earlier missing start packet must not
          // prevent a valid completion from unlocking the control.
          if (a.player.pendingReloadWeapon===data.weapon ||
              (a.getActiveWeapon()?.id === data.weapon && a.player.reloading)) {
            a.player.pendingReloadWeapon=null;
            a.player.reloading=false;
            a.player.reloadServerConfirmed=false;
            a.player.reloadId=(a.player.reloadId||0)+1;
            a.viewmodel.stopReload();
          }
          a.updateHUD();
          break;
        }
        case 'reload_cancelled': {
          const p = a.player;
          // A mismatched server equip response is itself a rejection of the
          // pending request. Clear it rather than freezing until watchdog.
          if (data.reason === 'switched' && data.weapon !== p.pendingReloadWeapon) break;
          if (p.reloading && (data.requestId == null || data.requestId === p.reloadId)) {
            p.pendingReloadWeapon = null;
            p.reloading = false;
            p.reloadServerConfirmed = false;
            p.reloadId = (p.reloadId || 0) + 1;
            a.viewmodel.stopReload();
          }
          a.updateHUD();
          break;
        }
        case 'knife_swing':
          if (data.shooter !== this.myId && this.started && a.matchState.inMatch) {
            const peer=this.peers.get(data.shooter);
            if(peer)peer.knifeAt=performance.now();
            const sample = data.mode === 'heavy' ? 'knife-heavy' : 'knife-light';
            a.gameSound('shot', data.x, data.z, false, data.y, sample);
          }
          break;
        case 'shot': {
          if ((data.shooter === this.myId && !data.altBucky) || !this.started || !this.api.matchState.inMatch) break;
          const xyz = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
          if (xyz(data.from) && xyz(data.to)) {
            const start = new THREE.Vector3(...data.from);
            if (data.shooter !== this.myId) a.gameSound?.('shot',start.x,start.z,false,start.y,data.weapon);
            const gun = a.WEAPON_CATALOG[data.weapon];
            const lines = Array.isArray(data.pellets) && data.pellets.length <= 16
              ? data.pellets.filter(xyz) : [data.to];
            // Render all shotgun pellets, but keep one WS event per trigger pull.
            const split = xyz(data.split) ? new THREE.Vector3(...data.split) : null;
            const localWeapon = data.shooter === this.myId ? data.weapon : undefined;
            const tracerStart = localWeapon ? a.currentMuzzlePosition(localWeapon) || start : start;
            const tracerDelay = split ? a.spawnBulletTracer(tracerStart, split, gun?.color) : 0;
            for (const coords of lines) {
              const end = new THREE.Vector3(...coords);
              a.spawnBulletTracer(split || tracerStart, end, gun?.color || 0xffd567, tracerDelay);
              a.markShotEndpoint(split||start,end);
            }
          }
          break;
        }
        case 'world_sound': if(data.source!==this.myId||!['step','land'].includes(data.kind))a.gameSound(data.kind,data.x,data.z,data.source===this.myId,data.y);break;
        case 'bullet_tag': if(a.player.alive) a.player.taggedAt=performance.now(); break;
        case 'hit': {
          a.showHitmarker(!!data.headshot);
          // No synthesized ding over the round notification audio.
          if(Array.isArray(data.effects))for(const effect of data.effects.slice(0,16)){
            if(Array.isArray(effect?.point)&&effect.point.length===3&&effect.point.every(Number.isFinite))
              a.spawnHitBurst?.(new THREE.Vector3(...effect.point),!!effect.head);
          }
          break;
        }
        case 'kill': {
          const players = this.state?.players || [];
          const killer = players.find(p => p.id === data.killer), victim = players.find(p => p.id === data.victim);
          const myKill = data.killer === this.myId;
          if(this.state?.mode==='normal'&&killer?.team===a.roomState.playerSide&&victim?.team!==killer.team){
            if(data.victim===this.spikePlanter)a.announceSpikeElimination('planterDown');
            else if(data.victim===this.state.carrier)a.announceSpikeElimination('carrierDown');
          }
          // Finish the visual update even if the final state packet is delayed.
          const peer=this.peers.get(data.victim);
          if(peer){peer.alive=false;peer.group.visible=false;}
          if(victim&&this.room?.mode!=='deathmatch'){
            const id=victim.inventory?.primary||victim.inventory?.secondary||victim.weapon;
            a.showGroundDisplay(data.victim,id,victim.x,victim.footY,victim.z,victim.team===a.roomState.playerSide?'ally':'enemy');
          }
          a.addKillFeed(myKill ? 'YOU' : (killer?.name || 'PLAYER'), victim?.name || 'PLAYER', (data.weapon || '').toUpperCase(), !!data.headshot, {killer:data.killer,victim:data.victim});
          break;
        }
        case 'spike_planted':
          this.spikePlanter=data.spike.planter??this.state?.carrier??this.spikePlanter;
          a.showRoundBanner('SITE ' + data.spike.site, '스파이크 설치 완료');
          break;
        case 'blast_start':
          a.syncBlastVisual?.(data.blast,data.serverAt);
          break;
        case 'round_end':
          a.spikeRoundResult(data.reason,data.blast);
          a.announceRoundResult(data.team,data.reason,data.blastVictims,data.matchWinner);
          if(data.matchWinner&&data.scores){
            // Display the authoritative final score in the same event as the music.
            this.receive({type:'match_end',team:data.matchWinner,scores:data.scores});
          }else{
            a.showRoundBanner(data.reason, data.team === a.roomState.playerSide ? '라운드 WON' : '라운드 LOST');
          }
          break;
        case 'match_end':
          if(a.matchState.phase==='post_match'||(!this.started&&!a.matchState.inMatch))break;
          const scores=data.scores||this.state?.scores;
          const mode=this.state?.mode||this.room?.mode;
          const target=this.state?.winRounds||this.room?.winRounds||Infinity;
          const scoreWinner=mode!=='deathmatch'&&Number.isFinite(scores?.attack)&&Number.isFinite(scores?.defense)&&scores.attack!==scores.defense&&(data.scores||Math.max(scores.attack,scores.defense)>=target)?(scores.attack>scores.defense?'attack':'defense'):null;
          const winner=data.team||data.winner||scoreWinner;
          if(mode!=='deathmatch'&&Number.isFinite(scores?.attack)&&Number.isFinite(scores?.defense)){
            const own=a.roomState.playerSide;
            a.matchState.allyScore=scores[own];
            a.matchState.enemyScore=scores[own==='attack'?'defense':'attack'];
          }
          const outcome=a.announceMatchResult(winner);
          a.resetChat();
          a.showRoundBanner('대전 종료',data.winner?'데스매치 1위 · '+data.winner:'경기 종료');
          this.started = false; this.lastRound = 0;
          this.preparedMapStart=null;this.pendingGeometry=null;this.meshGeometryReady=false;this.failedGeometryRoom=null;
          window.MatchMapLoading?.hide();
          a.enterPostMatch(outcome);
          break;
      }
    },
    renderLobby(room) {
      if (!room) return;
      if(room.started && !this.started) window.MatchMapLoading?.show(room.map);
      const mode=room.mode||'normal';
      const dm=mode==='deathmatch', duel=mode==='duel';
      this.api.selectMap?.(room.map);
      const mapSelect = document.getElementById('lobby-map-select');
      if (mapSelect) {
        document.getElementById('lobby-mode').value=mode;
        document.getElementById('lobby-mode-control').hidden=room.host!==this.myId||room.started;
        window.setModeMaps(mode,mapSelect,room.map);
        document.querySelectorAll('#buy-shop-overlay button[onclick*="buyItem"] > span:last-child').forEach(price=>{
          price.dataset.original??=price.textContent;
          price.textContent=(mode==='duel'||mode==='deathmatch')?'무료':price.dataset.original;
        });
        document.getElementById('lobby-map-control').hidden = room.host !== this.myId || room.started;
      }
      this.room = room;
      const modeName=document.querySelector(`#lobby-mode option[value="${mode}"]`)?.textContent || '일반전';
      document.getElementById('room-mode-label').textContent=modeName;
      document.getElementById('room-match-mode').textContent=modeName;
      document.getElementById('room-team-format').textContent=dm?'개인전 · 최대 10명':duel?'팀전 · 최대 4명':'5 VS 5';
      document.getElementById('room-team-controls').hidden=dm;
      document.getElementById('room-team-title').textContent=dm?'참가자':'팀 선택';
      document.getElementById('room-team-hint').hidden=dm;
      const teamCapacity=duel&&room.players.length<=4?2:5;
      const a = this.api;
      a.roomState.code = room.code;
      a.roomState.winRounds=room.winRounds;
      a.roomState.isHost = room.host === this.myId;
      const me = room.players.find(p => p.id === this.myId);
      if (me) {
        a.roomState.playerSide = me.team;
        if(me.character&&me.character!==a.player.character)void a.setFirstPersonCharacter?.(me.character);
      }
      const characterSelect=document.getElementById('room-character-select');
      const characterCurrent=document.getElementById('room-character-current');
      if(characterSelect){
        const taken=new Set(room.players.filter(p=>p.id!==this.myId).map(p=>p.character));
        const options=Object.entries(characterNames).map(([id,label])=>{
          const option=new Option(label+(taken.has(id)?' · 선택됨':''),id);
          option.disabled=taken.has(id);return option;
        });
        characterSelect.replaceChildren(new Option('랜덤 선택','random'),...options);
        characterSelect.value=me?.character||'random';
        characterSelect.disabled=!me||!!room.started||!!this.preparedMapStart;
        characterSelect.onchange=()=>{
          const choice=characterSelect.value;
          characterSelect.value=me?.character||'random';
          if(!this.send({type:'set_character',character:choice}))this.status('캐릭터 변경 전송 실패',true);
        };
      }
      if(characterCurrent)characterCurrent.textContent=me?.character?'내 캐릭터: '+(characterNames[me.character]||me.character):'자동 배정 중…';
      const codeEl = document.getElementById('lobby-code-display');
      if (codeEl) codeEl.textContent = room.code;
      const full=document.getElementById('lobby-full-code');
      if(full){full.hidden=true;full.value=room.code;}
      const board = document.getElementById('online-roster');
      if (board) {
        board.replaceChildren();
        board.classList.toggle('individual-roster',dm);
        for (const side of dm ? ['all'] : ['attack', 'defense']) {
          const col = document.createElement('div');
          col.className = 'room-roster-list ' + side;
          const people = dm ? room.players : room.players.filter(p => p.team === side);
          const slots = dm ? 10 : Math.max(teamCapacity,people.length);
          const heading = document.createElement('div');
          heading.className = 'room-roster-top';
          const title = document.createElement('strong');
          title.textContent = dm ? '개인전' : side === 'attack' ? '공격팀' : '수비팀';
          const count = document.createElement('span');
          count.textContent = `${people.length} / ${slots}`;
          heading.append(title, count);
          col.appendChild(heading);
          for (let i = 0; i < slots; i++) {
            const p = people[i];
            const row = document.createElement('div');
            row.className = 'room-slot' + (p ? '' : ' empty');
            const avatar = document.createElement('span');
            avatar.className = 'room-slot-icon';
            avatar.textContent = p ? String(i + 1).padStart(2, '0') : '+';
            const name = document.createElement('span');
            name.className = 'room-slot-name';
            name.textContent = p ? p.name+(p.character&&characterNames[p.character]?' · '+characterNames[p.character]:'') : '빈 자리';
            row.append(avatar, name);
            if (p && (p.id === this.myId || p.id === room.host)) {
              const badge = document.createElement('span');
              badge.className = 'room-slot-badge';
              badge.textContent = p.id === this.myId ? '나' : '방장';
              row.appendChild(badge);
            }
            col.appendChild(row);
          }
          board.appendChild(col);
        }
      }
      for (const [side, id] of [['attack', 'btn-team-attack'], ['defense', 'btn-team-defense']]) {
        const button = document.getElementById(id);
        if (!button) continue;
        const selected = a.roomState.playerSide === side;
        button.classList.toggle('is-selected', selected);
        button.textContent = selected ? '선택됨 ✓' : '팀 참가 ↗';
        button.disabled = selected || room.started || room.players.filter(p=>p.team===side).length>=teamCapacity;
      }
      const rounds = document.getElementById('room-win-target');
      if (rounds) rounds.textContent = room.mode==='deathmatch'?'40킬 또는 9분':`${room.winRounds || a.roomState.winRounds}선승`;
      const start = document.getElementById('online-start-btn');
      if (start) {
        const overLimit=room.mode==='duel'&&room.players.length>4;
        start.disabled = !a.roomState.isHost || !!room.started || overLimit;
        start.style.opacity = start.disabled ? '0.65' : '1';
        start.textContent = !a.roomState.isHost ? '방장의 시작을 기다리는 중' : overLimit ? '난투는 4명 이하만 가능합니다.' : '경기 시작하기  →';
      }
      this.hostTransport?.update(room);
      this.status(`온라인 ROOM #${room.code} · ${room.players.length}/${room.mode==='duel'?4:10}명`);
      a.updateHUD();
    },
    startWithoutGeometry(room=this.room) {
      if(this.pendingBasicStart)return;
      const pending={code:this.roomCode,state:null};
      this.pendingBasicStart=pending;
      window.MatchMapLoading?.show(room?.map);
      this.prepareRoomModels(room?.players||[]).catch(error=>{
        console.warn('Match model preparation:',error);
      }).then(()=>{
        if(this.pendingBasicStart!==pending)return;
        this.pendingBasicStart=null;
        if(!this.active||this.roomCode!==pending.code||this.api.matchState.inMatch)return;
        this.started=true;
        this.api.launchAscentMatchImmediate();
        this.removePeers();
        this.api.bots.splice(0).forEach(bot=>this.api.scene.remove(bot.group));
        this.lastRound=0;
        this.status('실시간 경기 진행 중');
        if(pending.state)this.applyState(pending.state);
      });
    },
    prepareRoomModels(playerList=this.room?.players||[]) {
      return this.api.prepareMatchModels(
        playerList.find(p=>p.id===this.myId)?.character,
        playerList.filter(p=>p.id!==this.myId).map(p=>p.character)
      );
    },
    stageGeometryState(state) {
      if (!['ascent-model-v1','haven-model-v1','pearl-model-v1','lotus-model-v1'].includes(state.mapGeometry)) {
        this.status('지원하지 않는 3D 맵 버전입니다. 새로고침한 뒤 다시 연결하세요.', true);
        return;
      }
      if (this.failedGeometryRoom === state.code) return;
      if (this.pendingGeometry?.code === state.code) {
        if (state.serverAt >= this.pendingGeometry.state.serverAt) this.pendingGeometry.state = state;
        return;
      }
      const pending = { code: state.code, state };
      this.pendingGeometry = pending;
      window.MatchMapLoading?.show(state.mapGeometry.split('-')[0]);
      this.status('3D 맵을 준비하는 중…');
      Promise.all([
        this.api.prepareOnlineAscentMesh(state.mapGeometry.split('-')[0],state.lotusLayout||state.pearlLayout||null),
        this.prepareRoomModels()
      ]).then(([apply]) => {
        if (this.pendingGeometry !== pending || this.roomCode !== pending.code || !this.active) return;
        apply();
        this.meshGeometryReady = true;
        this.pendingGeometry = null;
        if (!this.started || !this.api.matchState.inMatch) {
          this.started = true;
          this.api.launchAscentMatchImmediate();
          this.removePeers();
          this.api.bots.splice(0).forEach(bot => this.api.scene.remove(bot.group));
          this.lastRound = 0;
        }
        this.status('3D 경기 진행 중');
        this.applyState(pending.state);
      }).catch(error => {
        if (this.pendingGeometry !== pending) return;
        this.pendingGeometry = null;
        this.failedGeometryRoom = state.code;
        window.MatchMapLoading?.hide();
        this.status('3D 맵 준비 실패 · '+error.message, true);
        console.error(error);
      });
    },
    applyState(state) {
      // Ignore delayed final snapshots rather than reopening the loading screen.
      if(this.api.matchState.phase==='post_match'||(!this.started&&state.phase==='round_end'&&Math.max(state.scores?.attack??0,state.scores?.defense??0)>=(state.winRounds||this.room?.winRounds||Infinity)))return;
      if (state.mapGeometry && !this.meshGeometryReady) {
        this.stageGeometryState(state);
        return;
      }
      if (state.mapGeometry && !['ascent-model-v1','haven-model-v1','pearl-model-v1','lotus-model-v1'].includes(state.mapGeometry)) return;
      if (!state.mapGeometry && this.meshGeometryReady) {
        this.meshGeometryReady = false;
        this.api.disableAscentMesh();
      }
      if(this.pendingBasicStart?.code===state.code){
        const pending=this.pendingBasicStart;
        if(!pending.state||state.serverAt>=pending.state.serverAt)pending.state=state;
        return;
      }
      const previousState=this.state;
      if(this.hostTransport?.active&&this.lastRound&&previousState&&state.serverAt<=previousState.serverAt)return;
      if(this.lastRound===state.round&&previousState?.round===state.round&&state.serverAt<previousState.serverAt)return;
      if(state.round!==this.state?.round)this.spikePlanter=null;
      else if(state.spike&&!this.state?.spike)
        this.spikePlanter=state.spike.planter??this.state?.carrier??this.spikePlanter;
      if (this.state?.players?.some(q => q.id !== this.myId && q.spikeAction?.progress > 0) &&
          !state.players.some(q => q.id !== this.myId && q.spikeAction?.progress > 0)) {
        this.api?.stopSpikeClip('plant-world');
      }
      this.state = state;
      if (!this.started || !this.api.matchState.inMatch) return;
      const a = this.api;
      const me = state.players.find(p => p.id === this.myId);
      if (!me) return;
      const dm=state.mode==='deathmatch';
      const newRound = this.lastRound !== state.round;
      const latestAt=Number.isFinite(state.serverAt)?state.serverAt:Date.now();
      const previousAt=previousState?.serverAt;
      const canInterpolate=!newRound&&Number.isFinite(previousAt)&&latestAt>=previousAt;
      const from=canInterpolate?(this.renderedPeerAt??previousAt):latestAt;
      const duration=canInterpolate?Math.min(140,Math.max(32,latestAt-previousAt)):0;
      this.peerFrame={from,to:latestAt,duration,received:performance.now()};
      if(!canInterpolate)this.renderedPeerAt=latestAt;
      const respawned=dm&&this.lastLife!==me.life;
      a.roomState.playerSide = me.team;
      if (newRound) {
        this.lastSpike = false;
        a.startNewRound();
        a.bots.splice(0).forEach(b => a.scene.remove(b.group));
        this.peers.clear();
        this.lastRound=state.round;
      }
      if(newRound||respawned){
        this.pendingMoves?.clear();
        this.lastMoveAck=this.moveSequence??0;
        this.lastMoveKey=null;
        // Restore the server loadout before rendering or accepting input.
        const equipped = a.WEAPON_CATALOG[me.weapon];
        for (const slot of ['primary','secondary']) {
          const id = me.inventory ? me.inventory[slot] : (equipped?.slot === slot ? me.weapon : slot === 'secondary' ? 'classic' : null);
          a.player[slot] = id ? a.cloneWeaponInstance(id) : null;
        }
        a.player.activeSlot = equipped?.slot || 'secondary';
        a.viewmodel.setWeapon(a.getActiveWeapon().id);
      }
      a.syncLoot(state.drops||[]);
      a.matchState.phase = state.phase;
      a.matchState.round = state.round;
      a.matchState.timer = state.timer;
      a.matchState.allyScore = dm ? me.kills : state.scores[me.team];
      a.matchState.enemyScore = dm ? Math.max(0,...state.players.filter(p=>p.id!==me.id).map(p=>p.kills)) : state.scores[me.team === 'attack' ? 'defense' : 'attack'];
      a.matchState.spikePlanted = !!state.spike;
      if (state.spike) {
        a.matchState.spikePos.set(state.spike.x, state.spike.y, state.spike.z);
        a.spikeMesh.position.copy(a.matchState.spikePos);
        a.spikeMesh.visible = true;
      } else a.spikeMesh.visible = false;
      if(state.blast)a.syncBlastVisual?.(state.blast,state.serverAt);
      a.syncMapObjects?.(state.objects);
      if(state.lotusDoors)a.syncLotusDoors?.(state.lotusDoors,state.serverAt);
      a.barrierGroup.visible = state.phase === 'buy';
      const skip = document.getElementById('hud-skip-buy-btn');
      if (skip) skip.classList.toggle('hidden', !a.roomState.isHost || state.phase !== 'buy');
      const cheat = document.getElementById('hud-cheat-btn');
      if (cheat) cheat.classList.add('hidden');
      const badge = document.getElementById('hud-phase-badge');
      if (badge) badge.textContent = dm ? '데스매치 · B 키로 장비 선택' : state.phase === 'buy' ? '구매 단계 — B 키로 무기 구매' : state.phase === 'combat' ? '전투 단계 — 온라인' : state.phase === 'planted' ? '스파이크 설치 완료 — 온라인' : '라운드 종료';
      // Snapshot HP/armor may change before a hit event arrives. Flash only
      // for live damage (not the initial round reset or spectator transitions).
      if (a.matchState.inMatch && a.player.alive && me.alive && state.phase !== 'buy' &&
          (me.hp < a.player.hp || me.armor < a.player.armor)) a.flashDamage();
      // Use snapshot coordinates, not interpolated positions, for scene decorations.
      for(const rp of state.players){
        if(!rp.alive&&!dm){
          const equipped=a.WEAPON_CATALOG[rp.weapon];
          const id=rp.inventory?.primary||rp.inventory?.secondary||(equipped?.slot!=='knife'?rp.weapon:null);
          a.showGroundDisplay(rp.id,id,rp.x,rp.footY,rp.z,rp.team===me.team?'ally':'enemy');
        }
      }
      a.player.hp = me.hp;
      a.player.armor = me.armor;
      a.player.alive = me.alive;
      a.player.credits = me.credits;
      const gun = a.getActiveWeapon();
      if (gun.id === me.weapon) { gun.mag = me.mag; gun.reserve = me.reserve; }
      // The UI can be optimistic while waiting for a reload ack, but the
      // authoritative server completion always unlocks it eventually.
      if (me.reloading && me.reloadWeapon === gun.id) {
        a.player.reloading = true;
        a.player.pendingReloadWeapon = gun.id;
        a.player.reloadServerConfirmed = true;
        if (!a.viewmodel.isReloading) a.viewmodel.beginReload();
      } else if (a.player.pendingReloadWeapon) {
        // Recover even if reload_done was dropped: snapshots are server-truth.
        // Never prematurely unlock before the server has seen our request.
        const elapsed = performance.now() - (a.player.reloadRequestedAt || 0);
        if (a.player.reloadServerConfirmed || elapsed > 2200) {
          a.player.reloading = false;
          a.player.pendingReloadWeapon = null;
          a.player.reloadServerConfirmed = false;
          a.player.reloadId = (a.player.reloadId || 0) + 1;
          a.viewmodel.stopReload();
        }
      } else if (a.player.reloading && !me.reloading) {
        a.player.reloading = false;
        a.player.reloadServerConfirmed = false;
        a.viewmodel.stopReload();
      }
      // Honor server spawn on round start and server corrections for abnormal movement.
      if (newRound || respawned) {
        this.lastLife=me.life;
        a.player.pos.set(me.x, me.y, me.z);
        a.player.footY = me.footY;
        window.GameMovement?.reset(a.player);
        a.player.audioAirTime=0;a.player.audioJumped=false;a.player.audioPeak=me.footY;a.player.audioGrounded=true;
        a.player.yaw = me.yaw;
        a.player.lookPitch = me.pitch;
      } else if(me.alive) {
        this.applyMoveAcknowledgement(me);
      }
      const present = new Set();
      for (const rp of state.players) {
        if (rp.id === this.myId) continue;
        present.add(rp.id);
        let b = this.peers.get(rp.id);
        const isAlly = !dm && rp.team === me.team;
        if (!b) {
          const characterId=this.room?.players?.find(p=>p.id===rp.id)?.character||'kayo';
          const m = a.createTacticalBotMesh(isAlly,true,characterId);
          b = { id: rp.id, name: rp.name, team: isAlly ? 'ally' : 'enemy', alive: rp.alive, hp: rp.hp, armor: rp.armor,
            group: m.group, hitMeshes: m.hitMeshes, weapon: a.cloneWeaponInstance('classic'),
            footY: rp.footY, yaw: rp.yaw, pitch: rp.pitch, callout: 'ONLINE PLAYER', spotted: false };
          this.peers.set(rp.id, b);
          a.bots.push(b);
        }
        const team=isAlly?'ally':'enemy';
        if(b.team!==team){
          b.team=team;
          a.setEnemyOutline(b,!isAlly);
        }
        b.name = rp.name; b.alive = rp.alive; b.hp = rp.hp; b.armor = rp.armor;
        b.footY = rp.footY; b.yaw = rp.yaw; b.pitch = rp.pitch;
        const weaponId = rp.weapon in a.WEAPON_CATALOG ? rp.weapon : 'classic';
        if (!b.weapon || b.weapon.id !== weaponId) b.weapon = a.cloneWeaponInstance(weaponId);
        const plantAction=rp.spikeAction?.mode==='plant' ? rp.spikeAction.progress : 0;
        b.plantProgress=plantAction;
        const displayId=plantAction>=.25?'spikeOpen':rp.spikeSelected||plantAction>0?'spikeFolded':weaponId;
        if(b.displayWeapon!==displayId){
          b.displayWeapon=displayId;
          if(!b.hold){
            b.hold=new THREE.Group();
            b.group.add(b.hold);
          }
          b.hold.clear();
          a.viewmodel.remoteModel(displayId).then(model=>{
            if(!model||b.displayWeapon!==displayId||this.peers.get(b.id)!==b)return;
            const pistol=b.weapon.slot==='secondary';
            if(displayId.startsWith('spike'))model.scale.multiplyScalar(.44);
            else if(displayId==='knife')model.scale.multiplyScalar(.86);
            model.position.z=pistol?-.09:-.21;
            b.hold.add(model);
          }).catch(()=>{});
        }
        b.peerAim=!!rp.aiming && !!b.weapon.canScope && !rp.reloading;
        b.spotted = state.phase !== 'buy' && (isAlly || Math.hypot(rp.x - a.player.pos.x, rp.z - a.player.pos.z) < 20);
        const usePrevious=canInterpolate&&b.targetPosition&&b.life===rp.life;
        b.previousPosition??=new THREE.Vector3();
        b.targetPosition??=new THREE.Vector3();
        if(usePrevious)b.previousPosition.copy(b.group.position);
        b.previousYaw=b.group.rotation.y;
        b.previousCrouched=b.crouched;
        b.targetPosition.set(rp.x,rp.footY,rp.z);
        b.targetYaw=rp.yaw;
        b.targetCrouched=CharacterHitboxes.isCrouched(rp);
        if(!usePrevious){
          b.previousPosition.copy(b.targetPosition);
          b.previousYaw=b.group.rotation.y;
          b.previousCrouched=b.crouched;
          b.group.position.copy(b.targetPosition);
          b.group.rotation.y=b.targetYaw;
          b.group.userData.hitGroup.scale.y=b.targetCrouched?CharacterHitboxes.crouchScale:1;
        }
        b.life=rp.life;
        b.group.visible = rp.alive && state.phase !== 'buy';
      }
      for (const [id,b] of this.peers) {
        if (!present.has(id)) { a.scene.remove(b.group); this.peers.delete(id); const ix = a.bots.indexOf(b); if (ix>=0) a.bots.splice(ix,1); }
      }
      a.updateHUD();
    },
    removePeers() {
      if (!this.api) return;
      for (const b of this.peers.values()) {
        this.api.scene.remove(b.group);
        const idx = this.api.bots.indexOf(b); if(idx>=0)this.api.bots.splice(idx,1);
      }
      this.peers.clear();
    },
    fire(knifeMode = 'light') {
      const a=this.api,p=a.player;
      if (!this.started || !p.alive || p.reloading || !['buy','combat','planted'].includes(this.state?.phase??a.matchState.phase)) return;
      const w=a.getActiveWeapon();
      const now=performance.now()/1000;
      if(now-p.lastShotTime>.5)p.bulldogCount=0;
      const alt = knifeMode === 'alt' && (w.id === 'classic' || w.id === 'bucky');
      const rate = alt && w.id === 'classic' ? .45 : w.slot === 'knife' ? MeleeRules.MODES[MeleeRules.modeFor(knifeMode)].cooldown : (p.isScoped && w.id==='bulldog' ? (((p.bulldogCount||0)%3===2)?.325:.075) : ShootingSpread.fireInterval(w,p.isScoped,w._spreadState,now*1000));
      if(now<p.equipUntil || now-p.lastShotTime < (p.lastInterval??rate)) return;
      if(w.slot !== 'knife' && w.mag<=0){window.triggerReload?.();return;}
      const pelletRotation=Math.random()*Math.PI*2;
      const nowMs=performance.now();
      const burstState=w._spreadState||(w._spreadState={});
      const burst=ShootingSpread.burstIndex(burstState,w,nowMs);
      const seed=(Math.random()*4294967296)>>>0;
      const locomotion=ShootingSpread.motion(p);
      const shotParams={recoilState:burstState,shotTime:nowMs,alt,ammo:w.mag,yaw:p.yaw,pitch:p.pitch,...locomotion,shotIndex:burst,seed,scatter:pelletRotation};
      const spreadResult=w.slot==='knife'?null:ShootingSpread.directions(w,shotParams,ShotgunPellets);
      // Use the shared timestamp of the pose displayed for all remote players.
      const seenAt=Math.round(this.renderedPeerAt??this.state?.serverAt??Date.now());
      const from=[p.pos.x,p.pos.y,p.pos.z];
      // Update the authoritative firing origin before the fire request. WebSocket
      // preserves message ordering; this avoids shooting from stale positions.
      this.sendMove({type:'move',x:p.pos.x,y:p.pos.y,z:p.pos.z,footY:p.footY,
        yaw:p.yaw,pitch:p.lookPitch??p.pitch,aiming:!!p.adsRequested});
      if(!this.send({type:'shoot',yaw:p.yaw,pitch:p.pitch,scatter:pelletRotation,
        burst,seed,speed:Math.min(8.5,locomotion.speed),airborne:locomotion.airborne,
        crouched:locomotion.crouched,ads:locomotion.ads,
        alt,mode:w.slot === 'knife' ? MeleeRules.modeFor(knifeMode) : undefined,
        seenAt,seenFrame:seenAt,from}))return;
      p.lastShotTime=now;
      p.bulldogCount=p.isScoped&&w.id==='bulldog'?((p.bulldogCount||0)+1)%3:0;p.lastInterval=rate;
      a.afterScopedShot?.(w);
      if(w.slot!=='knife'){
        ShootingSpread.confirmShot(burstState,w,nowMs,burst);
        a.recordCameraVisual?.(w,spreadResult,nowMs);
      }
      if(w.slot!=='knife')w.mag -= alt && w.id === 'classic' ? Math.min(3,w.mag) : 1;
      a.viewmodel.fire(knifeMode, 1000 * p.lastInterval);
      a.recordWeaponEffects?.(w,alt,shotParams.ammo);
      window.markCrosshairFiring?.();
      if(w.slot==='knife') {
        a.sfx.playKnifeSlash(knifeMode);
      } else {
        a.sfx.playGunshot(w.id==='operator'?92:165,0.11,w.id);
        a.muzzleFlashMesh.material.opacity=1;
        setTimeout(()=>{a.muzzleFlashMesh.material.opacity=0;},45);
        a.gunGroup.position.z=-0.32;
        if (!spreadResult.splitDistance) a.drawLocalShot(w,pelletRotation,spreadResult);
      }
      a.updateHUD();
    },
    buy(id) { this.send({type:'buy',item:id}); },
    refund(slot) { this.send({type:'refund',slot}); },
    applyRefund(data) {
      const a=this.api,p=a.player,slot=data.slot;
      if(slot!=='primary'&&slot!=='secondary')return;
      const id=data.inventory?.[slot];
      p[slot]=id?a.cloneWeaponInstance(id):null;
      const current=a.WEAPON_CATALOG[data.weapon];
      p.activeSlot=current?.slot||'secondary';
      const item=a.getActiveWeapon();item.mag=data.mag;item.reserve=data.reserve;
      p.credits=data.credits;a.updateHUD();
      const fb=document.getElementById('shop-feedback');if(fb)fb.textContent='환불 완료';
    },
    applyPurchase(data) {
      const a=this.api,p=a.player,id=data.item;
      if (id !== 'light_shield' && id !== 'heavy_shield') {
        const item=a.WEAPON_CATALOG[id];
        if (item) {
          p[item.slot]=a.cloneWeaponInstance(id);
          a.switchWeaponSlot(item.slot);
        }
      }
      p.credits=data.credits;p.armor=data.armor;
      a.updateHUD();
      const fb=document.getElementById('shop-feedback');if(fb)fb.textContent='서버: 구매 완료';
    },
    sendMove(move) {
      const sequence=(this.moveSequence??0)+1;
      if(!this.send({...move,moveSeq:sequence}))return false;
      this.moveSequence=sequence;
      const pending=this.pendingMoves??=new Map();
      pending.set(sequence,{x:move.x,z:move.z});
      if(pending.size>48)pending.delete(pending.keys().next().value);
      return true;
    },
    applyMoveAcknowledgement(me) {
      const seq=me.moveAck, pending=this.pendingMoves;
      if(!Number.isSafeInteger(seq)||seq<=(this.lastMoveAck??0)||!pending)return;
      this.lastMoveAck=seq;
      const sent=pending.get(seq);
      for(const key of pending.keys()){
        if(key>seq)break;
        pending.delete(key);
      }
      if(!sent)return;
      const dx=me.x-sent.x,dz=me.z-sent.z;
      if(Math.hypot(dx,dz)<.45)return;
      const pos=this.api.player.pos;
      pos.x+=dx;pos.z+=dz;
      // A new prediction starts from the corrected position. Ignore older queued replies.
      pending.clear();
      this.lastMoveKey=null;
    },
    tick(dt) {
      const frame=this.peerFrame;
      const span=frame?frame.to-frame.from:0;
      const elapsed=frame?Math.max(0,performance.now()-frame.received):0;
      const progress=frame?.duration?Math.min(1,elapsed/frame.duration):1;
      const at=frame?frame.from+span*progress:0;
      if(frame)this.renderedPeerAt=at;
      for (const b of this.peers.values()) {
        if (!b.targetPosition) continue;
        const alpha=Math.min(1,(dt||0.016)*13);
        b.group.position.copy(b.previousPosition).lerp(b.targetPosition,progress);
        b.group.rotation.y=progress<.5?b.previousYaw:b.targetYaw;
        b.crouched=progress<.5?b.previousCrouched:b.targetCrouched;
        b.group.userData.hitGroup.scale.y=b.crouched?CharacterHitboxes.crouchScale:1;
        if(b.hold&&b.group.visible){
          const t=b.aimBlend=(b.aimBlend||0)+((b.peerAim?1:0)-(b.aimBlend||0))*alpha;
          b.hold.position.set(.23-.19*t,1.01+.32*t,-.34-.07*t);
          b.hold.rotation.x=(b.pitch||0)-.13*(1-t);
          if(b.plantProgress>0){
            const p=b.plantProgress;
            b.hold.position.x-=.15*Math.min(1,p*4);
            b.hold.position.y-=.57*p*p;
            b.hold.position.z-=.15*Math.min(1,p*4);
            b.hold.rotation.x+=.35*Math.sin(Math.PI*p);
          }
        }
      }
      if (!this.active || !this.started || !this.api?.matchState.inMatch) return;
      const now=performance.now();
      const p=this.api.player;
      const held=!!this.api.getSpikeHeld();
      if(held!==this.lastSpike) {
        if (this.send({type:'spike',held})) this.lastSpike=held;
      }
      const interval=this.hostTransport?.directReady?33:
        this.socket?.bufferedAmount>4096?130:(this.rtt!=null&&this.rtt>140?80:65);
      if(now-this.lastSent < interval)return;
      // Do not flood the room with identical stationary/aim-still packets.
      // A periodic 600ms refresh keeps server presence and hold state alive.
      const q=n=>Math.round(n*1000)/1000;
      const move={type:'move',periodic:true,aiming:!!p.adsRequested,running:!!p.running,audioRunning:!!p.audioRunning,audioGrounded:!!p.audioGrounded,landSeq:p.audioLandingSeq||0,x:q(p.pos.x),y:q(p.pos.y),z:q(p.pos.z),
        footY:q(p.footY),yaw:q(p.yaw),pitch:q(p.lookPitch??p.pitch)};
      const key=`${move.aiming}|${move.x}|${move.y}|${move.z}|${move.footY}|${move.yaw}|${move.pitch}|${move.audioRunning}|${move.audioGrounded}|${move.landSeq}`;
      if (key !== this.lastMoveKey || now-this.lastSent >= 600) {
        if (this.sendMove(move)) {this.lastMoveKey=key; this.lastSent=now;}
      }
      const el=document.getElementById('hud-context-prompt');
      const box=document.getElementById('spike-action-box');
      const bar=document.getElementById('spike-action-bar');
      const pct=document.getElementById('spike-action-pct');
      const label=document.getElementById('spike-action-label');
      if (el && box && this.state) {
        const s=this.state, side=this.api.roomState.playerSide;
        const site=this.api.gameSpikeSiteAt(p.pos.x,p.pos.z,p.footY);
        const plant=p.alive&&s.phase==='combat'&&side==='attack'&&!!site;
        const defuse=p.alive&&s.phase==='planted'&&side==='defense'&&s.spike&&
          Math.abs(p.footY-s.spike.y)<1.25&&Math.hypot(p.pos.x-s.spike.x,p.pos.z-s.spike.z)<=2;
        const action=this.state.players.find(q=>q.id===this.myId)?.spikeAction;
        const eligible=plant||defuse;
        el.classList.toggle('hidden',!eligible);
        if(eligible)el.textContent=plant?`[4/F] 길게 눌러 ${site} 사이트에 설치 (4초)`:'[4] 길게 눌러 해체 (7초)';
        const moving=eligible&&held&&action&&action.progress>0;
        box.classList.toggle('hidden',!moving);
        if(moving){
          const progress=Math.min(100,Math.max(0,Math.round(action.progress*100)));
          bar.style.width=progress+'%';pct.textContent=progress+'%';
          label.textContent=plant?'스파이크 설치 중…':'스파이크 해체 중…';
        }
      }
    }
  };
  window.MP = MP;
})();