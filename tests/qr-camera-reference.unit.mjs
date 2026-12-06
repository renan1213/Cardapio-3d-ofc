import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { QR_CAMERA_GRACE_MS, selectCameraReference } from '../src/lib/qr-camera-reference.js';

test('QR recente corrige a pose da câmera enquanto o cartão está visível', () => {
  const qr = new Matrix4().makeTranslation(1, 2, 3);
  const slam = new Matrix4().makeTranslation(9, 8, 7);
  const output = new Matrix4();
  const selected = selectCameraReference({ qrCamera: qr, qrAgeMs: 180, tracking: true, stableCamera: slam, output });
  assert.equal(selected, output);
  assert.deepEqual(output.elements, qr.elements);
});

test('quando o QR sai da imagem, a câmera volta à pose atual do SLAM', () => {
  const qr = new Matrix4().makeTranslation(1, 2, 3);
  const slam = new Matrix4().makeTranslation(0.4, 1.2, -0.8);
  const output = new Matrix4();
  selectCameraReference({ qrCamera: qr, qrAgeMs: QR_CAMERA_GRACE_MS + 1, tracking: true, stableCamera: slam, output });
  assert.deepEqual(output.elements, slam.elements);
  assert.notDeepEqual(output.elements, qr.elements);
});

test('não reutiliza a última pose óptica quando o QR sumiu e o SLAM perdeu localização', () => {
  const qr = new Matrix4().makeTranslation(1, 2, 3);
  const output = new Matrix4();
  const selected = selectCameraReference({ qrCamera: qr, qrAgeMs: 900, tracking: false, stableCamera: null, output });
  assert.equal(selected, null);
});

test('QR recente continua sendo referência mesmo durante recuperação temporária do SLAM', () => {
  const qr = new Matrix4().makeTranslation(-0.2, 1.1, 0.35);
  const output = new Matrix4();
  const selected = selectCameraReference({ qrCamera: qr, qrAgeMs: QR_CAMERA_GRACE_MS, tracking: false, stableCamera: null, output });
  assert.equal(selected, output);
  assert.deepEqual(output.elements, qr.elements);
});
