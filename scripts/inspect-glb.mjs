import fs from 'node:fs';

const file = process.argv[2] || 'public/models/x-bacon/model.glb';
const buf = fs.readFileSync(file);
const jsonLength = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));
const binStart = 20 + jsonLength + 8;
const bin = buf.subarray(binStart);

function imageInfo(image) {
  const view = gltf.bufferViews[image.bufferView];
  const data = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  if (image.mimeType === 'image/png') {
    // IHDR começa no byte 16
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    const bitDepth = data[24];
    const colorType = data[25];
    return { w: width, h: height, bitDepth, colorType, kb: Math.round(view.byteLength / 1024) };
  }
  if (image.mimeType === 'image/jpeg') {
    let i = 2;
    while (i < data.length) {
      if (data[i] !== 0xff) { i++; continue; }
      const marker = data[i + 1];
      const size = data.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { w: data.readUInt16BE(i + 7), h: data.readUInt16BE(i + 5), kb: Math.round(view.byteLength / 1024) };
      }
      i += 2 + size;
    }
  }
  return { kb: Math.round(view.byteLength / 1024) };
}

const prims = gltf.meshes.flatMap((m) => m.primitives);
const attrs = new Set(prims.flatMap((p) => Object.keys(p.attributes)));
let tris = 0;
let verts = 0;
for (const p of prims) {
  const pos = gltf.accessors[p.attributes.POSITION];
  verts += pos.count;
  if (p.indices !== undefined) tris += gltf.accessors[p.indices].count / 3;
  else tris += pos.count / 3;
}

console.log('arquivo      ', file, (buf.length / 1048576).toFixed(2) + ' MB');
console.log('gerador      ', gltf.asset?.generator, '| versão glTF', gltf.asset?.version);
console.log('meshes       ', gltf.meshes.length, '| primitives', prims.length, '| nós', gltf.nodes.length);
console.log('vértices     ', verts, '| triângulos', Math.round(tris));
console.log('atributos    ', [...attrs].join(', '));
console.log('extensões    ', JSON.stringify(gltf.extensionsUsed || []), 'required:', JSON.stringify(gltf.extensionsRequired || []));
console.log('materiais    ', gltf.materials?.length);
for (const [i, m] of (gltf.materials || []).entries()) {
  const p = m.pbrMetallicRoughness || {};
  const idx = (t) => (t ? gltf.textures[t.index]?.source : undefined);
  console.log(`  #${i} ${m.name || ''} | baseColor tex=${idx(p.baseColorTexture)} factor=${JSON.stringify(p.baseColorFactor)} | metallic=${p.metallicFactor} roughness=${p.roughnessFactor} (tex=${idx(p.metallicRoughnessTexture)}) | normal=${idx(m.normalTexture)} occlusion=${idx(m.occlusionTexture)} emissive=${idx(m.emissiveTexture)} | doubleSided=${m.doubleSided} alphaMode=${m.alphaMode || 'OPAQUE'}`);
}
console.log('texturas     ', gltf.textures?.length, '| imagens', gltf.images?.length);
for (const [i, img] of (gltf.images || []).entries()) {
  const info = imageInfo(img);
  const usage = [];
  for (const [mi, m] of (gltf.materials || []).entries()) {
    const p = m.pbrMetallicRoughness || {};
    const src = (t) => (t ? gltf.textures[t.index]?.source : undefined);
    if (src(p.baseColorTexture) === i) usage.push(`mat${mi}.baseColor`);
    if (src(p.metallicRoughnessTexture) === i) usage.push(`mat${mi}.metalRough`);
    if (src(m.normalTexture) === i) usage.push(`mat${mi}.normal`);
    if (src(m.occlusionTexture) === i) usage.push(`mat${mi}.occlusion`);
    if (src(m.emissiveTexture) === i) usage.push(`mat${mi}.emissive`);
  }
  console.log(`  #${i} ${img.mimeType} ${info.w}x${info.h} ${info.kb} KB -> ${usage.join(', ') || 'sem uso'}`);
}
const box = gltf.accessors[prims[0].attributes.POSITION];
console.log('bbox local   ', box.min, box.max);
