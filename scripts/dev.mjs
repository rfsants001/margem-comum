import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
const build = spawn('ng', ['build', '--configuration', 'development', '--watch'], { stdio: 'inherit' })
let api
const loader = setInterval(() => {
  if (existsSync('dist/browser/index.html')) {
    clearInterval(loader)
    api = spawn(process.execPath, ['--watch', '--env-file-if-exists=.env', 'server/start.ts'], {
      stdio: 'inherit',
    })
  }
}, 500)
build.once('exit', (code) => {
  clearInterval(loader)
  api?.kill()
  process.exitCode = code ?? 0
})
