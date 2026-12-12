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

// Uma falha isolada não descarta a medida. Não misture planos ou saltos de distância.
export function createSurfaceLock() {
  const first = new Vector3();
  let since, last;
  function reset() { since = undefined; }
  return {
    reset,
    sample(position, now) {
      if (!position || ![position.x, position.y, position.z].every(Number.isFinite)) return false;
      if (since === undefined || now < last || now - last > 420 ||
          Math.abs(first.y - position.y) > .025 || first.distanceToSquared(position) > .12 ** 2) {
        first.copy(position);
        since = now;
      }
      last = now;
      return now - since >= 75;
    },
  };
}

// O destino fica no mapa, separado da pose desenhada. Em uma falha, conserva
// a última projeção válida até recuperar o mapa, sem recriar a prévia central.
export function createDishMotion(model) {
  const from = new Vector3(), rotation = new Quaternion();
  const base = new Vector3(), facing = new Quaternion();
  const relative = new Matrix4(), world = new Matrix4(), local = new Matrix4();
  const unit = new Vector3(1, 1, 1);
  let elapsed = 0, last, saved = false;
  function start(position, orientation, now) {
    from.copy(model.position);
    rotation.copy(model.quaternion);
    base.copy(position);
    facing.copy(orientation);
    elapsed = 0;
    last = now;
    model.visible = true;
  }
  function advance(now) {
    if (last === undefined) return true;
    // Evita saltar toda a transição se a compilação de um shader atrasar um quadro.
    elapsed += clamp(now - last, 0, 64);
    last = now;
    const t = Math.min(1, elapsed / 240);
    const ease = t * t * (3 - 2 * t);
    model.position.lerpVectors(from, base, ease);
    model.quaternion.slerpQuaternions(rotation, facing, ease);
    if (t === 1) {
      model.position.copy(base);
      model.quaternion.copy(facing);
      last = undefined;
    }
    return t === 1;
  }
  function remember(view) {
    if (!view) return;
    relative.fromArray(view).invert().multiply(local.compose(model.position, model.quaternion, unit));
    saved = true;
  }
  function hold(view) {
    if (!saved || !view) return;
    world.fromArray(view).multiply(relative).decompose(model.position, model.quaternion, unit);
    model.visible = true;
  }
  return { start, advance, remember, hold };
}
