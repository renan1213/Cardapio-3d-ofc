import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const enginePackage = require.resolve('@8thwall/engine-binary/package.json')
const enginePath = `external/8thwall/${require(enginePackage).version}/`
const engineDir = join(dirname(enginePackage), 'dist')
const engineFiles = ['xr.js', 'xr-slam.js', 'LICENSE']
const dracoDir = join(dirname(require.resolve('three')), '../examples/jsm/libs/draco/gltf')
const dracoFiles = ['draco_decoder.wasm', 'draco_wasm_wrapper.js', 'draco_decoder.js']

// Serve os artefatos oficiais byte a byte, com os nomes relativos usados pelo runtime.
function staticRuntime(name, prefix, dir, files) {
  return {
    name,
    configureServer(server) {
      server.middlewares.use(`/${prefix}`, (req, res, next) => {
        const file = req.url.split('?')[0].slice(1)
        if (!files.includes(file)) return next()
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : 'text/plain; charset=utf-8')
        res.end(readFileSync(join(dir, file)))
      })
    },
    generateBundle() {
      for (const file of files) {
        this.emitFile({ type: 'asset', fileName: prefix + file, source: readFileSync(join(dir, file)) })
      }
    },
  }
}

export default defineConfig({
  plugins: [
    staticRuntime('android-xr', enginePath, engineDir, engineFiles),
    staticRuntime('gltf-draco', 'external/draco/', dracoDir, dracoFiles),
  ],
  server: { host: true, port: 5173 },
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    __ANDROID_XR_ENGINE_PATH__: JSON.stringify(enginePath),
  },
})
