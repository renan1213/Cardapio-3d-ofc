import { Raycaster, Vector2 } from 'three';

// Alcance máximo do hambúrguer em relação ao celular, em metros (é um cardápio de mesa).
export const MAX_REACH = 1.1;

/**
 * Ponto do plano horizontal (altura planeY) sob o dedo. Nunca devolve algo longe demais:
 * perto do horizonte o raio quase não cruza o plano e qualquer tremida do dedo mandaria
 * o hambúrguer para longe. Aqui o ponto é travado no alcance máximo, na direção do dedo.
 */
export function planeTarget({ camera, touch, planeY, maxReach = MAX_REACH }) {
  camera.updateMatrixWorld();
  const caster = new Raycaster();
  caster.setFromCamera(new Vector2(2 * touch.x - 1, 1 - 2 * touch.y), camera);
  const { origin, direction } = caster.ray;
  let x;
  let z;
  if (direction.y < -0.02) {
    const t = (planeY - origin.y) / direction.y;
    x = origin.x + direction.x * t;
    z = origin.z + direction.z * t;
  } else {
    x = origin.x + direction.x * 1000;
    z = origin.z + direction.z * 1000;
  }
  const dx = x - origin.x;
  const dz = z - origin.z;
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length) || length < 1e-6) return null;
  const k = length > maxReach ? maxReach / length : 1;
  return { x: origin.x + dx * k, z: origin.z + dz * k };
}
