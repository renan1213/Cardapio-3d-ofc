import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const system = join(root, 'sistema')
const key = 'brasa-burger'
const build = await mkdtemp(join(tmpdir(), 'cardapio-build-'))
const assets = join(system, 'public', 'experiencias', key)
const pages = join(system, 'generated', 'menus')

try {
  execFileSync(process.execPath, [
    join(root, 'node_modules/vite/bin/vite.js'),
    'build', '--base', `/experiencias/${key}/`, '--outDir', build, '--emptyOutDir',
  ], { cwd: root, stdio: 'inherit' })

  await rm(assets, { recursive: true, force: true })
  await mkdir(pages, { recursive: true })
  await cp(join(build, 'index.html'), join(pages, `${key}.html`))
  await cp(build, assets, {
    recursive: true,
    filter: (source) => !['index.html', 'qr', 'robots.txt'].some((name) => source === join(build, name)),
  })
} finally {
  await rm(build, { recursive: true, force: true })
}
