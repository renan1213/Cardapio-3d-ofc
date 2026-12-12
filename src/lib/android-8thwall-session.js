import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './model-assets.js';
import { addModelLighting, createContactShadow } from './model-lighting.js';
import { planeTarget } from './android-8thwall-drag.js';
import { compareTrackedMap, isMapPoint, horizontalHitPosition, measureSurfaceRegion } from './android-8thwall-surface.js';
import { loadEngine, loadSlam } from './xr-engine.js';
import { createDishPreview, createSurfaceLock } from './android-placement.js';
const CAMERA_ERROR = 'Não foi possível abrir a câmera traseira. Confira a permissão de câmera e feche outros apps que estejam usando a câmera.';
const ENGINE_ERROR = 'Não foi possível iniciar a realidade aumentada. Verifique a conexão e use um navegador Android atualizado.';
const GRAPHICS_ERROR = 'O navegador interrompeu a imagem da câmera em realidade aumentada.';
const MODEL_ERROR = 'Não foi possível carregar o modelo 3D deste produto. Verifique a conexão e abra novamente.';
export function startAndroidAr({ canvas, glbUrl, signal, update, fail, showCamera }) {
  const viewport = canvas.parentElement;
  const anchor = new THREE.Group();
  anchor.visible = false;
  const centeredModel = new THREE.Group();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const grabBounds = new THREE.Box3();
  let planeY = 0;
  let gesture;
  let placed = false;
  let tracked = false;
  let points = [];
  let reference = new Map();
  let lastReference = -Infinity;
  let lostAt = null;
  let lastScan = -Infinity;
  const preview = createDishPreview();
  const lock = createSurfaceLock();
  let nativeHitAvailable = true;
  let scanStart = 0;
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
    preview.setSize(modelSize);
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

  function measure(touch) {
    camera.updateMatrixWorld();
    // A superfície detectada pelo motor também serve em mesas com poucos pontos.
    if (nativeHitAvailable && xr.XrController.hitTest) {
      try {
        const hits = xr.XrController.hitTest(touch.x, touch.y, ['DETECTED_SURFACE']);
        for (const hit of hits ?? []) {
          const base = horizontalHitPosition(hit, camera, touch);
          if (base) return base;
        }
      } catch {
        nativeHitAvailable = false;
      }
    }
    return measureSurfaceRegion({
      ...touch, camera, worldPoints: points, aspect: canvas.width / canvas.height,
    })?.position;
  }

  function place(base) {
    planeY = base.y;
    anchor.position.copy(base);
    const yaw = Math.atan2(camera.position.x - base.x, camera.position.z - base.z);
    anchor.rotation.set(0, yaw + preview.getYaw(), 0);
    anchor.visible = placed = true;
    reference = new Map(points.filter(isMapPoint).map(p => [p.id, { ...p.position }]));
    update('placed');
  }

  function drawPreview(now) {
    camera.updateMatrixWorld();
    preview.draw(anchor, camera.matrixWorld.elements, camera.projectionMatrix.elements);
    if (now - scanStart > 6000) update('scanning', 'Prévia na câmera. Arraste o prato ou aponte para uma área com mais detalhes.');
    else update('scanning');
  }

  function onUpdate({ frameStartResult, processCpuResult }) {
    if (signal.aborted) return;
    if (frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1 && frameStartResult.textureHeight > 1) {
      hasCameraFrame = true;
    }
    const reality = processCpuResult?.reality;
    if (reality?.lighting?.exposure) updateLighting?.(reality.lighting.exposure);
    if (!prepared || !camera || !hasCameraFrame) return;

    const now = performance.now();
    if (!scanStart) scanStart = now;
    points = reality?.worldPoints ?? [];
    tracked = reality?.trackingStatus === 'NORMAL' && !!reality.intrinsics &&
      !!reality.position && !!reality.rotation;
    if (!tracked) {
      lock.reset();
      if (placed) {
        gesture = null;
        lostAt ??= now;
        if (now - lostAt < 1500) {
          anchor.visible = false;
          update('lost');
          return;
        }
        placed = false;
        lostAt = null;
        scanStart = now;
      }
      drawPreview(now);
      return;
    }

    if (placed && lostAt !== null) {
      // Um mapa reinicializado não compartilha necessariamente a origem do anterior.
      const status = compareTrackedMap(reference, points);
      if (status === 'unknown' && now - lostAt < 1500) return;
      if (status !== 'matching') {
        lock.reset();
        placed = false;
        scanStart = now;
        lastScan = -Infinity;
      }
      lostAt = null;
    }
    if (placed) {
      anchor.visible = true;
      if (points.length >= 3 && now - lastReference >= 250) {
        lastReference = now;
        reference = new Map(points.filter(isMapPoint).map(p => [p.id, { ...p.position }]));
      }
      update('placed');
      return;
    }
    drawPreview(now);
    // Atualiza a prévia em cada quadro, mas limita a medição a 10 Hz.
    if (gesture || now - lastScan < 100) return;
    lastScan = now;
    const base = measure(preview.point);
    if (lock.sample(base, now)) place(base);
  }

  function move(touch) {
    if (!gesture || !anchor.visible) return;
    if (gesture.preview) {
      preview.move(touch.x + gesture.dx, touch.y + gesture.dy);
      return;
    }
    if (!tracked) return;
    const point = planeTarget({ camera, touch, planeY, maxReach: 2.5 });
    if (!point) return;
    const x = point.x + gesture.offset.x;
    const z = point.z + gesture.offset.y;
    // Não arrasta para fora do apoio nem muda de altura para outra superfície.
    const projected = new THREE.Vector3(x, planeY, z).project(camera);
    if (![projected.x, projected.y, projected.z].every(Number.isFinite) || Math.abs(projected.z) > 1) return;
    const support = measure({ x: (projected.x + 1) / 2, y: (1 - projected.y) / 2 });
    if (support && Math.abs(support.y - planeY) < 0.035) anchor.position.set(x, planeY, z);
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
        },
        onUpdate,
        onRender: () => {
          if (hasCameraFrame && !cameraShown && !signal.aborted) {
            cameraShown = true;
            showCamera();
          }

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
      if (signal.aborted || !cameraShown || !prepared || gesture || lostAt !== null) return false;
      if (!placed) {
        lock.reset();
        const { x, y } = preview.point;
        gesture = { preview: true, x, y, dx: x - touch.x, dy: y - touch.y };
        return true;
      }
      if (!tracked) return false;
      anchor.updateWorldMatrix(true, true);
      const point = planeTarget({ camera, touch, planeY, maxReach: 2.5 });
      if (!point) return false;
      const offset = new THREE.Vector2();
      ray.setFromCamera(ndc.set(2 * touch.x - 1, 1 - 2 * touch.y), camera);
      if (ray.ray.intersectsBox(grabBounds.setFromObject(centeredModel))) {
        offset.set(anchor.position.x - point.x, anchor.position.z - point.z);
      }
      gesture = { offset, position: anchor.position.clone() };
      return true;
    },
    move,
    end(touch) {
      move(touch);
      gesture = null;
    },
    rotate(delta) {
      if (!placed) {
        lock.reset();
        preview.setYaw(preview.getYaw() + delta);
      } else if (anchor.visible && tracked && Number.isFinite(delta)) anchor.rotation.y += delta;
    },
    cancel() {
      if (!gesture) return;
      if (gesture.preview) preview.move(gesture.x, gesture.y);
      else anchor.position.copy(gesture.position);
      gesture = null;
    },
  };
}
