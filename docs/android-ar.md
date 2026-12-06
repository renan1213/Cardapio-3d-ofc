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

A primeira leitura válida dos quatro cantos posiciona o prato e inicia uma descida de 1,2 cm em 0,2 segundo, assim que o GLB está carregado. Enquanto o 8th Wall prepara o mapa, o cartão fornece a distância e a orientação pelo seu tamanho conhecido. O leitor usa uma imagem da câmera capturada antes de desenhar o prato. Se o QR sair da imagem, a última posição medida permanece na cena.

A mesa define a origem da cena e o prato ocupa o mesmo ponto durante toda a sessão. O 8th Wall mede o movimento do telefone entre leituras. Enquanto o cartão está visível, seus cantos corrigem a posição da câmera mesmo após a inicialização do mapa. Fora do enquadramento, o motor continua atualizando a perspectiva. Se o motor perder a localização e o QR também estiver fora de vista, o prato volta à mesma âncora assim que houver uma referência válida. O modelo mantém a escala do iPhone, com largura de 23,98 cm. A precisão fora do enquadramento do QR depende da qualidade do mapa do ambiente. Reflexos e pouca textura também afetam a precisão.

A Vercel serve o motor e a licença da Niantic Spatial na mesma origem. A licença permite distribuição comercial nos termos do XR Engine License Agreement e exige preservar os avisos de autoria e as condições de distribuição. O fluxo Android exige HTTPS e navegador compatível com o XR8, sensores, WebAssembly SIMD e WebGL. O rastreamento ocorre no aparelho, sem ARCore nem Google Play Services para RA.

## iPhone

O iPhone continua usando Quick Look pelo Safari e carrega o novo GLB do prato. A leitura do QR e o SLAM do 8th Wall são exclusivos do Android.
