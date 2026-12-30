const {mockRoom}=require('./fixtures.cjs');
// A returning guest may have an old bookmark from any part of the letter.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {webkit,chromium}=require('playwright');
const base='https://pages.test/402-xmas/';
const folder=path.join(__dirname,'..');
const html=mockRoom;
const doc=fs.readFileSync(path.join(folder,'dialogue.txt'));
const origin=new URL(base).origin;
const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'Content-Type, Authorization, X-Room-Key'};
async function test(browser){
 const p=await browser.newPage({viewport:{width:390,height:755},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
 const card={name:'松子',id:'01',avatar:'p1'},progress={phase:'ready',next:null,total:0,completed:0};
 const results=[],errors=[];
 p.setDefaultTimeout(11000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===origin&&req.method()==='GET'){
     if(req.url()===base)return route.fulfill({body:html,contentType:'text/html'});
     if(url.pathname.endsWith('/dialogue.txt'))return route.fulfill({body:doc,contentType:'text/plain'});
   }
   if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
   if(url.pathname!=='/api/cards')return route.abort();
   const op=req.method()==='POST'?req.postDataJSON().op:'list';
   if(!['list','claim','progress'].includes(op))throw Error('unexpected operation '+op);
   return route.fulfill({headers,json:op==='list'?[card]:op==='claim'?{...card,progress}:progress});
 });
 const tap=sel=>p.locator(sel).tap();
 const pick=kind=>tap('#scene[data-phase=intro] #pickup[data-target='+kind+']');
 async function round(stage,way){
   await p.goto(base,{waitUntil:'domcontentloaded',timeout:30000});
   await p.evaluate(stage=>{
     const key='xmas.notice.legacy.shared.01';
     if(stage)localStorage.setItem(key,JSON.stringify({stage,topic:'drink',heard:['pantry'],offset:73}));
     else localStorage.removeItem(key);
   },stage);
   await pick('mouse');await tap('#skip-lines');await pick('phone');
   await tap('[data-id="01"]');await tap('#action');await pick('mouse');
   await p.waitForSelector('#scene[data-phase=talk] #dialog:not(.typing)');
   const lead=await p.evaluate(()=>chapter);
   if(way==='skip')await tap('#skip-lines');
   else{
     const length=await p.evaluate(()=>script.length);
     if(way==='close'){
       await tap('#close-talk');
       await pick('mouse');
     }
     for(let i=1;i<length;i++)await tap('#dialog');
     await tap(way==='close'?'#close-talk':'#dialog');
   }
   await p.waitForSelector('#scene[data-phase=intro] #pickup');
   const arrow=await p.getAttribute('#pickup','data-target');
   let view='-',first=false;
   if(arrow==='phone'){
     await pick('phone');
     await p.waitForSelector('#scene[data-phase=game]');
     view=await p.getAttribute('#display','class');
     first=view==='sms'&&/^1\//.test(await p.innerText('#sms-pages'))&&(await p.innerText('.sms-copy')).includes('松子');
   }
   results.push([stage||'new',way,lead,arrow,view,first]);
 }
 for(const pair of [[null,'end'],['reading','skip'],['closed','end'],['closed','skip'],['read','skip'],[null,'close']])await round(...pair);
 console.log(browser.browserType().name(),JSON.stringify(results));
 assert.deepEqual(errors,[]);
 assert(results.every(([, ,lead,arrow,view,first])=>lead==='after'&&arrow==='phone'&&view==='sms'&&first));
}
(async()=>{
 for(const engine of process.argv.includes('--quick')?[chromium]:[webkit,chromium]){
  const b=await engine.launch(engine===chromium?{channel:'chrome'}:{});
  try{await test(b)}finally{await b.close()}
 }
})().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1});
