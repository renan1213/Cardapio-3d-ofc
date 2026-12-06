import { esc } from './dom.js';
import { ICONS } from './icons.js';
import './android-8thwall.css';

const STATUS = {
  opening: 'Abrindo a câmera…',
  loading: 'Carregando o modelo 3D…',
  scanning: 'Aponte para a mesa e mova o celular devagar.',
  preview: 'Arraste o hambúrguer até o ponto desejado.',
  seeking: 'Aponte para uma parte iluminada da mesa ou toque no ponto desejado.',
  dragging: 'Solte para escolher o ponto.',
  placed: 'HAMBÚRGUER POSICIONADO!',
  recovering: 'Rastreamento interrompido. Aponte novamente para o mesmo local.',
};

let active = false;
let preloadObserver;

export function preloadAndroidAr(glbUrl, withEngine = false) {
  const connection = navigator.connection;
  if (active || !window.isSecureContext || connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return;
  void import('./android-8thwall-assets.js').then((assets) => {
    if (!active) return assets.preloadModel(glbUrl);
  }).catch(() => {});
  if (withEngine) {
    void import('./android-8thwall-session.js').then((runtime) => runtime.preloadEngine()).catch(() => {});
  }
}

export function preloadVisibleAndroidAr(button, glbUrl) {
  preloadObserver?.disconnect();
  if (!button || !window.IntersectionObserver) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    preloadAndroidAr(glbUrl);
  }, { rootMargin: '96px' });
  observer.observe(button);
  preloadObserver = observer;
}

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
        <div class="android-ar__confirm-row">
          <button class="android-ar__confirm" type="button" disabled>${ICONS.pin}<span>DEIXAR NA MESA</span></button>
          <button class="android-ar__cancel" type="button" hidden>Cancelar</button>
        </div>
        <div class="android-ar__tools" role="group" aria-label="Ajustes do hambúrguer" hidden>
          <button type="button" data-ar-action="rotate">${ICONS.rotate}<span>Girar</span></button>
          <button type="button" data-ar-action="shrink">${ICONS.minus}<span>Menor</span></button>
          <button type="button" data-ar-action="grow">${ICONS.plus}<span>Maior</span></button>
          <button type="button" data-ar-action="move">${ICONS.pin}<span>Mover</span></button>
        </div>
      </div>
    </div>`;
  const view = dialog.firstElementChild;
  const canvas = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role="status"]');
  const exitButton = dialog.querySelector('.android-ar__exit');
  const confirmRow = dialog.querySelector('.android-ar__confirm-row');
  const confirmButton = dialog.querySelector('.android-ar__confirm');
  const cancelButton = dialog.querySelector('.android-ar__cancel');
  const toolBar = dialog.querySelector('.android-ar__tools');
  const shrinkButton = toolBar.querySelector('[data-ar-action="shrink"]');
  const growButton = toolBar.querySelector('[data-ar-action="grow"]');
  const session = new AbortController();
  let closed = false;
  let enteredFullscreen = false;
  let interaction;
  let pointer;
  let previousStatus;

  function update(state, message = STATUS[state], { canCancel = false, canShrink = false, canGrow = false } = {}) {
    const nextStatus = [state, message, canCancel, canShrink, canGrow].join('|');
    if (closed || previousStatus === nextStatus) return;
    previousStatus = nextStatus;
    dialog.dataset.arState = state;
    status.textContent = message;
    status.hidden = !message;
    confirmRow.hidden = ['placed', 'error'].includes(state) || (state === 'recovering' && !canCancel);
    confirmButton.disabled = state !== 'preview';
    cancelButton.hidden = !canCancel;
    toolBar.hidden = state !== 'placed';
    shrinkButton.disabled = !canShrink;
    growButton.disabled = !canGrow;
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
  confirmButton.addEventListener('click', () => interaction?.confirm());
  cancelButton.addEventListener('click', () => interaction?.cancelReposition());
  toolBar.querySelector('[data-ar-action="rotate"]').addEventListener('click', () => interaction?.rotate());
  toolBar.querySelector('[data-ar-action="move"]').addEventListener('click', () => interaction?.reposition());
  shrinkButton.addEventListener('click', () => interaction?.changeSize(-10));
  growButton.addEventListener('click', () => interaction?.changeSize(10));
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
        interaction = runtime.startAndroidAr({
          canvas, glbUrl, widthCm: product.model3d?.realSizeCm?.width, signal: session.signal, update, fail,
        });
      }
    })
    .catch(() => fail('Não foi possível carregar a realidade aumentada. Verifique a conexão e abra novamente.'));
}
