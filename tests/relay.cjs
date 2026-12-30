// Offline transport regression. No network or credentials.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto').webcrypto;
const code = fs.readFileSync(require.resolve('../cards.js'),'utf8');
const primary = 'https://direct.test', backup = 'https://relay.test/';
function client(fetch) {
  const meta = {dataset:{api:primary,backup}};
  return vm.runInNewContext(code+'\ncards;', {
    crypto, fetch, setTimeout, clearTimeout, AbortController, navigator:{onLine:true},
    location:{protocol:'https:',hash:'#'+'0'.repeat(36)},document:{querySelector:()=>meta}
  });
}
async function checkClaimRetry(){
  const keys=[],routes=[];
  const meta={content:'abc'.repeat(12),dataset:{api:primary,backup,public:'demo'}};
  const card={id:'01',name:'松子',avatar:'p2'};
  const fetch=async(url,options)=>{
    const via=url===backup;
    const payload=JSON.parse(options.body);
    const key=via?payload.token:payload.session;
    const data=via?payload.body:payload;
    keys.push(key);routes.push(via?'relay':'direct');
    assert.equal(options.headers['Content-Type'],'text/plain;charset=UTF-8');
    assert.equal(options.headers.Authorization,undefined);
    assert.equal(data.op,'claim');
    assert(!url.includes(key));
    // Server has accepted the session, but the first three replies are lost.
    if(keys.length<=3)throw TypeError('lost response');
    return Response.json({...card,progress:{phase:'open',total:3,completed:0,next:'a07'}});
  };
  const c=vm.runInNewContext(code+'\ncards;',{
    crypto,fetch,setTimeout,clearTimeout,AbortController,navigator:{onLine:true},
    lcd:{nameLimit:10,splitName:s=>Array.from(s)},
    location:{protocol:'https:',hash:''},document:{querySelector:()=>meta}
  });
  await assert.rejects(c.claim(card.id,card),e=>e.code==='NETWORK');
  assert.equal((await c.claim(card.id,card)).progress.next,'a07');
  assert.deepEqual(routes,['direct','relay','direct','direct']);
  assert.equal(new Set(keys).size,1);
  console.log('认领回执丢失后自动切换、手动重试沿用同一凭证。');
}
async function test(mode){
  const calls=[];
  let saved=false, claim, receipt;
  const c=client(async (url,opts)=>{
    const via=url===backup;
    const packet=via?JSON.parse(opts.body):null;
    const data=via?packet.body:JSON.parse(opts.body);
    const key=via?packet.token:opts.headers.Authorization.slice(7);
    calls.push((via?'relay ':'direct ')+data.op);
    if(data.op==='claim'){
      claim=key;
      return Response.json({id:'01',name:'来宾',avatar:'p1'});
    }
    assert.equal(key,claim);
    if(data.op==='vote'&&!via){
      receipt=data.receipt;
      if(mode==='denied')return Response.json({code:'AUTH',message:'请重新认领。'},{status:401});
      saved=mode==='lost'||mode==='malformed';
      if(mode==='malformed')return Response.json({ok:true});
      throw TypeError('offline');
    }
    assert(via);
    assert.equal(data.receipt,receipt);
    if(data.op==='vote'){
      assert.equal(saved,false);
      assert.equal(data.target,'03');
      saved=true;
    }
    return Response.json({accepted:saved,completed:Number(saved),phase:'open',next:saved?'a02':'a01'});
  });
  await c.claim('01');
  const result=c.vote({topic:'a01',target:'03',receipt:c.receipt()});
  if(mode==='denied')await assert.rejects(result,e=>e.code==='AUTH');
  else assert((await result).accepted);
  assert.deepEqual(calls,['direct claim','direct vote',
    ...(mode==='denied'?[]:['relay progress']),...(mode==='offline'?['relay vote']:[])]);
}
(async()=>{
  await checkClaimRetry();
  for(const mode of ['lost','malformed','offline','denied'])await test(mode);
  console.log('回执丢失只核对，提交前掉线只补发一次，明确拒绝不重试。');
})().catch(e=>{console.error(e);process.exitCode=1});
