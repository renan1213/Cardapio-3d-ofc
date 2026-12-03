# Licenças das fotografias

As imagens em `public/media/` são **demonstrativas** (banco de imagens com licença
livre). Elas existem para validar layout e não são fotografias dos produtos da
hamburgueria. Substitua pelos arquivos oficiais mantendo o mesmo nome/caminho.

O arquivo `public/media/photo-credits.json` é a fonte de verdade (gerado por
`scripts/fetch-demo-photos.mjs`).

| Arquivo | Obra | Autor / fonte | Licença |
| --- | --- | --- | --- |
| `burgers/x-bacon.jpg` | Food Burger | StockSnap.io (`FCQCRGLO23`) | CC0 1.0 |
| `burgers/brasa-classico.jpg` | Burger Food | StockSnap.io (`WOA0EWC9HM`) | CC0 1.0 |
| `burgers/duplo-cheddar.jpg` | Restaurant Burgers | StockSnap.io (`FBE5FAB915`) | CC0 1.0 |
| `burgers/onion-crunch.jpg` | Ham Burger | StockSnap.io (`JSFGN9B9CV`) | CC0 1.0 |
| `burgers/smash-brasa.jpg` | Hamburger Burger | StockSnap.io (`6M8TLM10UT`) | CC0 1.0 |
| `burgers/veggie-brasa.jpg` | Plant-Based Burger | WordPress Photo Directory | CC0 1.0 |
| `sides/batata-rustica.jpg` | French Fries | StockSnap.io (`G7ZACZQ6O4`) | CC0 1.0 |
| `sides/batata-cheddar-bacon.jpg` | Hall of Flame Burgers Cheese Fries | Robert Couse-Baker / Wikimedia Commons | CC BY-SA 2.0 |
| `sides/onion-rings.jpg` | Onion rings — Honest Burgers | Wikimedia Commons | CC0 1.0 |
| `sides/nuggets.jpg` | Chicken nuggets | Wikimedia Commons | CC0 1.0 |
| `drinks/milkshake-chocolate.jpg` | Awesome Milkshake | WordPress Photo Directory | CC0 1.0 |
| `drinks/suco-laranja.jpg` | Orange juice | Wikimedia Commons | CC BY-SA 4.0 |
| `drinks/cerveja-ipa.jpg` | Beer Glass | StockSnap.io (`EWO2FJILM1`) | CC0 1.0 |
| `drinks/refrigerante.jpg` | Cola Drink | StockSnap.io (`KCU8WMSMFP`) | CC0 1.0 |

## Licenças de outros assets do visualizador

| Arquivo | Obra | Autor / fonte | Licença |
| --- | --- | --- | --- |
| `env/studio_small_03_1k.hdr` | Studio Small 03 (HDRI) | Greg Zaal / Poly Haven | CC0 1.0 |
| `media/x-bacon/prato-*.mp4` e `prato-*.webp/.jpg` | vídeo do prato | arquivo enviado pelo cliente (`8879542-uhd_2160_4096_25fps.mp4`) | **não verificada** |

Esse HDR é usado como ambiente de iluminação do `<model-viewer>` (reflexos e luz).
Se quiser outro clima de luz, baixe outro HDRI em https://polyhaven.com/hdris
(1k, formato `.hdr`), substitua o arquivo mantendo o nome e rode `npm run validate`.

O vídeo do prato veio do cliente e o nome do arquivo original sugere banco de imagens,
mas **a licença não foi confirmada**. Antes de publicar comercialmente, confirme os
termos da fonte (ou substitua pelo vídeo gravado na própria hamburgueria) e atualize
esta tabela. O site exibe o aviso de "vídeo demonstrativo" na ficha do X-Bacon.

## Obrigações ao manter as imagens demo

- **CC0**: sem obrigação de atribuição.
- **CC BY-SA 2.0 / 4.0** (fritas com cheddar e suco de laranja): exigem crédito ao
  autor e compartilhamento da obra derivada sob a mesma licença. Para uso
  comercial definitivo, o mais seguro é **substituir essas duas fotos** pelas
  fotografias oficiais da hamburgueria.

## Como substituir

1. Recorte/exporte em JPEG, 4:3, ~1200 px de largura, até ~300 KB.
2. Salve com o mesmo nome em `public/media/...`.
3. Rode `npm run photos:webp` (gera o WebP servido via `<picture>`), depois
   `npm run validate` (confere tamanho mínimo, assinatura JPEG e o par WebP) e
   `npm run build`.
4. Atualize esta tabela e `public/media/photo-credits.json`.
