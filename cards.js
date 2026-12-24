// The offline demo and the shared invitation never fall back to each other's data.
const cards = (() => {
  const shared = location.protocol !== 'file:' && document.querySelector('meta[name="shared"]');
  if(shared&&!shared.content)shared.content=location.hash.slice(1).split(/[?&#]/,1)[0].trim();
  const directoryKey = '402.demo.v1.cards';
  const lastKey = shared ? '402.shared.v1.last' : '402.demo.v1.last';
  let session = null, pendingCreate = null, inFlight = null, generation = 0;
  const failure = (code, message) => Object.assign(new Error(message), {code});
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const validId = id => typeof id === 'string' && /^0[1-8]$/.test(id);
  const validAvatar = avatar => typeof avatar === 'string' && (/^p[1-8]$/.test(avatar) ||
    (avatar.startsWith('rgb:') && avatar.length === 9220 && !/[^A-Za-z0-9+/]/.test(avatar.slice(4))));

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
  let preferredRoute=0;
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function request(body,key,path='/api/cards',onlyRoute=null){
    const room=shared.content;
    if(!room)throw failure('ROOM','邀请链接不完整，请打开群里的原链接。');
    const pictures=path==='/api/portraits';
    const headers={'X-Room-Key':room};
    if(key)headers.Authorization='Bearer '+key;
    if(body)headers['Content-Type']='application/json';
    const routes=[{url:shared.dataset.api+path,method:body?'POST':'GET',
      headers,body:body?JSON.stringify(body):undefined}];
    const backup=shared.dataset.backup;
    if(backup && shared.dataset.api)routes.push({url:backup,method:'POST',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({room,token:key,body,pictures})});
    const first=onlyRoute??preferredRoute;
    let timedOut=false;
    const attempts=onlyRoute!==null||body?.op==='vote'?1:2;
    for(let attempt=0;attempt<attempts;attempt++){
      const slot=(first+attempt)%routes.length;
      const {url,...options}=routes[slot];
      const ctl=new AbortController();
      const rescue=attempt>0||onlyRoute!==null;
      const deadline=pictures?(rescue||slot?29000:10000):(rescue?11500:4500);
      const timeout=setTimeout(()=>ctl.abort(),deadline);
      try{
        const response=await fetch(url,{...options,cache:'no-store',credentials:'omit',
          redirect:'error',signal:ctl.signal});
        const result=await response.json();
        if(response.ok || (body?.op==='vote' && response.status===409 && result.code==='STALE')){
          preferredRoute=slot;
          return result;
        }
        // A structured refusal (full room, bad invite or invalid input)
        // must be shown as-is. Only retry transient/transport failures.
        if(response.status<500 && result.message && result.code!=='RELAY'){
          throw failure(result.code||'SERVER',result.message);
        }
      }catch(error){
        if(typeof error.code==='string')throw error;
        timedOut ||= ctl.signal.aborted;
      }finally{clearTimeout(timeout)}
      if(attempt+1<attempts && routes.length===1)await pause(350);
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
      body?'还没收到保存结果，请重试。':timedOut?'读取通讯录超时，点重试。':'暂时连不上通讯录，请重试。');
  }
  async function list() {
    return shared ? request() : demoList();
  }
  async function write(op, input) {
    if (inFlight) throw failure('BUSY', '正在保存，请稍候。');
    if (op === 'claim' && !validId(input)) throw failure('ID', '请选择通讯录中的名片。');
    if (op === 'update' && (!session || input?.id !== session.id)) throw failure('AUTH', '请先认领名片。');
    const data = op === 'claim' ? {id:input} : profile(input);
    if (op === 'update') data.id = session.id;
    const turn = generation;
    inFlight = op;
    try {
      let key = null, card;
      if (shared) {
        if (op === 'create') key = pendingCreate ??= token();
        if (op === 'claim') key = token();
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
      } else {
        card = await demoWrite(op, data);
      }
      if (turn !== generation) throw failure('AUTH', '身份已切换，请重新认领。');
      if (op === 'update') {
        session.pending = null;
      } else {
        pendingCreate = null;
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
    session = pendingCreate = inFlight = null;
    if (shared && key) await request({op:'signOut'}, key).catch(() => {});
  }
  async function portraits(){
    if (window.portraits) return window.portraits;
    if (shared) return request(null, null, '/api/portraits');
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
  return {list, last, signOut, portraits, shared:!!shared, receipt:token,
    progress:(attempt,roster=false)=>poll({op:'progress',profile:true,roster,topic:attempt?.topic,receipt:attempt?.receipt}),
    vote:attempt=>poll({op:'vote',...attempt}),
    create:input => write('create', input),
    claim:id => write('claim', id), update:input => write('update', input)};
})();
