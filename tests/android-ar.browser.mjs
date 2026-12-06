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
  process.exit(0);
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

async function newPage(userAgent, init, routePath = '/') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, userAgent, permissions: ['camera'],
  });
  await context.route((u) => !u.href.startsWith(base), (route) => route.abort());
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + routePath);
  await page.waitForSelector('.card');
  return { page, context, errors };
}

const cardAr = '.card button[data-android-ar="x-bacon"]';
const sheetAr = '#modalContent button[data-android-ar="x-bacon"]';
async function state(page, value) {
  const dialog = page.locator('.android-ar');
  await dialog.and(page.locator(`[data-ar-state="${value}"]`)).waitFor({ timeout: 20000 }).catch(async (error) => {
    const current = await page.evaluate(() => {
      const element = document.querySelector('.android-ar');
      return element ? `${element.dataset.arState} · ${element.textContent.trim()}` : 'sessão fechada';
    });
    throw new Error(`Estado esperado ${value}, atual ${current}`, { cause: error });
  });
}
const exit = (page) => page.getByRole('button', { name: 'Sair', exact: true }).tap();

async function touchDrag(page, from, to, whileHeld, release = 'touchEnd') {
  const canvas = await page.locator('.android-ar__camera').boundingBox();
  const client = await page.context().newCDPSession(page);
  const send = (type, point) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: point ? [{ x: canvas.x + point.x * canvas.width, y: canvas.y + point.y * canvas.height, id: 1 }] : [],
  });
  try {
    await send('touchStart', from);
    for (const progress of [0.25, 0.5, 0.75, 1]) {
      await send('touchMove', {
        x: from.x + (to.x - from.x) * progress,
        y: from.y + (to.y - from.y) * progress,
      });
    }
    await whileHeld?.();
    await send(release);
  } finally {
    await client.detach();
  }
}

async function cameraFrames(page) {
  return page.evaluate(async () => {
    const name = 'test-camera-frames';
    const canvas = document.querySelector('.android-ar__camera');
    const viewport = canvas.parentElement;
    const gl = window.XR8.Threejs.xrScene().renderer.getContext();
    const pixel = new Uint8Array(4);
    let sample;
    let stableFrames = 0;
    let timer;
    try {
      return await new Promise((resolve) => {
        timer = setTimeout(() => resolve({ ok: false, ...sample }), 8000);
        window.XR8.addCameraPipelineModule({
          name,
          onRender() {
            const { clientWidth, clientHeight } = viewport;
            const ratio = Math.min(window.devicePixelRatio, 1.5);
            const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
            gl.readPixels(Math.floor(w * 0.2), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            sample = {
              viewport: [clientWidth, clientHeight],
              canvas: [canvas.clientWidth, canvas.clientHeight],
              buffer: [w, h],
              pixel: Array.from(pixel),
            };
            const correctSize = canvas.clientWidth === clientWidth && canvas.clientHeight === clientHeight &&
              w === Math.round(clientWidth * ratio) && h === Math.round(clientHeight * ratio);
            const visibleCamera = pixel[3] > 0 && Math.max(pixel[0], pixel[1], pixel[2]) > 15;
            stableFrames = correctSize && visibleCamera ? stableFrames + 1 : 0;
            if (stableFrames >= 5) resolve({ ok: true, ...sample });
          },
        });
      });
    } finally {
      clearTimeout(timer);
      window.XR8.removeCameraPipelineModule(name);
    }
  });
}

async function burgerVisibleAt(page, heightFraction, translucent = false) {
  return page.evaluate(async ({ heightFraction, translucent }) => {
    const name = 'test-burger-render';
    const gl = window.XR8.Threejs.xrScene().renderer.getContext();
    const width = 60;
    const height = 100;
    const pixels = new Uint8Array(width * height * 4);
    const background = new Uint8Array(4);
    let timer;
    try {
      return await new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), 8000);
        window.XR8.addCameraPipelineModule({
          name,
          onRender() {
            gl.readPixels(Math.floor(gl.drawingBufferWidth * 0.2), Math.floor(gl.drawingBufferHeight * heightFraction),
              1, 1, gl.RGBA, gl.UNSIGNED_BYTE, background);
            gl.readPixels(Math.floor(gl.drawingBufferWidth / 2) - width / 2,
              Math.floor(gl.drawingBufferHeight * heightFraction) - height / 2,
              width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            let burgerPixels = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              const matches = translucent
                ? pixels[i] > background[0] + 12 && pixels[i + 1] > background[1] * 0.65
                : pixels[i] > pixels[i + 1] + 20;
              if (pixels[i + 3] > 0 && matches) burgerPixels++;
            }
            if (burgerPixels > 100) resolve(true);
          },
        });
      });
    } finally {
      clearTimeout(timer);
      window.XR8.removeCameraPipelineModule(name);
    }
  }, { heightFraction, translucent });
}

async function captureFixture(deny = false) {
  if (!window.DeviceOrientationEvent || !window.DeviceMotionEvent || !navigator.mediaDevices) return;
  Object.defineProperty(navigator, 'xr', { configurable: true, value: undefined });
  window.__stream = null;
  window.__cameraRequests = [];
  window.__cameraOrigins = [];
  window.__cameraReconfigurations = 0;
  window.addEventListener('xrloaded', () => {
    const addModules = window.XR8.addCameraPipelineModules.bind(window.XR8);
    window.XR8.addCameraPipelineModules = (modules) => {
      const session = modules.find(({ name }) => name === 'cardapio-android-ar');
      if (session) {
        window.__simulateEngineError = session.onException;
        const start = session.onStart;
        session.onStart = (...args) => {
          const controller = window.XR8.XrController;
          const sync = controller.updateCameraProjectionMatrix;
          controller.updateCameraProjectionMatrix = (params) => {
            window.__cameraOrigins.push(params.origin.y);
            return sync.call(controller, params);
          };
          try { start(...args); }
          finally { controller.updateCameraProjectionMatrix = sync; }
        };
      }
      return addModules(modules);
    };
  }, { once: true });
  for (const sensor of [DeviceOrientationEvent, DeviceMotionEvent]) {
    Object.defineProperty(sensor, 'requestPermission', { configurable: true, value: async () => 'granted' });
  }
  setInterval(() => {
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 55, gamma: 0 }));
    dispatchEvent(new DeviceMotionEvent('devicemotion', {
      acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: { x: 0, y: 7, z: 7 },
      rotationRate: { alpha: 0, beta: 0, gamma: 0 },
      interval: 25,
    }));
  }, 25);
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async ({ video }) => {
    window.__cameraRequests.push(video.facingMode?.exact);
    if (deny) throw new DOMException('Câmera bloqueada pelo teste', 'NotAllowedError');
    // A câmera virtual do Chromium não tem o atributo físico de câmera traseira.
    const { facingMode, ...constraints } = video;
    window.__stream = await capture({ video: constraints });
    for (const track of window.__stream.getVideoTracks()) {
      const applyConstraints = track.applyConstraints.bind(track);
      track.applyConstraints = (...args) => {
        window.__cameraReconfigurations++;
        return applyConstraints(...args);
      };
    }
    return window.__stream;
  };
}

function renderingFixture() {
  window.__tracking = 'INITIALIZING';
  navigator.mediaDevices.getUserMedia = async () => {
    const source = document.createElement('canvas');
    source.width = 960;
    source.height = 720;
    const ctx = source.getContext('2d');
    ctx.fillStyle = '#00b500';
    ctx.fillRect(0, 0, source.width, source.height);
    const stream = source.captureStream(30);
    const interval = setInterval(() => {
      if (stream.getVideoTracks()[0].readyState === 'ended') clearInterval(interval);
      else ctx.fillRect(0, 0, source.width, source.height);
    }, 33);
    return stream;
  };
  window.addEventListener('xrloaded', () => {
    const addModules = window.XR8.addCameraPipelineModules.bind(window.XR8);
    window.XR8.addCameraPipelineModules = (modules) => {
      const session = modules.find(({ name }) => name === 'cardapio-android-ar');
      const onUpdate = session.onUpdate;
      const t = window.THREE;
      const camera = new t.PerspectiveCamera(55, 390 / 844, 0.01, 15);
      camera.position.set(0, 1.35, 0.55);
      camera.lookAt(0, 0.78, 0);
      const points = [-0.055, 0, 0.055].flatMap((x, i) =>
        [-0.055, 0, 0.055].map((z, j) => ({ id: i * 3 + j, position: { x, y: 0.78, z } })));
      session.onUpdate = (args) => {
        const sceneCamera = window.XR8.Threejs.xrScene().camera;
        sceneCamera.position.copy(camera.position);
        sceneCamera.quaternion.copy(camera.quaternion);
        sceneCamera.projectionMatrix.copy(camera.projectionMatrix);
        sceneCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        const normal = window.__tracking === 'NORMAL';
        const batch = Math.floor(performance.now() / 220) % 3;
        onUpdate({ ...args, processCpuResult: { reality: {
          position: camera.position,
          intrinsics: camera.projectionMatrix.elements,
          trackingStatus: normal ? 'NORMAL' : 'LIMITED',
          trackingReason: normal ? 'UNSPECIFIED' : window.__tracking,
          worldPoints: normal ? points.slice(batch * 3, batch * 3 + 3) : [],
        } } });
      };
      addModules(modules);
    };
  }, { once: true });
}

try {
  // Binário oficial, câmera virtual do navegador, GLB e ciclo de vida reais do app.
  {
    const { page, context, errors } = await newPage(ANDROID_UA, captureFixture);
    const requests = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    check('Android não pede câmera nem carrega o motor antes do toque', await page.evaluate(() => !window.XR8 && window.__cameraRequests.length === 0));
    const modelRequest = page.waitForRequest((r) => new URL(r.url()).pathname === '/models/x-bacon/model.glb');
    await page.route('**/external/8thwall/1.0.0/xr-slam.js', async (route) => {
      await modelRequest;
      await route.continue();
    }, { times: 1 });
    for (const selector of [cardAr, sheetAr]) {
      if (selector === sheetAr) await page.locator('.card [data-details="x-bacon"]').tap();
      const glb = page.waitForResponse((r) => new URL(r.url()).pathname === '/models/x-bacon/model.glb');
      await page.locator(selector).tap();
      const modelResponse = await glb;
      check('Android recebe o GLB versionado do X-Bacon', modelResponse.ok() && modelResponse.url().endsWith('/model.glb?v=2'));
      await page.waitForFunction(() =>
        ['scanning', 'preview'].includes(document.querySelector('.android-ar')?.dataset.arState));
      check('Android ativa o pipeline, solicita câmera traseira e esconde o cardápio', await page.evaluate(() =>
        window.__stream?.getVideoTracks()[0].readyState === 'live' && window.__cameraRequests.every((mode) => mode === 'environment') &&
        document.fullscreenElement?.matches('.android-ar__view') &&
        getComputedStyle(document.querySelector('#app')).visibility === 'hidden' &&
        getComputedStyle(document.querySelector('[vw]')).visibility === 'hidden' &&
        document.querySelectorAll('.android-ar button').length === 1 &&
        !document.querySelector('.viewer.is-open')));
      check('O XR8 recebe uma origem inicial com altura positiva', await page.evaluate(() =>
        window.__cameraOrigins.length > 0 && window.__cameraOrigins.at(-1) > 0));
      check('A tela normal não exibe indicadores de diagnóstico', (await page.locator('.android-ar__diagnostics').count()) === 0);
      const portrait = await cameraFrames(page);
      check('Câmera renderiza pixels e mantém o tamanho em uma tela Android DPR 3', portrait.ok, JSON.stringify(portrait));
      check('A sessão preserva a configuração original da câmera', await page.evaluate(() => window.__cameraReconfigurations === 0));
      if (selector === cardAr) {
        await page.setViewportSize({ width: 844, height: 390 });
        const landscape = await cameraFrames(page);
        check('Câmera continua visível após trocar o tamanho da tela', landscape.ok && landscape.viewport[0] > landscape.viewport[1], JSON.stringify(landscape));
        await page.setViewportSize({ width: 390, height: 844 });
      }
      await exit(page);
      await page.waitForFunction(() => !document.fullscreenElement);
      check('Sair libera a câmera, remove a sessão e restaura o foco', await page.evaluate((selector) =>
        window.__stream.getTracks().every((track) => track.readyState === 'ended') &&
        !document.querySelector('.android-ar') && document.activeElement.matches(selector) &&
        getComputedStyle(document.querySelector('#app')).visibility === 'visible', selector));
    }
    check('Motor e módulo SLAM vieram da origem do cardápio', ['xr.js', 'xr-slam.js'].every((file) =>
      requests.includes('/external/8thwall/1.0.0/' + file)));
    check('O GLB começa a carregar antes de o SLAM terminar de baixar', Boolean(await modelRequest));
    check('Android com o binário oficial sem erros JavaScript', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    const { page, context } = await newPage(ANDROID_UA, captureFixture, '/?ar-diagnostico=1');
    await page.locator(cardAr).tap();
    await state(page, 'scanning');
    check('O link antigo de diagnóstico também abre sem estatísticas', (await page.locator('.android-ar pre').count()) === 0);

    await page.evaluate(() => window.__simulateEngineError(new Error('Falha de inicialização controlada')));
    await state(page, 'error');
    check('Um erro do motor encerra a captura e mostra apenas o aviso de falha', await page.evaluate(() =>
      window.__stream.getTracks().every((track) => track.readyState === 'ended') &&
      !document.querySelector('.android-ar a, .android-ar pre') &&
      document.querySelector('.android-ar__status').textContent.includes('Não foi possível iniciar')));
    await exit(page);
    await context.close();
  }

  // Mesmo GLB e renderer oficiais, com lotes pequenos de pontos e cor de fundo controlados.
  {
    const { page, context, errors } = await newPage(ANDROID_UA, {
      content: `(${captureFixture})(); (${renderingFixture})();`,
    });
    const camera = page.locator('.android-ar__camera');
    const hint = page.locator('.android-ar__status');
    await page.locator(cardAr).tap();
    await state(page, 'scanning');
    check('O GLB claro aparece no centro com a câmera visível através dele', await burgerVisibleAt(page, 0.5, true));
    check('A tela de RA tem só o botão de sair e nenhuma mira', await page.evaluate(() =>
      !document.querySelector('.android-ar__aim, .android-ar__place') && document.querySelectorAll('.android-ar button').length === 1));
    await camera.tap();
    await state(page, 'scanning');
    check('Em calibração, o app orienta o gesto e o movimento', /Arraste.*devagar/.test(await hint.textContent()));
    await page.evaluate(() => { window.__tracking = 'NOT_ENOUGH_TEXTURE'; });
    await page.waitForFunction(() => document.querySelector('.android-ar__status').textContent.includes('guardanapo'));
    check('O motivo do rastreamento limitado atualiza a orientação', /com textura/.test(await hint.textContent()));

    await page.evaluate(() => { window.__tracking = 'NORMAL'; });
    await state(page, 'preview');
    await camera.tap();
    await state(page, 'preview');
    await touchDrag(page, { x: 0.5, y: 0.5 }, { x: 0.54, y: 0.445 }, () => state(page, 'dragging'));
    await state(page, 'placed');
    check('Pontos de quadros diferentes sustentam a posição e o GLB aparece no WebGL', await burgerVisibleAt(page, 0.54));
    check('O GLB opaco recebe sombra no ponto arrastado fora do centro', await page.evaluate(() => {
      const anchor = window.XR8.Threejs.xrScene().scene.children.find((child) => child.isGroup);
      const model = anchor.children.find((child) => child.isGroup);
      const shadow = anchor.children.find((child) => child.geometry?.type === 'PlaneGeometry');
      return anchor.visible && anchor.position.x > 0.005 && Math.abs(anchor.position.y - 0.78) < 0.001 &&
        model?.getObjectByProperty('isMesh', true)?.material.opacity === 1 && shadow?.material.transparent;
    }));
    await exit(page);
    check('Fluxo com GLB renderizado sem erros JavaScript', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    const { page, context } = await newPage(ANDROID_UA, {
      content: `(${captureFixture})(true)`,
    });
    await page.locator(cardAr).tap();
    await state(page, 'error');
    check('Permissão negada informa como liberar a câmera', /permissão de câmera/.test(await page.locator('.android-ar__status').textContent()));
    await exit(page);
    await context.close();
  }

  {
    const { page, context } = await newPage(ANDROID_UA, captureFixture);
    await page.route((u) => u.pathname === '/models/x-bacon/model.glb', (route) => route.fulfill({ status: 404 }));
    await page.locator(cardAr).tap();
    await state(page, 'error');
    check('GLB indisponível informa erro e libera a câmera', await page.evaluate(() =>
      document.querySelector('.android-ar__status').textContent.includes('modelo 3D') &&
      (!window.__stream || window.__stream.getTracks().every((track) => track.readyState === 'ended'))));
    await exit(page);
    await context.close();
  }

  // Pontos e poses controlados para verificar a lógica do app em dist/.
  {
    const { page, context } = await newPage(ANDROID_UA, () => {
      for (const sensor of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
        if (sensor) Object.defineProperty(sensor, 'requestPermission', { configurable: true, value: async () => 'granted' });
      }
      let module;
      let frame;
      let rendererDisposed = false;
      const fixture = window.__fixture = {
        phase: 'no-points',
        inspect: () => {
          const anchor = fixture.view.scene.children.find((child) => child.isGroup);
          return { visible: anchor?.visible, pos: anchor?.position.toArray(), yaw: anchor?.rotation.y };
        },
        grabPoint: () => {
          const { camera, scene } = fixture.view;
          const model = scene.children.find((child) => child.isGroup).children.find((child) => child.isGroup);
          const t = window.THREE;
          model.updateWorldMatrix(true, true);
          const point = new t.Box3().setFromObject(model).getCenter(new t.Vector3()).project(camera);
          return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
        },
        cleaned: () => rendererDisposed && !module && !window.THREE,
      };
      window.XR8 = {
        loadChunk: async () => {},
        XrConfig: { device: () => ({ MOBILE: 'mobile' }), camera: () => ({ BACK: 'back' }) },
        XrDevice: { isDeviceBrowserCompatible: () => true },
        XrController: { configure: () => {}, pipelineModule: () => ({}), updateCameraProjectionMatrix: () => {} },
        GlTextureRenderer: { pipelineModule: () => ({}) },
        Threejs: { pipelineModule: () => ({}), xrScene: () => fixture.view },
        addCameraPipelineModules(modules) { module = modules.at(-1); },
        clearCameraPipelineModules() { module = null; },
        stop() { cancelAnimationFrame(frame); },
        run({ canvas }) {
          const t = window.THREE;
          const camera = new t.PerspectiveCamera(55, canvas.clientWidth / canvas.clientHeight, 0.01, 15);
          fixture.view = {
            camera, scene: new t.Scene(),
            renderer: { dispose() { rendererDisposed = true; }, setSize() {} },
          };
          module.onStart();
          function tick() {
            const phase = fixture.phase;
            camera.position.set(phase === 'moving' ? 0.2 : 0, 1.35, 0.55);
            camera.lookAt(0, 0.78, 0);
            camera.updateMatrixWorld();
            const grid = [-0.11, -0.055, 0, 0.055, 0.11];
            const points = grid.flatMap((x, i) => grid.map((z, j) => ({
              id: i * grid.length + j + (phase === 'new-map' ? 100 : 0), confidence: 1, position: { x, y: 0.78, z },
            })));
            module.onUpdate({ processCpuResult: { reality: {
              position: camera.position,
              intrinsics: camera.projectionMatrix.elements,
              trackingStatus: phase === 'lost' ? 'LIMITED' : 'NORMAL',
              worldPoints: phase === 'no-points' ? [] : points,
            } } });
            frame = requestAnimationFrame(tick);
          }
          frame = requestAnimationFrame(tick);
        },
      };
    });
    const arCamera = page.locator('.android-ar__camera');
    await page.locator(cardAr).tap();
    await state(page, 'preview');
    await touchDrag(page, { x: 0.08, y: 0.25 }, { x: 0.6, y: 0.55 });
    await state(page, 'preview');
    await touchDrag(page, { x: 0.5, y: 0.5 }, { x: 0.65, y: 0.62 }, () => state(page, 'seeking'));
    check('Arrastar sem apoio move a prévia sem criar uma âncora', await page.evaluate(() => !window.__fixture.inspect().visible));

    await page.evaluate(() => { window.__fixture.phase = 'surface'; });
    await touchDrag(page, { x: 0.65, y: 0.62 }, { x: 0.51, y: 0.445 }, () => state(page, 'dragging'));
    await state(page, 'placed');
    const firstAnchor = await page.evaluate(() => window.__fixture.inspect());
    check('Soltar confirma a altura medida da mesa', firstAnchor.visible && Math.abs(firstAnchor.pos[1] - 0.78) < 0.001);

    let from = await page.evaluate(() => window.__fixture.grabPoint());
    await touchDrag(page, from, { x: from.x + 0.12, y: from.y }, () => state(page, 'dragging'));
    await state(page, 'placed');
    const anchor = await page.evaluate(() => window.__fixture.inspect());
    check('É possível pegar e arrastar novamente para outro ponto medido', anchor.pos[0] > firstAnchor.pos[0] + 0.02);
    from = await page.evaluate(() => window.__fixture.grabPoint());
    await touchDrag(page, from, { x: 0.94, y: 0.8 }, () => state(page, 'seeking'));
    await state(page, 'placed');
    check('Soltar fora do apoio restaura a posição anterior', JSON.stringify(anchor) === JSON.stringify(await page.evaluate(() => window.__fixture.inspect())));
    await touchDrag(page, from, { x: from.x - 0.1, y: from.y }, () => state(page, 'dragging'), 'touchCancel');
    await state(page, 'placed');
    check('O cancelamento do toque preserva a posição anterior', JSON.stringify(anchor) === JSON.stringify(await page.evaluate(() => window.__fixture.inspect())));

    await page.evaluate(() => { window.__fixture.phase = 'moving'; });
    await arCamera.tap({ position: { x: 130, y: 440 } });
    const afterMove = await page.evaluate(() => window.__fixture.inspect());
    check('Mover a câmera e tocar de novo preservam a transformação original', JSON.stringify(anchor) === JSON.stringify(afterMove));

    await page.evaluate(() => { window.__fixture.phase = 'lost'; });
    await state(page, 'recovering');
    await page.evaluate(() => { window.__fixture.phase = 'new-map'; });
    await arCamera.tap();
    check('Perda de rastreamento e mapa diferente mantêm o modelo oculto', await page.evaluate(() => !window.__fixture.inspect().visible));
    await page.evaluate(() => { window.__fixture.phase = 'surface'; });
    await state(page, 'placed');
    check('Recuperar o mesmo mapa restaura a transformação', JSON.stringify(anchor) === JSON.stringify(await page.evaluate(() => window.__fixture.inspect())));
    await exit(page);
    check('Sair descarta a cena e o pipeline', await page.evaluate(() => window.__fixture.cleaned()));
    await context.close();
  }

  {
    const { page, context, errors } = await newPage(IOS_UA);
    const xrRequests = [];
    page.on('request', (r) => { if (r.url().includes('8thwall')) xrRequests.push(r.url()); });
    check('iPhone não oferece botão Android', (await page.locator('[data-android-ar]').count()) === 0);
    await page.locator('.card [data-details="x-bacon"]').tap();
    await page.locator('[data-open-ar="x-bacon"]').tap();
    const mv = page.locator('.viewer.is-open model-viewer');
    await mv.waitFor({ state: 'attached' });
    const attrs = await mv.evaluate((model) =>
      ['ar-modes', 'ar-scale', 'ar-placement', 'src'].map((attr) => model.getAttribute(attr)));
    check('iPhone mantém Quick Look e o GLB anterior', JSON.stringify(attrs) === JSON.stringify(['quick-look', 'fixed', 'floor', '/models/x-bacon/model.glb?v=2']));
    check('iPhone não carrega 8th Wall nem tem erros JavaScript', xrRequests.length === 0 && errors.length === 0);
    await context.close();
  }

  /* ---- VLibras ---- */
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
    await context.route((u) => !u.href.startsWith(base) && !u.href.startsWith('https://vlibras.gov.br/'), (route) => route.abort());
    const page = await context.newPage();
    let scriptHits = 0;
    await context.route('https://vlibras.gov.br/app/vlibras-plugin.js', (route) => {
      scriptHits++;
      route.fulfill({ contentType: 'text/javascript', body: `window.VLibras={Widget:function(root){window.__vl=(window.__vl||0)+1;window.__vlRoot=root;var b=document.querySelector('[vw-access-button]');var w=document.querySelector('[vw-plugin-wrapper]');w.style.cssText='display:none;position:fixed;right:0;top:0;width:280px;height:100vh;background:#223';if(b){b.setAttribute('data-ready','1');b.style.cssText='position:fixed;right:0;top:50%;width:48px;height:48px;background:#06f';b.addEventListener('click',function(){w.style.display=w.style.display==='none'?'block':'none'})}}};` });
    });
    await page.goto(base + '/');
    await page.waitForFunction(() => window.__vl === 1, null, { timeout: 15000 });
    check('VLibras: carrega um único widget oficial', scriptHits === 1 && (await page.locator('[vw]').count()) === 1);
    await page.click('[vw-access-button]');
    await page.waitForFunction(() => !document.getElementById('vlibrasClose').hidden);
    await page.click('#vlibrasClose');
    await page.waitForFunction(() => document.getElementById('vlibrasClose').hidden);
    check('VLibras: abre e fecha', true);
    await context.close();
  }

} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes de navegador com câmera e rastreamento controlados');
process.exitCode = Number(failures > 0);
