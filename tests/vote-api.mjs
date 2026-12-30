import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {database} from '../server/server.mjs';
import {handleCards} from '../server/contacts-api.mjs';
import {handleDesk} from '../server/poll-api.mjs';
const random=()=>randomBytes(32).toString('hex');
const ids=['a07','a01','a02','a03','a04','a05','a06','a08'];
const guests=Array.from({length:8},random),host=random();
const num=i=>'0'+(i+1);
async function run(enabled,early=false,initial=null) {
  const db=database();
  async function call(desk,key,body,status=200){
    const req=new Request('http://localhost/api/'+(desk?'desk':'cards'),{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+key},body:JSON.stringify(body)});
    const r=await(desk?handleDesk(req,db,host):handleCards(req,db));
    const data=await r.json();
    assert.equal(r.status,status,JSON.stringify([data,body]));
    return data;
  }
  const desk=(body,status)=>call(true,host,body,status);
  const guest=(key,op,params={},status)=>call(false,key,{op,...params},status);
  const open={op:'open',confirm:true,enabled:[...enabled].reverse()};
  const close={op:'close',confirm:true},clear={op:'clear',confirm:true};
  const cast=(topic,target)=>({topic,target,receipt:random()});
  const first=guests[0],retry=cast(enabled[0],'01');
  if(initial!==null){
    const join=i=>guest(guests[i],'create',{name:'来宾'+i,avatar:'p1',withProgress:true});
    for(let i=0;i<initial;i++)await join(i);
    assert.equal((await desk(open)).phase,'open');
    if(!initial)assert.equal((await join(0)).progress.next,enabled[0]);
    assert.equal((await guest(first,'vote',retry)).accepted,true);
    const size=Math.max(initial,1);
    assert.equal((await desk()).questions[0].missing,size-1);
    if(size<8){
      assert.equal((await join(size)).progress.next,enabled[0]);
      const q=(await desk()).questions[0];
      assert.equal(q.valid,1);assert.equal(q.missing,size);
    }
    const joining={name:'迟到',avatar:'p1',withProgress:true};
    if(size>=7)assert.equal((await guest(random(),'create',joining,409)).code,'FULL');
    await desk(close);
    assert.equal((await guest(random(),'create',joining,409)).code,'CLOSED');
    await desk(clear);
    assert.equal((await guest(random(),'create',joining,409)).code,'CLOSED');
    db.raw.close();
    return;
  }
  await call(true,first,undefined,403);
  await call(true,first,open,403);
  await guest(first,'progress',{},401);
  await guest(first,'vote',retry,401);
  for(const [i,key] of guests.entries()){
    const card=await guest(key,'create',{name:'同名',avatar:'p1',withProgress:i===0});
    assert.equal(card.id,num(i));
    if(!i)assert.deepEqual(card.progress,await guest(key,'progress'));
    else assert.equal(card.progress,undefined);
  }
  const edit={op:'editCard',confirm:true,id:'08',previous:{name:'同名',avatar:'p1'},name:'  暖暖  ',avatar:'p8'};
  await call(true,first,edit,403);
  await call(false,first,edit,400);
  for(const invalid of [{id:'00'},{id:'09'},{confirm:false},{name:'  '},{name:'一二三四五六七八九十冬'},{avatar:'p9'},{previous:null}]){
    await desk({...edit,...invalid},400);
  }
  const renamed=await desk(edit);
  assert.deepEqual(renamed.cards[7],{id:'08',name:'暖暖',avatar:'p8'});
  assert(renamed.cards.slice(0,7).every(c=>c.name==='同名'));
  assert.deepEqual(await desk(edit),renamed);
  await desk({...edit,name:'旧页面覆盖'},409);
  const synced=await guest(guests[7],'progress',{profile:true,roster:true});
  assert.equal(synced.name,'暖暖');
  assert.deepEqual(synced.cards,renamed.cards);
  await desk({...open,confirm:false},400);
  await desk({...open,enabled:[]},400);
  await desk({...open,enabled:['a01','a01']},400);
  await desk({...open,enabled:['a09']},400);
  await guest(first,'vote',retry,409);
  assert.equal((await guest(first,'progress')).phase,'ready');
  assert.equal((await desk(open)).phase,'open');
  await desk(open,409);await desk(clear,409);
  await guest(first,'vote',cast('a01','09'),400);
  await guest(first,'vote',cast('a02','02'),409);
  if(early)await guest(first,'vote',cast('a03','03'),409);
  assert.equal((await guest(first,'progress')).next,enabled[0]);
  const other=random();
  const claim={id:'01',expected:{name:'同名',avatar:'p1'},withProgress:true};
  const changed=await guest(other,'claim',{...claim,id:'08'},409);
  assert.equal(changed.code,'CHANGED');
  await guest(other,'progress',{},401);
  const received=await guest(other,'claim',claim);
  assert.deepEqual(received.progress,await guest(other,'progress'));
  for(const [i,topic] of enabled.entries()){
    await Promise.all(guests.map(async (key,n)=>{
      if(early && i===2 && n>=3)return;
      const target=i===1?null:i===2&&n===2?null:i===0?n<4?'01':'02':num(n);
      const answer=n===0&&i===0?retry:cast(topic,target);
      const [ok,again]=await Promise.all([guest(key,'vote',answer),guest(key,'vote',answer)]);
      for(const r of [ok,again]){
        assert.deepEqual(r,{accepted:true,completed:i+1,next:enabled[i+1]||null,total:enabled.length,phase:'open'});
      }
      const duplicate=await guest(n===0?other:key,'vote',cast(topic,'04'),409);
      assert.equal(duplicate.accepted,false);
      const state=await guest(key,'progress',{topic,receipt:answer.receipt});
      assert.deepEqual(state,ok);
    }));
    if(i===0){
      const switchTo=(previous,enabled,status)=>desk({op:'setTopics',previous,enabled,confirm:true},status);
      const firstThree=enabled.slice(0,3);
      await switchTo(enabled,firstThree);
      const paused=await switchTo(firstThree,[]);
      assert.equal(paused.questions[0].answers['01'],'01');
      assert.equal(paused.questions[0].valid,8);
      assert.deepEqual(await guest(first,'progress'),{phase:'open',total:0,completed:0,next:null});
      await guest(first,'vote',cast(enabled[1],'01'),409);
      await switchTo(firstThree,enabled,409);
      await switchTo([],[enabled[2]]);
      assert.equal((await guest(first,'progress')).next,enabled[2]);
      await switchTo([enabled[2]],enabled);
      await guest(first,'vote',cast(enabled[0],'07'),409);
      await guest(first,'update',{revision:1,name:'新名字',avatar:'p4'});
      assert.equal((await guest(other,'progress')).next,enabled[1]);
      assert.equal((await guest(other,'progress',{topic,receipt:random()})).accepted,false);
    }
    if(early&&i===2)break;
  }
  const results=await desk();
  assert.deepEqual(results.questions.filter(q=>q.enabled).map(q=>q.id),enabled);
  assert.equal(results.cards[0].name,'新名字');
  assert.equal(results.questions[0].answers['01'],'01');
  assert.deepEqual(results.questions[0].leaders,['01','02']);
  assert.deepEqual(results.questions[1].leaders,[]);
  assert.equal(results.questions[1].abstain,8);
  for(const q of results.questions){
    if(!q.enabled)assert.equal(q.missing,8);
    assert.equal(q.valid+q.abstain+q.missing,8);
    assert.equal(Object.values(q.counts).reduce((a,b)=>a+b,0),q.valid);
  }
  const count=early?19:64;
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM room_ballots').get().n,count);
  const frozen=await desk(close);
  const again=await guest(random(),'claim',{...claim,expected:results.cards[0]});
  assert.deepEqual(again.progress,await guest(first,'progress'));
  await desk(open,409);
  await guest(guests[7],'vote',cast(early?enabled[2]:'a07','02'),409);
  assert.equal((await guest(first,'progress',retry)).accepted,true);
  assert.deepEqual(await desk(),frozen);
  const after=await desk({...edit,previous:renamed.cards[7],name:'松针'});
  assert.equal(after.cards[7].name,'松针');
  assert.deepEqual(after.questions,frozen.questions);
  assert.equal(frozen.questions.filter(q=>q.enabled)[2].missing,early?5:0);
  await guest(first,'signOut');
  await guest(first,'progress',{},401);
  await desk({...clear,confirm:false},400);
  assert.equal((await desk(clear)).phase,'cleared');
  await desk(edit,409);
  for(const name of ['room_cards','room_claims','room_ballots'])
    assert.equal(db.raw.prepare('SELECT count(*) AS n FROM '+name).get().n,0);
  await guest(guests[2],'progress',{},401);
  await guest(random(),'create',{name:'失序重试',avatar:'p1'},409);
  db.raw.close();
  console.log('通过',enabled.join(' → '),count+' 条唯一记录，权限、重试、统计、收笔和清理。');
}
for(let n=0;n<=8;n++)await run(ids,false,n);
console.log('0–8 张名片开票、单人投票、晚到补建及动态统计通过。');
await run(ids);
await run(['a07','a01','a02','a05','a06'],true);
