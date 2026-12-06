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

test('primeira leitura oblíqua mantém a escala mesmo com uma aresta menor que 24 pixels', () => {
  const focal = 840;
  const translation = [0.02, 0.01, 0.7];
  const corners = projectPlane({ focal, translation, angleX: 74 * Math.PI / 180 });
  const shortEdge = Math.hypot(corners[0].x - corners[3].x, corners[0].y - corners[3].y);
  assert.ok(shortEdge > 8 && shortEdge < 24);
  const pose = estimateMarkerPose({ corners, width: WIDTH, height: HEIGHT,
    intrinsics: { fx: focal, fy: focal, cx: CENTER_X, cy: CENTER_Y } });
  assert.ok(pose && pose.positionCv.every((v, i) => Math.abs(v - translation[i]) < 0.0001));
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

test('mesa métrica mantém altura e posição ao variar distância, inclinação e rotação do telefone', async () => {
  const { PerspectiveCamera, Vector3, Euler } = await import('three');
  const { measureQrTable } = await import('../src/lib/qr-table-placement.js');
  const center = new Vector3(0.12, 0.72, -0.18);
  const half = QR_MARKER_SIZE_M / 2;
  const heading = 0.47;
  const axes = new Euler(0, heading, 0);
  const square = [[-1,-1], [1,-1], [1,1], [-1,1]]
    .map(([x,z]) => new Vector3(x * half, 0, z * half).applyEuler(axes).add(center));
  for (const [w, h, dx, dy, dz, roll] of [
    [390,844,0.05,0.28,0.16,0.15], [844,390,-0.18,0.35,-0.32,0.5],
    [390,844,0,0.5,0.001,0.72], [844,390,-0.2,0.18,0.3,-0.2],
  ]) {
    const camera = new PerspectiveCamera(55, w / h, 0.01, 15);
    camera.position.copy(center).add(new Vector3(dx, dy, dz));
    camera.lookAt(center);
    camera.rotateZ(roll);
    camera.updateMatrixWorld();
    const corners = square.map(world => {
      const p = world.clone().project(camera);
      return { x: (1 + p.x) * w / 2, y: (1 - p.y) * h / 2 };
    });
    const measure = () => measureQrTable({ corners, width: w, height: h }, camera.matrixWorld, camera.projectionMatrix);
    const result = measure();
    assert.ok(result && result.position.distanceTo(center) < 0.00001);
    assert.ok(Math.abs(result.heading - heading) < 0.00001);
    corners[0].y += 24;
    assert.equal(measure(), null);
  }
});
