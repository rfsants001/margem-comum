import { Component, HostListener, inject, signal, computed, ViewChild, ElementRef } from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import { FormsModule } from '@angular/forms'
import { MatDialog } from '@angular/material/dialog'
import { MatMenuModule } from '@angular/material/menu'
import { MatAutocompleteModule } from '@angular/material/autocomplete'
import { MatTooltipModule } from '@angular/material/tooltip'
import { MatProgressBarModule } from '@angular/material/progress-bar'
import { GeoMap } from './map'
import { Icon } from './ui/icon'
import { Data, request, postal, type Suggestion } from './data'
import {
  day,
  freshness,
  sourceName,
  categories,
  sources,
  normalize,
  type Bulletin,
} from '../shared/model'
import { InfoDialog, ReportDialog } from './dialogs'
import { Admin } from './admin'

@Component({
  selector: 'mc-app',
  templateUrl: './app.html',
  imports: [
    FormsModule,
    MatAutocompleteModule,
    MatMenuModule,
    MatTooltipModule,
    MatProgressBarModule,
    Icon,
    GeoMap,
    Admin,
  ],
})
export class App {
  data = inject(Data)
  modals = inject(MatDialog)
  category = signal('')
  source = signal('')
  district = signal('')
  query = signal('')
  search = signal('')
  descending = signal(true)
  selected = signal<Bulletin | null>(null)
  history = signal<Bulletin[]>([])
  error = signal('')
  copy = signal('')
  review = signal(false)
  mobileList = signal(false)
  historyError = signal(false)
  updating = signal(false)
  @ViewChild('side') side?: ElementRef<HTMLElement>
  @ViewChild(GeoMap) map?: GeoMap
  day = day
  freshness = freshness
  sourceName = sourceName
  categories = categories
  sources = sources
  postal = postal
  types = Object.entries(categories)
  origins = Object.entries(sources)
  displaySuggestion = (p: Suggestion | string) =>
    typeof p === 'string' ? p : p?.street?.name || p?.district.name || ''
  categoryName = computed(() => this.types.find(([k]) => k === this.category())?.[1])
  sourceLabel = computed(() => this.origins.find(([k]) => k === this.source())?.[1])
  options = computed(() => {
    if (!this.data.ready()) return []
    const txt = this.query().trim()
    return (
      txt
        ? this.data.find(txt)
        : this.data.places.filter(
            (p) => !p.street && this.data.records().some((r) => r.district === p.district.id),
          )
    ).slice(0, 10)
  })
  shown = computed(() => {
    const term = normalize(this.search())
    const items = this.data
      .records()
      .filter(
        (b) =>
          (!this.category() || this.category() === b.category) &&
          (!this.source() || this.source() === b.source) &&
          (!this.district() || this.district() === b.district) &&
          (!term || normalize(this.data.name(b.district) + ' ' + b.place).includes(term)),
      )
    return this.descending() ? items : items.slice().reverse()
  })
  historical = computed(
    () =>
      this.data.records().length > 0 &&
      this.data.records().every((b) => b.state === 'archive' && b.publishedAt.startsWith('2026-12')),
  )
  hasFilter = computed(() => !!(this.district() || this.source() || this.category() || this.search()))
  constructor() {
    this.init()
  }
  async init() {
    this.error.set('')
    try {
      await this.data.init()
      this.route()
    } catch {
      this.error.set('Não foi possível carregar os registros. Verifique sua conexão e tente novamente.')
    }
  }
  async refresh() {
    if (this.updating()) return
    this.updating.set(true)
    try {
      await this.data.refresh()
      this.route()
    } finally {
      this.updating.set(false)
    }
  }
  @HostListener('window:hashchange')
  route() {
    const value = location.hash.slice(1)
    this.review.set(value === 'revisao')
    if (value.startsWith('registro/')) {
      const row = this.data.records().find((b) => b.id === value.slice(9))
      if (row) {
        this.pick(row)
        return
      }
      this.copy.set('Esse registro não está mais disponível.')
    }
    this.selected.set(null)
  }
  menu(section: 'help' | 'about') {
    this.modals.open(InfoDialog, {
      data: section,
      width: '540px',
      maxWidth: '94vw',
      autoFocus: 'dialog',
    })
  }
  report(related: Bulletin | null = null) {
    this.modals.open(ReportDialog, {
      data: { related, district: this.district() },
      width: '540px',
      maxWidth: '95vw',
      autoFocus: 'dialog',
      disableClose: false,
    })
  }
  choose(option: Suggestion) {
    this.back()
    this.query.set(option.street?.name || option.district.name)
    this.search.set('')
    this.district.set(option.district.id)
    this.resetList()
  }
  typing(value: string) {
    this.back()
    this.query.set(value)
    this.search.set(value)
    this.district.set('')
    this.resetList()
  }
  group(id: string) {
    this.choose({ district: this.data.districts.get(id)!, index: '' })
    this.mobileList.set(true)
  }
  resetList() {
    this.side?.nativeElement.scrollTo(0, 0)
  }
  setFilter(c: string) {
    this.back()
    this.category.set(c)
    this.resetList()
  }
  clear() {
    this.typing('')
    this.source.set('')
    this.category.set('')
    this.copy.set('')
  }
  home() {
    this.review.set(false)
    this.clear()
    this.mobileList.set(false)
  }
  pick(row: Bulletin) {
    this.selected.set(row)
    this.history.set([])
    this.historyError.set(false)
    this.copy.set('')
    this.mobileList.set(true)
    if (location.hash !== '#registro/' + row.id)
      window.history.pushState(null, '', '#registro/' + row.id)
    this.resetList()
    request<Bulletin[]>('/api/records/' + row.id + '/history')
      .then((rows) => {
        if (this.selected()?.id === row.id) this.history.set(rows)
      })
      .catch(() => this.historyError.set(true))
  }
  back() {
    this.selected.set(null)
    this.copy.set('')
    if (location.hash) window.history.replaceState(null, '', location.pathname)
  }
  async share() {
    try {
      await navigator.clipboard.writeText(location.href)
      this.copy.set('Link copiado.')
    } catch {
      this.copy.set(location.href)
    }
  }
}
bootstrapApplication(App).catch(console.error)
