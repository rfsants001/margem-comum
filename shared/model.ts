export type Point = [number, number]
export type District = { id: string; name: string; center: Point }
export type Street = { id: string; name: string; district: string; alias: string }
export type Catalog = { districts: District[]; streets: Street[] }
export const categories = { water: 'Alagamento', road: 'Interdição', support: 'Acolhimento' }
export type Category = keyof typeof categories
export const sources = { press: 'Imprensa', community: 'Comunidade', official: 'Órgão público' }
export const observations = {
  street: 'Água na rua',
  sidewalk: 'Água na calçada',
  building: 'Água entrando em imóveis',
  rising: 'Água subindo',
  falling: 'Água baixando',
  dry: 'Não vi mais água neste trecho',
}
export const timings = {
  now: 'Agora',
  half: 'Há 30 minutos',
  hour: 'Há 1 hora',
  unknown: 'Horário desconhecido',
}
export const states = {
  archive: 'Histórico',
  reported: 'Registro datado',
  closed: 'Encerramento informado',
}
export interface Bulletin {
  id: string
  district: string
  category: Category
  place: string
  note: string
  source: keyof typeof sources
  url: string | null
  publishedAt: string
  observedAt: string | null
  checkedAt: string
  state: keyof typeof states
}
export interface Submission {
  district: string
  street: string | null
  observation: keyof typeof observations
  timing: keyof typeof timings
  related: string | null
}
export interface Review {
  id: string
  draft: Bulletin
  receivedAt: string
  related: string | null
  advice: Advice | null
  raw: string | null
  street: string | null
}
export interface Advice {
  summary: string
  verdict: 'avaliar' | 'possível repetição' | 'divergência' | 'dados insuficientes'
  evidence: string
}
export interface AppConfig {
  siteKey: string | null
  mode: 'local' | 'protected' | 'disabled'
  ai: boolean
}
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export const sourceDomains: Record<string, string> = {
  'noticiasdemogi.com.br': 'Notícias de Mogi',
  'odiariodemogi.net.br': 'O Diário de Mogi',
  'diariodesuzano.com.br': 'Diário de Suzano',
  'mogidascruzes.sp.gov.br': 'Prefeitura de Mogi',
  'defesacivil.sp.gov.br': 'Defesa Civil de SP',
  'hub.spaguas.sp.gov.br': 'SP Águas',
}
export function sourceName(item: Bulletin) {
  if (!item.url) return 'Relato comunitário'
  try {
    return sourceDomains[new URL(item.url).hostname.replace(/^www\./, '')] || 'Fonte externa'
  } catch {
    return 'Fonte indisponível'
  }
}
export function day(value: string | null, short = false) {
  if (!value) return 'Sem data informada'
  const date = new Date(value.length === 10 ? value + 'T12:00:00-03:00' : value)
  return date.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: short ? 'short' : '2-digit',
    year: short ? undefined : 'numeric',
    ...(!short && value.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}
export function freshness(item: Bulletin, now = Date.now()) {
  if (item.state === 'archive') return 'Histórico'
  if (item.state === 'closed') return 'Encerramento informado'
  if (!item.observedAt || now - new Date(item.observedAt).getTime() > 86400000)
    return 'Sem atualização recente'
  return item.source === 'community' ? 'Relato sem confirmação externa' : 'Registro datado'
}
