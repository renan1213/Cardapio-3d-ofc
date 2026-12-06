import {
  CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  OrthographicCamera, PlaneGeometry, Scene, Vector3,
} from 'three';

export function addModelLighting(scene) {
  const light = new DirectionalLight(0xfff4e6, 2.2);
  light.position.set(1, 3, 2);
  scene.add(new HemisphereLight(0xffffff, 0x8e7c6c, 1.5), light);
}

export function createModelPreview(model, size) {
  const scene = new Scene();
  const radius = size.length() / 2;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, radius * 8);
  const target = new Vector3(0, size.y / 2, 0);
  camera.position.set(0.32, 0.34, 1).setLength(radius * 3).add(target);
  camera.lookAt(target);
  scene.add(model);
  addModelLighting(scene);

  return {
    resize(width, height) {
      // Deixa livre a parte inferior da câmera, onde o cliente escolhe o apoio.
      const unit = radius * 3.8 / Math.max(1, Math.min(width, height));
      camera.left = -width * unit / 2;
      camera.right = width * unit / 2;
      camera.top = height * unit * 0.34;
      camera.bottom = -height * unit * 0.66;
      camera.updateProjectionMatrix();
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
  };
}

export function createContactShadow(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(18, 12, 10, 0.52)');
  gradient.addColorStop(0.55, 'rgba(18, 12, 10, 0.35)');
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
