import {
  CanvasTexture, DirectionalLight, Group, HemisphereLight, MathUtils, Matrix4, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Vector3,
} from 'three';

export function addModelLighting(scene) {
  const light = new DirectionalLight(0xfffaf2, 1.9);
  light.position.set(1, 3, 2);
  const fill = new HemisphereLight(0xffffff, 0x98897c, 1.5);
  scene.add(fill, light);
  let reference;
  return function updateLighting(exposure) {
    if (!Number.isFinite(exposure) || exposure <= 0) return;
    reference ??= exposure;
    const multiplier = MathUtils.clamp(exposure / reference, 0.75, 1.25);
    fill.intensity = MathUtils.lerp(fill.intensity, 1.5 * multiplier, 0.08);
    light.intensity = MathUtils.lerp(light.intensity, 1.9 * Math.sqrt(multiplier), 0.08);
  };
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

export function createModelPreview(model, size, scale) {
  const scene = new Scene();
  const root = new Group();
  root.scale.setScalar(scale);
  root.updateMatrixWorld();
  scene.add(root);
  addModelLighting(scene);

  const camera = new PerspectiveCamera(40, 1, 0.01, 5);
  const center = new Vector3(0, size.y * scale / 2, 0);
  camera.position.set(0.24, 0.35, 1).setLength(0.54).add(center);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  let width = 1;
  let height = 1;
  let target;

  function projectPreview() {
    camera.aspect = width / height;
    // A abertura no lado curto mantém o mesmo enquadramento em retrato e paisagem.
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 9) / Math.min(camera.aspect, 1)));
    camera.clearViewOffset();
    if (target) {
      const base = new Vector3().project(camera);
      camera.setViewOffset(width, height,
        ((base.x + 1) / 2 - target.x) * width, ((1 - base.y) / 2 - target.y) * height, width, height);
    }
  }

  return {
    resize(viewWidth, viewHeight) {
      width = Math.max(1, viewWidth);
      height = Math.max(1, viewHeight);
      projectPreview();
    },
    moveTo(point) {
      target = point;
      projectPreview();
    },
    grab(bounds, point) {
      return grabModel(camera, root.matrixWorld, bounds, point);
    },
    prepare(renderer) {
      root.add(model);
      renderer.compile(root, camera, scene);
    },
    render(renderer) {
      if (model.parent !== root) root.add(model);
      const { autoClear } = renderer;
      renderer.autoClear = false;
      try {
        renderer.clearDepth();
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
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
