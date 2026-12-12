# Teste de realidade aumentada em celular

> Os testes automatizados verificam o cálculo geométrico da pose, o build e os arquivos servidos. A câmera, a escala percebida e a estabilidade ainda precisam ser confirmadas em um Android físico antes do uso com clientes.

## Android

1. Use HTTPS no Chrome. Teste um aparelho com WebXR e outro sem suporte a RA via WebXR. Repita com X-Bacon e Brasa Clássico, tanto pela lista quanto pelos detalhes.
2. Toque em **Ver na minha mesa**, permita o acesso e mova o telefone devagar. Em uma área lisa, confira se o prato aparece semitransparente, deixa ver o tampo por trás e pode ser arrastado. Com o celular inclinado para a mesa, teste **Fixar por aproximação**, confira o aviso e toque em **Reposicionar**. A transparência deve voltar.
3. Aponte para uma área com textura. Confira se o prato passa da prévia à mesa sem salto, inclusive com a câmera de cima. Arraste com um dedo e gire com dois. Teste a 20, 40 e 70 cm. Confira se fica opaco, cabe no enquadramento ao fixar e se a base fica apoiada sem atravessar a mesa. Aproxime o celular após a fixação e confira se os detalhes aumentam naturalmente.
4. Desloque o telefone lateralmente e compare o prato com um objeto parado. Cubra a câmera por três segundos e volte a apontá-la para a mesma região. Confira se o prato mantém a projeção durante a pausa, sem retornar ao centro, e recupera posição e giro quando o mapa é reconhecido. Use **Reposicionar** para escolher outro lugar.
5. Saia, confirme que o indicador da câmera desaparece e abra o outro produto. Repita após trocar de aba.
6. Recuse a permissão. Confira se o prato correto aparece em 3D na ficha, sem novo pedido de câmera. Restaure a permissão nas configurações do navegador e tente de novo.

## iPhone / iPad
1. Abra o cardápio no Safari e toque em **Ver na minha mesa**.
2. Confirme que o Quick Look abre e permite posicionar o modelo na mesa.
3. Caminhe em volta e confira a ancoragem nativa do iOS.
