/**
 * Testes do cardápio publicado em dist/ (Playwright + Chromium).
 * A câmera e os dados espaciais destes testes são controlados pelo Chromium.
 * Para testar a ancoragem física, siga docs/teste-em-celular.md.
 */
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

async function newPage(userAgent, init, routePath = '/') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, userAgent, permissions: ['camera'],
  });
  // Origem HTTPS simulada, servida apenas pelo build local.
  const origin = 'https://brasa.test';
  const assets = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    assets.push(url.pathname);
    const file = path.resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    await route.fulfill({ path: file, contentType: MIME[path.extname(file)] });
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.warn(e.message.slice(0,300)); });
  await page.goto(origin + routePath);
  await page.waitForSelector('.card');
  return { page, context, errors, assets };
}

// Reproduz a API XR no Chromium. O renderizador, o GLB e as ações são os da aplicação.
function immersiveCamera() {
  const matrix = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const transform = (x, y, z) => ({ position: { x, y, z }, orientation: { x:0, y:0, z:0, w:1 }, matrix: matrix(x, y, z) });
  const viewer = transform(0, .36, 0);
  viewer.matrix[5] = viewer.matrix[10] = Math.cos(Math.PI / 6);
  viewer.matrix[6] = -.5;
  viewer.matrix[9] = .5;
  const view = { transform: viewer, projectionMatrix: new Float32Array([1.4,0,0,0, 0,1.4,0,0, 0,0,-1.001,-1, 0,0,-.02,0]) };
  const frame = {
    getViewerPose: () => ({ transform: viewer, views: [view], emulatedPosition: !!window.__lost }),
    getHitTestResults: () => window.__found ? [{ getPose: () => ({ transform: transform(0, 0, -.65) }) }] : [],
  };
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  window.XRWebGLLayer = class {
    framebuffer = null;
    framebufferWidth = 240;
    framebufferHeight = 320;
    getViewport() { return { x:0, y:0, width:240, height:320 }; }
  };
  class Session extends EventTarget {
    domOverlayState = { type: 'screen' };
    renderState = {};
    inputSources = [];
    space = new EventTarget();
    updateRenderState(state) { Object.assign(this.renderState, state); }
    async requestReferenceSpace() { return this.space; }
    async requestHitTestSource() { return { cancel() { window.__cancelled = true; } }; }
    requestAnimationFrame(fn) { return requestAnimationFrame(time => { if (!this.ended) fn(time, frame); }); }
    cancelAnimationFrame(id) { cancelAnimationFrame(id); }
    async end() { this.ended = true; this.dispatchEvent(new Event('end')); }
  }
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async () => true,
    requestSession: async () => (window.__session = new Session()),
  } });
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
        const worldPoints = window.__mapped ? Array.from({length: 81}, (_,id) => ({
          id, position: { x: (id % 9 - 4) * .042, y: .55, z: -.26 + (Math.floor(id / 9) - 4) * .042 },
        })) : [];
        return { ...reality, position, rotation, worldPoints, trackingStatus: window.__lost ? 'LIMITED' : 'NORMAL' };
      };
      register(modules);
    };
  }, { once: true });
}

try {
  {
    const { page, context, errors, assets } = await newPage(ANDROID_UA, () => {
      Object.defineProperty(navigator, 'xr', { value: {
        isSessionSupported: async () => true,
        requestSession(mode, options) {
          window.__xr = { mode, hit: options.requiredFeatures.includes('hit-test'),
            active: navigator.userActivation.isActive, connected: options.domOverlay.root.isConnected };
          return new Promise(() => {});
        },
      } });
    });
    await page.locator('#card-brasa-classico').scrollIntoViewIfNeeded();
    check('Destaques e lista usam botões sem links externos', await page.locator('button[data-android-ar]').count() === 3 &&
      await page.locator('a[data-android-ar]').count() === 0);
    check('Bebidas e modelos pendentes preservados', await page.locator('.card [data-table-pending]').count() === 8 &&
      await page.locator('[data-category="drinks"] .table-button').count() === 0);
    for (const id of ['x-bacon', 'brasa-classico']) {
      await page.locator('.card [data-details="' + id + '"]').tap();
      const button = page.locator('.sheet__ar button[data-android-ar="' + id + '"]');
      await button.tap();
      check('Sessão WebXR no toque de ' + id, await page.evaluate(() =>
        window.__xr.mode === 'immersive-ar' && window.__xr.hit && window.__xr.active && window.__xr.connected));
      await page.locator('[data-xr-close]').tap();
      await page.evaluate(() => { delete window.__xr; });
      await page.locator('.sheet__close').tap();
    }
    check('Sem pré-carga de câmera e de GLB antes de iniciar a RA',
      !assets.some(path => /external\/8thwall|android-8thwall-session|\.glb/.test(path)) && !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await newPage(ANDROID_UA, () => {
      Object.defineProperty(navigator, 'xr', { value: undefined });
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined });
    }, '/?mesa=3#produto=brasa-classico');
    check('Link mantém a mesa e oferece a câmera', page.url().endsWith('?mesa=3#produto=brasa-classico') &&
      await page.locator('.sheet__ar button[data-android-ar="brasa-classico"]').isVisible());
    await page.locator('.sheet__ar button').tap();
    await page.waitForFunction(() => document.querySelector('#sheetMedia model-viewer')?.loaded);
    const model = page.locator('#sheetMedia model-viewer');
    check('Sem câmera, o último recurso é o prato correto em 3D',
      (await model.getAttribute('src')).includes('/brasa-classico/model-android.glb?') &&
      await model.getAttribute('camera-controls') !== null && await model.getAttribute('ar') === null && !errors.length, errors.join(' | '));
    await page.locator('.sheet__close').tap();
    check('Fecha a prévia e libera o modelo', await model.count() === 0);
    await context.close();
  }
  {
    const { page, context, assets, errors } = await newPage(ANDROID_UA, immersiveCamera, '/#produto=brasa-classico');
    page.on('console', msg => { if (msg.text().includes('[RA Android]')) console.warn(msg.text()); });
    await page.locator('.sheet__ar button').tap();
    const status = page.locator('[data-xr-status]');
    await status.filter({ hasText: 'Prévia na câmera' }).waitFor({timeout: 60000});
    const select = () => page.evaluate(() => window.__session.dispatchEvent(new Event('select')));
    const panel = page.locator('[data-xr-panel]');
    await select();
    check('WebXR aguarda uma superfície antes da colocação', await panel.isHidden());
    await page.evaluate(() => { window.__found = true; });
    await panel.waitFor();
    check('WebXR coloca o prato automaticamente e carrega somente o GLB Android', await panel.isVisible() &&
      assets.includes('/models/brasa-classico/model-android.glb') && !assets.some(path => /8thwall|\/model.glb$/.test(path)));
    await page.evaluate(() => { window.__lost = true; });
    await status.filter({ hasText: 'Rastreamento perdido' }).waitFor();
    await page.evaluate(() => { window.__found = false; });
    await page.waitForTimeout(1900);
    await page.evaluate(() => { window.__lost = false; });
    await panel.waitFor();
    check('WebXR preserva a posição após 1,9 s sem rastreamento e sem novo hit', await status.isHidden());
    await page.evaluate(() => { window.__found = true; });
    await page.locator('[data-xr-replace]').tap();
    await status.filter({ hasText: 'Toque na mira' }).waitFor();
    await select();
    check('Reposicionamento manual depois de fixar', await panel.isVisible());
    await page.evaluate(() => {
      window.__found = false;
      window.__session.space.dispatchEvent(new Event('reset'));
    });
    check('WebXR pausa se a origem mudar', await panel.isHidden());
    await page.evaluate(() => { window.__found = true; });
    await panel.waitFor();
    check('WebXR mede a mesa de novo após reset', await status.isHidden());
    await page.evaluate(() => { window.__found = false; });
    await page.locator('[data-xr-replace]').tap();
    await page.locator('[data-xr-fix]').tap();
    check('WebXR aproxima somente por solicitação e avisa sobre a estimativa',
      await panel.isVisible() && (await status.textContent()).includes('aproximada'));
    await page.locator('[data-xr-close]').tap();
    check('WebXR libera sessão e volta à ficha', await page.evaluate(() => window.__session.ended && window.__cancelled) &&
      await page.locator('.sheet__ar button').isVisible() && !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, assets } = await newPage(ANDROID_UA, () => {
      Object.defineProperty(navigator, 'xr', { value: {
        isSessionSupported: async () => true,
        requestSession: async () => { throw new DOMException('Permissão negada', 'NotAllowedError'); },
      } });
    });
    await page.locator('.card [data-android-ar="brasa-classico"]').tap();
    await page.locator('#sheetMedia model-viewer').waitFor();
    check('Recusa de permissão não causa segunda solicitação', !assets.some(path => path.includes('8thwall')) &&
      (await page.locator('.sheet__ar-note').first().textContent()).includes('permissão'));
    await context.close();
  }
  {
    const { page, context, errors } = await newPage(ANDROID_UA, manualCamera, '/#produto=x-bacon');
    page.on('console', msg => { if (msg.type() === 'warning' && msg.text().includes('[8th Wall]')) console.log(msg.text().slice(0, 200)); });
    await page.locator('.sheet__ar button').tap();
    const state = (value) => page.locator('.android-ar[data-ar-state="' + value + '"]').waitFor({ timeout: 45000 });
    await state('scanning');
    const snapshot = () => page.evaluate(() => {
      const { scene, camera } = XR8.Threejs.xrScene();
      const root = scene.children.find(c => c.isGroup);
      root.updateWorldMatrix(true, true);
      const base = root.position.clone().project(camera);
      let opacity;
      root.traverse(c => { if (c.isMesh && c.material.map && c.material.colorWrite && c.material.isMeshStandardMaterial) opacity = c.material.opacity; });
      return { opacity, visible: root.visible, position: root.position.toArray(), ndc: base.toArray(),
        yaw: root.rotation.y, scale: root.scale.x };
    });
    const preview = await snapshot();
    check('Sem pontos na mesa, o prato aparece sobre a câmera', preview.visible &&
      preview.ndc.every(v => Number.isFinite(v) && Math.abs(v) <= 1) &&
      !(await page.locator('.android-ar__preview').isVisible()));
    const box = await page.locator('.android-ar__camera').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const input = await context.newCDPSession(page);
    const touch = (type, points) => input.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x, y }]);
    await touch('touchMove', [{ x: x + 28, y }]);
    await touch('touchEnd', []);
    await page.waitForFunction(() => {
      const { camera, scene } = XR8.Threejs.xrScene();
      return scene.children.find(c => c.isGroup).position.clone().project(camera).x > .08;
    });
    check('Arraste da prévia em mesa lisa', (await snapshot()).ndc[0] > .08);
    check('Prévia com opacidade de 45%', preview.opacity === .45, preview.opacity);
    await page.locator('.android-ar__fix').waitFor();
    await page.locator('.android-ar__fix').evaluate(button => button.click());
    await state('placed');
    const manual = await snapshot();
    check('Fixação por aproximação, identificada e totalmente opaca', manual.visible && manual.opacity === 1 &&
      (await page.locator('.android-ar__status').textContent()).includes('aproximada'));
    await page.locator('.android-ar__reposition').evaluate(button => button.click());
    await state('scanning');
    check('Reposicionar restaura a transparência', (await snapshot()).opacity === .45);
    await page.evaluate(() => { window.__mapped = true; });
    await state('placed');
    const first = await snapshot();
    check('Prato apoiado sem toque extra na superfície medida', first.visible && Math.abs(first.position[1] - 0.55) < .002);
    check('Modelo opaco na mesa, com limite de tamanho', first.opacity === 1 && first.scale > 0 && first.scale <= 1, first.scale);
    await touch('touchStart', [{ x, y }]);
    await touch('touchMove', [{ x: x + 48, y }]);
    await touch('touchEnd', []);
    const placed = await snapshot();
    check('Arraste mantém a altura da mesa', placed.position[0] > first.position[0] + .01 && placed.position[1] === first.position[1]);
    await touch('touchStart', [{x:x-35,y,id:0}, {x:x+35,y,id:1}]);
    await touch('touchMove', [{x:x-35,y:y-22,id:0}, {x:x+35,y:y+22,id:1}]);
    await touch('touchEnd', []);
    const rotated = await snapshot();
    check('Giro com dois dedos mantém a escala', Math.abs(rotated.yaw - placed.yaw) > .15 && rotated.scale === first.scale);
    await page.evaluate(() => { window.__cameraX = 0.1; });
    await page.waitForFunction(() => window.__appliedX === 0.1);
    const shifted = await snapshot();
    check('A câmera se desloca e o prato preserva as coordenadas na mesa',
      JSON.stringify(shifted.position) === JSON.stringify(placed.position) && shifted.ndc[0] < placed.ndc[0] - 0.1);
    await page.evaluate(() => {
      // Uma perda de um quadro, independentemente da velocidade da GPU do teste.
      const dialog = document.querySelector('.android-ar');
      const observer = new MutationObserver(() => {
        if (dialog.dataset.arState === 'lost') {
          window.__briefLoss = true;
          window.__lost = false;
          observer.disconnect();
        }
      });
      observer.observe(dialog, { attributes: true });
      window.__lost = true;
    });
    await page.waitForFunction(() => window.__briefLoss);
    await state('placed');
    check('Recupera a posição ao reconhecer a mesa', JSON.stringify((await snapshot()).position) === JSON.stringify(placed.position));
    await page.evaluate(() => { window.__mapped = false; window.__lost = true; });
    await state('lost');
    await page.waitForTimeout(1900);
    const paused = await snapshot();
    check('Perda prolongada mantém a última projeção e não volta à prévia',
      paused.visible && Math.abs(paused.ndc[0] - shifted.ndc[0]) < .001 &&
      await page.locator('.android-ar[data-ar-state="lost"]').isVisible());
    await page.evaluate(() => { window.__mapped = true; window.__lost = false; });
    await state('placed');
    check('Recupera a posição e o giro após perda prolongada',
      JSON.stringify((await snapshot()).position) === JSON.stringify(placed.position) &&
      Math.abs((await snapshot()).yaw - rotated.yaw) < .001);
    await page.evaluate(() => { window.__mapped = false; });
    await page.locator('.android-ar__reposition').tap({ timeout: 90000 });
    await state('scanning');
    check('Só volta à prévia quando o cliente pede', (await snapshot()).visible);
    check('Android usa a câmera traseira', await page.evaluate(() => window.__direction === 'environment'));
    await page.getByRole('button', { name: 'Sair', exact: true }).tap({ timeout: 90000 });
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
    await page.locator('.sheet__ar [data-open-ar="x-bacon"]').tap();
    await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded, null, { timeout: 90000 });
    const viewer = page.locator('model-viewer');
    const attrs = await viewer.evaluate(m => ['ar-modes', 'ar-scale', 'ar-placement', 'src'].map(a => m.getAttribute(a)));
    check('Quick Look recebe o prato original com escala fixa', JSON.stringify(attrs) === JSON.stringify(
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
}
process.exitCode = Number(failures > 0);
