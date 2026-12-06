import { esc } from './dom.js';
import { ICONS } from './icons.js';
import './qr-marker-ar.css';

let active = false;
let preloadObserver;

export function qrArButtonHtml(product) {
  return '<button class="btn btn--primary btn--block ar-link" type="button" data-qr-marker-ar="' +
    esc(product.id) + '">' + ICONS.ar + '<span>Ver na minha mesa</span><span class="sr-only">: ' +
    esc(product.name) + ' usando o QR Code da mesa</span></button>';
}

export function preloadQrMarkerModel(glbUrl) {
  const connection = navigator.connection;
  if (active || !window.isSecureContext || connection?.saveData ||
      ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return;
  void import('./model-assets.js').then(({ preloadModel }) => preloadModel(glbUrl)).catch(() => {});
}

export function preloadVisibleQrMarkerAr(button, glbUrl) {
  preloadObserver?.disconnect();
  if (!button || !glbUrl || !window.IntersectionObserver) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    preloadQrMarkerModel(glbUrl);
  }, { rootMargin: '96px' });
  observer.observe(button);
  preloadObserver = observer;
}

export function openQrMarkerAr({ product, glbUrl, trigger, onUnavailable }) {
  if (active) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    onUnavailable('Abra o cardápio pelo endereço HTTPS no Chrome para usar a câmera.');
    return;
  }
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') {
    onUnavailable('Abra o cardápio diretamente no Chrome atualizado do Android.');
    return;
  }

  dialog.className = 'qr-ar';
  dialog.setAttribute('aria-label', product.name + ' em realidade aumentada');
  dialog.dataset.arState = 'searching';
  dialog.innerHTML =
    '<div class="qr-ar__view">' +
      '<video class="qr-ar__video" autoplay muted playsinline aria-label="Imagem da câmera traseira"></video>' +
      '<canvas class="qr-ar__canvas" aria-hidden="true"></canvas>' +
      '<div class="qr-ar__guide" aria-hidden="true"></div>' +
      '<div class="qr-ar__top">' +
        '<p class="qr-ar__status" role="status" aria-live="polite">Preparando a câmera...</p>' +
        '<button class="qr-ar__exit" type="button" data-qr-ar-exit>' + ICONS.close + '<span>Sair</span></button>' +
      '</div>' +
      '<p class="qr-ar__bottom">Aponte para o QR Code do cartão de mesa de 10 × 10 cm. Mantenha o código inteiro visível.</p>' +
    '</div>';

  const video = dialog.querySelector('video');
  const canvas = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role="status"]');
  const exit = dialog.querySelector('[data-qr-ar-exit]');
  const controller = new AbortController();
  let disposeSession;
  let closed = false;

  function update(state, message) {
    if (closed) return;
    dialog.dataset.arState = state;
    if (status.textContent !== message) status.textContent = message;
  }

  function close() {
    if (closed) return;
    closed = true;
    controller.abort();
    disposeSession?.();
    video.pause();
    video.srcObject = null;
    dialog.close();
    dialog.remove();
    document.body.classList.remove('qr-ar-open');
    window.removeEventListener('pagehide', close);
    document.removeEventListener('visibilitychange', onVisibility);
    trigger?.focus?.({ preventScroll: true });
    active = false;
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') close();
  }

  exit.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  window.addEventListener('pagehide', close, { once: true });
  document.addEventListener('visibilitychange', onVisibility);
  active = true;
  document.body.append(dialog);
  dialog.showModal();
  document.body.classList.add('qr-ar-open');
  update('searching', 'Aponte para o QR Code da mesa...');

  import('./qr-marker-ar-session.js')
    .then(({ startQrMarkerAr }) => {
      if (controller.signal.aborted) return null;
      return startQrMarkerAr({
        video, canvas, glbUrl,
        burgerWidthCm: product.model3d?.androidWidthCm ?? product.model3d?.realSizeCm?.width ?? 13,
        signal: controller.signal, update,
      });
    })
    .then((cleanup) => {
      if (typeof cleanup === 'function') {
        disposeSession = cleanup;
        if (controller.signal.aborted) cleanup();
      }
    })
    .catch((error) => {
      if (!controller.signal.aborted) update('error', error?.message || 'Não foi possível iniciar a realidade aumentada.');
    });

  requestAnimationFrame(() => exit.focus({ preventScroll: true }));
}
