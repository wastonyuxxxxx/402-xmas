const {mockRoom}=require('./fixtures.cjs');
// Serve the Pages bundle and stub every HTTP request, including the relay.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const base='https://pages.test/402-xmas/';
const root=path.join(__dirname,'..');
const headers={'Access-Control-Allow-Origin':new URL(base).origin,
  'Access-Control-Allow-Headers':'Authorization, X-Room-Key, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
async function check(browser,mode,count=7){
  const cards=Array.from({length:count},(_,i)=>({id:'0'+(i+1),name:'来宾'+(i+1),avatar:'p'+(i+1)}));
  const viewport=mode==='direct'?{width:393,height:672}:{width:375,height:667};
  const page=await browser.newPage({viewport,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[],seen=[];
  let phase=mode==='switch'?'ready':'open';
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.url()===base)return route.fulfill({body:mockRoom,contentType:'text/html'});
    if(req.url()===base+'dialogue.txt')return route.fulfill({path:path.join(root,'dialogue.txt')});
    if([base+'assets/fusion.woff2',base+'assets/phone.svg'].includes(req.url()))
      return route.fulfill({path:path.join(root,req.url().slice(base.length))});
    const via=url.hostname === 'relay.test';
    if(!via&&url.hostname!=='room.test')return route.abort();
    if(!via&&mode==='relay')return route.abort();
    if(req.method()==='OPTIONS'){errors.push('unexpected preflight');return route.abort()}
    const packet=req.method()==='POST'?req.postDataJSON():null;
    if(via?packet.pictures:url.pathname.includes('portraits'))return route.abort();
    const body=via?packet.body:packet;
    const answer=json=>route.fulfill({json,headers}).catch(()=>{});
    const progress={phase,completed:0,total:2,next:'a01'};
    if(!body){
      if(!(via?packet.entry:url.searchParams.get('entry')==='1'))errors.push('missing entry flag');
      seen.push('list');
      return answer({phase,cards});
    }
    if(!req.headers()['content-type']?.startsWith('text/plain')||req.headers().authorization||
       !/^[a-f0-9]{64}$/.test(via?packet.token:packet.session))errors.push('request format');
    seen.push(body.op);
    if(body.op==='claim')return answer({...cards[0],progress});
    if(body.op==='progress')return answer({...progress,cards:body.roster?cards:undefined});
    if(body.op==='vote'&&body.topic===progress.next&&body.target===null)
      return answer({...progress,next:'a02',completed:1,accepted:true});
    errors.push('unexpected '+body.op);
    return route.abort();
  });
  try{
    await page.goto(base);
    await page.waitForSelector('#pickup');
    assert.equal(await page.getAttribute('#pickup','data-target'),phase==='ready'?'mouse':'phone');
    if(phase==='ready'){
      await page.tap('#pickup');
      await page.waitForSelector('#dialog');
      phase='open';
      await page.waitForSelector('#pickup[data-target=phone]');
    }
    await page.tap('#pickup[data-target=phone]');
    await page.tap('[data-id="01"]');
    await page.tap('#action');
    await page.waitForSelector('#dialog:not(.typing)');
    assert.equal(await page.innerText('#speech'),await page.evaluate(()=>topics.opening[0][1]));
    await page.tap('#skip-lines');
    const before=seen.length;
    await page.tap('#pickup[data-target=phone]');
    await page.waitForSelector('#display.ballot');
    assert.match(await page.innerText('#caption'),/^投票\s+1\/2$/);
    assert.equal(await page.locator('.ballot [data-id]').count(),count);
    assert.deepEqual(seen.slice(before),['progress']);
    if(count<8){
      await page.keyboard.press('8');
      assert.equal(await page.getAttribute('.row.selected','data-id'),'01','不存在的编号不能选中弃权');
    }
    await page.tap('[data-key=up]');
    await page.waitForSelector('.abstain');
    const last=Math.ceil((count+1)/2);
    assert.equal(await page.textContent('#list-pages'),last+'/'+last+' 页');
    const visible=count%2+1;
    assert.equal(await page.locator('.ballot .row:visible').count(),visible);
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    for(const key of ['','0']){
      if(key)await page.keyboard.press(key);
      const problems=await page.evaluate(n=>{
        const menu=document.querySelector('.ballot-options');
        const box=menu.getBoundingClientRect(),footer=document.querySelector('#soft').getBoundingClientRect();
        const skip=menu.querySelector('.abstain'),row=skip.getBoundingClientRect(),problems=[];
        if(Math.abs(row.height-box.height/n)>1||row.bottom>footer.top+1||row.top<box.top-1)
          problems.push('弃权区域超出选票 '+Math.round(row.bottom-footer.top)+'px');
        const copy=skip.querySelector('.pass-copy'),original=copy.textContent;
        for(const [id,q] of Object.entries(topics.questions)){
          copy.textContent=q.skip;
          for(const child of skip.children){
            const b=child.getBoundingClientRect();
            if(b.top<row.top-1||b.bottom>row.bottom+1||b.left<row.left-1||b.right>row.right+1)
              problems.push(id+' '+child.className+' 溢出');
          }
        }
        copy.textContent=original;
        if(!skip.contains(document.elementFromPoint(row.x+row.width/2,row.y+row.height/2)))problems.push('无法点中弃权');
        return problems;
      },visible);
      assert.deepEqual(problems,[]);
    }
    assert.equal(await page.locator('.abstain.selected').count(),1);
    await page.tap('.pass-copy');
    await page.waitForSelector('#pickup[data-target=mouse]');
    assert.equal(seen.filter(op=>op==='vote').length,1);
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(),mode,count+' 人、确认后直达开场、单请求加载选票和弃权布局通过');
  }finally{await page.close()}
}
(async()=>{
  for(const engine of [webkit,chromium]){
    const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
    try{await Promise.all([check(browser,'direct'),check(browser,'direct',8),check(browser,'relay'),check(browser,'switch')])}
    finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
