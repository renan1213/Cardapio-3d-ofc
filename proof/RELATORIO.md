# Relatório — RA Android (câmera real) + VLibras · BRASA BURGER

## 1. Diagnóstico
O Android abria o Google Scene Viewer por `intent://` (ARCore), dependente de Play Services para RA, aparelho certificado, GLB público verificado e navegador fora de apps embutidos. Qualquer falha caía num aviso, sem câmera. Isso contraria o pedido (sem ARCore/Scene Viewer).

## 2. Tecnologia
`getUserMedia` (câmera traseira) + `<video>` ao vivo + Three.js (canvas transparente) + GLTFLoader com o GLB original. Sem ARCore, WebXR, marcador, QR ou app.

## 3. Câmera real
`getUserMedia({video:{facingMode:{ideal:'environment'},1280x720,30fps},audio:false})`, com relaxamento de restrições se o aparelho não atender (permissão negada não é repetida). O vídeo usa `srcObject` (stream); nunca arquivo/imagem/poster. Ao fechar: trilhas `stop()`, `srcObject=null`, WebGL descartado, wake lock liberado.

## 4. Hambúrguer no ambiente
GLB carregado em memória (arquivo intocado), base em y=0, luz ambiente procedural + luz direcional com sombra suave num plano invisível, tone mapping neutro. Perspectiva ajustada ao vídeo (FOV estimado, ver limitações). Sem rotação automática; render sob demanda.

## 5. Posicionamento manual
Toque = coloca ali · arrastar = move no plano · pinça = tamanho · dois dedos girando = gira · sliders de Tamanho/Girar · Centralizar · Remover/Colocar · teclado (setas, +/-, [ ]). Opcional e experimental: "Acompanhar giro do celular" (giroscópio só rotação).

## 6. Arquivos
Novos: `src/lib/android-ar-{math,gestures,scene}.js`, `src/lib/vlibras.js`, `tests/android-ar.{unit,browser}.mjs`, `docs/android-ar.md`.
Reescrito: `src/lib/android-ar.js`.
Alterados (shared, só ramos Android/VLibras): `src/main.js`, `src/style.css` (só acréscimos no fim), `package.json` (scripts), `scripts/validate-project.mjs`, `tests/smoke.mjs`, `README.md`.
Obsoletos, mantidos: `public/diagnostico-android-ar.html` (Scene Viewer), CSS `.ar-alert`.

## 7. Testes (executados aqui)
- validate: 324 verificações OK. - unit: OK. - navegador (Chromium + câmera de teste do navegador): 51 PASS.
**Não executados:** `vite build` e `tests/smoke.mjs` (sem rede para `npm install`); renderização Three.js/GLB real; Android físico; VLibras real (script oficial foi simulado por mock).

## 8. iPhone — SHA-256 antes/depois
Idênticos: `src/lib/ar-viewer.js` (Quick Look), `dom.js`, `icons.js`, `featured.js`, `carousel.js`, `a11y.js`, `menu.json`, `index.html`, `vercel.json`, os dois GLB.
Alterados: `main.js` (diff: apenas ramos `android`, import/chamada do VLibras), `style.css` (1376 linhas originais byte a byte intactas + acréscimos), `package.json`.
O widget VLibras fica oculto enquanto o visualizador de RA do iPhone está aberto. Quick Look/detecção de superfície não foram executados aqui (exigem iPhone).

## 9. Limitações
- Sobreposição, sem rastreamento espacial: mover o celular não mantém o hambúrguer na mesa.
- Escala/distância são aproximadas (FOV da câmera estimado em ~69°).
- WebView de Instagram/WhatsApp pode bloquear a câmera (há mensagem e link "Abrir no Chrome").
- Modelo ainda é demonstrativo (nota existente no menu.json).
- Sem garantia de funcionar em todos os Androids.

## 10. Testes físicos necessários
Android de entrada e intermediário (Chrome, HTTPS): permissão negada/aceita; câmera traseira; GLB carrega; FPS; gestos; giroscópio; voltar/Esc; fechar e conferir câmera apagada (LED); rotação de tela; VLibras abrir avatar e traduzir texto do card; iPhone: Quick Look inalterado; build na Vercel.
