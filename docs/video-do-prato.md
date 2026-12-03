# Vídeo do prato (X-Bacon): como foi feito e como trocar

## O arquivo que chegou

| Item | Valor |
| --- | --- |
| Arquivo | `8879542-uhd_2160_4096_25fps.mp4` (pasta Downloads) |
| Resolução | 2160 × 4096 (vertical, 0,527:1) |
| Duração | 28,92 s · 25 fps · H.264 |
| Áudio | **nenhum** (o arquivo só tem stream de vídeo) |
| Peso | **64 MB** (18,5 Mbps) |

Servir 64 MB no cardápio seria inviável no 4G, então o arquivo é convertido para
versões web. O original **não** entra no repositório.

## O que é publicado

Tudo em `public/media/x-bacon/`:

| Arquivo | Papel | Peso | Onde aparece |
| --- | --- | --- | --- |
| `prato-loop.mp4` | loop de 8 s, 640w, sem som | 424 KB | hero (após a página ficar ociosa) |
| `prato-poster.webp` | pôster (quadro mais nítido) | 26 KB | primeiro paint / LCP |
| `prato-poster.jpg` | pôster fallback | 58 KB | navegadores sem WebP |
| `prato-card.webp` | recorte 4:3 do prato | 32 KB | capa do card no cardápio e ficha |
| `prato-card.jpg` | mesmo recorte em JPEG | 68 KB | fallback |
| `prato-720.mp4` | vídeo completo, 720 × 1366 | 1,65 MB | visualizador no celular |
| `prato-1080.mp4` | vídeo completo, 1080 × 2048 | 3,40 MB | visualizador em tela ≥ 900 px |
| `video-manifest.json` | hash, bytes e tempo do pôster | 1 KB | auditoria / validação |

Total publicado: **5,7 MB** — mas nenhum visitante baixa tudo:

- quem só abre o cardápio baixa **26 KB** (pôster) e, depois, **424 KB** do loop;
- quem abre o vídeo baixa **1,65 MB** (celular) ou **3,4 MB** (desktop);
- quem abre o 3D não baixa o vídeo, e vice-versa.

## Comando de encoding

```bash
npm run video -- "C:\caminho\video-original.mp4"
```

`scripts/encode-dish-video.mjs` faz, nesta ordem:

1. percorre o clipe medindo **variância do Laplaciano** em cada quadro e escolhe o
   quadro **mais nítido** — foi `t = 1,25 s` (evita pôster borrado por movimento);
2. gera `prato-poster` (720w, JPEG q3 + WebP q74) e `prato-card` (recorte 2160×1620
   a partir de 50% da altura, JPEG q3 + WebP q72);
3. codifica o vídeo completo em **H.264**: 1080w e 720w, `-preset slow -crf 28`,
   `-movflags +faststart` (começa a tocar antes de terminar o download), sem áudio;
4. codifica o **loop do hero**: 8 s a partir de `t = pôster − 2 s`, 640w, CRF 27;
5. reescreve `video-manifest.json` com sha256 e tamanho de cada arquivo.

### Por que só MP4/H.264 (e não WebM/VP9)

Foi medido: VP9 saiu **maior** que o H.264 nas duas medidas (720p: 2,13 MB vs 1,65 MB;
1080p: 3,61 MB vs 3,40 MB). O clipe tem pouca textura de alta frequência e o x264 com
CRF 28 já é eficiente. WebM só adicionaria peso, mais um arquivo para manter e risco
de compatibilidade no Safari. O script mantém `--webm` para o dia em que o clipe mudar.

## Enquadramento (o prato não está no centro)

O clipe é vertical e o hambúrguer fica no **terço inferior** do quadro (o topo é fundo
escuro). Por isso:

- o hero usa `object-fit: cover` com `object-position` vindo de
  `src/data/menu.json → video.focus` (hoje `50% 72%`), mantendo o prato visível;
- a capa do card é um recorte 4:3 feito no encoding, já centralizado no prato;
- o visualizador usa `object-fit: contain` — mostra o quadro inteiro, sem corte.

Se você trocar o vídeo e o prato estiver em outro ponto, ajuste `video.focus`
(formato `x% y%`, igual ao CSS `object-position`) e rode `npm run validate`.

## Como o site usa o vídeo

- **Hero**: `<video preload="none" poster=…>` — o pôster aparece no primeiro paint;
  o arquivo só é baixado quando a página fica ociosa (`requestIdleCallback`, timeout
  1,8 s). Pausa quando sai da tela (`IntersectionObserver`) e em aba oculta.
- **`prefers-reduced-motion`**: nada toca sozinho. O pôster fica com botão de play e
  o vídeo só é baixado se o cliente tocar.
- **Visualizador**: abre em **Vídeo** com controles nativos, `loop`, `muted`,
  `playsinline`. O alternador Vídeo / 3D troca o conteúdo sem fechar a janela; o
  `model-viewer` (930 KB) só é importado ao entrar no 3D.
- **Escolha de qualidade**: 1080p apenas em telas ≥ 900 px e sem `saveData`/2G.
- **Acessibilidade**: o vídeo tem `aria-label`, entra no tab order (controles
  nativos) e no trap de foco dos diálogos.

## Trocar pelo vídeo real da casa

1. Grave **10–30 s**, câmera parada ou movimento lento, luz difusa, prato montado
   como é servido. Vertical (9:16) já é o formato ideal para o hero.
2. Rode `npm run video -- "caminho\do\video.mp4"`.
3. Confira o enquadramento no hero e ajuste `video.focus` em `src/data/menu.json`.
4. Rode `npm run validate && npm run build`.

Não é preciso mexer em nenhum outro arquivo: o visualizador lê os caminhos do
`menu.json`.

## Direitos do vídeo

O arquivo veio do cliente (`8879542-uhd_2160_4096_25fps.mp4`) e o nome segue o padrão
de banco de imagens — mas **a licença não foi verificada nesta entrega**. Antes de
publicar comercialmente, confirme os termos da fonte e registre em
`docs/image-licenses.md`. O site já marca o vídeo como demonstrativo na ficha do
produto (`video.note`).
