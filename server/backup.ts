import { DatabaseSync, backup } from 'node:sqlite'
import { createCipheriv, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, unlinkSync, mkdtempSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
process.umask(0o077)
const dir = process.env.DATA_DIR || 'var'
const key = process.env.BACKUP_KEY || ''
if (!/^[a-fA-F0-9]{64}$/.test(key))
  throw new Error('Defina BACKUP_KEY com 32 bytes aleatórios em hexadecimal.')
const db = new DatabaseSync(dir + '/hub.sqlite', { readOnly: true })
const temp = mkdtempSync(tmpdir() + '/margem-')
const file = temp + '/copy.sqlite'
try {
  await backup(db, file)
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce)
  const enc = Buffer.concat([cipher.update(readFileSync(file)), cipher.final()])
  const out = dir + '/backup-' + Date.now() + '.enc'
  writeFileSync(out, Buffer.concat([nonce, cipher.getAuthTag(), enc]), { flag: 'wx' })
  console.log('Cópia criptografada em', out)
} finally {
  db.close()
  try {
    unlinkSync(file)
  } catch {}
  rmdirSync(temp)
}
