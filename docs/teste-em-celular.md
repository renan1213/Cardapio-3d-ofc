# Teste de vídeo, 3D e AR em celular real

> Status nesta entrega: **não executado em aparelho físico**. Os testes automáticos
> cobrem a página, o carregamento do vídeo, o carregamento real do GLB (WebGL), a
> busca, o modal e a configuração de AR — mas **vídeo em rede móvel e realidade
> aumentada só se validam em aparelho físico**. Use este checklist antes de publicar
> para clientes.

## Pré-requisitos

- URL **HTTPS** (Vercel) — AR não abre em IP de rede local via HTTP.
- Android: Chrome atualizado + Google Play Services for AR (ARCore).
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

1. Abrir o site publicado direto no Chrome e tocar em **VER NA MINHA MESA** no X-Bacon.
   - Esperado: abre o **Scene Viewer**, fora do site, com a câmera ligada.
2. Mover o celular **devagar** sobre uma mesa bem iluminada e com textura.
   - Esperado: o hambúrguer aparece apoiado na superfície.
3. Andar em volta da mesa.
   - Esperado: o hambúrguer fica parado no mesmo ponto.
4. Conferir a base (sem afundar nem flutuar) e o tamanho (~12 cm de largura, ~9 cm de altura).
5. Mover e girar pelo próprio Scene Viewer; voltar ao cardápio.
6. Em um aparelho sem ARCore: o cardápio deve voltar à ficha com o aviso e o botão da Play Store.
7. Dentro do Instagram/WhatsApp: deve aparecer o aviso para abrir no Chrome.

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
- Android: verifique se o ARCore está instalado e atualizado
  (`adb shell pm list packages | grep arcore`). Sem ele, o Scene Viewer não abre.
- Android: se o botão não fizer nada, abra o site direto no Chrome e atualize o Google Play Services para RA.
- iPhone: só Safari abre o Quick Look; navegador embutido (Instagram, WhatsApp,
  Facebook, TikTok) bloqueia. Use o menu do navegador e abra no Safari.
- Se o hambúrguer **acompanhar o celular** em vez de ficar parado: é perda de
  rastreamento do ARCore (mesa escura, de vidro ou reflexiva, ou câmera parcialmente
  tampada). Aponte para uma superfície com textura e reposicione.
- O `model-viewer` expõe `canActivateAR`: no console do celular, abra o 3D e rode
  `document.querySelector('model-viewer').canActivateAR`. `false` = aparelho/navegador
  sem suporte a nenhum dos modos pedidos em `ar-modes`.
