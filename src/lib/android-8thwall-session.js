import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { startTrackingDiagnostics } from './android-8thwall-diagnostics.js';
import { MIN_SURFACE_POINTS, findSurfaceAtTap, isMapPoint, matchesPreviousMap } from './android-8thwall-surface.js';

const ENGINE_URL = `${import.meta.env.BASE_URL}${__ANDROID_XR_ENGINE_PATH__}xr.js`;
const MAX_FRAME_AGE_MS = 250;
const NORMAL_FRAMES = 3;
const SURFACE_SAMPLE_INTERVAL_MS = 100;
const SURFACE_POINT_MAX_AGE_MS = 1500;
const MAX_SURFACE_POINTS = 512;
const TRACKING_HINTS = {
  TOO_MUCH_MOTION: 'Mantenha a câmera apontada para a mesa e mova o celular mais devagar.',
  NOT_ENOUGH_TEXTURE: 'Aponte a câmera para uma parte iluminada da mesa com textura, como a área perto de um guardanapo.',
  RELOCALIZING: 'Aponte novamente para a parte da mesa que você estava olhando.',
};
const CAMERA_ERROR = 'Não foi possível abrir a câmera traseira. Confira a permissão de câmera e feche outros apps que estejam usando a câmera.';
const ENGINE_ERROR = 'Não foi possível iniciar a realidade aumentada. Verifique a conexão e use um navegador Android atualizado.';
const GRAPHICS_ERROR = 'O navegador interrompeu a imagem da câmera em realidade aumentada.';
const MODEL_ERROR = 'Não foi possível carregar o modelo 3D deste produto. Verifique a conexão e abra novamente.';
let engineLoading;

function loadEngine() {
  if (window.XR8) return Promise.resolve(window.XR8);
  engineLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const finish = (engine) => {
      clearTimeout(timer);
      window.removeEventListener('xrloaded', loaded);
      script.onload = null;
      script.onerror = null;
      if (engine) resolve(engine);
      else {
        script.remove();
        reject(new Error('Falha ao carregar o XR Engine.'));
      }
    };
    const loaded = () => { if (window.XR8) finish(window.XR8); };
    const timer = setTimeout(() => finish(), 30_000);
    script.src = ENGINE_URL;
    script.async = true;
    script.onload = loaded;
    script.onerror = () => finish();
    window.addEventListener('xrloaded', loaded);
    document.head.append(script);
  }).catch((error) => {
    engineLoading = null;
    throw error;
  });
  return engineLoading;
}

async function loadSlam(xr) {
  let timer;
  try {
    await Promise.race([
      xr.loadChunk('slam'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Tempo esgotado ao carregar o SLAM.')), 45_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function disposeModel(scenes) {
  const resources = new Set();
  const images = new Set();
  for (const scene of scenes) {
    scene.traverse((node) => {
      if (node.geometry) resources.add(node.geometry);
      if (node.skeleton) resources.add(node.skeleton);
      if (!node.material) return;
      for (const material of [].concat(node.material)) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (!value?.isTexture) continue;
          resources.add(value);
          if (typeof value.image?.close === 'function') images.add(value.image);
        }
      }
    });
  }
  for (const resource of resources) resource.dispose();
  for (const image of images) image.close();
}

export function startAndroidAr({ canvas, glbUrl, signal, update, fail, printDiagnostics }) {
  const viewport = canvas.parentElement;
  const diagnostics = printDiagnostics && startTrackingDiagnostics(printDiagnostics, signal);
  const anchor = new THREE.Group();
  anchor.visible = false;
  const centeredModel = new THREE.Group();
  anchor.add(centeredModel);
  const surfacePoints = new Map();
  let xr;
  let renderer;
  let camera;
  let stream;
  let gltf;
  let installed = false;
  let previousThree;
  let latest;
  let mapReference = new Map();
  let lastMapTime = -Infinity;
  let lastSurfaceSample = -Infinity;
  let trackingReason;
  let normalFrames = 0;
  let placed = false;
  let recovering = false;
  let surfaceRejected = false;
  let stage = 'carregando motor';

  function reportError(message, error, failedStage = stage) {
    queueMicrotask(() => {
      if (signal.aborted) return;
      if (error) console.warn('[8th Wall]', error);
      if (diagnostics) {
        const details = [error?.permission, error?.name, error?.message || (typeof error === 'string' && error)]
          .filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, 180);
        diagnostics.error = [failedStage, details || message].join(' · ');
      }
      fail(message);
    });
  }

  function reportState() {
    if (!gltf) update('loading');
    else if (placed) update(recovering ? 'recovering' : 'placed');
    else if (!latest) update('scanning', TRACKING_HINTS[trackingReason]);
    else if (surfacePoints.size < MIN_SURFACE_POINTS) update('mapping');
    else update(surfaceRejected ? 'no-surface' : 'ready');
  }

  function loseTracking(discardSurface = true) {
    latest = null;
    normalFrames = 0;
    recovering = placed;
    anchor.visible = false;
    if (discardSurface) {
      surfacePoints.clear();
      lastSurfaceSample = -Infinity;
    }
  }

  function collectSurfacePoints(points, now) {
    if (now - lastSurfaceSample < SURFACE_SAMPLE_INTERVAL_MS) return;
    lastSurfaceSample = now;
    for (const point of points) {
      if (!isMapPoint(point)) continue;
      surfacePoints.delete(point.id);
      surfacePoints.set(point.id, { id: point.id, position: { ...point.position }, seenAt: now });
    }
    // O mapa mantém apenas pontos recentes; o mais antigo vem primeiro.
    for (const [id, point] of surfacePoints) {
      if (now - point.seenAt <= SURFACE_POINT_MAX_AGE_MS && surfacePoints.size <= MAX_SURFACE_POINTS) break;
      surfacePoints.delete(id);
    }
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(viewport.clientWidth * ratio));
    const height = Math.max(1, Math.round(viewport.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height) return;
    loseTracking();
    if (renderer) renderer.setSize(width, height, false);
    else {
      canvas.width = width;
      canvas.height = height;
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loseTracking();
  }, { signal });

  signal.addEventListener('abort', () => {
    observer.disconnect();
    if (installed) {
      try { xr.stop(); } catch (error) { console.warn('[8th Wall] Falha ao parar a sessão', error); }
      try { xr.clearCameraPipelineModules(); } catch (error) { console.warn('[8th Wall] Falha ao remover o pipeline', error); }
      if (window.THREE === THREE) {
        if (previousThree === undefined) delete window.THREE;
        else window.THREE = previousThree;
      }
    }
    stream?.getTracks().forEach((track) => track.stop());
    if (gltf) disposeModel(gltf.scenes);
    anchor.removeFromParent();
    renderer?.dispose();
    latest = null;
    surfacePoints.clear();
    mapReference.clear();
  }, { once: true });

  async function loadModel() {
    const response = await fetch(glbUrl, { signal });
    if (!response.ok) throw new Error(`GLB: HTTP ${response.status}`);
    const data = await response.arrayBuffer();
    signal.throwIfAborted();
    const asset = await new GLTFLoader().parseAsync(data, new URL('.', response.url).href);
    if (signal.aborted) {
      disposeModel(asset.scenes);
      return;
    }
    const bounds = new THREE.Box3().setFromObject(asset.scene);
    if (bounds.isEmpty()) {
      disposeModel(asset.scenes);
      throw new Error('O GLB não contém geometria.');
    }
    const center = bounds.getCenter(new THREE.Vector3());
    centeredModel.position.set(-center.x, -bounds.min.y, -center.z);
    centeredModel.add(asset.scene);
    gltf = asset;
    reportState();
  }

  function onUpdate({ processCpuResult }) {
    const reality = processCpuResult?.reality;
    const now = performance.now();
    if (diagnostics && reality) {
      diagnostics.state = `${reality.trackingStatus} / ${reality.trackingReason}`;
      diagnostics.frames++;
      diagnostics.points = reality.worldPoints?.length || 0;
      if (reality.trackingStatus === 'NORMAL') diagnostics.normal++;
    }
    if (!reality && latest && now - latest.time <= MAX_FRAME_AGE_MS) return;
    trackingReason = reality?.trackingReason;
    if (document.hidden || reality?.trackingStatus !== 'NORMAL' ||
      trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING' ||
      !reality.intrinsics || !reality.position) {
      loseTracking(document.hidden || !reality || trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING');
      reportState();
      return;
    }
    normalFrames = Math.min(NORMAL_FRAMES, normalFrames + 1);
    latest = { time: now, points: reality.worldPoints || [] };
    if (!placed) collectSurfacePoints(latest.points, now);
    if (recovering && normalFrames === NORMAL_FRAMES && matchesPreviousMap(mapReference, latest.points)) {
      recovering = false;
      anchor.visible = true;
    }
    if (!recovering && placed && now - lastMapTime >= 200) rememberMap();
    reportState();
  }

  function rememberMap(worldPoints = latest.points) {
    const points = new Map();
    for (const point of worldPoints) {
      if (isMapPoint(point)) points.set(point.id, { ...point.position });
    }
    if (points.size >= 3) mapReference = points;
    lastMapTime = latest.time;
  }

  async function boot() {
    xr = await loadEngine();
    if (signal.aborted) return;
    stage = 'verificando compatibilidade';
    const allowedDevices = xr.XrConfig.device().MOBILE;
    if (!xr.XrDevice.isDeviceBrowserCompatible({ allowedDevices })) {
      reportError('Este aparelho ou navegador não atende aos requisitos da realidade aumentada. Tente abrir o cardápio no Chrome atualizado.');
      return;
    }
    stage = 'carregando SLAM';
    await loadSlam(xr);
    if (signal.aborted) return;

    previousThree = window.THREE;
    window.THREE = THREE;
    installed = true;
    stage = 'preparando pipeline';
    resize();
    xr.XrController.configure({ disableWorldTracking: false, enableWorldPoints: true, scale: 'absolute' });
    xr.addCameraPipelineModules([
      xr.GlTextureRenderer.pipelineModule(),
      xr.Threejs.pipelineModule(),
      xr.XrController.pipelineModule(),
      {
        name: 'cardapio-android-ar',
        onCameraStatusChange: ({ status, stream: media, video }) => {
          if (status === 'failed') reportError(CAMERA_ERROR, 'Câmera recusada pelo motor');
          else if (!signal.aborted) stage = `câmera ${status}`;
          if (status === 'hasVideo' && diagnostics && video) {
            diagnostics.resolution = `${video.videoWidth}×${video.videoHeight}`;
          }
          if (status === 'hasStream' && media) {
            if (signal.aborted) media.getTracks().forEach((track) => track.stop());
            else {
              stream = media;
              for (const track of stream.getVideoTracks()) {
                track.addEventListener('ended', () => reportError(CAMERA_ERROR, 'Captura encerrada pelo aparelho'), { signal });
              }
            }
          }
        },
        onException: (error) => {
          if (error?.permission === 'deviceorientation') {
            reportError('Permita o acesso aos sensores de movimento para usar a realidade aumentada.', error);
          } else {
            const cameraFailure = error?.permission === 'camera' ||
              /NotAllowedError|NotReadableError|NotFoundError|SecurityError/.test(error?.name);
            reportError(cameraFailure ? CAMERA_ERROR : ENGINE_ERROR, error);
          }
        },
        onStart: () => {
          if (signal.aborted) return;
          stage = 'iniciando projeção';
          const view = xr.Threejs.xrScene();
          ({ renderer, camera } = view);
          // O XR8 requer uma origem inicial acima de zero. A pose em escala absoluta vem do SLAM.
          camera.position.set(0, 2, 0);
          xr.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion });
          renderer.toneMapping = THREE.NeutralToneMapping;
          const light = new THREE.DirectionalLight(0xfff4e6, 2.2);
          light.position.set(1, 3, 2);
          view.scene.add(anchor, new THREE.HemisphereLight(0xffffff, 0x8e7c6c, 1.5), light);
          stage = 'rastreamento';
          update('loading');
          loadModel().catch((error) => reportError(MODEL_ERROR, error, 'carregando GLB'));
        },
        onUpdate,
        onVideoSizeChange: ({ videoWidth, videoHeight }) => {
          if (diagnostics) diagnostics.resolution = `${videoWidth}×${videoHeight}`;
        },
        onPaused: () => loseTracking(),
        onDeviceOrientationChange: () => loseTracking(),
      },
    ]);
    canvas.addEventListener('webglcontextlost', () => reportError(GRAPHICS_ERROR, 'Contexto WebGL perdido'), { signal });
    xr.run({ canvas, allowedDevices, cameraConfig: { direction: xr.XrConfig.camera().BACK } });
  }

  boot().catch((error) => reportError(ENGINE_ERROR, error));

  return function placeAt(x, y) {
    if (signal.aborted || placed) return;
    if (!gltf || !latest) {
      if (diagnostics) diagnostics.tap = gltf ? 'sem pose' : 'GLB carregando';
      return;
    }
    const now = performance.now();
    if (now - latest.time > MAX_FRAME_AGE_MS) {
      loseTracking();
      reportState();
      return;
    }
    const points = new Map();
    for (const point of surfacePoints.values()) {
      if (now - point.seenAt <= SURFACE_POINT_MAX_AGE_MS) points.set(point.id, point);
    }
    for (const point of latest.points) {
      if (isMapPoint(point)) points.set(point.id, point);
    }
    camera.updateMatrixWorld();
    const position = findSurfaceAtTap({
      x, y, aspect: canvas.clientWidth / canvas.clientHeight, camera, worldPoints: points.values(),
    });
    if (!position) {
      surfaceRejected = points.size >= MIN_SURFACE_POINTS;
      if (diagnostics) diagnostics.tap = `sem apoio (${points.size} pontos)`;
      reportState();
      return;
    }
    anchor.position.copy(position);
    anchor.rotation.y = Math.atan2(camera.position.x - position.x, camera.position.z - position.z);
    anchor.visible = true;
    placed = true;
    if (diagnostics) diagnostics.tap = 'posicionado';
    rememberMap(points.values());
    surfacePoints.clear();
    reportState();
  };
}
