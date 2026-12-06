import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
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
