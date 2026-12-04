# Como adicionar um modelo 3D a um item do cardápio

Todo hambúrguer já tem a estrutura pronta. O 3D e o AR só aparecem quando
`model3d.status` é `"ready"` **e** o arquivo existe.

## 1. Preparar o GLB

- Unidades em **metros**, escala real do hambúrguer, eixo **Y para cima**.
- **Base apoiada em `y = 0`** e modelo centrado em X/Z. Isso não é detalhe de
  estilo: Scene Viewer e Quick Look apoiam o objeto na mesa **pela origem**, então
  um modelo com origem no centro afunda metade na mesa. Dá para corrigir depois com
  `npm run ground` (o validador reprova base fora de zero).
- Material PBR (baseColor, metallicRoughness, normal). Evite `extensionsRequired`
  (Draco, KTX2, Meshopt podem falhar no Scene Viewer e no Quick Look).
- Alvo para celular: até ~5 MB, até ~100 mil triângulos, texturas até 2048 px.
- Guarde o arquivo original em `source-models/<id>/` para rastreabilidade.

O `npm run validate` lê o GLB e confere: cabeçalho glTF 2.0, tamanho do cabeçalho,
buffers/imagens embutidos, ausência de extensões obrigatórias, a **caixa real em
metros** (com as transformações dos nós) e se a **base está em Y = 0** (±2 mm).

### Apoiar um modelo que veio com a origem no centro

```bash
npm run ground -- source-models/brasa-classico/model-original.glb public/models/brasa-classico/model.glb
```

O script calcula a caixa, sobe o nó raiz o necessário em Y e **não toca** em
vértices, UVs, normais ou texturas (o chunk BIN continua idêntico).

## 2. Publicar os arquivos

```
public/models/<id>/model.glb    obrigatório
public/models/<id>/model.usdz   iPhone / Quick Look (opcional)
```

`<id>` é o mesmo `id` do item em `src/data/menu.json` (ex.: `brasa-classico`).

## 3. Ativar no cardápio

Em `src/data/menu.json`:

```json
"model3d": {
  "status": "ready",
  "glb": "/models/brasa-classico/model.glb",
  "usdz": "/models/brasa-classico/model.usdz",
  "demo": false,
  "realSizeCm": { "width": 12.5, "height": 9.5, "depth": 12.0 },
  "fidelityNote": "Modelo 3D produzido a partir das fotografias reais deste hambúrguer."
}
```

- `demo: true` faz o visualizador avisar que o modelo é demonstrativo e pode não
  ser idêntico ao produto vendido.
- `realSizeCm` é o que aparece no selo "Tamanho real" e precisa bater com o GLB
  (o validador tolera 30% de diferença).
- `usdz` é opcional: sem ele, o `model-viewer` **gera o USDZ na hora** para o Quick
  Look do iPhone. Publicar um `.usdz` só ajuda em aparelhos antigos ou quando você
  quer controlar materiais/escala do arquivo da Apple.
- Para voltar o item ao estado "3D em breve": `"status": "pending"` e **remova** o
  arquivo (o validador acusa GLB órfão).

## 4. Gerar o USDZ (opcional, iPhone)

O `model-viewer` 3.x gera o USDZ em tempo de execução no Safari, então **não é
obrigatório**. Se quiser publicar o arquivo pronto (mais rápido no iPhone e sem
depender do exportador do navegador), gere no macOS ou no Blender:

**macOS — `usdzconvert` (Xcode Command Line Tools):**

```bash
usdzconvert model.glb model.usdz
```

**Blender 4.x (Windows, macOS, Linux):**

```python
# blender --background --python glb2usdz.py
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\caminho\model.glb")
bpy.ops.wm.usd_export(filepath=r"C:\caminho\model.usdz", export_format='USDZ')
```

Depois de gerar: `npm run validate && npm run build`.

## 5. Como a aplicação usa o modelo

`src/main.js` cria um `<model-viewer>` com:

- `camera-controls` — arrastar para girar, pinça/rolagem para zoom;
- `auto-rotate` — rotação automática (tem botão para pausar);
- No iPhone: `ar` + `ar-modes="quick-look"` (Quick Look ancora na mesa).
  No Android a RA é aberta só pelo Google Scene Viewer (`src/lib/android-ar.js`,
  intent `com.google.ar.core` com `mode=ar_only`); WebXR e câmera simulada não são usados;
- `ar-placement="floor"` — apoia em superfície horizontal (mesa/piso);
- `ar-scale="fixed"` — tamanho real, sem escala livre;
- `xr-environment` — estimativa de luz no WebXR;
- `ios-src` — só quando o `usdz` existe (senão o `model-viewer` gera na hora).

O botão **VER NA MINHA MESA** chama `activateAR()`. Se o navegador não liberar a
RA, no Android ele navega direto para o intent do Scene Viewer (e a dica mostra um
link "Abrir no app do Google (AR)"); no desktop, explica o motivo e oferece o QR
Code para abrir no celular.
