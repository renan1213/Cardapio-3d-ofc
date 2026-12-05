# RA no Android — câmera real + posicionamento manual

Botão **Ver na minha mesa** (card e ficha) → abre a câmera traseira real → carrega `public/models/x-bacon/model.glb` (original, sem modificar) → o cliente posiciona manualmente.

## Como funciona
- `src/lib/android-ar.js`: overlay, `getUserMedia({ facingMode: { ideal: 'environment' } })`, erros, ciclo de vida.
- `src/lib/android-ar-scene.js`: Three.js transparente sobre o `<video>` (carregado só no toque no Android).
- `src/lib/android-ar-gestures.js`: toque (colocar), arrastar (mover), pinça (tamanho), giro com dois dedos.
- `src/lib/android-ar-math.js`: matemática pura (testada em Node).
- iPhone/desktop não passam por nada disso (`ar-viewer.js` não foi alterado).

## O que NÃO é
É uma **sobreposição 3D** sobre o vídeo. Não há rastreamento espacial (SLAM/ARCore/WebXR): se o celular se mover, o hambúrguer acompanha a tela, não a mesa. O botão opcional "Acompanhar giro do celular" (experimental) usa o giroscópio apenas para rotação; não compensa deslocamento. O tamanho na tela é relativo, não é tamanho real garantido.

## Testes
- `node tests/android-ar.unit.mjs` — matemática, erros, garantias estáticas.
- `node tests/android-ar.browser.mjs` — Chromium + Playwright com a câmera de teste do navegador; a cena 3D é um duplo de teste. Não prova renderização WebGL nem funcionamento em Android físico.
- Checklist físico: `docs/teste-em-celular.md` + itens do relatório de entrega.
