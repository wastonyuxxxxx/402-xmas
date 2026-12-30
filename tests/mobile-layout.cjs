// Exercise the real responsive UI with temporary guests. No online writes.
const {chromium,webkit}=require('playwright');
const sizes=[[320,480],[320,568],[360,640],[360,800],[375,550],[375,667],[375,812],
  [390,600],[390,664],[390,844],[393,852],[412,915],[414,736],[430,932],[440,956],
  [375,480],[390,520],[412,564],[568,320],[667,375],[844,390],[932,430]];
async function inspect(){
  const box=el=>(typeof el==='string'?document.querySelector(el):el).getBoundingClientRect();
  const checks=new Set();
  const inside=(el,bounds,tag,pad=0)=>{
    const b=box(el),a=bounds?box(bounds):{left:0,top:0,right:innerWidth,bottom:innerHeight};
    if(!b.width||b.left<a.left+pad-1||b.top<a.top+pad-1||b.right>a.right-pad+1||b.bottom>a.bottom-pad+1)checks.add(tag);
  };
  const fits=(el,tag)=>{
    const n=typeof el==='string'?document.querySelector(el):el;
    if(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)checks.add(tag);
  };
  const regular=()=>{
    inside('#screen',null,'LCD');
    for(const k of ['up','down','ok','back']){
      const el=document.querySelector('[data-key='+k+']'), b=box(el);
      if(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')!==el)checks.add('key-'+k);
    }
    for(const sel of ['.status','#display','#soft'])fits(sel,sel+'-'+page);
  };
  await document.fonts.ready;
  await loadPictures();
  me=await cards.claim('01');
  const longName='圣诞树下的一颗小栗子';
  const data=(await cards.list()).map(x=>({...x,name:longName}));
  me.name=longName;
  await voting.identify();
  scene.dataset.phase='talk';
  const texts=new Set();
  function collect(obj){
    if(Array.isArray(obj)&&obj.length===2&&typeof obj[0]==='number')texts.add(obj[1].replaceAll('{{name}}',longName));
    else if(obj&&typeof obj==='object')Object.values(obj).forEach(collect);
  }
  collect(story);collect(topics);
  $('#switch-id').hidden=false;
  function menu(){
    for(const btn of document.querySelectorAll('#choices button:not([hidden])'))inside(btn,null,'menu-'+btn.id);
  }
  menu();
  for(const text of texts){
    speech.textContent=text;
    inside('.lines','#dialog','talk',9);
    fits('#speech','speech');
  }
  startChapter('finished',false,[[null,topics.complete]]);
  playLine();menu();inside('.lines','#dialog','closing',9);
  stopText();scene.dataset.phase='game';handset.inert=false;
  showList(data);regular();
  fits('.nickname','long contact');inside('.nickname','.row','contact height');
  turnListPage(1);regular();
  namePage({...data[0]});regular();fits('#nickname','input');
  const input=$('#nickname');
  input.focus({preventScroll:true});
  const vv=window.visualViewport;
  if(vv && innerHeight>innerWidth){
    const height=Math.max(196,innerHeight-Math.round(Math.min(358,innerHeight*.52)));
    Object.defineProperty(vv,'height',{configurable:true,value:height});
    vv.dispatchEvent(new Event('resize'));
    if(box(input).top<0||box('#soft').bottom>height+1)checks.add('keyboard');
    delete vv.height;
  }
  input.blur();keyboardOffset();
  gallery();regular();
  for(const img of document.querySelectorAll('.photo'))inside(img,display,'photo');
  preview(draft,false);regular();fits('.card-name','card-name');
  $('.see').click();inside('#dismiss',null,'dismiss');inside('figure',null,'photo-view');lcd.view.close();
  await voting.open();regular();
  for(const q of Object.values(topics.questions)){
    focusRow(0);
    $('.heart span').textContent=q.heart;
    inside('.heart span','.heart','question');
    focusRow(8);
    $('.pass-copy').textContent=q.skip;
    inside('.pass-copy','.abstain','abstain');
  }
  notice.open(longName);
  let pages=0,asides=0,actual='';
  while(pages++<30){
    regular();inside('.sms-copy',display,'sms');
    const lineHeight=parseFloat(getComputedStyle($('.sms-copy')).lineHeight);
    if($('.sms-copy').offsetHeight>lineHeight*5+2)checks.add('more than five lines');
    actual+=$('.sms-copy').textContent;
    if(action.textContent==='收好')break;
    action.click();
    if(inAside()){
      asides++;
      if(box('#choices').top<box('#screen').bottom)checks.add('aside overlaps');
      finishTalk();action.click();
    }
  }
  const all=story.notice.map(t=>t.text.replaceAll('{{name}}',longName)).join('');
  if(asides!==2||actual.replace(/\s/g,'')!==all.replace(/\s/g,''))checks.add('incomplete SMS');
  return {issues:[...checks],talks:texts.size,pages};
}
(async()=>{
  const app=await (await import('../server/server.mjs')).serve({open:true});
  const safari=process.argv.includes('--webkit');
  const browser=await (safari?webkit:chromium).launch(safari?{}:{channel:'chrome'});
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const results=[];
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      await p.goto(app.origin,{waitUntil:'domcontentloaded'});
      await p.evaluate(()=>localStorage.clear());
      const result=await p.evaluate(inspect);
      if(result.issues.length)console.log(width,height,result.issues.join(', '));
      results.push(result);
    }
    console.log(safari?'WebKit':'Chrome',results.length,'sizes,',results[0].talks,'dialog lines, SMS pages:',[...new Set(results.map(r=>r.pages))]);
    if(errors.length)throw Error(errors[0]);
    if(results.some(r=>r.issues.length))process.exitCode=1;
  }finally{await browser.close();app.close()}
})().catch(e=>{console.error(e);process.exit(1)});
