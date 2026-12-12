# BRASA BURGER — Cardápio digital com 3D e Realidade Aumentada

Cardápio digital da **Brasa Burger** com fotos, busca e realidade aumentada. A
central de cardápios reúne o cadastro dos restaurantes e o controle dos links e
QR Codes da equipe.

Os hambúrgueres com modelo 3D publicado disponibilizam **VER NA MINHA MESA**: a câmera do celular abre para posicionar o modelo no ambiente.

---

## Links oficiais

- [Cardápio público da Brasa Burger](https://cardapio-3d-sable.vercel.app/) para clientes.
- [Painel da central de cardápios](https://cardapio-3d-sable.vercel.app/admin) para a equipe, com login.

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
- Destaques com navegação por toque, setas e teclado. Edite a seleção em `src/data/featured.json`.
- Botão para compartilhar o cardápio, navegação por seção e filtros fixos durante a leitura.
- Categorias: Hambúrgueres, Acompanhamentos e Bebidas.
- Busca por nome, descrição, categoria e ingredientes (ignora acentos).
- Preços alinhados aos nomes, em duas colunas no computador e uma no celular.
- Modal de detalhes com ingredientes.
- Visualizador 3D real com `<model-viewer>` (`@google/model-viewer` 3.5.0).
- Render fotográfico: HDR de estúdio CC0, tone mapping PBR Neutral, sombra suave e
  enquadramento de produto (configurável em `model3d.viewer`).
- RA no iPhone: **Quick Look** (Safari), com detecção automática de superfície.
- No Android, **Ver na minha mesa** procura a mesa pela câmera e permite posicionar, arrastar e girar o prato. Veja `docs/android-ar.md`.
- **VLibras** oficial (tradução para Libras) em todas as páginas.
- QR Code gerado em tempo de execução no visualizador (aponta para a raiz do site).

## Desempenho

- Fotos servidas em **WebP** via `<picture>` com fallback JPEG. As fontes Anton, Lobster e Inter são locais.
- `model-viewer` em chunk separado, carregado sob demanda.

## Modelo 3D piloto (X-Bacon)

O GLB publicado fica em `public/models/x-bacon/model.glb`. Sua base está
em Y = 0 para apoiar o modelo na superfície, e a geometria usa metros.
O original fica em `source-models/x-bacon/burger_fries.glb`.
O comando `npm run validate` confere a integridade do original e as dimensões
do modelo publicado.

O prato fornecido inclui hambúrguer e batatas. A apresentação usa cerca de 11 cm para o pão e 24 cm para o prato.

Todos os outros hambúrgueres já têm a estrutura pronta (`status: "pending"`):
basta publicar `public/models/<id>/model.glb` **com a base em Y = 0** e trocar o
status para `"ready"` para os botões 3D/AR aparecerem automaticamente.

## Trocar as fotos pelos arquivos oficiais

As imagens em `public/media/` são **ilustrações geradas por IA**.
Substitua os arquivos mantendo **o mesmo nome e caminho**. Atualize os créditos, o campo `photoSource` e o aviso `brand.photoNotice` conforme trocar as fotos.

```
public/media/burgers/x-bacon.jpg
public/media/burgers/brasa-classico.jpg
public/media/sides/batata-rustica.jpg
public/media/drinks/cerveja-ipa.jpg
...
```

Créditos e licenças atuais: `public/media/photo-credits.json` e `docs/image-licenses.md`.

Nos destaques, `cutout` indica uma imagem WebP com fundo transparente. Para usar a foto padrão do produto, remova esse campo do item.

Depois de trocar qualquer foto JPEG, regenere o WebP (é o formato que o navegador baixa):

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
  "model3d": {
    "status": "ready",
    "glb": "/models/x-bacon/model.glb",
    "demo": true,
    "fidelityNote": "Modelo demonstrativo…",
    "realSizeCm": { "width": 12.1, "height": 9.4, "depth": 11.9 }
  }
}
```

Depois: `npm run validate && npm run build`.

## QR Code das mesas

O QR Code de produção é gerado no build e aponta para `https://cardapio-3d-sable.vercel.app/`. O cartão impresso mede 10 × 10 cm; a matriz QR ativa mede aproximadamente 5,82 cm.
Para imprimir o QR das mesas, gere os arquivos com a URL final:

```bash
npm run qr
```

Saída: `public/qr/qr-cardapio.svg` e `public/qr/qr-cardapio.png` (o SVG é vetorial,
ótimo para impressão). Qualquer QR antigo apontando para `/r/...` é redirecionado
para o cardápio pelo `vercel.json`.

## Deploy na Vercel

1. Suba o projeto (raiz = esta pasta).
2. Framework: **Vite** · Build: `npm run build` · Output: `dist` (já configurado em `vercel.json`).
3. A saída HTTPS da Vercel serve o cardápio e os GLBs. Valide a câmera e a ancoragem em aparelhos físicos antes de publicar para clientes.

## Realidade aumentada: como o hambúrguer para na mesa

| Plataforma | O que abre | Como ancora |
| --- | --- | --- |
| Android com Chrome compatível | câmera do cardápio | WebXR ou rastreamento do 8th Wall, com prévia e fixação automática |
| iPhone / iPad (Safari) | Quick Look (o `model-viewer` gera o USDZ na hora) | ancorado pelo ARKit, com detecção automática |
| Desktop | 3D + QR Code | — |

Detalhes e requisitos do fluxo Android: `docs/android-ar.md`.

O GLB publicado usa metros e tem a base em Y = 0. No Android, a prévia acompanha a tela até que a câmera detecte uma superfície estável. Em último caso, a ficha permite girar o modelo sem câmera.

O teste em aparelhos físicos (Android e iPhone) **não foi executado nesta entrega** —
só é possível validar em um celular real com câmera. Checklist em `docs/teste-em-celular.md`.

## Estrutura

```
index.html               página única (meta, fontes, JSON-LD)
src/main.js              aplicação (render, busca, modal, 3D/AR, QR)
src/style.css            identidade creme, vermelho e mostarda
src/data/menu.json       cardápio (fonte única de verdade)
public/media/            fotos (JPEG + WebP) + créditos
public/models/x-bacon/   GLB piloto (cópia fiel do original)
public/qr/               QR Codes gerados para impressão
source-models/           arquivo original enviado (prova de integridade)
scripts/validate-project.mjs
scripts/ground-model.mjs
scripts/optimize-photos.mjs
scripts/generate-qrs.mjs
scripts/fetch-demo-photos.mjs
tests/smoke.mjs
docs/
```

## Central de cardápios

A aplicação Next.js em [sistema/](sistema/README.md) permite à equipe cadastrar
restaurantes, vincular o cardápio da Brasa Burger, gerar QR Codes e pausar ou
reativar o acesso público. O cardápio continua disponível também como build
Vite independente para desenvolvimento.

## Documentação

- `docs/adding-3d-models.md` — como publicar GLB/USDZ e ativar 3D/AR por item.
- `docs/realismo-3d.md` — o que limita o realismo hoje e como produzir o modelo do produto real.
- `docs/3d-production-workflow.md` — pipeline de produção dos modelos.
- `docs/image-licenses.md` — licenças das fotografias demonstrativas.
- `docs/model-licenses.md` — licença do modelo 3D piloto.
- `docs/teste-em-celular.md` — checklist de teste de AR em aparelho real.
