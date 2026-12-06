# Realidade aumentada Android pelo QR Code da mesa

O Android usa o mesmo QR Code que abre o cardápio como marcador. Não é necessário imprimir outro código.

## Cartão físico usado na calibração
- Cartão externo: **10 × 10 cm**.
- Área branca quadrada do QR na arte: **7,43 × 7,43 cm**.
- QR ativo: **5,82 × 5,82 cm** (versão 3, 29 módulos, mais zona silenciosa de 4 módulos por lado).
- URL reconhecida: https://cardapio-3d-sable.vercel.app/.

A calibração usa os quatro cantos da matriz ativa, não os 10 cm externos do cartão nem a borda branca de segurança.

## Experiência no Android
1. O cliente escaneia o cartão e abre o cardápio no Chrome.
2. Toca em **Ver na minha mesa** no X-Bacon.
3. O Chrome pede permissão e abre a câmera traseira.
4. O leitor nativo procura o endereço exato do cardápio.
5. A pose é calculada pela homografia dos quatro cantos do QR e pela dimensão física conhecida.
6. O X-Bacon aparece ao lado do cartão. A largura de apresentação configurada é 13 cm.
7. A posição, a orientação e a perspectiva são atualizadas enquanto o QR permanece visível. Se o código sair da câmera, o hambúrguer é ocultado; ao reencontrar o QR, o modelo reaparece alinhado.

## Requisitos
- Abrir o endereço HTTPS no Chrome Android atualizado.
- Permitir acesso à câmera traseira.
- Navegador com câmera e WebGL. O leitor integrado é usado se o leitor nativo não estiver disponível.
- Cartão plano, QR inteiro visível, boa iluminação e sem reflexo forte.

A leitura e o processamento são locais no aparelho; o vídeo da câmera não é enviado ao servidor.

## Precisão e limites importantes
Este fluxo é rastreamento por marcador QR, não SLAM. O sistema usa os quatro cantos do QR e uma estimativa de distância focal da câmera. A estimativa é matematicamente calibrada pela dimensão conhecida do código, mas a precisão final de escala e perspectiva precisa ser conferida em celulares físicos. Para manter o hambúrguer preso ao cartão durante a volta, o QR precisa continuar dentro da câmera. Se ele desaparecer, o modelo some até ser reencontrado — isso evita que fique flutuando em um lugar errado.

Imprima o cartão em **100% / tamanho real**. Não corte nem cubra a margem branca ao redor do QR.

## iPhone
O fluxo do iPhone permanece no Safari com **Quick Look** via model-viewer; o leitor QR é usado apenas no Android.
