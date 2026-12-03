# Pipeline de produção dos modelos 3D

Objetivo: transformar fotos reais do hambúrguer em um GLB leve (celular) + USDZ
(iPhone), com escala real e aparência fiel.

## 1. Referência fotográfica

- 24–40 fotos do produto real em luz difusa, com cartão de calibração de cor.
- Fotos macro de texturas (pão, queijo, bacon) para os mapas de material.
- Medir o hambúrguer montado: largura, profundidade e altura em cm → `realSizeCm`.

## 2. Modelagem

- Modelagem manual (Blender) para produto de cardápio: topologia limpa, ~15–60 mil
  triângulos, sem interior visível.
- Alternativa: fotogrametria (RealityCapture / Meshroom) seguida de retopologia —
  exige limpeza de ruído e correção do prato.
- Escala no Blender: 1 unidade = 1 metro, objeto com base em Z=0 (o exportador glTF
  converte para Y-up).

## 3. Materiais

- PBR metálico-rugosidade. `metallic = 0` em pão, carne e vegetais.
- Base color 1024–2048 px, roughness em escala de cinza, normal map opcional.
- Embalar texturas no GLB (o validador exige imagens internas).

## 4. Exportar e otimizar

```bash
# exportar do Blender (glTF 2.0, GLB, +Y up, sem Draco)
npx @gltf-transform/cli optimize model.glb model.min.glb \
  --texture-compress webp --texture-size 2048
```

Atenção: `webp`/`draco`/`meshopt` criam extensões obrigatórias que quebram o Scene
Viewer em aparelhos antigos. Se usar compressão, valide em Android real — ou
mantenha JPEG/PNG simples para máxima compatibilidade.

## 5. USDZ

Ver `docs/adding-3d-models.md` (seção 4). Regra: o USDZ precisa ter a **mesma escala
em metros** do GLB, senão o modelo muda de tamanho entre Android e iPhone.

## 6. Publicação

```
public/models/<id>/model.glb
public/models/<id>/model.usdz
```

```bash
npm run validate   # GLB, escala, hash do arquivo original, referências
npm run build
```

Checklist final:

- [ ] modelo abre em 3D no desktop (Chrome/Firefox/Safari)
- [ ] rotação e zoom funcionam no toque
- [ ] AR abre a câmera no Android e apoia na mesa
- [ ] Quick Look abre no iPhone
- [ ] tamanho percebido corresponde ao hambúrguer real
- [ ] nenhuma textura invertida ou material preto
- [ ] `fidelityNote` atualizada (sem aviso de "demonstrativo" quando não for)
