import * as THREE from 'three';
import { takeModel, disposeModel } from './model-assets.js';
import { addModelLighting, createContactShadow } from './model-lighting.js';
import { estimateMarkerPose, isMenuMarkerValue } from './qr-marker-pose.js';
import { measureQrTable } from './qr-table-placement.js';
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
  const serving = new THREE.Group();
  anchor.add(serving);
  let shadow, settleStart;
  const previousCamera = new THREE.Matrix4();
  const mapFromStart = new THREE.Matrix4();
  let xr, camera, renderer, stream, asset, read, lighting, previousThree;
  let installed = false, placed = false, locked = false, tracking = false, hasPose = false;
  let scanning = false, nextScan = 0;
  let cameraFrame = false;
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

  function report() {
    if (placed && asset) {
      if (!anchor.visible) {
        settleStart = performance.now();
        serving.position.y = 0.012;
        anchor.visible = true;
      }
      update(locked ? 'anchored' : 'found', 'Prato na mesa.');
    } else if (placed) update('loading', 'QR reconhecido. Carregando o hambúrguer…');
  }

  async function scan() {
    // As imagens e a pose pertencem ao mesmo quadro, inclusive com um leitor assíncrono.
    const view = mapFromStart.clone().invert().multiply(camera.matrixWorld);
    const projection = camera.projectionMatrix.clone();
    const mappedAtCapture = tracking;
    scanning = true;
    try {
      const code = await read(canvas);
      if (lifetime.signal.aborted) return;
      // A leitura pode terminar depois que o XR8 mudou a origem do mapa.
      view.premultiply(mapFromStart);
      const mappedReading = mappedAtCapture && tracking;
      if (!code || !isMenuMarkerValue(code.value)) {
        if (placed && mappedReading) {
          // O centro já foi medido pelo QR. Com gravidade disponível, nivele o prato
          // se a pequena inclinação da última leitura for compatível com o tampo.
          const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(anchor.quaternion);
          if (normal.y > 0.94) {
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(anchor.quaternion);
            anchor.rotation.set(0, Math.atan2(-right.z, right.x), 0);
          }
          locked = true;
          report();
        } else if (code && !placed) update('wrong', 'Aponte para o QR deste cardápio.');
        return;
      }
      // A gravidade estabiliza o tampo quando o mapa está pronto. Antes disso,
      // o próprio cartão fornece distância, inclinação e orientação nesta imagem.
      const table = mappedReading && measureQrTable(code, view, projection);
      if (table) {
        anchor.position.copy(table.position);
        anchor.rotation.set(0, table.heading, 0);
      } else {
        const e = projection.elements;
        const { width, height } = code;
        const pose = estimateMarkerPose({ ...code, intrinsics: {
          fx: e[0] * width / 2, fy: e[5] * height / 2,
          cx: (1 - e[8]) * width / 2, cy: (1 + e[9]) * height / 2,
        } });
        if (!pose) return;
        const cv = ([x, y, z]) => new THREE.Vector3(x, -y, -z);
        const marker = new THREE.Matrix4().makeBasis(cv(pose.r1), cv(pose.r3), cv(pose.r2).negate());
        marker.setPosition(cv(pose.positionCv)).premultiply(view);
        anchor.position.setFromMatrixPosition(marker);
        anchor.quaternion.setFromRotationMatrix(marker);
      }
      placed = true;
      locked = mappedReading;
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
      xr.GlTextureRenderer.pipelineModule(),
      {
        // O leitor recebe somente a câmera, antes de o prato cobrir o QR no canvas.
        name: 'cardapio-qr-reader',
        onRender: () => {
          if (!camera || !cameraFrame || locked || scanning || performance.now() < nextScan) return;
          nextScan = performance.now() + (placed ? 80 : 110);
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
          update('searching', 'Enquadre o QR do cartão sobre a mesa.');
        },
        onUpdate: ({ frameStartResult, processCpuResult }) => {
          if (!camera) return;
          cameraFrame = Boolean(frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1);
          const reality = processCpuResult?.reality;
          const position = reality?.position;
          const relocating = locked && ['INITIALIZING', 'RELOCALIZING'].includes(reality?.trackingReason);
          const validPose = Boolean(!relocating && reality?.intrinsics && position && Number.isFinite(position.x + position.y + position.z) &&
            reality.trackingStatus !== 'NOT_AVAILABLE');
          const reliable = validPose && reality.trackingStatus === 'NORMAL';
          camera.updateMatrixWorld();
          if (!tracking && reliable && !locked && hasPose) {
            // Na primeira localização, o XR8 pode trocar o sistema de coordenadas.
            // Preserve a última pose relativa ao quadro anterior somente nesse salto.
            const lastPosition = new THREE.Vector3().setFromMatrixPosition(previousCamera);
            const lastFacing = new THREE.Quaternion().setFromRotationMatrix(previousCamera);
            if (lastPosition.distanceTo(camera.position) > 0.18 || lastFacing.angleTo(camera.quaternion) > Math.PI / 8) {
              const delta = camera.matrixWorld.clone().multiply(previousCamera.clone().invert());
              mapFromStart.premultiply(delta);
              if (placed) {
                anchor.position.applyMatrix4(delta);
                anchor.quaternion.premultiply(new THREE.Quaternion().setFromRotationMatrix(delta)).normalize();
              }
            }
          }
          tracking = reliable;
          if (!validPose) {
            if (hasPose) previousCamera.decompose(camera.position, camera.quaternion, camera.scale);
            else if (cameraFrame) {
              previousCamera.copy(camera.matrixWorld);
              hasPose = true;
            }
            camera.updateMatrixWorld();
            return;
          }
          hasPose = true;
          previousCamera.copy(camera.matrixWorld);
          lighting?.(reality.lighting?.exposure);
        },
        onRender: () => {
          if (settleStart !== undefined) {
            const remaining = Math.max(0, 1 - (performance.now() - settleStart) / 200);
            serving.position.y = 0.012 * remaining * remaining;
            if (remaining === 0) settleStart = undefined;
          }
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
    serving.add(model.scene);
    shadow = createContactShadow(bounds.getSize(new THREE.Vector3()));
    if (shadow) {
      const center = bounds.getCenter(new THREE.Vector3());
      shadow.position.set(center.x, 0.0002, center.z);
      anchor.add(shadow);
    }
    report();
  }).catch(() => fail(new Error('Não foi possível carregar o modelo 3D. Confira a conexão e tente novamente.')));
  void boot().catch(fail);
  return cleanup;
}
