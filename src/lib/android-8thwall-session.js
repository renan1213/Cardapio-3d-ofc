import * as THREE from 'three';
import { disposeModel, modelTextures, takeModel } from './model-assets.js';
import { addModelLighting, createContactShadow } from './model-lighting.js';
import { planeTarget } from './android-8thwall-drag.js';
import { compareTrackedMap, isMapPoint, horizontalHitPosition, supportedEstimate, measureSurfaceRegion } from './android-8thwall-surface.js';
import { loadEngine, loadSlam } from './xr-engine.js';
import { createDishAppearance, createDishMotion, createDishPreview, createSurfaceLock } from './android-placement.js';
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
  const motion = createDishMotion(anchor);
  const base = new THREE.Vector3();
  const facing = new THREE.Quaternion();
  const lastCamera = new THREE.Vector3();
  const lastRotation = new THREE.Quaternion();
  let recovering = false;
  let mapChanged = false;
  let settled = false;
  let approximate = false;
  let placedScale = 1;
  let lastGood = -Infinity;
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
    motion.preview(createDishAppearance(asset.scene));
    anchor.add(centeredModel);
    shadow = createContactShadow(modelSize);
    if (shadow) { shadow.visible = false; anchor.add(shadow); }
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

  function measure(touch, early = false) {
    let estimate;
    camera.updateMatrixWorld();
    // A superfície detectada pelo motor também serve em mesas com poucos pontos.
    if (nativeHitAvailable && xr.XrController.hitTest) {
      try {
        const types = early ? ['DETECTED_SURFACE', 'ESTIMATED_SURFACE'] : ['DETECTED_SURFACE'];
        const hits = xr.XrController.hitTest(touch.x, touch.y, types);
        for (const hit of hits ?? []) {
          const base = horizontalHitPosition(hit, camera, touch);
          if (base) return { position: base, confirmed: true };
          if (early && !estimate) estimate = supportedEstimate(hit, camera, touch, points);
        }
      } catch {
        nativeHitAvailable = false;
      }
    }
    return measureSurfaceRegion({
      ...touch, camera, worldPoints: points, minPoints: 3, aspect: canvas.width / canvas.height,
    }) ?? (estimate && { position: estimate });
  }

  function rememberMap(now) {
    lastReference = now;
    reference = new Map(points.filter(isMapPoint).map(p => [p.id, { ...p.position }]));
  }

  function place(position, now, manual = false) {
    const scale = preview.fit(position, camera.matrixWorld.elements, camera.projectionMatrix.elements);
    if (!scale) return false;
    placedScale = scale;
    approximate = manual;
    planeY = position.y;
    base.copy(position);
    // Olhando de cima, milímetros de erro no ponto não devem girar o prato em 180°.
    const right = camera.matrixWorld.elements;
    const yaw = Math.atan2(-right[2], right[0]);
    facing.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw + preview.getYaw());
    placed = true;
    mapChanged = recovering = false;
    settled = false;
    motion.start(base, facing, now, placedScale);
    rememberMap(now);
    return true;
  }

  function renderPlacement(now) {
    settled = motion.advance(now);
    motion.remember(camera.matrixWorld.elements);
    lastCamera.copy(camera.position);
    lastRotation.copy(camera.quaternion);
    lastGood = now;
    if (shadow) shadow.visible = settled;
    if (settled) update('placed', approximate ? 'Posição aproximada. Arraste para ajustar.' : undefined);
  }

  function pausePlacement() {
    if (!recovering) {
      // Guarde também o último ajuste feito por gestos.
      if (settled) {
        base.copy(anchor.position);
        facing.copy(anchor.quaternion);
      }
      gesture = null;
      recovering = true;
      lock.reset();
      lastScan = -Infinity;
      update('lost');
    }
  }

  function scan(now, point) {
    if (gesture || now - lastScan < 55) return;
    lastScan = now;
    const next = measure(point, true);
    if (!lock.sample(next?.position, now, next?.confirmed) || !prepared) return;
    if (place(next.position, now)) renderPlacement(now);
  }

  function drawPreview(now) {
    preview.draw(anchor, camera.matrixWorld.elements, camera.projectionMatrix.elements);
    if (now - scanStart > 1200 && !tracked) update('scanning', 'Mova o celular de lado, mostrando a borda da mesa.');
    else if (now - scanStart > 1200 && !preview.approximate(camera.matrixWorld.elements, camera.projectionMatrix.elements)) {
      update('scanning', 'Incline o celular para baixo, em direção à mesa.');
    } else if (now - scanStart > 1200) update('scanning', 'Buscando a mesa. Você também pode fixar por aproximação.', true);
    else update('scanning');
  }

  function onUpdate({ frameStartResult, processCpuResult }) {
    if (signal.aborted) return;
    if (frameStartResult?.cameraTexture && frameStartResult.textureWidth > 1 && frameStartResult.textureHeight > 1) {
      hasCameraFrame = true;
    }
    const reality = processCpuResult?.reality;
    if (reality?.lighting?.exposure) updateLighting?.(reality.lighting.exposure);
    if (!camera || !hasCameraFrame) return;

    const now = performance.now();
    if (!scanStart) scanStart = now;
    points = reality?.worldPoints ?? [];
    camera.updateMatrixWorld();
    tracked = reality?.trackingStatus === 'NORMAL' && !!reality.position && !!reality.rotation &&
      camera.projectionMatrix.elements[0] > 0 && camera.projectionMatrix.elements[5] > 0;
    if (!placed) {
      if (prepared) drawPreview(now);
      if (tracked) scan(now, preview.point);
      return;
    }
    if (!tracked) {
      pausePlacement();
      motion.hold(camera.matrixWorld.elements);
      return;
    }

    // Uma pose inválida também pode vir marcada NORMAL ao reiniciar o mapa.
    const jump = camera.position.distanceTo(lastCamera) > .25 ||
      camera.quaternion.angleTo(lastRotation) > .8;
    if (recovering || jump || now - lastReference >= 250) {
      const status = compareTrackedMap(reference, points);
      if (status === 'shifted') mapChanged = true;
      if (mapChanged || (jump && status !== 'matching')) pausePlacement();
      if (recovering) {
        motion.hold(camera.matrixWorld.elements);
        // Nunca escolha automaticamente outro plano depois de o SLAM trocar a origem:
        // isso pode colocar o prato numa altura diferente da mesa original.
        // Mantenha a última projeção e exija reposicionamento explícito do usuário.
        if (mapChanged) {
          update('lost', 'A referência da mesa mudou. Toque em Reposicionar para fixar novamente.');
          return;
        }
        const continuous = !jump && now - lastGood < 1000 && status === 'unknown';
        if (status !== 'matching' && !continuous) {
          // Sem evidência suficiente de que a origem espacial é a mesma, não
          // recalibre automaticamente para outro ponto/altura.
          update('lost', 'Recuperando a mesma mesa. Se não voltar, toque em Reposicionar.');
          return;
        }
        motion.start(base, facing, now, placedScale);
        mapChanged = settled = recovering = false;
      }
      if (points.length >= 3) rememberMap(now);
      else lastReference = now;
    }
    renderPlacement(now);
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
    if (approximate) {
      if (Math.hypot(x - base.x, z - base.z) <= .45) anchor.position.set(x, planeY, z);
      return;
    }
    const support = measure({ x: (projected.x + 1) / 2, y: (1 - projected.y) / 2 });
    if (support && Math.abs(support.position.y - planeY) < 0.035) anchor.position.set(x, planeY, z);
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
    fixHere() {
      if (placed || !prepared || !tracked || gesture || signal.aborted) return;
      const result = measure(preview.point, true);
      const position = result?.position ?? preview.approximate(camera.matrixWorld.elements, camera.projectionMatrix.elements);
      if (position && place(position, performance.now(), !result)) renderPlacement(performance.now());
    },
    reposition() {
      if (!placed || signal.aborted) return;
      placed = mapChanged = settled = recovering = false;
      gesture = null;
      lock.reset();
      motion.preview();
      if (shadow) shadow.visible = false;
      preview.move(.5, .5);
      scanStart = performance.now();
      lastScan = scanStart + 300;
      drawPreview(scanStart);
    },
    begin(touch) {
      if (signal.aborted || !cameraShown || !prepared || gesture || (placed && (!settled || recovering))) return false;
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
      } else if (settled && !recovering && tracked && Number.isFinite(delta)) anchor.rotation.y += delta;
    },
    cancel() {
      if (!gesture) return;
      if (gesture.preview) preview.move(gesture.x, gesture.y);
      else anchor.position.copy(gesture.position);
      gesture = null;
    },
  };
}
