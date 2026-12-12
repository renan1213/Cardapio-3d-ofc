# Ver na minha mesa no Android

O botão abre a realidade aumentada dentro do cardápio. Aponte para uma mesa iluminada, mova o telefone devagar e toque na mira quando a superfície for reconhecida. Arraste com um dedo e gire com dois. O prato mantém a escala do arquivo em metros. Evite vidro, reflexos e superfícies sem detalhes.

## Como a câmera é escolhida

1. Em HTTPS, o cardápio verifica a disponibilidade de uma sessão WebXR sem solicitar a câmera. Ao tocar no botão, o navegador pede uma sessão de RA com detecção de superfícies. A posição do prato vem da superfície identificada na cena. Caso a busca ou perda de rastreamento dure 15 segundos, o cliente pode trocar de modo pela própria câmera nos navegadores com controles sobrepostos.
2. Se o WebXR estiver indisponível ou falhar ao iniciar, o cardápio carrega o motor 8th Wall (XR8) no próprio site. Ele usa a câmera traseira, sensores de movimento, WebGL e WebAssembly. Procura uma área horizontal entre os pontos observados e pede leituras estáveis antes de liberar o posicionamento. Se o rastreamento se perder, oculta o prato e confere se o mapa ainda é o mesmo antes de voltar a exibi-lo.
3. Se faltar suporte, a câmera estiver bloqueada ou a sessão alternativa falhar, a ficha oferece a visualização 3D sem câmera. Uma recusa de permissão não dispara outro pedido. Se a segunda câmera estiver aberta e não conseguir mapear a mesa por 20 segundos, o cliente pode optar pela prévia ou continuar tentando.

O site não precisa abrir o aplicativo Scene Viewer. O WebXR no Chrome para Android depende do ARCore. O XR8 tem requisitos próprios e não funciona em todo navegador embutido. Se necessário, abra o link diretamente no Chrome. O botão de saída encerra a sessão e devolve o foco ao cardápio.

## Arquivos e verificação

O Android usa a cópia otimizada `model-android.glb` na pasta de cada produto pronto. Os modelos originais continuam disponíveis para Quick Look e desktop. A licença do motor da Niantic Spatial acompanha o XR8 e deve ser preservada. Consulte o [roteiro de testes](teste-em-celular.md) antes de publicar para clientes.

- [Requisitos de WebXR para Android](https://developers.google.com/ar/develop/webxr/requirements)
- [Posição, rastreamento e pontos do XR8](https://8thwall.org/docs/api/engine/xrcontroller/pipelinemodule)
