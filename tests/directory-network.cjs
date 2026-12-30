const {mockRoom}=require('./fixtures.cjs');
// Browser-level slow network tests. Nothing leaves the isolated browser context.
const assert=require('node:assert/strict');
const path=require('node:path');
const {readFile}=require('node:fs/promises');
const {chromium,webkit}=require('playwright');
const base='https://pages.test/402-xmas/';

const headers={'Access-Control-Allow-Origin':new URL(base).origin};
const fixture=[{id:'01',name:'松子',avatar:'p1'}];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function simulate(browser,mode){
  const phone=await browser.newPage({
    viewport:{width:393,height:705},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block',
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.55'
  });
  const errors=[],order=[];
  let direct=0,backup=0,restored=false;
  phone.setDefaultTimeout(14000);
  phone.on('pageerror',err=>errors.push(err.message));
  const body=mockRoom;
  await phone.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.url()===base)return route.fulfill({body,contentType:'text/html'});
    if(url.origin===new URL(base).origin)return route.abort();
    const relay=url.hostname === 'relay.test';
    if(!relay&&url.hostname!=='room.test'){errors.push('unexpected host');return route.abort()}
    if(req.method()==='OPTIONS'){errors.push('unexpected preflight');return route.abort()}
    const data=relay?req.postDataJSON():null;
    if(relay?data.body:!['GET'].includes(req.method())){errors.push('unexpected write');return route.abort()}
    const photos=relay?data.pictures:url.pathname==='/api/portraits';
    order.push(photos?'images':'list');
    if(photos)return route.abort();
    if(relay)backup++;
    else direct++;
    if(mode==='recover'&&!restored)return route.abort();
    if(mode==='bad-json'&&!relay)return route.fulfill({headers,json:{unexpected:true}});
    if(mode==='slow-main'&&!relay)await sleep(5300);
    if((mode==='slow-main'&&relay)||(mode==='slow-backup'&&!relay))await sleep(9500);
    await route.fulfill({headers,json:fixture}).catch(()=>{});
  });
  try{
    await phone.goto(base,{waitUntil:'domcontentloaded'});
    await phone.waitForSelector('#pickup');
    if(await phone.getAttribute('#pickup','data-target')==='mouse'){
      await phone.tap('#pickup');
      await phone.tap('#skip-lines');
    }
    await phone.tap('#pickup[data-target=phone]');
    if(mode==='recover'){
      await phone.waitForSelector('#display.error');
      restored=true;
      await phone.evaluate(()=>window.dispatchEvent(new Event('online')));
    }
    await phone.waitForSelector('#display.list');
    assert.equal(await phone.innerText('.nickname'),'松子');
    assert.equal(await phone.evaluate(()=>me),null);
    assert.equal(order[0],'list');
    if(mode!=='fast')assert(backup>0);
    else assert.equal(backup,0);
    // A failed warm-up may finish before opening the phone. Both reads can
    // retry directly once. Reconnecting must trigger exactly one fresh GET.
    if(mode==='recover'){
      assert([1,2].includes(backup));
      assert.equal(direct,2*backup+1);
    }else assert.equal(direct,1);
    assert.deepEqual(errors,[]);
    console.log(mode, 'ok', {direct,backup});
  }finally{await phone.close()}
}
(async()=>{
  for(const engine of [webkit,chromium]){
    const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
    try{
      console.log(engine.name());
      await Promise.all(['fast','slow-main','slow-backup','bad-json','recover'].map(mode=>simulate(browser,mode)));
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
