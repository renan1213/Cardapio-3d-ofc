import { Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';

export const PREVIEW_OPACITY = .45;

// Primeiro grave somente a profundidade. Assim, pão, queijo e carne sobrepostos
// têm a mesma transparência de uma peça única, sem mostrar o interior do GLB.
export function createDishAppearance(model) {
  const surfaces = new Map();
  const depth = new MeshBasicMaterial({ colorWrite: false });
  const parts = [];
  model.traverse(node => {
    if (!node.isMesh) return;
    parts.push(node);
    for (const m of [].concat(node.material)) {
      surfaces.set(m, { opacity: m.opacity, transparent: m.transparent });
    }
  });
  const masks = parts.map(part => {
    const mask = new Mesh(part.geometry, depth);
    mask.renderOrder = -1;
    part.add(mask);
    return mask;
  });
  let previous;
  function fade(amount) {
    if (amount === previous) return;
    previous = amount;
    for (const mask of masks) mask.visible = amount < 1;
    for (const [material, original] of surfaces) {
      const transparent = amount < 1 || original.transparent;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = original.opacity * amount;
    }
  }
  fade(PREVIEW_OPACITY);
  return fade;
}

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
  const local = new Matrix4();
  const origin = new Vector3();
  const edge = new Vector3();
  const polygon = Array.from({ length: 16 }, (_, i) => {
    const a = i * Math.PI / 8;
    return [Math.cos(a), Math.sin(a)];
  });
  return {
    point,
    setSize(size) {
      diameter = Math.max(size.x, size.z);
      height = size.y;
    },
    // Uma única escala para cada colocação. Depois, aproximar a câmera
    // aumenta o prato naturalmente, sem recalcular o tamanho a cada quadro.
    fit(base, viewMatrix, projection) {
      local.fromArray(viewMatrix).invert();
      origin.copy(base).applyMatrix4(local);
      const fx = projection[0], fy = projection[5];
      const radius = diameter / (2 * Math.cos(Math.PI / 16));
      function fits(scale) {
        let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
        for (const [x, z] of polygon) {
          for (const y of [0, height]) {
            edge.set(x * radius, y, z * radius).multiplyScalar(scale).add(base).applyMatrix4(local);
            if (edge.z >= -.02) return false;
            const u = -fx * edge.x / edge.z - projection[8];
            const v = -fy * edge.y / edge.z - projection[9];
            left = Math.min(left, u); right = Math.max(right, u);
            bottom = Math.min(bottom, v); top = Math.max(top, v);
          }
        }
        // Em coordenadas de projeção, a largura e altura inteiras valem 2.
        return right - left <= 1.16 && top - bottom <= 1.16 &&
          left >= -.97 && right <= .97 && bottom >= -.97 && top <= .97;
      }
      if (!(origin.z < -.02 && fx > 0 && fy > 0)) return null;
      if (fits(1)) return 1;
      let low = 0, high = 1;
      for (let i = 0; i < 10; i++) {
        const mid = (low + high) / 2;
        if (fits(mid)) low = mid;
        else high = mid;
      }
      return low || null;
    },
    // Usado só por solicitação explícita, com pose rastreada e sem plano medido.
    approximate(viewMatrix, projection) {
      world.fromArray(viewMatrix);
      const direction = new Vector3(
        (2 * point.x - 1 + projection[8]) / projection[0],
        (1 - 2 * point.y + projection[9]) / projection[5],
        -1,
      ).transformDirection(world);
      if (!(direction.y < -.18)) return null;
      return new Vector3().setFromMatrixPosition(world).addScaledVector(direction, .55);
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
      root.scale.setScalar(1);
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
  let since, last, samples = 0, confirmedSamples = 0;
  function reset() { since = undefined; last = undefined; samples = 0; confirmedSamples = 0; }
  return {
    reset,
    sample(position, now, confirmed = false) {
      if (!position || ![position.x, position.y, position.z].every(Number.isFinite)) return false;
      const discontinuity = since === undefined || now < last || now - last > 260 ||
        Math.abs(first.y - position.y) > .012 || first.distanceToSquared(position) > .07 ** 2;
      if (discontinuity) {
        first.copy(position);
        since = now;
        samples = 0;
        confirmedSamples = 0;
      }
      samples++;
      if (confirmed) confirmedSamples++;
      last = now;
      // Mesmo um hit nativo precisa concordar em dois quadros. Um único hit
      // espúrio na borda da mesa não deve fixar o prato em outra altura.
      if (confirmedSamples >= 2 && now - since >= 32) return true;
      return !confirmed && samples >= 3 && now - since >= 72;
    },
  };
}

// O destino fica no mapa, separado da pose desenhada. Em uma falha, conserva
// a última projeção válida até recuperar o mapa, sem recriar a prévia central.
export function createDishMotion(model) {
  const from = new Vector3(), rotation = new Quaternion();
  const base = new Vector3(), facing = new Quaternion();
  let elapsed = 0, last;
  let startScale, targetScale;
  let opacity, startOpacity, fade;
  function preview(appearance = fade) {
    fade = appearance;
    opacity = PREVIEW_OPACITY;
    fade?.(opacity);
  }
  function start(position, orientation, now, scale = model.scale.x) {
    startScale = model.scale.x;
    targetScale = scale;
    startOpacity = opacity ?? 1;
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
    opacity = startOpacity + (1 - startOpacity) * ease;
    fade?.(opacity);
    model.scale.setScalar(startScale + (targetScale - startScale) * ease);
    model.position.lerpVectors(from, base, ease);
    model.quaternion.slerpQuaternions(rotation, facing, ease);
    if (t === 1) {
      model.position.copy(base);
      model.quaternion.copy(facing);
      last = undefined;
    }
    return t === 1;
  }
  // A âncora colocada pelo SLAM permanece em coordenadas de mundo durante
  // interrupções curtas. Nunca a reprojete em coordenadas relativas à câmera.
  function remember() {}
  function hold() { model.visible = true; }
  return { start, advance, remember, hold, preview };
}
