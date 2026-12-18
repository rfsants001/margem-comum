import Fastify from 'fastify'
import type { FastifyRequest } from 'fastify'
import serveStatic from '@fastify/static'
import { resolve } from 'node:path'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import { storage } from './store.ts'
import { communityDraft, editorialDraft, fields, requireThat, text } from './catalog.ts'
import { limiter, verify, checkToken, hash, random, type Account } from './security.ts'
import { triage } from './triage.ts'
import type { AppConfig } from '../shared/model.ts'

export function createApp(env: NodeJS.ProcessEnv, front = true) {
  const port = Number(env.PORT || 4300)
  const prod = env.NODE_ENV === 'production'
  const origin = env.PUBLIC_ORIGIN || 'http://localhost:' + port
  if (prod && (!origin.startsWith('https://') || new URL(origin).origin !== origin))
    throw new Error('PUBLIC_ORIGIN deve ser uma origem HTTPS válida.')
  const allowed = prod ? [origin] : ['http://localhost:' + port, 'http://127.0.0.1:' + port]
  const hosts = allowed.map((a) => new URL(a).host)
  const keys = !!env.TURNSTILE_SITE_KEY && !!env.TURNSTILE_SECRET
  const aiQuota = Number(env.AI_DAILY_LIMIT || 0)
  const config: AppConfig = {
    siteKey: keys ? env.TURNSTILE_SITE_KEY! : null,
    mode: keys
      ? 'protected'
      : prod || env.TURNSTILE_SITE_KEY || env.TURNSTILE_SECRET
        ? 'disabled'
        : 'local',
    ai: !!env.OPENAI_API_KEY && Number.isSafeInteger(aiQuota) && aiQuota > 0,
  }
  const dir = env.DATA_DIR || 'var'
  if (dir !== ':memory:') mkdirSync(dir, { recursive: true, mode: 0o700 })
  const store = storage(dir === ':memory:' ? dir : resolve(dir, 'hub.sqlite'))
  const account: Account | undefined = existsSync(dir + '/admin.json')
    ? JSON.parse(readFileSync(dir + '/admin.json', 'utf8'))
    : undefined
  const app = Fastify({
    bodyLimit: 12_288,
    requestTimeout: 15000,
    connectionTimeout: 25000,
    logger: false,
  })
  const limit = limiter()
  const salt = random()
  const sessions = new Map<string, number>()
  const inflight = new Set<string>()
  let logins = 0
  const purge = setInterval(() => {
    for (const [id, end] of sessions) if (end < Date.now()) sessions.delete(id)
    store.sweep()
  }, 600000)
  purge.unref()
  app.addHook('onClose', async () => {
    clearInterval(purge)
    store.db.close()
  })
  function sid(req: FastifyRequest) {
    return hash(req.headers.cookie?.match(/(?:^|;\s*)mc_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
  }
  function isAdmin(req: FastifyRequest) {
    requireThat((sessions.get(sid(req)) || 0) > Date.now(), 'Entre novamente para continuar.', 401)
  }
  function ip(req: FastifyRequest) {
    return hash(salt + req.ip)
  }
  function cookie(value: string, seconds: number) {
    return (
      'mc_session=' +
      value +
      '; Path=/api/admin; Max-Age=' +
      seconds +
      '; HttpOnly; SameSite=Strict' +
      (prod ? '; Secure' : '')
    )
  }
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'geolocation=(), camera=(), microphone=()',
      'content-security-policy':
        "default-src 'self'; base-uri 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
    })
    requireThat(hosts.includes(req.headers.host || ''), 'Origem inválida.', 403)
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store')
    if (req.method === 'POST') {
      requireThat(
        allowed.includes(req.headers.origin || '') &&
          req.headers.origin?.endsWith('//' + req.headers.host) &&
          /^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''),
        'Requisição não permitida.',
        403,
      )
      limit('global', 180, 60)
      limit('post:' + ip(req), 45, 60)
    }
  })
  app.setErrorHandler((err: Error & { statusCode?: number; known?: boolean }, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500
    if (status >= 500) console.warn(new Date().toISOString(), req.routeOptions.url, status)
    if (status === 429) reply.header('Retry-After', '60')
    reply
      .code(status)
      .send({
        error: err.known
          ? err.message
          : status >= 500
            ? 'Serviço indisponível. Tente novamente mais tarde.'
            : 'Solicitação inválida.',
      })
  })
  app.get('/api/config', async () => config)
  app.get('/api/records', async () => store.visible())
  app.get<{ Params: { id: string } }>('/api/records/:id/history', async (req) =>
    store.history(req.params.id),
  )
  app.post('/api/reports', async (req, reply) => {
    requireThat(config.mode !== 'disabled', 'Novos envios estão pausados.', 503)
    const body = req.body as Record<string, unknown> | null
    const nonce = text(body?.clientId, 36, 36)
    requireThat(/^[\da-f-]{36}$/i.test(nonce))
    const entry = communityDraft(
      body,
      typeof body?.related === 'string' ? store.find(body.related) : undefined,
    )
    const token = keys ? text(body?.token, 1, 2048) : ''
    const browser = req.headers['x-mc-session']
    limit('report:' + hash(salt + text(browser, 16, 70)), 5, 60)
    limit('queue:' + ip(req), 30, 60)
    if (keys) await checkToken(env.TURNSTILE_SECRET!, token, new URL(origin).hostname)
    store.append(entry, nonce, token ? hash(token) : undefined)
    reply.code(202)
    return { received: true }
  })
  app.post('/api/admin/login', async (req, reply) => {
    limit('access:' + ip(req), 5, 300)
    limit('access', 25, 300)
    requireThat(
      account,
      'Painel sem conta configurada. Execute npm run admin:setup no servidor e reinicie o serviço.',
      503,
    )
    fields(req.body, ['password', 'otp'])
    requireThat(logins < 2, 'Autenticação ocupada. Tente novamente em instantes.', 429)
    logins++
    try {
      const step = await verify(account, text(req.body.password, 1, 140), text(req.body.otp, 6, 6))
      requireThat(store.consumeTotp(step), 'Aguarde um novo código do autenticador.', 401)
    } finally {
      logins--
    }
    const token = random()
    sessions.set(hash(token), Date.now() + 3600000)
    reply.header('set-cookie', cookie(token, 3600))
    return { ok: true }
  })
  app.register(
    async (panel) => {
      panel.addHook('onRequest', async (req) => isAdmin(req))
      panel.post('/logout', async (req, reply) => {
        sessions.delete(sid(req))
        reply.header('set-cookie', cookie('', 0))
        return { ok: true }
      })
      panel.get('/queue', async () => store.queue())
      panel.post('/sources', async (req) => {
        store.append(editorialDraft(req.body))
        return { ok: true }
      })
      panel.post<{ Params: { id: string } }>('/review/:id', async (req) => {
        store.change(req.params.id, req.body)
        return { ok: true }
      })
      panel.post<{ Params: { id: string } }>('/retract/:id', async (req) => {
        store.retract(req.params.id)
        return { ok: true }
      })
      panel.post<{ Params: { id: string } }>('/suggest/:id', async (req) => {
        const item = store.review(req.params.id)
        if (item.advice) return item.advice
        requireThat(config.ai, 'A IA está desativada. Continue a revisão manual.', 503)
        requireThat(!inflight.has(item.id) && inflight.size < 2, 'Já há uma análise em andamento.', 409)
        requireThat(
          store.consumeBudget(aiQuota),
          'Limite diário de IA alcançado. Continue manualmente.',
          429,
        )
        inflight.add(item.id)
        try {
          const out = await triage(
            item,
            store.visible().filter((b) => b.district === item.draft.district),
            env.OPENAI_API_KEY!,
          )
          store.advice(item.id, out)
          return out
        } finally {
          inflight.delete(item.id)
        }
      })
    },
    { prefix: '/api/admin' },
  )
  if (front)
    app.register(serveStatic, {
      root: resolve('dist/browser'),
      preCompressed: true,
      cacheControl: true,
      maxAge: 0,
      dotfiles: 'deny',
    })
  return app
}
