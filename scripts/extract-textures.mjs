import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2] || 'public/models/x-bacon/model.glb';
const outDir = process.argv[3] || 'tmp/textures';
const buf = fs.readFileSync(file);
const jsonLength = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));
const bin = buf.subarray(20 + jsonLength + 8);

fs.mkdirSync(outDir, { recursive: true });

const names = ['baseColor', 'metalRough', 'normal'];
(gltf.images || []).forEach((img, i) => {
  const view = gltf.bufferViews[img.bufferView];
  const data = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const ext = img.mimeType === 'image/png' ? 'png' : 'jpg';
  const name = path.join(outDir, `${i}-${names[i] || 'tex'}.${ext}`);
  fs.writeFileSync(name, data);
  console.log(name, Math.round(data.length / 1024) + ' KB');
});
