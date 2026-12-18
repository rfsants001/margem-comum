import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { TOTP } from 'otpauth'
import { requireThat } from './catalog.ts'

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const random = () => randomBytes(32).toString('hex')
export const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 2 ** 16, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
export interface Account {
  salt: string
  digest: string
  secret: string
}
export async function verify(user: Account, password: string, otp: string) {
  const derived = await derive(password, user.salt)
  const at = Date.now()
  const delta = new TOTP({ secret: user.secret }).validate({ token: otp, window: 1, timestamp: at })
  requireThat(
    timingSafeEqual(derived, Buffer.from(user.digest, 'hex')) && delta !== null,
    'Confira a senha e o código do autenticador.',
    401,
  )
  return Math.floor(at / 30000) + delta
}

export function limiter() {
  const counters = new Map<string, { n: number; end: number }>()
  return (key: string, max: number, seconds: number) => {
    const now = Date.now()
    if (counters.size > 2000) {
      for (const [k, c] of counters) if (c.end <= now) counters.delete(k)
      requireThat(counters.size < 8000, 'Aguarde para enviar novamente.', 429)
    }
    const old = counters.get(key)
    const item = old && old.end > now ? old : { n: 0, end: now + seconds * 1000 }
    counters.set(key, item)
    requireThat(++item.n <= max, 'Muitas tentativas. Aguarde um pouco antes de tentar de novo.', 429)
  }
}
export async function checkToken(
  secret: string,
  token: string,
  hostname: string,
  send: typeof fetch = fetch,
) {
  const response = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ secret, response: token }),
  })
  requireThat(response.ok, 'Serviço antispam indisponível.', 503)
  const body = (await response.json()) as { success: boolean; action: string; hostname: string }
  requireThat(
    body.success === true && body.action === 'report' && body.hostname === hostname,
    'Repita a verificação de segurança.',
    403,
  )
}
