# Teste de vídeo, 3D e AR em celular real

> Status nesta entrega: **não executado em aparelho físico**. Os testes automáticos
> cobrem a página, o carregamento do vídeo, o carregamento real do GLB (WebGL), a
> busca, o modal e a configuração de AR — mas **vídeo em rede móvel e realidade
> aumentada só se validam em aparelho físico**. Use este checklist antes de publicar
> para clientes.

## Pré-requisitos

- URL **HTTPS** (Vercel) — AR não abre em IP de rede local via HTTP.
- Android com Chrome atualizado, câmera traseira e sensores habilitados. Inclua um aparelho sem Google Play Services para RA.
- iPhone/iPad: Safari (o Quick Look aceita o USDZ gerado na hora pelo `model-viewer`).

## Checklist — vídeo do prato (qualquer celular)

1. Abrir a URL com **4G** (não Wi-Fi) e observar o hero.
   - Esperado: pôster aparece em ~1 s e o loop começa sem travar a rolagem.
2. Tocar no botão de play do hero: pausa/retoma.
3. Tocar em **Ver o vídeo do prato**.
   - Esperado: vídeo toca com controles nativos, sem som, em loop.
4. Alternar **Vídeo → 3D → Vídeo** pelo seletor no topo do visualizador.
   - Esperado: troca sem fechar a janela e sem "piscar" a tela.
5. Ativar "Reduzir movimento" no sistema e recarregar.
   - Esperado: nada toca sozinho; o pôster fica com botão de play.

## Checklist — Android

1. Abra o cardápio em HTTPS no Chrome e toque em **Ver na minha mesa** no card do X-Bacon. Repita pela ficha.
2. Meça o tempo entre o toque e a primeira imagem da câmera, com e sem cache. Confira se o X-Bacon já aparece em cores, com texturas e sombra, tanto numa mesa lisa quanto numa mesa estampada.
3. Arraste o produto até uma marca no tampo e solte. Toque em outro ponto livre e volte a arrastar. Confira a resposta contínua do modelo, a orientação no topo e o botão **Sair** em retrato e paisagem.
4. Com o telefone a cerca de 55 cm do produto, compare a largura aparente com uma referência de 13 cm. Essa distância de composição é aproximada. Observe como a impressão de contato muda quando a mesa está mais perto ou mais longe.
5. Em uma área bem iluminada, mova o telefone para os lados e ao redor do produto após soltar. Registre deriva, tremor ou mudanças de escala. Cubra a lente brevemente, retorne ao ponto inicial e confira se consegue ajustar o produto com outro gesto.
6. Negue a permissão da câmera e verifique a mensagem. Depois de concedê-la, abra novamente. Toque em **Sair** e confira o retorno ao ponto do cardápio e o fim do indicador de uso da câmera.
7. Repita no Android sem Google Play Services para RA. Registre modelo e navegador. Se o acesso ocorrer por Instagram ou WhatsApp, confira também o comportamento do navegador embutido.

## Checklist — iPhone / iPad

1. Abrir **no Safari** (o Quick Look é bloqueado no navegador embutido do
   Instagram/WhatsApp/Facebook) e tocar em **VER NA MINHA MESA**.
   - Esperado: Quick Look abre com a câmera. O `model-viewer` gera o USDZ na hora —
     não é preciso publicar `model.usdz`.
2. Apoiar o hambúrguer na mesa e **andar em volta**: ele deve ficar parado.
3. Conferir a base apoiada e a escala real.
4. Se o Quick Look não abrir: confirmar que é Safari e que a página está em HTTPS.

## Checklist — desktop

1. **VER O VÍDEO** abre o visualizador no modo vídeo, com controles nativos.
2. O seletor **Vídeo / 3D** troca de modo sem fechar a janela.
3. O painel de QR Code aparece no canto inferior direito (telas ≥ 860 px).
4. **VER NA MINHA MESA** mostra aviso + QR (AR não existe no desktop).

## Registro do teste

| Data | Aparelho | Navegador | 3D | AR | Observações |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

## Se o AR não abrir

- Confirme HTTPS e que a página foi servida pelo domínio final.
- No Android, abra direto no Chrome e confira se a câmera e os sensores estão permitidos nas configurações do site.
- Se a câmera abrir e o produto não posicionar, aponte para uma área iluminada e com textura. Mova o aparelho lentamente antes de tocar.
- iPhone: só Safari abre o Quick Look; navegador embutido (Instagram, WhatsApp,
  Facebook, TikTok) bloqueia. Use o menu do navegador e abra no Safari.
- O `model-viewer` expõe `canActivateAR`: no console do celular, abra o 3D e rode
  `document.querySelector('model-viewer').canActivateAR`. `false` = aparelho/navegador
  sem suporte a nenhum dos modos pedidos em `ar-modes`.
