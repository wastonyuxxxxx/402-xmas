const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {demoURL,demoRoute}=require('./fixtures.cjs');

async function check(engine){
  const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
  try{
    const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:375,height:667},reducedMotion:'reduce',serviceWorkers:'block'});
    const errors=[];
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==new URL(demoURL).origin||req.method()!=='GET'||/\/api\/|cards\.js|desk|recovery/.test(url.pathname)){
        errors.push(url.pathname);
        return route.abort();
      }
      return demoRoute(route);
    });
    await context.addInitScript(()=>{
      localStorage.setItem('unrelated','keep');
      sessionStorage.setItem('another-app','keep');
      const proto=Storage.prototype,get=proto.getItem,set=proto.setItem;
      window.accesses=[];
      proto.getItem=function(k){if(this===localStorage)accesses.push(k);return get.call(this,k)};
      proto.setItem=function(k,v){if(this===localStorage)accesses.push(k);return set.call(this,k,v)};
    });
    const p=await context.newPage();
    p.setDefaultTimeout(7500);
    p.on('pageerror',e=>errors.push(e.message));
    const tap=s=>p.locator(s).tap();
    const pickup=async kind=>{
      await p.waitForSelector('#pickup[data-target="'+kind+'"]');
      await p.waitForTimeout(340);
      await tap('#pickup');
      await p.waitForSelector(kind==='mouse'?'#scene[data-phase=talk]':'#scene[data-phase=game]');
    };
    const untouched=async()=>assert.deepEqual(await p.evaluate(()=>accesses),[]);
    const snap=async name=>{
      if(process.env.DEMO_SHOTS)await p.screenshot({path:require('node:path').join(process.env.DEMO_SHOTS,name+'.png')});
    };
    await p.goto(demoURL+'#ignored');
    assert(!await p.isVisible('#menu-panel'));
    await tap('#menu-toggle');
    await p.waitForSelector('#letter-mode[aria-current=page]');
    assert.equal(new URL(p.url()).hash,'');
    await p.waitForFunction(()=>document.fonts.status==='loaded');
    for(const width of [320,360,375,430]){
      await p.setViewportSize({width,height:667});
      assert(await p.evaluate(()=>document.querySelector('#menu-panel').getBoundingClientRect().right<=innerWidth));
    }
    await p.keyboard.press('Escape');
    assert(!await p.isVisible('#menu-panel'));
    await p.setViewportSize({width:375,height:667});
    await snap('letter');
    await pickup('mouse');await tap('#skip-lines');await pickup('phone');
    await tap('.row.add');await p.fill('#nickname','试读');await tap('#action');
    await p.waitForSelector('[data-avatar=p1]');await snap('icons');
    await tap('[data-avatar=p1]');await tap('#action');await tap('#action');
    await pickup('mouse');await tap('#skip-lines');await pickup('phone');
    assert.match(await p.innerText('.sms-copy'),/试读/);
    await tap('#action');await tap('#menu-toggle');await tap('#reopen');
    assert.match(await p.innerText('#sms-pages'),/^1\//);
    await tap('#put-down');await untouched();
    await tap('#menu-toggle');await tap('#vote-mode');
    await p.waitForSelector('#vote-mode[aria-current=page]',{state:'attached'});
    await pickup('phone');
    assert.equal(await p.locator('.row[data-id]').count(),8);
    assert.doesNotMatch(await p.textContent('#display'),/试读/);
    await tap('[data-id="01"]');await tap('#action');await tap('#skip-lines');
    await pickup('phone');await p.waitForSelector('#display.ballot');await snap('ballot');
    assert.match(await p.innerText('#caption'),/1\/8/);
    await tap('[data-id="02"]');await p.waitForSelector('#pickup[data-target=mouse]');
    await tap('#menu-toggle');
    assert(!await p.isVisible('#reopen'));
    await tap('#switch-id');await tap('[data-id="02"]');await tap('#action');await tap('#skip-lines');
    await pickup('phone');await p.waitForSelector('#display.ballot');
    assert.match(await p.innerText('#caption'),/1\/8/);
    await tap('#menu-toggle');await tap('#switch-id');
    await tap('[data-id="01"]');await tap('#action');await tap('#skip-lines');
    await pickup('phone');await p.waitForSelector('#display.ballot');
    assert.match(await p.innerText('#caption'),/2\/8/);
    await untouched();await p.reload();
    await pickup('phone');await tap('[data-id="01"]');await tap('#action');await tap('#skip-lines');
    await pickup('phone');await p.waitForSelector('#display.ballot');
    assert.match(await p.innerText('#caption'),/2\/8/);
    await p.keyboard.press('0');await tap('#action');
    await p.waitForSelector('#pickup[data-target=mouse]');await untouched();
    const other=await context.newPage();
    await other.goto(demoURL);
    assert.equal(await other.evaluate(()=>sessionStorage.length),1);
    await other.close();
    await tap('#menu-toggle');
    await Promise.all([p.waitForEvent('domcontentloaded'),tap('#reset-demo')]);
    await p.waitForFunction(()=>sessionStorage.length===1);
    assert.deepEqual(await p.evaluate(()=>[localStorage.unrelated,sessionStorage['another-app']]),['keep','keep']);
    await untouched();
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'tab isolation, mode switch, resume, abstention, reset and static requests passed');
  }finally{await browser.close()}
}
(async()=>{for(const engine of [chromium,webkit])await check(engine)})().catch(e=>{console.error(e);process.exitCode=1});
