import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { QrTableReference } from '../src/lib/qr-camera-reference.js';

function assertPose(actual, expected) {
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(actual.elements[i] - expected.elements[i]) < 1e-10);
}

function tableAt(x, yaw = 0) {
  return new Matrix4().makeRotationY(yaw).setPosition(x, 0, 0);
}

test('ruído milimétrico e um único salto dos cantos mantêm a mesa imóvel', () => {
  const table = new QrTableReference();
  table.observe(tableAt(0), 0);
  for (const [i, x] of [0.001, -0.001, 0.16, 0.001, 0].entries()) {
    const time = (i + 1) * 200;
    table.observe(tableAt(x, x === 0.16 ? Math.PI / 2 : 0.01), time);
    assertPose(table.sample(time), tableAt(0));
  }
});

test('desvio confirmado do mapa é corrigido ao longo dos quadros', () => {
  const table = new QrTableReference();
  table.observe(tableAt(0), 0);
  table.observe(tableAt(0.03), 200);
  assertPose(table.sample(200), tableAt(0));
  table.observe(tableAt(0.03), 400);
  let previous = 0;
  for (let t = 400; t < 1200; t += 16) {
    const x = table.sample(t).elements[12];
    assert.ok(x > previous && x < 0.03);
    previous = x;
  }
  assert.ok(0.03 - previous < 0.0001);
});

test('uma leitura atrasada do QR preserva a translação e a rotação atuais do celular', () => {
  const table = new QrTableReference();
  const initial = tableAt(0.25, 0.4);
  table.observe(initial, 0);
  const cameraAtCapture = tableAt(0.2, -0.1);
  const markerInCamera = cameraAtCapture.clone().invert().multiply(initial);
  table.observe(cameraAtCapture.clone().multiply(markerInCamera), 200);
  for (const time of [230, 246, 262, 700]) {
    const currentCamera = tableAt(time / 1000, time / 400);
    const view = table.sample(time).clone().invert().multiply(currentCamera);
    assertPose(view, initial.clone().invert().multiply(currentCamera));
  }
});

test('retomada parte da vista exibida e converge para a referência preservada', () => {
  const table = new QrTableReference();
  table.observe(tableAt(0), 0);
  table.startFrom(tableAt(0.1), 1000, true);
  assertPose(table.sample(1000), tableAt(0.1));
  for (let t = 1016; t <= 2000; t += 16) table.sample(t);
  assert.ok(table.position.x < 0.0001);
});
