import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './android-8thwall-assets.js';
import { addModelLighting, createContactShadow, createModelPreview, grabModel } from './android-8thwall-model.js';
import { MIN_SURFACE_POINTS, findSurfaceAtTap, isMapPoint, matchesPreviousMap } from './android-8thwall-surface.js';

const ENGINE_URL = `${import.meta.env.BASE_URL}${__ANDROID_XR_ENGINE_PATH__}xr.js`;
const MAX_FRAME_AGE_MS = 250;
const NORMAL_FRAMES = 3;
const SURFACE_SAMPLE_INTERVAL_MS = 60;
const DRAG_CHECK_INTERVAL_MS = 75;
const SURFACE_SEARCH_INTERVAL_MS = 100;
const SURFACE_POINT_MAX_AGE_MS = 2300;
const MAX_SURFACE_POINTS = 512;
const AUTO_PLACEMENT_POINTS = [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.58 }, { x: 0.44, y: 0.59 }, { x: 0.56, y: 0.59 }];
const TRACKING_HINTS = {
  TOO_MUCH_MOTION: 'Prévia 3D. Mova o celular mais devagar para fixar.',
  NOT_ENOUGH_TEXTURE: 'Prévia 3D. Aponte para uma área com textura, como perto de um guardanapo.',
  RELOCALIZING: 'Prévia 3D. Aponte de novo para a mesma parte da mesa.',
};
const CAMERA_ERROR = 'Não foi possível abrir a câmera traseira. Confira a permissão de câmera e feche outros apps que estejam usando a câmera.';
const ENGINE_ERROR = 'Não foi possível iniciar a realidade aumentada. Verifique a conexão e use um navegador Android atualizado.';
const GRAPHICS_ERROR = 'O navegador interrompeu a imagem da câmera em realidade aumentada.';
const MODEL_ERROR = 'Não foi possível carregar o modelo 3D deste produto. Verifique a conexão e abra novamente.';
let engineLoading;
let slamLoading;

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

function loadSlam(xr) {
  let timer;
  slamLoading ??= Promise.race([
    xr.loadChunk('slam'),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Tempo esgotado ao carregar o SLAM.')), 45_000);
    }),
  ]).catch((error) => {
    slamLoading = null;
    throw error;
  }).finally(() => clearTimeout(timer));
  return slamLoading;
}

export async function preloadEngine() {
  const xr = await loadEngine();
  if (xr.XrDevice.isDeviceBrowserCompatible({ allowedDevices: xr.XrConfig.device().MOBILE })) await loadSlam(xr);
}

export function startAndroidAr({ canvas, glbUrl, widthCm, signal, update, fail, showCamera }) {
  const viewport = canvas.parentElement;
  const anchor = new THREE.Group();
  anchor.visible = false;
  const centeredModel = new THREE.Group();
  const surfacePoints = new Map();
  let xr;
  let renderer;
  let camera;
  let scene;
  let updateLighting;
  let stream;
  let gltf;
  let prepared = false;
  let cameraVisible = false;
  let preview;
  let previewPoint;
  let grabBounds;
  let shadow;
  let installed = false;
  let previousThree;
  let latest;
  let mapReference = new Map();
  let lastMapTime = -Infinity;
  let lastSurfaceSample = -Infinity;
  let nextSurfaceSearch = 0;
  let sampleIndex = 0;
  let trackingReason;
  let normalFrames = 0;
  let placement;
  let selection;
  let drag;
  let recovering = false;
  let stage = 'carregando motor';

  function reportError(message, error, failedStage = stage) {
    queueMicrotask(() => {
      if (signal.aborted) return;
      console.warn(`[8th Wall] ${failedStage}`, error ?? message);
      fail(message);
    });
  }

  function reportState() {
    if (!renderer) return;
    let state;
    if (!prepared) state = 'loading';
    else if (recovering) state = 'recovering';
    else if (!latest) state = 'scanning';
    else if (placement) state = 'placed';
    else if (drag?.point) state = drag.position ? 'dragging' : 'seeking';
    else state = selection ? 'preview' : 'seeking';
    update(state, state === 'scanning' ? TRACKING_HINTS[trackingReason] : undefined);
  }

  function loseTracking(discardSurface = true) {
    latest = null;
    normalFrames = 0;
    if (drag) {
      drag.position = null;
      drag.lastCheck = -Infinity;
    }
    recovering = Boolean(placement);
    if (!placement) selection = null;
    anchor.visible = false;
    if (discardSurface) {
      surfacePoints.clear();
      lastSurfaceSample = -Infinity;
    }
    reportState();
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
    preview?.resize(width, height);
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
    if (gltf) disposeModel(gltf);
    if (shadow) {
      shadow.material.map.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
    }
    centeredModel.removeFromParent();
    anchor.removeFromParent();
    renderer?.dispose();
    latest = null;
    surfacePoints.clear();
    mapReference.clear();
  }, { once: true });

  async function loadModel() {
    const asset = await takeModel(glbUrl, signal);
    if (signal.aborted) {
      disposeModel(asset);
      return;
    }
    const bounds = new THREE.Box3().setFromObject(asset.scene);
    if (bounds.isEmpty() || bounds.max.x <= bounds.min.x) {
      disposeModel(asset);
      throw new Error('O GLB não contém geometria.');
    }
    const center = bounds.getCenter(new THREE.Vector3());
    centeredModel.position.set(-center.x, -bounds.min.y, -center.z);
    centeredModel.add(asset.scene);
    const modelSize = bounds.getSize(new THREE.Vector3());
    const baseScale = Number.isFinite(widthCm) && widthCm > 0 ? widthCm / (100 * modelSize.x) : 1;
    anchor.scale.setScalar(baseScale);
    grabBounds = bounds.translate(centeredModel.position).expandByScalar(0.008);
    anchor.add(centeredModel);
    shadow = createContactShadow(modelSize);
    if (shadow) anchor.add(shadow);
    preview = createModelPreview(centeredModel, modelSize, baseScale);
    preview.resize(viewport.clientWidth, viewport.clientHeight);
    gltf = asset;
    prepareModel();
    reportState();
  }

  function prepareModel() {
    if (prepared || !gltf || !renderer) return;
    const anisotropy = THREE.MathUtils.clamp(renderer.capabilities.getMaxAnisotropy(), 1, 4);
    for (const texture of modelTextures(gltf.scenes)) {
      texture.anisotropy = anisotropy;
      renderer.initTexture(texture);
    }
    if (shadow) renderer.initTexture(shadow.material.map);
    renderer.compile(anchor, camera, scene);
    preview.prepare(renderer);
    prepared = true;
  }

  function onUpdate({ processCpuResult }) {
    const reality = processCpuResult?.reality;
    const now = performance.now();
    updateLighting?.(reality?.lighting?.exposure);
    if (!reality && latest && now - latest.time <= MAX_FRAME_AGE_MS) return;
    trackingReason = reality?.trackingReason;
    if (document.hidden || reality?.trackingStatus !== 'NORMAL' ||
      trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING' ||
      !reality.intrinsics || !reality.position) {
      loseTracking(document.hidden || !reality || trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING');
      return;
    }
    normalFrames = Math.min(NORMAL_FRAMES, normalFrames + 1);
    latest = { time: now, points: reality.worldPoints || [] };
    if (!placement || drag) collectSurfacePoints(latest.points, now);
    if (recovering && normalFrames === NORMAL_FRAMES && matchesPreviousMap(mapReference, latest.points)) {
      recovering = false;
      if (!drag?.point) restorePlacement();
    }
    if (!recovering && placement && now - lastMapTime >= 200) rememberMap();
    if (prepared && !recovering && !selection && !drag && now >= nextSurfaceSearch) {
      nextSurfaceSearch = now + SURFACE_SEARCH_INTERVAL_MS;
      const hit = findPlacement(previewPoint ?? AUTO_PLACEMENT_POINTS[sampleIndex], now);
      sampleIndex = (sampleIndex + 1) % AUTO_PLACEMENT_POINTS.length;
      if (hit) selectPlacement(hit);
    }
    if (drag?.point) updateDrag(now);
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

  function findPlacement(point, now) {
    if (document.hidden || recovering || !latest || now - latest.time > MAX_FRAME_AGE_MS) return null;
    const points = new Map();
    for (const point of surfacePoints.values()) {
      if (now - point.seenAt <= SURFACE_POINT_MAX_AGE_MS) points.set(point.id, point);
    }
    for (const point of latest.points) {
      if (isMapPoint(point)) points.set(point.id, point);
    }
    if (points.size < MIN_SURFACE_POINTS) return null;
    camera.updateMatrixWorld();
    const position = findSurfaceAtTap({
      ...point, aspect: viewport.clientWidth / viewport.clientHeight, camera, worldPoints: points.values(),
    });
    return position && { position, points };
  }

  function faceCamera(position) {
    return Math.atan2(camera.position.x - position.x, camera.position.z - position.z);
  }

  function restorePlacement() {
    const target = placement ?? selection;
    anchor.visible = Boolean(target && !recovering);
    if (target) {
      if (centeredModel.parent !== anchor) anchor.add(centeredModel);
      anchor.position.copy(target.position);
      anchor.rotation.y = target.yaw;
    }
  }

  function selectPlacement(hit, yaw = selection?.yaw ?? faceCamera(hit.position)) {
    selection = { position: hit.position, yaw };
    if (placement) placement = selection;
    rememberMap(hit.points.values());
    restorePlacement();
  }

  function updateDrag(now) {
    if (now - drag.lastCheck >= DRAG_CHECK_INTERVAL_MS) {
      drag.lastCheck = now;
      drag.position = findPlacement(drag.point, now)?.position;
    }
    if (drag.position) {
      if (centeredModel.parent !== anchor) anchor.add(centeredModel);
      if (anchor.visible) anchor.position.lerp(drag.position, 0.55);
      else anchor.position.copy(drag.position);
      drag.yaw ??= faceCamera(drag.position);
      anchor.rotation.y = drag.yaw;
      anchor.visible = true;
    } else restorePlacement();
  }

  function setDragPoint(point) {
    drag.point = { x: point.x + drag.offset.x, y: point.y + drag.offset.y };
    if (!placement) {
      previewPoint = {
        x: THREE.MathUtils.clamp(drag.point.x, 0.07, 0.93),
        y: THREE.MathUtils.clamp(drag.point.y, 0.13, 0.9),
      };
      preview.moveTo(previewPoint);
    }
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
    xr.XrController.configure({ disableWorldTracking: false, enableWorldPoints: true, enableLighting: true, scale: 'absolute' });
    xr.addCameraPipelineModules([
      xr.GlTextureRenderer.pipelineModule(),
      xr.Threejs.pipelineModule(),
      xr.XrController.pipelineModule(),
      {
        name: 'cardapio-android-ar',
        onCameraStatusChange: ({ status, stream: media }) => {
          if (status === 'failed') reportError(CAMERA_ERROR, 'Câmera recusada pelo motor');
          else if (!signal.aborted) stage = `câmera ${status}`;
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
          ({ renderer, camera, scene } = xr.Threejs.xrScene());
          // O XR8 requer uma origem inicial acima de zero. A pose em escala absoluta vem do SLAM.
          camera.position.set(0, 2, 0);
          xr.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion });
          renderer.toneMapping = THREE.NeutralToneMapping;
          scene.add(anchor);
          updateLighting = addModelLighting(scene);
          stage = 'rastreamento';
          prepareModel();
          reportState();
        },
        onUpdate,
        onRender: () => {
          if (!prepared) return;
          if (!placement && !anchor.visible) preview.render(renderer);
          if (!cameraVisible) {
            cameraVisible = true;
            showCamera();
          }
        },
        onPaused: () => loseTracking(),
        onDeviceOrientationChange: () => loseTracking(),
      },
    ]);
    canvas.addEventListener('webglcontextlost', () => reportError(GRAPHICS_ERROR, 'Contexto WebGL perdido'), { signal });
    xr.run({ canvas, allowedDevices, cameraConfig: { direction: xr.XrConfig.camera().BACK } });
  }

  boot().catch((error) => reportError(ENGINE_ERROR, error));
  loadModel().catch((error) => reportError(MODEL_ERROR, error, 'carregando GLB'));

  return {
    start(point) {
      if (signal.aborted || !cameraVisible || recovering || drag) return false;
      anchor.updateMatrixWorld(true);
      const offset = anchor.visible ? grabModel(camera, anchor.matrixWorld, grabBounds, point) : preview.grab(grabBounds, point);
      if (!offset) {
        if (placement) return false;
        const hit = findPlacement(point, performance.now());
        if (!hit) return false;
        selectPlacement(hit);
        reportState();
      }
      drag = { offset: offset || { x: 0, y: 0 }, yaw: selection?.yaw, lastCheck: -Infinity, previousPoint: previewPoint };
      return true;
    },
    move(point) {
      if (!drag || signal.aborted) return;
      setDragPoint(point);
      updateDrag(performance.now());
      reportState();
    },
    finish(point) {
      if (!drag || signal.aborted) return;
      setDragPoint(point);
      const hit = findPlacement(drag.point, performance.now());
      if (hit) selectPlacement(hit, drag.yaw);
      drag = null;
      restorePlacement();
      reportState();
    },
    cancel() {
      if (!drag) return;
      if (!placement && drag.point) {
        previewPoint = drag.previousPoint;
        preview.moveTo(previewPoint);
      }
      drag = null;
      restorePlacement();
      reportState();
    },
    confirm() {
      if (placement || !selection || drag || recovering || document.hidden || !latest ||
        performance.now() - latest.time > MAX_FRAME_AGE_MS) return;
      placement = selection;
      reportState();
    },
  };
}
