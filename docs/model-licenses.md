# Licença do modelo 3D piloto (X-Bacon)

| Item | Arquivo publicado | Original guardado | Licença | Observação |
| --- | --- | --- | --- | --- |
| X-Bacon | `public/models/x-bacon/model.glb` | `source-models/x-bacon/hamburger-530.original.glb` | **CC0 1.0** (conforme o pacote recebido: `plaggy_cc0-hamburger-530`) | Modelo genérico de hambúrguer usado como **demonstração** de 3D/AR. Não é o modelo exato do X-Bacon vendido — a interface avisa o cliente. |

## Integridade do arquivo

O GLB publicado tem **um único ajuste de posicionamento**: o nó raiz recebeu
`+4,7 cm` em Y para a base do hambúrguer ficar em `y = 0`. Sem isso, a AR afunda
metade do modelo na mesa (Scene Viewer e Quick Look apoiam o objeto pela origem, e
a origem deste arquivo está no centro da geometria).

**Nada de geometria, UV, normal ou textura foi alterado** — o chunk BIN continua
byte a byte igual ao original.

```
original   270c6013ec4e0d7792a20b7c483779ae702df5317e08feb151b296bc74007532
           4.180.500 bytes
publicado  1197549967fcd297a5aab32bb1a376f686f554fc5d0fbb65a592eabf3216c89f
           4.180.440 bytes (a diferença é só a translação no JSON)
glTF 2.0 · 1 mesh · 3 texturas · caixa real 12 × 9,4 × 12 cm · base em Y = 0
```

`npm run validate` confere o chunk BIN (byte a byte), o número de meshes, materiais
e imagens, o tamanho da caixa e se a **base está em Y = 0**. Para regerar o arquivo
apoiado a partir do original:

```bash
npm run ground
```

Se você substituir por um modelo oficial, ele já deve vir com a base em Y = 0 — e
então o `npm run ground` não tem nada a fazer.

## Antes do uso comercial definitivo

1. Confirme a página de origem do download (autor "plaggy", Sketchfab) e arquive o
   comprovante da licença CC0.
2. Encomende o modelo 3D do hambúrguer real (ver `docs/3d-production-workflow.md`).
3. Ao publicar o modelo oficial: troque o arquivo, ajuste `realSizeCm`, coloque
   `"demo": false` e reescreva a `fidelityNote`.
