// The offline demo and the shared invitation never fall back to each other's data.
const cards = (() => {
  const shared = location.protocol !== 'file:' && document.querySelector('meta[name="shared"]');
  if(shared&&!shared.content)shared.content=location.hash.slice(1).split(/[?&#]/,1)[0].trim();
  if(shared&&!shared.content&&shared.dataset.public==='demo')shared.content='abc'.repeat(12);
  const directoryKey = 'xmas.demo.v1.cards';
  const lastKey = shared ? 'xmas.shared.v1.last' : 'xmas.demo.v1.last';
  let session = null, pendingCreate = null, pendingClaim = null, inFlight = null, generation = 0;
  const failure = (code, message) => Object.assign(new Error(message), {code});
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const validId = id => typeof id === 'string' && /^0[1-8]$/.test(id);
  const validAvatar = avatar => typeof avatar === 'string' && (/^p[1-8]$/.test(avatar) ||
    (avatar.startsWith('rgb:') && avatar.length === 9220 && !/[^A-Za-z0-9+/]/.test(avatar.slice(4))));
  const publicBook=shared&&shared.dataset.public==='demo'&&shared.content==='abc'.repeat(12);
  const validList=rows=>Array.isArray(rows)&&rows.length<=8&&
    rows.every(c=>validId(c?.id)&&typeof c.name==='string'&&c.name.trim()&&validAvatar(c.avatar))&&
    new Set(rows.map(c=>c.id)).size===rows.length;
  const cacheKey='xmas.book.sandbox.v2',ttl=15*60*1000;
  function forgetBook(){
    if(publicBook)try{localStorage.removeItem(cacheKey)}catch{}
  }
  function recent(){
    if(!publicBook)return null;
    try{
      const saved=JSON.parse(localStorage.getItem(cacheKey));
      const age=Date.now()-saved?.at;
      if(age>=0&&age<ttl&&validList(saved.rows)){
        if(!entryPhase&&['open','closed'].includes(saved.phase))entryPhase=saved.phase;
        return saved.rows;
      }
    }catch{}
    forgetBook();
    return null;
  }
  // Only the public fields visible on a card, never claim tokens or votes.
  function remember(rows){
    if(!publicBook||!validList(rows))return;
    if(!rows.length)return forgetBook();
    try{localStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),phase:entryPhase,
      rows:rows.map(({id,name,avatar})=>({id,name,avatar}))}))}catch{}
  }

  function profile(input) {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) throw failure('NAME', '请输入昵称。');
    if (lcd.splitName(name).length>lcd.nameLimit) throw failure('NAME', '昵称最多 10 个字。');
    if (!validAvatar(input.avatar)) throw failure('AVATAR', '请选择头像。');
    return {name, avatar:input.avatar};
  }
  function last() {
    try {
      const id = localStorage.getItem(lastKey);
      return validId(id) ? id : null;
    } catch { return null; }
  }
  function demoList() {
    try {
      const list = JSON.parse(localStorage.getItem(directoryKey) || '[]');
      if (!Array.isArray(list) || list.some(c => !validId(c.id) || !validAvatar(c.avatar) || !c.name)) {
        throw new Error();
      }
      return list;
    } catch {
      throw failure('STORAGE', '无法读取本机通讯录，请检查浏览器的存储权限。');
    }
  }
  function demoWrite(op, data) {
    const save = () => {
      const list = demoList();
      if (op === 'create' && list.length >= 8) {
        throw failure('FULL', '通讯录已满，请认领已有名片。');
      }
      const id = op === 'create' ? String(list.length + 1).padStart(2,'0') : data.id;
      let card = list.find(item => item.id === id);
      if (op === 'create') {
        card = {id};
        list.push(card);
      }
      if (!card) throw failure('MISSING', '找不到这张名片，请返回通讯录。');
      if (op === 'claim') return card;
      Object.assign(card, profile(data));
      try { localStorage.setItem(directoryKey, JSON.stringify(list)); }
      catch { throw failure('STORAGE', '名片未保存，请检查本机存储空间和权限。'); }
      return card;
    };
    return navigator.locks ? navigator.locks.request(directoryKey, save) : save();
  }
  // Never change clients, claim tokens or edit revisions on a network retry.
  // A response may be lost after the server has already committed the write.
  let preferredRoute=0,entryPhase=null;
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  // A slow connection can still finish. Start the other read without
  // cancelling the original. Stop the losing fetches only after valid JSON.
  function firstRead(send,first,count,pictures){
    const slots=count===2?[first,1-first]:[first];
    if(!pictures)slots.push(0);
    const controllers=new Set();
    return new Promise(resolve=>{
      let next=0,timer,finished=false;
      function finish(packet){
        finished=true;
        clearTimeout(timer);
        for(const controller of controllers)controller.abort();
        resolve(packet);
      }
      function start(){
        clearTimeout(timer);
        const slot=slots[next++],controller=new AbortController();
        controllers.add(controller);
        if(next<slots.length)timer=setTimeout(start,next===1&&count===2?(pictures?2200:550):5100);
        send(slot,controller,pictures?26000:next===1?15500:10500).then(packet=>{
          controllers.delete(controller);
          if(finished)return;
          if(packet)return finish(packet);
          if(controllers.size)return;
          if(next===slots.length||!navigator.onLine)return finish(null);
          clearTimeout(timer);
          timer=setTimeout(start,next===1&&count===2?0:400);
        });
      }
      start();
    });
  }
  async function request(body,key,path='/api/cards',onlyRoute=null,art=''){
    const room=shared.content;
    if(!room)throw failure('ROOM','邀请链接不完整，请打开群里的原链接。');
    const pictures=path==='/api/portraits';
    const headers={'X-Room-Key':room};
    if(key)headers.Authorization='Bearer '+key;
    if(body)headers['Content-Type']='application/json';
    // The public Pages client sends its session in the HTTPS body, never
    // in a URL. This avoids preflight on the direct route as well as the relay.
    const simple=!body&&publicBook;
    const mobile=body&&publicBook&&shared.dataset.api&&shared.dataset.backup;
    const entry=!body&&!pictures;
    const query=simple?'?room=demo'+(art?'&art='+art:entry?'&entry=1':''):entry?'?entry=1':'';
    const routes=[mobile?{url:shared.dataset.api+path+'?room=demo',method:'POST',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,session:key})}:
      {url:shared.dataset.api+path+query,method:body?'POST':'GET',
      headers:simple?{}:headers,body:body?JSON.stringify(body):undefined}];
    const backup=shared.dataset.backup;
    if(backup && shared.dataset.api)routes.push({url:backup,method:'POST',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({room,token:key,body,pictures,entry:entry||undefined,art:publicBook&&pictures?art:undefined})});
    const first=onlyRoute??preferredRoute;
    let timedOut=false;
    async function send(slot,ctl,deadline){
      const {url,...options}=routes[slot];
      const timeout=setTimeout(()=>ctl.abort(),deadline);
      try{
        const response=await fetch(url,{...options,cache:art==='lcd1'&&!slot?'default':'no-store',credentials:'omit',
          redirect:'error',signal:ctl.signal});
        const result=await response.json();
        if(response.ok || (body?.op==='vote' && response.status===409 && result.code==='STALE')){
          if(entry){
            // Accept the old array during a rolling deployment, but do not
            // let a malformed packet cancel the other route.
            if(Array.isArray(result))return validList(result)?{slot,result}:null;
            if(!validList(result?.cards)||!['ready','open','closed','cleared'].includes(result.phase))return null;
          }
          if(body?.op==='progress'&&(!['ready','open','closed'].includes(result?.phase)||
             (body.roster&&!validList(result.cards))))return null;
          if(['create','claim','update'].includes(body?.op)&&
              (!validList([result])||(body.id&&result.id!==body.id)))return null;
          if(body?.op==='vote'&&(!['ready','open','closed'].includes(result?.phase)||
              typeof result.accepted!=='boolean'))return null;
          if(pictures){
            const ids=art.startsWith('p')?[art]:Array.from({length:8},(_,i)=>'p'+(i+1));
            const compact=art==='lcd1'&&ids.every(id=>/^[A-Za-z0-9+/]{3840}$/.test(result?.lcd?.[id]));
            if(!compact&&!ids.every(id=>result?.[id]?.startsWith('data:image/webp;base64,')))return null;
          }
          return {slot,result};
        }
        // A structured refusal (full room, bad invite or invalid input)
        // must be shown as-is. Only retry transient/transport failures.
        if(mobile&&!slot&&response.status===403&&result.code==='ROOM')return null;
        if(response.status<500 && result.message && result.code!=='RELAY'){
          return {error:failure(result.code||'SERVER',result.message)};
        }
      }catch{
        timedOut ||= ctl.signal.aborted;
      }finally{clearTimeout(timeout)}
      return null;
    }
    let packet;
    if(onlyRoute===null&&(!body||body.op==='progress')){
      packet=await firstRead(send,first,routes.length,pictures);
    }else{
      // Never race a mutation. For a vote we still check its receipt first.
      const claim=body.op==='claim'&&routes.length===2;
      const attempts=onlyRoute!==null||body.op==='vote'?1:claim?3:2;
      for(let i=0;i<attempts&&!packet;i++){
        if(i&&(routes.length===1||i===2))await pause(350);
        const deadline=claim?[4500,5500,6500][i]:i||onlyRoute!==null?11500:9000;
        packet=await send((first+i)%routes.length,new AbortController(),deadline);
      }
    }
    if(packet){
      if(packet.error)throw packet.error;
      if(!pictures)preferredRoute=packet.slot;
      return packet.result;
    }
    if(!navigator.onLine)throw failure('OFFLINE','手机已离线，请联网后重试。');
    if(body?.op==='vote' && routes.length===2 && onlyRoute===null){
      // A timeout may follow a successful write. Check its receipt on the
      // other route before replaying the exact same attempt, at most once.
      const other=1-first;
      const state=await request({op:'progress',topic:body.topic,receipt:body.receipt},key,path,other);
      if(state.accepted || state.next!==body.topic || state.phase!=='open')return state;
      return request(body,key,path,other);
    }
    throw failure('NETWORK',pictures?'头像暂时读不到，请重试。':
      body?.op==='claim'?'还没确认身份，点重试继续。':
      body?'还没收到保存结果，请重试。':timedOut?'读取通讯录超时，点重试。':'暂时连不上通讯录，请重试。');
  }
  let reading=null;
  function list() {
    if(!shared)return Promise.resolve().then(demoList);
    if(!reading){
      const current=request().then(result=>{
        const data=Array.isArray(result)?result:result.cards;
        if(reading===current){
          if(result.phase)entryPhase=result.phase;
          remember(data);
        }
        return data;
      }).catch(error=>{
        if(error.code==='ROOM'||error.code==='DENIED')forgetBook();
        throw error;
      }).finally(()=>{if(reading===current)reading=null});
      reading=current;
    }
    return reading;
  }
  async function write(op, input, expected) {
    if (inFlight) throw failure('BUSY', '正在保存，请稍候。');
    if (op === 'claim' && !validId(input)) throw failure('ID', '请选择通讯录中的名片。');
    if (op === 'update' && (!session || input?.id !== session.id)) throw failure('AUTH', '请先认领名片。');
    const data = op === 'claim' ? {id:input} : profile(input);
    if(shared&&op!=='update')data.withProgress=true;
    if(shared&&op==='claim'&&expected)data.expected=profile(expected);
    if (op === 'update') data.id = session.id;
    const turn = generation;
    inFlight = op;
    try {
      let key = null, card;
      if (shared) {
        if (op === 'create') key = pendingCreate ??= token();
        if (op === 'claim') {
          // A late successful response and a manual retry must refer to
          // the same claim. Re-selecting a different identity starts anew.
          if(pendingClaim?.id!==input)pendingClaim={id:input,key:token()};
          key=pendingClaim.key;
        }
        if (op === 'update') {
          key = session.key;
          // An edit whose response was lost must replay the same revision.
          const pending = session.pending;
          if (!pending || pending.name !== data.name || pending.avatar !== data.avatar) {
            session.pending = {...data, revision:++session.revision};
          }
          data.revision = session.pending.revision;
        }
        card = await request({op, ...data}, key);
        if(op==='claim'&&data.expected&&
            (data.expected.name!==card.name||data.expected.avatar!==card.avatar)){
          // Older servers may not yet compare the preview. Don't switch to
          // a different name or picture without showing it for confirmation.
          request({op:'signOut'},key).catch(()=>{});
          throw failure('CHANGED','名片有更新，请重新选择。');
        }
      } else {
        card = await demoWrite(op, data);
      }
      if (turn !== generation) throw failure('AUTH', '身份已切换，请重新认领。');
      reading=null;
      if(shared&&publicBook){
        const previous=recent();
        if(previous){
          const other=previous.filter(row=>row.id!==card.id);
          remember([...other,card].sort((a,b)=>Number(a.id)-Number(b.id)));
        }else if(op==='create'&&card.id==='01')remember([card]);
      }
      if (op === 'update') {
        session.pending = null;
      } else {
        pendingCreate = pendingClaim = null;
        const previous = session?.key;
        session = {id:card.id, key, revision:0};
        if (shared && previous && previous !== key) request({op:'signOut'}, previous).catch(() => {});
        // Saving an optional device hint must not turn a successful create into a retry.
        try { localStorage.setItem(lastKey, card.id); } catch {}
      }
      return card;
    } finally {
      if (turn === generation) inFlight = null;
    }
  }
  async function signOut() {
    const key = session?.key;
    generation++;
    session = pendingCreate = pendingClaim = inFlight = null;
    if (shared && key) await request({op:'signOut'}, key).catch(() => {});
  }
  const artKey='xmas.lcd.sandbox.v2';
  function saveLCD(tiles){
    if(publicBook)try{
      localStorage.setItem(artKey,JSON.stringify({at:Date.now(),tiles}));
    }catch{}
  }
  async function portraits(art='lcd1'){
    if (window.portraits) return window.portraits;
    if(publicBook&&art==='lcd1')try{
      const saved=JSON.parse(localStorage.getItem(artKey));
      const age=Date.now()-saved?.at;
      if(age>=0&&age<86400000&&Array.from({length:8},(_,i)=>saved.tiles?.['p'+(i+1)])
        .every(s=>typeof s==='string'&&/^[A-Za-z0-9+/]{3840}$/.test(s)))return {lcd:saved.tiles,local:true};
      localStorage.removeItem(artKey);
    }catch{}
    if (shared) return request(null, null, '/api/portraits',null,publicBook?art:'');
    throw failure('BUILD', '请用打包后的邀请函打开。');
  }
  async function poll(body){
    if(!session?.key)throw failure('AUTH','当前名片已切换，请重新确认身份。');
    const active=session;
    const result=await request(body,active.key);
    if(active!==session)throw failure('AUTH','当前名片已切换，请重新确认身份。');
    if(!['ready','open','closed'].includes(result.phase))throw failure('NETWORK','还没收到保存结果。再试一次？');
    return result;
  }
  return {list, recent, forgetBook, last, signOut, portraits, saveLCD, shared:!!shared, receipt:token,
    entryPhase:()=>entryPhase,
    progress:(attempt,roster=false)=>poll({op:'progress',profile:true,roster,topic:attempt?.topic,receipt:attempt?.receipt}),
    vote:attempt=>poll({op:'vote',...attempt}),
    create:input => write('create', input),
    claim:(id,expected) => write('claim', id,expected), update:input => write('update', input)};
})();
