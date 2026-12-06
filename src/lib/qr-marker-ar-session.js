import * as THREE from 'three';
import jsQR from 'jsqr';
import { takeModel, disposeModel } from './model-assets.js';
import { createContactShadow } from './model-lighting.js';
import {
  estimateMarkerPose, isMenuMarkerValue, burgerOffsetMeters,
} from './qr-marker-pose.js';

const SCAN_MAX_WIDTH = 1280;
const SCAN_INTERVAL_MS = 105;
const LOST_GRACE_MS = 420;
const CAMERA_FOV_MIN = 18;
const CAMERA_FOV_MAX = 110;

function messageForCameraError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return 'A câmera foi bloqueada. Permita o acesso à câmera nas configurações do Chrome e tente novamente.';
  }
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') {
    return 'Não foi encontrada uma câmera traseira compatível neste aparelho.';
  }
  if (error?.name === 'NotReadableError' || error?.name === 'AbortError') {
    return 'A câmera está ocupada por outro aplicativo. Feche-o e tente novamente.';
  }
  return 'Não foi possível abrir a câmera. Confira a permissão e tente novamente no Chrome.';
}

function cameraFovForViewport(video, canvas, focalLengthPx) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height || !video.videoWidth || !video.videoHeight) return null;
  const coverScale = Math.max(rect.width / video.videoWidth, rect.height / video.videoHeight);
  const visibleSourceHeight = rect.height / coverScale;
  return 2 * Math.atan(visibleSourceHeight / (2 * focalLengthPx)) * 180 / Math.PI;
}

function markerTransform(pose, offsetMeters, targetPosition, targetQuaternion) {
  // CV camera coordinates use +Y down/+Z forward. Three camera coordinates
  // use +Y up/-Z forward. The marker axes are X right, Y toward card top, Z up.
  const xAxis = new THREE.Vector3(pose.r1[0], -pose.r1[1], -pose.r1[2]).normalize();
  const yAxis = new THREE.Vector3(pose.r3[0], -pose.r3[1], -pose.r3[2]).normalize();
  const zAxis = new THREE.Vector3(-pose.r2[0], pose.r2[1], pose.r2[2]).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  targetQuaternion.setFromRotationMatrix(basis);

  const x = pose.positionCv[0] + pose.r1[0] * offsetMeters;
  const y = pose.positionCv[1] + pose.r1[1] * offsetMeters;
  const z = pose.positionCv[2] + pose.r1[2] * offsetMeters;
  targetPosition.set(x, -y, -z);
}

export function startQrMarkerAr({ video, canvas, glbUrl, burgerWidthCm, signal, update }) {
  const localController = new AbortController();
  const localSignal = localController.signal;
  let disposed = false;
  let stream;
  let renderer;
  let scene;
  let camera;
  let modelAsset;
  let modelRoot;
  let shadow;
  let raf = 0;
  let resizeObserver;
  let scanCanvas;
  let scanContext;
  let scanWidth = 0;
  let scanHeight = 0;
  let lastScanAt = 0;
  let lastMarkerAt = 0;
  let markerVisible = false;
  let wrongQrAt = 0;
  let lastSearchingAt = 0;
  let firstPose = true;
  let cameraReady = false;
  let focalLengthSmoothed = 0;
  const targetPosition = new THREE.Vector3();
  const targetQuaternion = new THREE.Quaternion();
  const offsetMeters = burgerOffsetMeters(burgerWidthCm);
  const widthCm = Number.isFinite(burgerWidthCm) && burgerWidthCm >= 3 && burgerWidthCm <= 60
    ? burgerWidthCm : 13;

  function cleanup() {
    if (disposed) return;
    disposed = true;
    localController.abort();
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    video.pause();
    video.srcObject = null;
    modelRoot?.removeFromParent();
    if (shadow) {
      shadow.material.map?.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
    }
    if (modelAsset) disposeModel(modelAsset);
    renderer?.dispose();
    renderer?.forceContextLoss?.();
  }

  function fail(message) {
    if (disposed) return;
    update('error', message);
    cleanup();
  }

  if (signal.aborted) cleanup();
  else signal.addEventListener('abort', cleanup, { once: true });

  function attachBurger(asset) {
    if (disposed) {
      disposeModel(asset);
      return;
    }
    const bounds = new THREE.Box3().setFromObject(asset.scene);
    if (bounds.isEmpty() || bounds.max.x <= bounds.min.x) {
      disposeModel(asset);
      throw new Error('O modelo 3D deste produto não possui uma geometria válida.');
    }
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    asset.scene.position.set(-center.x, -bounds.min.y, -center.z);

    modelRoot = new THREE.Group();
    modelRoot.visible = false;
    modelRoot.scale.setScalar((widthCm / 100) / size.x);
    modelRoot.add(asset.scene);
    shadow = createContactShadow(size);
    if (shadow) modelRoot.add(shadow);
    scene.add(modelRoot);
    modelAsset = asset;
  }

  function setupRenderer() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) throw new Error('A área da câmera ainda não está pronta. Tente novamente.');
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(rect.width, rect.height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(55, rect.width / rect.height, 0.01, 40);
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6c5142, 1.7));
    const key = new THREE.DirectionalLight(0xfff5e9, 2.1);
    key.position.set(-2, 4, 3);
    scene.add(key);

    resizeObserver = new ResizeObserver(() => {
      if (disposed || !renderer) return;
      const next = canvas.getBoundingClientRect();
      if (!next.width || !next.height) return;
      renderer.setSize(next.width, next.height, false);
      camera.aspect = next.width / next.height;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(canvas);
  }

  function prepareScanCanvas() {
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error('A câmera não forneceu uma imagem válida.');
    const scale = Math.min(1, SCAN_MAX_WIDTH / width);
    scanWidth = Math.max(1, Math.round(width * scale));
    scanHeight = Math.max(1, Math.round(height * scale));
    scanCanvas = document.createElement('canvas');
    scanCanvas.width = scanWidth;
    scanCanvas.height = scanHeight;
    scanContext = scanCanvas.getContext('2d', { willReadFrequently: true });
    if (!scanContext) throw new Error('Não foi possível preparar a leitura do QR Code.');
  }

  function setCameraProjection(focalLengthPx) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const fov = cameraFovForViewport(video, canvas, focalLengthPx);
    if (!fov || !Number.isFinite(fov)) return;
    camera.aspect = rect.width / rect.height;
    camera.fov = THREE.MathUtils.clamp(fov, CAMERA_FOV_MIN, CAMERA_FOV_MAX);
    camera.updateProjectionMatrix();
  }

  function applyPose(pose, now) {
    markerTransform(pose, offsetMeters, targetPosition, targetQuaternion);
    if (!modelRoot) return;

    if (focalLengthSmoothed === 0 || firstPose) focalLengthSmoothed = pose.focalLengthPx;
    else focalLengthSmoothed = THREE.MathUtils.lerp(focalLengthSmoothed, pose.focalLengthPx, 0.28);
    setCameraProjection(focalLengthSmoothed);

    if (firstPose || !markerVisible) {
      modelRoot.position.copy(targetPosition);
      modelRoot.quaternion.copy(targetQuaternion);
      firstPose = false;
    } else {
      modelRoot.position.lerp(targetPosition, 0.58);
      modelRoot.quaternion.slerp(targetQuaternion, 0.58);
    }
    modelRoot.visible = true;
    markerVisible = true;
    lastMarkerAt = now;
    update('found', 'QR encontrado! Hambúrguer posicionado ao lado do cartão. Mantenha o código visível ao movimentar o celular.');
  }

  function handleScan(now) {
    if (!cameraReady || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    if (now - lastScanAt < SCAN_INTERVAL_MS) return;
    lastScanAt = now;

    try {
      scanContext.drawImage(video, 0, 0, scanWidth, scanHeight);
      const pixels = scanContext.getImageData(0, 0, scanWidth, scanHeight);
      const code = jsQR(pixels.data, scanWidth, scanHeight, { inversionAttempts: 'dontInvert' });
      if (code) {
        if (!isMenuMarkerValue(code.data)) {
          if (modelRoot) modelRoot.visible = false;
          markerVisible = false;
          wrongQrAt = now;
          update('wrong', 'QR diferente detectado. Aponte para o QR Code deste cardápio.');
          return;
        }
        const location = code.location;
        const sx = video.videoWidth / scanWidth;
        const sy = video.videoHeight / scanHeight;
        const corners = [
          location.topLeftCorner,
          location.topRightCorner,
          location.bottomRightCorner,
          location.bottomLeftCorner,
        ].map((point) => ({ x: point.x * sx, y: point.y * sy }));
        const pose = estimateMarkerPose({
          corners,
          width: video.videoWidth,
          height: video.videoHeight,
        });
        if (pose) {
          applyPose(pose, now);
          return;
        }
        update('searching', 'QR reconhecido. Aproxime um pouco o celular e mantenha o cartão inteiro na câmera.');
      }
    } catch (error) {
      console.warn('[Cardapio QR AR] Falha ao analisar quadro da câmera:', error);
    }

    if (markerVisible && now - lastMarkerAt > LOST_GRACE_MS) {
      markerVisible = false;
      firstPose = true;
      if (modelRoot) modelRoot.visible = false;
      update('lost', 'QR saiu da câmera. Aponte novamente para o cartão para continuar vendo o hambúrguer.');
    } else if (!markerVisible && now - wrongQrAt > 1800 && now - lastSearchingAt > 2200) {
      lastSearchingAt = now;
      update('searching', 'Procurando QR Code da mesa... Mantenha o código inteiro visível.');
    }
  }

  function renderFrame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(renderFrame);
    handleScan(now);
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  async function boot() {
    if (disposed) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador não oferece acesso à câmera. Abra o cardápio no Chrome atualizado.');
    }
    update('searching', 'Solicitando acesso à câmera traseira...');
    const cameraPromise = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
    });
    const modelPromise = takeModel(glbUrl, localSignal);
    const [cameraStream, asset] = await Promise.all([cameraPromise, modelPromise]);
    if (disposed) {
      cameraStream.getTracks().forEach((track) => track.stop());
      disposeModel(asset);
      return;
    }
    stream = cameraStream;
    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings?.() || {};
    if (settings.facingMode === 'user') {
      stream.getTracks().forEach((item) => item.stop());
      stream = null;
      disposeModel(asset);
      throw new Error('Não foi possível selecionar a câmera traseira deste aparelho.');
    }
    track?.addEventListener('ended', () => {
      if (!disposed) fail('A câmera foi encerrada pelo aparelho. Feche a experiência e tente novamente.');
    }, { once: true });

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    if (disposed) {
      disposeModel(asset);
      return;
    }
    setupRenderer();
    prepareScanCanvas();
    attachBurger(asset);
    cameraReady = true;
    update('searching', 'Aponte para o QR Code da mesa...');
    raf = requestAnimationFrame(renderFrame);
  }

  boot().catch((error) => {
    if (disposed) return;
    const message = ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError']
      .includes(error?.name) ? messageForCameraError(error)
      : (error?.message || 'Não foi possível iniciar a realidade aumentada.');
    fail(message);
  });

  return cleanup;
}
