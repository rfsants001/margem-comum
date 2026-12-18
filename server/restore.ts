import { createDecipheriv } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
process.umask(0o077)
const [, , file, target] = process.argv
const key = process.env.BACKUP_KEY || ''
if (!file || !target || !/^[a-fA-F0-9]{64}$/.test(key))
  throw new Error('Informe BACKUP_KEY, a cópia e um arquivo de destino novo.')
const bytes = readFileSync(file)
const cipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), bytes.subarray(0, 12))
cipher.setAuthTag(bytes.subarray(12, 28))
const data = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()])
writeFileSync(target, data, { flag: 'wx' })
const db = new DatabaseSync(target, { readOnly: true })
if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
  throw new Error('Falha de integridade')
db.close()
console.log('Integridade conferida. Cópia restaurada em', target)
