import { defineConfig } from 'vite'

// Endereço público (sem Vercel Authentication) usado pelo Google Scene Viewer para
// baixar o GLB quando o domínio aberto é protegido. A Vercel expõe o domínio de
// produção no build; o valor fixo (domínio de produção deste projeto) cobre builds locais.
// As URLs de deploy (cardapio-3d-<hash>-julio-7b38.vercel.app) respondem 302 para o login.
const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || 'cardapio-3d-ofc-ten.vercel.app'

export default defineConfig({
  server: { host: true, port: 5173 },
  build: { chunkSizeWarningLimit: 2000 },
  define: { __PUBLIC_SITE_ORIGIN__: JSON.stringify(`https://${productionHost}`) },
})
