import {handleBallot,progressQuery,progressState} from './poll-api.mjs';
import {profileError} from './profile.mjs';
// The enclosing worker validates X-Room-Key before calling this handler.
// Only a digest of the in-memory claim token is stored. Never list claim data.
const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' }
});
const fail = (status, code, message) => reply({code, message}, status);
const expired = () => fail(401, 'AUTH', '请回到通讯录重新认领名片。');
const card = row => ({id: String(row.id).padStart(2, '0'), name: row.name, avatar: row.avatar});

async function tokenHash(request) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  if (!match) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1]));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function handleCards(request, db) {
  try {
    if (request.method === 'GET') {
      const book=db.prepare('SELECT id, name, avatar FROM room_cards ORDER BY id');
      // One consistent snapshot, even when nobody has created a card yet.
      // Existing clients still receive their plain array. No award or ballot data here.
      if(new URL(request.url).searchParams.get('entry')==='1'){
        const [list,event]=await db.batch([book,db.prepare('SELECT phase FROM room_poll WHERE id=1')]);
        return reply({cards:list.results.map(card),phase:event.results[0]?.phase||'ready'});
      }
      const {results} = await book.all();
      return reply(results.map(card));
    }
    if (request.method !== 'POST') return fail(405, 'METHOD', '不支持这个操作。');
    const hash = await tokenHash(request);
    if (!hash) return expired();
    const data = await request.json().catch(() => null);
    const op = data?.op;
    if (op==='progress'||op==='vote') return await handleBallot(db,hash,data);
    if (!['create', 'claim', 'update', 'signOut'].includes(op)) {
      return fail(400, 'INVALID', '操作无效，请重试。');
    }
    const sql = (statement, ...args) => db.prepare(statement).bind(...args);
    if (op === 'signOut') {
      await db.batch([sql('DELETE FROM room_claims WHERE token_hash = ?', hash)]);
      return reply({ok: true});
    }
    let name;
    if (op === 'create' || op === 'update') {
      const error=profileError(data.name,data.avatar);
      if(error)return reply(error,400);
      name=data.name.trim();
    }

    // The insert, ownership check and readback share one D1 transaction.
    const statements = [];
    if (op === 'create') {
      // SQLite assigns 01..08 inside this write. A retry reuses the original digest.
      statements.push(sql(`
        INSERT INTO room_cards (name, avatar, create_hash)
        SELECT ?, ?, ?
        WHERE (SELECT COUNT(*) FROM room_cards) < 8
          AND NOT EXISTS (SELECT 1 FROM room_poll WHERE phase<>'open')
          AND NOT EXISTS (SELECT 1 FROM room_claims WHERE token_hash = ?)
        ON CONFLICT(create_hash) DO NOTHING`, name, data.avatar, hash, hash));
      statements.push(sql(`
        INSERT INTO room_claims (token_hash, card_id)
        SELECT ?, id FROM room_cards WHERE create_hash = ?
        ON CONFLICT(token_hash) DO NOTHING`, hash, hash));
    } else if (op === 'claim') {
      if (typeof data.id !== 'string' || !/^0[1-8]$/.test(data.id)) {
        return fail(400, 'ID', '请选择通讯录中的名片。');
      }
      const expected=data.expected;
      if(expected&&(typeof expected.name!=='string'||typeof expected.avatar!=='string'))
        return fail(400,'INVALID','请重新选择名片。');
      statements.push(sql(`
        INSERT INTO room_claims (token_hash, card_id)
        SELECT ?, id FROM room_cards WHERE id = ?
          AND (? IS NULL OR (name=? AND avatar=?))
        ON CONFLICT(token_hash) DO NOTHING`, hash, Number(data.id),
        expected?.name??null,expected?.name??null,expected?.avatar??null));
    } else {
      // The claimed identity comes from the token, never from a supplied id.
      const revision = data.revision;
      if (!Number.isSafeInteger(revision) || revision < 1) {
        return fail(400, 'REVISION', '保存请求无效，请重试。');
      }
      statements.push(sql(`
        UPDATE room_cards SET name = ?, avatar = ?
        WHERE id = (SELECT card_id FROM room_claims WHERE token_hash = ? AND saved_revision < ?)`,
        name, data.avatar, hash, revision));
      statements.push(sql(`
        UPDATE room_claims SET saved_revision = ? WHERE token_hash = ? AND saved_revision < ?`,
        revision, hash, revision));
    }
    const withProgress=(op==='create'||op==='claim')&&data.withProgress===true;
    if(withProgress)statements.push(progressQuery(db,hash));
    statements.push(sql(`
      SELECT c.id, c.name, c.avatar, c.create_hash, p.phase
      FROM (SELECT 1) AS event
      LEFT JOIN room_poll p ON p.id = 1
      LEFT JOIN room_claims s ON s.token_hash = ?
      LEFT JOIN room_cards c ON c.id = s.card_id`, hash));
    const rows = await db.batch(statements);
    const row = rows[rows.length - 1].results[0];
    if (row?.id == null) {
      if (op === 'create' && ['closed','cleared'].includes(row?.phase)) {
        return fail(409, 'CLOSED', '活动已结束，不能再新建名片。');
      }
      if (op === 'create') return fail(409, 'FULL', '通讯录已满，请认领已有名片。');
      if (op === 'claim' && data.expected) return fail(409,'CHANGED','名片有更新，请重新选择。');
      if (op === 'claim') return fail(404, 'MISSING', '找不到这张名片，请返回通讯录。');
      return expired();
    }
    if ((op === 'claim' && row.id !== Number(data.id)) || (op === 'create' && row.create_hash !== hash)) {
      return expired();
    }
    const result=card(row);
    if(withProgress)result.progress=progressState(rows[rows.length-2].results);
    return reply(result);
  } catch {
    return fail(503, 'UNAVAILABLE', '暂时连不上通讯录，请稍后重试。');
  }
}
