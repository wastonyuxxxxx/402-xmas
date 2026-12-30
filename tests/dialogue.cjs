const {mockRoom}=require('./fixtures.cjs');
// Browser test with a published-format text file. All HTTP stays in the fixture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {parse}=require('../dialogue.js');
const {webkit,chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const doc=fs.readFileSync(path.join(root,'dialogue.txt'),'utf8');
const local=mockRoom;
const base='https://pages.test/402-xmas/';
const entry=parse(doc);
assert.equal(entry.first.notice.length,3);
assert.deepEqual(Object.keys(entry.second.questions),['a07','a01','a02','a03','a04','a05','a06','a08']);
assert.deepEqual(parse('\uFEFF'+doc.replaceAll('\n','\r\n')),entry);
assert.throws(()=>parse(doc.replace('【开场】','【插话一】')));
assert.throws(()=>parse(doc.replace('【来信一】','')));
assert.throws(()=>parse(doc.replace('选人后','')));
const update=doc.replace(entry.first.intro[0][1],'今晚跳几支舞？')
 .replace(entry.first.notice[0].text.split('\n')[0],'嗨，{{name}}，桌上有糖。')
 .replace(entry.second.questions.a08.heart,'哪杯最好喝？')
 .replace(entry.second.questions.a07.passed[0][1],'明年穿什么？');
assert.notEqual(doc,update);
const revision=parse(update);
assert.equal(revision.second.questions.a07.passed[0][1],'明年穿什么？');
async function check(engine){
 const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
 try{
 const p=await browser.newPage({viewport:{width:375,height:667},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];let reads=0,draft=update;
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.href===base)return r.fulfill({body:local,contentType:'text/html'});
   if(u.href===base+'dialogue.txt'){
     reads++;
     return draft===null?r.abort():r.fulfill({body:draft,contentType:'text/plain; charset=utf-8'});
   }
   if(u.pathname==='/api/cards'&&r.request().method()==='GET')return r.fulfill({json:[],headers:{'access-control-allow-origin':new URL(base).origin}});
   return r.abort();
 });
 async function load(){
   await p.goto(base,{waitUntil:'domcontentloaded'});
   await p.evaluate(()=>dialogueReady);
   return p.evaluate(()=>[story.intro[0][1],topics.questions.a08.heart]);
 }
 const result=['今晚跳几支舞？','哪杯最好喝？'];
 assert.deepEqual(await load(),result);
 await p.tap('#pickup');
 await p.waitForSelector('#dialog:not(.typing)');
 assert.equal(await p.innerText('#speech'),result[0]);
 await p.tap('#skip-lines');
 await p.evaluate(()=>{me={id:'01',name:'松子'};waitPhone('notice')});
 await p.tap('#pickup[data-target=phone]');
 await p.waitForSelector('.sms-copy');
 assert.match(await p.innerText('.sms-copy'),/嗨，松子，桌上有糖。/);
 draft=doc.replace('【插话一】','【来信二】');
 assert.deepEqual(await load(),result);
 draft=null;
 assert.deepEqual(await load(),result);
 draft=doc;
 assert.deepEqual(await load(),[entry.first.intro[0][1],entry.second.questions.a08.heart]);
 assert.equal(reads,4);assert.deepEqual(errors,[]);
 console.log(engine.name(),'只改文本，开场、来信、投票同步。坏稿和断网回退，再次发布恢复。');
 }finally{await browser.close()}
}
(async()=>{await check(webkit);await check(chromium)})().catch(e=>{console.error(e);process.exitCode=1});
