import { Matrix4, Quaternion, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 6);
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

// Antes de medir o tampo, enquadra o próprio GLB sobre a imagem da câmera.
// A prévia não escreve coordenadas na âncora e não altera a escala do modelo.
export function createDishPreview() {
  const world = new Matrix4();
  const offset = new Vector3();
  const rotation = new Quaternion();
  const point = { x: .5, y: .5 };
  let diameter = .24;
  let height = .1;
  let yaw = 0;
  return {
    point,
    setSize(size) {
      diameter = Math.max(size.x, size.z);
      height = size.y;
    },
    move(x, y) {
      point.x = clamp(x, .25, .75);
      point.y = clamp(y, .28, .72);
    },
    getYaw() { return yaw; },
    setYaw(value) { if (Number.isFinite(value)) yaw = value; },
    draw(root, viewMatrix, projection) {
      world.fromArray(viewMatrix);
      const fx = projection[0], fy = projection[5];
      if (!(fx > 0 && fy > 0)) return false;
      const distance = diameter * (Math.max(fx, fy) / 1.1 + .4);
      root.position.set(
        (2 * point.x - 1 + projection[8]) * distance / fx,
        (1 - 2 * point.y + projection[9]) * distance / fy,
        -distance,
      ).applyMatrix4(world);
      root.quaternion.setFromRotationMatrix(world).multiply(tilt)
        .multiply(rotation.setFromAxisAngle(up, yaw));
      root.position.sub(offset.set(0, height / 2, 0).applyQuaternion(root.quaternion));
      root.visible = true;
      return true;
    },
  };
}

// Várias leituras do mesmo nível evitam fixar o prato num ponto passageiro.
export function createSurfaceLock() {
  let height, since, count = 0;
  function reset() { count = 0; }
  return {
    reset,
    sample(position, now) {
      if (!position || !Number.isFinite(position.y)) { reset(); return false; }
      if (!count || Math.abs(position.y - height) > .025) {
        height = position.y;
        since = now;
        count = 1;
        return false;
      }
      count++;
      return count >= 3 && now - since >= 180;
    },
  };
}
