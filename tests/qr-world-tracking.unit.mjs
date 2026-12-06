import test from 'node:test';
import assert from 'node:assert/strict';
import { QrWorldTracking } from '../src/lib/qr-world-tracking.js';

function frame(x, overrides) {
  return { trackingStatus: 'NORMAL', position: { x, y: 1, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 }, intrinsics: [1,0,0,0,0,1,0,0,0,0,-1,-1,0,0,-0.02,0],
    ...overrides };
}

test('aguarda translação no mapa mesmo se a orientação já estiver disponível', () => {
  const tracking = new QrWorldTracking();
  assert.equal(tracking.update(frame(0)), false);
  assert.equal(tracking.update(frame(0, { rotation: { x: 0, y: 1, z: 0, w: 0 } })), false);
  assert.equal(tracking.update(frame(0.006)), false);
  assert.equal(tracking.update(frame(0.03)), true);
});

test('mudança de origem na inicialização não conta como movimento medido', () => {
  const tracking = new QrWorldTracking();
  assert.equal(tracking.update(frame(1)), false);
  assert.equal(tracking.update(frame(1, { trackingReason: 'INITIALIZING' })), false);
  assert.equal(tracking.update(frame(0)), false);
  assert.equal(tracking.update(frame(0.03)), true);
});

test('recupera a localização enquanto o telefone está parado, sem outro QR', () => {
  const tracking = new QrWorldTracking();
  tracking.update(frame(0));
  assert.equal(tracking.update(frame(0.03)), true);
  for (const bad of [undefined, frame(NaN), frame(0, { intrinsics: [] }),
    frame(0, { trackingStatus: 'LIMITED' }), frame(0, { trackingReason: 'RELOCALIZING' })]) {
    assert.equal(tracking.update(bad), false);
  }
  assert.equal(tracking.update(frame(0.03)), true);
});
