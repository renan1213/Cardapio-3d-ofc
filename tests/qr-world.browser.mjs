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

function qrCamera() {
  // A única fonte de vídeo contém o próprio PNG impresso. O jsQR roda sem substituição.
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
  const readPixels = CanvasRenderingContext2D.prototype.getImageData;
  window.__qrReads = 0;
  CanvasRenderingContext2D.prototype.getImageData = function (...args) {
    const pixels = readPixels.apply(this, args);
    if (pixels.width > 100 && pixels.height > 100) window.__qrReads++;
    return pixels;
  };
  navigator.mediaDevices.getUserMedia = async ({ video }) => {
    window.__direction = video.facingMode?.exact;
    const feed = document.createElement('canvas');
    feed.width = 960;
    feed.height = 720;
    const ctx = feed.getContext('2d');
    const qr = new Image();
    qr.src = '/qr/qr-cardapio.png';
    await qr.decode();
    const paint = () => {
      ctx.fillStyle = '#ada78c';
      ctx.fillRect(0, 0, 960, 720);
      if (!window.__cover) ctx.drawImage(qr, 410 + (window.__qrShift || 0), 290, 140, 140);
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
        const { Vector3, Quaternion, Euler, Matrix4 } = window.THREE;
        const position = new Vector3(window.__cameraX || 0, 1, 0);
        const rotation = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0));
        if (window.__angle != null) {
          const phi = window.__angle * Math.PI / 180;
          const center = new Vector3(...window.__tableCenter);
          position.set(0.42 * Math.sin(phi), window.__height ?? 0.25, 0.42 * Math.cos(phi)).add(center);
          rotation.setFromRotationMatrix(new Matrix4().lookAt(position, center, new Vector3(0, 1, 0)));
          window.__appliedAngle = window.__angle;
          window.__appliedHeight = window.__height;
        }
        window.__frames = (window.__frames || 0) + 1;
        window.__appliedX = position.x;
        window.__appliedMap = Boolean(window.__mapped);
        return { ...reality, position, rotation, trackingReason: 'UNSPECIFIED',
          trackingStatus: window.__lost ? 'NOT_AVAILABLE' : window.__mapped ? 'NORMAL' : 'LIMITED' };
      };
      register(modules);
    };
  }, { once: true });
}

async function prepareMap(page) {
  await page.evaluate(() => { window.__mapped = true; });
  await page.waitForFunction(() => window.__appliedMap);
  await page.evaluate(() => { window.__cameraX = 0.04; });
}

try {
  {
    const { page, context, errors } = await newPage(ANDROID_UA, qrCamera);
    await page.locator('.card [data-qr-marker-ar="x-bacon"]').tap();
    await page.waitForFunction(() => window.__frames >= 3, null, { timeout: 90000 });
    check('QR visível com rastreamento limitado ainda não coloca o prato',
      await page.evaluate(() => window.__qrReads === 0 && !XR8.Threejs.xrScene().scene.children.find(c => c.isGroup).visible));
    await prepareMap(page);
    await page.waitForSelector('.qr-ar[data-ar-state="anchored"]', { timeout: 90000 });
    const snapshot = () => page.evaluate(() => {
      const { scene, camera } = XR8.Threejs.xrScene();
      const root = scene.children.find(c => c.isGroup);
      root.updateWorldMatrix(true, true);
      const base = root.position.clone().project(camera);
      const mesh = root.getObjectByProperty('isMesh', true);
      const bounds = new window.THREE.Box3().setFromObject(root.children[0]);
      const localBounds = new window.THREE.Box3().setFromObject(root.children[0].clone());
      return { visible: root.visible, bottom: bounds.min.y, table: root.position.y,
        plateWidth: localBounds.max.x - localBounds.min.x, scale: root.scale.toArray(), matrix: root.matrixWorld.toArray(), ndc: base.toArray(),
        vertices: mesh.geometry.attributes.position.count, map: !!mesh.material.map?.image,
        roughnessMap: !!mesh.material.roughnessMap?.image };
    });
    const first = await snapshot();
    const locked = JSON.stringify(first.matrix);
    check('A primeira leitura coloca o prato sobre o QR', first.visible && Math.hypot(first.ndc[0], first.ndc[1]) < 0.03);
    check('Base do prato repousa na altura do tampo', Math.abs(first.bottom - first.table) < 0.0001);
    check('Prato conserva os 23,98 cm do GLB do iPhone e escala 1:1', Math.abs(first.plateWidth - 0.2398) < 0.0005 &&
      first.scale.every(s => s === 1));
    check('GLB fornecido aparece com a malha e os mapas originais', first.vertices === 741105 && first.map && first.roughnessMap);
    const readsAtPlacement = await page.evaluate(() => window.__qrReads);
    await page.evaluate(() => { window.__cover = true; window.__cameraX = 0.10; });
    await page.waitForFunction(() => window.__appliedX === 0.10);
    const shifted = await snapshot();
    check('QR coberto, mover o celular de lado desloca o prato na tela e mantém o mesmo ponto no mundo',
      shifted.visible && JSON.stringify(shifted.matrix) === locked && shifted.ndc[0] < first.ndc[0] - 0.1);
    await page.evaluate(() => { window.__cover = false; window.__qrShift = 120; window.__cameraX = 0.04; });
    await page.waitForFunction(() => window.__appliedX === 0.04);
    const returned = await snapshot();
    check('Voltar com o QR em outra posição conserva o enquadramento original',
      returned.visible && Math.abs(returned.ndc[0] - first.ndc[0]) < 0.001);
    await page.evaluate(() => { window.__cover = true; window.__lost = true; });
    await page.waitForSelector('.qr-ar[data-ar-state="recovering"]');
    check('Perda real do mapa oculta a malha e preserva a âncora',
      !(await snapshot()).visible && JSON.stringify((await snapshot()).matrix) === locked);
    await page.evaluate(() => { window.__lost = false; });
    await page.waitForSelector('.qr-ar[data-ar-state="anchored"]');
    const recovered = await snapshot();
    check('Mapa recuperado restaura o prato sem o cartão', recovered.visible && JSON.stringify(recovered.matrix) === locked);
    await page.evaluate(() => {
      window.__tableCenter = XR8.Threejs.xrScene().scene.children.find(c => c.isGroup).position.toArray();
    });
    for (const angle of [0, 90, 180, 270, 360]) {
      await page.evaluate(value => { window.__angle = value; }, angle);
      await page.waitForFunction(value => window.__appliedAngle === value, angle);
      const view = await snapshot();
      check('QR coberto, transformação fixa a ' + angle + ' graus', view.visible && JSON.stringify(view.matrix) === locked &&
        view.ndc.every(n => Math.abs(n) <= 1.001));
    }
    await page.evaluate(() => { window.__height = 0.45; });
    await page.waitForFunction(() => window.__appliedHeight === 0.45);
    const lifted = await snapshot();
    check('Erguer o celular 20 cm mantém o fundo do prato na mesma altura', lifted.visible &&
      Math.abs(lifted.bottom - first.bottom) < 0.0001 && JSON.stringify(lifted.matrix) === locked);
    check('Leitor permanece desligado após a primeira colocação, inclusive na recuperação',
      readsAtPlacement > 0 && await page.evaluate(() => window.__qrReads) === readsAtPlacement);
    check('Android usa a câmera traseira', await page.evaluate(() => window.__direction === 'environment'));
    await page.getByRole('button', { name: 'Sair', exact: true }).tap();
    check('Sair encerra a câmera', await page.evaluate(() => !window.__feed.active));
    check('Sessão Android sem erros JavaScript', !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    // O resultado da leitura chega depois de o celular sair do ponto de captura.
    // O Chromium devolve o texto sem cantos, como leitores Android incompletos.
    const nativeReader = () => {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['qr_code']; }
        async detect(capture) {
          if (window.__cover || window.__appliedX !== 0.04) return [];
          const ctx = capture.getContext('2d');
          const { data } = ctx.getImageData(0, 0, capture.width, capture.height);
          let black = 0, white = 0;
          for (let i = 0; i < data.length; i += 16) {
            if (data[i] < 40) black++;
            if (data[i] > 245) white++;
          }
          if (black < 25 || white < 25) return [];
          await new Promise(resolve => { window.__releaseScan = resolve; });
          return [{ rawValue: 'https://cardapio-3d-sable.vercel.app/', cornerPoints: [] }];
        }
      };
    };
    const { page, context, errors } = await newPage(ANDROID_UA, {
      content: `(${qrCamera})(); Object.defineProperty(window, 'BarcodeDetector', { configurable: true, writable: true }); (${nativeReader})();`,
    });
    await page.locator('.card [data-qr-marker-ar="x-bacon"]').tap();
    await page.waitForFunction(() => window.__frames >= 2, null, { timeout: 90000 });
    await prepareMap(page);
    await page.waitForFunction(() => !!window.__releaseScan, null, { timeout: 90000 });
    await page.evaluate(() => { window.__cover = true; window.__cameraX = 0.10; });
    await page.waitForFunction(() => window.__appliedX === 0.10);
    await page.evaluate(() => window.__releaseScan());
    await page.waitForSelector('.qr-ar[data-ar-state="anchored"]', { timeout: 90000 });
    const resumed = await page.evaluate(() => {
      const { scene, camera } = XR8.Threejs.xrScene();
      const anchor = scene.children.find(c => c.isGroup);
      const screen = anchor.position.clone().project(camera);
      return { visible: anchor.visible, x: screen.x, y: screen.y, z: screen.z };
    });
    check('Leitura atrasada usa o quadro capturado e mostra a paralaxe atual sem reenquadrar o QR',
      resumed.visible && resumed.x < -0.1 && Math.abs(resumed.y) < 0.03 && resumed.z > 0 && resumed.z < 1, JSON.stringify(resumed));
    check('Leitor nativo sem cantos recupera o QR do mesmo quadro sem erros', !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await newPage(IOS_UA);
    const xrRequests = [];
    page.on('request', req => { if (/external\/8thwall|qr-marker-ar-session/.test(req.url())) xrRequests.push(req.url()); });
    check('iPhone não oferece o scanner', await page.locator('[data-qr-marker-ar]').count() === 0);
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
