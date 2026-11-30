'use strict';
// Isolated local harness, no interaction with public rooms or players.
// The only remote traffic is Firebase signaling for a freshly created test room.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const mime={'.js':'application/javascript','.json':'application/json','.html':'text/html'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/network-harness'){
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><html><body><b id="host-transport-status"></b><script src="/config.js"></script><script src="/firebase-peer.js"></script></body></html>');
    return;
  }
  const file=path.resolve(root,'.'+url.pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
(async()=>{
  let browser,hostPage,guestPage;
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({headless:true,args:['--no-sandbox']});
    const url='http://127.0.0.1:'+server.address().port+'/network-harness';
    async function context(){
      const ctx=await browser.newContext();
      const page=await ctx.newPage();
      await page.goto(url);
      await page.evaluate(()=>{
        window.testChannels=[];
        const native=RTCPeerConnection.prototype.createDataChannel;
        RTCPeerConnection.prototype.createDataChannel=function(...args){
          const channel=native.apply(this,args);window.testChannels.push(channel);return channel;
        };
        window.testMessages=[];
        const mp=window.testMP={token:null,active:true,reconnecting:false,status(message){window.lastStatus=message;},
          receive(message){
            if(message.type==='joined'||message.type==='resumed'){
              this.token=message.token;this.myId=message.id;
            }
            if(message.room){this.room=message.room;window.testPeer.update(message.room);}
            if(message.type==='state'){this.lastState=message;return;}
            window.testMessages.push({type:message.type,started:message.started,seq:message.seq});
          },
          disconnect(){this.active=false;window.testPeer.close();}
        };
        window.testPeer=createFirebasePeer(mp);
        window.confirm=()=>true; // this is a private synthetic browser, not the game UI.
      });
      return page;
    }
    hostPage=await context();guestPage=await context();
    const code=String(require('node:crypto').randomInt(100)).padStart(2,'0');
    const request={type:'create',code,winRounds:5,name:'NetworkTestHost',mode:'normal',map:'ascent'};
    await hostPage.evaluate(req=>testPeer.open(req),request);
    await hostPage.waitForFunction(()=>testMP.token&&testMP.room?.players.length===1,{},{timeout:45000});
    const invite=await hostPage.locator('#host-transport-status').textContent().then(s=>s.match(/[a-f0-9]{32}$/)?.[0]);
    assert(invite,'Private invitation was not displayed');
    console.log('PASS host room creation and anonymous authentication');
    await guestPage.evaluate(async({req,invite})=>{window.prompt=()=>invite;await testPeer.open({...req,type:'join',name:'NetworkTestGuest'});},{req:request,invite});
    await guestPage.waitForFunction(()=>testMP.token&&testMP.room?.players.length===2,{},{timeout:50000});
    await hostPage.waitForFunction(()=>testMP.room?.players.length===2);
    console.log('PASS authenticated guest joined through WebRTC data channel');
    await guestPage.evaluate(()=>testPeer.send({type:'ping',seq:101}));
    await guestPage.waitForFunction(()=>testMessages.some(m=>m.type==='pong'&&m.seq===101));
    console.log('PASS direct channel round trip');
    await hostPage.evaluate(()=>testPeer.send({type:'start'}));
    await guestPage.waitForFunction(()=>testMP.room?.started===true&&testMP.lastState,{},{timeout:20000});
    await hostPage.waitForFunction(()=>testMP.room?.started===true&&testMP.lastState);
    const before=await guestPage.evaluate(()=>({id:testMP.myId,token:testMP.token,round:testMP.lastState.round}));
    await guestPage.evaluate(()=>testChannels.at(-1).close());
    await hostPage.waitForFunction(()=>testMP.room?.players.some(p=>p.name==='NetworkTestGuest'&&!p.online),{},{timeout:20000});
    assert(await hostPage.evaluate(()=>testMP.room.started),'host must keep session running during guest outage');
    await guestPage.waitForFunction(()=>testMessages.some(m=>m.type==='resumed'&&m.started===true),{},{timeout:110000});
    const after=await guestPage.evaluate(()=>({id:testMP.myId,token:testMP.token,round:testMP.lastState.round}));
    assert.equal(after.id,before.id,'same session identity');
    assert.equal(after.token,before.token,'same session token');
    assert(after.round>=before.round,'session state preserved');
    await guestPage.evaluate(()=>testPeer.send({type:'ping',seq:102}));
    await guestPage.waitForFunction(()=>testMessages.some(m=>m.type==='pong'&&m.seq===102));
    console.log('PASS temporary disconnect, preserved session, resumed P2P channel');
  }finally{
    if(guestPage)await guestPage.evaluate(()=>testPeer.close()).catch(()=>{});
    if(hostPage){await hostPage.evaluate(()=>testPeer.close()).catch(()=>{});await new Promise(r=>setTimeout(r,1500));}
    await browser?.close();server.close();
  }
})().catch(e=>{console.error('Network check failed:',e.name);process.exitCode=1;});
