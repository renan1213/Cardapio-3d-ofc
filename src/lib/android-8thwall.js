import { esc } from './dom.js';
import { ICONS } from './icons.js';
import { androidSceneViewerHref, AR_UNAVAILABLE_PARAM, isInAppBrowser } from './android-scene-viewer.js';
import './android-8thwall.css';

const NATIVE_AR_DELAY_MS = 15_000;
const STATUS = {
  opening: 'Abrindo a câmera…',
  loading: 'Carregando o modelo 3D…',
  scanning: 'Aponte para a mesa. Aproxime e afaste o celular devagar para calibrar o rastreamento.',
  mapping: 'Mova o celular devagar sobre uma parte da mesa com textura, como a área perto de um guardanapo.',
  ready: 'Toque na imagem da mesa onde quer colocar o produto.',
  'no-surface': 'O rastreamento está ativo, mas faltam detalhes onde você tocou. Aponte para uma área com textura e toque nela.',
  placed: '',
  recovering: 'Rastreamento interrompido. Aponte novamente para o mesmo local.',
};

let active = false;

export function androidArButtonHtml(product) {
  return `<button class="btn btn--primary btn--block ar-link" type="button" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada</span></button>`;
}

export function androidNativeArNoticeHtml() {
  if (!new URLSearchParams(location.search).has(AR_UNAVAILABLE_PARAM)) return '';
  return '<p class="sheet__ar-note" role="status">A RA nativa não abriu. Use o Chrome e confira se o Google Play Services para RA está instalado e atualizado. A opção nativa exige um aparelho compatível.</p>';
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
        <div class="android-ar__native" hidden>
          <a class="android-ar__native-link" aria-describedby="android-ar-native-note">Abrir RA nativa</a>
          <p id="android-ar-native-note">Requer Google Play Services para RA.</p>
        </div>
      </div>
    </div>`;
  const view = dialog.firstElementChild;
  const canvas = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role="status"]');
  const native = dialog.querySelector('.android-ar__native');
  const nativeLink = native.querySelector('a');
  const inApp = isInAppBrowser();
  if (inApp) {
    nativeLink.hidden = true;
    native.querySelector('p').textContent = 'Para usar a RA nativa, abra o cardápio diretamente no Chrome.';
  } else {
    nativeLink.href = androidSceneViewerHref(product, glbUrl);
  }
  const debug = new URLSearchParams(window.location.search).get('ar-diagnostico') === '1';
  let output;
  if (debug) {
    output = document.createElement('pre');
    output.className = 'android-ar__diagnostics';
    view.append(output);
  }
  const printDiagnostics = output && ((text) => { output.textContent = text; });
  const session = new AbortController();
  let closed = false;
  let enteredFullscreen = false;
  let placeAt;
  let pointer;
  let nativeTimer;

  function clearNativeTimer() {
    clearTimeout(nativeTimer);
    nativeTimer = undefined;
  }

  function update(state, message = STATUS[state]) {
    if (closed || (dialog.dataset.arState === state && status.textContent === message)) return;
    dialog.dataset.arState = state;
    status.textContent = message;
    status.hidden = !message;
    if (state === 'error' || ['ready', 'placed', 'recovering'].includes(state)) {
      clearNativeTimer();
      native.hidden = state !== 'error';
    } else if (!nativeTimer && native.hidden) {
      nativeTimer = setTimeout(() => {
        nativeTimer = undefined;
        native.hidden = false;
      }, NATIVE_AR_DELAY_MS);
    }
  }

  function fail(message) {
    if (output && !output.textContent) printDiagnostics(`Falha: ${message}`);
    update('error', message);
    session.abort();
  }

  function close() {
    if (closed) return;
    closed = true;
    clearNativeTimer();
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

  canvas.addEventListener('pointerdown', (event) => {
    pointer = event.isPrimary && event.button === 0 ? event : null;
  });
  canvas.addEventListener('pointercancel', () => { pointer = null; });
  canvas.addEventListener('pointerup', (event) => {
    const start = pointer;
    pointer = null;
    if (start?.pointerId !== event.pointerId ||
      Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 12) return;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (width && height) placeAt?.((event.clientX - left) / width, (event.clientY - top) / height);
  });
  dialog.querySelector('button').addEventListener('click', close);
  nativeLink.addEventListener('click', () => {
    session.abort();
    // O navegador precisa concluir o toque no link para resolver o intent.
    setTimeout(close, 0);
  });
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
        placeAt = runtime.startAndroidAr({ canvas, glbUrl, signal: session.signal, update, fail, printDiagnostics });
      }
    })
    .catch(() => fail('Não foi possível carregar a realidade aumentada. Verifique a conexão e abra novamente.'));
}
