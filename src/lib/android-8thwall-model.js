import {
  CanvasTexture, DirectionalLight, FrontSide, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial,
  OrthographicCamera, PlaneGeometry, Raycaster, Scene, Vector3,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export function addModelLighting(scene) {
  const light = new DirectionalLight(0xfffaf2, 1.9);
  light.position.set(1, 3, 2);
  scene.add(new HemisphereLight(0xffffff, 0x98897c, 1.5), light);
}

export function grabModel(camera, transform, bounds, point) {
  camera.updateMatrixWorld();
  const raycaster = new Raycaster();
  raycaster.setFromCamera({ x: point.x * 2 - 1, y: 1 - point.y * 2 }, camera);
  raycaster.ray.applyMatrix4(new Matrix4().copy(transform).invert());
  if (!raycaster.ray.intersectsBox(bounds)) return null;
  const base = new Vector3().applyMatrix4(transform).project(camera);
  return { x: (base.x + 1) / 2 - point.x, y: (1 - base.y) / 2 - point.y };
}

export function createModelPreview(model, size) {
  const scene = new Scene();
  const replica = clone(model);
  const skeletons = new Set();
  const previewMaterials = new Map();
  function makePreviewMaterial(material) {
    if (previewMaterials.has(material)) return previewMaterials.get(material);
    const pale = material.clone();
    pale.transparent = true;
    pale.opacity *= 0.24;
    pale.side = FrontSide;
    if (pale.emissive) {
      pale.emissive.setHex(0xd8d0c2);
      pale.emissiveIntensity = 0.42;
    }
    previewMaterials.set(material, pale);
    return pale;
  }

  replica.traverse((node) => {
    if (node.isSkinnedMesh) skeletons.add(node.skeleton);
    if (!node.isMesh || !node.material) return;
    const { material } = node;
    node.material = Array.isArray(material) ? material.map(makePreviewMaterial) : makePreviewMaterial(material);
  });
  const radius = size.length() / 2;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, radius * 8);
  const target = new Vector3(0, size.y / 2, 0);
  camera.position.set(0.32, 0.34, 1).setLength(radius * 3).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const base = new Vector3().applyMatrix4(camera.matrixWorldInverse);
  const identity = new Matrix4();
  let width = 1;
  let height = 1;
  let targetPoint;
  scene.add(replica);
  addModelLighting(scene);

  function updateProjection() {
    const unit = radius * 3.8 / Math.min(width, height);
    const spanX = width * unit;
    const spanY = height * unit;
    camera.left = targetPoint ? base.x - targetPoint.x * spanX : -spanX / 2;
    camera.right = camera.left + spanX;
    camera.top = targetPoint ? base.y + targetPoint.y * spanY : spanY / 2;
    camera.bottom = camera.top - spanY;
    camera.updateProjectionMatrix();
  }

  return {
    resize(viewWidth, viewHeight) {
      width = Math.max(1, viewWidth);
      height = Math.max(1, viewHeight);
      updateProjection();
    },
    moveTo(point) {
      targetPoint = point;
      updateProjection();
    },
    grab(bounds, point) {
      return grabModel(camera, identity, bounds, point);
    },
    render(renderer) {
      const { autoClear } = renderer;
      renderer.autoClear = false;
      try {
        renderer.clearDepth();
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      for (const material of previewMaterials.values()) material.dispose();
      for (const skeleton of skeletons) skeleton.dispose();
      replica.removeFromParent();
    },
  };
}

export function createContactShadow(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(18, 14, 12, 0.60)');
  gradient.addColorStop(0.48, 'rgba(18, 14, 12, 0.40)');
  gradient.addColorStop(0.76, 'rgba(18, 14, 12, 0.13)');
  gradient.addColorStop(1, 'rgba(18, 12, 10, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const shadow = new Mesh(
    new PlaneGeometry(size.x * 1.55, size.z * 1.55),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), depthWrite: false, transparent: true, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  return shadow;
}
