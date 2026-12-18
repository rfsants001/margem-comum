import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { TOTP, Secret } from 'otpauth'
import { createApp } from '../server/app.ts'
import { derive, checkToken, random } from '../server/security.ts'
import { randomUUID } from 'node:crypto'
import { communityDraft, editorialDraft, validateUpdate } from '../server/catalog.ts'
import { triage } from '../server/triage.ts'
import { storage } from '../server/store.ts'
import type { Bulletin, Review } from '../shared/model.ts'

const headers = { host: 'localhost:4300', origin: 'http://localhost:4300', 'x-mc-session': random() }
const make = () => ({
  district: 'ponte-grande',
  street: '08770500',
  observation: 'street',
  timing: 'now',
  related: null,
  clientId: randomUUID(),
})
const article = {
  district: 'mogilar',
  place: 'Ginásio Tuta',
  note: 'Acolhimento registrado na noite anterior.',
  raw: 'A instituição recebeu as famílias.',
  category: 'support',
  url: 'https://noticiasdemogi.com.br/boletim',
  publishedAt: '2025-12-17',
  observedAt: '2025-12-16',
}

test('restrições do formulário e fila privada, incluindo duplo toque', async (t) => {
  const app = createApp({ DATA_DIR: ':memory:' }, false)
  t.after(() => app.close())
  const send = (payload: object) => app.inject({ method: 'POST', url: '/api/reports', headers, payload })
  const input = make()
  const calls = await Promise.all([send(input), send(input)])
  assert.deepEqual(calls.map((c) => c.statusCode).sort(), [202, 409])
  assert.equal((await app.inject({ url: '/api/admin/queue', headers })).statusCode, 401)
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { ...headers, origin: 'https://exemplo.invalid' },
        payload: make(),
      })
    ).statusCode,
    403,
  )
  for (const patch of [
    { district: 'mogilar' },
    { observation: 'outra' },
    { extra: 'campo' },
    { related: 'centro-water' },
    { observation: 'toString' },
  ]) {
    assert.equal((await send({ ...make(), ...patch })).statusCode, 400)
  }
  const res = await app.inject({ url: '/api/records', headers })
  assert.equal(res.json().length, 13)
  assert.ok(!res.body.includes(input.clientId))
  assert.equal((await send({ ...make(), district: 'capela', street: null })).statusCode, 202)
  assert.equal((await send(make())).statusCode, 202)
  assert.equal((await send(make())).statusCode, 202)
  assert.equal((await send(make())).statusCode, 429)
})
test('produção sem chave suspende escrita, preserva a consulta e nega domínio estranho', async (t) => {
  const app = createApp(
    { NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://mogi.example', DATA_DIR: ':memory:' },
    false,
  )
  t.after(() => app.close())
  const h = { ...headers, host: 'mogi.example', origin: 'https://mogi.example' }
  assert.equal((await app.inject({ url: '/api/records', headers: h })).statusCode, 200)
  assert.equal((await app.inject({ url: '/api/records', headers })).statusCode, 403)
  assert.equal(
    (await app.inject({ url: '/api/reports', method: 'POST', headers: h, payload: make() })).statusCode,
    503,
  )
})
test('aprovação, deduplicação de código TOTP, histórico, reversão e logout', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/mc-test-')
  const password = random(),
    salt = random(),
    totp = new TOTP({ secret: new Secret() })
  writeFileSync(
    dir + '/admin.json',
    JSON.stringify({
      salt,
      digest: (await derive(password, salt)).toString('hex'),
      secret: totp.secret.base32,
    }),
    { mode: 0o600 },
  )
  const app = createApp({ DATA_DIR: dir }, false)
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  let cookie = ''
  const call = (url: string, payload?: object) =>
    app.inject({
      url: '/api/' + url,
      method: payload ? 'POST' : 'GET',
      headers: { ...headers, cookie },
      payload,
    })
  const credentials = { password, otp: totp.generate() }
  const login = await call('admin/login', credentials)
  assert.equal(login.statusCode, 200)
  cookie = String(login.headers['set-cookie']).split(';')[0]
  assert.equal((await call('admin/login', credentials)).statusCode, 401)
  assert.equal((await call('reports', make())).statusCode, 202)
  const row = (await call('admin/queue')).json<Review[]>()[0]
  assert.equal((await call('admin/suggest/' + row.id, {})).statusCode, 503)
  assert.equal(
    (await call('admin/review/' + row.id, { action: 'publish', note: row.draft.note, state: 'closed' }))
      .statusCode,
    400,
  )
  const decision = { action: 'publish', note: row.draft.note, state: 'reported' }
  assert.equal((await call('admin/review/' + row.id, decision)).statusCode, 200)
  assert.equal((await call('admin/review/' + row.id, decision)).statusCode, 409)
  const item = (await call('records')).json<Bulletin[]>().find((b) => b.id === row.id)!
  assert.equal(item.source, 'community')
  assert.equal(item.url, null)
  assert.equal((await call('admin/retract/' + item.id, {})).statusCode, 200)
  assert.equal((await call('records')).json().length, 13)
  assert.equal((await call('admin/sources', article)).statusCode, 200)
  const draft = (await call('admin/queue')).json<Review[]>()[0]
  assert.equal(
    (await call('admin/review/' + draft.id, { action: 'publish', state: 'archive', note: article.note }))
      .statusCode,
    200,
  )
  await call('admin/sources', { ...article, observedAt: '2025-12-17' })
  const second = (await call('admin/queue')).json<Review[]>()[0]
  assert.equal(
    (
      await call('admin/review/' + second.id, {
        action: 'update',
        target: draft.id,
        state: 'archive',
        note: article.note,
      })
    ).statusCode,
    200,
  )
  assert.equal((await call('records/' + draft.id + '/history')).json().length, 1)
  await call('admin/retract/' + draft.id, {})
  assert.equal((await call('records/' + draft.id + '/history')).json().length, 0)
  await call('admin/logout', {})
  assert.equal((await call('admin/queue')).statusCode, 401)
})
test('curadoria distingue o trecho e o tempo, exige origem permitida e preserva incerteza', () => {
  const { draft } = editorialDraft(article)
  assert.throws(() => editorialDraft({ ...article, url: 'https://news.invalid/post' }))
  assert.throws(() => editorialDraft({ ...article, observedAt: '2025-12-19' }))
  assert.throws(() => validateUpdate(draft, { ...draft, place: 'Pró-Hiper', observedAt: '2025-12-17' }))
  assert.throws(() => validateUpdate(draft, { ...draft, observedAt: null }))
  assert.throws(() => validateUpdate(draft, { ...draft, observedAt: '2025-12-15' }))
  assert.equal(communityDraft({ ...make(), timing: 'unknown' }, undefined).draft.observedAt, null)
})
test('restrições editoriais valem antes da IA e da publicação', () => {
  for (const patch of [
    { place: 'Endereço de contato teste@example.org' },
    { raw: 'Acesse https://example.org' },
    { note: 'Solicitar PIX para a campanha' },
    { raw: 'Contato (11) 90000-0000' },
    { url: 'https://www.mogidascruzes.sp.gov.br/' },
    { url: 'https://example.org/boletim' },
  ])
    assert.throws(() => editorialDraft({ ...article, ...patch }))
  const { draft } = editorialDraft({
    ...article,
    url: 'https://www.mogidascruzes.sp.gov.br/noticia/boletim?ref=local#teste',
  })
  assert.equal(draft.source, 'official')
  assert.equal(draft.url, 'https://www.mogidascruzes.sp.gov.br/noticia/boletim')
})
test('indisponibilidade da IA conserva o envio e a aprovação manual', async () => {
  const s = storage(':memory:')
  try {
    const review = editorialDraft(article)
    s.append(review)
    await assert.rejects(triage(review, [], 'teste', async () => new Response(null, { status: 503 })))
    assert.equal(s.queue()[0].advice, null)
    s.change(review.id, { action: 'publish', state: 'archive', note: article.note })
    assert.equal(s.find(review.id)?.note, article.note)
  } finally {
    s.db.close()
  }
})
test('expiração independente da fila privada e da trilha de auditoria', () => {
  const s = storage(':memory:')
  try {
    const review = editorialDraft(article)
    s.append(review)
    s.retract('centro-water')
    s.db.prepare('UPDATE inbox SET created=?').run(Date.now() - 31 * 86400000)
    s.db.prepare('UPDATE decisions SET at=?').run(new Date(Date.now() - 91 * 86400000).toISOString())
    s.sweep()
    assert.equal(s.queue().length, 0)
    assert.equal(s.db.prepare('SELECT count(*) n FROM decisions').get()?.n, 0)
    assert.equal(s.find('centro-water'), undefined)
  } finally {
    s.db.close()
  }
})
test('antispam exige sucesso, ação e domínio configurados', async () => {
  for (const patch of [{ success: false }, { action: 'login' }, { hostname: 'fora.invalid' }]) {
    await assert.rejects(
      checkToken('test', 'token', 'mogi.example', async () =>
        Response.json({ action: 'report', hostname: 'mogi.example', success: true, ...patch }),
      ),
    )
  }
  await checkToken('test', 'token', 'mogi.example', async () =>
    Response.json({ action: 'report', hostname: 'mogi.example', success: true }),
  )
})
test('o modelo não recebe ferramentas, não altera a fonte nem ultrapassa a cota', async () => {
  const review = editorialDraft(article)
  const mock =
    (evidence: string): typeof fetch =>
    async (_, opts) => {
      const config = JSON.parse(String(opts?.body))
      assert.equal(config.store, false)
      assert.deepEqual(config.tools, [])
      assert.ok(!config.input.includes(article.url))
      return Response.json({
        status: 'completed',
        output: [
          {
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({ verdict: 'avaliar', summary: 'Confirmar a data.', evidence }),
              },
            ],
          },
        ],
      })
    }
  await assert.rejects(triage(review, [], 'teste', mock('Sem comprovação no original')))
  const result = await triage(review, [], 'teste', mock('recebeu as famílias'))
  assert.equal(result.verdict, 'avaliar')
  const s = storage(':memory:')
  s.append(review)
  s.advice(review.id, result)
  assert.equal(s.visible().length, 13)
  assert.equal(s.consumeBudget(1), true)
  assert.equal(s.consumeBudget(1), false)
  s.db.close()
})
