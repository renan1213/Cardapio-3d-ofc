import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './android-8thwall-assets.js';
import { addModelLighting, createContactShadow } from './android-8thwall-model.js';
import { MIN_SURFACE_POINTS, measureSurfaceRegion, intersectMeasuredRegion, horizontalHitPosition, isMapPoint, compareTrackedMap } from './android-8thwall-surface.js';

const ENGINE_URL = `${import.meta.env.BASE_URL}${__ANDROID_XR_ENGINE_PATH__}xr.js`;
const MAX_FRAME_AGE_MS = 250;
const RECOVERY_FRAMES = 3;
const MIN_DOWNWARD_COMPONENT = Math.sin(20 * Math.PI / 180);
const SCAN_HINT_DELAY_MS = 2800;
const SCAN_INTERVAL_MS = 160;
const FEATURE_RING = [[-1, -0.65], [1, -0.65], [0, 1]];
const CENTER = { x: 0.5, y: 0.5 };
const LOWER_VIEW = { x: 0.5, y: 0.72 };
const SURFACE_SAMPLE_INTERVAL_MS = 60;
const TAP_LIFETIME_MS = 2300;
const SURFACE_SEARCH_INTERVAL_MS = 100;
const SURFACE_POINT_MAX_AGE_MS = 2300;
const MAX_SURFACE_POINTS = 512;
const TRACKING_HINTS = {
  TOO_MUCH_MOTION: 'Mova o smartphone mais devagar sobre a mesa.',
  NOT_ENOUGH_TEXTURE: 'Aponte para uma área iluminada com textura, como perto de um guardanapo.',
  RELOCALIZING: 'Aponte de novo para a mesma parte da mesa.',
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
  const tapRay = new THREE.Raycaster();
  let xr;
  let renderer;
  let camera;
  let scene;
  let updateLighting;
  let stream;
  let gltf;
  let prepared = false;
  let hasCameraFrame = false;
  let cameraShownAt;
  let shadow;
  let installed = false;
  let previousThree;
  let latest;
  const mapReference = new Map();
  let lastMapTime = -Infinity;
  let lastSurfaceSample = -Infinity;
  let nextSurfaceSearch = 0;
  let lastScan = -Infinity;
  let measuredRegion;
  let scanPoint = CENTER;
  let centerSupported = false;
  let placementLandmarks = [];
  let nextLandmarkCheck = 0;
  let trackingReason;
  let recoveryFrames = 0;
  let placement = false;
  let pendingTap;
  let retry = false;
  let recovering = false;
  let stage = 'carregando motor';

  function reportError(message, error, failedStage = stage) {
    queueMicrotask(() => {
      if (signal.aborted) return;
      console.warn(`[8th Wall] ${failedStage}`, error ?? message);
      fail(message);
    });
  }

  function pointsDown(point) {
    camera.updateMatrixWorld();
    tapRay.setFromCamera({ x: 2 * point.x - 1, y: 1 - 2 * point.y }, camera);
    return tapRay.ray.direction.y <= -MIN_DOWNWARD_COMPONENT;
  }

  function reportState() {
    if (!renderer) return;
    let state;
    if (recovering) state = 'recovering';
    else if (placement) state = prepared ? 'placed' : 'loading';
    else if (pendingTap) state = 'seeking';
    else if (prepared && centerSupported && latest && pointsDown(scanPoint)) state = 'ready';
    else state = retry ? 'retry' : 'scanning';
    const showHint = state === 'scanning' && cameraShownAt != null && performance.now() - cameraShownAt >= SCAN_HINT_DELAY_MS;
    update(state, showHint ? TRACKING_HINTS[trackingReason] ?? 'Inclua a borda da mesa na imagem e mova o smartphone para o lado.' : undefined);
  }

  function loseTracking(discardSurface = true) {
    latest = null;
    centerSupported = false;
    measuredRegion = null;
    lastScan = -Infinity;
    recoveryFrames = 0;
    if (pendingTap) retry = true;
    pendingTap = null;
    recovering = Boolean(placement);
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
    anchor.add(centeredModel);
    shadow = createContactShadow(modelSize);
    if (shadow) anchor.add(shadow);
    gltf = asset;
    prepareModel();
    reportState();
  }

  function prepareModel() {
    if (prepared || !gltf || !renderer) return;
    const anisotropy = THREE.MathUtils.clamp(renderer.capabilities.getMaxAnisotropy(), 1, 8);
    for (const texture of modelTextures(gltf.scenes)) {
      texture.anisotropy = anisotropy;
      renderer.initTexture(texture);
    }
    if (shadow) renderer.initTexture(shadow.material.map);
    renderer.compile(anchor, camera, scene);
    prepared = true;
    anchor.visible = Boolean(placement && latest && !recovering);
  }

  function onUpdate({ frameStartResult, processCpuResult }) {
    if (!hasCameraFrame && frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1 && frameStartResult.textureHeight > 1) {
      hasCameraFrame = true;
    }
    const reality = processCpuResult?.reality;
    const now = performance.now();
    updateLighting?.(reality?.lighting?.exposure);
    if (!reality && latest && now - latest.time <= MAX_FRAME_AGE_MS) {
      if (placement && !frameStartResult?.repeatFrame) anchor.visible = false;
      return;
    }
    trackingReason = reality?.trackingReason;
    if (document.hidden || reality?.trackingStatus !== 'NORMAL' ||
      trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING' ||
      !reality.intrinsics || !reality.position) {
      loseTracking(document.hidden || !reality || trackingReason === 'INITIALIZING' || trackingReason === 'RELOCALIZING');
      return;
    }
    latest = { time: now, points: reality.worldPoints || [] };
    if (!placement) {
      collectSurfacePoints(latest.points, now);
      if (!pendingTap && now - lastScan >= SCAN_INTERVAL_MS) {
        lastScan = now;
        measuredRegion = null;
        centerSupported = false;
        scanPoint = pointsDown(CENTER) ? CENTER : LOWER_VIEW;
        if (pointsDown(scanPoint)) {
          const support = probeSupport(scanPoint, camera, recentPoints(now), scanPoint);
          measuredRegion = support.region;
          centerSupported = Boolean(measuredRegion || support.detected);
        }
      }
    }
    if (placement) {
      if (recovering || now - lastMapTime >= 200) {
        let agreement = compareTrackedMap(mapReference, latest.points);
        if (recovering && mapReference.size < 3 && agreement === 'unknown' && placementLandmarks.length >= 3) {
          if (now < nextLandmarkCheck) return;
          nextLandmarkCheck = now + SCAN_INTERVAL_MS;
          if (landmarksStillVisible()) agreement = 'matching';
        }
        lastMapTime = now;
        if (agreement === 'shifted') recovering = true;
        if (recovering) {
          recoveryFrames = agreement === 'matching' ? recoveryFrames + 1 : 0;
          if (recoveryFrames >= RECOVERY_FRAMES) recovering = false;
        }
        if (!recovering && (agreement === 'matching' || mapReference.size < 3)) rememberMap(latest.points);
      }
      anchor.visible = prepared && !recovering;
    }
    if (pendingTap && now >= nextSurfaceSearch) resolveTap(now);
    reportState();
  }

  function rememberMap(worldPoints) {
    for (const point of worldPoints) {
      if (isMapPoint(point) && !mapReference.has(point.id)) mapReference.set(point.id, { ...point.position });
    }
    // Preserve as coordenadas originais dos marcos mais próximos da mesa ao mudar de ângulo.
    if (mapReference.size > MAX_SURFACE_POINTS) {
      const byDistance = [...mapReference].sort((a, b) =>
        anchor.position.distanceToSquared(a[1]) - anchor.position.distanceToSquared(b[1]));
      for (const [id] of byDistance.slice(MAX_SURFACE_POINTS)) mapReference.delete(id);
    }
  }

  function landmarksStillVisible() {
    camera.updateMatrixWorld();
    const used = [];
    for (const landmark of placementLandmarks) {
      const ndc = new THREE.Vector3().copy(landmark).project(camera);
      if (ndc.z < -1 || ndc.z > 1 || Math.abs(ndc.x) >= 1 || Math.abs(ndc.y) >= 1) continue;
      try {
        const hits = xr.XrController.hitTest?.((ndc.x + 1) / 2, (1 - ndc.y) / 2, ['FEATURE_POINT']) ?? [];
        const match = hits.find(hit => hit.type === 'FEATURE_POINT' && hit.position &&
          new THREE.Vector3().copy(hit.position).distanceTo(landmark) <= 0.025 &&
          used.every(p => p.distanceTo(hit.position) >= 0.025));
        if (match) {
          used.push(new THREE.Vector3().copy(match.position));
          if (used.length >= 3) return true;
        }
      } catch {
        return false;
      }
    }
    return false;
  }

  function recentPoints(now) {
    const points = new Map();
    for (const point of surfacePoints.values()) {
      if (now - point.seenAt <= SURFACE_POINT_MAX_AGE_MS) points.set(point.id, point);
    }
    for (const point of latest.points) {
      if (isMapPoint(point)) points.set(point.id, point);
    }
    return points;
  }

  function probeSupport(point, view, mapPoints, screenPoint) {
    const aspect = viewport.clientWidth / viewport.clientHeight;
    const points = [...mapPoints.values()];
    const query = { ...point, aspect, camera: view, worldPoints: points };
    let region = points.length >= MIN_SURFACE_POINTS && measureSurfaceRegion(query);
    if (region) return { region };

    // Os pontos retornados por hitTest não têm IDs persistentes. Use-os só nesta medição.
    let detected;
    let estimated;
    let featureCount = 0;
    const sample = (x, y, types) => {
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      for (const hit of xr.XrController.hitTest?.(x, y, types) ?? []) {
        if (hit.type === 'FEATURE_POINT') {
          const samplePoint = { id: `hit-${featureCount}`, position: hit.position };
          if (isMapPoint(samplePoint)) {
            points.push(samplePoint);
            featureCount++;
          }
        } else if (types.length > 1 && screenPoint === point) {
          if (hit.type === 'DETECTED_SURFACE') detected ??= horizontalHitPosition(hit, view, point);
          if (hit.type === 'ESTIMATED_SURFACE') estimated ??= horizontalHitPosition(hit, view, point, hit.type);
        }
      }
    };
    try {
      sample(screenPoint.x, screenPoint.y, ['FEATURE_POINT', 'DETECTED_SURFACE', 'ESTIMATED_SURFACE']);
      if (detected) return { detected };
      for (const [dx, dy] of FEATURE_RING) {
        sample(screenPoint.x + 0.18 * dx / Math.max(1, aspect),
          screenPoint.y + 0.18 * dy * Math.min(1, aspect), ['FEATURE_POINT']);
      }
    } catch {
      // A nuvem do último quadro continua disponível quando a consulta nativa falha.
    }
    if (points.length >= 3) {
      region = measureSurfaceRegion({ ...query, minPoints: 3 });
      if (region && estimated && region.position.distanceTo(estimated) > 0.055) region = null;
    }
    return { region };
  }

  function resolveTap(now, atTouch = false) {
    if (now - pendingTap.time > TAP_LIFETIME_MS) {
      pendingTap = null;
      retry = true;
      return;
    }
    nextSurfaceSearch = now + SURFACE_SEARCH_INTERVAL_MS;
    const points = recentPoints(now);
    const { point, view } = pendingTap;
    let region = measuredRegion;
    let position;
    if (measuredRegion && now - lastScan <= MAX_FRAME_AGE_MS) {
      position = intersectMeasuredRegion(measuredRegion, point, view, points.values());
    }
    if (!position) {
      // Em tentativas posteriores, apenas a coleta usa a câmera atual. O raio de
      // posicionamento continua sendo o da imagem tocada.
      const support = probeSupport(point, view, points, atTouch ? point : CENTER);
      region = support.region;
      position = support.detected ?? region?.position;
    }
    if (!position) return;
    anchor.position.copy(position);
    anchor.rotation.y = Math.atan2(view.position.x - position.x, view.position.z - position.z);
    placementLandmarks = (region?.hull ?? []).filter((_, i, hull) => i % Math.ceil(hull.length / 8) === 0);
    placement = true;
    pendingTap = null;
    rememberMap(points.values());
    lastMapTime = now;
    anchor.visible = prepared;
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
          camera.position.set(0, 1, 0);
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
          if (hasCameraFrame && cameraShownAt == null) {
            cameraShownAt = performance.now();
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
    place(point) {
      if (signal.aborted || placement || document.hidden || cameraShownAt == null) return;
      const now = performance.now();
      if (!latest || now - latest.time > MAX_FRAME_AGE_MS || !pointsDown(point)) {
        retry = true;
        pendingTap = null;
        reportState();
        return;
      }
      // Conserve a pose do toque mesmo se novos pontos chegarem depois que o cliente se mover.
      pendingTap = { point, view: camera.clone(), time: now };
      retry = false;
      resolveTap(now, true);
      reportState();
    },
  };
}
