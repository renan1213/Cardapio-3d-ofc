/**
 * Smoke test do pacote final (sem dependências externas).
 * Uso: npm test   (ou: node tests/smoke.mjs, depois de npm run build)
 *
 * Sobe um servidor estático apontando para dist/ e verifica se a entrega abre,
 * se os assets essenciais existem e se o bundle carrega os dados do cardápio.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { hasModel, sceneViewerIntent } from '../src/lib/ar-viewer.js';
import crypto from 'node:crypto';
import { ANDROID_AR_ERROR, androidArButtonHtml, isInAppBrowser } from '../src/lib/android-ar.js';
import { normalize } from '../src/lib/dom.js';

const dist = path.resolve('dist');
if (!fs.existsSync(dist)) {
  console.error('dist/ não encontrado. Rode "npm run build" antes.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(dist, url === '/' ? 'index.html' : url);

  if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('not found');
  }

  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

await new Promise((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
const check = (name, condition, detail = '') => {
  if (!condition) failures++;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

const get = async (url) => {
  const res = await fetch(base + url);
  return { status: res.status, type: res.headers.get('content-type') || '', body: await res.arrayBuffer() };
};

// 1. raiz abre direto no cardápio
const home = await get('/');
const html = Buffer.from(home.body).toString('utf8');
check('GET / responde 200', home.status === 200);
check('HTML é a página do cardápio', html.includes('BRASA') && html.includes('Cardápio'), html.slice(0, 60));
check('HTML carrega a aplicação', /src="\/assets\/index-[^"]+\.js"/.test(html));

// 2. nenhuma página antiga empacotada
check('sem qr.html no dist', !fs.existsSync(path.join(dist, 'qr.html')));
check('sem pasta de restaurantes no dist', !fs.existsSync(path.join(dist, 'restaurants')));

// 3. fotos e modelo
const photo = await get('/media/burgers/x-bacon.jpg');
check('foto do X-Bacon', photo.status === 200 && photo.body.byteLength > 40_000, `${Math.round(photo.body.byteLength / 1024)} KB`);

const webp = Buffer.from((await get('/media/burgers/x-bacon.webp')).body);
check(
  'WebP da foto servido',
  webp.toString('ascii', 0, 4) === 'RIFF' && webp.toString('ascii', 8, 12) === 'WEBP',
  `${Math.round(webp.length / 1024)} KB`
);

const glb = await get('/models/x-bacon/model.glb');
const glbBytes = Buffer.from(glb.body);
check('GLB do X-Bacon servido', glb.status === 200 && glbBytes.toString('ascii', 0, 4) === 'glTF', `${Math.round(glbBytes.length / 1024 / 1024 * 10) / 10} MB`);
check('GLB com Content-Type correto', /gltf-binary|octet-stream/.test(glb.type), glb.type);

// 3b. foto do hero
check('HTML não pré-carrega a foto removida do hero', !html.includes('/media/hero/hero-burger.webp'));

// 4. bundle contém os dados e a integração 3D
const bundlePath = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
if (bundlePath) {
  const bundle = Buffer.from((await get(bundlePath)).body).toString('utf8');
  check('bundle contém os itens do cardápio', bundle.includes('X-Bacon') && bundle.includes('Duplo Cheddar'));
  check('bundle contém a busca (normalização de acentos)', bundle.includes('normalize("NFD")'));
  check('bundle principal contém Quick Look (iPhone) e câmera in-page (Android)', bundle.includes('model-viewer') && bundle.includes('quick-look') && bundle.includes('getUserMedia') && !bundle.includes('immersive-ar') && !bundle.includes('hit-test'));
  check('bundle sem Scene Viewer, ar_preferred e app Google', !bundle.includes('scene-viewer/1.0') && !bundle.includes('ar_preferred') && !bundle.includes('googlequicksearchbox'));
  check('bundle contém o VLibras oficial', bundle.includes('https://vlibras.gov.br/app') && bundle.includes('/vlibras-plugin.js'));
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  check('Three.js fica em chunk separado (carregado só no toque Android)', assets.some((f) => /^android-ar-scene-.*\.js$/.test(f)) && !bundle.includes('WebGLRenderer'));
}

check('mensagem de erro Android definida', /câmera/.test(ANDROID_AR_ERROR));

check('busca ignora acentos e maiúsculas', normalize('  PÃO com CHEDDAR  ') === 'pao com cheddar');
const product = { name: 'X-Bacon', model3d: { status: 'ready', glb: '/models/x-bacon/model.glb', assetVersion: '2', shareHash: '#produto=x-bacon' } };
check('modelo pronto fica disponível', hasModel(product));
check('modelo pendente fica indisponível', !hasModel({ model3d: { status: 'pending', glb: '/models/outro/model.glb' } }));
globalThis.location = new URL('https://example.com/?mesa=1#topo');
const iosIntent = sceneViewerIntent(product);
check('ar-viewer.js (fluxo do iPhone) mantém o formato anterior à PR #8', iosIntent.includes('scene-viewer/1.0?') && iosIntent.includes('mode=ar_only'));

// ---- Android: botão direto no cardápio, câmera real, sem Scene Viewer ----
const btnHtml = androidArButtonHtml({ id: 'x-bacon', name: 'X-Bacon' });
check('Android: botão é <button data-android-ar> sem intent nem href', /^<button /.test(btnHtml) && btnHtml.includes('data-android-ar="x-bacon"') && !btnHtml.includes('intent://') && !btnHtml.includes('href='));
const mainSrc = fs.readFileSync('src/main.js', 'utf8');
// O checkout no Windows usa CRLF; normalizar para LF antes dos marcadores/hashes do iPhone.
// Os hashes esperados são os do arquivo original em LF e não mudam.
const arViewerSrc = fs.readFileSync('src/lib/ar-viewer.js', 'utf8').replace(/\r\n/g, '\n');
check('Android: card e ficha usam o mesmo botão direto', /function cardHtml[\s\S]*android && hasModel\(item\)[\s\S]*androidArLink\(item\)[\s\S]*function filteredItems/.test(mainSrc) && /\$\{android\s*\?\s*`\$\{androidArLink\(item\)\}/.test(mainSrc));
check('Android: ar-viewer.js nunca abre modal 3D no Android', arViewerSrc.includes('if (!isIOS() && isAndroid()) return;') && !arViewerSrc.includes('android-ar.js'));

// ---- iPhone: Quick Look idêntico ao anterior ----
const iosStart = arViewerSrc.indexOf('    viewer.innerHTML = `\n      <div class="viewer__top">');
const iosEnd = arViewerSrc.indexOf("  viewer.addEventListener('click'");
const iosHash = crypto.createHash('sha256').update(arViewerSrc.slice(iosStart, iosEnd)).digest('hex');
check('iPhone: bloco Quick Look de ar-viewer.js idêntico ao original', iosHash === 'd9fed7e3b8a4275b93e0d7d28b730fb6a8f5c95a82846dac83bd5a6859bc7df7', iosHash.slice(0, 12));
const iosHead = crypto.createHash('sha256').update(arViewerSrc.slice(0, arViewerSrc.indexOf('export function initArViewer'))).digest('hex');
check('iPhone: modelConfig/hasModel/QR de ar-viewer.js idênticos ao original', iosHead === 'a608297a4b215ff12afb424a444515f6101f8d57f5bd752f1a4da6152b93d436', iosHead.slice(0, 12));
check('Android: detecta navegador embutido do Instagram/WhatsApp', isInAppBrowser('Mozilla/5.0 (Linux; Android 14; wv) Instagram 300') && !isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36'));

// 5. favicon e manifesto de fotos
check('favicon publicado', (await get('/favicon.svg')).status === 200);
check('créditos das fotos publicados', (await get('/media/photo-credits.json')).status === 200);

server.close();
console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: pacote final consistente');
process.exit(failures ? 1 : 0);
