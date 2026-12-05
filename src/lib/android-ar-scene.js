import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAMERA_HEIGHT_M,
  CAMERA_PITCH_DEG,
  DEG,
  SCALE_DEFAULT,
  clampScale,
  clampToPlane,
  rayPlaneHit,
} from './android-ar-math.js';

/**
 * Cena Three.js transparente desenhada SOBRE o vídeo da câmera (carregada sob demanda,
 * só no Android). O modelo é o GLB original do produto, sem alterações.
 *
 * Não há rastreamento espacial: o "chão" é um plano virtual y = 0 diante de uma câmera
 * virtual a CAMERA_HEIGHT_M de altura. Opcionalmente a orientação da câmera virtual pode
 * seguir o giroscópio (somente rotação) via setCameraQuaternion().
 */

const lowEnd = () => (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

export async function createArScene({ canvas, glbUrl, onProgress, onContextLost }) {
  const small = lowEnd();
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !small,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.02, 30);
  const fixedQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-CAMERA_PITCH_DEG * DEG, 0, 0, 'YXZ'));
  camera.position.set(0, CAMERA_HEIGHT_M, 0);
  camera.quaternion.copy(fixedQuaternion);

  // Iluminação: ambiente procedural (sem baixar HDR) + luz principal que gera a sombra.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5a4a, 0.55));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  // Plano invisível que só recebe a sombra do hambúrguer.
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.38 }));
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  // GLB original (nenhuma cópia, nenhuma modificação do arquivo).
  const gltf = await new Promise((resolve, reject) => {
    new GLTFLoader().load(glbUrl, resolve, (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    }, reject);
  });

  const model = gltf.scene;
  const pivot = new THREE.Group();
  pivot.add(model);
  // Base em y = 0 e centro em x/z = 0, sem alterar o arquivo (só o objeto em memória).
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  const size = box.getSize(new THREE.Vector3());
  const modelRadius = Math.max(size.x, size.z) / 2;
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
  scene.add(pivot);
  pivot.visible = false;

  const state = { placed: false, x: 0, z: -0.7, yaw: 0, scale: SCALE_DEFAULT, gyro: false };
  let raf = 0;
  let disposed = false;
  let contextLost = false;

  function syncObject() {
    pivot.position.set(state.x, 0, state.z);
    pivot.rotation.y = state.yaw;
    pivot.scale.setScalar(state.scale);
    pivot.visible = state.placed;
    shadowCatcher.position.set(state.x, 0.0005, state.z);
    // A luz e o volume de sombra acompanham o objeto e o tamanho escolhido.
    const reach = modelRadius * state.scale * 1.6;
    sun.position.set(state.x - reach * 0.9, reach * 3.2, state.z + reach * 1.2);
    sun.target.position.set(state.x, 0, state.z);
    const cam = sun.shadow.camera;
    cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach;
    cam.near = 0.01; cam.far = reach * 8;
    cam.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  }

  function renderNow() {
    raf = 0;
    if (disposed || contextLost) return;
    renderer.render(scene, camera);
    if (state.gyro) requestRender();
  }
  function requestRender() {
    if (!raf && !disposed) raf = requestAnimationFrame(renderNow);
  }

  const onLost = (event) => {
    event.preventDefault();
    contextLost = true;
    onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  function hitPlane(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector3(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1), 0.5);
    camera.updateMatrixWorld(true);
    ndc.unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    return rayPlaneHit(camera.position, dir, 0);
  }

  const api = {
    hitPlane,
    isPlaced: () => state.placed,
    getPosition: () => ({ x: state.x, z: state.z }),
    getScale: () => state.scale,
    getYaw: () => state.yaw,
    setPosition(x, z) {
      const p = clampToPlane({ x, z });
      state.x = p.x; state.z = p.z;
      syncObject(); requestRender(); api.onChange?.();
    },
    place(x, z) {
      state.placed = true;
      api.setPosition(x, z);
    },
    placeAtScreenCenter() {
      const rect = canvas.getBoundingClientRect();
      const hit = hitPlane(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (hit) api.place(hit.x, hit.z);
      return Boolean(hit);
    },
    setScale(value) {
      state.scale = clampScale(value);
      syncObject(); requestRender(); api.onChange?.();
    },
    setYaw(rad) {
      state.yaw = rad;
      syncObject(); requestRender(); api.onChange?.();
    },
    remove() {
      state.placed = false;
      syncObject(); requestRender(); api.onChange?.();
    },
    setFov(deg) {
      if (!Number.isFinite(deg)) return;
      camera.fov = deg;
      camera.updateProjectionMatrix();
      requestRender();
    },
    resize(width, height) {
      if (!width || !height || disposed) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      requestRender();
    },
    /** quaternion [x,y,z,w] vindo do giroscópio; null volta à câmera fixa. */
    setCameraQuaternion(q) {
      state.gyro = Boolean(q);
      if (q) camera.quaternion.set(q[0], q[1], q[2], q[3]);
      else camera.quaternion.copy(fixedQuaternion);
      requestRender();
    },
    requestRender,
    stats: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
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
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
    onChange: null,
  };

  syncObject();
  return api;
}
