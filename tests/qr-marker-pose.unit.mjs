import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_QR_URL,
  QR_MARKER_SIZE_CM,
  QR_MARKER_SIZE_M,
  isMenuMarkerValue,
  estimateMarkerPose,
} from '../src/lib/qr-marker-pose.js';

const WIDTH = 1280;
const HEIGHT = 720;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const FALLBACK_FOCAL = WIDTH / (2 * Math.tan((65 * Math.PI / 180) / 2));

function projectPlane({ focal = FALLBACK_FOCAL, translation = [0, 0, 0.65], angleX = 0 }) {
  const half = QR_MARKER_SIZE_M / 2;
  const cosine = Math.cos(angleX);
  const sine = Math.sin(angleX);
  const r1 = [1, 0, 0];
  const r2 = [0, -cosine, -sine];
  const points = [
    [-half, half],
    [half, half],
    [half, -half],
    [-half, -half],
  ];
  return points.map(([x, y]) => {
    const cameraX = r1[0] * x + r2[0] * y + translation[0];
    const cameraY = r1[1] * x + r2[1] * y + translation[1];
    const cameraZ = r1[2] * x + r2[2] * y + translation[2];
    return {
      x: CENTER_X + focal * cameraX / cameraZ,
      y: CENTER_Y + focal * cameraY / cameraZ,
    };
  });
}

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

test('homografia frontal estima posição com a calibração padrão', () => {
  const z = 0.65;
  const pose = estimateMarkerPose({
    corners: projectPlane({ translation: [0, 0, z] }),
    width: WIDTH,
    height: HEIGHT,
  });
  assert.ok(pose);
  assert.ok(Math.abs(pose.positionCv[2] - z) < 0.015);
  assert.ok(pose.reprojectionErrorPx < 0.01);
});

test('homografia inclinada estima distância focal e orientação', () => {
  const angle = 22 * Math.PI / 180;
  const translation = [0.025, -0.012, 0.72];
  const pose = estimateMarkerPose({
    corners: projectPlane({ focal: 900, translation, angleX: angle }),
    width: WIDTH,
    height: HEIGHT,
  });
  assert.ok(pose);
  assert.ok(Math.abs(pose.focalLengthPx - 900) < 3);
  assert.ok(Math.abs(pose.positionCv[0] - translation[0]) < 0.015);
  assert.ok(Math.abs(pose.positionCv[1] - translation[1]) < 0.015);
  assert.ok(Math.abs(pose.positionCv[2] - translation[2]) < 0.015);
  assert.ok(pose.r3[2] < -0.9);
});

test('quadrilátero degenerado ou muito pequeno é rejeitado', () => {
  const small = [{x:1,y:1},{x:5,y:1},{x:5,y:5},{x:1,y:5}];
  assert.equal(estimateMarkerPose({ corners: small, width: 640, height: 480 }), null);
});

test('centro do QR deslocado com intrínsecos reais mantém a profundidade métrica', () => {
  const corners = projectPlane({ focal: 800, translation: [0.052, -0.023, 0.43], angleX: 0.2 })
    .map(({ x, y }) => ({ x: x + 24, y: (y - CENTER_Y) * 0.9 + CENTER_Y - 13 }));
  const pose = estimateMarkerPose({ corners, width: WIDTH, height: HEIGHT,
    intrinsics: { fx: 800, fy: 720, cx: CENTER_X + 24, cy: CENTER_Y - 13 } });
  assert.ok(pose.positionCv.every((v, i) => Math.abs(v - [0.052, -0.023, 0.43][i]) < 0.0001));
});
