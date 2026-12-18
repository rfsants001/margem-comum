import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { storage } from '../server/store.ts'
import { random } from '../server/security.ts'

test('backup cifrado restaura um banco íntegro e recusa chave incorreta e sobrescrita', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-backup-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const db = storage(join(dir, 'hub.sqlite'))
  db.retract('centro-water')
  const env = { DATA_DIR: dir, BACKUP_KEY: random() }
  const backup = spawnSync(process.execPath, ['server/backup.ts'], { env })
  db.db.close()
  assert.equal(backup.status, 0, backup.stderr.toString())
  const file = join(
    dir,
    readdirSync(dir).find((f) => f.endsWith('.enc'))!,
  )
  const target = join(dir, 'restaurado.sqlite')
  const args = ['server/restore.ts', file, target]
  assert.notEqual(spawnSync(process.execPath, args, { env: { ...env, BACKUP_KEY: random() } }).status, 0)
  assert.equal(existsSync(target), false)
  assert.equal(spawnSync(process.execPath, args, { env }).status, 0)
  assert.notEqual(spawnSync(process.execPath, args, { env }).status, 0)
  const restored = new DatabaseSync(target, { readOnly: true })
  assert.equal(
    restored.prepare('SELECT count(*) AS total FROM bulletins WHERE active=1').get()?.total,
    12,
  )
  restored.close()
})
