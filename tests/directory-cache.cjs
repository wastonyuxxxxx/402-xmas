const {mockRoom}=require('./fixtures.cjs');
// Public-book cache and stale claims in an isolated mobile browser. All HTTP is mocked.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium,webkit}=require('playwright');
const base='https://pages.test/402-xmas/';
const html=mockRoom;
const headers={'Access-Control-Allow-Origin':new URL(base).origin,
 'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization,X-Room-Key'};
const card={id:'01',name:'松子',avatar:'p1'};
const tiles=Object.fromEntries(Array.from({length:8},(_,i)=>['p'+(i+1),'V'.repeat(3840)]));
const full='data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
const book='xmas.book.sandbox.v2',art='xmas.lcd.sandbox.v2';
async function run(browser,mode){
 const p=await browser.newPage({viewport:{width:375,height:667},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
 p.setDefaultTimeout(7000);
 const photos=[],writes=[],errors=[];
 let unlock,hold=new Promise(resolve=>unlock=resolve),latest=card;
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.url()===base)return route.fulfill({body:html,contentType:'text/html'});
   if(url.origin===new URL(base).origin)return route.abort();
   if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
   const via=url.hostname === 'relay.test';
   const data=req.method()==='POST'?req.postDataJSON():null;
   const body=via?data.body:data;
   const reply=(json,status=200)=>route.fulfill({headers,json,status}).catch(()=>{});
   if(body){
     writes.push(body);
     if(mode==='changed')return reply({code:'CHANGED',message:'名片有更新，请重新选择。'},409);
     return reply({...latest,progress:{phase:'ready',total:0,completed:0,next:null}});
   }
   if(via?data.pictures:url.pathname==='/api/portraits'){
     const key=via?data.art:url.searchParams.get('art');photos.push(key);
     return reply(key==='lcd1'?{lcd:tiles}:{p1:full});
   }
   if(mode==='offline')return route.abort();
   await hold;return reply([latest]);
 });
 async function enter(){
   await p.goto(base,{waitUntil:'domcontentloaded'});
   // No known phase and the lookup is stalled. The phone remains accessible.
   await p.tap('#pickup[data-target=phone]');
 }
 try{
  if(mode==='draft'){
    await enter();
    await p.tap('#display.loading .row.add');
    await p.fill('#nickname','冬日');
    unlock();
    await p.waitForFunction(()=>!openingBook);
    assert.equal(await p.inputValue('#nickname'),'冬日');
    await p.tap('#action');
    await p.waitForSelector('.photo canvas');
    assert.equal(await p.locator('.photo canvas').count(),8);
    assert.equal(await p.locator('.photo canvas').first().evaluate(c=>c.width),48);
    await p.tap('[data-avatar="p1"]');
    await p.tap('#action');
    assert.equal(await p.locator('.detail canvas').evaluate(c=>c.width),96);
    assert.deepEqual(photos,['lcd1']);
    await p.tap('.see');
    await p.waitForFunction(()=>document.querySelector('#original').naturalWidth===1);
    assert.deepEqual(photos,['lcd1','p1']);
    await p.tap('#original');
    await p.tap('#action');
    await p.waitForFunction(()=>me?.id==='01');
    assert.deepEqual(writes.map(x=>x.op),['create']);
    assert(writes[0].withProgress);
  }else{
    const at=Date.now()-5000;
    await p.addInitScript(({book,art,card,tiles,at})=>{
      localStorage.setItem(book,JSON.stringify({at,rows:[card]}));
      localStorage.setItem(art,JSON.stringify({at,tiles}));
    },{book,art,card,tiles,at});
    await enter();
    await p.waitForSelector('#display.list canvas');
    assert.match(await p.innerText('#caption'),/上次名单/);
    assert.equal(await p.innerText('.nickname'),card.name);
    assert.equal(await p.evaluate(()=>me),null);
    assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).at,art),at);
    assert.deepEqual(photos,[]);
    if(mode==='changed'){
      await p.tap('.row[data-id="01"]');
      latest={...card,name:'新名'};
      unlock();
      await p.waitForFunction(()=>!openingBook);
      await p.tap('#action');
      await p.waitForSelector('#display.error');
      assert.deepEqual(writes[0].expected,{name:card.name,avatar:card.avatar});
      assert.equal(await p.evaluate(()=>me),null);
      await p.tap('#action');
      await p.waitForSelector('#display.list');
      assert.equal(await p.innerText('.nickname'),latest.name);
    }else if(mode==='offline'){
      await p.waitForFunction(()=>!openingBook);
      assert.equal(await p.innerText('.nickname'),card.name);
      assert.equal(writes.length,0);
    }else{
      latest={...card,name:'新名'};
      unlock();
      await p.waitForFunction(()=>!openingBook);
      assert.equal(await p.innerText('.nickname'),latest.name);
      await p.tap('.row[data-id="01"]');
      await p.tap('#action');
      await p.waitForFunction(()=>me?.id==='01');
      assert.deepEqual(writes.map(x=>x.op),['claim']);
      assert.equal(writes[0].withProgress,true);
      assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).rows,book),[latest]);
    }
  }
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),mode,'ok');
 }finally{unlock();await p.close()}
}
(async()=>{
 for(const engine of [webkit,chromium]){
    const b=await engine.launch(engine===chromium?{channel:'chrome'}:{});
    try{await Promise.all(['draft','offline','changed','sync'].map(m=>run(b,m)))}finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
