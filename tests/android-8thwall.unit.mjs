import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { findSurfaceAtTap, measureSurfaceRegion, intersectMeasuredRegion, horizontalHitPosition, compareTrackedMap } from '../src/lib/android-8thwall-surface.js';

function cameraAt(x = 0, y = 1.35, z = 0.55) {
  const camera = new PerspectiveCamera(55, 0.55, 0.01, 15);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0.78, 0);
  camera.updateMatrixWorld();
  return camera;
}

const point = (id, x, y, z) => ({ id, confidence: 1, position: { x, y, z } });
const tabletop = (x, y, z, firstId = 0) => [-0.055, 0, 0.055].flatMap((dx, col) =>
  [-0.055, 0, 0.055].map((dz, row) =>
    point(firstId + col * 3 + row, x + dx, y + (row - 1) * 0.002, z + dz)));

function tap(camera, worldPoints, expected) {
  const ndc = expected.clone().project(camera);
  return findSurfaceAtTap({
    x: (ndc.x + 1) / 2, y: (1 - ndc.y) / 2, aspect: camera.aspect, camera, worldPoints,
  });
}

test('projeta um toque fora do centro na altura medida do tampo', () => {
  const camera = cameraAt();
  const expected = new Vector3(0.08, 0.78, 0.045);
  const cloud = tabletop(expected.x, expected.y, expected.z);
  const hit = tap(camera, cloud, expected);
  assert.ok(hit && hit.distanceTo(expected) < 0.001);

  const nextCamera = cameraAt(0.14, 1.4, 0.6);
  assert.ok(tap(nextCamera, cloud, expected)?.distanceTo(hit) < 0.001);
});

test('recusa nuvem vazia, esparsa, duplicada ou toque fora do apoio', () => {
  const camera = cameraAt();
  const expected = new Vector3(0, 0.78, 0);
  const cloud = tabletop(expected.x, expected.y, expected.z);
  assert.equal(tap(camera, [], expected), null);
  assert.equal(tap(camera, cloud.slice(0, 3), expected), null);
  assert.equal(tap(camera, cloud.map((p) => ({ ...p, id: 1 })), expected), null);
  const corners = [cloud[0], cloud[2], cloud[6], cloud[8]];
  assert.ok(tap(camera, corners, expected)?.distanceTo(expected) < 0.003);
  assert.equal(tap(camera, [...corners.slice(0, 3), { ...corners[0], id: 20 }], expected), null);
  assert.equal(tap(camera, cloud.slice(0, 6), expected), null);
  assert.equal(tap(camera, cloud, new Vector3(0.08, 0.78, 0)), null);
});

test('recusa parede, dois apoios concorrentes e primeiro plano à frente do tampo', () => {
  const camera = cameraAt();
  const expected = new Vector3(0, 0.78, 0);
  const wall = [-0.08, -0.04, 0, 0.04, 0.08].flatMap((x, i) =>
    [-0.055, 0, 0.055].map((dy, j) => point(i * 3 + j, x, 0.78 + dy, 0)));
  assert.equal(tap(camera, wall, expected), null);
  const cloud = tabletop(0, 0.78, 0);
  const behind = expected.clone().lerp(camera.position, -0.22);
  assert.equal(tap(camera, [...cloud, ...tabletop(behind.x, behind.y, behind.z, 10)], expected), null);

  const foreground = expected.clone().lerp(camera.position, 0.25);
  assert.equal(tap(camera, [...cloud, point(20, foreground.x, foreground.y, foreground.z)], expected), null);
});

test('encontra o tampo visto de cima a 45 cm em uma tela de retrato', () => {
  const expected = new Vector3(0, 0.78, 0);
  const camera = cameraAt(0, 1.23, 0.001);
  camera.aspect = 390 / 844;
  camera.updateProjectionMatrix();
  const corners = [-0.065, 0.065].flatMap((x, i) =>
    [-0.065, 0.065].map((z, j) => point(2 * i + j, x, expected.y, z)));
  assert.ok(tap(camera, corners, expected)?.distanceTo(expected) < 0.001);
  assert.equal(tap(camera, corners.slice(1), expected), null);
});

test('permite tocar a curta distância e recusa apoio quase encostado na câmera', () => {
  const expected = new Vector3(0, 0.78, 0);
  const cloud = tabletop(expected.x, expected.y, expected.z);
  const closeCamera = cameraAt(0, 0.99, 0.10);
  closeCamera.fov = 90;
  closeCamera.aspect = 1;
  closeCamera.updateProjectionMatrix();
  assert.ok(tap(closeCamera, cloud, expected)?.distanceTo(expected) < 0.003);
  const tooClose = cameraAt(0, 0.89, 0.06);
  tooClose.fov = 90;
  tooClose.aspect = 1;
  tooClose.updateProjectionMatrix();
  assert.equal(tap(tooClose, cloud, expected), null);

  const normalCamera = cameraAt(0, 1.13, 0.16);
  normalCamera.fov = 90;
  normalCamera.aspect = 1;
  normalCamera.updateProjectionMatrix();
  assert.ok(tap(normalCamera, cloud, expected)?.distanceTo(expected) < 0.003);
});

test('reconhece o mesmo mapa por IDs e coordenadas após uma perda', () => {
  const cloud = tabletop(0, 0.78, 0);
  const reference = new Map(cloud.map(({ id, position }) => [id, position]));
  const moved = cloud.map(({ id, position: p }) => point(id, p.x + 0.2, p.y, p.z));
  const changedIds = cloud.map((p) => ({ ...p, id: p.id + 100 }));
  assert.equal(compareTrackedMap(reference, cloud.slice(0, 3)), 'matching');
  assert.equal(compareTrackedMap(reference, cloud.slice(0, 2)), 'unknown');
  assert.equal(compareTrackedMap(reference, changedIds), 'matching');
  assert.equal(compareTrackedMap(reference, moved), 'shifted');
  assert.equal(compareTrackedMap(reference, [...cloud.slice(0, 3), ...moved.slice(3)]), 'shifted');
});

test('o hit test exige plano detectado horizontal, próximo e no raio do toque', () => {
  const camera = cameraAt();
  const point = { x: 0.5, y: 0.5 };
  const hit = { type: 'DETECTED_SURFACE', rotation: { x: 0, y: 0, z: 0, w: 1 }, position: { x: 0, y: 0.78, z: 0 } };
  assert.equal(horizontalHitPosition(hit, camera, point)?.y, 0.78);
  for (const type of ['ESTIMATED_SURFACE', 'FEATURE_POINT']) assert.equal(horizontalHitPosition({ ...hit, type }, camera, point), null);
  assert.equal(horizontalHitPosition({ ...hit, rotation: { x: 0.707, y: 0, z: 0, w: 0.707 } }, camera, point), null);
  assert.equal(horizontalHitPosition(hit, camera, { x: 0.9, y: 0.2 }), null);
});

test('aproveita os detalhes ao redor de um tampo liso e respeita o contorno e o primeiro plano', () => {
  const camera = cameraAt();
  const cloud = [-0.15, 0.15].flatMap((x, i) => [-0.14, 0.14].map((z, j) => point(i * 2 + j, x, 0.78, z)));
  const region = measureSurfaceRegion({ x: 0.5, y: 0.5, aspect: camera.aspect, camera, worldPoints: cloud });
  assert.ok(region);
  const nextCamera = cameraAt(0.09, 1.35, 0.55);
  function pick(target, points) {
    const ndc = target.clone().project(nextCamera);
    return intersectMeasuredRegion(region, { x: (1 + ndc.x) / 2, y: (1 - ndc.y) / 2 }, nextCamera, points);
  }
  const chosen = new Vector3(0.07, 0.78, 0.02);
  assert.ok(pick(chosen, cloud)?.distanceTo(chosen) < 0.001);
  assert.equal(pick(new Vector3(0.18, 0.78, 0), cloud), null);
  const front = chosen.clone().lerp(nextCamera.position, 0.25);
  assert.equal(pick(chosen, [...cloud, point(10, front.x, front.y, front.z)]), null);
});

test('em ângulo baixo, distingue a borda do próprio tampo de um objeto à frente', () => {
  const camera = new PerspectiveCamera(76, 16 / 9, 0.01, 15);
  const target = new Vector3(0, 0.78, 0);
  camera.position.set(0, 1.31, 1.13);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const edge = point(20, 0, target.y, 0.09);
  const points = [...tabletop(0, target.y, 0), edge];
  assert.ok(tap(camera, points, target)?.distanceTo(target) < 0.003);

  const object = target.clone().lerp(camera.position, 0.18);
  assert.equal(tap(camera, [...points, point(21, object.x, object.y, object.z)], target), null);
});
