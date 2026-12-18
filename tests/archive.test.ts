import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const data = (name: string) => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'))
const { streets, districts } = data('locations')
const borders = data('borders')
const archive = data('archive')

test('todos os setores têm código único e referência no interior do polígono', () => {
  assert.equal(new Set(districts.map((d: { id: string }) => d.id)).size, 107)
  for (const {
    id,
    center: [y, x],
  } of districts) {
    const inside = borders[id].some((ring: number[][]) => {
      let hit = false
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1],
          [c, d] = ring[i]
        if (a > y !== c > y && x < ((d - b) * (y - a)) / (c - a) + b) hit = !hit
      }
      return hit
    })
    assert.ok(inside, id)
  }
})
test('cadastro postal íntegro, incluindo nomes ambíguos', () => {
  assert.equal(new Set(streets.map((s: { id: string }) => s.id)).size, 2994)
  for (const s of streets) {
    assert.match(s.id, /^\d{8}$/)
    assert.ok(borders[s.district])
  }
  assert.equal(
    streets.filter((s: { name: string }) => s.name === 'Rua Doutor Deodato Wertheimer').length,
    7,
  )
  assert.equal(streets.find((s: { id: string }) => s.id === '08770500').district, 'ponte-grande')
})
test('todos os pontos históricos têm fonte, datas consistentes e local conhecido', () => {
  const ids = new Set()
  for (const item of archive) {
    assert.ok(!ids.has(item.id))
    ids.add(item.id)
    assert.ok(borders[item.district])
    assert.equal(item.state, 'archive')
    assert.equal(item.source, 'press')
    assert.ok(
      ['www.diariodesuzano.com.br', 'www.odiariodemogi.net.br', 'noticiasdemogi.com.br'].includes(
        new URL(item.url).hostname,
      ),
    )
    assert.ok(item.publishedAt <= item.checkedAt)
    assert.ok(!item.observedAt || item.observedAt <= item.publishedAt)
    assert.doesNotMatch(item.place, /Pró-Hiper|Antônio de Almeida|Kobayashi/i)
  }
  assert.equal(ids.size, 13)
})
