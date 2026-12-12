import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { createDishPreview, createSurfaceLock } from '../src/lib/android-placement.js';
import { planeTarget, MAX_REACH } from '../src/lib/android-8thwall-drag.js';

function phone(pitchDeg, y = 1) {
  const camera = new PerspectiveCamera(65, 0.5, 0.01, 20);
  camera.position.set(0.2, y, -0.3);
  camera.rotation.set(-pitchDeg * Math.PI / 180, 0.7, 0, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
}

test('arrastar por toda a tela nunca manda o hambúrguer para longe nem gera NaN', () => {
  for (const pitch of [10, 25, 40, 60, 85]) {
    const camera = phone(pitch);
    for (let x = 0; x <= 1; x += 0.1) {
      for (let y = 0; y <= 1; y += 0.1) {
        const target = planeTarget({ camera, touch: { x, y }, planeY: 0.55 });
        if (!target) continue;
        assert.ok(Number.isFinite(target.x) && Number.isFinite(target.z));
        const reach = Math.hypot(target.x - camera.position.x, target.z - camera.position.z);
        assert.ok(reach <= MAX_REACH + 1e-9, `alcance ${reach} com pitch ${pitch}`);
      }
    }
  }
});

test('tocar onde o hambúrguer aparece devolve o ponto dele (sem pulo)', () => {
  const camera = phone(40);
  const burger = new Vector3(0.2 + 0.2, 0.55, -0.3 - 0.3);
  const ndc = burger.clone().project(camera);
  const target = planeTarget({ camera, touch: { x: (ndc.x + 1) / 2, y: (1 - ndc.y) / 2 }, planeY: 0.55 });
  assert.ok(Math.abs(target.x - burger.x) < 1e-6 && Math.abs(target.z - burger.z) < 1e-6);
});

test('o prato fica enquadrado sem detecção da mesa, inclusive na câmera inclinada', () => {
  const preview = createDishPreview();
  const model = new Group();
  const sizes = [new Vector3(.24, .10, .24), new Vector3(.22, .14, .22)];
  for (const size of sizes) {
    preview.setSize(size);
    for (const pitch of [0, 15, 30, 45, 60, 75, 90]) {
      for (const aspect of [360/800, 390/844, 3/4, 1, 16/9, 20/9]) {
        const camera = phone(pitch);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        for (const yaw of [0, .7, -1.4, Math.PI]) {
          preview.setYaw(yaw);
          for (const [x,y] of [[.5,.5], [.32,.4], [.63,.7], [0,0], [1,1]]) {
            preview.move(x,y);
            model.visible = false;
            preview.draw(model, camera.matrixWorld.elements, camera.projectionMatrix.elements);
            assert.ok(model.visible && model.scale.equals(new Vector3(1,1,1)));
            const center = model.localToWorld(new Vector3(0, size.y / 2, 0)).project(camera);
            assert.ok(Math.abs(center.x - (2 * preview.point.x - 1)) < 1e-6);
            assert.ok(Math.abs(center.y - (1 - 2 * preview.point.y)) < 1e-6);
            assert.ok(center.z > -1 && center.z < 1);
          }
        }
      }
    }
  }
});

test('a fixação automática exige medidas consistentes e recomeça se o tampo se perder', () => {
  const lock = createSurfaceLock();
  const table = { y: .64 };
  assert.equal(lock.sample(table, 0), false);
  assert.equal(lock.sample(table, 100), false);
  assert.equal(lock.sample(null, 200), false);
  assert.equal(lock.sample(table, 300), false);
  assert.equal(lock.sample({ y: .52 }, 400), false);
  assert.equal(lock.sample(table, 500), false);
  assert.equal(lock.sample(table, 580), false);
  assert.equal(lock.sample(table, 620), false);
  assert.equal(lock.sample({ y: .641 }, 700), true);
  lock.reset();
  assert.equal(lock.sample(table, 800), false);
});
