# Relatório — RA Android via WebXR (05/12/2026)

## 1. Causa raiz
O toque em "Ver na minha mesa" no Android chamava `launchAndroidAr()` (`src/lib/android-scene-viewer.js`), que fazia `location.href = intent://arvr.google.com/scene-viewer/...`: isso **sai do cardápio** e abre o Google Scene Viewer (app externo). Sem o Scene Viewer, o Chrome seguia o `browser_fallback_url`, **recarregava a página** com `#ar-camera=` e abria `android-ar.js`: vídeo do `getUserMedia` com um Three.js por cima **sem rastreamento espacial** (o objeto seguia a tela, não a mesa). Não existia nenhum código WebXR (`navigator.xr`, `immersive-ar`, `hit-test`) no projeto.

## 2. Arquivos
- Novos: `src/lib/android-webxr.js`, `src/lib/android-webxr-scene.js`, `tests/android-webxr.unit.mjs`, `tests/webxr-harness.html` (só teste, fora do build).
- Alterados: `src/main.js` (somente ramos Android), `src/style.css` (somente acréscimo no fim; os bytes originais ficaram intactos como prefixo), `package.json` (script `test`), `tests/android-ar.unit.mjs` e `tests/smoke.mjs` (asserções que exigiam o Scene Viewer / getUserMedia; e correção de uma asserção do VLibras que já falhava antes), `docs/android-ar.md`.
- Backup: `backup/2026-12-05-pre-webxr/`.

## 3. Implementação
WebXR Device API: `requestSession('immersive-ar')` no próprio toque, `hit-test` obrigatório, `dom-overlay` para a interface do cardápio sobre a câmera. Three.js 0.163 com `renderer.xr`, referência `local`, hit-test do centro (mira) e de toque (`requestHitTestSourceForTransientInput`), só superfícies horizontais (normal ≤ ~37°). GLB original em escala 1 = tamanho real (11,9 × 9,4 × 11,7 cm). Perda de rastreamento (`getViewerPose` nulo/emulado), superfície não encontrada, GLB com erro, permissão negada, sessão recusada, incompatível e encerramento pelo usuário/botão voltar tratados.

## 4. Testes executados (resultados reais)
- `npm test` → EXIT 0: validate (324 OK), unit Android/VLibras OK, unit WebXR OK, `vite build` OK, smoke OK (`proof/webxr/npm-test.log`).
- Navegador (Chromium headless via agent-browser):
  - Harness com WebXR falsa: sessão `immersive-ar` com `['hit-test']` + `['dom-overlay']` e raiz conectada; toque coloca; pinça 220%; giro; arraste não coloca; botões não disparam select (`beforexrselect`); "Tamanho real" → 100%; "Reposicionar"; rastreamento perdido; Fechar → `session.end` + `dispose`, foco volta ao botão; NotAllowedError, NotSupportedError, falha do GLB e incompatível mostram aviso.
  - Cardápio real com emulação Pixel 7: `navigator.xr.isSessionSupported('immersive-ar') = false` neste Chromium → aviso "Realidade aumentada indisponível", **URL não muda**, nenhum Scene Viewer, nenhum vídeo.
  - Cardápio real com emulação iPhone 14: botão `data-open-ar`, modal original, `<model-viewer ar-modes="quick-look" ar-placement="floor" ar-scale="fixed">`.
  - Módulo Three.js da cena importa; GLB 200, cabeçalho `glTF`, GLTFLoader 1 mesh / 4 texturas.

## 5. Pendente (NÃO executado — exige aparelho)
Android físico com ARCore + Chrome: abertura da câmera real, detecção de superfície, mira, colocação, gestos sobre a mesa real, sombra, desempenho, perda de rastreamento, botão voltar. iPhone físico: Quick Look. **A validação física está pendente.**

## 6. Hashes SHA-256 (iPhone)
`sha256-ANTES.txt` × `sha256-DEPOIS.txt`: **idênticos** para `ar-viewer.js`, `dom.js`, `icons.js`, `featured.js`, `carousel.js`, `a11y.js`, `menu.json`, `index.html`, `vercel.json`, `vite.config.js`, os dois GLB e `@google/model-viewer`. Diferentes (esperado): `main.js` (só ramos Android), `style.css` (só acréscimo), `package.json` (script de teste).

## 7. Confirmação
O fluxo do iPhone (detecção iOS, botão `data-open-ar`, modal, Quick Look via model-viewer) não foi alterado.
