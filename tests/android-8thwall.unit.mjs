import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { preferSharperCamera } from '../src/lib/android-8thwall-camera.js';
import { findSurfaceAtTap, matchesPreviousMap } from '../src/lib/android-8thwall-surface.js';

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
  assert.equal(tap(camera, cloud.slice(0, 5), expected), null);
  assert.equal(tap(camera, cloud.map((p) => ({ ...p, id: 1 })), expected), null);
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

test('reconhece o mesmo mapa por IDs e coordenadas após uma perda', () => {
  const cloud = tabletop(0, 0.78, 0);
  const reference = new Map(cloud.map(({ id, position }) => [id, position]));
  const moved = cloud.map(({ id, position: p }) => point(id, p.x + 0.2, p.y, p.z));
  const changedIds = cloud.map((p) => ({ ...p, id: p.id + 100 }));
  assert.equal(matchesPreviousMap(reference, cloud.slice(0, 3)), true);
  assert.equal(matchesPreviousMap(reference, cloud.slice(0, 2)), false);
  assert.equal(matchesPreviousMap(reference, changedIds), false);
  assert.equal(matchesPreviousMap(reference, moved), false);
  assert.equal(matchesPreviousMap(reference, [...cloud.slice(0, 3), ...moved.slice(3)]), false);
});

test('pede resolução maior na mesma câmera, preservando a proporção e a taxa de quadros', async () => {
  let requested;
  await preferSharperCamera({
    getSettings: () => ({ width: 960, height: 720, frameRate: 30 }),
    getCapabilities: () => ({ width: { max: 1920 }, height: { max: 1440 } }),
    getConstraints: () => ({ facingMode: { exact: 'environment' }, frameRate: { ideal: 60 } }),
    applyConstraints: async (constraints) => { requested = constraints; },
  });
  assert.deepEqual(requested, {
    facingMode: { exact: 'environment' },
    frameRate: { ideal: 60 },
    aspectRatio: { ideal: 4 / 3 },
    width: { min: 960, ideal: 1280, max: 1280 },
    height: { min: 720, ideal: 960, max: 960 },
  });
});

test('mantém a captura quando a câmera não tem margem ou recusa o perfil', async () => {
  let attempts = 0;
  const track = {
    getSettings: () => ({ width: 960, height: 720, frameRate: 30 }),
    getCapabilities: () => ({ width: { max: 960 }, height: { max: 720 } }),
    getConstraints: () => ({}),
    applyConstraints: async () => { attempts++; throw new Error('Resolução indisponível'); },
  };
  await preferSharperCamera(track);
  assert.equal(attempts, 0);
  track.getCapabilities = () => ({ width: { max: 1920 }, height: { max: 1440 } });
  await preferSharperCamera(track);
  assert.equal(attempts, 1);
});
