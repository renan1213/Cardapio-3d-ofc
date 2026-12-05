import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// Endereço público (sem Vercel Authentication) usado pelo Google Scene Viewer para
// baixar o GLB quando o domínio aberto é protegido. A Vercel expõe o domínio de
// produção no build; o valor fixo (domínio de produção deste projeto) cobre builds locais.
// As URLs de deploy (cardapio-3d-<hash>-julio-7b38.vercel.app) respondem 302 para o login.
const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || 'cardapio-3d-ofc-ten.vercel.app'
const require = createRequire(import.meta.url)
const enginePackage = require.resolve('@8thwall/engine-binary/package.json')
const enginePath = `external/8thwall/${require(enginePackage).version}/`
const engineDir = join(dirname(enginePackage), 'dist')
const engineFiles = ['xr.js', 'xr-slam.js', 'LICENSE']

// Serve os artefatos oficiais byte a byte, com os nomes relativos usados pelo runtime.
function androidEngine() {
  return {
    name: 'android-8thwall-engine',
    configureServer(server) {
      server.middlewares.use(`/${enginePath}`, (req, res, next) => {
        const file = req.url.split('?')[0].slice(1)
        if (!engineFiles.includes(file)) return next()
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8')
        res.end(readFileSync(join(engineDir, file)))
      })
    },
    generateBundle() {
      for (const file of engineFiles) {
        this.emitFile({ type: 'asset', fileName: enginePath + file, source: readFileSync(join(engineDir, file)) })
      }
    },
  }
}

export default defineConfig({
  plugins: [androidEngine()],
  server: { host: true, port: 5173 },
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    __PUBLIC_SITE_ORIGIN__: JSON.stringify(`https://${productionHost}`),
    __ANDROID_XR_ENGINE_PATH__: JSON.stringify(enginePath),
  },
})
