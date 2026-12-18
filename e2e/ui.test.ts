import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TOTP, Secret } from 'otpauth'
import { chromium, expect } from '@playwright/test'
import { createApp } from '../server/app.ts'
import { random, derive } from '../server/security.ts'

test(
  'consulta por CEP, envio, revisão humana e leitura em tela pequena',
  { timeout: 50000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-browser-'))
    const password = random(),
      salt = random(),
      otp = new TOTP({ secret: new Secret() })
    writeFileSync(
      join(dir, 'admin.json'),
      JSON.stringify({
        salt,
        secret: otp.secret.base32,
        digest: (await derive(password, salt)).toString('hex'),
      }),
      { mode: 0o600 },
    )
    const app = createApp({ PORT: '4382', DATA_DIR: dir })
    t.after(async () => {
      await app.close()
      rmSync(dir, { recursive: true, force: true })
    })
    const url = await app.listen({ host: '127.0.0.1', port: 4382 })
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => void d.accept())
    page.setDefaultTimeout(4500)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const option = (name: string) => page.getByRole('option', { name, exact: true })
    await page.goto(url)
    const entries = page.locator('.entry')
    await expect(entries).toHaveCount(13)
    await expect(page.locator('.pin-shape')).toHaveCount(11)
    await button('Limites dos bairros').click()
    await expect(button('Limites dos bairros')).toHaveAttribute('aria-pressed', 'true')
    const search = page.getByLabel('Buscar bairro, rua ou CEP')
    await search.fill('08770-500')
    await page.getByRole('option').filter({ hasText: 'Sidney' }).click()
    await expect(entries).toHaveCount(2)
    await expect(page.locator('.reset')).toContainText('Ponte Grande')
    await entries.filter({ hasText: 'Sidney' }).click()
    await expect(page.locator('.detail')).toContainText('Histórico')
    await page.reload()
    await expect(page.locator('.detail')).toContainText('Sidney')
    await button('Todos os registros').click()

    await button('Relatar ocorrência').click()
    await expect(button('Enviar para revisão')).toBeDisabled()
    await page.locator('.modal input').first().fill('08770500')
    await page.getByRole('option').filter({ hasText: 'Sidney' }).click()
    await expect(page.locator('.modal')).toContainText('CEP 08770-500')
    await page.locator('.modal mat-select').first().click()
    await option('Água na rua').click()
    await page.locator('.modal mat-select').last().click()
    await option('Agora').click()
    await button('Enviar para revisão').click()
    await expect(page.locator('.modal')).toContainText('Relato recebido')
    await button('Concluir').click()
    await page.reload()
    await expect(entries).toHaveCount(13)

    await button('Sobre').click()
    await page.getByRole('link', { name: 'Acesso da moderação' }).click()
    await page.locator('input[name=password]').fill(password)
    await page.locator('input[name=otp]').fill(otp.generate())
    await button('Entrar').click()
    await expect(page.locator('article')).toContainText('Sidney')
    await button('Aprovar e publicar').click()
    await expect(page.locator('.admin')).toContainText('Publicação concluída')
    await button('Sair').click()
    await expect(entries).toHaveCount(14)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await button('Lista').click()
    await expect(entries).toHaveCount(14)
    await button('Filtros').click()
    await page.getByRole('menuitem', { name: 'Comunidade' }).click()
    await expect(entries).toHaveCount(1)
    await entries.first().click()
    await expect(page.locator('.detail')).toContainText('sem confirmação externa')
    await button('Ver canais de ajuda').click()
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(3)
    await button('Fechar').click()
    await button('Mapa').click()
    await expect(page.locator('.canvas')).toBeVisible()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    assert.deepEqual(errors, [])
  },
)
