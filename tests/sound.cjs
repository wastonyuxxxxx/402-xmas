const {demoRoute,demoURL}=require('./fixtures.cjs');
// Exercise the local build in fresh browser contexts, without playing through
// a personal browser profile or changing site permissions.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

async function test(browser,blocked,firstTap){
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  p.setDefaultTimeout(6500);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  await p.route('**/*',demoRoute);
  await p.goto(demoURL);
  const playing=()=>p.waitForFunction(()=>{
    const r=document.getElementById('ring');
    return !r.muted && !r.paused && r.currentTime>0.15;
  });
  const paused=()=>p.locator('#ring').evaluate(r=>r.paused);
  const sound=p.locator('#sound'),hint=p.locator('#sound-tip');
  if(blocked){
    await hint.waitFor({state:'attached'});
    await p.waitForFunction(()=>!document.querySelector('#sound-tip').hidden);
    assert(await paused());
    assert.equal(await sound.getAttribute('aria-pressed'),'false');
    if(process.env.SOUND_SCREEN)await p.screenshot({path:process.env.SOUND_SCREEN});
    if(firstTap==='background')await p.touchscreen.tap(44,175);
    else if(firstTap==='mouse'){
      await p.tap('#pickup');
      await p.waitForSelector('#scene[data-phase=talk]');
      assert(await paused());
      assert(!await hint.isVisible());
      await p.tap('#close-talk');
    }else {await p.tap('#menu-toggle');await sound.tap()}
  }
  await playing();
  assert.equal(await sound.getAttribute('aria-pressed'),'true');
  assert(!await hint.isVisible());
  if(firstTap!=='mouse'){
    await p.tap('#pickup');
    assert(await paused());
    await p.tap('#close-talk');
    await playing();
  }
  {await p.tap('#menu-toggle');await sound.tap()}
  await p.touchscreen.tap(44,175);
  await p.waitForTimeout(200);
  assert(await paused());
  assert.equal(await sound.getAttribute('aria-pressed'),'false');
  assert(!await hint.isVisible());
  {await p.tap('#menu-toggle');await sound.tap()}
  await playing();
  assert.deepEqual(errors,[]);
  await p.close();
}
(async()=>{
  for(const blocked of [true,false]){
    const policy=blocked?'document-user-activation-required':'no-user-gesture-required';
    const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy='+policy]});
    try{
      for(const firstTap of blocked?['sound','background','mouse']:['none']){
        await test(browser,blocked,firstTap);
        console.log('通过',policy,firstTap);
      }
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
