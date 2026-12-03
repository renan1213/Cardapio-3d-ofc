# Realismo do 3D: o que foi feito e o que falta

## Diagnóstico do modelo atual (X-Bacon)

| Item | Valor |
| --- | --- |
| Origem | hambúrguer CC0 de terceiros (`plaggy_cc0-hamburger-530`) |
| Triângulos | **2.256** |
| Vértices | 1.701 |
| Texturas | 3 × 1024² PNG (base color, metal/rough/AO, normal) |
| Material | PBR correto: metalness 0, roughness ≈ 0,76, normal map ativo |
| Tamanho real | 12 × 9 × 12 cm |

Conclusão: o material e a textura são fotográficos e estão corretos. **O que limita
o realismo é a geometria de 2,2 mil triângulos** — silhueta e volumes são simples.
Nenhum ajuste de luz transforma um asset de jogo em foto de produto.

## O que foi melhorado agora (sem tocar no arquivo original)

- **HDR de estúdio real** (`public/env/studio_small_03_1k.hdr`, CC0 Poly Haven) no
  lugar do ambiente neutro → reflexos e brilho corretos no pão, queijo e bacon.
- **Tone mapping Khronos PBR Neutral** (padrão) → preserva a saturação da carne,
  do cheddar e do bacon. Troque para `"aces"` em `model3d.viewer.toneMapping` se
  preferir um contraste mais cinematográfico.
- **Exposição 1,12 e sombra 1,4 / 0,8** → produto mais presente e apoiado.
- **Enquadramento de produto**: FOV de 24° (teleobjetiva leve, menos distorção) e
  câmera a 95% da distância de enquadramento.
- **Metalness forçado a 0** em runtime: comida é dielétrica; evita "cara de plástico"
  quando o arquivo for trocado por outro exportador.
- **Luz de recorte (glow)** atrás do modelo no palco, separando o hambúrguer do fundo.
- Tudo configurável em `src/data/menu.json → model3d.viewer`
  (`cameraOrbit`, `fieldOfView`, `exposure`, `shadowIntensity`, `shadowSoftness`).

Custo medido: o visualizador abre em ~0,4 s em máquina com GPU (o HDR é baixado só
quando o 3D é aberto e fica em cache).

## Melhoria do GLB (`npm run enhance`)

`scripts/enhance-model.mjs` gera `public/models/x-bacon/model.glb` a partir do
original (que não é alterado — o validador confere o SHA-1):

| Item | Antes | Depois |
| --- | --- | --- |
| Triângulos | 2.256 | 38.912 (subdivisão de Loop, 2 níveis) |
| Silhueta | facetada | arredondada (pão, carne e queijo) |
| Base color | lavado, pão rosado | contraste/saturação/gama corrigidos |
| Normal map | escala 1,0 (enrugado) | escala 0,7 |
| Metalness | indefinido | 0 no arquivo (vale para Scene Viewer e Quick Look) |
| Texturas | 3 × PNG (3,9 MB) | 3 × JPEG q2 (1,6 MB) |
| Arquivo | 4,0 MB | 2,8 MB |
| Tamanho real | 12,1 × 9,4 × 11,8 cm | 11,9 × 9,4 × 11,7 cm, base em Y = 0 |

Os UVs são interpolados (não suavizados), então as texturas não rasgam nas costuras.
A subdivisão melhora a forma, mas não cria detalhe novo: o realismo máximo
continua dependendo de um modelo feito a partir do hambúrguer real (abaixo).

## O que ainda não é "o prato mesmo"

Para o hambúrguer 3D ser idêntico ao que o cliente recebe, é necessário um **modelo
escaneado ou modelado a partir do produto real**. Três caminhos:

### 1. Fotogrametria do hambúrguer real (recomendado)

1. Monte o X-Bacon exatamente como é servido.
2. Fotografe em volta: 40–80 fotos, luz difusa, objeto parado, sobre base giratória.
   (Apps: Polycam, RealityScan, Luma AI; desktop: RealityCapture ou Meshroom.)
3. Gere a malha, limpe o fundo, mantenha 30–100 mil triângulos.
4. Passe para o Blender: 1 unidade = 1 metro, base apoiada em Z=0, exportar glTF 2.0
   (GLB, +Y up), texturas 2048² embutidas, sem Draco/KTX2/Meshopt.
5. Meça o hambúrguer e atualize `realSizeCm`.

### 2. Modelagem por artista 3D

Briefing: hambúrguer do cardápio, 30–60 mil triângulos, PBR (base color, roughness,
normal), texturas 2048², escala em metros, base em Y=0. Entrega: GLB + USDZ.

### 3. Banco de modelos com licença comercial

Só aceite licença que permita uso comercial e modificação, e registre em
`docs/model-licenses.md`. Modelos gratuitos de comida costumam ser low-poly (como o
atual) — não resolvem o problema de realismo.

## Como publicar o modelo novo (sem mexer em código)

1. Copie o arquivo para `public/models/x-bacon/model.glb` (mantenha o antigo em
   `source-models/` para histórico) **com a base em Y = 0** — se a origem do modelo
   estiver no centro, rode `npm run ground` antes de publicar.
2. Gere `model.usdz` para o iPhone **só se quiser** (ver `docs/adding-3d-models.md`
   §4): sem ele, o `model-viewer` gera o USDZ na hora no Safari.
3. Em `src/data/menu.json`, ajuste:
   ```json
   "model3d": {
     "status": "ready",
     "glb": "/models/x-bacon/model.glb",
     "usdz": "/models/x-bacon/model.usdz",
     "demo": false,
     "realSizeCm": { "width": 13.0, "height": 10.5, "depth": 12.5 },
     "fidelityNote": "Modelo 3D produzido a partir do hambúrguer real da casa.",
     "viewer": { "cameraOrbit": "18deg 73deg 95%", "fieldOfView": "24deg", "exposure": 1.12 }
   }
   ```
4. `npm run validate && npm run build`.

O `npm run validate` confere caixa real (metros), ausência de extensões obrigatórias,
texturas embutidas e se o `realSizeCm` bate com o modelo (±30%).

> Observação: enquanto o GLB for o demonstrativo CC0, o hash é comparado com o
> original e o visualizador mantém o aviso de "modelo demonstrativo". Ao publicar o
> modelo real, essa checagem de hash deixa de se aplicar (o arquivo em
> `source-models/x-bacon/` continua servindo de histórico).
