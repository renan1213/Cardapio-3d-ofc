# Realidade aumentada Android pelo QR Code da mesa

O Android usa o mesmo QR Code que abre o cardápio como marcador. Não é necessário imprimir outro código.

## Cartão físico usado na calibração
- Cartão externo: **10 × 10 cm**.
- Área branca quadrada do QR na arte: **7,43 × 7,43 cm**.
- QR ativo: **5,82 × 5,82 cm** (versão 3, 29 módulos, mais zona silenciosa de 4 módulos por lado).
- URL reconhecida: https://cardapio-3d-sable.vercel.app/.

A calibração usa os quatro cantos da matriz ativa, não os 10 cm externos do cartão nem a borda branca de segurança.

## Experiência no Android

Ao abrir **Ver na minha mesa**, deslize o telefone lentamente para um lado, mostrando detalhes da mesa e do ambiente. Quando o 8th Wall confirmar que está medindo o deslocamento, enquadre o cartão deitado. A primeira leitura válida dos quatro cantos grava a posição e a orientação do prato nas coordenadas do ambiente. A captura guarda a pose e a projeção da câmera daquele quadro, mesmo se o telefone se mover durante a leitura.

O leitor do QR é desligado assim que a posição é salva. O prato tem 23,98 cm de largura e mantém a mesma transformação durante a sessão. Pode cobrir ou retirar o cartão e caminhar ao redor. Se o telefone perder o mapa, o prato fica temporariamente oculto. Mostre novamente a região da mesa para o motor recuperar a localização e exibir a mesma âncora. Luz e detalhes visíveis no ambiente ajudam o rastreamento.

A Vercel serve o motor e a licença da Niantic Spatial na mesma origem. A licença permite distribuição comercial nos termos do XR Engine License Agreement e exige preservar os avisos de autoria e as condições de distribuição. O fluxo Android exige HTTPS e navegador compatível com o XR8, sensores, WebAssembly SIMD e WebGL. O rastreamento ocorre no aparelho, sem ARCore nem Google Play Services para RA.

## iPhone

O iPhone continua usando Quick Look pelo Safari e carrega o novo GLB do prato. A leitura do QR e o SLAM do 8th Wall são exclusivos do Android.
