import { writeFileSync, mkdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'
import { derive, random } from './security.ts'

process.umask(0o077)
if (!process.stdout.isTTY) throw new Error('Execute em um terminal interativo privado.')
const dir = process.env.DATA_DIR || 'var'
mkdirSync(dir, { recursive: true, mode: 0o700 })
const salt = random()
const password = randomBytes(21).toString('base64url')
const totp = new TOTP({ issuer: 'Margem Comum', label: 'admin', secret: new Secret({ size: 20 }) })
const account = {
  salt,
  digest: (await derive(password, salt)).toString('hex'),
  secret: totp.secret.base32,
}
writeFileSync(dir + '/admin.json', JSON.stringify(account), { mode: 0o600, flag: 'wx' })
console.log(
  'Salve a senha em um gerenciador. Cadastre a chave TOTP manualmente no autenticador (30 s, 6 dígitos, SHA-1).',
)
console.log('Senha gerada —', password)
console.log('Chave TOTP —', account.secret)
console.log('Reinicie o servidor e abra /#revisao. Estas credenciais não serão exibidas de novo.')
