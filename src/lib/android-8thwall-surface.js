import { Quaternion, Raycaster, Vector3 } from 'three';

const HEIGHT_TOLERANCE = 0.018;
export const MIN_SURFACE_POINTS = 4;
const MIN_RANGE = 0.3;
const MAX_RANGE = 2.5;
const MAX_POINTS_PER_TAP = 96;
const LOCAL_RADIUS = 0.35;
const CLOSE_SUPPORT_RADIUS = 0.14;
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

function coversPosition(points, position) {
  const hull = hullOf(points);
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

/** Interseção do raio do toque com uma faixa horizontal apoiada por pontos 3D do SLAM. */
export function findSurfaceAtTap({ x, y, aspect, camera, worldPoints, minPoints = MIN_SURFACE_POINTS }) {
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
  for (const seed of sample) {
    const band = sample.filter((p) => Math.abs(p.y - seed.y) <= HEIGHT_TOLERANCE);
    if (band.length < minPoints) continue;
    const height = band[Math.floor(band.length / 2)].y;
    const distance = (height - ray.origin.y) / ray.direction.y;
    if (distance < MIN_RANGE || distance > MAX_RANGE) continue;
    const position = ray.at(distance, new Vector3());
    const support = band.filter((p) =>
      Math.abs(p.y - height) <= HEIGHT_TOLERANCE && distanceSquared(p, position) <= LOCAL_RADIUS ** 2);
    if (support.length < minPoints || !coversPosition(support, position)) continue;
    candidateHeights.push(height);
    if (!best || support.length > best.count) best = { position, distance, count: support.length };
  }

  if (!best || candidateHeights.some((height) => Math.abs(height - best.position.y) > 0.055)) return null;
  // Um ponto do mapa no primeiro plano do toque torna o apoio atrás dele duvidoso.
  if (nearby.some(({ p, screenDistance }) =>
    screenDistance <= 0.03 && offset.copy(p).sub(ray.origin).dot(ray.direction) < best.distance - 0.075)) return null;
  return best.position;
}

/** Após uma perda, só exibe a âncora se o mapa ainda concordar com as posições anteriores. */
export function matchesPreviousMap(reference, points) {
  let matching = 0;
  let moved = 0;
  const seen = new Set();
  for (const point of points) {
    if (!isMapPoint(point) || seen.has(point.id)) continue;
    seen.add(point.id);
    const previous = reference.get(point.id);
    if (!previous) continue;
    if (distanceSquared(previous, point.position) <= 0.045 ** 2) matching++;
    else moved++;
  }
  return matching >= 3 && matching > moved;
}
