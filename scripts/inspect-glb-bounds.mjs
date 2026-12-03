/**
 * Mostra a caixa do GLB em metros já com as transformações dos nós, incluindo
 * o ponto de apoio (min Y). Em AR o objeto é apoiado pela ORIGEM do modelo:
 * se a origem não estiver na base, ele afunda ou flutua na mesa.
 *
 * Uso: node scripts/inspect-glb-bounds.mjs [arquivo.glb]
 */
import fs from 'node:fs';

const file = process.argv[2] || 'public/models/x-bacon/model.glb';
const buf = fs.readFileSync(file);
const jsonLength = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));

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

const cm = (v) => +(v * 100).toFixed(2);
console.log(`arquivo: ${file}`);
console.log(`nós: ${nodes.length} · cena com ${roots.length} raiz(es)`);
console.log(`min (m): ${min.map((v) => v.toFixed(4)).join(', ')}`);
console.log(`max (m): ${max.map((v) => v.toFixed(4)).join(', ')}`);
console.log(`tamanho (cm): ${max.map((v, i) => cm(v - min[i])).join(' × ')}`);
console.log(`base/apoio em Y (cm): ${cm(min[1])}  ${Math.abs(min[1]) < 0.005 ? '(apoiada — ok)' : '(<-- NÃO está na base: vai afundar/flutuar na AR)'}`);
console.log(`centro em X/Z (cm): ${cm((min[0] + max[0]) / 2)}, ${cm((min[2] + max[2]) / 2)}`);
console.log(`nós com transformação:`);
for (const [i, n] of nodes.entries()) {
  if (n.translation || n.rotation || n.scale || n.matrix) {
    console.log(`  #${i} ${n.name || ''} t=${JSON.stringify(n.translation || null)} r=${JSON.stringify(n.rotation || null)} s=${JSON.stringify(n.scale || null)}`);
  }
}
