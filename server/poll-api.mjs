import {profileError} from './profile.mjs';
// One database per party. Only the separately authenticated desk gets the labels or tallies.
const awards = {
  "a01": [
    "米其林经理",
    "食材提供者"
  ],
  "a02": [
    "明年禁止采购",
    "食材提供者"
  ],
  "a03": [
    "H200 级硬通货",
    "送礼人"
  ],
  "a04": [
    "这东西怎么过海关？",
    "送礼人"
  ],
  "a05": [
    "内娱有救了",
    "拆礼物的人"
  ],
  "a06": [
    "疑似非公开发行",
    "收礼人"
  ],
  "a08": [
    "阿兹卡班保送生",
    "带来可疑饮料的人"
  ],
  "a07": [
    "平安夜辣堡",
    "穿搭者"
  ]
};
const legacyOrder = Object.keys(awards);
const order = ['a07', ...legacyOrder.filter(id => id !== 'a07')];
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail = (status,code,message) => reply({code,message},status);
const invalid = () => fail(400,'INVALID','请重新选择。');
const number = n => String(n).padStart(2,'0');

export function progressQuery(db,hash,receipt=null,topic=null){
  return db.prepare(`
    SELECT p.phase,p.topics,b.topic,card.name,(b.receipt=? AND b.topic=?) AS matched
    FROM room_claims c JOIN room_cards card ON card.id=c.card_id LEFT JOIN room_poll p ON p.id=1
    LEFT JOIN room_ballots b ON b.voter=c.card_id WHERE c.token_hash=?
  `).bind(receipt,topic,hash);
}
export function progressState(rows){
  const phase=rows[0].phase || 'ready';
  const selected=JSON.parse(rows[0].topics||'[]');
  const enabled=order.filter(id=>selected.includes(id));
  const done=new Set(rows.map(row=>row.topic).filter(Boolean));
  const next=phase==='open' ? enabled.find(id=>!done.has(id))||null : null;
  return {phase,total:enabled.length,completed:enabled.filter(id=>done.has(id)).length,next};
}

// A receipt is random per attempt. Even on re-claim we never return a previous
// choice. "accepted" is true only for this card, topic and exact receipt.
export async function handleBallot(db,hash,data) {
  const {op,topic,target,receipt} = data;
  const write = op==='vote';
  if (write || receipt!==undefined || topic!==undefined) {
    if (!order.includes(topic) || typeof receipt!=='string' || !/^[0-9a-f]{64}$/.test(receipt)) return invalid();
  }
  if (write && target!==null && (typeof target!=='string'||!/^0[1-8]$/.test(target))) return invalid();
  const batch=[];
  if (write) {
    // Evaluate membership, open/closed, next enabled question and uniqueness
    // inside the write, never against a previous (possibly stale) status read.
    batch.push(db.prepare(`
      INSERT INTO room_ballots (voter,topic,target,receipt)
      SELECT c.card_id, ?, ?, ? FROM room_claims c, room_poll p
      WHERE c.token_hash=? AND p.phase='open'
        AND (? IS NULL OR EXISTS(SELECT 1 FROM room_cards WHERE id=?))
        AND ? = (SELECT j.value FROM json_each(p.topics) j JOIN json_each(?) seq ON seq.value=j.value
                 WHERE NOT EXISTS (SELECT 1 FROM room_ballots b
                                   WHERE b.voter=c.card_id AND b.topic=j.value)
                 ORDER BY seq.key LIMIT 1)
      ON CONFLICT DO NOTHING
    `).bind(topic, target && Number(target), receipt, hash, target, target, topic, JSON.stringify(order)));
  }
  batch.push(progressQuery(db,hash,receipt,topic));
  const roster=!write && data.roster===true;
  if(roster)batch.push(db.prepare('SELECT id,name,avatar FROM room_cards ORDER BY id'));
  const result=await db.batch(batch);
  const rows=result[write?1:0].results;
  if (!rows.length) return fail(401,'AUTH','当前名片已切换，请重新确认身份。');
  const state=progressState(rows);
  if(!write&&data.profile===true)state.name=rows[0].name;
  if(roster)state.cards=result[1].results.map(c=>({...c,id:number(c.id)}));
  if (receipt) state.accepted=rows.some(row=>row.matched===1);
  if (write && !state.accepted) {
    return reply({...state,code:'STALE',message:'进度已变化，请核对当前题目。'},409);
  }
  return reply(state);
}

function snapshot([event,guests,votes]) {
  const poll=event.results[0];
  const phase=poll?.phase||'ready';
  const cards=guests.results.map(c=>({...c,id:number(c.id)}));
  const enabled=poll ? JSON.parse(poll.topics) : order;
  const questions=order.map((id,index)=>{
    const [name,role]=awards[id];
    const base={id,name,role,index:index+1,enabled:enabled.includes(id)};
    if (!poll||phase==='cleared') return base;
    const submitted=votes.results.filter(v=>v.topic===id);
    const counts=Object.fromEntries(cards.map(c=>[c.id,0]));
    const answers={};
    let abstain=0;
    for (const {voter,target} of submitted) {
      answers[number(voter)]=target===null?null:number(target);
      if (target===null) abstain++;
      else counts[number(target)]++;
    }
    const top=Math.max(...Object.values(counts));
    const leaders=top>0 ? cards.filter(c=>counts[c.id]===top).map(c=>c.id) : [];
    return {...base,counts,answers,abstain,valid:submitted.length-abstain,
      missing:cards.length-submitted.length,leaders};
  });
  return {phase,cards,questions};
}

// This endpoint accepts no guest claims. Deploy HOST_KEY separately from
// ROOM_KEY. The production worker never serves a fixture or a default secret.
export async function handleDesk(request,db,hostKey) {
  const origin=request.headers.get('Origin');
  if ((origin && origin!==new URL(request.url).origin) ||
      !hostKey || hostKey.length<32 || request.headers.get('Authorization')!=='Bearer '+hostKey) {
    return fail(403,'DENIED','当前账号没有本场活动的管理权限。');
  }
  try {
    const batch=[];
    let editing=false;
    if (request.method==='POST') {
      const data=await request.json().catch(()=>null);
      if (data?.confirm!==true) return invalid();
      if (data.op==='editCard') {
        const {id,name,avatar,previous}=data;
        if(typeof id!=='string'||!/^0[1-8]$/.test(id)||
            typeof previous?.name!=='string'||typeof previous.avatar!=='string')return invalid();
        const error=profileError(name,avatar);
        if(error)return reply(error,400);
        editing=true;
        // Keep claims and votes bound to the same seat. A stale editor cannot
        // overwrite a later change. A retry of an already saved edit is safe.
        batch.push(db.prepare(`UPDATE room_cards SET name=?,avatar=? WHERE id=?
          AND ((name=? AND avatar=?) OR (name=? AND avatar=?)) RETURNING id`)
          .bind(name.trim(),avatar,Number(id),previous.name,previous.avatar,name.trim(),avatar));
      } else if (data.op==='restoreCards') {
        // Host only. A public directory snapshot contains no credentials, votes
        // or session state. Give each restored seat a fresh, unclaimed identity.
        if(!Array.isArray(data.cards)||!data.cards.length||data.cards.length>8)return invalid();
        const cards=[];
        for(const row of data.cards){
          if(row?.id!==number(cards.length+1)||profileError(row.name,row.avatar))return invalid();
          cards.push({id:Number(row.id),name:row.name.trim(),avatar:row.avatar});
        }
        // The insert and release of the cleared marker are one D1 transaction.
        // Guard both operations so no existing book or newer event is replaced.
        const nonce=crypto.randomUUID();
        batch.push(db.prepare(`INSERT INTO room_cards(id,name,avatar,create_hash)
          SELECT json_extract(j.value,'$.id'),json_extract(j.value,'$.name'),
            json_extract(j.value,'$.avatar'),? || ':' || j.key
          FROM json_each(?) AS j
          WHERE EXISTS (SELECT 1 FROM room_poll WHERE id=1 AND phase='cleared')
            AND NOT EXISTS (SELECT 1 FROM room_cards)
            AND NOT EXISTS (SELECT 1 FROM room_claims)
            AND NOT EXISTS (SELECT 1 FROM room_ballots)
          RETURNING id`).bind(nonce,JSON.stringify(cards)));
        batch.push(db.prepare(`DELETE FROM room_poll WHERE id=1 AND phase='cleared'
          AND EXISTS (SELECT 1 FROM room_cards WHERE id=1 AND create_hash=?)`).bind(nonce+':0'));
      } else if (data.op==='open') {
        const ids=data.enabled;
        if (!Array.isArray(ids) || !ids.length || ids.length>8 ||
            new Set(ids).size!==ids.length || ids.some(id=>!order.includes(id))) return invalid();
        const enabled=order.filter(id=>ids.includes(id));
        batch.push(db.prepare(`INSERT INTO room_poll(id,phase,topics)
          VALUES(1,'open',?)
          ON CONFLICT(id) DO NOTHING RETURNING id`).bind(JSON.stringify(enabled)));
      } else if(data.op==='setTopics'){
        const valid=ids=>Array.isArray(ids)&&ids.length<=order.length&&
          new Set(ids).size===ids.length&&ids.every(id=>order.includes(id));
        if(!valid(data.enabled)||!valid(data.previous))return invalid();
        const sorted=(ids,sequence=order)=>JSON.stringify(sequence.filter(id=>ids.includes(id)));
        // Changing availability never touches ballots, including abstentions.
        batch.push(db.prepare("UPDATE room_poll SET topics=? WHERE id=1 AND phase='open' AND topics IN (?,?) RETURNING id")
          .bind(sorted(data.enabled),sorted(data.previous),sorted(data.previous,legacyOrder)));
      } else if (data.op==='close') {
        batch.push(db.prepare("UPDATE room_poll SET phase='closed' WHERE phase='open' RETURNING id"));
      } else if (data.op==='clear') {
        batch.push(db.prepare("UPDATE room_poll SET phase='cleared', topics='[]' WHERE phase='closed' RETURNING id"));
        for (const table of ['room_ballots','room_claims','room_cards']) {
          batch.push(db.prepare("DELETE FROM "+table+" WHERE EXISTS (SELECT 1 FROM room_poll WHERE phase='cleared')"));
        }
      } else return invalid();
    } else if (request.method!=='GET') return invalid();

    // The same transaction supplies both the phase and the entire tally.
    batch.push(db.prepare('SELECT phase,topics FROM room_poll'),
      db.prepare('SELECT id,name,avatar FROM room_cards ORDER BY id'),
      db.prepare('SELECT voter,topic,target FROM room_ballots'));
    const result=await db.batch(batch);
    if (batch.length>3&&!result[0].results.length) {
      if(editing)return fail(409,'CHANGED','名片已变化，请取消并刷新后再编辑。');
      return fail(409,'STATE','活动状态已变化，请刷新页面核对当前状态。');
    }
    return reply(snapshot(result.slice(-3)));
  } catch {
    return fail(503,'UNAVAILABLE','暂时无法确认操作结果，请刷新页面核对当前状态。');
  }
}
