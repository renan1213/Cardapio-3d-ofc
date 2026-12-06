# Realidade aumentada no Android com 8th Wall

**Ver na minha mesa**, no card ou na ficha do produto, abre a câmera traseira dentro do cardápio e usa o GLB versionado do item. O X-Bacon é o único item com modelo pronto. O X-Bacon usa largura de apresentação de 13 cm no Android, configurada em `model3d.androidWidthCm`, com escala uniforme. Os demais itens usam `model3d.realSizeCm.width` ou as dimensões do GLB em metros.

## Posicionamento e recuperação

1. No Android, a aproximação do card visível ou a abertura da ficha iniciam o download do motor e a preparação do GLB. A preparação antecipada mantém um único GLB em memória por até 45 segundos e respeita a economia de dados e conexões lentas. Ao abrir a experiência, a câmera e a preparação do modelo avançam em paralelo.
2. Ao tocar, o cliente vê “Aponte seu smartphone para baixo em um espaço vazio e mova-o lentamente pelo local.” A câmera aparece assim que o motor entrega o primeiro quadro. Enquanto a câmera está inclinada, o cardápio procura apoio ao redor do centro da imagem e guarda o contorno medido em coordenadas do ambiente. A orientação para tocar exige apoio e texturas prontas.
3. Um toque dentro do contorno recente projeta o raio diretamente na superfície já medida. Fora dele, o cardápio consulta o hit test do XR8 para planos detectados horizontais. Quando a nuvem do quadro é esparsa, o app solicita também os pontos visuais medidos pelo XR8 no toque e ao redor dele. Três pontos separados podem sustentar o produto quando cercam o toque, cobrem área suficiente e formam um triângulo quase horizontal. O raio do próprio toque determina a inclinação e a distância. Um apoio medido é elegível a partir de 18 cm da câmera. A pose e a projeção do toque ficam guardadas por até 2,3 segundos para aproveitar novas medições sem deslocar o ponto escolhido. Se faltar apoio, o cliente pode tentar novamente.
4. O primeiro apoio válido fixa a transformação no mundo durante a sessão. O modelo aparece com as texturas prontas e a sombra na base. Para escolher outro lugar, saia e abra novamente.
5. Durante a volta ao redor do prato, o app preserva os marcos já reconhecidos e acrescenta os observados de outros ângulos com sobreposição confirmada. Se esses marcos mudam de posição em conjunto ou o rastreamento fica limitado, o produto fica oculto. Ele reaparece na mesma transformação quando o motor volta ao rastreamento normal e pelo menos três pontos com os mesmos IDs mantêm coordenadas próximas no mapa por três quadros consecutivos. Na ausência de IDs suficientes na colocação, a recuperação pode consultar os marcos da região original e verificar se pelo menos três reaparecem nas mesmas coordenadas. Quando isso demora, a orientação pede que o cliente aponte novamente para a região original. A ancoragem dura a sessão do navegador e fechar a experiência inicia um mapa novo.

O aplicativo estima um apoio horizontal, sem classificação semântica de mesa. Vidro, superfícies lisas, pouca luz, reflexos, movimento rápido e regiões com apoios sobrepostos podem impedir o posicionamento. Deriva, precisão métrica e recuperação dependem do aparelho e das condições de rastreamento.

[Configuração do XrController](https://8thwall.org/docs/api/engine/xrcontroller/configure) · [Pose, projeção, estado e pontos 3D](https://8thwall.org/docs/api/engine/xrcontroller/pipelinemodule) · [Limitações do rastreamento](https://8thwall.org/docs/troubleshooting/world-tracking-issues)

## Motor, navegador e Vercel

- O projeto fixa o **8th Wall Distributed Engine Binary 1.0.0** e usa **Three.js 0.163.0** e o GLTFLoader. O Vite copia `xr.js`, `xr-slam.js` e `LICENSE` do pacote original para `dist/external/8thwall/1.0.0/`. O site carrega o motor e o GLB sob demanda, na mesma origem e sem chave de API do 8th Wall.
- A Vercel serve `dist` como saída estática. O domínio precisa oferecer HTTPS e permitir acesso à câmera e aos sensores. A experiência usa `getUserMedia` pelo XR Engine e o SLAM do próprio motor, sem depender do Google Play Services para RA.
- O navegador precisa oferecer câmera traseira, sensores de movimento, WebGL e WebAssembly SIMD. A documentação lista Chrome, Firefox, Samsung Internet e Edge no Android. WebViews dependem das permissões e APIs disponíveis no aplicativo hospedeiro. O diálogo ocupa toda a área visível quando o navegador não permite ocultar sua barra por meio da API de tela cheia.
- O XR Engine negocia a resolução da câmera com o navegador ao abrir a captura. O cardápio conserva essa configuração durante a sessão.

[Instalação e distribuição do motor](https://8thwall.org/docs/engine/overview) · [Requisitos do navegador](https://8thwall.org/docs/troubleshooting/browser-requirements) · [Saída estática na Vercel](https://vercel.com/docs/builds/configure-a-build)

## Licença e custos

O binário é gratuito sob a XR Engine License Agreement. A licença permite distribuir a versão original como componente de um produto ou serviço comercial. Ela restringe o uso em ofertas pagas cujo valor derive integral ou substancialmente do motor. Se houver cobrança pelo próprio Cardápio 3D, avalie o modelo de negócio à luz dessa cláusula. Custos do plano Vercel e de tráfego são separados.

A distribuição mantém o aviso de autoria, o copyright e a licença originais da Niantic Spatial. O HTML também referencia a licença e a seção que exclui garantias. A licença não permite modificar ou fazer engenharia reversa do motor.

[Guia de licença e atribuição](https://8thwall.org/docs/engine/license) · [XR Engine License Agreement](https://github.com/8thwall/engine/blob/main/LICENSE)

## Testes

- `npm test` valida a integração, a geometria do posicionamento, os arquivos oficiais servidos e os hashes do fluxo Quick Look.
- `npm run build && npm run test:android:browser` cobre a experiência no Chromium com câmera virtual de teste, o carregamento e o desenho do GLB real, o encerramento da câmera e a configuração do Quick Look. Os testes de posicionamento e recuperação usam poses e pontos de teste. O script usa Playwright quando disponível.
- O [roteiro de teste em celular](teste-em-celular.md) cobre a câmera física, o SLAM e o Quick Look nativo.
- No Android, a tela mostra a orientação, o status do posicionamento e a opção de sair. Detalhes técnicos de falhas ficam no console do navegador.
