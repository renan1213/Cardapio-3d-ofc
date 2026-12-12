# Imagens e fontes do cardápio

As imagens ilustrativas dos 14 produtos foram geradas com a ferramenta de imagens da OpenAI. Os seis hambúrgueres usam recortes transparentes sobre o fundo do tema. O X-Bacon também aparece na imagem de compartilhamento.

Os créditos de cada arquivo estão em `public/media/photo-credits.json`. O script antigo `scripts/fetch-demo-photos.mjs` baixa as imagens de banco da versão anterior e pode sobrescrever as atuais.

As fontes locais Anton, Lobster e Inter foram obtidas no Fontsource. As licenças estão em `public/fonts/anton-LICENSE.txt`, `public/fonts/lobster-LICENSE.txt` e `public/fonts/inter-LICENSE.txt`.

## Licenças de outros assets do visualizador

| Arquivo | Obra | Autor / fonte | Licença |
| --- | --- | --- | --- |
| `env/studio_small_03_1k.hdr` | Studio Small 03 (HDRI) | Greg Zaal / Poly Haven | CC0 1.0 |

Esse HDR é usado como ambiente de iluminação do `<model-viewer>` (reflexos e luz).
Se quiser outro clima de luz, baixe outro HDRI em https://polyhaven.com/hdris
(1k, formato `.hdr`), substitua o arquivo mantendo o nome e rode `npm run validate`.

## Como substituir

1. Para hambúrgueres, atualize o WebP transparente em `public/media/destaques/` indicado por `cutout` e exporte a mesma imagem em JPEG sobre o fundo creme (#fcf2da). Para o X-Bacon, atualize também `public/media/hero/hero-burger.jpg`. Use JPEG 4:3 para os itens e 1200 × 630 para compartilhamento.
2. Salve com o mesmo nome em `public/media/...`.
3. Rode `npm run photos:webp` (gera o WebP servido via `<picture>`), depois
   `npm run validate` (confere tamanho mínimo, assinatura JPEG e o par WebP) e
   `npm run build`.
4. Atualize os créditos em `public/media/photo-credits.json` e o aviso de imagem ilustrativa em `src/data/menu.json`.
