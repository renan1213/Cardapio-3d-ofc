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

A primeira leitura válida posiciona o prato diretamente na altura da mesa assim que o modelo carrega. O leitor captura a imagem antes do desenho do prato e registra a posição do telefone naquele quadro.

A cada quadro, o 8th Wall atualiza a perspectiva conforme o telefone se move. Enquanto o QR está visível, as leituras corrigem gradualmente a referência da mesa. Pequenas variações dos cantos são ignoradas, e um desvio grande precisa aparecer em duas leituras próximas para ser aceito. Se o cartão sair do enquadramento, o rastreamento do ambiente continua usando a referência da mesa. Se o aparelho perder a localização, o QR visível ainda fornece a perspectiva. Sem uma referência recente ou rastreamento utilizável, o prato fica oculto até a recuperação. O prato tem 23,98 cm de largura. Reflexos, pouca luz e superfícies sem textura podem afetar a precisão.

A Vercel serve o motor e a licença da Niantic Spatial na mesma origem. A licença permite distribuição comercial nos termos do XR Engine License Agreement e exige preservar os avisos de autoria e as condições de distribuição. O fluxo Android exige HTTPS e navegador compatível com o XR8, sensores, WebAssembly SIMD e WebGL. O rastreamento ocorre no aparelho, sem ARCore nem Google Play Services para RA.

## iPhone

O iPhone continua usando Quick Look pelo Safari e carrega o novo GLB do prato. A leitura do QR e o SLAM do 8th Wall são exclusivos do Android.
