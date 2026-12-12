import { esc } from './dom.js';
import { ICONS } from './icons.js';
import './android-8thwall.css';

const STATUS = {
  loading: 'Abrindo a câmera e preparando o prato…',
  scanning: 'Prévia na câmera. Aponte para a mesa para fixar o prato automaticamente.',
  lost: 'Rastreamento pausado. Aponte de novo para o mesmo ponto da mesa.',
  placed: 'Arraste para mover ou gire com dois dedos.',
};

let active = false;

export function androidArButtonHtml(product) {
  return `<button class="btn btn--primary btn--block ar-link" type="button" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada</span></button>`;
}

// O motor de rastreamento independente só é carregado se o WebXR falhar.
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
      <button class="android-ar__fix" type="button" hidden>Fixar por aproximação</button>
      <button class="android-ar__reposition" type="button" hidden>Reposicionar</button>
      <button class="android-ar__preview" type="button" hidden>Ver em 3D sem câmera</button>
      <div class="android-ar__guidance">
        <p class="android-ar__status" role="status" aria-live="polite"></p>
        <button class="android-ar__exit" type="button" autofocus>${ICONS.close}<span>Sair</span></button>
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
  const fix = dialog.querySelector('.android-ar__fix');
  const reposition = dialog.querySelector('.android-ar__reposition');
  const previewButton = dialog.querySelector('.android-ar__preview');
  let scanTimeout;
  const pointers = new Map();
  let rotation;
  let dragging = false;
  const timeout = setTimeout(() => fail('A câmera demorou para abrir.'), 45000);
  function update(state, message = STATUS[state], canFix = false) {
    if (fix.hidden === canFix) fix.hidden = !canFix;
    if (closed || (dialog.dataset.arState === state && status.textContent === message)) return;
    if (state === 'scanning' || state === 'placed') clearTimeout(timeout);
    if (dialog.dataset.arState !== state) {
      reposition.hidden = state !== 'placed' && state !== 'lost';
      clearTimeout(scanTimeout);
      previewButton.hidden = true;
      if (state === 'scanning' || state === 'lost') {
        // A prévia é opcional e só aparece se o mapeamento não avançar.
        scanTimeout = setTimeout(() => { previewButton.hidden = false; }, 20000);
      }
    }
    dialog.dataset.arState = state;
    status.textContent = message;
    status.hidden = !message;
  }

  function fail(message) {
    if (closed) return;
    close();
    onUnavailable(message);
  }

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearTimeout(scanTimeout);
    session.abort();
    window.removeEventListener('pagehide', close);
    document.removeEventListener('fullscreenchange', onFullscreen);
    document.removeEventListener('visibilitychange', onVisibility);
    if (document.fullscreenElement === view) document.exitFullscreen().catch(() => {});
    dialog.close();
    dialog.remove();
    document.body.classList.remove('android-ar-open');
    trigger?.focus({ preventScroll: true });
    active = false;
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') close();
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

  const angle = () => {
    const [a, b] = pointers.values();
    return Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !interaction || pointers.size >= 2) return;
    const point = cameraPoint(event);
    if (!point) return;
    pointers.set(event.pointerId, event);
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size === 1) dragging = interaction.begin(point);
    else {
      interaction.cancel();
      dragging = false;
      rotation = angle();
    }
  }, { signal: session.signal });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, event);
    if (pointers.size === 2) {
      const next = angle();
      interaction.rotate(rotation - next);
      rotation = next;
    } else if (dragging) {
      const point = cameraPoint(event);
      if (point) interaction.move(point);
    }
  }, { signal: session.signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => {
      if (!pointers.delete(event.pointerId)) return;
      if (dragging) {
        const point = cameraPoint(event);
        if (type === 'pointerup' && point) interaction.end(point);
        else interaction.cancel();
      }
      dragging = false;
    }, { signal: session.signal });
  }
  fix.addEventListener('click', () => interaction?.fixHere());
  reposition.addEventListener('click', () => interaction?.reposition());
  previewButton.addEventListener('click', () => fail('Prévia sem câmera.'));
  exitButton.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  window.addEventListener('pagehide', close);
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('visibilitychange', onVisibility);

  active = true;
  document.body.append(dialog);
  dialog.showModal();
  document.body.classList.add('android-ar-open');
  update('loading');

  if (!window.isSecureContext) return fail('Abra o cardápio por HTTPS para permitir o acesso à câmera.');
  if (!navigator.mediaDevices?.getUserMedia || !window.DeviceOrientationEvent || !window.WebAssembly) {
    return fail('Câmera ou sensores indisponíveis neste navegador. Abra o cardápio diretamente no Chrome atualizado.');
  }

  // Alguns navegadores exigem o gesto original para conceder acesso aos sensores.
  let orientation, motion;
  try {
    orientation = window.DeviceOrientationEvent.requestPermission?.();
    motion = window.DeviceMotionEvent?.requestPermission?.();
  } catch {
    return fail('O navegador bloqueou os sensores de movimento.');
  }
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
          canvas, glbUrl,
          signal: session.signal, update, fail,
          showCamera: () => { dialog.dataset.cameraReady = 'true'; },
        });
      }
    })
    .catch(() => fail('Não foi possível carregar a realidade aumentada. Verifique a conexão e abra novamente.'));
}
