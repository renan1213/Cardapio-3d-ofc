import { pinchScale, yawFromTwist, normalizeAngle } from './android-ar-math.js';

/**
 * Gestos de toque do posicionamento manual (sem Three.js, só Pointer Events).
 *
 *  - toque rápido: coloca/leva o hambúrguer até o ponto tocado;
 *  - arrastar com 1 dedo: move sobre o plano (mantém o deslocamento do ponto agarrado);
 *  - 2 dedos: pinça muda o tamanho, giro dos dedos gira o hambúrguer.
 *
 * `ctl` é o controlador da cena:
 *   hitPlane(clientX, clientY) -> {x, z} | null    ponto do plano virtual sob o dedo
 *   isPlaced() -> boolean
 *   getPosition() -> {x, z}     setPosition(x, z)    place(x, z)
 *   getScale() / setScale(n)    getYaw() / setYaw(rad)
 */
const TAP_MAX_MS = 400;
const TAP_MAX_PX = 10;
const KEY_STEP_M = 0.03;

export function attachGestures(el, ctl) {
  const pointers = new Map();
  let drag = null;
  let pinch = null;

  const pair = () => {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  };

  function onDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    el.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      const hit = ctl.hitPlane(event.clientX, event.clientY);
      const pos = ctl.getPosition();
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTime: event.timeStamp,
        moved: false,
        offset: hit && ctl.isPlaced() ? { x: pos.x - hit.x, z: pos.z - hit.z } : { x: 0, z: 0 },
      };
    } else if (pointers.size === 2) {
      if (drag) drag.moved = true; // nunca é toque simples
      const { distance, angle } = pair();
      pinch = { distance, angle, scale: ctl.getScale(), yaw: ctl.getYaw() };
    }
    event.preventDefault();
  }

  function onMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 && pinch && ctl.isPlaced()) {
      const { distance, angle } = pair();
      ctl.setScale(pinchScale(pinch.scale, pinch.distance, distance));
      ctl.setYaw(yawFromTwist(pinch.yaw, pinch.angle, angle));
    } else if (pointers.size === 1 && drag && drag.id === event.pointerId) {
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > TAP_MAX_PX) drag.moved = true;
      if (drag.moved && ctl.isPlaced()) {
        const hit = ctl.hitPlane(event.clientX, event.clientY);
        if (hit) ctl.setPosition(hit.x + drag.offset.x, hit.z + drag.offset.z);
      }
    }
    event.preventDefault();
  }

  function onUp(event) {
    if (!pointers.has(event.pointerId)) return;
    const wasSingle = pointers.size === 1;
    pointers.delete(event.pointerId);
    if (wasSingle && drag && drag.id === event.pointerId) {
      const quick = event.timeStamp - drag.startTime <= TAP_MAX_MS;
      if (!drag.moved && quick && event.type === 'pointerup') {
        const hit = ctl.hitPlane(event.clientX, event.clientY);
        if (hit) ctl.place(hit.x, hit.z);
      }
    }
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) drag = null;
    else if (pointers.size === 1) {
      // Soltou um dos dois dedos: o que sobrou vira arraste a partir de agora, sem salto.
      const [id, p] = [...pointers.entries()][0];
      const hit = ctl.hitPlane(p.x, p.y);
      const pos = ctl.getPosition();
      drag = {
        id, startX: p.x, startY: p.y, startTime: 0, moved: true,
        offset: hit && ctl.isPlaced() ? { x: pos.x - hit.x, z: pos.z - hit.z } : { x: 0, z: 0 },
      };
    }
  }

  function onWheel(event) {
    if (!ctl.isPlaced()) return;
    event.preventDefault();
    ctl.setScale(pinchScale(ctl.getScale(), 1, Math.exp(-event.deltaY * 0.0015)));
  }

  function onKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!ctl.isPlaced()) {
      if (event.key === 'Enter' || event.key === ' ') {
        const hit = ctl.hitPlane(window.innerWidth / 2, window.innerHeight / 2);
        if (hit) ctl.place(hit.x, hit.z);
        event.preventDefault();
      }
      return;
    }
    const pos = ctl.getPosition();
    const move = {
      ArrowLeft: [-KEY_STEP_M, 0], ArrowRight: [KEY_STEP_M, 0],
      ArrowUp: [0, -KEY_STEP_M], ArrowDown: [0, KEY_STEP_M],
    }[event.key];
    if (move) {
      ctl.setPosition(pos.x + move[0], pos.z + move[1]);
    } else if (event.key === '+' || event.key === '=') {
      ctl.setScale(pinchScale(ctl.getScale(), 1, 1.1));
    } else if (event.key === '-' || event.key === '_') {
      ctl.setScale(pinchScale(ctl.getScale(), 1, 1 / 1.1));
    } else if (event.key === '[') {
      ctl.setYaw(normalizeAngle(ctl.getYaw() + Math.PI / 12));
    } else if (event.key === ']') {
      ctl.setYaw(normalizeAngle(ctl.getYaw() - Math.PI / 12));
    } else {
      return;
    }
    event.preventDefault();
  }

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('lostpointercapture', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('keydown', onKey);

  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('lostpointercapture', onUp);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('keydown', onKey);
    pointers.clear();
    drag = null;
    pinch = null;
  };
}

