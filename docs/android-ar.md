# RA no Android — WebXR dentro do cardápio

## Fluxo atual (a partir de 05/12/2026)
Toque em **Ver na minha mesa** (card ou ficha) → `navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root } })` → o Chrome abre a **câmera real dentro da própria página** com rastreamento 6DoF (ARCore do aparelho) → a mira aparece sobre a mesa real detectada → toque coloca o GLB original em **tamanho real** → gestos ajustam.

Nada de Scene Viewer, `intent://`, aplicativo externo, `getUserMedia`, câmera simulada ou visualizador 3D com fundo artificial.

## Arquivos
- `src/lib/android-webxr.js`: verificação de suporte, sessão, interface sobre a câmera (dom-overlay), gestos, mensagens de erro e encerramento.
- `src/lib/android-webxr-scene.js`: Three.js com `renderer.xr`, hit-test (centro da tela e sob o dedo), mira, GLB, sombra, perda de rastreamento. Carregado sob demanda (pré-carregado em segundo plano só quando o aparelho suporta).
- `src/main.js`: apenas os ramos `android` chamam o módulo acima.
- iPhone: `src/lib/ar-viewer.js` (Quick Look) não foi alterado.

## Gestos
| Ação | Resultado |
|---|---|
| Toque (sem produto) | coloca na superfície sob o dedo (ou na mira) |
| Toque (com produto) | muda o produto de lugar |
| Arrastar 1 dedo | move sobre a superfície real (hit-test do toque) |
| Pinça | tamanho (50%–300%; 100% = tamanho real) |
| Girar 2 dedos | gira o produto |
| Tamanho real / Reposicionar / Fechar | botões na tela |

## Compatibilidade (limitações reais)
- Exige **Google Chrome para Android** em aparelho **compatível com ARCore** e **Google Play Services para RA** instalado (o Chrome pede a instalação quando falta). Lista: https://developers.google.com/ar/devices
- Exige **HTTPS** (a Vercel já fornece).
- Navegadores dentro de apps (Instagram, WhatsApp, Facebook) e WebViews normalmente **não** têm WebXR: aparece aviso com o botão "Abrir no Chrome".
- Firefox, Samsung Internet antigo e aparelhos sem ARCore: aviso de incompatibilidade. Não há alternativa automática (por decisão do projeto).
- Superfícies sem textura (vidro, mesa branca lisa, pouca luz) podem demorar ou não ser detectadas; o aviso orienta o cliente. Nunca simulamos a superfície.
- Em iframes (ex.: prévia do editor) a WebXR é bloqueada pelo navegador; teste pelo endereço publicado.

## Arquivos antigos (mantidos, não usados no fluxo)
`android-ar.js`, `android-ar-scene.js`, `android-ar-gestures.js`, `android-ar-math.js` (sobreposição sem rastreamento) e `android-scene-viewer.js` (Scene Viewer). Ficaram no repositório para histórico/testes; o build não os inclui no bundle (tree-shaking). Backup do estado anterior: `backup/2026-12-05-pre-webxr/`.

## Testes
- `node tests/android-webxr.unit.mjs` — suporte, parâmetros da sessão, erros, horizontalidade, gestos e garantias estáticas.
- `tests/webxr-harness.html` (abrir no `npm run dev`) — controlador real com WebXR falsa: sessão, dom-overlay, toque/pinça/giro/arraste, erros, encerramento.
- **Obrigatório:** teste em Android físico (ver `proof/webxr/RELATORIO.md`).
