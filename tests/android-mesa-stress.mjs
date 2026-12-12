import { PerspectiveCamera, Vector3, Quaternion, Euler } from 'three';
import { measureSurfaceRegion, compareTrackedMap } from '../src/lib/android-8thwall-surface.js';
import { planeTarget } from '../src/lib/android-8thwall-drag.js';
import { xrTwistYaw, isHorizontalSurface } from '../src/lib/android-webxr.js';
// Execute com node tests/android-mesa-stress.mjs. Uma semente fixa permite
// repetir os mesmos casos com o código publicado ou com a correção.
// Cada configuração de câmera gera dez verificações geométricas.
// Não simula a qualidade do sensor ou a disponibilidade de RA no aparelho.
const initialSeed = Number(process.argv[2] || '0x3d143b');
if (!Number.isInteger(initialSeed) || initialSeed < 0 || initialSeed > 0xffffffff)
  throw new Error('Semente inválida');
let seed = initialSeed;
function rnd(a = 0, b = 1) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return a + ((b - a) * seed) / 4294967296;
}
let total = 0,
  fail = 0,
  maxErr = 0;
const stats = {};
function check(key, result, info) {
  let s = (stats[key] ??= { n: 0, fail: 0 });
  total++;
  s.n++;
  if (!result) {
    fail++;
    s.fail++;
    if (s.fail < 3) console.log('FAIL', key, info);
  }
}
const which = (list) => list[Math.floor(rnd(0, list.length))];
const rad = Math.PI / 180;
const camera = new PerspectiveCamera();
function setup(angle, dist, aim) {
  const a = rad * angle,
    t = rnd(-Math.PI, Math.PI);
  camera.near = 0.005;
  camera.far = 18;
  camera.aspect = which([360 / 640, 390 / 844, 412 / 915, 9 / 19.5, 3 / 4, 16 / 9, 20 / 9, 1]);
  camera.fov = rnd(49, 78);
  camera.updateProjectionMatrix();
  camera.position
    .set(Math.sin(t) * dist * Math.cos(a), dist * Math.sin(a), Math.cos(t) * dist * Math.cos(a))
    .add(aim);
  camera.lookAt(aim);
  camera.rotateZ(rnd(-0.5, 0.5));
  camera.updateMatrixWorld();
}
function sample(p, d, noise = 0) {
  return Array.from({ length: 25 }, (_, id) => ({
    id,
    confidence: 1,
    position: {
      x: p.x + ((id % 5) - 2) * d,
      y: p.y + rnd(-noise, noise),
      z: p.z + (Math.floor(id / 5) - 2) * d,
    },
  }));
}
const tap = (p) => {
  const v = p.clone().project(camera);
  return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
};
for (let i = 0; i < 4000; i++) {
  const target = new Vector3(rnd(-0.25, 0.25), rnd(0.4, 1), rnd(-0.25, 0.25));
  const center = target.clone().add(new Vector3(rnd(-0.012, 0.012), 0, rnd(-0.012, 0.012)));
  const angle = rnd(25, 89.9),
    dist = rnd(0.36, 1.3);
  setup(angle, dist, center);
  const p = tap(target),
    points = sample(target, rnd(0.028, 0.053), 0.002);
  let hit = measureSurfaceRegion({ ...p, camera, aspect: camera.aspect, worldPoints: points });
  let err = hit ? hit.position.distanceTo(target) : Infinity;
  if (hit) maxErr = Math.max(maxErr, err);
  check('mesa com ruído de até 2 mm', err < 0.006, { i, angle, dist, err });
  let bad = i % 5;
  let missing = [
    [],
    points.slice(0, 3),
    points.map((q) => ({ ...q, id: 1 })),
    points.map((q) => ({ ...q, position: { ...q.position, z: target.z } })),
    points.map((q) => ({ ...q, position: { ...q.position, x: target.x + 0.18 + q.id * 0.001 } })),
  ][bad];
  check(
    'recusa de apoio ausente ou inválido',
    !measureSurfaceRegion({ ...p, camera, aspect: camera.aspect, worldPoints: missing }),
    { i, bad },
  );
  let far = target.clone().lerp(camera.position, -0.38);
  let other = sample(far, 0.034).map((q) => ({ ...q, id: q.id + 50 }));
  check(
    'dois apoios concorrentes',
    !measureSurfaceRegion({ ...p, camera, aspect: camera.aspect, worldPoints: [...points, ...other] }),
    { i, angle, dist },
  );
  let ref = new Map(points.map((q) => [q.id, q.position]));
  let mode = i % 3;
  let altered = points.map((q) => ({
    id: q.id + (mode === 2 ? 100 : 0),
    position: {
      x: q.position.x + (mode === 1 ? rnd(0.06, 0.4) : rnd(-0.012, 0.012)),
      y: q.position.y + rnd(-0.012, 0.012),
      z: q.position.z + rnd(-0.012, 0.012),
    },
  }));
  check(
    'recuperação, troca ou perda do mapa',
    compareTrackedMap(ref, altered) === ['matching', 'shifted', 'unknown'][mode],
    i,
  );
  let end = target.clone().add(new Vector3(rnd(-0.032, 0.032), 0, rnd(-0.032, 0.032)));
  let pose = planeTarget({ camera, touch: tap(end), planeY: target.y, maxReach: 2.5 });
  check('arraste na altura medida', pose && Math.hypot(pose.x - end.x, pose.z - end.z) < 1e-6, {
    i,
    angle,
    pose,
  });
  let reach = rnd(0.25, 2.5),
    edge = planeTarget({ camera, touch: { x: rnd(), y: rnd() }, planeY: target.y, maxReach: reach });
  check(
    'limite de alcance do arraste',
    edge && Math.hypot(edge.x - camera.position.x, edge.z - camera.position.z) <= reach + 1e-8,
    i,
  );
  let start = rnd(-Math.PI, Math.PI),
    yaw = rnd(-Math.PI, Math.PI),
    turn = rnd(-Math.PI, Math.PI);
  let result = xrTwistYaw(yaw, start, turn);
  check(
    'giro incluindo cruzamento de ±180°',
    Math.abs(Math.cos(result - yaw + turn - start) - 1) < 1e-8 && Math.abs(result) <= Math.PI,
    i,
  );
  let tilt = i % 2 ? rnd(0, 16) : rnd(26, 179);
  let orient = new Quaternion().setFromEuler(new Euler(tilt * rad, rnd(-3, 3), 0, 'YXZ'));
  check('inclinação do plano WebXR', isHorizontalSurface(orient) === tilt < 20, { i, tilt });
  // Um objeto entre a câmera e o ponto escolhido deve bloquear a colocação.
  const foreground = target.clone().lerp(camera.position, 0.3);
  const obstacle = { id: 300, confidence: 1, position: foreground };
  check(
    'objeto entre o celular e o tampo',
    !measureSurfaceRegion({ ...p, camera, aspect: camera.aspect, worldPoints: points.concat(obstacle) }),
    i,
  );
  // Mesmo com geometria bem definida, rejeitar mesas fora do alcance da câmera.
  const farCenter = target.clone().lerp(camera.position, -3.1 / camera.position.distanceTo(target));
  check(
    'mesa fora do alcance',
    !measureSurfaceRegion({
      ...p,
      camera,
      aspect: camera.aspect,
      worldPoints: points.map((q) => ({
        id: q.id,
        position: new Vector3().copy(q.position).sub(target).add(farCenter),
      })),
    }),
    i,
  );
}
console.log(
  JSON.stringify(
    { seed: '0x' + initialSeed.toString(16), total, fail, maxErrMillimeters: maxErr * 1000, stats },
    null,
    2,
  ),
);
process.exitCode = fail ? 1 : 0;
