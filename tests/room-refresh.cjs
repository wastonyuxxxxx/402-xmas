const {mockRoom}=require('./fixtures.cjs');
'use strict';
// Tests the exported Pages client in an isolated browser context. No writes to the live book.
const assert=require('node:assert/strict');
const path=require('node:path');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const host='https://pages.test';
const api='https://room.test';
async function verify(){
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 try {
 const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 phone.setDefaultTimeout(6200);
 const failures=[];
 phone.on('pageerror',e=>failures.push(e.message));
 let count=0, free;
 const slow=new Promise(done=>free=done);
 await phone.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===host){
     const name=u.pathname.slice('/preview/'.length)||'index.html';
     if(name==='index.html')return route.fulfill({body:mockRoom,contentType:'text/html'});
     const file=path.resolve(root,name);
     if(!file.startsWith(root+'/'))return route.abort();
     try{return await route.fulfill({path:file})}catch{return route.abort().catch(()=>{})}
   }
   if(u.origin!==api&& u.hostname!=='relay.test')return route.abort();
   const opts={headers:{'access-control-allow-origin':host,'access-control-allow-headers':'*'}};
   if(req.method()==='OPTIONS')return route.fulfill({...opts,status:204});
   const relay=u.origin!==api;
   const data=relay?req.postDataJSON():null;
   if(relay)assert.equal(data.room,'abc'.repeat(12));
   else{
     assert.equal(u.searchParams.get('room'),'demo');
     assert(!req.headers()['x-room-key']);
   }
   if(u.pathname.endsWith('portraits')||data?.pictures){
     await slow;
     const thumb='data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
     return route.fulfill({...opts,json:Object.fromEntries(Array.from({length:8},(_,i)=>['p'+(i+1),thumb]))});
   }
   count++;
   if(count===1)return route.abort('connectionfailed');
   if(mockRoom.includes('data-backup='))assert(relay);
   return route.fulfill({...opts,json:[{name:'测试',avatar:'p1',id:'01'}]});
 });
 await phone.goto(host+'/preview/');
 await phone.waitForFunction(()=>typeof earlyBook!=='undefined'&&earlyBook?.data.length===1);
 assert.equal(count,2);
 const button=phone.locator('#pickup'),ring=phone.locator('#ring');
 const tap=async s=>phone.locator(s).tap();
 assert.equal(await phone.getAttribute('#sound','aria-pressed'),'true');
 await phone.waitForFunction(()=>document.querySelector('#ring').currentTime>.1);
 for(let shot=0;shot<3;shot++){
   const values=await button.evaluate(async e=>{
     const bounds=new Set(), offsets=new Set(), xs=new Set();
     for(let n=0;n<11;n++){
       const b=e.getBoundingClientRect();
       bounds.add([b.x,b.y].join(','));
       const matrix=new DOMMatrix(getComputedStyle(e,'::before').transform);
       xs.add(matrix.m41);offsets.add(matrix.m42);
       await new Promise(r=>setTimeout(r,95));
     }
     return [bounds.size,xs.size,offsets.size];
   });
   assert.equal(values[0],1);assert.equal(values[1],1);assert(values[2]>1);
   await phone.touchscreen.tap(42,200);
 }
 await tap('#pickup');
 const paused=await ring.evaluate(e=>[e.paused,e.currentTime]);
 assert(paused[0]&&paused[1]>0);
 await phone.waitForTimeout(300);
 assert.equal(await ring.evaluate(e=>e.currentTime),paused[1]);
 await tap('#close-talk');await phone.waitForFunction(()=>!document.querySelector('#ring').paused);
 assert(await ring.evaluate(e=>e.currentTime)>=paused[1]);
 await tap('#pickup');await tap('#skip-lines');await tap('#pickup');
 await phone.locator('[data-id="01"]').waitFor();
 assert.equal(count,2);assert.equal((await phone.locator('#put-down').textContent()).trim(),'');
 assert.equal(await phone.locator('#put-down svg').count(),1);

 await tap('.row.add');await phone.fill('#nickname','松雪');await tap('#put-down');
 await phone.waitForTimeout(360);await tap('#pickup');
 await phone.locator('#nickname').waitFor();
 assert.equal(await phone.inputValue('#nickname'),'松雪');
 await tap('#action');await phone.locator('.retry-photos').waitFor();
 assert(await phone.locator('#upload-btn').isEnabled());free();
 await phone.locator('[data-avatar=p1]').waitFor();
 assert.deepEqual(failures,[]);
 console.log('默认播放、三视角固定锚点和上下浮动、对白暂停续播、首请求断开重试、头像慢加载、叉号退回并续填，均通过。');
 }finally{await browser.close()}
}
verify().catch(e=>{console.error(e);process.exitCode=1});
