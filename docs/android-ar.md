# Realidade aumentada Android pelo QR Code da mesa

O Android usa o mesmo QR Code que abre o cardápio como marcador. Não é necessário imprimir outro código.

## Cartão físico usado na calibração
- Cartão externo: **10 × 10 cm**.
- Área branca quadrada do QR na arte: **7,43 × 7,43 cm**.
- QR ativo: **5,82 × 5,82 cm** (versão 3, 29 módulos, mais zona silenciosa de 4 módulos por lado).
- URL reconhecida: https://cardapio-3d-sable.vercel.app/.

A calibração usa os quatro cantos da matriz ativa, não os 10 cm externos do cartão nem a borda branca de segurança.

## Experiência no Android

O cliente abre **Ver na minha mesa** e enquadra o QR com o cartão apoiado na mesa. O leitor do navegador ou o jsQR usa a imagem renderizada pela câmera traseira. Os quatro cantos, os parâmetros ópticos e a pose da câmera desse mesmo quadro determinam o centro e a orientação do cartão no espaço. O centro do pão fica sobre o QR e a base do prato se apoia no plano do cartão.

Com o mapa métrico inicializado, duas leituras consistentes dos quatro cantos confirmam a altura do tampo e a posição no ambiente. A base desce 1,2 cm em 0,2 segundo até essa altura. A posição fica fixa na cena e o leitor de QR é encerrado. O Android conserva a escala 1:1 do GLB usado pelo iPhone. O prato mede 23,98 cm de largura. O 8th Wall Distributed Engine Binary 1.0.0 continua acompanhando a câmera por SLAM. O cliente pode cobrir o cartão e caminhar em volta do prato. Se apontar para fora, o prato fica fora do campo de visão. Reflexos, pouca textura ou movimento rápido podem causar deriva ou perda da pose. O cartão precisa ter as dimensões indicadas e ficar plano na mesa.

A Vercel serve o motor e a licença da Niantic Spatial na mesma origem. A licença permite distribuição comercial nos termos do XR Engine License Agreement e exige preservar os avisos de autoria e as condições de distribuição. O fluxo Android exige HTTPS e navegador compatível com o XR8, sensores, WebAssembly SIMD e WebGL. O rastreamento ocorre no aparelho, sem ARCore nem Google Play Services para RA.

## iPhone

O iPhone continua usando Quick Look pelo Safari e carrega o novo GLB do prato. A leitura do QR e o SLAM do 8th Wall são exclusivos do Android.
