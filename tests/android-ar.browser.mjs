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

const scanGuide = 'Aponte seu smartphone para baixo em um espaço vazio e mova-o lentamente pelo local.';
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
const confirm = (page) => page.getByRole('button', { name: 'DEIXAR NA MESA', exact: true });

async function guidanceAtTop(page) {
  return page.evaluate(() => {
    const hint = document.querySelector('.android-ar__status').getBoundingClientRect();
    const exit = document.querySelector('.android-ar__exit').getBoundingClientRect();
    return hint.height > 0 && hint.top >= 0 && hint.top < innerHeight * 0.12 &&
      hint.right <= exit.left && exit.right <= innerWidth && hint.bottom < innerHeight / 2;
  });
}

async function grabPoint(page) {
  return page.evaluate(() => {
    const { scene, camera } = window.XR8.Threejs.xrScene();
    const model = scene.children.find((child) => child.isGroup).children.find((child) => child.isGroup);
    const t = window.THREE;
    model.updateWorldMatrix(true, true);
    const point = new t.Box3().setFromObject(model).getCenter(new t.Vector3()).project(camera);
    return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
  });
}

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

async function burgerVisible(page, point) {
  return page.evaluate(async ({ point }) => {
    const name = 'test-burger-render';
    const gl = window.XR8.Threejs.xrScene().renderer.getContext();
    const width = 150;
    const height = 210;
    const pixels = new Uint8Array(width * height * 4);
    const anchor = window.XR8.Threejs.xrScene().scene.children.find((child) => child.isGroup);
    let timer;
    try {
      return await new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), 8000);
        window.XR8.addCameraPipelineModule({
          name,
          onRender() {
            if (!anchor.visible) return;
            gl.readPixels(Math.floor(gl.drawingBufferWidth * point.x) - width / 2,
              Math.floor(gl.drawingBufferHeight * (1 - point.y)) - height / 2,
              width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            let burgerPixels = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              if (pixels[i + 3] > 0 && pixels[i] > pixels[i + 1] + 20) burgerPixels++;
            }
            resolve(burgerPixels > 100);
          },
        });
      });
    } finally {
      clearTimeout(timer);
      window.XR8.removeCameraPipelineModule(name);
    }
  }, { point });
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
      const onRender = session.onRender;
      const t = window.THREE;
      const camera = new t.PerspectiveCamera(55, 390 / 844, 0.01, 15);
      camera.position.set(0, 1.35, 0.55);
      camera.lookAt(0, 0.78, 0);
      const grid = [-0.11, -0.055, 0, 0.055, 0.11];
      const points = grid.flatMap((x, i) => grid.map((z, j) => ({ id: i * grid.length + j, position: { x, y: 0.78, z } })));
      session.onUpdate = (args) => {
        const sceneCamera = window.XR8.Threejs.xrScene().camera;
        if (window.__orbitAngle != null) {
          const angle = window.__orbitAngle * Math.PI / 180;
          camera.position.set(Math.sin(angle) * 0.55, 1.2, Math.cos(angle) * 0.55);
          camera.lookAt(0, 0.82, 0);
          window.__renderAngle = window.__orbitAngle;
        }
        sceneCamera.position.copy(camera.position);
        sceneCamera.quaternion.copy(camera.quaternion);
        sceneCamera.projectionMatrix.copy(camera.projectionMatrix);
        sceneCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        const normal = window.__tracking === 'NORMAL';
        const batch = Math.floor(performance.now() / 160) % grid.length;
        onUpdate({ ...args, processCpuResult: { reality: {
          position: camera.position,
          intrinsics: camera.projectionMatrix.elements,
          trackingStatus: normal ? 'NORMAL' : 'LIMITED',
          trackingReason: normal ? 'UNSPECIFIED' : window.__tracking,
          worldPoints: normal ? points.slice(batch * grid.length, (batch + 1) * grid.length) : [],
        } } });
      };
      session.onRender = () => {
        onRender();
        if (window.__firstCameraFrame || !document.querySelector('.android-ar[data-camera-ready="true"]')) return;
        const { renderer, scene } = window.XR8.Threejs.xrScene();
        const gl = renderer.getContext();
        const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
        const regionWidth = Math.floor(width / 2);
        const regionHeight = Math.floor(height / 2);
        const pixels = new Uint8Array(regionWidth * regionHeight * 4);
        const background = new Uint8Array(4);
        gl.readPixels(Math.floor(width / 4), Math.floor(height / 4), regionWidth, regionHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.readPixels(Math.floor(width * 0.15), Math.floor(height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, background);
        let colored = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] <= pixels[i + 1] + 20) continue;
          colored++;
        }
        window.__firstCameraFrame = {
          colored,
          camera: background[1] > 50, tracked: window.__tracking === 'NORMAL',
          anchored: scene.children.find((child) => child.isGroup).visible,
        };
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
    check('Android não pede câmera antes do toque', await page.evaluate(() => window.__cameraRequests.length === 0));
    const modelRequest = page.waitForRequest((r) => new URL(r.url()).pathname === '/models/x-bacon/model.glb');
    await page.route('**/external/8thwall/1.0.0/xr-slam.js', async (route) => {
      await modelRequest;
      await route.continue();
    }, { times: 1 });
    for (const selector of [cardAr, sheetAr]) {
      const glb = page.waitForResponse((r) => new URL(r.url()).pathname === '/models/x-bacon/model.glb');
      if (selector === sheetAr) {
        await page.locator('.card [data-details="x-bacon"]').tap();
        await glb;
        check('A ficha prepara o GLB antes de abrir a câmera', await page.evaluate(() =>
          window.__stream?.getTracks().every((track) => track.readyState === 'ended')));
      }
      await page.locator(selector).tap();
      const modelResponse = await glb;
      check('Android recebe o GLB versionado do X-Bacon', modelResponse.ok() && modelResponse.url().endsWith('/model.glb?v=2'));
      await page.locator('.android-ar[data-camera-ready="true"]').waitFor();
      check('Android ativa o pipeline, solicita câmera traseira e esconde o cardápio', await page.evaluate(() =>
        window.__stream?.getVideoTracks()[0].readyState === 'live' && window.__cameraRequests.every((mode) => mode === 'environment') &&
        document.fullscreenElement?.matches('.android-ar__view') &&
        getComputedStyle(document.querySelector('#app')).visibility === 'hidden' &&
        getComputedStyle(document.querySelector('[vw]')).visibility === 'hidden' &&
        !document.querySelector('.viewer.is-open')));
      check('O XR8 recebe uma origem inicial com altura positiva', await page.evaluate(() =>
        window.__cameraOrigins.length > 0 && window.__cameraOrigins.at(-1) > 0));
      check('A tela normal não exibe indicadores de diagnóstico', (await page.locator('.android-ar__diagnostics').count()) === 0);
      check('Orientação no topo ao lado de Sair em retrato', await guidanceAtTop(page));
      const portrait = await cameraFrames(page);
      check('Câmera renderiza pixels e mantém o tamanho em uma tela Android DPR 3', portrait.ok, JSON.stringify(portrait));
      check('A sessão preserva a configuração original da câmera', await page.evaluate(() => window.__cameraReconfigurations === 0));
      if (selector === cardAr) {
        await page.setViewportSize({ width: 844, height: 390 });
        const landscape = await cameraFrames(page);
        check('Orientação no topo ao lado de Sair em paisagem', await guidanceAtTop(page));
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
    check('As duas sessões reutilizam o respectivo GLB preparado sem duplicar pedidos',
      requests.filter((url) => url === '/models/x-bacon/model.glb').length === 2);
    check('Android com o binário oficial sem erros JavaScript', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    const { page, context } = await newPage(ANDROID_UA, captureFixture, '/?ar-diagnostico=1');
    await page.locator(cardAr).tap();
    await page.locator('.android-ar[data-camera-ready="true"]').waitFor();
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
    let releaseGlb;
    const delayedGlb = new Promise((resolve) => { releaseGlb = resolve; });
    await page.route((url) => url.pathname === '/models/x-bacon/model.glb', async (route) => {
      await delayedGlb;
      await route.continue();
    });
    const hint = page.locator('.android-ar__status');
    await page.locator(cardAr).tap();
    await state(page, 'scanning');
    check('O toque já apresenta a orientação para abaixar o smartphone', await hint.textContent() === scanGuide);
    await page.waitForFunction(() => window.__firstCameraFrame);
    const first = await page.evaluate(() => window.__firstCameraFrame);
    check('A câmera abre enquanto o GLB ainda carrega, apenas com a orientação e Sair',
      first.camera && first.colored === 0 && !first.tracked && !first.anchored && await confirm(page).isHidden() &&
      (await page.locator('.android-ar button:visible').count()) === 1, JSON.stringify(first));
    const modelResponse = page.waitForResponse((r) => new URL(r.url()).pathname === '/models/x-bacon/model.glb');
    releaseGlb();
    await modelResponse;
    await page.waitForFunction(() => window.XR8.Threejs.xrScene().scene.children
      .find((child) => child.isGroup)?.children.some((child) => child.isGroup && child.children.length));
    check('Carregar as texturas ainda deixa o produto oculto enquanto o rastreamento inicializa',
      await confirm(page).isHidden() && await page.evaluate(() =>
        !window.XR8.Threejs.xrScene().scene.children.find((child) => child.isGroup).visible));
    await page.evaluate(() => { window.__tracking = 'NOT_ENOUGH_TEXTURE'; });
    await page.waitForFunction(() => document.querySelector('.android-ar__status').textContent.includes('guardanapo'));
    check('O motivo do rastreamento limitado atualiza a orientação', /com textura/.test(await hint.textContent()));

    await page.evaluate(() => { window.__tracking = 'NORMAL'; });
    await state(page, 'ready');
    await page.evaluate(() => {
      document.querySelector('.android-ar__camera').addEventListener('pointerup', () => {
        window.__placedOnTap = document.querySelector('.android-ar').dataset.arState === 'placed';
      }, { once: true });
    });
    const surface = page.locator('.android-ar__camera');
    const rect = await surface.boundingBox();
    await surface.tap({ position: { x: rect.width * 0.56, y: rect.height * 0.5 } });
    await state(page, 'placed');
    check('Toque na região já medida posiciona no próprio evento', await page.evaluate(() => window.__placedOnTap));
    check('O toque único exibe o GLB original em cores', await burgerVisible(page, { x: 0.56, y: 0.46 }));
    const rendered = await page.evaluate(() => {
      const anchor = window.XR8.Threejs.xrScene().scene.children.find((child) => child.isGroup);
      const model = anchor.children.find((child) => child.isGroup);
      const shadow = anchor.children.find((child) => child.geometry?.type === 'PlaneGeometry');
      const mesh = model?.getObjectByProperty('isMesh', true);
      const t = window.THREE;
      const localWidth = new t.Box3().setFromObject(model.clone()).getSize(new t.Vector3()).x;
      return {
        visible: anchor.visible, x: anchor.position.x, y: anchor.position.y,
        width: localWidth * anchor.scale.x, opacity: mesh.material.opacity,
        mapsReady: ['map', 'normalMap', 'roughnessMap', 'aoMap'].every((name) => mesh.material[name]?.image),
        shadow: Boolean(shadow?.material.transparent),
      };
    });
    check('O GLB opaco recebe sombra e mede 13 cm no ponto tocado', rendered.visible &&
      rendered.x > 0.005 && Math.abs(rendered.y - 0.78) < 0.001 && Math.abs(rendered.width - 0.13) < 0.001 &&
      rendered.opacity === 1 && rendered.mapsReady && rendered.shadow, JSON.stringify(rendered));
    const worldTransform = () => page.evaluate(() => {
      const root = window.XR8.Threejs.xrScene().scene.children.find((child) => child.isGroup);
      root.updateWorldMatrix(true, false);
      return root.matrixWorld.toArray();
    });
    const lockedTransform = JSON.stringify(await worldTransform());
    let fixedAroundTable = true;
    for (const degrees of [0, 90, 180, 270, 360]) {
      await page.evaluate((angle) => { window.__orbitAngle = angle; }, degrees);
      await page.waitForFunction((angle) => window.__renderAngle === angle, degrees);
      const drawn = await burgerVisible(page, await grabPoint(page));
      if (!drawn || JSON.stringify(await worldTransform()) !== lockedTransform) fixedAroundTable = false;
    }
    check('O GLB é desenhado numa volta de 360° com posição, escala e orientação fixas no mundo', fixedAroundTable);
    check('Ao fixar, só o botão Sair fica visível', (await page.locator('.android-ar button:visible').count()) === 1);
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

  {
    const { page, context } = await newPage(ANDROID_UA, captureFixture);
    const glb = fs.readFileSync(path.join(dist, 'models/x-bacon/model.glb'));
    const jsonLength = glb.readUInt32LE(12);
    const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
    const material = json.materials.find((item) => item.pbrMetallicRoughness?.baseColorTexture);
    const colorTexture = json.textures[material.pbrMetallicRoughness.baseColorTexture.index];
    const image = json.bufferViews[json.images[colorTexture.source].bufferView];
    const start = 28 + jsonLength + (image.byteOffset || 0);
    glb.fill(0, start, start + image.byteLength);
    await page.route((u) => u.pathname === '/models/x-bacon/model.glb', (route) =>
      route.fulfill({ body: glb, contentType: 'model/gltf-binary' }));
    await page.locator(cardAr).tap();
    await state(page, 'error');
    check('Textura original corrompida encerra a sessão antes de exibir o GLB', await page.evaluate(() =>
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
          return { visible: anchor?.visible, pos: anchor?.position.toArray(), yaw: anchor?.rotation.y, scale: anchor?.scale.toArray() };
        },
        cleaned: () => rendererDisposed && !module && !window.THREE,
      };
      window.XR8 = {
        loadChunk: async () => {},
        XrConfig: { device: () => ({ MOBILE: 'mobile' }), camera: () => ({ BACK: 'back' }) },
        XrDevice: { isDeviceBrowserCompatible: () => true },
        XrController: {
          configure() {}, pipelineModule: () => ({}), updateCameraProjectionMatrix() {},
          hitTest(x, y, types) {
            if (fixture.hitType === 'FEATURE_POINT') {
              if (!types.includes('FEATURE_POINT') || fixture.phase === 'lost') return [];
              const t = window.THREE;
              const landmarks = [[-0.067, -0.055], [0.067, -0.055], [0, 0.082]];
              const hits = landmarks.map(([px, pz]) => {
                const position = new t.Vector3(px, 0.78, pz);
                const ndc = position.clone().project(fixture.view.camera);
                return { type: 'FEATURE_POINT', position, delta: Math.hypot((ndc.x + 1) / 2 - x, (1 - ndc.y) / 2 - y) };
              }).sort((a, b) => a.delta - b.delta);
              return hits[0].delta < 0.055 ? [hits[0]] : [];
            }
            return [{ type: fixture.hitType ?? 'ESTIMATED_SURFACE', position: { x: 0, y: 0.78, z: 0 },
              rotation: { x: 0, y: 0, z: 0, w: 1 } }];
          },
        },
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
            renderer: {
              capabilities: { getMaxAnisotropy: () => 4 },
              dispose() { rendererDisposed = true; }, setSize() {}, compile() {}, initTexture() {},
              render() {}, clearDepth() {},
            },
          };
          module.onStart();
          function tick() {
            const phase = fixture.phase;
            camera.position.set(phase === 'moving' ? 0.2 : 0, 1.35, 0.55);
            if (phase === 'grazing' || phase === 'lower-table') {
              camera.position.set(0, 0.78 + 0.8 * Math.tan(Math.PI / 15), 0.8);
              fixture.grazingStart ??= performance.now();
              fixture.grazingDuration = performance.now() - fixture.grazingStart;
            }
            camera.lookAt(phase === 'moving' ? 0.2 : 0, 0.78, 0);
            camera.updateMatrixWorld();
            const grid = [-0.11, -0.055, 0, 0.055, 0.11];
            const points = grid.flatMap((x, i) => grid.map((z, j) => ({
              id: i * grid.length + j + (phase === 'new-map' ? 100 : 0), confidence: 1, position: { x: phase === 'shifted' ? x + 0.18 : x, y: 0.78, z: phase === 'lower-table' ? z + 0.43 : z },
            })));
            module.onUpdate({ frameStartResult: { cameraTexture: {}, textureWidth: 640, textureHeight: 480 }, processCpuResult: { reality: {
              position: camera.position,
              intrinsics: camera.projectionMatrix.elements,
              trackingStatus: phase === 'lost' ? 'LIMITED' : 'NORMAL',
              worldPoints: phase === 'no-points' ? [] : phase === 'triangle' ? [points[1], points[21], points[14]] : points,
            } } });
            module.onRender();
            frame = requestAnimationFrame(tick);
          }
          frame = requestAnimationFrame(tick);
        },
      };
    });
    const arCamera = page.locator('.android-ar__camera');
    await page.locator(cardAr).tap();
    await arCamera.waitFor();
    await state(page, 'scanning');
    check('Não há posicionamento automático nem botão de confirmação', await confirm(page).count() === 0 &&
      await page.evaluate(() => !window.__fixture.inspect().visible));
    await touchDrag(page, { x: 0.48, y: 0.5 }, { x: 0.61, y: 0.5 });
    await state(page, 'scanning');
    await arCamera.tap();
    await state(page, 'seeking');
    await state(page, 'retry');
    check('O aviso de apoio fica no topo imediatamente à esquerda de Sair', await guidanceAtTop(page) &&
      await page.evaluate(() => {
        const hint = document.querySelector('.android-ar__status').getBoundingClientRect();
        const exit = document.querySelector('.android-ar__exit').getBoundingClientRect();
        return exit.left - hint.right <= 12 && Math.abs(exit.top - hint.top) <= 1;
      }));
    check('Sem apoio o pedido expira e orienta a tocar novamente', await page.evaluate(() => !window.__fixture.inspect().visible));
    await page.evaluate(() => { window.__fixture.phase = 'grazing'; });
    await page.waitForFunction(() => window.__fixture.grazingDuration >= 200);
    await arCamera.tap();
    check('O toque quase na horizontal não fixa um produto', await page.evaluate(() => !window.__fixture.inspect().visible));
    await page.evaluate(() => { window.__fixture.phase = 'lower-table'; });
    await state(page, 'ready');
    const lowerTap = await page.evaluate(() => {
      const ndc = new window.THREE.Vector3(0, 0.78, 0.43).project(window.__fixture.view.camera);
      const canvas = document.querySelector('.android-ar__camera');
      return { x: canvas.clientWidth * (ndc.x + 1) / 2, y: canvas.clientHeight * (1 - ndc.y) / 2 };
    });
    await arCamera.tap({ position: lowerTap });
    await state(page, 'placed');
    check('Toque na parte inferior alcança o tampo mesmo com o centro quase horizontal',
      await page.evaluate(() => Math.abs(window.__fixture.inspect().pos[2] - 0.43) < 0.01));
    await exit(page);
    await page.evaluate(() => { window.__fixture.phase = 'no-points'; });
    await page.locator(cardAr).tap();
    await state(page, 'scanning');
    await arCamera.tap();
    await state(page, 'seeking');
    // A câmera já mudou de posição quando chegam os pontos de apoio.
    await page.evaluate(() => { window.__fixture.phase = 'moving'; });
    await state(page, 'placed');
    const anchor = await page.evaluate(() => window.__fixture.inspect());
    check('Pontos posteriores resolvem o raio do toque original', anchor.visible &&
      Math.abs(anchor.pos[0]) < 0.002 && Math.abs(anchor.pos[1] - 0.78) < 0.001 && Math.abs(anchor.pos[2]) < 0.003);
    const before = await grabPoint(page);
    await page.evaluate(() => { window.__fixture.phase = 'surface'; });
    await page.waitForFunction(() => window.__fixture.view.camera.position.x === 0);
    const after = await grabPoint(page);
    await arCamera.tap({ position: { x: 130, y: 440 } });
    check('Movimento lateral causa paralaxe e outro toque preserva a âncora',
      Math.abs(after.x - before.x) > 0.1 && JSON.stringify(anchor) === JSON.stringify(await page.evaluate(() => window.__fixture.inspect())));
    await page.evaluate(() => { window.__fixture.phase = 'shifted'; });
    await state(page, 'recovering');
    check('Um deslocamento do mapa durante rastreamento normal oculta o produto',
      await page.evaluate(() => !window.__fixture.inspect().visible));
    await page.evaluate(() => { window.__fixture.phase = 'surface'; });
    await state(page, 'placed');
    check('O retorno dos marcos originais recupera a mesma transformação',
      JSON.stringify(anchor) === JSON.stringify(await page.evaluate(() => window.__fixture.inspect())));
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
    await page.locator(cardAr).tap();
    await page.evaluate(() => { window.__fixture.phase = 'triangle'; });
    await state(page, 'ready');
    await arCamera.tap();
    await state(page, 'placed');
    check('Uma estimativa corroborada por três pontos ao redor do toque fixa o produto', await page.evaluate(() => window.__fixture.inspect().visible));
    await exit(page);
    await page.evaluate(() => { window.__fixture.phase = 'no-points'; window.__fixture.hitType = 'DETECTED_SURFACE'; });
    await page.locator(cardAr).tap();
    await state(page, 'ready');
    await arCamera.tap();
    await state(page, 'placed');
    check('Um plano horizontal detectado dispensa a espera por pontos adicionais', await page.evaluate(() => window.__fixture.inspect().visible));
    await exit(page);
    await page.evaluate(() => { window.__fixture.hitType = 'FEATURE_POINT'; });
    await page.locator(cardAr).tap();
    await state(page, 'ready');
    await page.evaluate(() => {
      const canvas = document.querySelector('.android-ar__camera');
      canvas.addEventListener('pointerup', () => {
        window.__sameEvent = document.querySelector('.android-ar').dataset.arState;
      }, { once: true });
    });
    await arCamera.tap();
    check('Só com pontos nativos, sem plano e sem nuvem por quadro, o toque fixa no mesmo evento',
      await page.evaluate(() => window.__sameEvent === 'placed' && Math.abs(window.__fixture.inspect().pos[1] - 0.78) < 0.001));
    await page.evaluate(() => { window.__fixture.phase = 'lost'; });
    await state(page, 'recovering');
    await page.evaluate(() => { window.__fixture.phase = 'no-points'; });
    await state(page, 'placed');
    check('Referências nativas recuperam a posição após interrupção', await page.evaluate(() => window.__fixture.inspect().visible));
    await exit(page);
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
