'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const errors=[];
let origin,browser,fixture;
async function assertFixedPage(p){
  const lcd=p.locator('#display');
  const before=await lcd.innerText();
  const {x,y,width,height}=await lcd.boundingBox();
  const cdp=await p.context().newCDPSession(p);
  const point=t=>({x:x+width*.55,y:y+height*t});
  for(const [type,offset] of [['touchStart',.87],['touchMove',.65],['touchMove',.31],['touchMove',.1],['touchEnd',null]]){
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:offset?[point(offset)]:[]});
  }
  await cdp.detach();
  await p.mouse.move(x+width*.4,y+height*.6);
  await p.mouse.wheel(0,410);
  await p.waitForTimeout(170);
  assert.equal(await lcd.innerText(),before,'滑动或滚轮不应翻页或误选');
  assert.equal(await lcd.evaluate(el=>el.scrollTop),0);
  assert(await lcd.isVisible());
}
async function view(width=390,height=844){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('request',req=>{if(!req.url().startsWith(origin) && /^https?:/.test(req.url()))errors.push(req.url())});
  const wait=sel=>page.locator(sel).waitFor();
  const tap=sel=>page.locator(sel).tap();
  const text=sel=>page.locator(sel).innerText();
  const room=to=>wait('#scene[data-phase=intro] #pickup[data-target='+to+']');
  const step=async to=>{
    await room(to);
    await page.waitForTimeout(340);
    await tap('#pickup');
    await wait('#scene[data-phase='+(to==='mouse'?'talk':'game')+']');
  };
  const mouse=()=>step('mouse'),phone=()=>step('phone'),skip=()=>tap('#skip-lines');
  const id=n=>'[data-id="0'+n+'"]';
  async function enter(n,started=false){
    await page.goto(origin+'/');
    if(!started){await mouse();await skip()}
    await phone();
    if(n===2){
      await wait('#display.list');
      await assertFixedPage(page);
      await tap('[data-key=down]');
      assert.equal(await text('#list-pages'),'2/3 页');
      assert.equal(await page.locator('.row:visible').count(),3);
      await tap(id(5));await tap('#cancel');
      assert.equal(await text('#list-pages'),'2/3 页');
      await tap('[data-key=up]');
    }
    await tap(id(n));await tap('#action');
    if(started)await wait('#scene[data-phase=talk] #dialog');
    else await room('mouse');
  }
  async function hear(){
    await mouse();
    assert(!/重读通知|开启投票/.test(await text('#choices')));
    await skip();await room('phone');
  }
  async function select(topic){
    await phone();
    await wait('.ballot[data-topic='+topic+']');
    assert.match(await text('#caption'),/^投票\s+\d+\/\d+$/);
    assert.equal(await page.locator('.ballot .row').count(),9);
    assert.deepEqual(await page.locator('.ballot [data-id]').evaluateAll(ls=>ls.map(n=>n.dataset.id)),['01','02','03','04','05','06','07','08']);
    assert(await page.locator('.heart').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'题目应完整可见 '+topic);
    assert.equal(await text('#list-pages'),'1/5 页');
    assert.equal(await page.locator('.ballot .row:visible').count(),2);
    await tap('[data-key=up]');
    assert.equal(await text('#list-pages'),'5/5 页');
    await wait('.abstain');
    assert(await page.locator('.pass-copy').evaluate(e=>e.offsetHeight<=e.parentElement.clientHeight+1),'弃权回复溢出 '+topic);
    await tap('[data-key=down]');
    await wait(id(1));
    const names={a01:'米其林经理',a02:'明年禁止采购',a03:'H200 级硬通货',a04:'这东西怎么过海关？',
      a05:'内娱有救了',a06:'疑似非公开发行',a08:'阿兹卡班保送生',a07:'平安夜辣堡'};
    assert.equal((await text('.heart')).split(names[topic]).length,2);
    assert.equal((await text('body')).split(names[topic]).length,2);
    assert(!/主持人|排名|票数/.test(await text('body')));

  }
  async function read(){
    for(let i=0;i<25;i++){
      if(await page.locator('#scene[data-aside]').count()){await skip();await page.waitForTimeout(345)}
      const end=(await text('#action'))==='收好';
      await tap('#action');
      if(end){await room('mouse');return}
    }
    throw Error('未走完短信');
  }
  return {page,room,wait,tap,mouse,phone,skip,enter,hear,select,id,text,read};
}
async function host(){
  const h=await view(1000,840);
  const {page,tap,wait}=h;
  await page.goto(origin+'/desk/');
  assert.equal(await page.locator('#board:visible').count(),0);
  await page.fill('#key','not-the-key');await tap('#login button');await wait('#feedback:not(:empty)');
  assert.equal(await page.locator('#cards').innerText(), '');
  await page.fill('#key',fixture.hostKey);await tap('#login button');
  await wait('#board:visible');await wait('#cards div:first-child img[src]');
  assert.equal(await page.locator('input[name=topic]:checked').count(),0);
  for(const box of await page.locator('input[name=topic]').all())await box.check();
  return h;
}
async function operate(h,phase){
  await h.tap('#operate');await h.tap('#confirm-action');
  await h.page.getByText(phase,{exact:true}).waitFor();
}
async function check(){
  const h=await host();
  assert.equal(await h.page.locator('#cards [data-edit]').count(),8);
  const last=await view(360,700);
  await last.page.addInitScript(()=>localStorage.setItem('xmas.shared.v1.last','08'));
  await last.page.goto(origin+'/');await last.mouse();await last.skip();await last.phone();
  await last.wait('.row:first-child.selected[data-id="08"]');
  assert.equal(await last.text('.row:first-child small'),'上次使用');
  assert.equal(await last.page.evaluate(()=>me),null);
  await last.tap('.row:first-child');await last.wait('#display.claim');await last.tap('#cancel');
  assert.equal(await last.page.evaluate(()=>me),null);
  await last.page.close();
  const a=await view(),b=await view(320,568);
  await a.enter(1);await b.enter(2);
  assert.equal(await h.text('#operate'),'开启投票');
  await a.mouse();await a.skip();await a.phone();await a.wait('.sms');
  await h.page.setViewportSize({width:375,height:690});
  await h.tap('[data-edit="01"]');await h.wait('#editor[open]');
  assert.equal(await h.page.inputValue('#edit-name'),'小松果');
  await h.page.fill('#edit-name','一二三四五六七八九十冬');
  assert(await h.page.isDisabled('#edit-save'));
  await h.page.fill('#edit-name','新松果');
  await h.tap('#edit-options button:nth-child(3)');
  assert(await h.page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.querySelector('#editor').scrollWidth<=document.querySelector('#editor').clientWidth));

  await h.tap('#edit-save');await h.wait('#cards div:first-child img[data-preset=p4]');
  await a.page.waitForFunction(()=>document.querySelector('.sms-copy')?.innerText.includes('新松果'));
  await h.tap('[data-edit="02"]');await h.page.fill('#edit-name','不保存');await h.tap('#edit-cancel');
  assert.match(await h.text('#cards'),/姜饼/);
  await h.page.setViewportSize({width:1000,height:840});
  await a.read();
  await a.wait('#reopen:visible');
  assert.equal(await a.page.locator('#pickup').evaluate(el=>getComputedStyle(el,'::before').content),'none');
  await a.tap('#reopen');
  await a.wait('#scene[data-phase=game] .sms-copy');
  assert.match(await a.text('#sms-pages'),/^1\//);
  assert.match(await a.text('.sms-copy'),/新松果/);
  await a.read();await a.wait('#reopen:visible');
  await a.mouse();
  assert.equal(await a.text('#skip-lines'),'重读通知');
  await a.skip();await a.phone();await a.wait('.sms');
  await a.tap('#put-down');await a.room('phone');
  await a.phone();await a.read();await a.wait('#reopen:visible');
  await b.mouse();await b.skip();await b.phone();await b.wait('.sms');
  while(await b.text('#action')==='下一页')await b.tap('[data-key=down]');
  await b.tap('#action');await b.wait('#scene[data-aside]');
  await h.tap('#operate');await h.tap('#cancel');
  assert.equal(await h.text('#phase'),'准备中');
  assert.equal(await b.page.locator('#scene[data-aside]').count(),1);
  await operate(h,'投票中');
  await Promise.all([a.room('mouse'),b.room('mouse'),a.wait('#pickup:not([data-free])')]);
  for(const guest of [a,b]){
    assert.equal(await guest.page.locator('#scene[data-aside],#scene[data-reading],.sms-copy').count(),0);
    assert.equal(await guest.page.locator('#pickup:visible').count(),1);
    assert.equal(await guest.page.locator('#reopen:visible').count(),0);
    assert.notEqual(await guest.page.locator('#pickup').evaluate(el=>getComputedStyle(el,'::before').content),'none');
  }
  await a.mouse();
  assert.equal(await a.text('#speech'),'你那本《平安夜观察笔记》，今晚写了什么？');
  assert(!/重读通知|开启投票/.test(await a.text('#choices')));

  await a.skip();await a.select('a07');

  await assertFixedPage(a.page);
  for(let n=1;n<=3;n++){
    await a.tap('[data-key=down]');
    assert.deepEqual(await a.page.locator('.row:visible').evaluateAll(r=>r.map(e=>e.dataset.id)),['0'+(n*2+1),'0'+(n*2+2)]);
  }
  await a.page.keyboard.press('ArrowUp');
  assert.equal(await a.text('#list-pages'),'3/5 页');
  await b.hear();await b.select('a07');
  await h.tap('[data-edit="01"]');await h.page.fill('#edit-name','雪松果');
  await h.page.setInputFiles('#edit-file',path.join(__dirname,'../assets/mice.png'));
  await h.wait('#edit-options button[aria-pressed=true] canvas');
  await h.tap('#edit-save');await h.wait('#cards div:first-child canvas');
  await b.page.waitForFunction(()=>document.querySelector('[data-id="01"] .nickname')?.innerText==='雪松果');
  assert.equal(await a.text('#list-pages'),'3/5 页');
  console.log('上次名片置顶且不自动认领，主持人编辑昵称、预设、上传、取消和已打开的短信、选票同步通过。');
  await b.page.keyboard.press('0');
  await b.page.waitForTimeout(160);

  assert.equal(await b.page.locator('.abstain.selected').count(),1);
  console.log('开启前重读、取消开票、暂停和插话中的短信退出、点小鼠统一进入第一题均通过。');
  await a.tap('#put-down');await a.room('phone');await a.phone();await a.wait('.ballot');
  assert.equal(await a.text('#list-pages'),'3/5 页');
  await a.tap('#cancel');await a.mouse();
  assert.equal(await a.text('#speech'),'我刚才鼓起勇气去问了。');
  await a.skip();await a.select('a07');
  let mode='lost',posts=0;
  await a.page.route('**/api/cards',async route=>{
    if(route.request().method()!=='POST'||route.request().postDataJSON().op!=='vote')return route.continue();
    posts++;
    if(mode==='lost'){await route.fetch();return route.abort('failed')}
    if(mode==='offline')return route.abort('failed');
    return route.continue();
  });
  await a.tap(a.id(1));await a.wait('.unconfirmed');
  await a.tap('#action');await a.room('mouse');assert.equal(posts,1);
  await a.mouse();assert.equal(await a.text('#speech'),'下次得跟着那个人逛。');
  await a.tap('#dialog');await a.tap('#dialog');
  assert.equal(await a.text('#speech'),'刚才锅里有个东西特别好吃。');
  await a.skip();await a.select('a01');
  mode='offline';await a.tap(a.id(2));await a.wait('.unconfirmed');
  await a.tap('#put-down');await a.phone();await a.wait('.unconfirmed');
  mode='ok';await a.tap('#action');await a.room('mouse');assert.equal(posts,3);
  await b.tap('.abstain');await b.mouse();
  assert.equal(await b.text('#speech'),'咱俩穿这一身也挺好看的吧？');
  await b.skip();await b.select('a01');
  console.log('丢失回执仅核对一次，提交前断网保留选择，弃权余话、回听和放下续答通过。');
  await a.enter(1,true);
  assert.equal(await a.text('#speech'),'刚才说到哪儿了？');
  assert(!/重读通知|开启投票/.test(await a.text('#choices')));
  await a.skip();
  for(const [i,topic] of ['a02','a03','a04','a05','a06','a08'].entries()){
    if(i)await a.hear();
    await a.select(topic);
    if(i===1){
      await a.page.keyboard.press('5');await a.page.waitForTimeout(120);

      assert.equal(await a.page.locator('.row.selected').getAttribute('data-id'),'05');
    }
    if(i===5){await a.tap('[data-key=up]');await a.tap('[data-key=ok]')}
    else await a.tap('#action');
    await a.room('mouse');
  }
  await a.mouse();assert.equal(await a.text('#speech'),'你嘴上倒是挺严厉的。');
  await a.skip();await a.mouse();
  assert.match(await a.text('#speech'),/^笔记本合上了/);
  assert.equal(await a.text('#skip-lines'),'回听结束语');

  await a.skip();assert.equal(await a.text('#speech'),'都记下来了吗？');
  await a.skip();await a.room('mouse');
  const c=await view(412,843);
  await c.enter(3,true);
  assert.equal(await c.text('#speech'),'你那本《平安夜观察笔记》，今晚写了什么？');
  await c.tap('#switch-id');await c.phone();await c.tap(c.id(3));
  await c.page.fill('#nickname','小松果');await c.tap('#action');
  await c.tap('#action');await c.tap('#action');await c.room('mouse');
  await c.hear();await c.select('a07');
  await c.tap('[data-key=down]');
  assert.equal(await c.text('[data-id="03"] .nickname'),'小松果');
  await c.tap('#put-down');
  await h.tap('#refresh');await h.wait('#a07');
  await h.tap('#a07 summary');
  assert.match(await h.text('#a07'),/有效 1\s+弃权 1\s+未答 6/);
  assert.match(await h.text('#a03'),/圣诞树下的一颗栗子/);
  assert.equal(fixture.db.raw.prepare('SELECT COUNT(*) AS n FROM room_ballots').get().n,9);
  await operate(h,'已收笔');
  await c.room('mouse');
  await b.room('mouse');await b.mouse();assert.equal(await b.text('#speech'),'还有好多事没写呢。');
  await b.skip();await b.room('mouse');
  await b.mouse();assert.equal(await b.text('#speech'),'笔记本收好了。炉边还有位子。');
  await a.enter(1,true);
  assert.equal(await a.text('#speech'),'都记下来了吗？');
  await h.tap('#operate');await h.tap('#cancel');await h.wait('#a07');
  await operate(h,'已清理');
  const empty=await view(320,568);
  await empty.page.goto(origin+'/');
  await empty.phone();
  await empty.wait('#display.list .notice');
  assert.match(await empty.text('#display'),/已清理/);
  assert.equal(await empty.page.locator('.row.add').count(),0);
  await empty.page.close();
  await h.tap('#logout');await h.wait('#login');
  assert.equal(await h.page.locator('#cards').innerText(),'');
  console.log('整页刷新、重新认领、续投、实际题序、合本重听、收笔、个人状态与主持人明细均通过。');
  assert.deepEqual(errors,[]);
}
(async()=>{
  fixture=await (await import('../server/server.mjs')).serve();
  origin=fixture.origin;
  browser=await chromium.launch({channel:'chrome',headless:true});
  try{await check()}finally{await browser.close();fixture.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
