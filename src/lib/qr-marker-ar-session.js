import * as THREE from 'three';
import { takeModel, disposeModel } from './model-assets.js';
import { addModelLighting, createContactShadow } from './model-lighting.js';
import { isMenuMarkerValue } from './qr-marker-pose.js';
import { measureQrTable } from './qr-table-placement.js';
import { loadEngine, loadSlam } from './xr-engine.js';
import { QrWorldTracking } from './qr-world-tracking.js';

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
  let decode, nextFallback = 0;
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
        if (!code && performance.now() < nextFallback) return null;
        if (code?.cornerPoints?.length === 4 && code.cornerPoints.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) {
          return { value: code.rawValue, corners: code.cornerPoints, width, height };
        }
        // Recupere cantos ausentes no mesmo quadro. Se o serviço nativo falhar
        // silenciosamente, o leitor local também verifica a câmera periodicamente.
        nextFallback = performance.now() + 450;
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
  let shadow;
  const worldTracking = new QrWorldTracking();
  let xr, camera, renderer, stream, asset, read, lighting, previousThree;
  let installed = false, placed = false, tracking = false;
  let scanning = false, nextScan = 0, cameraFrame = false;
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
    if (shadow) {
      shadow.material.map.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
    }
    if (asset) disposeModel(asset);
    renderer?.dispose();
  }

  function fail(error) {
    if (lifetime.signal.aborted) return;
    console.warn('[Cardápio RA]', error);
    update('error', error.message || 'Não foi possível abrir a câmera. Confira as permissões e tente novamente.');
    cleanup();
  }

  function showPlacement() {
    anchor.visible = placed && Boolean(asset) && tracking;
    if (!placed) {
      if (tracking) update('searching', 'Enquadre o QR do cartão deitado na mesa.');
      else update('mapping', 'Deslize o celular devagar para o lado, mostrando a mesa e os objetos ao redor.');
    } else if (!tracking) {
      update('recovering', 'Mostre a mesa e os objetos ao redor para recuperar a posição do prato.');
    } else if (!asset) {
      update('loading', 'Posição salva. Carregando o prato…');
    } else {
      update('anchored', 'Prato fixado na mesa. Pode tirar o QR do enquadramento.');
    }
  }

  async function scan() {
    // The image, projection and world pose must all come from the capture frame,
    // even if the phone moves or tracking pauses while the decoder is running.
    camera.updateMatrixWorld();
    const view = camera.matrixWorld.clone();
    const projection = camera.projectionMatrix.clone();
    scanning = true;
    try {
      const code = await read(canvas);
      if (!code || lifetime.signal.aborted) return;
      if (!isMenuMarkerValue(code.value)) {
        if (tracking) update('wrong', 'Aponte para o QR deste cardápio.');
        return;
      }
      const table = measureQrTable(code, view, projection);
      if (!table) {
        if (tracking) update('searching', 'Aproxime o celular e enquadre os quatro cantos do cartão deitado na mesa.');
        return;
      }
      anchor.position.copy(table.position);
      anchor.rotation.set(0, table.heading, 0);
      placed = true;
      read = null;
      showPlacement();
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
      xr.GlTextureRenderer.pipelineModule(),
      {
        // O leitor recebe somente a câmera, antes de o prato cobrir o QR no canvas.
        name: 'cardapio-qr-reader',
        onRender: () => {
          if (placed || !tracking || !cameraFrame || scanning || performance.now() < nextScan) return;
          nextScan = performance.now() + 90;
          void scan().catch(fail);
        },
      },
      xr.Threejs.pipelineModule(), xr.XrController.pipelineModule(),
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
          showPlacement();
        },
        onUpdate: ({ frameStartResult, processCpuResult }) => {
          if (!camera) return;
          cameraFrame = Boolean(frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1);
          const reality = processCpuResult?.reality;
          const located = worldTracking.update(reality);
          if (located !== tracking) {
            tracking = located;
            showPlacement();
          }
          lighting?.(reality?.lighting?.exposure);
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
    const bounds = new THREE.Box3().setFromObject(model.scene);
    anchor.add(model.scene);
    shadow = createContactShadow(bounds.getSize(new THREE.Vector3()));
    if (shadow) {
      const center = bounds.getCenter(new THREE.Vector3());
      shadow.position.set(center.x, 0.0002, center.z);
      anchor.add(shadow);
    }
    if (placed) showPlacement();
  }).catch(error => fail(new Error('Não foi possível carregar o modelo 3D. Confira a conexão e tente novamente.', { cause: error })));
  void boot().catch(fail);
  return cleanup;
}
