const {demoRoute,demoURL}=require('./fixtures.cjs');
// No shared service or guest data.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=demoURL;
const errors=[];
async function run(browser) {
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  const tap=s=>p.locator(s).tap();
  const text=s=>p.locator(s).innerText();
  const screen=()=>text('#screen');
  const wait=s=>p.locator(s).waitFor();
  const next=()=>tap('#action');
  const prev=()=>tap('#cancel');
  const step=async target=>{
    await wait('#scene[data-phase=intro] #pickup[data-target='+target+']');
    assert.equal(await p.locator('#pickup:visible').count(),1);
    await p.waitForTimeout(340);
    await tap('#pickup');
    await wait(target==='mouse'?'#scene[data-phase=talk]':'#scene[data-phase=game]');
  };
  const phone=()=>step('phone'),mouse=()=>step('mouse');
  const skip=()=>tap('#skip-lines');
  const topic=async id=>{
    await wait('#display.sms[data-topic='+id+']');
    assert.equal(await p.locator('#pickup:visible,#dialog:visible').count(),0);
    assert(await p.locator('.sms-copy').evaluate(el=>el.scrollHeight<=el.parentNode.clientHeight+1&&el.scrollWidth<=el.clientWidth+1));
    assert(await p.locator('#ring').evaluate(r=>r.paused));
  };
  const claim=async id=>{
    await mouse();await skip();await phone();await tap('[data-id="'+id+'"]');await next();
    await mouse();await skip();await phone();
  };
  const sideTalk=async (start,fast)=>{
    const before=await screen();
    await next();
    await wait('#scene[data-aside] #dialog');
    await p.waitForTimeout(400);
    assert(await p.locator('#handset').evaluate(h=>h.inert&&getComputedStyle(h).filter.includes('brightness')));
    assert.equal(await p.locator('#put-down:visible,#switch-id:visible,#pickup:visible').count(),0);
    assert((await text('#speech')).startsWith(start));
    await p.keyboard.press('ArrowDown');
    await p.touchscreen.tap(289,423);
    assert.equal(await screen(),before);
    if(fast)await skip();
    else {
      if(await p.locator('#dialog.typing').count())await tap('#dialog');
      await tap('#dialog');
      await tap('#back-line');
      assert.equal(await p.locator('#back-line').isDisabled(),true);
      for(let i=0;i<14&&await p.locator('#scene[data-aside]').count();i++)await tap('#dialog');
    }
    await wait('#scene:not([data-aside]) #put-down');
    assert.equal(await screen(),before);
    assert.equal(await p.locator('#handset').evaluate(h=>h.inert),false);
    assert.equal(await text('#action'),'继续');
  };
  await p.route('**/*',demoRoute);
  await p.goto(url);
  // Create synthetic cards via the offline client's normal registration UI.
  await mouse();await skip();await phone();await tap('.row.add');
  await p.fill('#nickname','一二三四五六七八九十');
  await next();await tap('[data-avatar=p2]');await next();await next();
  await mouse();
  await wait('#dialog:not(.typing)');
  assert.equal(await text('#speech'),'一二三四五六七八九十。嗯，记住了。');
  await p.evaluate(()=>{
    const scene=document.querySelector('#scene');
    window.events=[];
    new MutationObserver(changes=>changes.forEach(c=>{
      if(c.attributeName==='data-phase'&&scene.dataset.phase==='zoom')events.push('pickup');
      if(c.attributeName==='data-aside'&&scene.hasAttribute('data-aside'))events.push('aside');
    })).observe(scene,{attributes:true});
  });
  await skip();await phone();await topic('arrival');
  const intro=await screen();
  for(const label of ['一二三四五六七八九十','等窗边的星星灯亮起来'])assert(intro.includes(label),intro);
  const expectedLetter=await p.evaluate(()=>story.notice.map(t=>t.text).join('\n').replace('{{name}}','一二三四五六七八九十'));
  const markers=['记得把小票也留着。','其实我还挺想抽到你那份的。'];
  let letter='',pauses=0;
  const total=Number((await text('#sms-pages')).split('/')[1]);
  for(let n=1;n<=total;n++){
    await topic(['arrival','drink','hat'][pauses]);
    const copy=await text('.sms-copy');
    assert(await p.locator('.sms-copy').evaluate(el=>
      el.offsetHeight<=5*parseFloat(getComputedStyle(el).lineHeight)+2),'每页短信至多五行');
    assert.equal(await text('#sms-pages'),n+'/'+total);
    assert.equal(await text('#caption'),'来信');
    assert.equal(await p.locator('#caption svg').count(),1);
    assert(await p.locator('.status').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    letter+=copy;
    if(await text('#action')==='继续'){
      assert(copy.endsWith(markers[pauses]),copy);
      await sideTalk(pauses?'我猜有':'那卖牛肉',pauses===1);
      pauses++;
      await next();
      await prev();
      assert.equal(await text('.sms-copy'),copy);
    }
    if(n<total)await next();
  }
  assert.equal(pauses,2);
  assert.equal(letter.replace(/\s/g,''),expectedLetter.replace(/\s/g,''));
  assert.equal(await text('#action'),'收好');
  console.log('一封连续短信共 '+total+' 页，全文和两个停顿位置均正确。');
  await next();await wait('#scene[data-phase=intro] #pickup[data-target=mouse]');
  assert.deepEqual(await p.evaluate(()=>window.events),['pickup','aside','aside']);
  console.log('A11/A12 一次拿起，恰好两次插话，原页恢复，回翻不重复。');
  await wait('#reopen:visible');
  assert.equal(await p.locator('#pickup').evaluate(el=>getComputedStyle(el,'::before').content),'none');
  await mouse();await wait('#dialog:not(.typing)');
  assert.equal(await text('#speech'),await p.evaluate(()=>story.again[0][1]));
  assert.equal(await text('#skip-lines'),'重读通知');
  await skip();await phone();await topic('arrival');
  while((await text('#action'))==='下一页')await next();
  await sideTalk('那卖牛肉',true);
  await p.keyboard.press('ArrowRight');await topic('drink');
  await tap('#put-down');await wait('#pickup[data-target=phone]');
  await p.touchscreen.tap(42,185);await phone();await topic('arrival');
  assert.equal(await screen(),intro);
  await tap('[data-key=down]');assert.equal(await text('#sms-pages'),'2/'+total);
  await tap('[data-key=up]');assert.equal(await screen(),intro);
  await next();
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  assert.equal(await screen(),intro);
  await next();
  await p.evaluate(()=>{
    const key='xmas.notice.'+story.sent+'.demo.01';
    localStorage.setItem(key,JSON.stringify({stage:'reading',letter:true,topic:'drink',offset:31,heard:['pantry']}));
  });
  await p.reload();await claim('01');await topic('arrival');assert.equal(await screen(),intro);
  while((await text('#action'))==='下一页')await next();
  await sideTalk('那卖牛肉',true);
  await next();await topic('drink');
  await p.reload();await claim('01');await topic('arrival');assert.equal(await screen(),intro);
  console.log('重读、关闭后再开、实体键、网页返回和新旧存档重认均从第一页开始，插话可重听。');
  await p.reload();
  await p.setViewportSize({width:320,height:568});
  await mouse();await skip();await phone();await tap('.row.add');
  await p.fill('#nickname','短名字');await next();await tap('[data-avatar=p4]');await next();await next();
  await p.evaluate(()=>{story.notice[0].text='火锅食材保密，保留购物小票。'.repeat(21)+story.notice[0].text});
  await mouse();await skip();await phone();await topic('arrival');
  const expected=await p.evaluate(()=>story.notice[0].text.replace('{{name}}','短名字').replace(/\s/g,''));
  let read='',pages=0;
  do{
    if(pages)await next();await topic('arrival');pages++;
    read+=await text('.sms-copy');
  }while(await text('#action')==='下一页'&&pages<15);
  assert(pages>1);assert.equal(read.replace(/\s/g,''),expected);
  await next();await wait('#scene[data-aside]');
  await p.setViewportSize({width:844,height:390});
  await p.waitForTimeout(390);
  assert(await p.evaluate(()=>document.querySelector('#screen').getBoundingClientRect().bottom<document.querySelector('#choices').getBoundingClientRect().top));
  await skip();await next();await topic('drink');
  console.log('独立名片和长短信自动分页通过，共 '+pages+' 屏，横屏插话不遮挡。');
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
