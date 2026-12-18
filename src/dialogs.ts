import {
  Component,
  inject,
  signal,
  ViewChild,
  ElementRef,
  AfterViewInit,
  OnDestroy,
} from '@angular/core'
import { FormsModule } from '@angular/forms'
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog'
import { MatFormFieldModule } from '@angular/material/form-field'
import { MatInputModule } from '@angular/material/input'
import { MatAutocompleteModule } from '@angular/material/autocomplete'
import { MatSelectModule } from '@angular/material/select'
import { Data, request, postal, type Suggestion } from './data'
import { type Bulletin, observations, timings } from '../shared/model'
import { Icon } from './ui/icon'

@Component({
  imports: [Icon, MatDialogModule],
  template: ` <div class="modal">
    <div class="bar">
      <span class="pill"><mc-icon [name]="help ? 'help' : 'info'" />Margem Comum</span
      ><button aria-label="Fechar" class="icon-btn" mat-dialog-close><mc-icon name="x" /></button>
    </div>
    @if (help) {
      <h2>Canais de ajuda</h2>
      <p>Em uma emergência, procure o serviço responsável. O envio de relatos não aciona socorro.</p>
      @for (item of phones; track item.number) {
        <div class="bar pane phone">
          <div>
            <strong>{{ item.title }}</strong
            ><br /><a class="small" [href]="item.url" target="_blank" rel="noopener"
              >Fonte oficial <mc-icon name="out"
            /></a>
          </div>
          <a [href]="'tel:' + item.number" class="action"><mc-icon name="phone" />{{ item.number }}</a>
        </div>
      }
      <p class="small muted">
        Fontes consultadas em 18/12/2026. Um registro antigo de acolhimento não indica vagas atuais.
      </p>
      <a
        href="https://www.gov.br/mdr/pt-br/assuntos/protecao-e-defesa-civil/alertas-de-desastres-1"
        target="_blank"
        rel="noopener"
        >Como receber alertas da Defesa Civil <mc-icon name="out"
      /></a>
      <a href="https://mapainterativo.cemaden.gov.br/" target="_blank" rel="noopener"
        >Consultar chuva nos pluviômetros do Cemaden <mc-icon name="out"
      /></a>
      <a href="https://hub.spaguas.sp.gov.br/" target="_blank" rel="noopener"
        >Sala de Situação da SP Águas <mc-icon name="out"
      /></a>
    } @else {
      <h2>Informação por bairro</h2>
      <p>
        O Margem Comum reúne registros de alagamentos em Mogi das Cruzes. É um projeto comunitário
        independente, sem fins lucrativos e sem ligação com a Prefeitura.
      </p>
      <p>
        Os pontos representam bairros. Um número junto ao marcador indica quantos registros foram
        agrupados. A cobertura depende das fontes disponíveis. Este mapa não determina rotas seguras nem
        mostra a extensão da inundação.
      </p>
      <p>
        Todo relato aguarda uma pessoa revisora. A IA pode auxiliar na comparação das fontes. A aprovação
        humana não confirma por si só um relato comunitário.
      </p>
      <p class="small muted">
        O cadastro municipal de 2023 pode estar incompleto. O mapa usa ruas e áreas verdes do
        OpenStreetMap no núcleo urbano. Nos demais bairros, mostra os limites do município e os registros
        disponíveis.
      </p>
      <a href="/data/NOTICE.txt" target="_blank" rel="noopener"
        >Créditos e dados cartográficos <mc-icon name="out"
      /></a>
      <a href="https://github.com/rfsants001/margem-comum" target="_blank" rel="noopener"
        >Código aberto e correções <mc-icon name="out"
      /></a>
      <a href="#revisao" mat-dialog-close class="link-btn"
        ><mc-icon name="login" />Acesso da moderação</a
      >
    }
  </div>`,
})
export class InfoDialog {
  help = inject(MAT_DIALOG_DATA) === 'help'
  phones = [
    { title: 'Defesa Civil', number: '199', url: 'https://www.mogidascruzes.sp.gov.br/' },
    {
      title: 'Corpo de Bombeiros',
      number: '193',
      url: 'https://www2.policiamilitar.sp.gov.br/faleconosco/faq.aspx',
    },
    {
      title: 'SAMU',
      number: '192',
      url: 'https://www.gov.br/saude/pt-br/composicao/saes/samu-192/samu-192/',
    },
  ]
}
type Turnstile = {
  render: (el: HTMLElement, settings: object) => string
  remove: (id: string) => void
  reset: (id: string) => void
}
const win = window as Window & { turnstile?: Turnstile }

@Component({
  imports: [
    Icon,
    MatDialogModule,
    FormsModule,
    MatInputModule,
    MatFormFieldModule,
    MatSelectModule,
    MatAutocompleteModule,
  ],
  templateUrl: './report.html',
})
export class ReportDialog implements AfterViewInit, OnDestroy {
  data = inject(Data)
  ctx = inject<{ related: Bulletin | null; district: string }>(MAT_DIALOG_DATA)
  district = this.ctx.related?.district || this.ctx.district
  query = this.data.districts.get(this.district)?.name || ''
  streetId: string | null = null
  streetText = ''
  observations = Object.entries(observations)
  timings = Object.entries(timings)
  observation = ''
  timing = ''
  pending = signal(false)
  sent = signal(false)
  problem = signal('')
  token = signal('')
  clientId = crypto.randomUUID()
  widget?: string
  destroyed = false
  @ViewChild('challenge') challenge?: ElementRef<HTMLElement>
  postal = postal
  display = (p: Suggestion | string) =>
    typeof p === 'string' ? p : p?.street?.name || p?.district.name || ''
  options() {
    return this.data.find(this.query).slice(0, 25)
  }
  roads() {
    return this.data
      .find(this.streetText, this.district)
      .filter((p) => p.street)
      .slice(0, 20)
  }
  choose(p: Suggestion) {
    this.district = p.district.id
    this.query = p.district.name
    this.streetText = p.street?.name || ''
    this.streetId = p.street?.id || null
  }
  type(q: string) {
    this.query = q
    this.district = ''
    this.streetId = null
    this.streetText = ''
  }
  only() {
    this.streetId = null
    this.streetText = ''
  }
  async ngAfterViewInit() {
    const cfg = this.data.config()
    if (cfg.mode !== 'protected') return
    try {
      if (!win.turnstile)
        await new Promise<void>((ok, fail) => {
          const script = document.createElement('script')
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
          script.onload = () => ok()
          script.onerror = () => fail()
          document.head.appendChild(script)
        })
      if (this.destroyed || !this.challenge) return
      this.widget = win.turnstile!.render(this.challenge.nativeElement, {
        sitekey: cfg.siteKey,
        action: 'report',
        language: 'pt-BR',
        size: 'flexible',
        callback: (token: string) => {
          this.token.set(token)
          this.problem.set('')
        },
        'expired-callback': () => this.token.set(''),
        'error-callback': () => {
          this.token.set('')
          this.problem.set('Não foi possível verificar o envio. Tente novamente.')
        },
      })
    } catch {
      this.problem.set('Verificação indisponível. Tente novamente mais tarde.')
    }
  }
  ngOnDestroy() {
    this.destroyed = true
    if (this.widget) win.turnstile?.remove(this.widget)
  }
  canSend() {
    return !!(
      this.district &&
      (!this.streetText || this.streetId) &&
      this.timing &&
      this.observation &&
      !this.pending() &&
      (this.data.config().mode === 'local' || this.token())
    )
  }
  async submit() {
    if (!this.canSend()) return
    this.pending.set(true)
    this.problem.set('')
    try {
      await request('/api/reports', {
        district: this.district,
        street: this.streetId,
        observation: this.observation,
        timing: this.timing,
        related: this.ctx.related?.district === this.district ? this.ctx.related.id : null,
        token: this.token(),
        clientId: this.clientId,
      })
      this.sent.set(true)
    } catch (e) {
      this.problem.set((e as Error).message)
      this.token.set('')
      if (this.widget) win.turnstile?.reset(this.widget)
    } finally {
      this.pending.set(false)
    }
  }
}
