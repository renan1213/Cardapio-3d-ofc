# Posicionamento manual do prato no Android

Ao tocar em **Ver na minha mesa**, permita o acesso à câmera traseira e aponte para a mesa. O prato aparece assim que a câmera e o modelo estão prontos. Toque no prato e arraste com um dedo. Solte para deixá-lo no lugar ou arraste novamente para ajustar.

A posição inicial é calculada uma vez à frente do telefone. O gesto move a base do prato em um plano horizontal virtual. Ao soltar, o prato fica parado: o rastreamento do ambiente (SLAM) está desligado e só o giroscópio gira a câmera virtual, então o prato não flutua, não desliza e não dá saltos. Ao girar o celular, o prato continua no mesmo ponto da direção em que foi colocado; se você andar com o aparelho, ele acompanha o seu movimento em vez de ficar preso à mesa. O modelo usa metros e tem cerca de 24 cm de largura.

A Vercel serve o motor e a licença da Niantic Spatial na mesma origem. A licença permite distribuição comercial nos termos do XR Engine License Agreement e exige preservar os avisos de autoria e as condições de distribuição. O fluxo Android exige HTTPS e navegador compatível com o XR8, sensores, WebAssembly SIMD e WebGL. O rastreamento ocorre no aparelho, sem ARCore nem Google Play Services para RA.

## iPhone

O iPhone continua usando Quick Look pelo Safari e carrega o novo GLB do prato. O posicionamento manual descrito acima é exclusivo do Android.
