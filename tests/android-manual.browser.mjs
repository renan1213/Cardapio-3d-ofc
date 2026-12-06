/**
 * Testes do cardápio publicado em dist/ (Playwright + Chromium).
 * A câmera e os dados espaciais destes testes são controlados pelo Chromium.
 * Para testar a ancoragem física, siga docs/teste-em-celular.md.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('SKIP: pacote "playwright" não encontrado (npm i -D playwright && npx playwright install chromium).');
  process.exit(1);
}

const dist = path.resolve('dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(dist, url === '/' ? 'index.html' : url);
  if (!file.startsWith(dist) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? ' — ' + detail : ''}`);
};

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

async function newPage(userAgent, init, routePath = '/', modelRoute) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, userAgent, permissions: ['camera'],
  });
  await context.route((u) => !u.href.startsWith(base), (route) => route.abort());
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  if (modelRoute) await page.route((url) => url.pathname === '/models/x-bacon/model.glb', modelRoute);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + routePath);
  await page.waitForSelector('.card');
  return { page, context, errors };
}

function manualCamera() {
  // A câmera simulada só mostra uma mesa lisa.
  Object.defineProperty(navigator, 'xr', { configurable: true, value: undefined });
  Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: undefined });
  for (const sensor of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
    if (sensor) Object.defineProperty(sensor, 'requestPermission', { configurable: true, value: async () => 'granted' });
  }
  setInterval(() => {
    if (!window.DeviceOrientationEvent || !window.DeviceMotionEvent) return;
    dispatchEvent(new window.DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 55, gamma: 0 }));
    dispatchEvent(new window.DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: { x: 0, y: 7, z: 7 }, rotationRate: { alpha: 0, beta: 0, gamma: 0 }, interval: 30 }));
  }, 30);
  navigator.mediaDevices.getUserMedia = async ({ video }) => {
    window.__direction = video.facingMode?.exact;
    const feed = document.createElement('canvas');
    feed.width = 960;
    feed.height = 720;
    const ctx = feed.getContext('2d');
    const paint = () => {
      ctx.fillStyle = '#ada78c';
      ctx.fillRect(0, 0, 960, 720);
    };
    paint();
    const stream = window.__feed = feed.captureStream(30);
    const timer = setInterval(() => {
      if (stream.active) paint();
      else clearInterval(timer);
    }, 33);
    return stream;
  };
  window.addEventListener('xrloaded', () => {
    const xr = window.XR8;
    const register = xr.addCameraPipelineModules.bind(xr);
    xr.addCameraPipelineModules = (modules) => {
      // Inject poses at the XR8 producer. The real Three.js module consumes
      // them and renders the scene, just as it does on the phone.
      const slam = modules.find(module => module.name === 'reality');
      const process = slam.onProcessCpu;
      slam.onProcessCpu = frame => {
        const reality = process(frame);
        if (!reality?.intrinsics) return reality;
        const { Vector3, Quaternion, Euler } = window.THREE;
        const position = new Vector3(window.__cameraX || 0, 1, 0);
        const rotation = new Quaternion().setFromEuler(new Euler(-Math.PI / 3, 0, 0));
        window.__appliedX = position.x;
        return { ...reality, position, rotation, trackingStatus: 'LIMITED' };
      };
      register(modules);
    };
  }, { once: true });
}

try {
  {
    const { page, context, errors } = await newPage(ANDROID_UA, manualCamera);
    await page.locator('.card [data-android-ar="x-bacon"]').tap();
    const dialog = page.locator('.android-ar[data-ar-state="manual"]');
    await dialog.waitFor({ timeout: 90000 });
    const snapshot = () => page.evaluate(() => {
      const { scene, camera } = XR8.Threejs.xrScene();
      const root = scene.children.find(c => c.isGroup);
      root.updateWorldMatrix(true, true);
      const base = root.position.clone().project(camera);
      const mesh = root.getObjectByProperty('isMesh', true);
      return { visible: root.visible, position: root.position.toArray(), ndc: base.toArray(),
        vertices: mesh.geometry.attributes.position.count, map: !!mesh.material.map?.image };
    });
    const first = await snapshot();
    check('Prato aparece no enquadramento inicial sem cartão, toque ou mapeamento prévio',
      first.visible && first.ndc.every(n => Math.abs(n) < 1) && first.vertices === 741105 && first.map);
    const bounds = await dialog.locator('canvas').boundingBox();
    const x = bounds.x + (1 + first.ndc[0]) * bounds.width / 2;
    const y = bounds.y + (1 - first.ndc[1]) * bounds.height / 2;
    const input = await context.newCDPSession(page);
    const touch = (type, points) => input.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x, y }]);
    const grab = await snapshot();
    check('Segurar o prato não desloca a base', Math.abs(grab.position[0] - first.position[0]) < 0.001);
    await touch('touchMove', [{ x: x + 65, y: y - 45 }]);
    await touch('touchEnd', []);
    await page.locator('.android-ar[data-ar-state="placed"]').waitFor();
    const placed = await snapshot();
    check('Um dedo desloca o prato na mesa até o ponto de soltura',
      Math.abs(placed.ndc[0] - first.ndc[0] - 130 / bounds.width) < 0.02 &&
      Math.abs(placed.ndc[1] - first.ndc[1] - 90 / bounds.height) < 0.02 &&
      first.position[1] === placed.position[1]);
    await page.evaluate(() => { window.__cameraX = 0.1; });
    await page.waitForFunction(() => window.__appliedX === 0.1);
    const shifted = await snapshot();
    check('Mover a câmera depois de soltar mantém o prato na posição escolhida',
      JSON.stringify(shifted.position) === JSON.stringify(placed.position) && shifted.ndc[0] < placed.ndc[0] - 0.1);
    check('Android usa a câmera traseira', await page.evaluate(() => window.__direction === 'environment'));
    await page.getByRole('button', { name: 'Sair', exact: true }).tap();
    check('Sair encerra a câmera', await page.evaluate(() => !window.__feed.active));
    check('Sessão Android sem erros JavaScript', !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await newPage(IOS_UA);
    const xrRequests = [];
    page.on('request', req => { if (/external\/8thwall|android-8thwall-session/.test(req.url())) xrRequests.push(req.url()); });
    check('iPhone mantém seu próprio botão de RA', await page.locator('[data-android-ar]').count() === 0);
    await page.locator('.card [data-details="x-bacon"]').tap();
    await page.locator('[data-open-ar="x-bacon"]').tap();
    await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded, null, { timeout: 90000 });
    const viewer = page.locator('model-viewer');
    const attrs = await viewer.evaluate(m => ['ar-modes', 'ar-scale', 'ar-placement', 'src'].map(a => m.getAttribute(a)));
    check('Quick Look recebe o novo prato com escala fixa', JSON.stringify(attrs) === JSON.stringify(
      ['quick-look', 'fixed', 'floor', '/models/x-bacon/model.glb?v=burger-fries-1']));
    const usdz = await viewer.evaluate(async model => {
      const url = await model.prepareUSDZ();
      try {
        const blob = await (await fetch(url)).blob();
        return { size: blob.size, head: [...new Uint8Array(await blob.slice(0, 4).arrayBuffer())] };
      } finally { URL.revokeObjectURL(url); }
    });
    check('Conversão do prato pelo exportador do Quick Look gera um USDZ', usdz.size > 1000000 &&
      usdz.head.join(',') === '80,75,3,4', String(usdz.size));
    check('iPhone carrega o GLB sem o motor Android', !xrRequests.length && !errors.length, errors.join(' | '));
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exitCode = Number(failures > 0);
