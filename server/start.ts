import { createApp } from './app.ts'
import { existsSync } from 'node:fs'
process.umask(0o077)
if (!existsSync('dist/browser/index.html')) throw new Error('Execute npm run build antes de iniciar.')
const port = Number(process.env.PORT || 4300)
const app = createApp(process.env)
await app.listen({ port, host: '127.0.0.1' })
console.log('Margem Comum disponível em http://localhost:' + port)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void app.close()
  })
