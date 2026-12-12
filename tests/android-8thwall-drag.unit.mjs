import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3, Mesh, BoxGeometry, MeshStandardMaterial } from 'three';
import { measureSurfaceRegion, supportedEstimate } from '../src/lib/android-8thwall-surface.js';
import { createDishAppearance, createDishMotion, createDishPreview, createSurfaceLock } from '../src/lib/android-placement.js';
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

test('a fixação tolera uma lacuna breve, mas descarta amostras antigas, saltos e alturas diferentes', () => {
  const lock = createSurfaceLock();
  const table = new Vector3(0, .64, -.42);
  assert.equal(lock.sample(table, 0), false);
  assert.equal(lock.sample(table, 50), false);
  assert.equal(lock.sample(table, 75), true);
  lock.reset();
  assert.equal(lock.sample(table, 100), false);
  assert.equal(lock.sample(null, 175), false);
  assert.equal(lock.sample(table, 250), true);
  assert.equal(lock.sample(table, 800), false);
  assert.equal(lock.sample(new Vector3(0, .52, -.42), 900), false);
  assert.equal(lock.sample(table, 1000), false);
  assert.equal(lock.sample(new Vector3(0, .64, -1), 1100), false);
  assert.equal(lock.sample(table, 1200), false);
  assert.equal(lock.sample(new Vector3(0, .641, -.415), 1300), true);
  lock.reset();
  assert.equal(lock.sample(table, 1400), false);
});


test('um hit nativo isolado não fixa o prato; dois hits coerentes confirmam a mesma altura', () => {
  const lock = createSurfaceLock();
  const table = new Vector3(0.1, 0.72, -0.4);
  assert.equal(lock.sample(table, 0, true), false);
  assert.equal(lock.sample(new Vector3(0.1, 0.755, -0.4), 40, true), false);
  assert.equal(lock.sample(table, 80, true), false);
  assert.equal(lock.sample(table, 120, true), true);
});

test('a transição não salta para o destino mesmo se o primeiro quadro demorar', () => {
  const model = new Group();
  const motion = createDishMotion(model);
  const facing = phone(35).quaternion;
  const target = new Vector3(.1, .55, -.32);
  motion.start(target, facing, 0);
  assert.equal(motion.advance(0), false);
  assert.equal(model.position.length(), 0);
  let prev = model.position.clone();
  for (const time of [600, 660, 720, 780]) {
    motion.advance(time);
    assert.ok(model.position.distanceTo(prev) < .4 * target.length());
    assert.ok(model.position.distanceTo(target) < prev.distanceTo(target));
    prev.copy(model.position);
  }
  assert.ok(model.position.equals(target) && model.quaternion.equals(facing));
  assert.equal(motion.advance(1000), true);
});

test('mantém a âncora fixa em coordenadas de mundo quando a câmera perde o rastreamento', () => {
  const camera = phone(50);
  const model = new Group();
  const motion = createDishMotion(model);
  const base = new Vector3(.05, -.1, -.5).applyMatrix4(camera.matrixWorld);
  const rotation = model.quaternion.clone();
  model.position.copy(base);
  const worldPosition = model.position.clone();
  const worldRotation = model.quaternion.clone();
  motion.remember(camera.matrixWorld.elements);
  for (let i = 0; i < 120; i++) {
    camera.position.x += .002;
    camera.rotateY(.001);
    camera.updateMatrixWorld();
    motion.hold(camera.matrixWorld.elements);
    assert.ok(model.visible && model.position.distanceTo(worldPosition) < 1e-9);
    assert.ok(model.quaternion.angleTo(worldRotation) < 1e-9);
  }
  motion.start(base, rotation, 3000);
  for (let t = 3000; t <= 3300; t += 20) motion.advance(t);
  assert.ok(model.position.equals(base) && model.quaternion.equals(rotation));
});

test('um triângulo nivelado confirma o tampo com poucos detalhes, sem aceitar uma linha ou inclinação', () => {
  const camera = new PerspectiveCamera(65, .6, .01, 10);
  camera.position.set(0, 1, 0);
  camera.lookAt(0, .55, -.26);
  camera.updateMatrixWorld();
  const measure = (z, y) => measureSurfaceRegion({
    x: .5, y: .5, camera, aspect: camera.aspect, minPoints: 3,
    worldPoints: [[-.1, .55, -.23], [.1, .55, -.23], [0, y, z]]
      .map(([x,y,z], id) => ({ id, position: { x, y, z } })),
  });
  assert.ok(measure(-.34, .55)?.position.distanceTo(new Vector3(0, .55, -.26)) < 1e-6);
  assert.equal(measure(-.23, .55), null);
  assert.equal(measure(-.29, .567), null);
});

test('4.000 sequências de câmera preservam a âncora mundial durante falhas e retomadas', () => {
  const camera = phone(45);
  for (let i = 0; i < 4000; i++) {
    const lock = createSurfaceLock();
    const dt = 1000 / [10, 15, 20, 30, 60][i % 5];
    const base = new Vector3(.2, .52, -.8);
    const model = new Group();
    const motion = createDishMotion(model);
    let t = 0;
    while (t < 350) {
      const sample = Math.round(t / dt) % 3 === i % 3 ? null :
        new Vector3(.2 + .01 * Math.cos(i + t), .52 + .01 * Math.sin(i + t), -.8);
      if (lock.sample(sample, t)) break;
      t += dt;
    }
    assert.ok(t >= 55 && t < 350);
    const yaw = model.quaternion.clone().setFromAxisAngle(new Vector3(0, 1, 0), i * .017);
    motion.start(base, yaw, t);
    for (let f = 0; f < 1 + (i % 18); f++) motion.advance(t += dt);
    camera.position.x = .2;
    camera.updateMatrixWorld();
    const worldPosition = model.position.clone();
    const worldRotation = model.quaternion.clone();
    motion.remember(camera.matrixWorld.elements);
    camera.position.x += Math.sin(i) * .3;
    camera.updateMatrixWorld();
    motion.hold(camera.matrixWorld.elements);
    assert.ok(model.position.distanceTo(worldPosition) < 1e-9);
    assert.ok(model.quaternion.angleTo(worldRotation) < 1e-9);
    motion.start(base, yaw, t += i);
    for (let f = 0; f < 18; f++) motion.advance(t += dt);
    assert.ok(model.visible && model.position.equals(base) && model.quaternion.equals(yaw));
  }
});

test('opacidade só no produto, com restauração suave, nova prévia e escala mantida', () => {
  const model = new Group();
  const piece = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  model.add(piece);
  const motion = createDishMotion(model);
  motion.preview(createDishAppearance(model));
  assert.equal(piece.material.opacity, .45);
  assert.ok(piece.material.transparent && piece.children[0].visible);
  motion.start(new Vector3(0, .6, -.4), model.quaternion, 0, .4);
  for (let t = 0; t <= 240; t += 40) {
    const previous = piece.material.opacity;
    motion.advance(t);
    assert.ok(piece.material.opacity >= previous);
  }
  assert.equal(piece.material.opacity, 1);
  assert.equal(piece.material.transparent, false);
  assert.equal(piece.children[0].visible, false);
  assert.equal(model.scale.x, .4);
  motion.preview();
  assert.equal(piece.material.opacity, .45);
});

test('os dois pratos cabem no enquadramento, inclusive quando o tampo está a 18 cm', () => {
  const preview = createDishPreview();
  let cases = 0;
  for (const [diameter, height] of [[.24, .10], [.22, .14]]) {
    preview.setSize(new Vector3(diameter, height, diameter));
    for (const fov of [45, 60, 75, 90]) for (const aspect of [.45, .62, .75, 1, 1.78]) {
      for (const pitch of [20, 35, 50, 70, 89]) for (const distance of [.18, .25, .4, .55, .75, 1, 1.4, 2]) {
        const camera = phone(pitch);
        camera.fov = fov; camera.aspect = aspect; camera.updateProjectionMatrix();
        const target = new Vector3(0,0,-distance).applyMatrix4(camera.matrixWorld);
        const size = preview.fit(target, camera.matrixWorld.elements, camera.projectionMatrix.elements);
        assert.ok(size > 0 && size <= 1);
        const xs = [], ys = [];
        for (let i = 0; i < 32; i++) for (const y of [0,height]) {
          const a = i * Math.PI / 16;
          const p = new Vector3(Math.cos(a)*diameter/2,y,Math.sin(a)*diameter/2)
            .multiplyScalar(size).add(target).project(camera);
          xs.push(p.x); ys.push(p.y);
          assert.ok(Math.abs(p.x) <= .971 && Math.abs(p.y) <= .971);
        }
        assert.ok(Math.max(...xs) - Math.min(...xs) <= 1.161);
        assert.ok(Math.max(...ys) - Math.min(...ys) <= 1.161);
        cases++;
      }
    }
  }
  assert.equal(cases, 1600);
});

test('aproximação exige câmera inclinada para a mesa e pose com profundidade válida', () => {
  const preview = createDishPreview();
  for (const pitch of [-35, 0, 45, 80]) {
    const camera = phone(pitch);
    const pos = preview.approximate(camera.matrixWorld.elements, camera.projectionMatrix.elements);
    if (pitch <= 0) assert.equal(pos, null);
    else assert.ok(pos.y < camera.position.y && Math.abs(pos.distanceTo(camera.position) - .55) < 1e-6);
  }
});

test('também identifica plano estimado com apoio dos dois lados, sem usar um plano vazio', () => {
  const camera = phone(50);
  const touch = { x: .5, y: .5 };
  const position = new Vector3(0,0,-.55).applyMatrix4(camera.matrixWorld);
  const hit = { position, type: 'ESTIMATED_SURFACE', rotation: {x:0,y:0,z:0,w:1} };
  const pt = (id,x,y=0) => ({id, position: position.clone().add(new Vector3(x,y,0))});
  for (const points of [[], [pt(1,.1)], [pt(1,.1), pt(1,-.1)], [pt(1,.1),pt(2,.16)], [pt(1,.1),pt(2,-.1,.07)]]) {
    assert.equal(supportedEstimate(hit, camera, touch, points), null);
  }
  assert.ok(supportedEstimate(hit, camera, touch, [pt(1,.1),pt(2,-.1)]).equals(position));
  assert.ok(createSurfaceLock().sample(position, 0, true));
});
