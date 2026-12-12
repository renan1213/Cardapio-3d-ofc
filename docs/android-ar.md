# Ver na minha mesa no Android

A prévia acompanha a câmera com 45% de opacidade e pode ser arrastada ou girada. A câmera continua mostrando a mesa por trás do prato. Quando o aplicativo encontra apoio, o prato fica totalmente opaco ao longo da transição.

A câmera procura a mesa enquanto o modelo carrega. Uma superfície horizontal confirmada pelo XR8 permite a colocação imediata. Para medições que exigem confirmação, o aplicativo compara leituras de posição e altura. Uma falha breve entre as leituras não cancela a busca. A detecção depende dos sensores e dos detalhes visíveis na mesa.

## Tamanho e posição

O prato mantém o tamanho original quando cabe na área de visualização. Se a mesa estiver muito perto, o Android reduz o modelo ao fixá-lo para que ocupe até 58% da largura e da altura da imagem. Depois disso a escala fica fixa e você pode se aproximar para ver os detalhes. O tamanho exibido pode ser menor que a porção real.

Se a mesa for lisa, incline o celular para baixo e mostre a borda do tampo. Quando há rastreamento de movimento e a superfície demora a aparecer, o botão **Fixar por aproximação** permite escolher a posição da prévia. Na ausência de uma medida, o aplicativo usa um ponto a 55 cm da câmera e avisa que a posição é aproximada. Essa opção exige toque explícito. Use **Reposicionar** para tentar novamente.

## Como a câmera é escolhida

1. Em HTTPS, o cardápio verifica a disponibilidade de uma sessão WebXR sem solicitar a câmera. Ao tocar no botão, o navegador pede uma sessão de RA com detecção de superfícies. A posição do prato vem da superfície identificada na cena. Caso a busca ou perda de rastreamento dure 15 segundos, o cliente pode trocar de modo pela própria câmera nos navegadores com controles sobrepostos.
2. Se o WebXR estiver indisponível ou falhar ao iniciar, o cardápio carrega o motor 8th Wall (XR8) no próprio site. Ele usa a câmera traseira, sensores de movimento, WebGL e WebAssembly. Verifica a superfície detectada pelo motor e os pontos observados. Pode usar três pontos quando formam um triângulo quase horizontal em torno do apoio. Também aproveita a superfície estimada pelo XR8 quando há pontos do mapa de ambos os lados na mesma altura. O botão **Reposicionar** permite escolher outro local.
3. Se faltar suporte, a câmera estiver bloqueada ou a sessão alternativa falhar, a ficha oferece a visualização 3D sem câmera. Uma recusa de permissão não dispara outro pedido. Se a segunda câmera estiver aberta e não conseguir mapear a mesa por 20 segundos, o cliente pode optar pela prévia ou continuar tentando.

O site não precisa abrir o aplicativo Scene Viewer. O WebXR no Chrome para Android depende do ARCore. O XR8 tem requisitos próprios e não funciona em todo navegador embutido. Se necessário, abra o link diretamente no Chrome. O botão de saída encerra a sessão e devolve o foco ao cardápio.

## Se o rastreamento falhar

A perda de rastreamento não apaga a posição após um tempo fixo. Enquanto houver imagem e uma pose de câmera utilizável, o modo pausado mantém a última projeção do prato em tela. Nesse intervalo não há garantia de alinhamento físico. Aponte para o mesmo trecho da mesa para recuperar a posição. Se o mapa mudar, o aplicativo procura um novo apoio medido e faz outra transição suave.

## Arquivos e verificação

O Android usa a cópia otimizada `model-android.glb` na pasta de cada produto pronto. Os modelos originais continuam disponíveis para Quick Look e desktop. A licença do motor da Niantic Spatial acompanha o XR8 e deve ser preservada. Consulte o [roteiro de testes](teste-em-celular.md) antes de publicar para clientes.

- [Requisitos de WebXR para Android](https://developers.google.com/ar/develop/webxr/requirements)
- [Posição, rastreamento e pontos do XR8](https://8thwall.org/docs/api/engine/xrcontroller/pipelinemodule)


## Precisão do apoio e recuperação do mapa

A seleção de uma superfície foi tornada mais conservadora: os pontos do apoio precisam concordar dentro de 12 mm e planos concorrentes precisam concordar dentro de 25 mm. Isso reduz a chance de aceitar pontos de uma borda, objeto ou plano inferior/superior como se fossem o tampo. Em ambientes com rastreamento ruidoso, a colocação pode demorar mais ou ser recusada; nesse caso, mostre mais área da mesa e tente novamente.

Se o SLAM informar que a origem espacial mudou, o aplicativo não escolhe automaticamente outro plano. Ele mantém a última projeção e pede que a pessoa use **Reposicionar** para criar uma nova âncora. Isso evita que o prato salte para outra altura ou para baixo do tampo. Durante a perda de rastreamento, a posição exibida é uma projeção temporária e não tem garantia de alinhamento físico até a recuperação da mesma referência.
