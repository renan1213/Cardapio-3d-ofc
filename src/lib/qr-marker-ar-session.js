import * as THREE from 'three';
import { takeModel, disposeModel } from './model-assets.js';
import { addModelLighting } from './model-lighting.js';
import { estimateMarkerPose, isMenuMarkerValue } from './qr-marker-pose.js';
import { loadEngine, loadSlam } from './xr-engine.js';

async function createReader() {
  let native;
  try {
    const formats = await window.BarcodeDetector?.getSupportedFormats?.();
    if (formats?.includes('qr_code')) {
      native = new BarcodeDetector({ formats: ['qr_code'] });
    }
  } catch { /* Use the bundled decoder when the native service is unavailable. */ }
  const capture = document.createElement('canvas');
  const context = capture.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Não foi possível preparar o leitor do QR.');
  let decode;
  return async function read(canvas) {
    const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
    const width = Math.round(canvas.width * scale);
    const height = Math.round(canvas.height * scale);
    if (capture.width !== width) capture.width = width;
    if (capture.height !== height) capture.height = height;
    context.drawImage(canvas, 0, 0, width, height);
    if (native) {
      try {
        const list = await native.detect(capture);
        const code = list.find(item => isMenuMarkerValue(item.rawValue)) ?? list[0];
        return code && { value: code.rawValue, corners: code.cornerPoints, width, height };
      } catch { native = null; }
    }
    decode ??= (await import('jsqr')).default;
    const code = decode(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
    if (!code) return null;
    const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = code.location;
    return { value: code.data, corners: [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner], width, height };
  };
}

export function startQrMarkerAr({ canvas, glbUrl, signal, update }) {
  const lifetime = new AbortController();
  const anchor = new THREE.Group();
  anchor.visible = false;
  const previousCamera = new THREE.Matrix4();
  let xr, camera, renderer, stream, asset, read, lighting, previousThree;
  let installed = false, anchored = false, mapped = false, hasPose = false;
  let scanning = false, nextScan = 0, originEpoch = 0;
  let cameraFrame = false, validPose = false;
  let observer;

  function cleanup() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    signal.removeEventListener('abort', cleanup);
    observer?.disconnect();
    if (installed) {
      try { xr.stop(); } catch (error) { console.warn('[Cardápio RA] Encerramento', error); }
      try { xr.clearCameraPipelineModules(); } catch (error) { console.warn('[Cardápio RA] Pipeline', error); }
      if (window.THREE === THREE) {
        if (previousThree === undefined) delete window.THREE;
        else window.THREE = previousThree;
      }
    }
    stream?.getTracks().forEach(track => track.stop());
    anchor.removeFromParent();
    if (asset) disposeModel(asset);
    renderer?.dispose();
  }

  function fail(error) {
    if (lifetime.signal.aborted) return;
    console.warn('[Cardápio RA]', error);
    update('error', error.message || 'Não foi possível abrir a câmera. Confira as permissões e tente novamente.');
    cleanup();
  }

  function report() {
    if (anchored && asset) {
      anchor.visible = true;
      update('found', 'Posicionado. Mova o celular para ver de outros ângulos.');
    } else if (anchored) update('loading', 'QR reconhecido. Carregando o hambúrguer…');
  }

  async function scan() {
    // As imagens e a pose pertencem ao mesmo quadro, inclusive com um leitor assíncrono.
    const view = camera.matrixWorld.clone();
    const projection = camera.projectionMatrix.elements.slice();
    const epoch = originEpoch;
    scanning = true;
    try {
      const code = await read(canvas);
      if (!code || lifetime.signal.aborted || epoch !== originEpoch) return;
      if (!isMenuMarkerValue(code.value)) {
        update('wrong', 'Aponte para o QR deste cardápio.');
        return;
      }
      const { width, height, corners } = code;
      const pose = estimateMarkerPose({ corners, width, height, intrinsics: {
        fx: projection[0] * width / 2, fy: projection[5] * height / 2,
        cx: (1 - projection[8]) * width / 2, cy: (1 + projection[9]) * height / 2,
      } });
      if (!pose) return;
      const cv = ([x, y, z]) => new THREE.Vector3(x, -y, -z);
      const local = new THREE.Matrix4().makeBasis(cv(pose.r1), cv(pose.r3), cv(pose.r2).negate());
      local.setPosition(cv(pose.positionCv));
      local.premultiply(view).decompose(anchor.position, anchor.quaternion, anchor.scale);
      anchored = true;
      report();
    } finally { scanning = false; }
  }

  async function boot() {
    xr = await loadEngine();
    if (lifetime.signal.aborted) return;
    const allowedDevices = xr.XrConfig.device().MOBILE;
    if (!xr.XrDevice.isDeviceBrowserCompatible({ allowedDevices })) throw new Error('Abra o cardápio no Chrome atualizado de um Android compatível.');
    [read] = await Promise.all([createReader(), loadSlam(xr)]);
    if (lifetime.signal.aborted) return;
    previousThree = window.THREE;
    window.THREE = THREE;
    installed = true;
    const resize = () => {
      const ratio = Math.min(devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.parentElement.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.parentElement.clientHeight * ratio));
      if (w === canvas.width && h === canvas.height) return;
      if (renderer) renderer.setSize(w, h, false);
      else { canvas.width = w; canvas.height = h; }
    };
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement);
    xr.XrController.configure({ disableWorldTracking: false, enableWorldPoints: false, enableLighting: true, scale: 'absolute' });
    xr.addCameraPipelineModules([
      xr.GlTextureRenderer.pipelineModule(), xr.Threejs.pipelineModule(), xr.XrController.pipelineModule(),
      {
        name: 'cardapio-qr-world',
        onCameraStatusChange: ({ status, stream: media }) => {
          if (status === 'hasStream' && media) {
            if (lifetime.signal.aborted) return media.getTracks().forEach(track => track.stop());
            stream = media;
            for (const track of media.getVideoTracks()) {
              track.addEventListener('ended', () => fail(new Error('A câmera foi encerrada. Abra a experiência novamente.')), { signal: lifetime.signal });
            }
          }
          if (status === 'failed') queueMicrotask(() => fail(new Error('Permita o acesso à câmera traseira e tente novamente.')));
        },
        onException: error => queueMicrotask(() => fail(new Error('Confira o acesso à câmera e aos sensores e abra novamente.', { cause: error }))),
        onStart: () => {
          const scene = xr.Threejs.xrScene();
          ({ camera, renderer } = scene);
          camera.position.set(0, 1, 0);
          xr.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion });
          renderer.toneMapping = THREE.NeutralToneMapping;
          lighting = addModelLighting(scene.scene);
          scene.scene.add(anchor);
          update('searching', 'Enquadre o QR do cartão sobre a mesa.');
        },
        onUpdate: ({ frameStartResult, processCpuResult }) => {
          if (!camera) return;
          cameraFrame = Boolean(frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1);
          const reality = processCpuResult?.reality;
          const position = reality?.position;
          validPose = Boolean(reality?.intrinsics && position && Number.isFinite(position.x + position.y + position.z) &&
            reality.trackingStatus !== 'NOT_AVAILABLE');
          if (!validPose) {
            if (hasPose) previousCamera.decompose(camera.position, camera.quaternion, camera.scale);
            camera.updateMatrixWorld();
            return;
          }
          camera.updateMatrixWorld();
          if (!mapped && reality.trackingStatus === 'NORMAL') {
            mapped = true;
            if (hasPose && camera.position.distanceTo(new THREE.Vector3().setFromMatrixPosition(previousCamera)) > 0.25) {
              // A inicialização métrica pode redefinir a origem da cena.
              originEpoch++;
              if (anchored) {
                anchor.updateMatrix();
                const adjusted = camera.matrixWorld.clone().multiply(previousCamera.clone().invert()).multiply(anchor.matrix);
                adjusted.decompose(anchor.position, anchor.quaternion, anchor.scale);
              }
            }
          }
          hasPose = true;
          previousCamera.copy(camera.matrixWorld);
          lighting?.(reality.lighting?.exposure);
        },
        onRender: () => {
          if (!cameraFrame || !validPose || anchored || scanning || performance.now() < nextScan) return;
          nextScan = performance.now() + 150;
          void scan().catch(fail);
        },
      },
    ]);
    canvas.addEventListener('webglcontextlost', () => fail(new Error('A imagem da câmera foi interrompida. Abra a experiência novamente.')), { signal: lifetime.signal });
    xr.run({ canvas, allowedDevices, cameraConfig: { direction: xr.XrConfig.camera().BACK } });
  }

  if (signal.aborted) return cleanup;
  signal.addEventListener('abort', cleanup, { once: true });
  void takeModel(glbUrl, lifetime.signal).then(model => {
    if (lifetime.signal.aborted) return disposeModel(model);
    asset = model;
    anchor.add(model.scene);
    report();
  }).catch(() => fail(new Error('Não foi possível carregar o modelo 3D. Confira a conexão e tente novamente.')));
  void boot().catch(fail);
  return cleanup;
}
