import * as THREE from 'three';
import { createDishPreview, createSurfaceLock } from './android-placement.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { XR_SCALE_DEFAULT, clampXrScale, isHorizontalSurface } from './android-webxr.js';

/**
 * Cena Three.js de uma sessão WebXR 'immersive-ar' (só Android, carregada sob demanda).
 *
 * A imagem de fundo é a câmera real composta pelo próprio navegador; aqui só se desenha
 * o produto. A posição vem do hit-test da WebXR (superfícies reais detectadas pelo
 * ARCore). Não há plano virtual nem superfície estimada: sem hit-test, nada é colocado.
 */

const TAP_MAX_AGE_MS = 600;

export async function createXrScene({ session, glbUrl, onProgress, onSurface, onTracking, onReset, onPlaced, onContextLost }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');

  const canvas = renderer.domElement;
  let contextLost = false;
  const onLost = (event) => { event.preventDefault(); contextLost = true; onContextLost?.(); };
  canvas.addEventListener('webglcontextlost', onLost);

  let refSpace, hitSource;
  try {
    await renderer.xr.setSession(session);
    refSpace = renderer.xr.getReferenceSpace();
    const viewerSpace = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: viewerSpace });
  } catch (error) {
    canvas.removeEventListener('webglcontextlost', onLost);
    renderer.dispose();
    throw error;
  }
  let transientSource = null;
  try {
    transientSource = await session.requestHitTestSourceForTransientInput?.({ profile: 'generic-touchscreen' });
  } catch { transientSource = null; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 30);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment(renderer);
  const envTarget = pmrem.fromScene(room, 0.04);
  const envTexture = envTarget.texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5a4a, 0.55));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  // Mira sobre a superfície real detectada (anel + ponto), alinhada à pose do hit-test.
  const reticle = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.05, 0.062, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.008, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff7a1a, depthWrite: false }),
  );
  reticle.add(ring, dot);
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  // Sombra de contato sobre a superfície real.
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShadowMaterial({ opacity: 0.38 }));
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  shadowCatcher.visible = false;
  scene.add(shadowCatcher);

  const preview = createDishPreview();
  const lock = createSurfaceLock();
  let repositioning = false;
  const pivot = new THREE.Group();
  pivot.visible = false;
  scene.add(pivot);
  let modelRadius = 0.06;

  const state = { placed: false, dragging: false, scale: XR_SCALE_DEFAULT, yaw: 0, surface: false, tracking: true };
  const reticlePos = new THREE.Vector3();
  const lastTap = { pos: new THREE.Vector3(), time: -Infinity };
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  let disposed = false;
  let lastView = 0;
  let trackingLostAt = null;

  const modelReady = new Promise((resolve, reject) => {
    new GLTFLoader().load(glbUrl, (gltf) => {
      if (disposed) return resolve();
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      const size = box.getSize(new THREE.Vector3());
      preview.setSize(size);
      modelRadius = Math.max(size.x, size.z) / 2 || modelRadius;
      const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      model.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = true;
        for (const material of [].concat(node.material)) {
          if (material.isMeshStandardMaterial) {
            material.envMap = envTexture;
            material.envMapIntensity = 0.85;
            material.needsUpdate = true;
          }
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
            if (material[key]) material[key].anisotropy = maxAniso;
          }
        }
      });
      pivot.add(model);
      syncObject();
      resolve();
    }, (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    }, reject);
  });
  modelReady.catch(() => {});

  function syncObject() {
    pivot.rotation.set(0, state.yaw, 0);
    pivot.scale.setScalar(state.scale);
    pivot.visible = state.placed && state.tracking;
    shadowCatcher.visible = pivot.visible;
    shadowCatcher.position.set(pivot.position.x, pivot.position.y + 0.0005, pivot.position.z);
    const reach = Math.max(0.05, modelRadius * state.scale * 1.6);
    sun.position.set(pivot.position.x - reach * 0.9, pivot.position.y + reach * 3.2, pivot.position.z + reach * 1.2);
    sun.target.position.copy(pivot.position);
    const cam = sun.shadow.camera;
    cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach;
    cam.near = 0.005; cam.far = reach * 8;
    cam.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  }

  /** Vira a frente do produto para o cliente ao colocar. */
  function faceViewer(position) {
    const xrCamera = renderer.xr.getCamera();
    xrCamera.getWorldPosition(tmpPos);
    state.yaw = Math.atan2(tmpPos.x - position.x, tmpPos.z - position.z) + preview.getYaw();
  }

  let cameraHeight;
  function horizontalPose(result) {
    const pose = result.getPose(refSpace);
    if (!pose) return null;
    const { orientation, position } = pose.transform;
    if (position.y >= cameraHeight || !isHorizontalSurface(orientation)) return null;
    return { pose, position };
  }

  function setSurface(found) {
    if (found === state.surface) return;
    state.surface = found;
    onSurface?.(found);
  }
  function setTracking(ok) {
    if (ok === state.tracking) return;
    state.tracking = ok;
    onTracking?.(ok);
  }

  // Um reset do espaço local invalida as coordenadas da mesa anterior.
  function resetSpace() {
    state.placed = state.dragging = false;
    repositioning = false;
    lock.reset();
    lastTap.time = -Infinity;
    reticle.visible = false;
    syncObject();
    setSurface(false);
    onReset?.();
  }
  refSpace.addEventListener('reset', resetSpace);

  renderer.setAnimationLoop((time, frame) => {
    if (disposed || contextLost || !frame) return;
    const viewerPose = frame.getViewerPose(refSpace);
    setTracking(Boolean(viewerPose) && !viewerPose.emulatedPosition);

    pivot.visible = shadowCatcher.visible = state.placed && state.tracking;
    const view = viewerPose?.views[0];
    if (view) lastView = performance.now();
    if (state.tracking) trackingLostAt = null;
    else {
      trackingLostAt ??= time;
      if (state.placed && time - trackingLostAt >= 1500) resetSpace();
    }
    if (!state.placed && (!repositioning || !state.surface) && view && pivot.children.length) {
      preview.draw(pivot, view.transform.matrix, view.projectionMatrix);
    }
    if (!state.tracking) {
      lock.reset();
      reticle.visible = false;
      state.dragging = false;
      lastTap.time = -Infinity;
      setSurface(false);
      renderer.render(scene, camera);
      return;
    }
    cameraHeight = viewerPose.transform.position.y;

    // Superfície no centro da tela (mira).
    let found = false;
    for (const result of frame.getHitTestResults(hitSource)) {
      const hit = horizontalPose(result);
      if (!hit) continue;
      reticle.matrix.fromArray(hit.pose.transform.matrix);
      reticle.matrix.decompose(reticlePos, tmpQuat, tmpScale);
      found = true;
      break;
    }
    reticle.visible = found && repositioning && pivot.children.length > 0;
    if (reticle.visible) pivot.visible = false;
    setSurface(found);
    if (!state.placed && !repositioning && pivot.children.length && !state.dragging &&
        lock.sample(found ? reticlePos : null, time)) {
      placeAt(reticlePos);
      onPlaced?.();
    }

    // Superfície sob o dedo (toque e arraste).
    if (transientSource) {
      for (const input of frame.getHitTestResultsForTransientInput(transientSource)) {
        if (input.inputSource?.handedness && input.inputSource.handedness !== 'none') continue;
        const hit = input.results.map(horizontalPose).find(Boolean);
        if (!hit) continue;
        lastTap.pos.set(hit.position.x, hit.position.y, hit.position.z);
        lastTap.time = performance.now();
        if (state.dragging && state.placed && Math.abs(lastTap.pos.y - pivot.position.y) < 0.035) {
          pivot.position.set(lastTap.pos.x, pivot.position.y, lastTap.pos.z);
          syncObject();
        }
        break;
      }
    }
    renderer.render(scene, camera);
  });

  function placeAt(position) {
    pivot.position.copy(position);
    if (!state.placed) faceViewer(position);
    state.placed = true;
    repositioning = false;
    reticle.visible = false;
    syncObject();
  }

  return {
    modelReady,
    lastViewTime: () => lastView,
    isPlaced: () => state.placed,
    hasSurface: () => state.surface,
    getScale: () => state.scale,
    getYaw: () => state.placed ? state.yaw : preview.getYaw(),
    movePreview(dx, dy) {
      if (!state.placed && !repositioning) preview.move(preview.point.x + dx, preview.point.y + dy);
    },
    /** Coloca onde o dedo tocou; sem hit sob o dedo, usa a mira. Sem superfície real, não coloca. */
    placeAtTap() {
      if (!state.tracking || !pivot.children.length) return false;
      if (performance.now() - lastTap.time <= TAP_MAX_AGE_MS) { placeAt(lastTap.pos); return true; }
      if (state.surface) { placeAt(reticlePos); return true; }
      return false;
    },
    setDragging(on) { state.dragging = Boolean(on); lock.reset(); },
    setScale(value) { state.scale = clampXrScale(value); syncObject(); },
    setYaw(rad) {
      if (!state.placed) { lock.reset(); preview.setYaw(rad); return; }
      state.yaw = rad;
      syncObject();
    },
    remove() {
      state.placed = state.dragging = false;
      repositioning = true;
      lastTap.time = -Infinity;
      lock.reset();
      syncObject();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      refSpace.removeEventListener('reset', resetSpace);
      try { hitSource.cancel(); } catch { /* sessão já encerrada */ }
      try { transientSource?.cancel(); } catch { /* sessão já encerrada */ }
      canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) {
          for (const material of [].concat(node.material)) {
            for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
            material.dispose();
          }
        }
      });
      envTarget.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
