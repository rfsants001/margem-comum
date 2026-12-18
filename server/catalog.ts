import { readFileSync } from 'node:fs'
import { categories, observations, timings, sourceDomains } from '../shared/model.ts'
import type { Bulletin, Catalog, Review } from '../shared/model.ts'
import { randomUUID } from 'node:crypto'

const load = (file: string) =>
  JSON.parse(readFileSync(new URL('../public/data/' + file + '.json', import.meta.url), 'utf8'))
export const archive: Bulletin[] = load('archive')
export const catalog: Catalog = load('locations')
const streets = new Map(catalog.streets.map((s) => [s.id, s]))
const districts = new Map(catalog.districts.map((d) => [d.id, d]))

export function requireThat(
  ok: unknown,
  text = 'Confira as opções do formulário.',
  status = 400,
): asserts ok {
  if (!ok) throw Object.assign(new Error(text), { statusCode: status, known: true })
}
export function fields(body: unknown, allowed: string[]): asserts body is Record<string, unknown> {
  requireThat(
    body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      Object.keys(body).every((k) => allowed.includes(k)),
  )
}
export function text(s: unknown, min = 1, max = 300): string {
  requireThat(
    typeof s === 'string' &&
      s.trim().length >= min &&
      s.length <= max &&
      !/[<>\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/u.test(s),
  )
  return s.trim()
}
function key<T extends object>(input: unknown, o: T): input is keyof T {
  return typeof input === 'string' && Object.hasOwn(o, input)
}
function verifiedDate(input: unknown): string {
  const date = text(input, 10, 10)
  requireThat(
    /^20\d\d-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date &&
      date <= new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
    'Data inválida ou futura.',
  )
  return date
}
export function communityDraft(body: unknown, existing: Bulletin | undefined): Review {
  fields(body, ['district', 'street', 'observation', 'timing', 'related', 'token', 'clientId'])
  const { district, observation, timing, street, related } = body
  requireThat(
    typeof district === 'string' &&
      districts.has(district) &&
      key(observation, observations) &&
      key(timing, timings),
  )
  requireThat(
    street === null || (typeof street === 'string' && streets.get(street)?.district === district),
    'Rua incompatível com o bairro.',
  )
  requireThat(
    related === null ||
      (typeof related === 'string' && existing?.id === related && existing.district === district),
    'A referência não pertence a este bairro.',
  )
  const minutes = { now: 0, half: 30, hour: 60, unknown: null }[timing]
  const observedAt = minutes === null ? null : new Date(Date.now() - minutes * 60000).toISOString()
  const now = new Date().toISOString()
  const place = street ? streets.get(street)!.name : districts.get(district)!.name
  const id = randomUUID()
  return {
    id,
    receivedAt: now,
    related,
    advice: null,
    raw: null,
    street,
    draft: {
      id,
      place,
      district,
      category: 'water',
      source: 'community',
      url: null,
      observedAt,
      note:
        'Observação de morador. ' +
        observations[observation] +
        '. ' +
        (minutes === null ? 'Horário do fato desconhecido.' : 'Horário aproximado.'),
      publishedAt: now,
      checkedAt: now,
      state: 'reported',
    },
  }
}

export function editorialDraft(body: unknown): Review {
  fields(body, ['district', 'place', 'category', 'url', 'observedAt', 'publishedAt', 'note', 'raw'])
  requireThat(
    typeof body.district === 'string' && districts.has(body.district) && key(body.category, categories),
  )
  const url = URL.parse(text(body.url, 10, 650))
  requireThat(
    url &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.pathname !== '/' &&
      Object.hasOwn(sourceDomains, url.hostname.replace(/^www\./, '')),
    'Use o link HTTPS de uma publicação de um veículo ou órgão cadastrado.',
  )
  url.search = ''
  url.hash = ''
  const publishedAt = verifiedDate(body.publishedAt)
  const observedAt = body.observedAt ? verifiedDate(body.observedAt) : null
  requireThat(!observedAt || observedAt <= publishedAt, 'A observação é posterior à fonte.')
  const now = new Date().toISOString()
  const id = randomUUID()
  return {
    id,
    receivedAt: now,
    related: null,
    street: null,
    advice: null,
    raw: body.raw ? editorialText(body.raw, 1, 1800) : null,
    draft: {
      id,
      district: body.district,
      place: editorialText(body.place, 3, 120),
      note: editorialText(body.note, 8, 500),
      category: body.category,
      source: url.hostname.endsWith('.gov.br') ? 'official' : 'press',
      url: url.href,
      publishedAt,
      observedAt,
      checkedAt: now,
      state: 'reported',
    },
  }
}
function editorialText(value: unknown, min: number, max: number) {
  const note = text(value, min, max)
  requireThat(
    !/(?:https?:|www\.|@|\bpix\b|(?:\d[ ()\-.]*){8})/i.test(note),
    'Retire links, contatos ou dados pessoais do texto.',
  )
  return note
}
export const publicNote = (value: unknown) => editorialText(value, 6, 500)
export function validateUpdate(previous: Bulletin, next: Bulletin) {
  requireThat(
    previous.district === next.district &&
      previous.place === next.place &&
      previous.category === next.category,
    'Uma atualização deve corresponder ao mesmo bairro, trecho e tipo.',
  )
  const prior = previous.observedAt || previous.publishedAt
  requireThat(
    next.observedAt &&
      (next.observedAt.length === 10 || prior.length === 10
        ? localDate(next.observedAt) > localDate(prior)
        : Date.parse(next.observedAt) > Date.parse(prior)),
    'Sem uma observação comprovadamente posterior, mantenha os registros separados.',
  )
}
function localDate(iso: string) {
  return iso.length === 10
    ? iso
    : new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
}
