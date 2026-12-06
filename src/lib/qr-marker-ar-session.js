import * as THREE from 'three';
import { takeModel, disposeModel } from './model-assets.js';
import { createContactShadow } from './model-lighting.js';
import { estimateMarkerPose, isMenuMarkerValue, burgerOffsetMeters } from './qr-marker-pose.js';

const SCAN_INTERVAL_MS = 120;
const LOST_GRACE_MS = 450;
const CAMERA_FOV_MIN = 18;
const CAMERA_FOV_MAX = 110;

function cameraErrorMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return 'A câmera foi bloqueada. Permita o acesso à câmera nas configurações do Chrome e tente novamente.';
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'Não foi encontrada uma câmera traseira compatível neste aparelho.';
  if (error?.name === 'NotReadableError' || error?.name === 'AbortError') return 'A câmera está ocupada por outro aplicativo. Feche-o e tente novamente.';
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
  // Convert CV camera coordinates (+X right, +Y down, +Z forward) to Three camera coordinates.
  // Marker local X is QR right, local Z is the opposite of QR top, and local Y is the surface normal.
  const xAxis = new THREE.Vector3(pose.r1[0], -pose.r1[1], -pose.r1[2]).normalize();
  const yAxis = new THREE.Vector3(pose.r3[0], -pose.r3[1], -pose.r3[2]).normalize();
  const zAxis = new THREE.Vector3(-pose.r2[0], pose.r2[1], pose.r2[2]).normalize();
  targetQuaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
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
  let detector;
  let fallbackPromise;
  let modelAsset;
  let pendingAsset;
  let modelRoot;
  let shadow;
  let raf = 0;
  let resizeObserver;
  let scanInFlight = false;
  let cameraReady = false;
  let markerVisible = false;
  let markerLost = false;
  let firstPose = true;
  let focalLengthSmoothed = 0;
  let lastScanAt = 0;
  let lastMarkerAt = 0;
  let lastSearchMessageAt = 0;
  let wrongQrAt = 0;
  const targetPosition = new THREE.Vector3();
  const targetQuaternion = new THREE.Quaternion();
  const widthCm = Number.isFinite(burgerWidthCm) && burgerWidthCm >= 3 && burgerWidthCm <= 60 ? burgerWidthCm : 13;
  const offsetMeters = burgerOffsetMeters(widthCm);

  function cleanup() {
    if (disposed) return;
    disposed = true;
    localController.abort();
    signal?.removeEventListener?.('abort', cleanup);
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    modelRoot?.removeFromParent();
    if (shadow) {
      shadow.material.map?.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
      shadow = null;
    }
    if (modelAsset) {
      disposeModel(modelAsset);
      modelAsset = null;
    }
    if (pendingAsset) {
      disposeModel(pendingAsset);
      pendingAsset = null;
    }
    renderer?.dispose();
    renderer?.forceContextLoss?.();
    renderer = null;
  }

  function fail(message) {
    if (disposed) return;
    update('error', message);
    cleanup();
  }

  function setupRenderer() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) throw new Error('A área da câmera ainda não está pronta. Tente novamente.');
    renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: 'high-performance', premultipliedAlpha: false,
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

    const resize = () => {
      if (disposed || !renderer) return;
      const next = canvas.getBoundingClientRect();
      if (!next.width || !next.height) return;
      renderer.setSize(next.width, next.height, false);
      camera.aspect = next.width / next.height;
      camera.updateProjectionMatrix();
      if (focalLengthSmoothed) setCameraProjection(focalLengthSmoothed);
    };
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener('resize', resize, { signal: localSignal });
    }
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (!disposed) fail('A câmera gráfica foi interrompida. Feche a experiência e tente novamente.');
    }, { once: true });
  }

  async function prepareQrDetector() {
    try {
      const NativeDetector = window.BarcodeDetector;
      const supported = await NativeDetector?.getSupportedFormats?.();
      if (NativeDetector && (!Array.isArray(supported) || supported.includes('qr_code'))) {
        detector = new NativeDetector({ formats: ['qr_code'] });
        return;
      }
    } catch (error) {
      console.info('[Cardapio QR AR] Leitor nativo indisponível:', error);
    }
    await loadFallback();
  }

  function loadFallback() {
    fallbackPromise ??= import('jsqr').then(({ default: decodeQr }) => {
      const buffer = document.createElement('canvas');
      const context = buffer.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Não foi possível preparar a leitura do QR Code.');
      return () => {
        const { videoWidth: width, videoHeight: height } = video;
        if (!width || !height) return [];
        const scale = Math.min(1, 1280 / Math.max(width, height));
        const w = Math.max(1, Math.round(width * scale));
        const h = Math.max(1, Math.round(height * scale));
        if (buffer.width !== w) buffer.width = w;
        if (buffer.height !== h) buffer.height = h;
        context.drawImage(video, 0, 0, w, h);
        const qr = decodeQr(context.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        if (!qr) return [];
        const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = qr.location;
        return [{
          format: 'qr_code',
          rawValue: qr.data,
          cornerPoints: [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner]
            .map(({x, y}) => ({x: x * width / w, y: y * height / h})),
        }];
      };
    });
    return fallbackPromise;
  }

  async function readQr() {
    if (detector) {
      try {
        return await detector.detect(video);
      } catch (error) {
        console.info('[Cardapio QR AR] Alternando para o leitor integrado:', error);
        detector = null;
      }
    }
    const scan = await loadFallback();
    return disposed ? [] : scan();
  }

  function attachBurger(asset) {
    if (disposed) {
      disposeModel(asset);
      return;
    }
    const bounds = new THREE.Box3().setFromObject(asset.scene);
    if (bounds.isEmpty() || bounds.max.x <= bounds.min.x) {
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
    if (!modelRoot) return;
    markerTransform(pose, offsetMeters, targetPosition, targetQuaternion);
    if (!focalLengthSmoothed || firstPose) focalLengthSmoothed = pose.focalLengthPx;
    else focalLengthSmoothed = THREE.MathUtils.lerp(focalLengthSmoothed, pose.focalLengthPx, 0.25);
    setCameraProjection(focalLengthSmoothed);

    if (firstPose || !markerVisible) {
      modelRoot.position.copy(targetPosition);
      modelRoot.quaternion.copy(targetQuaternion);
      firstPose = false;
    } else {
      modelRoot.position.lerp(targetPosition, 0.62);
      modelRoot.quaternion.slerp(targetQuaternion, 0.62);
    }
    modelRoot.visible = true;
    markerVisible = true;
    markerLost = false;
    lastMarkerAt = now;
    update('found', 'QR encontrado! O hambúrguer está ao lado do cartão. Mantenha o QR visível ao movimentar o celular.');
  }

  async function handleScan(now) {
    if (!cameraReady || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || scanInFlight) return;
    if (now - lastScanAt < SCAN_INTERVAL_MS) return;
    lastScanAt = now;
    scanInFlight = true;
    try {
      const barcodes = await readQr();
      if (disposed) return;
      const qrCodes = barcodes.filter((item) => item.format === 'qr_code');
      const code = qrCodes.find((item) => isMenuMarkerValue(item.rawValue)) ?? qrCodes[0];
      if (code) {
        if (!isMenuMarkerValue(code.rawValue)) {
          if (modelRoot) modelRoot.visible = false;
          markerVisible = false;
          markerLost = false;
          firstPose = true;
          wrongQrAt = now;
          update('wrong', 'QR diferente detectado. Aponte para o QR Code deste cardápio.');
          return;
        }
        const corners = (code.cornerPoints || []).map((point) => ({ x: point.x, y: point.y }));
        const pose = estimateMarkerPose({ corners, width: video.videoWidth, height: video.videoHeight });
        if (pose) {
          applyPose(pose, now);
          return;
        }
        update('searching', 'QR reconhecido. Aproxime um pouco o celular e mantenha o cartão inteiro na câmera.');
      }
    } catch (error) {
      console.warn('[Cardapio QR AR] Falha ao analisar quadro da câmera:', error);
    } finally {
      scanInFlight = false;
    }
    if (disposed) return;
    if (markerVisible && now - lastMarkerAt > LOST_GRACE_MS) {
      markerVisible = false;
      markerLost = true;
      firstPose = true;
      if (modelRoot) modelRoot.visible = false;
      update('lost', 'QR saiu da câmera. Aponte novamente para o cartão para continuar vendo o hambúrguer.');
    } else if (!markerVisible && !markerLost && now - wrongQrAt > 1800 && now - lastSearchMessageAt > 2200) {
      lastSearchMessageAt = now;
      update('searching', 'Procurando QR Code da mesa... Mantenha o código inteiro visível.');
    }
  }

  function renderFrame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(renderFrame);
    void handleScan(now);
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  async function boot() {
    if (disposed) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador não oferece acesso à câmera. Abra o cardápio no Chrome atualizado.');
    }
    update('searching', 'Preparando o leitor QR...');
    await prepareQrDetector();
    if (disposed) return;

    update('searching', 'Solicitando acesso à câmera traseira...');
    const cameraPromise = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
    }).then((cameraStream) => {
      if (disposed) {
        cameraStream.getTracks().forEach((track) => track.stop());
        throw new DOMException('Sessão encerrada.', 'AbortError');
      }
      stream = cameraStream;
      return cameraStream;
    });
    const modelPromise = takeModel(glbUrl, localSignal).then((asset) => {
      if (disposed) {
        disposeModel(asset);
        throw new DOMException('Sessão encerrada.', 'AbortError');
      }
      pendingAsset = asset;
      return asset;
    });
    const [cameraStream, asset] = await Promise.all([cameraPromise, modelPromise]);
    if (disposed) return;

    const track = cameraStream.getVideoTracks()[0];
    const settings = track?.getSettings?.() || {};
    if (settings.facingMode === 'user') {
      throw new Error('Não foi possível selecionar a câmera traseira deste aparelho.');
    }
    track?.addEventListener('ended', () => {
      if (!disposed) fail('A câmera foi encerrada pelo aparelho. Feche a experiência e tente novamente.');
    }, { once: true });

    video.srcObject = cameraStream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    if (disposed) return;
    setupRenderer();
    attachBurger(asset);
    pendingAsset = null;
    cameraReady = true;
    update('searching', 'Aponte para o QR Code da mesa...');
    raf = requestAnimationFrame(renderFrame);
  }

  if (signal?.aborted) {
    cleanup();
    return cleanup;
  }
  signal?.addEventListener?.('abort', cleanup, { once: true });
  boot().catch((error) => {
    if (disposed) return;
    const cameraErrors = ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError', 'AbortError'];
    fail(cameraErrors.includes(error?.name) ? cameraErrorMessage(error) : (error?.message || 'Não foi possível iniciar a realidade aumentada.'));
  });
  return cleanup;
}
