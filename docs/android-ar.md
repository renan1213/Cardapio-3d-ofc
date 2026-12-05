# RA no Android — Google Scene Viewer (RA nativa)

## Fluxo
**Ver na minha mesa** (card ou ficha) é um link `intent://` que abre o Google Scene Viewer, fora do site.
Câmera, detecção de superfície, posicionamento, giro e ancoragem são do Scene Viewer.

    intent://arvr.google.com/scene-viewer/1.0?file=<GLB https>&mode=ar_only&title=<nome>&resizable=false
    #Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;
    S.browser_fallback_url=<cardápio?ar-indisponivel=1#produto=id>;end;

- `ar_only` + `com.google.ar.core`: sem visualizador 3D como substituto.
- `resizable=false`: tamanho real do GLB.
- Superfície horizontal é o padrão do Scene Viewer.

## Requisitos
Android compatível com ARCore, Google Play Services para RA atualizado, Chrome.
O GLB precisa responder por HTTPS **sem login** (200, `model/gltf-binary`). O site confirma isso em segundo plano
e usa o domínio de produção (`vite.config.js`) quando o domínio aberto é protegido.

## Sem suporte
- Sem Play Services para RA: o Chrome volta à ficha do produto com aviso e link da Play Store.
- Navegador embutido (Instagram, WhatsApp, Facebook): aviso para abrir no Chrome.

## Arquivos
- `src/lib/android-scene-viewer.js`: intent, botão, verificação do GLB.
- `src/main.js`: ramos `android`.
- iPhone: `src/lib/ar-viewer.js` (Quick Look), não alterado.
- Fora do fluxo e do build (preservados): `android-ar*.js` (câmera interna) e `android-webxr*.js`.

## Modelo X-Bacon
11,9 × 9,4 × 11,7 cm, em metros, eixo Y para cima, base em Y = 0, centrado na origem.

## Testes
- `npm test`
- `npm run build && npm run test:android:browser` (Playwright)

Nenhum deles prova a RA em si: valide em um Android físico (`docs/teste-em-celular.md`).
