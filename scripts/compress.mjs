import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync, constants } from 'node:zlib'

const root = 'dist/browser'
let total = 0,
  compact = 0
for (const name of readdirSync(root, { recursive: true })) {
  if (!/\.(js|css|html|json|svg)$/.test(name)) continue
  const path = join(root, name)
  const source = readFileSync(path)
  if (source.length < 1024) continue
  const br = brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } })
  writeFileSync(path + '.br', br)
  writeFileSync(path + '.gz', gzipSync(source, { level: 7 }))
  total += source.length
  compact += br.length
}
console.log(
  'Arquivos pré-comprimidos com Brotli e gzip. Tamanho total em KiB (original / Brotli)',
  Math.ceil(total / 1024),
  '/',
  Math.ceil(compact / 1024),
)
