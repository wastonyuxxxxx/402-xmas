// The public page never loads the shared API client. Both activities stay in this tab.
const cards = (() => {
  // Drop any old invitation fragment without reading its contents.
  if (location.protocol!=='file:') history.replaceState(null,'',location.pathname+location.search);
  // A history snapshot may predate a reset in the other mode.
  window.addEventListener('pageshow',event=>{
    if (event.isTrusted && event.persisted) location.reload();
  });
  const voteMode = new URLSearchParams(location.search).get('mode') === 'vote';
  const prefix = 'xmas.sandbox.v1.';
  const key = prefix + (voteMode ? 'vote' : 'letter');
  const ids = ['a07','a01','a02','a03','a04','a05','a06','a08'];
  const names = ['小松果','姜饼','薄荷糖','小橘子','栗子','糖霜','松针','雪团'];
  const number = i => String(i + 1).padStart(2, '0');
  const initial = () => ({
    rows: voteMode ? names.map((name,i)=>({id:number(i),name,avatar:'p'+(i+1)})) : [],
    last: null, answers: {}
  });
  // A blocked store must not prevent play. Never reuse another version's storage.
  let state = initial(), active = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (Array.isArray(saved?.rows) && saved.rows.length <= 8 && saved.answers &&
        (!voteMode || saved.rows.length === 8) && saved.rows.every((c,i)=>
          c?.id===number(i) && typeof c.name==='string' && c.name.trim() &&
          typeof c.avatar==='string' && /^(p[1-8]|rgb:[a-zA-Z0-9+/]{9216})$/.test(c.avatar))) {
      state = saved;
    }
  } catch {}
  function save() {
    try { sessionStorage.setItem(key, JSON.stringify(state)); } catch {}
  }
  document.querySelector(voteMode?'#vote-mode':'#letter-mode').setAttribute('aria-current','page');
  document.querySelector('#reset-demo').onclick=()=>{
    try {
      for (const name of ['letter','vote']) sessionStorage.removeItem(prefix+name);
    } catch {}
    location.reload();
  };
  const copyRows = () => state.rows.map(c=>({...c}));
  const error = (code,message) => Object.assign(new Error(message),{code});
  const find = id => state.rows.find(c=>c.id===id);
  function progress(attempt,roster=false) {
    const card = find(active);
    if (!card) throw error('AUTH','请重新认领名片。');
    const done = state.answers[active] || {};
    const next = ids.find(id=>!done[id]) || null;
    const result = {phase:'open',total:ids.length,completed:ids.filter(id=>done[id]).length,next,name:card.name};
    if (attempt) result.accepted = done[attempt.topic] === attempt.receipt;
    if (roster) result.cards = copyRows();
    return result;
  }
  function claim(id) {
    const card=find(id);
    if (!card) throw error('MISSING','请重新选择名片。');
    state.last=active=id;
    save();
    return voteMode ? {...card,progress:progress()} : {...card};
  }
  function profile({name,avatar}) {
    if (!name.trim() || lcd.splitName(name).length > lcd.nameLimit) throw error('NAME','请检查昵称。');
    if (!/^(p[1-8]|rgb:[a-zA-Z0-9+/]{9216})$/.test(avatar)) throw error('AVATAR','请选择头像。');
    return {name:name.trim(),avatar};
  }
  return {
    shared:voteMode, entryPhase:()=>voteMode?'open':'ready',
    last:()=>state.last, list:async()=>copyRows(), recent:()=>null, forgetBook(){},
    portraits:async()=>window.portraits, saveLCD(){},
    claim:async id=>claim(id), signOut:async()=>{active=null},
    async create(data) {
      if (state.rows.length >= 8) throw error('FULL','请认领已有名片。');
      const id=number(state.rows.length);
      state.rows.push({id,...profile(data)});
      return claim(id);
    },
    async update(data) {
      if (data.id!==active || !find(active)) throw error('AUTH','请重新认领名片。');
      const card=Object.assign(find(active),profile(data));
      save();
      return {...card};
    },
    receipt:()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
    progress:async (...args)=>progress(...args),
    async vote(attempt) {
      const current=progress(attempt);
      if (attempt.topic!==current.next || !current.next) return current;
      if (attempt.target!==null && !find(attempt.target)) throw error('MISSING','请重新选择。');
      // Keep only completion receipts. There is no shared tally in the static demo.
      (state.answers[active]??={})[attempt.topic]=attempt.receipt;
      save();
      return progress(attempt);
    }
  };
})();
