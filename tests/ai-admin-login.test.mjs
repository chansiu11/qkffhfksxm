import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
const source=readFileSync(new URL('../bug-reports.js',import.meta.url),'utf8').split('// Experimental local NPC learning controls')[0];
function fixture({denied=false}={}){
 let profile=null,name='Tester',writes=0;
 const api={ref:(_,path)=>path,onValue:(path,cb)=>{cb({val:()=>path==='.info/connected'?true:profile});return ()=>{};},set:async(_,value)=>{writes++;if(denied)throw Object.assign(Error('permission denied'),{code:'PERMISSION_DENIED'});profile={...value,created:123};},get:async()=>({val:()=>profile}),serverTimestamp:()=>123};
 const document={readyState:'loading',addEventListener(){},querySelectorAll:()=>[],getElementById:()=>null,dispatchEvent(){}};
 const window={getGameNickname:()=>name,setGameNickname:n=>{name=n;}};
 runInNewContext(source,{window,document,getGameFirebaseSession:async()=>({uid:'test-user',api,db:{}}),crypto:webcrypto,TextEncoder,Uint8Array,Event:class{},setTimeout:()=>0,clearTimeout(){},console});
 return {window,writes:()=>writes,name:()=>name};
}
test('developer grant comes only after Firebase write and read confirmation',async()=>{const f=fixture();assert.equal(f.window.gameBugReports.isAdmin(),false);await f.window.gameBugReports.login('test!credential');assert.equal(f.window.gameBugReports.isAdmin(),true);assert.equal(f.name(),'눈작은올챙이');assert.equal(f.writes(),1);});
test('denied grant does not authorize the developer',async()=>{const f=fixture({denied:true});await assert.rejects(f.window.gameBugReports.login('test!credential'));assert.equal(f.window.gameBugReports.isAdmin(),false);assert.equal(f.name(),'Tester');assert.match(f.window.gameBugReports.loginError({code:'PERMISSION_DENIED'}),/인증 거부/);});
