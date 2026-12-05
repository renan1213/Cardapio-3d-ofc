# RA no Android — câmera in-page com posicionamento manual

## Fluxo atual (a partir de 05/12/2026)
Toque em **Ver na minha mesa** (card ou ficha) → o cardápio abre uma tela própria por cima da página, pede autorização da câmera → `navigator.mediaDevices.getUserMedia` (câmera **traseira**, `facingMode: environment`) → o vídeo fica no fundo → o hambúrguer 3D (GLB original, Three.js) é desenhado por cima, sincronizado com o vídeo → o cliente **posiciona manualmente** com os dedos.

Tudo acontece dentro do próprio cardápio. **Não exige WebXR, ARCore, Google Play Services para RA nem instalação de aplicativos.**

## O que o modo NÃO faz
- **Não há detecção automática de superfícies.** O produto não fica ancorado na mesa: ele acompanha a tela. O cliente aponta, toca e ajusta. (Detecção automática no Android é melhoria futura.)
- O giroscópio (opcional, rotulado "experimental") compensa só o giro do celular, nunca o deslocamento.
- No iPhone nada mudou: Quick Look/ARKit continuam com detecção automática de superfície.

## Requisitos
- Navegador com suporte à câmera (`getUserMedia`).
- **HTTPS** (ou `localhost`); a Vercel já fornece.
- O usuário precisa **autorizar** a câmera.
- Navegadores embutidos (Instagram, WhatsApp, Facebook) podem bloquear a câmera: aparece aviso com o botão "Abrir no Chrome".

## Arquivos
- `src/lib/android-ar.js`: interface, câmera (`getUserMedia`), erros, `WakeLock`, encerramento.
- `src/lib/android-ar-scene.js`: Three.js sobre o vídeo, GLB, sombra. Carregado sob demanda (chunk separado).
- `src/lib/android-ar-gestures.js` e `src/lib/android-ar-math.js`: gestos de toque (Pointer Events) e matemática de pinça/giro.
- `src/main.js`: os ramos `android` chamam `openAndroidAr` (importado como `openAndroidCamera`).
- iPhone: `src/lib/ar-viewer.js` (Quick Look) **não foi alterado**.

## Gestos
| Ação | Resultado |
|---|---|
| Toque rápido | coloca / leva o produto ao ponto tocado |
| Arrastar 1 dedo | move sobre o plano virtual |
| Pinça (2 dedos) | tamanho |
| Girar (2 dedos) | gira o produto |
| Controles na tela / teclado | tamanho, giro, reposicionar, fechar (Esc) |

## Segurança e ciclo de vida
- **"Abrir no Chrome"** (`intent://`): só `host + caminho` da página, `scheme=https` fixo e pacote `com.android.chrome`. Query e `#hash` do link **nunca** entram no intent (um `#Intent;...` no link não troca o lançamento). Vale também para o módulo dormente `android-webxr.js`.
- **Câmera:** o stream é encerrado ao fechar, no `pagehide`, no botão voltar e em **qualquer erro irrecuperável** (inclusive falha ao carregar o GLB). "Tentar novamente" reabre a câmera.
- **WakeLock:** liberado ao fechar, em erro e antes de cada nova tentativa; se a câmera fecha durante o pedido, o sentinel é solto na hora.
- **`decodeURIComponent`** do hash `#produto=` (em `main.js`) é protegido por `try/catch`: hash malformado não derruba o cardápio.

## WebXR e Scene Viewer (preservados, fora do fluxo)
`android-webxr.js`, `android-webxr-scene.js` e `android-scene-viewer.js` continuam no repositório, mas `main.js` não os importa e o build não os inclui no bundle. Backups: `backup/2026-12-05-pre-webxr/`, `backup/2026-12-05-pre-inpage-restore/`, `backup/2026-12-05-pre-security-fix/`, `backup/2026-12-05-pre-wakelock-fix/`, `backup/2026-12-05-pre-docs-update/`.

## Testes
- `node tests/android-ar.unit.mjs` — wiring, nota de requisitos, intent seguro, stream, WakeLock, hash malformado.
- `node tests/android-webxr.unit.mjs` — módulo dormente (inclui o intent seguro).
- `npm test` — validação + testes unitários + build + smoke (inclui os hashes do iPhone).
- `npm run test:android:browser` — Playwright/Chromium com câmera de teste do navegador (precisa de `playwright` instalado). **Não substitui** o teste em Android físico.
