/**
 * Apoia o modelo no chão: move a base do GLB para Y = 0.
 *
 * Por que: em AR (Scene Viewer, Quick Look e WebXR) o objeto é apoiado na
 * superfície pela ORIGEM do modelo. O GLB original tem a origem no centro da
 * geometria (base em Y = -4,7 cm), então metade do hambúrguer ficava enterrada
 * na mesa. O Scene Viewer exige explicitamente "base em Y=0 e centrado no eixo".
 *
 * O que NÃO muda: vértices, índices, normais, UVs e texturas. Apenas o nó raiz
 * recebe uma translação em Y — o chunk BIN continua byte a byte idêntico ao
 * original (o npm run validate confere isso).
 *
 * Uso:
 *   node scripts/ground-model.mjs <entrada.glb> <saida.glb>
 */
import fs from 'node:fs';
import path from 'node:path';

const input = process.argv[2] || 'source-models/x-bacon/hamburger-530.original.glb';
const output = process.argv[3] || 'public/models/x-bacon/model.glb';

const readGlb = (file) => {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${file}: não é GLB`);
  const total = buf.readUInt32LE(8);
  const jsonLength = buf.readUInt32LE(12);
  const jsonType = buf.toString('ascii', 16, 20);
  if (jsonType !== 'JSON') throw new Error(`${file}: primeiro chunk não é JSON`);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));
  const binStart = 20 + jsonLength;
  const binLength = buf.readUInt32LE(binStart);
  const binType = buf.toString('ascii', binStart + 4, binStart + 8);
  const bin = buf.subarray(binStart + 8, binStart + 8 + binLength);
  return { json, bin, binType, total };
};

const multiply = (a, b) => {
  const out = new Array(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
};

const nodeMatrix = (node = {}) => {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
};

const bounds = (gltf) => {
  const nodes = gltf.nodes || [];
  const scene = gltf.scenes?.[gltf.scene ?? 0] || gltf.scenes?.[0];
  const roots = scene?.nodes || nodes.map((_, i) => i);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  const visit = (index, parent, depth = 0) => {
    if (depth > 32) return;
    const node = nodes[index];
    if (!node) return;
    const world = multiply(parent, nodeMatrix(node));
    if (node.mesh !== undefined) {
      for (const primitive of gltf.meshes?.[node.mesh]?.primitives || []) {
        const acc = gltf.accessors?.[primitive.attributes?.POSITION];
        if (!acc?.min || !acc?.max) continue;
        for (let corner = 0; corner < 8; corner++) {
          const p = [
            corner & 1 ? acc.max[0] : acc.min[0],
            corner & 2 ? acc.max[1] : acc.min[1],
            corner & 4 ? acc.max[2] : acc.min[2],
            1,
          ];
          for (let row = 0; row < 3; row++) {
            const v = world[row] * p[0] + world[4 + row] * p[1] + world[8 + row] * p[2] + world[12 + row] * p[3];
            min[row] = Math.min(min[row], v);
            max[row] = Math.max(max[row], v);
          }
        }
      }
    }
    for (const child of node.children || []) visit(child, world, depth + 1);
  };

  for (const root of roots) visit(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return { min, max, roots };
};

const writeGlb = (json, bin, binType) => {
  let jsonText = JSON.stringify(json);
  while (jsonText.length % 4 !== 0) jsonText += ' ';
  const jsonBuf = Buffer.from(jsonText, 'utf8');
  const binPad = (4 - (bin.length % 4)) % 4;
  const binBuf = Buffer.concat([bin, Buffer.alloc(binPad)]);

  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.write(binType || 'BIN\0', 4, 'ascii');

  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
};

const { json, bin, binType } = readGlb(input);
const before = bounds(json);
const lift = -before.min[1];

if (!Number.isFinite(lift)) {
  console.error('não foi possível calcular a caixa do modelo');
  process.exit(1);
}
if (Math.abs(lift) < 0.0005) {
  console.log(`já está apoiado (base em ${(before.min[1] * 100).toFixed(2)} cm) — nada a fazer`);
  process.exit(0);
}

const rootIndex = before.roots[0];
const root = json.nodes[rootIndex];
if (!root) throw new Error(`nó raiz ${rootIndex} não encontrado`);

if (Array.isArray(root.matrix)) {
  // matriz explícita: desloca a translação (coluna 4) em vez de somar um nó
  root.matrix[13] += lift;
} else {
  const [tx, ty, tz] = root.translation || [0, 0, 0];
  root.translation = [+tx.toFixed(6), +(ty + lift).toFixed(6), +tz.toFixed(6)];
}

const after = bounds(json);
const out = writeGlb(json, bin, binType);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, out);

const cm = (v) => (v * 100).toFixed(2);
console.log(`entrada: ${input}`);
console.log(`  base antes: ${cm(before.min[1])} cm · altura ${cm(before.max[1] - before.min[1])} cm`);
console.log(`  deslocamento aplicado no nó #${rootIndex}: +${cm(lift)} cm em Y`);
console.log(`  base depois: ${cm(after.min[1])} cm · topo ${cm(after.max[1])} cm`);
console.log(`saída: ${output} (${(out.length / 1048576).toFixed(2)} MB)`);
console.log(`  BIN preservado: ${Buffer.compare(bin, readGlb(output).bin.subarray(0, bin.length)) === 0 ? 'sim' : 'NÃO'}`);
