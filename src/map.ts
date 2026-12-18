import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core'
import * as L from 'leaflet'
import { Icon } from './ui/icon'
import { Data, request } from './data'
import { type Point, type Bulletin, categories } from '../shared/model'

const shapes = {
  water: '<path d="M2 6q2.5 3 5 0t5 0 5 0 5 0M2 12q2.5 3 5 0t5 0 5 0 5 0M2 18q2.5 3 5 0t5 0 5 0 5 0"/>',
  road: '<path d="M5 3v3m14-3v3M5 14v7m14-7v7M3 20h4m10 0h4M8 6l-4 7m11-7-5 8m11-8-4 8"/><rect x="2" y="6" width="20" height="8" rx="1.5"/>',
  support: '<path d="M3 10 12 3l9 7v10H3zM9 14h6m-3-3v6"/>',
}
function markerIcon(row: Bulletin, count: number, selected: boolean) {
  const html =
    '<div class="pin-shape ' +
    row.category +
    (selected ? ' active' : '') +
    '"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">' +
    shapes[row.category] +
    '</svg>' +
    (count > 1 ? '<b>' + count + '</b>' : '') +
    '</div>'
  return L.divIcon({
    className: 'mc-pin',
    iconSize: [40, 44],
    iconAnchor: [20, 42],
    tooltipAnchor: [0, -38],
    html,
  })
}
@Component({
  selector: 'mc-map',
  imports: [Icon],
  template: `
    <div class="canvas" #surface aria-label="Mapa dos registros por bairro"></div>
    <div class="map-buttons">
      <button
        class="icon-btn"
        aria-label="Enquadrar todos os registros"
        title="Mostrar todos os registros"
        (click)="fit()"
      >
        <mc-icon name="expand" />
      </button>
      <button
        class="icon-btn"
        [class.pressed]="borders()"
        [attr.aria-pressed]="borders()"
        aria-label="Limites dos bairros"
        title="Limites dos bairros"
        (click)="toggle()"
      >
        <mc-icon name="layers" />
      </button>
    </div>
    <div class="zoom">
      <button class="icon-btn" aria-label="Aproximar" (click)="map.zoomIn()">
        <mc-icon name="plus" />
      </button>
      <button class="icon-btn" aria-label="Afastar" (click)="map.zoomOut()">
        <mc-icon name="minus" />
      </button>
    </div>
    @if (problem()) {
      <p class="map-note error">O mapa ficou indisponível. Os registros continuam na lista.</p>
    }
    <div class="legend">
      @for (k of keys; track k) {
        <button
          [class]="k"
          [class.dimmed]="category() && category() !== k"
          [attr.aria-pressed]="category() === k"
          (click)="filter.emit(category() === k ? '' : k)"
        >
          <i></i>{{ categories[k] }}
        </button>
      }
    </div>
  `,
})
export class GeoMap implements AfterViewInit, OnDestroy {
  @ViewChild('surface') surface!: ElementRef<HTMLElement>
  data = inject(Data)
  records = input.required<Bulletin[]>()
  selected = input('')
  focus = input('')
  category = input('')
  filter = output<string>()
  pick = output<Bulletin>()
  group = output<string>()
  categories = categories
  keys = ['water', 'road', 'support'] as const
  map!: L.Map
  layer = L.layerGroup()
  borders = signal(false)
  problem = signal(false)
  private outline = L.layerGroup()
  private resize?: ResizeObserver
  private current = ''
  private destroyed = false
  private paths: { path: L.Polyline; w: number }[] = []
  constructor() {
    effect(() => {
      const items = this.records(),
        focus = this.focus(),
        selected = this.selected()
      if (!this.map) return
      this.mark(items, selected)
      if (this.current !== focus) {
        this.current = focus
        const center = this.data.districts.get(focus)?.center
        if (center) {
          const urban = this.inCenter(center)
          if (!urban && !this.borders()) this.toggle()
          this.map.setView(center, urban ? 14 : 12.5, { animate: false })
        } else this.home()
      }
    })
  }
  private inCenter([lat, lon]: Point) {
    return lat >= -23.594 && lat <= -23.454 && lon >= -46.295 && lon <= -46.096
  }
  private home() {
    this.map.setView([-23.5117, -46.195], this.map.getSize().x < 500 ? 13.25 : 14, { animate: false })
  }
  ngAfterViewInit() {
    this.map = L.map(this.surface.nativeElement, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.25,
      minZoom: 10,
      maxZoom: 16,
      maxBounds: [
        [-23.91, -46.6],
        [-23.1, -45.7],
      ],
      preferCanvas: true,
      scrollWheelZoom: false,
    })
    this.home()
    const attr = L.control.attribution({ prefix: false }).addTo(this.map)
    attr.addAttribution(
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · <a href="/data/NOTICE.txt" target="_blank" rel="noopener">Prefeitura de Mogi</a>',
    )
    this.layer.addTo(this.map)
    this.resize = new ResizeObserver(() => this.map.invalidateSize({ pan: true, animate: false }))
    this.resize.observe(this.surface.nativeElement)
    this.map.on('zoomend', () => {
      this.restyle()
      this.mark(this.records(), this.selected())
    })
    this.mark(this.records(), this.selected())
    this.load().catch(() => this.problem.set(true))
  }
  private async load() {
    const [base, limits] = await Promise.all([
      request<Record<string, Point[][]>>('/data/base.json'),
      request<Record<string, Point[][]>>('/data/borders.json'),
    ])
    if (this.destroyed) return
    for (const polygons of Object.values(limits)) {
      L.polygon(
        polygons.map((p) => [p]),
        { interactive: false, stroke: false, fill: true, fillColor: '#e7edeb', fillOpacity: 1 },
      ).addTo(this.map)
      L.polygon(
        polygons.map((p) => [p]),
        {
          interactive: false,
          fill: false,
          color: '#447769',
          weight: 1,
          opacity: 0.55,
          dashArray: '5 4',
        },
      ).addTo(this.outline)
    }
    if (!this.borders()) this.map.removeLayer(this.outline)
    const line = (key: string, color: string, w: number, dashArray?: string) => {
      const path = L.polyline(base[key], {
        color,
        interactive: false,
        weight: w,
        dashArray,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(this.map)
      this.paths.push({ path, w })
    }
    for (const [k, fillColor] of [
      ['park', '#c4e3c7'],
      ['water', '#99d6e7'],
    ]) {
      L.polygon(
        base[k].map((p) => [p]),
        { interactive: false, stroke: false, fillOpacity: 1, fillColor },
      ).addTo(this.map)
    }
    line('stream', '#9ed8e8', 2.4)
    line('river', '#78c6e5', 11)
    line('road', '#ffffff', 2.8)
    line('rail', '#bcc9c9', 2.5)
    line('rail', '#fff', 1.3, '5 6')
    line('avenue', '#d3dcda', 6.4)
    line('avenue', '#fff', 5)
    line('main', '#e1d2ac', 8)
    line('main', '#ffedbe', 6.3)
    this.restyle()
    if (this.borders()) this.outline.eachLayer((p) => (p as L.Path).bringToFront())
    const text = (p: Point, s: string, cls: string) => {
      const tag = document.createElement('span')
      tag.textContent = s
      L.marker(p, {
        interactive: false,
        keyboard: false,
        zIndexOffset: -4000,
        icon: L.divIcon({ className: 'map-text ' + cls, html: tag, iconSize: [0, 0] }),
      }).addTo(this.map)
    }
    const labels = L.layerGroup().addTo(this.map)
    const render = () => {
      const taken: L.Point[] = []
      labels.clearLayers()
      const z = this.map.getZoom()
      for (const d of [...this.data.districts.values()].sort(
        (a, b) =>
          Number(this.records().some((v) => v.district === b.id)) -
          Number(this.records().some((v) => v.district === a.id)),
      )) {
        const p = this.map.latLngToLayerPoint(d.center)
        if (taken.some((t) => Math.abs(t.x - p.x) < (z < 12 ? 125 : 105) && Math.abs(t.y - p.y) < 46))
          continue
        taken.push(p)
        const tag = document.createElement('span')
        tag.textContent = d.name
        L.marker(d.center, {
          interactive: false,
          keyboard: false,
          zIndexOffset: -3200,
          icon: L.divIcon({ className: 'map-text', html: tag, iconSize: [0, 0] }),
        }).addTo(labels)
      }
    }
    render()
    this.map.on('zoomend', render)
    for (const [p, t, c] of [
      [[-23.5201549, -46.2191341], 'Rio Tietê', 'rio'],
      [[-23.5116172, -46.170014], 'Rio Tietê', 'rio'],
      [[-23.5136532, -46.183286], 'Av. Ismael Alves dos Santos', 'via'],
    ] as [Point, string, string][])
      text(p, t, c)
  }
  private restyle() {
    const z = this.map.getZoom()
    for (const { path, w } of this.paths)
      path.setStyle({ weight: Math.max(0.55, w * Math.pow(1.55, z - 14)) })
    this.surface.nativeElement.classList.toggle('wide', z < 13.5)
  }
  private mark(items: Bulletin[], selected: string) {
    this.layer.clearLayers()
    const groups = new Map<string, Bulletin[]>()
    for (const record of items) {
      if (!groups.has(record.district)) groups.set(record.district, [])
      groups.get(record.district)!.push(record)
    }
    for (const [name, list] of groups) {
      const d = this.data.districts.get(name)
      if (!d) continue
      const row = list.find((b) => b.id === selected) || list[0]
      const title =
        d.name + ' · ' + (list.length > 1 ? list.length + ' registros' : categories[row.category])
      const tip = document.createElement('span')
      tip.textContent = title
      L.marker(d.center, {
        icon: markerIcon(row, list.length, row.id === selected),
        title,
        alt: title,
        riseOnHover: true,
        zIndexOffset: row.id === selected ? 1000 : 0,
      })
        .bindTooltip(tip, { direction: 'top' })
        .on('click', () => (list.length > 1 ? this.group.emit(name) : this.pick.emit(row)))
        .addTo(this.layer)
    }
  }
  toggle() {
    this.borders.update((b) => !b)
    if (this.borders()) {
      this.outline.addTo(this.map)
      this.outline.eachLayer((p) => (p as L.Path).bringToFront())
    } else this.outline.remove()
  }
  fit() {
    const coords = this.records().map((b) => this.data.districts.get(b.district)!.center)
    if (coords.length)
      this.map.fitBounds(L.latLngBounds(coords), {
        paddingTopLeft: [50, 98],
        paddingBottomRight: [50, 68],
        maxZoom: 14.5,
      })
    else this.home()
  }
  ngOnDestroy() {
    this.destroyed = true
    this.resize?.disconnect()
    this.map?.remove()
  }
}
