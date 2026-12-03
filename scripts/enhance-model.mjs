/**
 * Melhora a qualidade do GLB do X-Bacon sem tocar no arquivo original.
 *
 * Entrada:  source-models/x-bacon/hamburger-530.original.glb (somente leitura)
 * Saída:    public/models/x-bacon/model.glb
 *
 * O que é feito:
 * 1. Subdivisão de Loop (suavização real da malha): o original tem só 2.256
 *    triângulos — pão, carne e queijo ficam facetados na silhueta. Cada nível
 *    multiplica os triângulos por 4 e arredonda as bordas.
 * 2. UVs são interpolados (não suavizados): as texturas fotográficas continuam
 *    exatamente no lugar, sem rasgos nas costuras.
 * 3. Normais e tangentes são interpolados e renormalizados: o normal map
 *    original continua coerente com a superfície.
 * 4. Atributos não usados pelo material (TEXCOORD_1/2) são removidos.
 * 5. metallicFactor = 0: comida não é metal. Vale também para Scene Viewer e
 *    Quick Look, que não recebem os ajustes feitos em runtime no navegador.
 * 6. Base apoiada em Y = 0 e centrada em X/Z (exigência do Scene Viewer e do
 *    Quick Look para o objeto ficar apoiado na mesa, sem afundar ou flutuar).
 * 7. Escala real preservada (metros): tamanho final é conferido.
 * 8. Cor do base color corrigida e texturas em JPEG de alta qualidade (ver abaixo).
 *
 * Requer ffmpeg no PATH. Uso: npm run enhance  (ou node scripts/enhance-model.mjs [níveis=2])
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { weld, getBounds } from '@gltf-transform/functions';
import * as THREE from 'three';
import { LoopSubdivision } from 'three-subdivide';

const INPUT = 'source-models/x-bacon/hamburger-530.original.glb';
const OUTPUT = 'public/models/x-bacon/model.glb';
const LEVELS = Number(process.argv[2] || 2);

const sha = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
const originalHash = sha(INPUT);

const io = new NodeIO();
const doc = await io.read(INPUT);
const root = doc.getRoot();
const scene = root.getDefaultScene() || root.listScenes()[0];

const before = getBounds(scene);
const sizeBefore = before.max.map((v, i) => v - before.min[i]);

let trianglesBefore = 0;
let trianglesAfter = 0;

for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const geometry = new THREE.BufferGeometry();
    for (const semantic of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
      const accessor = prim.getAttribute(semantic);
      if (!accessor) continue;
      const name = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv' }[semantic];
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(accessor.getArray()), accessor.getElementSize()));
    }
    // three-subdivide só interpola até 3 componentes: a tangente (VEC4) vai
    // separada em direção (xyz) e sinal da bitangente (w).
    const tangentAccessor = prim.getAttribute('TANGENT');
    if (tangentAccessor) {
      const src = tangentAccessor.getArray();
      const count = tangentAccessor.getCount();
      const dir = new Float32Array(count * 3);
      const sign = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        dir.set([src[i * 4], src[i * 4 + 1], src[i * 4 + 2]], i * 3);
        sign[i * 3] = src[i * 4 + 3];
      }
      geometry.setAttribute('tangentDir', new THREE.BufferAttribute(dir, 3));
      geometry.setAttribute('tangentSign', new THREE.BufferAttribute(sign, 3));
    }
    const indices = prim.getIndices();
    if (indices) geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices.getArray()), 1));
    trianglesBefore += (indices ? indices.getCount() : prim.getAttribute('POSITION').getCount()) / 3;

    const smooth = LoopSubdivision.modify(geometry, LEVELS, {
      split: true,
      uvSmooth: false,
      preserveEdges: false,
      flatOnly: false,
    });

    const normal = smooth.getAttribute('normal');
    const tangentDir = smooth.getAttribute('tangentDir');
    const tangentSign = smooth.getAttribute('tangentSign');
    const tangent = tangentDir ? new THREE.BufferAttribute(new Float32Array(normal.count * 4), 4) : null;
    const n = new THREE.Vector3();
    const t = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
      if (tangent) {
        t.fromBufferAttribute(tangentDir, i);
        t.addScaledVector(n, -n.dot(t));
        if (t.lengthSq() < 1e-12) {
          t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0);
          t.addScaledVector(n, -n.dot(t));
        }
        t.normalize();
        tangent.setXYZW(i, t.x, t.y, t.z, tangentSign.getX(i) < 0 ? -1 : 1);
      }
    }

    const set = (semantic, attr) => {
      if (!attr) return;
      const type = { 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' }[attr.itemSize];
      const old = prim.getAttribute(semantic);
      const acc = doc
        .createAccessor()
        .setType(type)
        .setArray(new Float32Array(attr.array))
        .setBuffer(root.listBuffers()[0]);
      prim.setAttribute(semantic, acc);
      if (old && old.listParents().length <= 1) old.dispose();
    };
    set('POSITION', smooth.getAttribute('position'));
    set('NORMAL', normal);
    set('TANGENT', tangent);
    set('TEXCOORD_0', smooth.getAttribute('uv'));
    for (const unused of ['TEXCOORD_1', 'TEXCOORD_2']) {
      const acc = prim.getAttribute(unused);
      if (acc) {
        prim.setAttribute(unused, null);
        if (acc.listParents().length <= 1) acc.dispose();
      }
    }
    if (indices) {
      prim.setIndices(null);
      if (indices.listParents().length <= 1) indices.dispose();
    }
    trianglesAfter += smooth.getAttribute('position').count / 3;
  }
}

/**
 * Texturas: o base color original sai lavado (pão rosado, carne crua) com o HDR
 * de estúdio. Um ajuste moderado de contraste, saturação e gama mantém as
 * cores naturais do pão e da carne sem exagerar na saturação. Tudo é recodificado em JPEG de alta
 * qualidade (q=2), o que corta o arquivo pela metade para o celular baixar
 * mais rápido. O normal map é suavizado (escala 0,7) para tirar o aspecto
 * "enrugado" exagerado que o asset de jogo tinha.
 */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xbacon-'));
const encodeJpeg = (texture, filter) => {
  const src = path.join(tmp, `${texture.getName() || 'tex'}-${Math.random().toString(36).slice(2)}.png`);
  const dst = src.replace(/\.png$/, '.jpg');
  fs.writeFileSync(src, texture.getImage());
  const args = ['-y', '-loglevel', 'error', '-i', src];
  if (filter) args.push('-vf', filter);
  args.push('-q:v', '2', dst);
  execFileSync('ffmpeg', args);
  texture.setImage(fs.readFileSync(dst)).setMimeType('image/jpeg').setURI('');
};

for (const material of root.listMaterials()) {
  material.setMetallicFactor(0);
  material.setNormalScale(0.7);
  const baseColor = material.getBaseColorTexture();
  if (baseColor) encodeJpeg(baseColor, 'eq=contrast=1.07:saturation=1.08:gamma=0.92');
}
for (const texture of root.listTextures()) {
  if (texture.getMimeType() === 'image/png') encodeJpeg(texture);
}
fs.rmSync(tmp, { recursive: true, force: true });

await doc.transform(weld());

// Apoia a base em Y = 0 e centraliza em X/Z, no nó raiz da cena.
const after = getBounds(scene);
const [rootNode] = scene.listChildren();
const [tx, ty, tz] = rootNode.getTranslation();
rootNode.setTranslation([
  tx - (after.min[0] + after.max[0]) / 2,
  ty - after.min[1],
  tz - (after.min[2] + after.max[2]) / 2,
]);

const final = getBounds(scene);
const sizeAfter = final.max.map((v, i) => v - final.min[i]);

root.getAsset().generator = 'brasa-burger enhance-model (Loop subdivision) via glTF-Transform';
await io.write(OUTPUT, doc);

if (sha(INPUT) !== originalHash) throw new Error('O arquivo original foi alterado — abortando.');

const cm = (s) => s.map((v) => (v * 100).toFixed(1)).join(' × ');
console.log(`níveis de subdivisão  ${LEVELS}`);
console.log(`triângulos            ${trianglesBefore} → ${trianglesAfter}`);
console.log(`tamanho real (cm)     ${cm(sizeBefore)} → ${cm(sizeAfter)}`);
console.log(`base Y (cm)           ${(final.min[1] * 100).toFixed(2)}`);
console.log(`arquivo               ${OUTPUT} ${(fs.statSync(OUTPUT).size / 1048576).toFixed(2)} MB`);
console.log(`original intacto      ${originalHash}`);
