# Teste de realidade aumentada em celular

> Os testes automatizados verificam o cálculo geométrico da pose, o build e os arquivos servidos. A câmera, a escala percebida e a estabilidade ainda precisam ser confirmadas em um Android físico antes do uso com clientes.

## Android
1. Use o cartão Cardápio Online de 10 × 10 cm impresso em tamanho real (100%).
2. Coloque-o plano, com boa iluminação, sem reflexos e sem cobrir a margem branca do QR.
3. Escaneie o QR, abra a ficha do X-Bacon no Chrome e toque em **Ver na minha mesa**.
4. Permita o acesso à câmera traseira.
5. Enquadre o QR inteiro. A tela deve mostrar **QR encontrado** e posicionar o hambúrguer ao lado do cartão.
6. Movimente e incline o celular mantendo o QR visível. O modelo deve acompanhar a perspectiva.
7. Tire o QR do enquadramento. O hambúrguer deve desaparecer; reenquadre o cartão e confirme que reaparece.
8. Compare o tamanho aparente do hambúrguer e observe deriva, tremor e estabilidade.
9. Teste QR diferente, pouca luz, permissão negada, câmera ocupada, rotação retrato/paisagem e botão **Sair**.
10. Repita em pelo menos dois Androids e anote modelo do aparelho e versão do Chrome.

## iPhone / iPad
1. Abra o cardápio no Safari e toque em **Ver na minha mesa**.
2. Confirme que o Quick Look abre e permite posicionar o modelo na mesa.
3. Caminhe em volta e confira a ancoragem nativa do iOS.

## Limitação do rastreamento Android
O modelo fica ancorado ao QR enquanto ele é detectado. Se o cartão sair da câmera, o modelo é ocultado até o QR ser reencontrado. Este método não substitui rastreamento SLAM independente do marcador.
