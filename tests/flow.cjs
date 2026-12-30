const {demoRoute,demoURL}=require('./fixtures.cjs');
// Run from the project root with node tests/flow.cjs. APP_URL must point to
// an isolated, empty loopback instance. This test creates all eight cards.
'use strict';
const assert = require('node:assert/strict');

const shared = Boolean(process.env.APP_URL);
const url = shared ? new URL(process.env.APP_URL) :
  new URL(demoURL);
if (shared) {
  assert(url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port &&
    !url.username && !url.password, 'APP_URL 必须是 http://127.0.0.1:端口/ 下的独立测试网址');
}
const { chromium } = require('playwright');
const errors = [];
const portrait = { width:393, height:852 };

async function start(browser, mobile) {
  const context = await browser.newContext({
    viewport:mobile ? portrait : { width:1360, height:820 },
    hasTouch:mobile, isMobile:mobile, serviceWorkers:'block'
  });
  await context.route('**/*', route => {
    if(!shared)return demoRoute(route);
    const u = new URL(route.request().url());
    if (['data:', 'blob:'].includes(u.protocol) ||
      (shared ? u.origin === url.origin : u.href === url.href)) return route.continue();
    errors.push('非预期网络请求 ' + u.origin);
    return route.abort();
  });
  const p = await context.newPage();
  p.setDefaultTimeout(6500);
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(url.href);
  await room(p, 'mouse');
  return p;
}

const phase = (p, name) => p.waitForSelector('#scene[data-phase="' + name + '"]');
const screen = p => p.locator('#screen');
const option = (p, text) => screen(p).getByText(text, { exact:true });
const card = (p, id) => p.locator('#display [data-id="' + id + '"]');
const cards = p => p.locator('#display [data-id]');
const currentView = p => p.locator('.movie video').evaluateAll(v => v.findIndex(el => !el.hidden));
async function room(p, target) {
  await phase(p, 'intro');
  const loc = p.locator('#pickup[data-target="' + target + '"]:visible');
  await loc.waitFor();
  assert.equal(await p.locator('#pickup:visible').count(), 1);
  assert(await loc.evaluate(el => {
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x + b.width/2, b.y + b.height/2);
    return el.contains(hit) && getComputedStyle(el,'::before').content !== 'none';
  }), '箭头应有可点击的中心');
}

async function enter(p, target) {
  await room(p, target);
  // Allow the just-dismissed dialogue's double-tap guard to expire.
  await p.waitForTimeout(400);
  const targetButton = p.locator('#pickup');
  if(await p.evaluate(()=>navigator.maxTouchPoints>0))await targetButton.tap({force:true});
  else await targetButton.click({force:true});
  await phase(p, target === 'mouse' ? 'talk' : 'game');
  assert(!await p.locator('#pickup').isVisible());
}

async function cycle(p, target) {
  for (let i=0;i<3;i++) {
    await room(p, target);
    assert.equal(await currentView(p), i);
    const before = await p.locator('#ring').evaluate(el => el.currentTime);
    // On the first pass the phone itself is a non-target and changes camera.
    const point = i === 0 && target === 'mouse' ? [312,430] : [30,260];
    await p.touchscreen.tap(...point);
    await p.waitForTimeout(160);
    assert.equal(await currentView(p), (i+1)%3);
    const after = await p.locator('#ring').evaluate(el => el.currentTime);
    assert(after>=before || before>14, '切镜时铃声不应重新开始');
  }
  await room(p, target);
}

async function directory(p) {
  await enter(p,'mouse');
  await p.click('#skip-lines');
  await room(p,'phone');
  await enter(p,'phone');
}

async function switchIdentity(p) {
  await enter(p,'mouse');
  assert.equal(await p.locator('#my-card').count(),0);
  await p.click('#menu-toggle');
  assert.equal(await p.innerText('#switch-id'),'切换身份');
  await p.click('#switch-id');
  await phase(p,'game');
  await p.locator('#display.list').waitFor();
  assert.equal(await p.locator('.row small').getByText('我 · 编辑',{exact:true}).count(),1);
}

async function setup(p) {
  await cycle(p,'mouse');
  // The ResizeObserver gets the new layout before the next paint.
  // Wait for that paint rather than sampling the old portrait coordinates.
  const rotate=async size=>{
    await p.setViewportSize(size);
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  await rotate({width:852,height:393});
  await room(p,'mouse');
  await rotate(portrait);
  await room(p,'mouse');
  if (await p.getAttribute('#sound','aria-pressed')==='true') {await p.click('#menu-toggle');await p.click('#sound')}
  assert.equal(await p.getAttribute('#sound','aria-pressed'),'false');
  await enter(p,'mouse');
  await p.waitForSelector('#dialog:not(.typing)');
  const first = await p.innerText('#speech');
  assert.equal(first,'你俩跳得还挺齐。');
  assert.equal(await p.innerText('.name'),'薯熟');
  await p.click('#dialog');
  await p.waitForSelector('#dialog:not(.typing)');
  const next = await p.innerText('#speech');
  assert.equal(next,'我俩？');
  assert.equal(await p.innerText('.name'),'鼠蔬');
  await p.click('#back-line');
  await p.waitForFunction(expected => document.querySelector('#speech').innerText === expected, first);
  await p.click('#dialog');
  await p.click('#close-talk');
  await room(p,'mouse');
  await enter(p,'mouse');
  await p.waitForFunction(expected => document.querySelector('#speech').innerText === expected, next);
  for(let n=0;n<24 && await p.locator('#dialog').isVisible(); n++) {
    const box = await p.locator('#dialog').boundingBox();
    if(!box)break;
    await p.mouse.click(box.x + box.width*.5, box.y + box.height*.55, { clickCount:2 });
    await p.waitForTimeout(90);
  }
  await room(p,'phone');
  assert.equal(await currentView(p),0,'快速连点不应切镜');
  await p.waitForTimeout(420);
  await cycle(p,'phone');
  await enter(p,'phone');
  await option(p,'新建我的名片').waitFor();
  assert.equal(await cards(p).count(),0,'已存在名片，请改用空的本机测试库');
  console.log('A02/A03 三视角、旋转、续听、回看、连点与静音通过');
}

async function create(p, name, avatar=1, resume=false) {
  await option(p,'新建我的名片').click();
  assert.equal(await p.inputValue('#nickname'),'');
  if(resume) {
    const field=p.locator('#display #nickname');
    await field.fill('一二三四五六七八九十冬');
    assert(await p.locator('#action').isDisabled());
    assert((await p.innerText('#name-status')).includes('最多 10'));
    await field.press('Enter');
    assert(await field.isVisible());
    await field.fill('一二三四五六七八九十');
    assert(await p.locator('#action').isEnabled());
    await field.fill('');
    await field.focus();
    const session=await p.context().newCDPSession(p);
    await session.send('Input.imeSetComposition',{text:'dongqing',selectionStart:8,selectionEnd:8});
    await field.dispatchEvent('keydown',{key:'Enter',keyCode:229,isComposing:true});
    assert(await field.isVisible(), '中文输入法确认键不应触发下一步');
    await session.send('Input.insertText',{text:name});
    await session.detach();
    assert.equal(await field.inputValue(), name);
    await p.click('#put-down');
    await enter(p,'phone');
    assert.equal(await p.inputValue('#nickname'), name);
  } else await p.fill('#nickname',name);
  await option(p,'下一步').click();
  await p.locator('#display [data-avatar="p1"]').waitFor();
  assert.equal(await p.locator('#display [data-avatar]').count(),8);
  assert.equal(await p.locator('.photo canvas[width="48"][height="48"]').count(),8);
  assert.deepEqual(await p.locator('.photo').evaluateAll(items=>items.map(b=>b.dataset.avatar)),
    ['p2','p1','p4','p5','p6','p3','p7','p8']);
  if (avatar === 'upload') {
    // A synthetic non-square PNG exercises the upload path without a real guest photo.
    const png = await p.evaluate(()=>{
      const c=document.createElement('canvas');
      c.width=320;c.height=192;
      const ctx=c.getContext('2d');
      ctx.fillStyle='#ee4a30';ctx.fillRect(0,0,320,192);
      ctx.fillStyle='#49ad5c';ctx.fillRect(0,0,160,192);
      return c.toDataURL().split(',')[1];
    });
    await p.setInputFiles('#upload',{name:'sprite.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  } else await p.click('#display [data-avatar="p'+avatar+'"]');
  await option(p,'预览').click();
  await option(p,'保存').waitFor();
  assert((await screen(p).innerText()).includes(name));
  assert.equal(await p.locator('.detail canvas[width="96"][height="96"]').count(),1);
  if(resume || avatar==='upload'){
    assert(!(await screen(p).innerText()).includes('看原图'));
    await p.locator('.see').click();
    await p.locator('#print[open] #original').waitFor();
    await p.locator('#original').evaluate(el=>el.decode());
    await p.keyboard.press('Escape');
    await p.locator('#print').waitFor({state:'hidden'});
    assert(await option(p,'保存').isVisible(),'收起彩照应保留当前名片');
    await p.locator('.detail canvas').click();
    await p.locator('#dismiss').click();
  }
  await option(p,'保存').click();
  await room(p,'mouse');
}

async function claim(p, id, nickname, cancel=false) {
  await card(p,id).click();
  await option(p,'是我').waitFor();
  const text = await screen(p).innerText();
  assert(text.includes(id) && text.includes(nickname), '认领前需显示姓名和编号');
  assert.equal(await p.locator('.claim .detail canvas[width="96"][height="96"]').count(),1);
  if(cancel) {
    await option(p,'不是我').click();
    await card(p,id).waitFor();
  } else {
    await option(p,'是我').click();
    await room(p,'mouse');
  }
}

async function verify(browser) {
  const p=await start(browser,true);
  await setup(p);
  await create(p,'冬青',1,true);
  assert.equal(await p.getAttribute('#sound','aria-pressed'),'false');
  await p.reload();
  await directory(p);
  await card(p,'01').waitFor();
  assert((await screen(p).innerText()).includes('上次使用'));
  assert.equal(await p.locator('.row:first-child.selected').getAttribute('data-id'),'01');
  assert(await p.locator('.row:nth-child(2).add').isVisible());
  assert.equal(await p.evaluate(()=>me),null);
  await claim(p,'01','冬青',true);
  assert.equal(await p.evaluate(()=>me),null);
  await create(p,'冬青');
  await p.reload();
  await directory(p);
  assert.equal(await p.locator('.row:first-child.selected').getAttribute('data-id'),'02');
  assert.equal(await p.evaluate(()=>me),null);
  await claim(p,'02','冬青');
  await switchIdentity(p);
  assert.equal(await cards(p).count(),2);
  await claim(p,'01','冬青',true);
  assert((await card(p,'02').innerText()).includes('我 · 编辑'));
  await claim(p,'01','冬青');
  await switchIdentity(p);
  await card(p,'01').click();
  await p.click('#cancel');
  assert((await card(p,'01').innerText()).includes('我 · 编辑'));
  await card(p,'01').click();
  assert.equal(await p.inputValue('#nickname'),'冬青');
  await p.fill('#nickname','雪松');
  await option(p,'下一步').click();
  await p.click('#display [data-avatar="p8"]');
  await option(p,'预览').click();
  await option(p,'保存').click();
  await room(p,'mouse');
  await switchIdentity(p);
  await card(p,'01').waitFor();
  assert((await card(p,'01').innerText()).includes('雪松'));
  assert((await card(p,'02').innerText()).includes('冬青'));
  console.log('A01/A04 刷新重认、重名同图、编辑、放下续办、切换身份通过');
  if (shared) {
    const other=await start(browser,false);
    await directory(other);
    await card(other,'02').waitFor();
    assert(!(await screen(other).innerText()).includes('上次使用'));
    assert(await other.locator('.add.selected').isVisible());
    assert.equal(await other.evaluate(()=>me),null);
    await claim(other,'01','雪松');
    await other.close();
    console.log('A04 独立浏览器会话认领通过');
  }
  for(let n=3;n<=8;n++){
    await create(p,'来宾'+n,n===3?'upload':n);
    await switchIdentity(p);
    for(let page=0;page<Math.floor((n===8?7:n)/3);page++)await p.click('[data-key=down]');
    await card(p,'0'+n).waitFor();
    assert.equal(await cards(p).count(),n);
    if(n<8)await p.click('[data-key=down]');
  }
  const add=option(p,'新建我的名片');
  assert(!await add.isVisible() || !await add.isEnabled(),'满员后仍可新建');
  await claim(p,'07','来宾7');
  await enter(p,'mouse');
  await p.click('#skip-lines');
  await room(p,'phone');
  await enter(p,'phone');
  await p.locator('.sms[data-topic="arrival"]').waitFor();
  assert((await screen(p).innerText()).includes('来宾7'));
  assert.deepEqual(errors,[]);
  console.log('A04 上传、八人上限、满员认领和通知衔接通过');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{await verify(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
