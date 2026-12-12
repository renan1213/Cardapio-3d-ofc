import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { hasModel } from '../src/lib/ar-viewer.js';
import { normalize } from '../src/lib/dom.js';

const dist = path.resolve('dist');
if (!fs.existsSync(dist)) throw new Error('dist/ ausente. Rode npm run build.');
const MIME = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(dist, url === '/' ? 'index.html' : url);
  if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(0, resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let failures = 0;
const check = (name, condition) => { if (!condition) failures++; console.log((condition ? 'PASS ' : 'FAIL ') + name); };
const get = async (url) => { const response = await fetch(base + url); return { status: response.status, type: response.headers.get('content-type') || '', body: Buffer.from(await response.arrayBuffer()) }; };

const home = await get('/');
const html = home.body.toString('utf8');
check('GET / abre o cardápio', home.status === 200 && html.includes('BRASA BURGER'));
check('HTML carrega o bundle Vite', /src="\/assets\/index-[^"]+\.js"/.test(html));
check('foto do X-Bacon publicada', (await get('/media/burgers/x-bacon.jpg')).status === 200);
const webp = await get('/media/burgers/x-bacon.webp');
check('WebP do X-Bacon publicado', webp.status === 200 && webp.body.toString('ascii', 0, 4) === 'RIFF' && webp.body.toString('ascii', 8, 12) === 'WEBP');
const glb = await get('/models/x-bacon/model.glb');
check('modelo GLB do X-Bacon publicado', glb.status === 200 && glb.body.toString('ascii', 0, 4) === 'glTF');
check('favicon publicado', (await get('/favicon.svg')).status === 200);
check('créditos das fotos publicados', (await get('/media/photo-credits.json')).status === 200);
check('QR SVG publicado', (await get('/qr/qr-cardapio.svg')).status === 200);
check('QR PNG publicado', (await get('/qr/qr-cardapio.png')).status === 200);
const manifestResponse = await get('/qr/qr-manifest.json');
const manifest = JSON.parse(manifestResponse.body.toString('utf8'));
check('QR aponta para a URL de produção', manifest.url === 'https://cardapio-3d-sable.vercel.app/');
check('QR usa a dimensão física do cartão', manifest.stickerSizeCm === 10 && Math.abs(manifest.markerCodeSizeCm - 5.82) < 0.02);
const assets = fs.readdirSync(path.join(dist, 'assets'));
const jsAssets = assets.filter((name) => name.endsWith('.js'));
const bundle = jsAssets.map((name) => fs.readFileSync(path.join(dist, 'assets', name), 'utf8')).join('\n');
check('RA abre sem leitor de QR', !bundle.includes('BarcodeDetector') && !assets.some(name => /jsqr|qr-marker-ar/i.test(name)));
check('bundle mostra o botão Ver na minha mesa', bundle.includes('data-android-ar') && bundle.includes('Ver na minha mesa'));
const entry = fs.readFileSync(path.join(dist, 'assets', jsAssets.find(name => name.startsWith('index-'))), 'utf8');
check('Android usa WebXR no navegador', entry.includes('immersive-ar') && entry.includes('hit-test') && !entry.includes('arvr.google.com'));
for (const item of JSON.parse(fs.readFileSync('src/data/menu.json', 'utf8')).items.filter(i => hasModel(i))) {
  const model = await get(`/models/${item.id}/model-android.glb`);
  check(`GLB Android de ${item.name} disponível`, model.status === 200 && model.type === 'model/gltf-binary' &&
    model.body.equals(fs.readFileSync(`public/models/${item.id}/model-android.glb`)));
}
check('bundle mantém Quick Look no iPhone', bundle.includes('quick-look'));
check('câmera de reserva sob demanda', !entry.includes('disableWorldTracking') && !entry.includes('preloadEngine') &&
  !html.includes('xr-slam.js') && !html.includes('android-8thwall-session') && bundle.includes('enableWorldPoints:!0') &&
  bundle.includes('disableWorldTracking:!1') && bundle.includes('scale:"absolute"'));
check('motor de reserva e licença', ['xr.js', 'xr-slam.js', 'LICENSE'].every(file => fs.existsSync(path.join(dist, 'external/8thwall/1.0.0', file))));
check('build inclui Draco local', (await get('/external/draco/draco_decoder.wasm')).body.subarray(0,4).equals(Buffer.from([0,97,115,109])));
check('VLibras oficial continua no build', bundle.includes('https://vlibras.gov.br/app') && bundle.includes('/vlibras-plugin.js'));
const arViewer = fs.readFileSync('src/lib/ar-viewer.js', 'utf8').replace(/\r\n/g, '\n');
const iosStart = arViewer.indexOf('    viewer.innerHTML = `\n      <div class="viewer__top">');
const iosEnd = arViewer.indexOf("  viewer.addEventListener('click'");
const iosHash = crypto.createHash('sha256').update(arViewer.slice(iosStart, iosEnd)).digest('hex');
check('iPhone: bloco Quick Look permanece intacto', iosHash === 'd9fed7e3b8a4275b93e0d7d28b730fb6a8f5c95a82846dac83bd5a6859bc7df7');
check('busca continua ignorando acentos', normalize(' PÃO com CHEDDAR ') === 'pao com cheddar');
check('modelo 3D do X-Bacon continua disponível', hasModel({ model3d: { status: 'ready', glb: '/models/x-bacon/model.glb' } }));
check('modelo pendente não aparece como pronto', !hasModel({ model3d: { status: 'pending', glb: '/models/outro/model.glb' } }));
server.close();
console.log(failures ? 'FALHOU: ' + failures + ' verificação(ões)' : 'OK: pacote final consistente');
process.exit(failures ? 1 : 0);
