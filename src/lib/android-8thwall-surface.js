import { Quaternion, Raycaster, Vector3 } from 'three';

const HEIGHT_TOLERANCE = 0.008;
export const MIN_SURFACE_POINTS = 4;
const MIN_RANGE = 0.18;
const MAX_RANGE = 2.5;
const MAX_POINTS_PER_TAP = 96;
const LOCAL_RADIUS = 0.35;
const CLOSE_SUPPORT_RADIUS = 0.28;
const MIN_AREA = 0.005;
const EDGE_MARGIN = 0.008;
const MIN_POINT_SPACING = 0.008;

const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

function hullOf(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  function half(list) {
    const hull = [];
    for (const p of list) {
      while (hull.length >= 2 && cross(hull.at(-2), hull.at(-1), p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

function coversPosition(hull, position) {
  if (hull.length < 3) return false;
  let twiceArea = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if (cross(a, b, position) < EDGE_MARGIN * Math.hypot(b.x - a.x, b.z - a.z)) return false;
    twiceArea += a.x * b.z - b.x * a.z;
  }
  return twiceArea >= MIN_AREA * 2;
}

export function isMapPoint(point) {
  const p = point?.position;
  return p && [p.x, p.y, p.z].every(Number.isFinite) && point.id != null;
}

// Confere a geometria do hit. Uma estimativa ainda precisa de apoio medido pelo SLAM.
export function horizontalHitPosition(hit, camera, point, type = 'DETECTED_SURFACE') {
  if (hit?.type !== type || !hit.rotation || !hit.position) return null;
  const { x, y, z, w } = hit.rotation;
  if (![x, y, z, w].every(Number.isFinite) || Math.abs(Math.hypot(x, y, z, w) - 1) > 0.02) return null;
  const normal = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(x, y, z, w));
  const position = new Vector3().copy(hit.position);
  const distance = position.distanceTo(camera.position);
  if (normal.y < 0.97 || !(distance >= MIN_RANGE && distance <= MAX_RANGE) || position.y >= camera.position.y) return null;
  const ndc = position.clone().project(camera);
  if (ndc.z < -1 || ndc.z > 1 || Math.hypot(ndc.x - (2 * point.x - 1), ndc.y - (1 - 2 * point.y)) > 0.06) return null;
  return position;
}

// Aceita o plano estimado pelo XR8 só quando há pontos distintos do mapa
// em lados opostos do alvo e na mesma altura. Não usa o chão padrão do motor.
export function supportedEstimate(hit, camera, touch, points) {
  const target = horizontalHitPosition(hit, camera, touch, 'ESTIMATED_SURFACE');
  if (!target || camera.position.y - target.y < .08) return null;
  const nearby = [];
  for (const p of points) {
    if (!isMapPoint(p) || Math.abs(p.position.y - target.y) > .018) continue;
    const dx = p.position.x - target.x, dz = p.position.z - target.z;
    const radius = Math.hypot(dx, dz);
    if (radius < .035 || radius > .22) continue;
    if (nearby.some(q => q.id !== p.id && dx * q.dx + dz * q.dz < -.6 * radius * q.radius)) {
      return target;
    }
    nearby.push({ id: p.id, dx, dz, radius });
    if (nearby.length >= 32) break;
  }
  return null;
}

/** Interseção do raio do toque com uma faixa horizontal apoiada por pontos 3D do SLAM. */
export function measureSurfaceRegion({ x, y, aspect, camera, worldPoints, minPoints = MIN_SURFACE_POINTS }) {
  if (![x, y].every((v) => v >= 0 && v <= 1) || !(aspect > 0)) return null;
  const ndc = { x: 2 * x - 1, y: 1 - 2 * y };
  const raycaster = new Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const { ray } = raycaster;
  if (ray.direction.y > -0.18) return null;

  const nearby = [];
  const ids = new Set();
  const projected = new Vector3();
  const world = new Vector3();
  for (const point of worldPoints) {
    if (!isMapPoint(point) || ids.has(point.id)) continue;
    ids.add(point.id);
    const { position: p } = point;
    if (distanceSquared(p, ray.origin) > MAX_RANGE ** 2) continue;
    world.copy(p);
    projected.copy(world).applyMatrix4(camera.matrixWorldInverse);
    if (projected.z >= 0) continue;
    projected.applyMatrix4(camera.projectionMatrix);
    const screenDistance = Math.hypot(
      (projected.x - ndc.x) * Math.max(1, aspect),
      (projected.y - ndc.y) * Math.max(1, 1 / aspect),
    ) / 2;
    // Visto de perto, o apoio ao redor do pão pode ocupar boa parte da imagem.
    const inFrame = Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1;
    if (screenDistance <= 0.22 || (inFrame && ray.distanceSqToPoint(world) <= CLOSE_SUPPORT_RADIUS ** 2)) {
      nearby.push({ p, screenDistance });
    }
  }

  const sample = [];
  for (const { p } of nearby.sort((a, b) => a.screenDistance - b.screenDistance)) {
    if (sample.length >= MAX_POINTS_PER_TAP) break;
    if (sample.every((other) => distanceSquared(p, other) >= MIN_POINT_SPACING ** 2)) sample.push(p);
  }
  sample.sort((a, b) => a.y - b.y);
  let best = null;
  const candidateHeights = [];
  const offset = new Vector3();
  let previousHeight;
  for (const seed of sample) {
    if (seed.y === previousHeight) continue;
    previousHeight = seed.y;
    const band = sample.filter((p) => Math.abs(p.y - seed.y) <= HEIGHT_TOLERANCE);
    if (band.length < minPoints) continue;
    const height = band.map((p) => p.y).sort((a, b) => a - b)[Math.floor(band.length / 2)];
    const distance = (height - ray.origin.y) / ray.direction.y;
    if (distance < MIN_RANGE || distance > MAX_RANGE) continue;
    const position = ray.at(distance, new Vector3());
    const support = band.filter((p) =>
      Math.abs(p.y - height) <= HEIGHT_TOLERANCE && distanceSquared(p, position) <= LOCAL_RADIUS ** 2);
    if (support.length < minPoints) continue;
    if (support.length === 3) {
      // Três pontos bastam quando a normal do triângulo confirma um tampo quase nivelado.
      const ab = new Vector3().subVectors(support[1], support[0]);
      const ac = new Vector3().subVectors(support[2], support[0]);
      if (Math.abs(ab.cross(ac).normalize().y) < 0.985) continue;
    }
    const hull = hullOf(support);
    if (!coversPosition(hull, position)) continue;
    candidateHeights.push(height);
    if (!best || support.length > best.count) best = { position, distance, count: support.length, hull };
  }

  if (!best || candidateHeights.some((height) => Math.abs(height - best.position.y) > 0.012)) return null;
  // Em ângulos baixos, a borda próxima do próprio tampo pode coincidir com a
  // mira. Só considere uma obstrução fora da faixa de altura do apoio medido.
  if (nearby.some(({ p, screenDistance }) =>
    screenDistance <= 0.03 &&
    Math.abs(p.y - best.position.y) > HEIGHT_TOLERANCE &&
    offset.copy(p).sub(ray.origin).dot(ray.direction) < best.distance - 0.075)) return null;
  return best;
}

export function findSurfaceAtTap(query) {
  return measureSurfaceRegion(query)?.position ?? null;
}

// A região fica em coordenadas do mapa. Reprojete o toque com a pose atual.
export function intersectMeasuredRegion(region, point, camera, worldPoints) {
  const raycaster = new Raycaster();
  raycaster.setFromCamera({ x: 2 * point.x - 1, y: 1 - 2 * point.y }, camera);
  const { ray } = raycaster;
  if (ray.direction.y > -0.18) return null;
  const distance = (region.position.y - ray.origin.y) / ray.direction.y;
  if (!(distance >= MIN_RANGE && distance <= MAX_RANGE)) return null;
  const position = ray.at(distance, new Vector3());
  if (!coversPosition(region.hull, position)) return null;
  const offset = new Vector3();
  for (const item of worldPoints) {
    if (!isMapPoint(item) || Math.abs(item.position.y - position.y) < 0.012) continue;
    offset.copy(item.position).sub(ray.origin);
    const along = offset.dot(ray.direction);
    if (along > 0 && along < distance + 0.35 && offset.addScaledVector(ray.direction, -along).lengthSq() < 0.045 ** 2) return null;
  }
  return position;
}

/** Após uma perda, só exibe a âncora se o mapa ainda concordar com as posições anteriores. */
export function compareTrackedMap(reference, points) {
  let matching = 0;
  let moved = 0;
  const seen = new Set();
  const current = [];
  for (const point of points) {
    if (!isMapPoint(point) || seen.has(point.id)) continue;
    seen.add(point.id);
    current.push(point);
    const previous = reference.get(point.id);
    if (!previous) continue;
    if (distanceSquared(previous, point.position) <= 0.045 ** 2) matching++;
    else moved++;
  }
  if (matching >= 3 && matching > moved) return 'matching';
  if (moved >= 3 && moved > matching) return 'shifted';

  // Alguns motores recriam IDs dos pontos ao recuperar o SLAM. Se pelo menos
  // três pontos reaparecem nas mesmas coordenadas mundiais, é o mesmo mapa.
  if (current.length >= 3 && reference.size >= 3) {
    let spatialMatches = 0;
    for (const point of current) {
      let nearest = Infinity;
      for (const previous of reference.values()) {
        nearest = Math.min(nearest, distanceSquared(previous, point.position));
      }
      if (nearest <= 0.035 ** 2) spatialMatches++;
    }
    if (spatialMatches >= 3 && spatialMatches / current.length >= 0.5) return 'matching';
  }
  return 'unknown';
}
