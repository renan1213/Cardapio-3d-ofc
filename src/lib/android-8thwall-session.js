import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './android-8thwall-assets.js';
import { addModelLighting, createContactShadow } from './android-8thwall-model.js';
const ENGINE_URL = `${import.meta.env.BASE_URL}${__ANDROID_XR_ENGINE_PATH__}xr.js`;
// Distância de composição manual, em metros. O toque não mede o tampo.
const MANUAL_DEPTH = 0.55;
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
  const point = new THREE.Vector2(0.5, 0.56);
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const projected = new THREE.Vector3();
  const grabBounds = new THREE.Box3();
  const previewTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.34);
  let depth = MANUAL_DEPTH;
  let gesture;
  let placed = false;
  let fixed = false;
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
    anchor.scale.setScalar(baseScale);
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

  function positionFromScreen() {
    camera.updateMatrixWorld();
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    projected.set(2 * point.x - 1, 1 - 2 * point.y, 0)
      .applyMatrix4(camera.projectionMatrixInverse);
    projected.multiplyScalar(-depth / projected.z);
    anchor.position.copy(camera.localToWorld(projected));
    if (gesture?.fixed) {
      anchor.quaternion.copy(gesture.orientation);
    } else if (tracking) {
      const right = projected.set(1, 0, 0).applyQuaternion(camera.quaternion);
      anchor.rotation.set(0, Math.atan2(-right.z, right.x), 0);
    } else {
      anchor.quaternion.copy(camera.quaternion).multiply(previewTilt);
    }
  }

  function onUpdate({ frameStartResult, processCpuResult }) {
    if (frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1 && frameStartResult.textureHeight > 1) {
      hasCameraFrame = true;
    }
    const reality = processCpuResult?.reality;
    if (reality) {
      tracking = reality.trackingStatus === 'NORMAL' && Boolean(reality.position && reality.intrinsics);
      updateLighting?.(reality.lighting?.exposure);
    }
    if (!prepared || !camera) return;
    if (!fixed) {
      positionFromScreen();
      fixed = placed && tracking && !gesture;
    }
    anchor.visible = true;
  }

  function move(touch) {
    if (!gesture) return;
    point.set(
      THREE.MathUtils.clamp(touch.x + gesture.offset.x, 0, 1),
      THREE.MathUtils.clamp(touch.y + gesture.offset.y, 0, 1),
    );
    positionFromScreen();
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
            update('manual');
            showCamera();
          }
        },
        onPaused: () => { tracking = false; },
      },
    ]);
    canvas.addEventListener('webglcontextlost', () => reportError(GRAPHICS_ERROR, 'Contexto WebGL perdido'), { signal });
    xr.run({ canvas, allowedDevices, cameraConfig: { direction: xr.XrConfig.camera().BACK } });
  }

  boot().catch((error) => reportError(ENGINE_ERROR, error));
  loadModel().catch((error) => reportError(MODEL_ERROR, error, 'carregando GLB'));

  return {
    begin(touch) {
      if (signal.aborted || !cameraShown || gesture) return false;
      camera.updateMatrixWorld();
      anchor.updateWorldMatrix(true, true);
      ray.setFromCamera(ndc.set(2 * touch.x - 1, 1 - 2 * touch.y), camera);
      const grabbed = ray.ray.intersectsBox(grabBounds.setFromObject(centeredModel));
      const offset = new THREE.Vector2();
      gesture = { offset, depth, point: point.clone(), fixed, placed,
        position: anchor.position.clone(), orientation: anchor.quaternion.clone() };
      if (grabbed) {
        projected.copy(anchor.position).project(camera);
        offset.set((1 + projected.x) / 2 - touch.x, (1 - projected.y) / 2 - touch.y);
        depth = Math.max(camera.near * 2, -camera.worldToLocal(projected.copy(anchor.position)).z);
      } else {
        depth = MANUAL_DEPTH;
      }
      fixed = false;
      move(touch);
      return true;
    },
    move,
    end(touch) {
      if (!gesture) return;
      move(touch);
      gesture = null;
      placed = true;
      fixed = tracking;
      update('placed');
    },
    cancel() {
      if (!gesture) return;
      depth = gesture.depth;
      point.copy(gesture.point);
      fixed = gesture.fixed;
      placed = gesture.placed;
      anchor.position.copy(gesture.position);
      anchor.quaternion.copy(gesture.orientation);
      gesture = null;
    },
  };
}
