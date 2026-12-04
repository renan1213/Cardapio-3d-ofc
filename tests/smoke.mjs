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
import {
  ANDROID_AR_ERROR,
  androidSceneViewerIntent,
  androidArHref,
  androidArLinkHtml,
  arFallbackUrl,
  arUnavailableBannerHtml,
  isPublicGlb,
  resolvePublicGlbUrl,
  verifyAndroidGlbs,
  isInAppBrowser,
} from '../src/lib/android-ar.js';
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
  check('bundle contém Scene Viewer no Android e Quick Look no iPhone', bundle.includes('model-viewer') && bundle.includes('scene-viewer/1.0') && bundle.includes('quick-look'));
  check('bundle sem ar_preferred e sem intent do app Google', !bundle.includes('ar_preferred') && !bundle.includes('googlequicksearchbox'));
}

check('mensagem Android corresponde à mensagem exigida', ANDROID_AR_ERROR === 'Não foi possível iniciar a câmera em realidade aumentada neste dispositivo. Verifique a compatibilidade do aparelho e tente novamente.');

check('busca ignora acentos e maiúsculas', normalize('  PÃO com CHEDDAR  ') === 'pao com cheddar');
const product = { name: 'X-Bacon', model3d: { status: 'ready', glb: '/models/x-bacon/model.glb', assetVersion: '2', shareHash: '#produto=x-bacon' } };
check('modelo pronto fica disponível', hasModel(product));
check('modelo pendente fica indisponível', !hasModel({ model3d: { status: 'pending', glb: '/models/outro/model.glb' } }));
globalThis.location = new URL('https://example.com/?mesa=1#topo');
const iosIntent = sceneViewerIntent(product);
check('ar-viewer.js (fluxo do iPhone) mantém o formato anterior à PR #8', iosIntent.includes('scene-viewer/1.0?') && iosIntent.includes('mode=ar_only'));

// ---- Android: intent do Scene Viewer ----
const parseIntent = (intent) => ({
  url: new URL(intent.replace(/^intent:/, 'https:').split('#Intent;')[0]),
  fallback: new URL(decodeURIComponent(intent.match(/S\.browser_fallback_url=([^;]+);/)?.[1] || 'about:blank')),
});
const glbAbs = 'https://example.com/models/x-bacon/model.glb?v=2';
const fallbackHref = arFallbackUrl('https://example.com/?mesa=1#produto=x-bacon');
const intent = androidSceneViewerIntent({ glbUrl: glbAbs, title: 'X-Bacon', fallbackUrl: fallbackHref });
const parsed = parseIntent(intent);
check('Android: intent do Scene Viewer 1.0 pelo ARCore (formato do Google)', intent.startsWith('intent://arvr.google.com/scene-viewer/1.0?') && intent.includes('scheme=https;') && intent.includes('package=com.google.ar.core;') && intent.includes('action=android.intent.action.VIEW;') && intent.endsWith(';end;'));
check('Android: mode=ar_only, resizable=false, título e GLB corretos', parsed.url.searchParams.get('mode') === 'ar_only' && parsed.url.searchParams.get('resizable') === 'false' && parsed.url.searchParams.get('title') === 'X-Bacon' && parsed.url.searchParams.get('file') === glbAbs);
check('Android: intent nunca usa ar_preferred nem o app Google (que cai no 3D)', !intent.includes('ar_preferred') && !intent.includes('googlequicksearchbox'));
check('Android: fallback vai para o aviso de indisponibilidade, sem abrir ficha', parsed.fallback.searchParams.get('ar-indisponivel') === '1' && parsed.fallback.searchParams.get('mesa') === '1' && parsed.fallback.hash === '#ar-indisponivel');

// ---- Android: verificação pública do GLB (sem cookies, 200, model/gltf-binary, cabeçalho glTF) ----
const glbResponse = { status: 200, type: 'model/gltf-binary', bytes: Buffer.from('glTF\u0002\u0000\u0000\u0000') };
const loginRedirect = { status: 0, type: '', bytes: Buffer.alloc(0) };
const loginHtml = { status: 200, type: 'text/html; charset=utf-8', bytes: Buffer.from('<!DOCTYPE html>') };
const fakeFetch = (byHost) => async (url, opts) => {
  if (opts.credentials !== 'omit' || opts.redirect !== 'manual') throw new Error('deve testar sem cookies e sem seguir redirecionamento');
  const r = byHost[new URL(url).host] || loginRedirect;
  return { status: r.status, headers: { get: () => r.type }, arrayBuffer: async () => r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.length) };
};
const glbPath = '/models/x-bacon/model.glb?v=2';
check('GLB: usa o próprio domínio quando ele entrega o GLB público', (await resolvePublicGlbUrl(glbPath, { pageUrl: 'https://site.vercel.app/', publicOrigin: 'https://pub.vercel.app', fetchImpl: fakeFetch({ 'site.vercel.app': glbResponse, 'pub.vercel.app': glbResponse }) })) === 'https://site.vercel.app/models/x-bacon/model.glb?v=2');
check('GLB: domínio protegido (302 para login) cai no domínio público', (await resolvePublicGlbUrl(glbPath, { pageUrl: 'https://protegido.vercel.app/', publicOrigin: 'https://pub.vercel.app', fetchImpl: fakeFetch({ 'pub.vercel.app': glbResponse }) })) === 'https://pub.vercel.app/models/x-bacon/model.glb?v=2');
check('GLB: página HTML de login com 200 é rejeitada', !(await isPublicGlb('https://login.vercel.app/m.glb', fakeFetch({ 'login.vercel.app': loginHtml }))));
check('GLB: Content-Type certo mas conteúdo não-GLB é rejeitado', !(await isPublicGlb('https://x.vercel.app/m.glb', fakeFetch({ 'x.vercel.app': { ...glbResponse, bytes: Buffer.from('<html>') } }))));
check('GLB: http/localhost nunca é enviado ao Scene Viewer', (await resolvePublicGlbUrl('/m.glb', { pageUrl: 'http://localhost:5173/', publicOrigin: '', fetchImpl: fakeFetch({ 'localhost:5173': glbResponse }) })) === null);

let refreshed = 0;
await verifyAndroidGlbs([glbPath], () => refreshed++, { pageUrl: 'https://protegido.vercel.app/', publicOrigin: 'https://pub.vercel.app', fetchImpl: fakeFetch({ 'pub.vercel.app': glbResponse }) });
const verifiedIntent = parseIntent(androidArHref({ name: 'X-Bacon' }, glbPath, 'https://protegido.vercel.app/'));
check('Android: o intent usa EFETIVAMENTE o GLB público confirmado (não o domínio protegido)', refreshed === 1 && verifiedIntent.url.searchParams.get('file') === 'https://pub.vercel.app/models/x-bacon/model.glb?v=2');

for (const model of ['/models/x-bacon/model.glb', '/models/garrafa-hiiee/model.glb']) {
  check(`GLB real ${model}: 200 + model/gltf-binary + glTF (sem cookies)`, await isPublicGlb(base + model));
}

// ---- Android: botão direto no cardápio, sem etapa 3D ----
const linkHtml = androidArLinkHtml({ id: 'x-bacon', name: 'X-Bacon' }, intent);
check('Android: botão é um link <a> com href do intent já definido', /^<a [^>]*href="intent:\/\/arvr\.google\.com\/scene-viewer\/1\.0\?/.test(linkHtml) && !linkHtml.includes('data-open-ar') && !linkHtml.includes('<button'));
const mainSrc = fs.readFileSync('src/main.js', 'utf8');
const androidSrc = fs.readFileSync('src/lib/android-ar.js', 'utf8');
const arViewerSrc = fs.readFileSync('src/lib/ar-viewer.js', 'utf8');
check('Android: card do cardápio renderiza o link RA direto', /function cardHtml[\s\S]*android && hasModel\(item\)[\s\S]*androidArLink\(item\)[\s\S]*function filteredItems/.test(mainSrc));
check('Android: ficha do produto usa o mesmo link direto (sem data-open-ar)', /\$\{android\s*\?\s*`\$\{androidArLink\(item\)\}/.test(mainSrc));
check('Android: ar-viewer.js nunca abre modal 3D no Android', arViewerSrc.includes('if (!isIOS() && isAndroid()) return;') && !arViewerSrc.includes('showAndroidViewer') && !arViewerSrc.includes('android-ar.js'));
for (const forbidden of ['showAndroidViewer', 'model-viewer', 'auto-rotate', 'camera-controls', 'ar_preferred', 'googlequicksearchbox', 'immersive-ar', 'requestSession', 'getUserMedia', 'window.open', 'location.href =']) {
  check(`Android: android-ar.js não contém "${forbidden}"`, !androidSrc.includes(forbidden));
}

// ---- Android: aviso de indisponibilidade imediato ----
const banner = arUnavailableBannerHtml('?mesa=1&ar-indisponivel=1');
check('Fallback: aviso aparece com a mensagem exigida e role="alert"', banner.includes(ANDROID_AR_ERROR) && banner.includes('role="alert"') && banner.includes('id="ar-indisponivel"'));
check('Fallback: link para instalar/atualizar o Google Play Services para RA', banner.includes('https://play.google.com/store/apps/details?id=com.google.ar.core'));
check('Fallback: sem parâmetro não há aviso', arUnavailableBannerHtml('?mesa=1') === '');
const shellBanner = mainSrc.indexOf('arUnavailableBannerHtml(location.search)');
check('Fallback: aviso é renderizado no topo da página (antes do hero), fora de modal', shellBanner > 0 && shellBanner < mainSrc.indexOf('<section class="hero"'));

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
