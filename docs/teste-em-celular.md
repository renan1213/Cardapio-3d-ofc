# Teste de realidade aumentada em celular

> Os testes automatizados verificam o intent do Scene Viewer, o GLB e a escala configurada. A colocação e a estabilidade precisam ser confirmadas em Android físico.

## Android — Scene Viewer / ARCore

1. Use o cartão Cardápio Online de 10 × 10 cm para abrir o cardápio público no Chrome.
2. Abra a ficha do X-Bacon e toque em **Ver na minha mesa**.
3. Aceite a abertura do Google Scene Viewer e a permissão da câmera, se solicitada.
4. Aponte para a mesa e movimente o celular devagar até o ARCore reconhecer a superfície.
5. Toque uma vez na mesa para posicionar o hambúrguer.
6. Afaste o celular do QR e caminhe ao redor. O modelo deve continuar no mesmo ponto da mesa.
7. Confira se a base toca a superfície e se o tamanho está próximo de 11,9 × 9,4 × 11,7 cm.
8. Teste aproximar, afastar, inclinar e dar uma volta completa sem tocar novamente no QR.
9. Feche o Scene Viewer e abra de novo: a nova sessão exigirá posicionar o produto novamente.
10. Se a RA não abrir, verifique a compatibilidade com ARCore e o Google Play Services para RA.

## iPhone / iPad

1. Abra o cardápio no Safari e toque em **Ver na minha mesa**.
2. Confirme que o Quick Look abre e permite posicionar o modelo na mesa.
3. Caminhe em volta e confira a ancoragem nativa do iOS.

## Observação

O GLB atual é um hambúrguer demonstrativo CC0. A escala está configurada em dimensões físicas aproximadas, mas a aparência ainda não é a reprodução exata do X-Bacon servido.
