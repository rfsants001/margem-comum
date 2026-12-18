import { Injectable, signal } from '@angular/core'
import {
  type Catalog,
  type Bulletin,
  type AppConfig,
  type Street,
  type District,
  normalize,
} from '../shared/model'

const session = crypto.randomUUID()
export async function request<T>(url: string, body?: unknown): Promise<T> {
  const signal = AbortSignal.timeout(25000)
  const response = await fetch(
    url,
    body === undefined
      ? { signal }
      : {
          signal,
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-mc-session': session },
          body: JSON.stringify(body),
        },
  )
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || 'Não foi possível completar a operação.')
  }
  return response.json()
}
export type Suggestion = { district: District; street?: Street; index: string }
export const postal = (s: string) => s.slice(0, 5) + '-' + s.slice(5)
@Injectable({ providedIn: 'root' })
export class Data {
  records = signal<Bulletin[]>([])
  config = signal<AppConfig>({ mode: 'disabled', siteKey: null, ai: false })
  ready = signal(false)
  offline = signal(false)
  districts = new Map<string, District>()
  streets = new Map<string, Street>()
  places: Suggestion[] = []
  async init() {
    const { districts, streets } = await request<Catalog>('/data/locations.json')
    for (const d of districts) this.districts.set(d.id, d)
    for (const s of streets) this.streets.set(s.id, s)
    const locations = districts
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((d) => ({ district: d, index: normalize(d.name) }))
    const roads = streets.map((s) => {
      const d = this.districts.get(s.district)!
      return {
        district: d,
        street: s,
        index: normalize(s.name + ' ' + s.alias + ' ' + d.name + ' ' + s.id),
      }
    })
    this.places = [...locations, ...roads]
    await this.refresh()
    this.ready.set(true)
  }
  async refresh() {
    try {
      const [items, config] = await Promise.all([
        request<Bulletin[]>('/api/records'),
        request<AppConfig>('/api/config'),
      ])
      this.records.set(items)
      this.config.set(config)
      this.offline.set(false)
    } catch {
      this.offline.set(true)
      this.config.set({ mode: 'disabled', siteKey: null, ai: false })
      if (!this.ready()) throw new Error('Falha na consulta inicial.')
    }
  }
  name(id: string) {
    return this.districts.get(id)?.name || 'Bairro não identificado'
  }
  find(q: string, district?: string) {
    const terms = normalize(q.replace(/(\d{5})-?(\d{3})/, '$1$2')).split(' ')
    return this.places.filter(
      (p) => (!district || p.district.id === district) && terms.every((t) => p.index.includes(t)),
    )
  }
}
