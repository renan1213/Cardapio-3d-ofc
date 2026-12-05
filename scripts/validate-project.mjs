/**
 * Validação offline do cardápio BRASA BURGER.
 * Uso: npm run validate
 *
 * Verifica dados do cardápio, imagens, integridade e escala do GLB,
 * inexistência de restos da antiga plataforma multi-restaurante e a
 * configuração de rotas do Vercel.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const pub = path.join(root, 'public');

let errors = 0;
let checks = 0;

const ok = (condition, message) => {
  checks++;
  if (!condition) {
    errors++;
    console.error('ERRO  ' + message);
  }
};
const warn = (message) => console.warn('AVISO ' + message);
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    ok(false, `JSON inválido: ${path.relative(root, file)} (${error.message})`);
    return null;
  }
};
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const publicPath = (url) => (url ? path.join(pub, url.replace(/^\//, '')) : '');

/* ------------------------------------------------------------------ dados */

const menuFile = path.join(root, 'src', 'data', 'menu.json');
const menu = readJson(menuFile);

ok(!!menu, 'src/data/menu.json precisa existir e ser JSON válido');

if (menu) {
  ok(typeof menu.brand?.name === 'string' && menu.brand.name.length > 1, 'brand.name ausente');
  ok(typeof menu.brand?.tagline === 'string', 'brand.tagline ausente');
  ok(Array.isArray(menu.categories) && menu.categories.length >= 2, 'menu.categories precisa ter ao menos 2 categorias');
  ok(Array.isArray(menu.items) && menu.items.length >= 6, 'menu.items precisa ter ao menos 6 itens');

  const catIds = new Set();
  for (const cat of menu.categories || []) {
    ok(!!cat.id && !!cat.label, 'categoria sem id/label');
    ok(!catIds.has(cat.id), `categoria duplicada: ${cat.id}`);
    catIds.add(cat.id);
  }

  const ids = new Set();
  let ready = 0;
  let pending = 0;

  for (const item of menu.items || []) {
    const label = item.id || item.name || '(sem id)';
    ok(!!item.id && /^[a-z0-9-]+$/.test(item.id), `${label}: id inválido (use a-z, 0-9 e hífen)`);
    ok(!ids.has(item.id), `id duplicado: ${label}`);
    ids.add(item.id);

    ok(typeof item.name === 'string' && item.name.length > 1, `${label}: nome ausente`);
    ok(typeof item.description === 'string' && item.description.length > 12, `${label}: descrição muito curta`);
    ok(catIds.has(item.category), `${label}: categoria "${item.category}" não existe em categories`);
    ok(Number.isFinite(item.price) && item.price > 0, `${label}: preço inválido`);
    ok(Array.isArray(item.ingredients) && item.ingredients.length > 0, `${label}: ingredientes ausentes`);

    // foto
    const photo = publicPath(item.photo);
    ok(!!item.photo && item.photo.startsWith('/media/'), `${label}: photo deve ficar em /media/`);
    ok(fs.existsSync(photo), `${label}: foto não existe (${item.photo})`);
    if (fs.existsSync(photo)) {
      const bytes = fs.statSync(photo).size;
      const header = fs.readFileSync(photo);
      ok(bytes > 8_000, `${label}: foto suspeita de estar vazia (${bytes} bytes)`);
      ok(header[0] === 0xff && header[1] === 0xd8, `${label}: foto não é JPEG (${header.subarray(0, 2).toString('hex')})`);
      if (bytes > 1_200_000) warn(`${label}: foto com ${Math.round(bytes / 1024)} KB — considere comprimir`);

      // par WebP (gerado por scripts/optimize-photos.mjs) — é o que o <picture> serve
      const webpFile = photo.replace(/\.jpe?g$/i, '.webp');
      ok(fs.existsSync(webpFile), `${label}: WebP da foto ausente (${path.basename(webpFile)}) — rode "npm run photos:webp"`);
      if (fs.existsSync(webpFile)) {
        const head = fs.readFileSync(webpFile).subarray(0, 12);
        ok(
          head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP',
          `${label}: ${path.basename(webpFile)} não é um WebP válido`
        );
        ok(
          fs.statSync(webpFile).size < bytes,
          `${label}: WebP ficou maior que o JPEG (${Math.round(fs.statSync(webpFile).size / 1024)} KB)`
        );
      }
    }

    // vídeo do prato (opcional)
    if (item.video) {
      const v = item.video;
      for (const key of ['poster', 'posterWebp', 'card', 'cardWebp', 'mp4', 'loop']) {
        ok(typeof v[key] === 'string' && v[key].startsWith('/media/'), `${label}: video.${key} deve apontar para /media/`);
        ok(!!v[key] && fs.existsSync(publicPath(v[key])), `${label}: video.${key} não existe (${v[key]})`);
      }
      if (v.mp4Hd) ok(fs.existsSync(publicPath(v.mp4Hd)), `${label}: video.mp4Hd não existe (${v.mp4Hd})`);
      ok(typeof v.note === 'string' && v.note.length > 20, `${label}: video.note precisa explicar que o vídeo é demonstrativo`);
    }

    // modelo 3D
    if (item.model3d) {
      const m = item.model3d;
      ok(['ready', 'pending'].includes(m.status), `${label}: model3d.status deve ser "ready" ou "pending"`);
      ok(!!m.glb, `${label}: model3d.glb ausente`);
      ok(m.glb === `/models/${item.id}/model.glb`, `${label}: model3d.glb deve ser /models/${item.id}/model.glb`);

      if (m.status === 'ready') {
        ready++;
        ok(fs.existsSync(publicPath(m.glb)), `${label}: status ready mas GLB não existe (${m.glb})`);
        if (fs.existsSync(publicPath(m.glb))) checkGlb(publicPath(m.glb), label, m);
        if (m.demo) ok(typeof m.fidelityNote === 'string' && m.fidelityNote.length > 20, `${label}: modelo demo precisa de fidelityNote explicando que é demonstrativo`);
        if (m.usdz) ok(fs.existsSync(publicPath(m.usdz)), `${label}: USDZ declarado mas não existe (${m.usdz})`);
      } else {
        pending++;
        ok(!fs.existsSync(publicPath(m.glb)), `${label}: existe arquivo GLB mas status é "pending"`);
      }
    }
  }

  ok(ready >= 1, 'deve existir ao menos um item com modelo 3D pronto (X-Bacon)');
  ok(ready + pending === (menu.items || []).filter((i) => i.model3d).length, 'contagem de modelos inconsistente');

  console.log(`Cardápio: ${menu.items.length} itens | ${menu.categories.length} categorias | ${ready} modelo(s) 3D pronto(s) | ${pending} em preparação`);
}

/* -------------------------------------------------------------------- GLB */

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

function nodeMatrix(node = {}) {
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
}

/** Caixa delimitadora em metros, já com as transformações dos nós aplicadas. */
function worldBoundingBox(gltf) {
  const nodes = gltf.nodes || [];
  const scene = gltf.scenes?.[gltf.scene ?? 0] || gltf.scenes?.[0];
  const roots = scene?.nodes || nodes.map((_, index) => index);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  const visit = (index, parent, depth = 0) => {
    if (depth > 32) return;
    const node = nodes[index];
    if (!node) return;
    const world = multiply(parent, nodeMatrix(node));

    if (node.mesh !== undefined) {
      for (const primitive of gltf.meshes?.[node.mesh]?.primitives || []) {
        const accessor = gltf.accessors?.[primitive.attributes?.POSITION];
        if (!accessor?.min || !accessor?.max) continue;
        for (let corner = 0; corner < 8; corner++) {
          const point = [
            corner & 1 ? accessor.max[0] : accessor.min[0],
            corner & 2 ? accessor.max[1] : accessor.min[1],
            corner & 4 ? accessor.max[2] : accessor.min[2],
            1,
          ];
          for (let row = 0; row < 3; row++) {
            const value =
              world[row] * point[0] + world[4 + row] * point[1] + world[8 + row] * point[2] + world[12 + row] * point[3];
            min[row] = Math.min(min[row], value);
            max[row] = Math.max(max[row], value);
          }
        }
      }
    }

    for (const child of node.children || []) visit(child, world, depth + 1);
  };

  for (const root of roots) visit(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  if (!Number.isFinite(min[0])) return null;
  return { min, max, size: max.map((value, i) => +(value - min[i]).toFixed(4)) };
}

function checkGlb(file, label, model3d = {}) {
  const buffer = fs.readFileSync(file);
  ok(buffer.length > 20, `${label}: arquivo GLB vazio`);
  ok(buffer.toString('ascii', 0, 4) === 'glTF', `${label}: cabeçalho glTF ausente`);
  ok(buffer.readUInt32LE(4) === 2, `${label}: versão glTF diferente de 2`);
  ok(buffer.readUInt32LE(8) === buffer.length, `${label}: tamanho do cabeçalho difere do arquivo`);

  const jsonLength = buffer.readUInt32LE(12);
  let gltf;
  try {
    gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
  } catch (error) {
    ok(false, `${label}: chunk JSON inválido (${error.message})`);
    return;
  }

  ok(!gltf.extensionsRequired, `${label}: usa extensões obrigatórias (${gltf.extensionsRequired}) — pode falhar em Scene Viewer/Quick Look`);
  ok((gltf.buffers || []).every((b) => !b.uri), `${label}: buffer externo (GLB precisa ser autocontido)`);
  ok((gltf.images || []).every((img) => img.bufferView !== undefined), `${label}: imagem externa no GLB`);

  const positions = gltf.meshes?.[0]?.primitives?.[0]?.attributes?.POSITION;
  ok(positions !== undefined, `${label}: mesh sem POSITION`);

  const box = worldBoundingBox(gltf);
  if (box) {
    const cm = box.size.map((value) => Math.round(value * 100));
    console.log(
      `GLB ${label}: ${gltf.meshes?.length || 0} mesh(es), ${gltf.images?.length || 0} textura(s), caixa real ${cm.join(' × ')} cm`
    );
    ok(box.size.every((value) => value > 0.02 && value < 1.5), `${label}: tamanho real fora do esperado (${cm.join('×')} cm) — o modelo está em metros?`);

    if (model3d.realSizeCm?.width) {
      const declared = model3d.realSizeCm;
      const delta = Math.abs(declared.width - box.size[0] * 100) / (box.size[0] * 100);
      ok(delta < 0.3, `${label}: realSizeCm.width (${declared.width} cm) não confere com o GLB (${(box.size[0] * 100).toFixed(1)} cm)`);
    }
  } else {
    ok(false, `${label}: não foi possível calcular a caixa delimitadora`);
  }

  const original = path.join(root, 'source-models', 'x-bacon', 'hamburger-530.original.glb');
  if (label.toLowerCase().includes('x-bacon') && fs.existsSync(original)) {
    const origBuf = fs.readFileSync(original);
    const origJsonLength = origBuf.readUInt32LE(12);
    const origJson = JSON.parse(origBuf.toString('utf8', 20, 20 + origJsonLength));
    // O publicado é derivado do original (npm run enhance: malha subdividida,
    // cor corrigida, texturas JPEG). O original continua intacto em source-models.
    const ORIGINAL_SHA1 = 'ed47687458922314a7aaf98b768a0072d6dc151b';
    const origSha = crypto.createHash('sha1').update(origBuf).digest('hex');
    ok(origSha === ORIGINAL_SHA1, `${label}: o arquivo original em source-models foi alterado`);
    ok(gltf.meshes?.length === origJson.meshes?.length, `${label}: número de meshes mudou em relação ao original`);
    ok(gltf.images?.length === origJson.images?.length, `${label}: número de texturas mudou em relação ao original`);
    ok(gltf.materials?.length === origJson.materials?.length, `${label}: número de materiais mudou em relação ao original`);

    const origBox = worldBoundingBox(origJson);
    if (box && origBox) {
      // A subdivisão arredonda as bordas e encolhe a caixa em poucos milímetros.
      const sameSize = box.size.every((v, i) => Math.abs(v - origBox.size[i]) / origBox.size[i] < 0.03);
      ok(sameSize, `${label}: tamanho real mudou mais de 3% em relação ao original`);
      console.log(
        `GLB ${label}: original intacto, escala real preservada (±3%) · apoio Y ${(box.min[1] * 100).toFixed(1)} cm (original ${(origBox.min[1] * 100).toFixed(1)} cm)`
      );
    }
  }

  // A base precisa estar em Y = 0: Scene Viewer e Quick Look apoiam o modelo na
  // mesa pela origem, então qualquer desvio faz o hambúrguer afundar ou flutuar.
  if (box) {
    ok(
      Math.abs(box.min[1]) < 0.002,
      `${label}: base do modelo em ${(box.min[1] * 100).toFixed(1)} cm (deveria ser 0) — na AR ele afunda/flutua na mesa`
    );
  }
}

/* -------------------------------------------------------------------- vídeo */

const videoItem = (menu?.items || []).find((item) => item.video);
if (videoItem) {
  const v = videoItem.video;

  const mp4 = publicPath(v.mp4);
  if (fs.existsSync(mp4)) {
    const head = fs.readFileSync(mp4).subarray(0, 12);
    ok(head.toString('ascii', 4, 8) === 'ftyp', 'vídeo 720p não é MP4 válido (caixa ftyp ausente)');
    const mb = fs.statSync(mp4).size / 1048576;
    ok(mb > 0.15 && mb < 4, `vídeo 720p com tamanho inesperado (${mb.toFixed(2)} MB)`);
    console.log(`Vídeo do prato: 720p ${mb.toFixed(2)} MB`);
  }

  const hd = publicPath(v.mp4Hd);
  if (fs.existsSync(hd)) {
    const mb = fs.statSync(hd).size / 1048576;
    ok(mb > 0.15 && mb < 8, `vídeo 1080p com tamanho inesperado (${mb.toFixed(2)} MB)`);
    console.log(`Vídeo do prato: 1080p ${mb.toFixed(2)} MB`);
  }

  const loop = publicPath(v.loop);
  if (fs.existsSync(loop)) {
    const kb = fs.statSync(loop).size / 1024;
    ok(kb < 1_200, `loop do hero pesado demais (${Math.round(kb)} KB) — precisa ficar abaixo de 1,2 MB`);
    console.log(`Vídeo do hero: loop de ${Math.round(kb)} KB`);
  }

  for (const [key, magic] of [
    ['posterWebp', 'RIFF'],
    ['cardWebp', 'RIFF'],
  ]) {
    const file = publicPath(v[key]);
    if (!fs.existsSync(file)) continue;
    const head = fs.readFileSync(file).subarray(0, 12);
    ok(head.toString('ascii', 0, 4) === magic && head.toString('ascii', 8, 12) === 'WEBP', `video.${key} não é WebP válido`);
    ok(fs.statSync(file).size < 400_000, `video.${key} grande demais para pôster (${Math.round(fs.statSync(file).size / 1024)} KB)`);
  }

  for (const key of ['poster', 'card']) {
    const file = publicPath(v[key]);
    if (!fs.existsSync(file)) continue;
    const head = fs.readFileSync(file).subarray(0, 2);
    ok(head[0] === 0xff && head[1] === 0xd8, `video.${key} não é JPEG válido`);
  }

  // orçamento: ninguém deveria baixar o vídeo 4K original dentro do cardápio
  const mediaBudget = 12 * 1024 * 1024;
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return [fs.statSync(full).size];
    });
  const mediaBytes = walk(path.join(pub, 'media')).reduce((sum, size) => sum + size, 0);
  ok(mediaBytes < mediaBudget, `public/media passou de 12 MB (${(mediaBytes / 1048576).toFixed(1)} MB)`);
  console.log(`Mídia total: ${(mediaBytes / 1048576).toFixed(1)} MB (JPEG + WebP + vídeo)`);

  // manifesto gerado por scripts/encode-dish-video.mjs
  const manifestFile = path.join(pub, 'media', 'x-bacon', 'video-manifest.json');
  ok(fs.existsSync(manifestFile), 'public/media/x-bacon/video-manifest.json ausente (rode npm run video)');
  if (fs.existsSync(manifestFile)) {
    const manifest = readJson(manifestFile);
    ok(manifest && manifest.files && Object.keys(manifest.files).length >= 5, 'manifesto do vídeo incompleto');
  }
}

/* ------------------------------------------------------- restos do passado */

const forbiddenDirs = ['public/restaurants', 'public/qr.html', 'dist/restaurants'];
for (const dir of forbiddenDirs) {
  ok(!fs.existsSync(path.join(root, dir)), `estrutura antiga ainda presente: ${dir}`);
}

const forbiddenText = ['/r/bellagio', '/r/nonna-rosa', 'nonna-rosa', 'bellagio', 'qr.html', 'QR Operador'];
const filesToScan = ['index.html', 'src/main.js', 'src/style.css', 'src/data/menu.json', 'README.md'];
for (const rel of filesToScan) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8').toLowerCase();
  for (const term of forbiddenText) {
    ok(!text.includes(term.toLowerCase()), `${rel}: ainda contém referência antiga "${term}"`);
  }
}

const vercelText = fs.existsSync(path.join(root, 'vercel.json'))
  ? fs.readFileSync(path.join(root, 'vercel.json'), 'utf8').toLowerCase()
  : '';
for (const term of ['bellagio', 'nonna', 'restaurants']) {
  ok(!vercelText.includes(term), `vercel.json: ainda aponta para "${term}"`);
}

const mainJs = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
const arJs = fs.readFileSync(path.join(root, 'src', 'lib', 'ar-viewer.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
ok(mainJs.includes("from './lib/ar-viewer.js'"), 'main.js: módulo de realidade aumentada não encontrado');
const androidArJs = fs.readFileSync(path.join(root, 'src', 'lib', 'android-ar.js'), 'utf8');
ok(mainJs.includes('data-open-ar='), 'main.js: botão de realidade aumentada ausente');
ok(!mainJs.includes('data-open-manual') && !mainJs.includes('initManualCamera'), 'main.js: modo manual não deve aparecer');
const androidSceneJs = fs.readFileSync(path.join(root, 'src', 'lib', 'android-ar-scene.js'), 'utf8');
ok(!androidArJs.includes('activateAR') && !androidArJs.includes("'ar-modes'") && !androidArJs.includes('immersive-ar'), 'android-ar.js: Android não deve abrir sessão WebXR');
ok(androidArJs.includes('getUserMedia') && androidArJs.includes("facingMode: { ideal: 'environment' }") && androidArJs.includes('video.srcObject = stream'), 'android-ar.js: câmera traseira real (getUserMedia + srcObject) ausente');
ok(androidSceneJs.includes('new GLTFLoader().load(glbUrl') && androidSceneJs.includes('alpha: true'), 'android-ar-scene.js: cena Three.js transparente com o GLB do produto ausente');
for (const forbidden of ['scene-viewer', 'com.google.ar.core', 'ar_preferred', 'googlequicksearchbox', 'model-viewer', 'auto-rotate', 'autoRotate', 'showAndroidViewer', 'window.open']) {
  ok(!androidArJs.includes(forbidden) && !androidSceneJs.includes(forbidden), `fluxo Android: "${forbidden}" não pode aparecer`);
}
ok(!arJs.includes('android-ar.js') && !arJs.includes('showAndroidViewer') && arJs.includes('if (!isIOS() && isAndroid()) return;'), 'ar-viewer.js: Android não pode abrir o modal 3D');
ok(mainJs.includes('androidArLink(item)') && mainJs.includes('openAndroidAr('), 'main.js: botão RA direto no card Android ausente');
ok(fs.existsSync(path.join(root, 'src', 'lib', 'vlibras.js')) && mainJs.includes('initVLibras()'), 'main.js: VLibras não inicializado');
ok(arJs.includes("import('@google/model-viewer')"), 'ar-viewer.js: integração do model-viewer não encontrada');
ok(/ar-modes',\s*'quick-look'/.test(arJs), 'ar-viewer.js: Quick Look não configurado para iOS');
ok(/ar-placement',\s*'floor'/.test(arJs), 'ar-viewer.js: posicionamento sobre superfície não configurado');
ok(arJs.includes('activateAR()'), 'ar-viewer.js: não aciona activateAR()');
ok(arJs.includes('browser_fallback_url'), 'ar-viewer.js: retorno para aparelhos sem suporte ausente');
ok(css.includes('prefers-reduced-motion'), 'style.css: respeitar prefers-reduced-motion');

const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
ok(indexHtml.includes('BRASA'), 'index.html: título/identidade da hamburgueria ausente');
ok(indexHtml.includes('/src/main.js'), 'index.html: script da aplicação ausente');
  ok(!indexHtml.includes('href="/media/hero/hero-burger.webp"'), 'index.html: preload da foto removida ainda presente');
ok(!/plataforma|lista de restaurantes|seleção de restaurantes/i.test(indexHtml), 'index.html: ainda descreve a plataforma antiga');

/* ----------------------------------------------------------------- vercel */

const vercel = readJson(path.join(root, 'vercel.json'));
if (vercel) {
  const redirects = (vercel.redirects || []).map((r) => r.source);
  ok(redirects.includes('/r/:slug'), 'vercel.json: redirect de /r/:slug ausente (QR antigo precisa cair no cardápio)');
  ok(redirects.includes('/qr'), 'vercel.json: redirect de /qr ausente');
  ok((vercel.rewrites || []).length === 0, 'vercel.json: rewrites de SPA antigos ainda presentes');
  ok(vercel.outputDirectory === 'dist', 'vercel.json: outputDirectory deve ser dist');
}

/* ----------------------------------------------------------------- pacote */

const pkg = readJson(path.join(root, 'package.json'));
if (pkg) {
  ok(pkg.scripts?.validate === 'node scripts/validate-project.mjs', 'package.json: script validate incorreto');
  ok(pkg.scripts?.build === 'vite build', 'package.json: script build incorreto');
  ok(!!pkg.dependencies?.['@google/model-viewer'], 'package.json: @google/model-viewer deve ser dependência');
  ok(!!pkg.dependencies?.qrcode, 'package.json: qrcode deve ser dependência (QR em tempo de execução)');
  ok(!!pkg.scripts?.['photos:webp'], 'package.json: script photos:webp ausente (WebP das fotos)');
  ok(!!pkg.scripts?.video, 'package.json: script video ausente (encodar o vídeo do prato)');
}

console.log(errors ? `\nFALHOU: ${errors} problema(s) em ${checks} verificações` : `\nOK: ${checks} verificações sem problemas`);
process.exit(errors ? 1 : 0);
