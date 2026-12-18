import { DatabaseSync } from 'node:sqlite'
import { archive, requireThat, publicNote, validateUpdate, text, fields } from './catalog.ts'
import type { Bulletin, Review, Advice } from '../shared/model.ts'

type Row = { data: string }
function parsed<T>(row: unknown): T {
  return JSON.parse((row as Row).data)
}

export function storage(file: string) {
  const db = new DatabaseSync(file)
  db.exec(`
   PRAGMA journal_mode=WAL;
   PRAGMA foreign_keys=ON;
   PRAGMA busy_timeout=4000;
   CREATE TABLE IF NOT EXISTS bulletins(id TEXT PRIMARY KEY, data TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
   CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, data TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS decisions(seq INTEGER PRIMARY KEY, target TEXT, action TEXT, at TEXT, previous TEXT, actor TEXT);
   CREATE TABLE IF NOT EXISTS limits(day TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS requests(k TEXT PRIMARY KEY, until INTEGER);
   CREATE TABLE IF NOT EXISTS access(id INTEGER PRIMARY KEY, last INTEGER);
   CREATE TABLE IF NOT EXISTS history(seq INTEGER PRIMARY KEY, target TEXT NOT NULL, data TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS idx_target ON history(target);
   CREATE INDEX IF NOT EXISTS idx_created ON inbox(created);
   CREATE INDEX IF NOT EXISTS idx_expiry ON requests(until);
 `)
  function transaction<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  transaction(() => {
    const insert = db.prepare('INSERT OR IGNORE INTO bulletins(id,data) VALUES(?,?)')
    for (const a of archive) insert.run(a.id, JSON.stringify(a))
  })
  function visible() {
    return db
      .prepare(
        "SELECT data FROM bulletins WHERE active=1 ORDER BY json_extract(data,'$.publishedAt') DESC,rowid",
      )
      .all()
      .map(parsed<Bulletin>)
  }
  function find(id: string) {
    const row = db.prepare('SELECT data FROM bulletins WHERE id=? AND active=1').get(id)
    return row ? parsed<Bulletin>(row) : undefined
  }
  function review(id: string) {
    const r = db.prepare('SELECT data FROM inbox WHERE id=?').get(id)
    requireThat(r, 'Esse item já foi revisado ou expirou.', 409)
    return parsed<Review>(r)
  }
  function audit(target: string, action: string, prev?: Bulletin) {
    db.prepare('INSERT INTO decisions(target,action,at,previous,actor) VALUES(?,?,?,?,?)').run(
      target,
      action,
      new Date().toISOString(),
      prev ? JSON.stringify(prev) : null,
      'admin',
    )
  }
  function change(id: string, body: unknown) {
    fields(body, ['action', 'note', 'target', 'state'])
    return transaction(() => {
      const entry = review(id)
      const { action } = body
      requireThat(action === 'reject' || action === 'publish' || action === 'update')
      if (action !== 'reject') {
        const item = entry.draft
        item.note = publicNote(body.note)
        item.checkedAt = new Date().toISOString()
        if (item.source === 'community') item.publishedAt = item.checkedAt
        requireThat(
          body.state === 'reported' ||
            body.state === 'archive' ||
            (action === 'update' && body.state === 'closed' && item.source === 'official'),
          'Somente uma atualização oficial pode registrar um encerramento.',
        )
        item.state = body.state
        if (action === 'update') {
          const prev = find(text(body.target))
          requireThat(prev, 'Registro anterior indisponível.', 409)
          validateUpdate(prev, item)
          requireThat(
            prev.state !== 'closed' || item.source === 'official',
            'Uma reabertura exige fonte oficial.',
          )
          item.id = prev.id
          db.prepare('INSERT INTO history(target,data) VALUES(?,?)').run(prev.id, JSON.stringify(prev))
          db.prepare('UPDATE bulletins SET data=? WHERE id=?').run(JSON.stringify(item), item.id)
          audit(item.id, 'update', prev)
        } else {
          db.prepare('INSERT INTO bulletins(id,data) VALUES(?,?)').run(id, JSON.stringify(item))
          audit(id, 'publish')
        }
      } else audit(id, 'reject')
      db.prepare('DELETE FROM inbox WHERE id=?').run(id)
    })
  }
  function retract(id: string) {
    transaction(() => {
      const old = find(id)
      requireThat(old, 'Registro não encontrado.', 404)
      const previous = db
        .prepare('SELECT seq,data FROM history WHERE target=? ORDER BY seq DESC LIMIT 1')
        .get(id)
      if (previous) {
        db.prepare('UPDATE bulletins SET data=? WHERE id=?').run(previous.data, id)
        db.prepare('DELETE FROM history WHERE seq=?').run(previous.seq)
      } else db.prepare('UPDATE bulletins SET active=0 WHERE id=?').run(id)
      audit(id, previous ? 'undo' : 'hide', old)
    })
  }
  function reserve(key: string, until: number) {
    return (
      db.prepare('INSERT OR IGNORE INTO requests(k,until) VALUES(?,?)').run(key, until).changes === 1
    )
  }
  function sweep() {
    const now = Date.now()
    db.prepare('DELETE FROM requests WHERE until<?').run(now)
    db.prepare('DELETE FROM inbox WHERE created<?').run(now - 30 * 86400000)
    db.prepare('DELETE FROM decisions WHERE at < ?').run(new Date(now - 90 * 86400000).toISOString())
  }
  sweep()
  return {
    db,
    visible,
    find,
    review,
    change,
    retract,
    sweep,
    history(id: string) {
      requireThat(find(id), 'Registro indisponível.', 404)
      return db
        .prepare('SELECT data FROM history WHERE target=? ORDER BY seq DESC')
        .all(id)
        .map(parsed<Bulletin>)
    },
    consumeTotp(step: number) {
      return (
        db
          .prepare(
            'INSERT INTO access(id,last) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last=excluded.last WHERE last<excluded.last',
          )
          .run(step).changes === 1
      )
    },
    consumeBudget(max: number) {
      return (
        max > 0 &&
        db
          .prepare(
            "INSERT INTO limits(day,calls) VALUES(date('now'),1) ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls<?",
          )
          .run(max).changes === 1
      )
    },
    queue() {
      return db
        .prepare('SELECT data FROM inbox ORDER BY created LIMIT 100')
        .all()
        .map(parsed<Review>)
    },
    advice(id: string, advice: Advice) {
      const r = review(id)
      db.prepare('UPDATE inbox SET data=? WHERE id=?').run(JSON.stringify({ ...r, advice }), id)
    },
    append(r: Review, nonce?: string, tokenHash?: string) {
      transaction(() => {
        if (nonce) requireThat(reserve(nonce, Date.now() + 86400000), 'Este envio já foi recebido.', 409)
        if (tokenHash)
          requireThat(reserve(tokenHash, Date.now() + 360000), 'Repita a verificação de segurança.', 409)
        requireThat(
          Number(db.prepare('SELECT count(*) n FROM inbox').get()!.n) < 2000,
          'Fila temporariamente cheia. Tente novamente mais tarde.',
          503,
        )
        db.prepare('INSERT INTO inbox(id,data,created) VALUES(?,?,?)').run(
          r.id,
          JSON.stringify(r),
          Date.now(),
        )
      })
    },
  }
}
