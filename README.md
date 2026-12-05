# BRASA BURGER — Cardápio digital com vídeo, 3D e Realidade Aumentada

Cardápio digital de **uma única hamburgueria**. Ao abrir o endereço, o cliente cai
direto no cardápio — não existe home institucional, seleção de restaurantes, login,
carrinho, checkout ou painel administrativo.

O X-Bacon abre com o **vídeo do prato** (loop mudo, com controles) e, no mesmo
visualizador, um alternador **Vídeo / 3D**. Cada hambúrguer com modelo 3D publicado
ganha também **VER EM 3D** (rotação 360° e zoom) e **VER NA MINHA MESA** (câmera do
celular + modelo posicionado no ambiente).

---

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173
```

Para testar no celular na mesma rede, use a URL `Network` exibida pelo Vite.
Realidade aumentada exige **HTTPS** (ou localhost) e um aparelho compatível.

## Validar e gerar build

```bash
npm run validate   # dados, fotos, integridade do GLB, restos da versão antiga, vercel.json
npm run build      # gera dist/
npm test           # validate + build + smoke test do pacote final
```

## O que está nesta versão

- Rota `/` = cardápio, sem página intermediária.
- Hero com **vídeo do prato** em loop (pôster primeiro, vídeo só depois da página ficar ociosa).
- Categorias: Hambúrgueres, Acompanhamentos e Bebidas.
- Busca por nome, descrição, categoria e ingredientes (ignora acentos).
- Cards grandes, preço destacado, layout mobile-first.
- Modal de detalhes com ingredientes.
- Visualizador com **Vídeo** e **3D** no mesmo lugar (alternador Vídeo / 3D).
- Visualizador 3D real com `<model-viewer>` (`@google/model-viewer` 3.5.0).
- Render fotográfico: HDR de estúdio CC0, tone mapping PBR Neutral, sombra suave e
  enquadramento de produto (configurável em `model3d.viewer`).
- RA no iPhone: **Quick Look** (Safari), com detecção automática de superfície.
- RA no Android: **câmera traseira real** (`getUserMedia`) + hambúrguer 3D (Three.js) com **posicionamento manual** — sem ARCore/Scene Viewer. Veja `docs/android-ar.md`.
- **VLibras** oficial (tradução para Libras) em todas as páginas.
- QR Code gerado em tempo de execução no visualizador (aponta para a raiz do site).

## Vídeo do prato (X-Bacon)

O vídeo enviado era 4K vertical (2160×4096, 25 fps, **64 MB**). Servir isso direto
quebraria o cardápio no 4G, então ele é convertido para versões web:

| Arquivo | Uso | Peso |
| --- | --- | --- |
| `prato-loop.mp4` (640w, 8 s) | loop do hero | **424 KB** |
| `prato-720.mp4` | visualizador no celular | **1,65 MB** |
| `prato-1080.mp4` | visualizador em tela grande | **3,4 MB** |
| `prato-poster.webp` / `.jpg` | primeiro paint (LCP) | 26 / 58 KB |
| `prato-card.webp` / `.jpg` | capa do card no cardápio | 32 / 68 KB |

Como funciona:

- O hero mostra o **pôster** imediatamente e só baixa o loop quando a página fica
  ociosa (`requestIdleCallback`), pausando fora da tela e em aba oculta.
- Com `prefers-reduced-motion`, nada toca sozinho — o pôster fica com botão de play.
- O visualizador escolhe 720p ou 1080p conforme a largura da tela e o `saveData`/2G.
- Abrir o vídeo **não** carrega o `model-viewer` (930 KB): o 3D só é importado
  quando o cliente toca em "Ver em 3D".

Para trocar o vídeo, rode:

```bash
npm run video -- "C:\caminho\video-novo.mp4"
```

O script escolhe o quadro mais nítido para o pôster, recorta a capa do card, codifica
as três versões e reescreve `public/media/x-bacon/video-manifest.json`.
Detalhes e o porquê de cada escolha: `docs/video-do-prato.md`.

## Desempenho

- Fotos servidas em **WebP** via `<picture>` (fallback JPEG): 4,2 MB → **707 KB** (-83%).
- `model-viewer` em chunk separado, carregado sob demanda.
- Vídeo do hero com `preload="none"` + carregamento ocioso.
- Lighthouse local: **Acessibilidade 100 · Boas práticas 100 · SEO 100**.

## Modelo 3D piloto (X-Bacon)

O GLB enviado foi copiado para:

```
public/models/x-bacon/model.glb
```

com **um único ajuste**: o nó raiz recebeu uma translação de +4,7 cm em Y para que
a **base fique em Y = 0**. Sem isso, a AR enterra metade do hambúrguer na mesa
(Scene Viewer e Quick Look apoiam o objeto pela origem, e a origem deste modelo
está no centro da geometria).

Vértices, normais, UVs e texturas continuam **byte a byte idênticos** ao original
(o `npm run validate` compara o chunk BIN, o número de meshes/materiais e a caixa).
O arquivo original permanece intocado em
`source-models/x-bacon/hamburger-530.original.glb`; para regerar o GLB apoiado:

```bash
npm run ground
```

Esse modelo é **demonstrativo** (hambúrguer genérico, licença CC0) e o próprio
visualizador avisa que ele ainda não é o modelo exato do X-Bacon vendido.

Todos os outros hambúrgueres já têm a estrutura pronta (`status: "pending"`):
basta publicar `public/models/<id>/model.glb` **com a base em Y = 0** e trocar o
status para `"ready"` para os botões 3D/AR aparecerem automaticamente.

## Trocar as fotos pelos arquivos oficiais

As imagens em `public/media/` são **fotografias demonstrativas de banco** (CC0/CC BY).
Substitua os arquivos mantendo **o mesmo nome e caminho** — nada no código muda:

```
public/media/burgers/x-bacon.jpg
public/media/burgers/brasa-classico.jpg
public/media/sides/batata-rustica.jpg
public/media/drinks/cerveja-ipa.jpg
...
```

Créditos e licenças atuais: `public/media/photo-credits.json` e `docs/image-licenses.md`.

Depois de trocar qualquer foto, regenere o WebP (é o formato que o navegador baixa):

```bash
npm run photos:webp
```

## Editar o cardápio

Tudo vem de um único arquivo: **`src/data/menu.json`**.

```json
{
  "id": "x-bacon",
  "name": "X-Bacon",
  "category": "burgers",
  "description": "Pão brioche, blend 180 g…",
  "ingredients": ["Pão brioche", "Blend bovino 180 g"],
  "price": 36.9,
  "photo": "/media/burgers/x-bacon.jpg",
  "video": {
    "label": "Vídeo do prato",
    "mp4": "/media/x-bacon/prato-720.mp4",
    "mp4Hd": "/media/x-bacon/prato-1080.mp4",
    "loop": "/media/x-bacon/prato-loop.mp4",
    "posterWebp": "/media/x-bacon/prato-poster.webp",
    "cardWebp": "/media/x-bacon/prato-card.webp",
    "focus": "50% 72%"
  },
  "model3d": {
    "status": "ready",
    "glb": "/models/x-bacon/model.glb",
    "demo": true,
    "fidelityNote": "Modelo demonstrativo…",
    "realSizeCm": { "width": 12.1, "height": 9.4, "depth": 11.9 }
  }
}
```

`video.focus` é o `object-position` do enquadramento no hero (`x% y%`) — ajuste se o
prato do seu vídeo não estiver no terço inferior do quadro.

Depois: `npm run validate && npm run build`.

## QR Code das mesas

O QR Code do visualizador é gerado no navegador e aponta para a raiz do site.
Para imprimir o QR das mesas, gere os arquivos com a URL final:

```bash
npm run qr -- --base-url https://seu-dominio.vercel.app
```

Saída: `public/qr/qr-cardapio.svg` e `public/qr/qr-cardapio.png` (o SVG é vetorial,
ótimo para impressão). Qualquer QR antigo apontando para `/r/...` é redirecionado
para o cardápio pelo `vercel.json`.

## Deploy na Vercel

1. Suba o projeto (raiz = esta pasta).
2. Framework: **Vite** · Build: `npm run build` · Output: `dist` (já configurado em `vercel.json`).
3. Publique. AR funciona porque a Vercel entrega HTTPS.

## Realidade aumentada: como o hambúrguer para na mesa

Ordem de modos em `src/main.js` (`ar-modes`): **Scene Viewer → WebXR → Quick Look**.

| Plataforma | O que abre | Como ancora |
| --- | --- | --- |
| Android (Chrome) | **Scene Viewer** (app do Google + ARCore) | só apoia o hambúrguer depois de detectar a superfície; fica ancorado no mundo |
| Android sem Scene Viewer | WebXR no próprio Chrome | ancorado no primeiro plano detectado |
| iPhone / iPad (Safari) | Quick Look (o `model-viewer` gera o USDZ na hora) | ancorado pelo ARKit |
| Desktop | 3D + QR Code | — |

**Por que o Scene Viewer vem primeiro:** ele não posiciona o objeto "no ar" antes de
achar a mesa. O WebXR do `model-viewer` coloca o modelo imediatamente e, quando o
rastreamento do ARCore falha (mesa escura, vidro, reflexo, câmera tampada), a pose
de emergência faz o objeto parecer **colado no celular** — que é justamente o
sintoma de "não fica parado". No Scene Viewer o objeto só aparece sobre um plano
detectado e usa âncora, então ele fica na mesa mesmo se você andar.

Se o navegador não liberar o Scene Viewer, o botão **Ver na minha mesa** cai
automaticamente no intent do Scene Viewer, e a dica mostra um link direto
"**Abrir no app do Google (AR)**".

**Base do modelo em Y = 0** é obrigatória (veja acima): sem isso, metade do
hambúrguer afunda na mesa em qualquer um dos três motores.

O teste em aparelhos físicos (Android e iPhone) **não foi executado nesta entrega** —
só é possível validar em um celular real com câmera. Checklist em `docs/teste-em-celular.md`.

## Estrutura

```
index.html               página única (meta, fontes, JSON-LD)
src/main.js              aplicação (render, busca, modal, vídeo, 3D/AR, QR)
src/style.css            identidade preto/laranja/branco
src/data/menu.json       cardápio (fonte única de verdade)
public/media/            fotos (JPEG + WebP) + créditos
public/media/x-bacon/    vídeo do prato (loop, 720p, 1080p) + pôsteres + manifesto
public/models/x-bacon/   GLB piloto (cópia fiel do original)
public/qr/               QR Codes gerados para impressão
source-models/           arquivo original enviado (prova de integridade)
scripts/validate-project.mjs
scripts/encode-dish-video.mjs
scripts/ground-model.mjs
scripts/optimize-photos.mjs
scripts/generate-qrs.mjs
scripts/fetch-demo-photos.mjs
tests/smoke.mjs
docs/
```

## Documentação

- `docs/video-do-prato.md` — como o vídeo foi codificado e como trocar.
- `docs/adding-3d-models.md` — como publicar GLB/USDZ e ativar 3D/AR por item.
- `docs/realismo-3d.md` — o que limita o realismo hoje e como produzir o modelo do produto real.
- `docs/3d-production-workflow.md` — pipeline de produção dos modelos.
- `docs/image-licenses.md` — licenças das fotos e do vídeo demonstrativos.
- `docs/model-licenses.md` — licença do modelo 3D piloto.
- `docs/teste-em-celular.md` — checklist de teste de AR e vídeo em aparelho real.
