# Realidade aumentada Android com ARCore Scene Viewer

O QR impresso continua sendo a porta de entrada do cardápio. Depois que o cliente abre a página e toca em **Ver na minha mesa**, o Android entrega a visualização ao **Google Scene Viewer**, que usa o rastreamento de ambiente do ARCore.

O QR não precisa ficar na câmera durante a visualização. Ele não é usado como âncora física.

## Experiência no Android

1. O cliente escaneia o QR do cartão e abre o cardápio público no Chrome.
2. Escolhe o X-Bacon e toca em **Ver na minha mesa**.
3. O Scene Viewer abre a câmera em realidade aumentada.
4. O cliente move o celular devagar até o ARCore reconhecer a superfície da mesa.
5. Toca uma vez na mesa para colocar o hambúrguer.
6. O hambúrguer permanece ancorado no ambiente enquanto a sessão nativa de RA estiver aberta. O cliente pode afastar-se do cartão e caminhar ao redor.

## Escala e apoio na mesa

- Cartão impresso: **10 × 10 cm**. Ele apenas abre o cardápio.
- O GLB publicado usa escala física em metros.
- Dimensões cadastradas do modelo demonstrativo: **11,9 × 9,4 × 11,7 cm**.
- O GLB foi validado com dimensões aproximadas de **12 × 9 × 12 cm** e base em **Y = 0**, para apoiar na superfície.
- O Scene Viewer recebe `resizable=false`, impedindo o usuário de aumentar o produto com pinça.

O modelo atual ainda é um hambúrguer demonstrativo CC0, não uma reprodução exata do X-Bacon servido.

## Requisitos

- Chrome atualizado e conexão HTTPS.
- Aparelho compatível com ARCore.
- Google Play Services para RA instalado e atualizado.
- Permitir a câmera quando solicitado.
- Mesa iluminada e com detalhes visuais para o ARCore localizar a superfície.

## Limites

A posição fica ancorada durante a sessão nativa de RA, mesmo quando o QR deixa de aparecer na câmera. Se o cliente fechar o Scene Viewer ou encerrar a sessão, a colocação temporária termina; não há persistência entre sessões nem Cloud Anchors configurados.

Se o aparelho não for compatível com ARCore, o fallback retorna ao cardápio e informa que é necessário verificar a compatibilidade e o Google Play Services para RA.

## iPhone

O fluxo do iPhone permanece no Safari com **Quick Look** via `model-viewer`.
