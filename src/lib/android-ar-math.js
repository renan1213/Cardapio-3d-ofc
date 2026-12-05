/**
 * Matemática pura da realidade aumentada manual do Android (sem DOM e sem Three.js),
 * para poder ser testada em Node. Unidades: metros e radianos, salvo indicação.
 *
 * IMPORTANTE: não há rastreamento espacial. A cena 3D é uma sobreposição sobre o
 * vídeo da câmera; o "chão" (plano y = 0) é virtual e fica a uma altura fixa da câmera.
 */

export const DEG = Math.PI / 180;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Câmera virtual fixa (modo padrão, sem giroscópio). */
export const CAMERA_HEIGHT_M = 0.45;
export const CAMERA_PITCH_DEG = 32;

/** Faixa de tamanho, relativa ao tamanho original do GLB. */
export const SCALE_MIN = 0.3;
export const SCALE_MAX = 4;
export const SCALE_DEFAULT = 1.25;

/** Distância (no plano) permitida entre o objeto e a câmera. */
export const MIN_RADIUS_M = 0.15;
export const MAX_RADIUS_M = 4;

/**
 * Campo de visão do lado maior do sensor, assumido para a câmera traseira principal
 * de celulares Android (cerca de 65–75°). É uma estimativa: serve só para a
 * perspectiva da sobreposição se parecer com a do vídeo; não é uma medição.
 */
export const ASSUMED_LONG_SIDE_FOV_DEG = 69;

/**
 * FOV vertical (graus) da câmera 3D para casar com o vídeo exibido com object-fit: cover.
 * O vídeo é ampliado até cobrir a tela inteira; a parte cortada não aparece.
 */
export function coverVerticalFov({ videoWidth, videoHeight, screenWidth, screenHeight, longSideFovDeg = ASSUMED_LONG_SIDE_FOV_DEG }) {
  const valid = [videoWidth, videoHeight, screenWidth, screenHeight].every((n) => Number.isFinite(n) && n > 0);
  if (!valid) return 62;
  const focalPx = (Math.max(videoWidth, videoHeight) / 2) / Math.tan((longSideFovDeg * DEG) / 2);
  const coverScale = Math.max(screenWidth / videoWidth, screenHeight / videoHeight);
  const visibleVideoHeightPx = screenHeight / coverScale;
  return (2 * Math.atan(visibleVideoHeightPx / 2 / focalPx)) / DEG;
}

export const clampScale = (scale) => clamp(scale, SCALE_MIN, SCALE_MAX);

/** Zoom por pinça: proporcional à variação da distância entre os dedos. */
export function pinchScale(startScale, startDistance, distance) {
  if (!(startDistance > 0) || !(distance > 0)) return clampScale(startScale);
  return clampScale(startScale * (distance / startDistance));
}

/** Ângulo (rad) normalizado para (-π, π]. */
export function normalizeAngle(angle) {
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Menor diferença angular entre dois ângulos de tela (rad). */
export const angleDelta = (from, to) => normalizeAngle(to - from);

/**
 * Giro por dois dedos. O ângulo de tela cresce no sentido horário (eixo y para baixo);
 * visto de cima o sentido horário é negativo em torno de +Y, por isso o sinal invertido.
 */
export const yawFromTwist = (startYaw, startAngle, angle) => normalizeAngle(startYaw - angleDelta(startAngle, angle));

/** Interseção de um raio com o plano y = planeY. Retorna null se não houver hit útil. */
export function rayPlaneHit(origin, direction, planeY = 0) {
  if (!(direction.y < -1e-4)) return null;
  const t = (planeY - origin.y) / direction.y;
  if (!(t > 0)) return null;
  return { x: origin.x + direction.x * t, z: origin.z + direction.z * t };
}

/** Mantém o objeto numa faixa de distância razoável da câmera (que está em x = 0, z = 0). */
export function clampToPlane({ x, z }, minRadius = MIN_RADIUS_M, maxRadius = MAX_RADIUS_M) {
  const radius = Math.hypot(x, z);
  if (radius === 0) return { x: 0, z: -minRadius };
  const clamped = clamp(radius, minRadius, maxRadius);
  const k = clamped / radius;
  return { x: x * k, z: z * k };
}

/* ---- Giroscópio (opcional): ângulos do DeviceOrientationEvent -> quaternion da câmera ---- */

function fromEulerYXZ(x, y, z) {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3,
  ];
}

function multiplyQuat([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

const Q_MINUS_90_X = [-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)];

/**
 * Orientação da câmera traseira em um mundo com Y para cima, a partir de
 * alpha/beta/gamma (graus) do DeviceOrientationEvent e do ângulo da tela (graus).
 * `alphaOffsetDeg` zera a direção em que o recurso foi ligado.
 * Só rotação: nenhuma translação do aparelho é estimada.
 */
export function deviceQuaternion({ alpha, beta, gamma }, screenAngleDeg = 0, alphaOffsetDeg = 0) {
  const a = ((alpha || 0) - alphaOffsetDeg) * DEG;
  const b = (beta || 0) * DEG;
  const g = (gamma || 0) * DEG;
  const orient = (screenAngleDeg || 0) * DEG;
  let q = fromEulerYXZ(b, a, -g);
  q = multiplyQuat(q, Q_MINUS_90_X);
  q = multiplyQuat(q, [0, 0, Math.sin(-orient / 2), Math.cos(-orient / 2)]);
  return q;
}

/** Aplica o quaternion q ao vetor v (para testes e para checar a direção da câmera). */
export function rotateVector([x, y, z, w], [vx, vy, vz]) {
  const ix = w * vx + y * vz - z * vy;
  const iy = w * vy + z * vx - x * vz;
  const iz = w * vz + x * vy - y * vx;
  const iw = -x * vx - y * vy - z * vz;
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
}
