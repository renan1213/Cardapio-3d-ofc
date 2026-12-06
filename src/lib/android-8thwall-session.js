import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './android-8thwall-assets.js';
import { addModelLighting, createContactShadow } from './android-8thwall-model.js';
const ENGINE_URL = `${import.meta.env.BASE_URL}${__ANDROID_XR_ENGINE_PATH__}xr.js`;
// Sem detector de ângulo/superfície: o hambúrguer vive num plano horizontal virtual,
// poucos centímetros abaixo da câmera no primeiro toque, e fica ancorado no mundo.
const TABLE_DROP = 0.45;
const FIRST_DISTANCE = 0.5;
const MAX_REACH = 3;
const MIN_DOWNWARD = 0.1;
// Aumento sobre a largura configurada no cardápio (1 = tamanho configurado).
const SIZE_BOOST = 1.25;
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
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const grabBounds = new THREE.Box3();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let gesture;
  let placed = false;
  let userPlaced = false;
  let tracking = false;
  let xr;
  let renderer;
  let camera;
  let scene;
  let updateLighting;
  let stream;
  let gltf;
  let prepared = false;
  let hasCameraFrame = false;
  let cameraShown = false;
  let shadow;
  let installed = false;
  let previousThree;
  let stage = 'carregando motor';

  function reportError(message, error, failedStage = stage) {
    queueMicrotask(() => {
      if (signal.aborted) return;
      console.warn(`[8th Wall] ${failedStage}`, error ?? message);
      fail(message);
    });
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(viewport.clientWidth * ratio));
    const height = Math.max(1, Math.round(viewport.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height) return;
    if (renderer) renderer.setSize(width, height, false);
    else {
      canvas.width = width;
      canvas.height = height;
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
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
    gesture = null;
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
    anchor.scale.setScalar(baseScale * SIZE_BOOST);
    anchor.add(centeredModel);
    shadow = createContactShadow(modelSize);
    if (shadow) anchor.add(shadow);
    gltf = asset;
    prepareModel();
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
  }

  // Primeira colocação: à frente da câmera, sobre o plano virtual. Não depende de ângulo nem de rastreamento.
  function placeFirst() {
    camera.updateMatrixWorld();
    const origin = camera.getWorldPosition(new THREE.Vector3());
    const forward = camera.getWorldDirection(new THREE.Vector3());
    forward.y = 0;
    if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1);
    forward.normalize();
    tablePlane.constant = -(origin.y - TABLE_DROP);
    anchor.position.copy(origin).addScaledVector(forward, FIRST_DISTANCE);
    anchor.position.y = origin.y - TABLE_DROP;
    // Gira uma única vez para a frente do hambúrguer olhar para você. Depois fica parado no mundo.
    anchor.rotation.set(0, Math.atan2(-forward.x, -forward.z), 0);
    placed = true;
  }

  function surfacePoint(touch) {
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc.set(2 * touch.x - 1, 1 - 2 * touch.y), camera);
    if (ray.ray.direction.y > -MIN_DOWNWARD) return null;
    const point = ray.ray.intersectPlane(tablePlane, hit);
    if (!point || point.distanceTo(ray.ray.origin) > MAX_REACH) return null;
    return point;
  }

  function onUpdate({ frameStartResult, processCpuResult }) {
    if (frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1 && frameStartResult.textureHeight > 1) {
      hasCameraFrame = true;
    }
    const reality = processCpuResult?.reality;
    // Só orienta a pessoa. Não esconde nem move o hambúrguer.
    if (reality) tracking = reality.trackingStatus === 'NORMAL';
    if (reality?.lighting?.exposure) updateLighting?.(reality.lighting.exposure);
    if (!prepared || !camera) return;
    if (!placed) placeFirst();
    // Depois de colocado, a posição e a rotação nunca mais são recalculadas pela câmera.
    anchor.visible = true;
  }

  function move(touch) {
    if (!gesture) return;
    const point = surfacePoint(touch);
    if (!point) return;
    const x = point.x + gesture.offset.x;
    const z = point.z + gesture.offset.y;
    // Nunca aceita posição inválida: o hambúrguer fica onde estava.
    if (Number.isFinite(x) && Number.isFinite(z)) anchor.position.set(x, anchor.position.y, z);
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
    xr.XrController.configure({ disableWorldTracking: false, enableWorldPoints: false, enableLighting: true, scale: 'absolute' });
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
        },
        onUpdate,
        onRender: () => {
          if (hasCameraFrame && anchor.visible && !cameraShown) {
            cameraShown = true;
            showCamera();
          }
          if (cameraShown && !gesture) update(tracking ? (userPlaced ? 'placed' : 'manual') : 'mapping');
        },
      },
    ]);
    canvas.addEventListener('webglcontextlost', () => reportError(GRAPHICS_ERROR, 'Contexto WebGL perdido'), { signal });
    xr.run({ canvas, allowedDevices, cameraConfig: { direction: xr.XrConfig.camera().BACK } });
  }

  boot().catch((error) => reportError(ENGINE_ERROR, error));
  loadModel().catch((error) => reportError(MODEL_ERROR, error, 'carregando GLB'));

  return {
    begin(touch) {
      if (signal.aborted || !cameraShown || !placed || gesture) return false;
      anchor.updateWorldMatrix(true, true);
      const offset = new THREE.Vector2();
      gesture = { offset, position: anchor.position.clone() };
      const point = surfacePoint(touch);
      if (point) {
        // Se tocou no hambúrguer, ele não pula; se tocou fora, ele vai até o ponto tocado.
        const grabbed = ray.ray.intersectsBox(grabBounds.setFromObject(centeredModel));
        if (grabbed) offset.set(anchor.position.x - point.x, anchor.position.z - point.z);
      }
      move(touch);
      return true;
    },
    move,
    end(touch) {
      if (!gesture) return;
      move(touch);
      gesture = null;
      userPlaced = true;
      update(tracking ? 'placed' : 'mapping');
    },
    cancel() {
      if (!gesture) return;
      anchor.position.copy(gesture.position);
      gesture = null;
    },
  };
}
