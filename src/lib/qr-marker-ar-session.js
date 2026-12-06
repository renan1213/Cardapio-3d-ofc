import * as THREE from 'three';
import { takeModel, disposeModel } from './model-assets.js';
import { addModelLighting, createContactShadow } from './model-lighting.js';
import { estimateMarkerPose, isMenuMarkerValue } from './qr-marker-pose.js';
import { measureQrTable } from './qr-table-placement.js';
import { loadEngine, loadSlam } from './xr-engine.js';
import { selectCameraReference, QR_CAMERA_GRACE_MS } from './qr-camera-reference.js';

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
  // The table is the scene origin. Only the camera is registered to this frame.
  const rawCamera = new THREE.Matrix4();
  const stableCamera = new THREE.Matrix4();
  const tableFromStable = new THREE.Matrix4();
  const tablePosition = new THREE.Vector3();
  const tableRotation = new THREE.Quaternion();
  const unitScale = new THREE.Vector3(1, 1, 1);
  const rawRotation = new THREE.Quaternion();
  const opticalCamera = new THREE.Matrix4();
  const renderedCamera = new THREE.Matrix4();
  const mapFromStart = new THREE.Matrix4();
  let xr, camera, renderer, stream, asset, read, lighting, previousThree;
  let installed = false, placed = false, mapped = false, tracking = false, hasPose = false;
  let scanning = false, nextScan = 0;
  let cameraFrame = false, observable = false, lastSeen = -Infinity;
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

  const qrAge = () => performance.now() - lastSeen;
  const canShow = () => tracking || (qrAge() >= 0 && qrAge() <= QR_CAMERA_GRACE_MS);

  function showPlate() {
    if (!placed) return;
    if (!asset) return update('loading', 'QR reconhecido. Carregando o hambúrguer…');
    if (!canShow()) {
      anchor.visible = false;
      update('recovering', 'Enquadre o cartão para retomar o prato no mesmo lugar.');
      return;
    }
    if (settleStart === undefined && !anchor.visible && serving.position.y !== 0) settleStart = performance.now();
    anchor.visible = true;
    update(mapped ? 'anchored' : 'found', 'Prato na mesa.');
  }

  function applyCamera() {
    const stableView = renderedCamera.multiplyMatrices(tableFromStable, stableCamera);
    const selected = selectCameraReference({
      qrCamera: opticalCamera,
      qrAgeMs: qrAge(),
      tracking,
      stableCamera: stableView,
      output: renderedCamera,
    });
    if (!selected) {
      if (placed) {
        anchor.visible = false;
        update('recovering', 'Rastreamento recuperando. Reenquadre o cartão para confirmar a posição.');
      }
      return false;
    }
    selected.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld();
    return true;
  }

  async function scan() {
    const view = rawCamera.clone();
    const stableFromMap = mapFromStart.clone().invert();
    const projection = camera.projectionMatrix.clone();
    const mappedAtCapture = tracking;
    const opticalOnly = mapped && !observable;
    scanning = true;
    try {
      const code = await read(canvas);
      if (lifetime.signal.aborted) return;
      if (!code || !isMenuMarkerValue(code.value)) {
        if (code && !placed) update('wrong', 'Aponte para o QR deste cardápio.');
        return;
      }
      const measured = new THREE.Matrix4();
      const table = mappedAtCapture && measureQrTable(code, view, projection);
      if (table) {
        measured.makeRotationY(table.heading).setPosition(table.position);
      } else {
        const e = projection.elements;
        const { width, height } = code;
        const pose = estimateMarkerPose({ ...code, intrinsics: {
          fx: e[0] * width / 2, fy: e[5] * height / 2,
          cx: (1 - e[8]) * width / 2, cy: (1 + e[9]) * height / 2,
        } });
        if (!pose) return;
        const cv = ([x, y, z]) => new THREE.Vector3(x, -y, -z);
        measured.makeBasis(cv(pose.r1), cv(pose.r3), cv(pose.r2).negate())
          .setPosition(cv(pose.positionCv)).premultiply(view);
      }
      // A read may complete after the engine changed its origin. Use the
      // coordinate system of the captured frame, then render the current pose.
      opticalCamera.copy(measured).invert().multiply(view);
      if (placed && opticalOnly) {
        // A QR observed while the mapper is lost still gives a camera pose,
        // but must not recalibrate the last working map using a frozen XR pose.
        lastSeen = performance.now();
        applyCamera();
        showPlate();
        return;
      }
      measured.premultiply(stableFromMap);
      const position = new THREE.Vector3().setFromMatrixPosition(measured);
      const rotation = new THREE.Quaternion().setFromRotationMatrix(measured).normalize();
      const now = performance.now();
      if (!placed || now - lastSeen > 650) {
        tablePosition.copy(position);
        tableRotation.copy(rotation);
      } else {
        // Filter corner noise around the marker center, so yaw noise cannot
        // rotate the translation about the phone or move the plate upwards.
        if (tablePosition.distanceTo(position) > 0.0015) tablePosition.lerp(position, 0.75);
        if (tableRotation.angleTo(rotation) > Math.PI / 180) tableRotation.slerp(rotation, 0.45);
      }
      tableFromStable.compose(tablePosition, tableRotation, unitScale).invert();
      if (!placed) serving.position.y = 0.012;
      placed = true;
      lastSeen = now;
      applyCamera();
      showPlate();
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
          if (!camera || !cameraFrame || scanning || performance.now() < nextScan) return;
          nextScan = performance.now() + (tracking && placed ? 200 : 90);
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
          const p = reality?.position;
          const q = reality?.rotation;
          const valid = reality?.intrinsics && p && q &&
            Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w) &&
            reality.trackingStatus !== 'NOT_AVAILABLE';
          const relocating = ['RELOCALIZING', 'INITIALIZING'].includes(reality?.trackingReason);
          observable = Boolean(valid && !relocating && !['TOO_MUCH_MOTION', 'NOT_ENOUGH_TEXTURE'].includes(reality.trackingReason));
          const reliable = observable && reality.trackingStatus === 'NORMAL';
          if (valid && (!mapped || observable)) {
            // Read the XR8 pose itself. The scene camera already contains the QR
            // correction from the previous frame and must never feed back into it.
            rawRotation.set(q.x, q.y, q.z, q.w).normalize();
            const current = renderedCamera.compose(p, rawRotation, unitScale);
            if (!mapped && reliable && hasPose) {
              const previous = new THREE.Vector3().setFromMatrixPosition(rawCamera);
              const facing = new THREE.Quaternion().setFromRotationMatrix(rawCamera);
              if (previous.distanceTo(p) > 0.18 || facing.angleTo(rawRotation) > Math.PI / 8) {
                mapFromStart.premultiply(current.clone().multiply(rawCamera.clone().invert()));
              }
            }
            rawCamera.copy(current);
            hasPose = true;
          } else if (!hasPose && cameraFrame) {
            camera.updateMatrixWorld();
            rawCamera.copy(camera.matrixWorld);
            hasPose = true;
          }
          tracking = reliable;
          const firstMap = !mapped && reliable;
          mapped ||= reliable;
          stableCamera.copy(mapFromStart).invert().multiply(rawCamera);
          applyCamera();
          if (placed && asset && (anchor.visible !== canShow() || firstMap)) showPlate();
          lighting?.(reality?.lighting?.exposure);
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
    showPlate();
  }).catch(error => fail(new Error('Não foi possível carregar o modelo 3D. Confira a conexão e tente novamente.', { cause: error })));
  void boot().catch(fail);
  return cleanup;
}
