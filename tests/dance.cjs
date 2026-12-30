// Compare real frames while MP4 playback is unavailable in an in-app browser.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
async function test(engine,url){
  const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
  try{
    const view=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:393,height:672},
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8'});
    view.setDefaultTimeout(12500);
    const errors=[];
    view.on('pageerror',e=>errors.push(e.name));
    await view.route('**/*.mp4',r=>r.abort('connectionfailed'));
    await view.addInitScript(()=>{
      HTMLVideoElement.prototype.play=()=>Promise.reject(new DOMException('blocked','NotAllowedError'));
    });
    await view.goto(url,{waitUntil:'domcontentloaded',timeout:40000});
    assert.equal(await view.title(),'402-xmas');
    for(let i=0;i<3;i++){
      if(i)await view.touchscreen.tap(30,175);
      await view.waitForFunction(n=>document.querySelectorAll('.movie video')[n].hidden===false,i);
      await view.waitForSelector('#dance:visible');
      const changes=await view.evaluate(async()=>{
        const ctx=document.querySelector('#dance').getContext('2d');
        const shot=()=>ctx.getImageData(0,72,240,126).data;
        const first=shot();await new Promise(done=>setTimeout(done,530));
        const second=shot();
        return first.reduce((n,v,i)=>n+(Math.abs(v-second[i])>18),0);
      });
      assert(changes>100,engine.name()+' frozen shot '+i);
    }
    await view.tap('#pickup');await view.waitForSelector('#dialog');
    await view.tap('#skip-lines');await view.waitForSelector('#pickup[data-target=phone]');
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'MP4 blocked, all three views animate, mouse and phone available');
  }finally{await browser.close()}
}
(async()=>{
  const fixture=await (await import('../server/server.mjs')).serve();
  try{for(const engine of [chromium,webkit])await test(engine,fixture.origin)}
  finally{fixture.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
