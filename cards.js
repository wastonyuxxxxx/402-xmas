// The offline demo and the shared invitation never fall back to each other's data.
const cards = (() => {
  const shared = location.protocol !== 'file:' && document.querySelector('meta[name="shared"]');
  if(shared) shared.content=location.hash.slice(1);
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
  async function request(body, key, path='/api/cards') {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const headers = {'X-Room-Key':shared.content};
    if (key) headers.Authorization = 'Bearer ' + key;
    if (body) headers['Content-Type'] = 'application/json';
    try {
      const response = await fetch(shared.dataset.api + path, {
        method:body ? 'POST' : 'GET', headers, cache:'no-store',
        body:body ? JSON.stringify(body) : undefined, signal:controller.signal
      });
      const result = await response.json();
      if (!response.ok) throw failure(result.code || 'SERVER', result.message || '通讯录暂时不可用，请重试。');
      return result;
    } catch (error) {
      if (typeof error.code === 'string') throw error;
      throw failure('NETWORK', '网络连接中断，请检查网络后重试。');
    } finally { clearTimeout(timeout); }
  }
  async function list() {
    return shared ? request() : demoList();
  }
  async function write(op, input) {
    if (inFlight) throw failure('BUSY', '正在保存，请稍候。');
    if (op === 'claim' && !validId(input)) throw failure('ID', '请选择通讯录中的名片。');
    if (op === 'update' && !session) throw failure('AUTH', '请先认领名片。');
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
        session = {id:card.id, key, revision:0};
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
  return {list, last, signOut, portraits, create:input => write('create', input),
    claim:id => write('claim', id), update:input => write('update', input)};
})();
