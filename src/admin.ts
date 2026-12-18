import { Component, inject, output, signal } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { Data, request } from './data'
import { Icon } from './ui/icon'
import { categories, day, sourceName, type Review, type Bulletin, type Advice } from '../shared/model'

function blank() {
  return {
    district: '',
    category: 'water',
    place: '',
    note: '',
    url: '',
    raw: '',
    publishedAt: '',
    observedAt: '',
  }
}
@Component({ selector: 'mc-admin', imports: [FormsModule, Icon], templateUrl: './admin.html' })
export class Admin {
  leave = output()
  data = inject(Data)
  active = signal(false)
  queue = signal<Review[]>([])
  busy = signal(false)
  problem = signal('')
  success = signal('')
  password = ''
  otp = ''
  tab = 'inbox'
  article = blank()
  categories = Object.entries(categories)
  labels = categories
  states: Record<string, string> = {}
  targets: Record<string, string> = {}
  day = day
  sourceName = sourceName
  constructor() {
    this.load().catch(() => this.active.set(false))
  }
  async load() {
    const list = await request<Review[]>('/api/admin/queue')
    this.queue.set(list)
    this.active.set(true)
  }
  async run(fn: () => Promise<void>) {
    if (this.busy()) return
    this.busy.set(true)
    this.problem.set('')
    this.success.set('')
    try {
      await fn()
    } catch (e) {
      const msg = (e as Error).message
      this.problem.set(msg)
      if (msg.includes('Entre novamente')) this.active.set(false)
    } finally {
      this.busy.set(false)
    }
  }
  login() {
    this.run(async () => {
      const auth = { password: this.password, otp: this.otp }
      this.password = ''
      this.otp = ''
      await request('/api/admin/login', auth)
      await this.load()
    })
  }
  logout() {
    this.run(async () => {
      await request('/api/admin/logout', {})
      this.queue.set([])
      this.active.set(false)
      this.leave.emit()
    })
  }
  save() {
    this.run(async () => {
      await request('/api/admin/sources', this.article)
      this.article = blank()
      await this.load()
      this.tab = 'inbox'
      this.success.set('Fonte adicionada à fila privada.')
    })
  }
  suggest(item: Review) {
    this.run(async () => {
      item.advice = await request<Advice>('/api/admin/suggest/' + item.id, {})
    })
  }
  matches(row: Review) {
    return this.data
      .records()
      .filter(
        (r) =>
          r.district === row.draft.district &&
          r.category === row.draft.category &&
          r.place === row.draft.place,
      )
  }
  review(item: Review, reject = false) {
    this.run(async () => {
      const target = this.targets[item.id]
      const action = reject ? 'reject' : target ? 'update' : 'publish'
      if (
        !confirm(
          reject
            ? 'Descartar o envio?'
            : 'Conferiu local, fonte, privacidade e horário? Esta versão ficará pública.',
        )
      )
        return
      await request('/api/admin/review/' + item.id, {
        action,
        note: item.draft.note,
        state: this.states[item.id] || 'reported',
        target,
      })
      await Promise.all([this.data.refresh(), this.load()])
      this.success.set(reject ? 'Envio descartado.' : 'Publicação concluída.')
    })
  }
  retract(item: Bulletin) {
    this.run(async () => {
      if (!confirm('Voltar à versão anterior ou ocultar o registro se ele não tiver histórico?')) return
      await request('/api/admin/retract/' + item.id, {})
      await this.data.refresh()
      this.success.set('Publicação revertida.')
    })
  }
}
