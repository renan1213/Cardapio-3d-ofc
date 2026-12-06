import { esc } from './dom.js';
import { ICONS } from './icons.js';
import './android-8thwall.css';

const STATUS = {
  opening: 'Abrindo a câmera…',
  loading: 'Carregando o modelo 3D…',
  scanning: 'Arraste o hambúrguer. Mova o celular devagar para reconhecer a mesa.',
  preview: 'Arraste o hambúrguer e solte sobre a mesa.',
  seeking: 'Procure uma parte iluminada da mesa com textura.',
  dragging: 'Solte para posicionar.',
  placed: '',
  recovering: 'Rastreamento interrompido. Aponte novamente para o mesmo local.',
};

let active = false;

export function androidArButtonHtml(product) {
  return `<button class="btn btn--primary btn--block ar-link" type="button" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada</span></button>`;
}

export function openAndroidAr({ product, glbUrl, trigger, onUnavailable }) {
  if (active) return;
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') {
    onUnavailable('Abra o cardápio em um navegador Android atualizado para usar a realidade aumentada.');
    return;
  }

  dialog.className = 'android-ar';
  dialog.setAttribute('aria-label', `${product.name} em realidade aumentada`);
  dialog.innerHTML = `
    <div class="android-ar__view">
      <canvas class="android-ar__camera" aria-label="Imagem da câmera"></canvas>
      <button class="android-ar__exit" type="button" autofocus>${ICONS.close}<span>Sair</span></button>
      <div class="android-ar__guidance">
        <p class="android-ar__status" role="status" aria-live="polite"></p>
      </div>
    </div>`;
  const view = dialog.firstElementChild;
  const canvas = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role="status"]');
  const exitButton = dialog.querySelector('.android-ar__exit');
  const session = new AbortController();
  let closed = false;
  let enteredFullscreen = false;
  let interaction;
  let pointer;

  function update(state, message = STATUS[state]) {
    if (closed || (dialog.dataset.arState === state && status.textContent === message)) return;
    dialog.dataset.arState = state;
    status.textContent = message;
    status.hidden = !message;
  }

  function fail(message) {
    update('error', message);
    session.abort();
  }

  function close() {
    if (closed) return;
    closed = true;
    session.abort();
    window.removeEventListener('pagehide', close);
    document.removeEventListener('fullscreenchange', onFullscreen);
    if (document.fullscreenElement === view) document.exitFullscreen().catch(() => {});
    dialog.close();
    dialog.remove();
    document.body.classList.remove('android-ar-open');
    trigger.focus({ preventScroll: true });
    active = false;
  }

  function onFullscreen() {
    if (document.fullscreenElement === view) enteredFullscreen = true;
    else if (enteredFullscreen) close();
  }

  function cameraPoint(event) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return null;
    return { x: (event.clientX - left) / width, y: (event.clientY - top) / height };
  }

  function endDrag(event) {
    if (pointer?.id !== event.pointerId) return;
    const point = event.type === 'pointerup' && pointer.moved && cameraPoint(event);
    pointer = null;
    if (point) interaction.finish(point);
    else interaction.cancel();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (pointer || !event.isPrimary || event.button !== 0) return;
    const point = cameraPoint(event);
    if (!point || !interaction?.start(point)) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  }, { signal: session.signal });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    if (!pointer.moved && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 5) return;
    const point = cameraPoint(event);
    if (point) {
      pointer.moved = true;
      interaction.move(point);
    }
  }, { signal: session.signal });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, endDrag, { signal: session.signal });
  }
  exitButton.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  window.addEventListener('pagehide', close);
  document.addEventListener('fullscreenchange', onFullscreen);

  active = true;
  document.body.append(dialog);
  dialog.showModal();
  document.body.classList.add('android-ar-open');
  update('opening');

  if (!window.isSecureContext) return fail('Abra o cardápio por HTTPS para permitir o acesso à câmera.');
  if (!navigator.mediaDevices?.getUserMedia || !window.DeviceOrientationEvent || !window.WebAssembly) {
    return fail('Câmera ou sensores indisponíveis neste navegador. Abra o cardápio diretamente no Chrome atualizado.');
  }

  // Alguns navegadores exigem o gesto original para conceder acesso aos sensores.
  const orientation = window.DeviceOrientationEvent.requestPermission?.();
  const motion = window.DeviceMotionEvent?.requestPermission?.();
  if (document.fullscreenEnabled && !document.fullscreenElement) view.requestFullscreen?.().catch(() => {});

  Promise.all([orientation, motion]).catch(() => ['denied'])
    .then((permissions) => {
      if (session.signal.aborted) return;
      if (permissions.includes('denied')) {
        fail('Permita o acesso aos sensores de movimento para usar a realidade aumentada.');
        return;
      }
      return import('./android-8thwall-session.js');
    })
    .then((runtime) => {
      if (runtime && !session.signal.aborted) {
        interaction = runtime.startAndroidAr({ canvas, glbUrl, signal: session.signal, update, fail });
      }
    })
    .catch(() => fail('Não foi possível carregar a realidade aumentada. Verifique a conexão e abra novamente.'));
}
