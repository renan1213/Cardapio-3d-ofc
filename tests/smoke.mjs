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
import { ANDROID_AR_ERROR, supportsImmersiveAr, androidSceneViewerIntent, resolvePublicGlbUrl, isInAppBrowser } from '../src/lib/android-ar.js';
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
  check('bundle contém Scene Viewer no Android e Quick Look no iPhone', bundle.includes('model-viewer') && bundle.includes('scene-viewer/1.2') && bundle.includes('quick-look'));
}

check('mensagem Android corresponde à mensagem exigida', ANDROID_AR_ERROR === 'Não foi possível iniciar a câmera em realidade aumentada neste dispositivo.');
check('WebXR exige contexto seguro', !(await supportsImmersiveAr({ isSessionSupported: async () => true }, false)));
check('WebXR detecta suporte imersivo', await supportsImmersiveAr({ isSessionSupported: async (mode) => mode === 'immersive-ar' }, true));
check('WebXR sem suporte usa alternativa', !(await supportsImmersiveAr({ isSessionSupported: async () => false }, true)));
check('WebXR bloqueado não causa erro', !(await supportsImmersiveAr({ isSessionSupported: async () => { throw new Error('blocked'); } }, true)));

check('busca ignora acentos e maiúsculas', normalize('  PÃO com CHEDDAR  ') === 'pao com cheddar');
const product = { name: 'X-Bacon', model3d: { status: 'ready', glb: '/models/x-bacon/model.glb', assetVersion: '2', shareHash: '#produto=x-bacon' } };
check('modelo pronto fica disponível', hasModel(product));
check('modelo pendente fica indisponível', !hasModel({ model3d: { status: 'pending', glb: '/models/outro/model.glb' } }));
globalThis.location = new URL('https://example.com/?mesa=1#topo');
const iosIntent = sceneViewerIntent(product);
check('ar-viewer.js (fluxo do iPhone) mantém o formato anterior à PR #8', iosIntent.includes('scene-viewer/1.0?') && iosIntent.includes('mode=ar_only'));

const glbAbs = 'https://example.com/models/x-bacon/model.glb?v=2';
const fallbackHref = 'https://example.com/?mesa=1&ar-indisponivel=1#produto=x-bacon';
const intent = androidSceneViewerIntent({ glbUrl: glbAbs, title: 'X-Bacon', fallbackUrl: fallbackHref });
const intentUrl = new URL(intent.replace(/^intent:/, 'https:').split('#Intent;')[0]);
const fallbackMatch = intent.match(/S\.browser_fallback_url=([^;]+);/);
const fallback = fallbackMatch ? new URL(decodeURIComponent(fallbackMatch[1])) : null;
check('Android: intent do Scene Viewer 1.2 pelo app do Google', intent.startsWith('intent://arvr.google.com/scene-viewer/1.2?') && intent.includes('scheme=https;') && intent.includes('package=com.google.android.googlequicksearchbox;') && intent.includes('action=android.intent.action.VIEW;') && intent.endsWith(';end;'));
check('Android: parâmetros file/mode/title/resizable corretos', intentUrl.searchParams.get('file') === glbAbs && intentUrl.searchParams.get('mode') === 'ar_preferred' && intentUrl.searchParams.get('title') === 'X-Bacon' && intentUrl.searchParams.get('resizable') === 'false');
check('Android: retorno de AR indisponível preserva a ficha', fallback?.searchParams.get('ar-indisponivel') === '1' && fallback?.searchParams.get('mesa') === '1' && fallback?.hash === '#produto=x-bacon');

const fakeFetch = (publicHosts) => async (url, opts) => {
  if (opts.credentials !== 'omit' || opts.redirect !== 'manual') throw new Error('deve testar sem cookies e sem seguir redirecionamento');
  return { ok: publicHosts.includes(new URL(url).host) };
};
check('Android: usa o próprio domínio quando o GLB é público', (await resolvePublicGlbUrl('/models/x-bacon/model.glb?v=2', { pageUrl: 'https://site.vercel.app/', publicOrigin: 'https://pub.vercel.app', fetchImpl: fakeFetch(['site.vercel.app', 'pub.vercel.app']) })) === 'https://site.vercel.app/models/x-bacon/model.glb?v=2');
check('Android: domínio protegido (Vercel Authentication) cai no endereço público', (await resolvePublicGlbUrl('/models/x-bacon/model.glb?v=2', { pageUrl: 'https://protegido.vercel.app/', publicOrigin: 'https://pub.vercel.app', fetchImpl: fakeFetch(['pub.vercel.app']) })) === 'https://pub.vercel.app/models/x-bacon/model.glb?v=2');
check('Android: http/localhost nunca é enviado ao Scene Viewer', (await resolvePublicGlbUrl('/m.glb', { pageUrl: 'http://localhost:5173/', publicOrigin: '', fetchImpl: fakeFetch(['localhost:5173']) })) === null);
check('Android: detecta navegador embutido do Instagram/WhatsApp', isInAppBrowser('Mozilla/5.0 (Linux; Android 14; wv) Instagram 300') && !isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36'));

// 5. favicon e manifesto de fotos
check('favicon publicado', (await get('/favicon.svg')).status === 200);
check('créditos das fotos publicados', (await get('/media/photo-credits.json')).status === 200);

server.close();
console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: pacote final consistente');
process.exit(failures ? 1 : 0);
