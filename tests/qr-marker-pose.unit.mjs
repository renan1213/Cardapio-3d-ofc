import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_QR_URL, QR_MARKER_SIZE_CM, QR_MARKER_SIZE_M,
  isMenuMarkerValue, estimateMarkerPose, burgerOffsetMeters,
} from '../src/lib/qr-marker-pose.js';

test('cartão 10 cm usa QR ativo aproximado de 5,82 cm', () => {
  assert.ok(Math.abs(QR_MARKER_SIZE_CM - 5.82) < 0.02);
  assert.ok(Math.abs(QR_MARKER_SIZE_M - 0.0582) < 0.0002);
});

test('somente o endereço raiz de produção é aceito como marcador', () => {
  assert.equal(isMenuMarkerValue(MENU_QR_URL), true);
  assert.equal(isMenuMarkerValue('https://cardapio-3d-sable.vercel.app'), true);
  assert.equal(isMenuMarkerValue('https://cardapio-3d-sable.vercel.app/?mesa=2'), false);
  assert.equal(isMenuMarkerValue('https://example.com/'), false);
  assert.equal(isMenuMarkerValue('not a url'), false);
});

test('homografia frontal devolve pose em frente à câmera', () => {
  const width = 1280, height = 720, f = 900, z = 0.65, half = QR_MARKER_SIZE_M / 2;
  const project = (x, y) => ({ x: width / 2 + f * x / z, y: height / 2 - f * y / z });
  const corners = [
    project(-half, half), project(half, half),
    project(half, -half), project(-half, -half),
  ];
  const pose = estimateMarkerPose({ corners, width, height });
  assert.ok(pose);
  assert.ok(Math.abs(pose.positionCv[2] - z) < 0.015);
  assert.ok(pose.reprojectionErrorPx < 0.01);
});

test('quadrilátero degenerado ou muito pequeno é rejeitado', () => {
  const small = [{x:1,y:1},{x:5,y:1},{x:5,y:5},{x:1,y:5}];
  assert.equal(estimateMarkerPose({corners:small,width:640,height:480}), null);
});

test('hambúrguer fica ao lado do cartão, não sobre o QR', () => {
  assert.ok(burgerOffsetMeters(13) > 0.16);
});
