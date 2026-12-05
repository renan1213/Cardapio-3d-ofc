import { esc, trapTab, announce } from './dom.js';
import { ICONS } from './icons.js';
import { attachGestures } from './android-ar-gestures.js';
import { ASSUMED_LONG_SIDE_FOV_DEG, DEG, SCALE_DEFAULT, SCALE_MAX, SCALE_MIN, coverVerticalFov, deviceQuaternion, normalizeAngle } from './android-ar-math.js';

/**
 * "Ver na minha mesa" no Android — câmera REAL + hambúrguer 3D com posicionamento MANUAL.
 *
 *  - Sem Google Scene Viewer, sem ARCore, sem WebXR, sem marcador, sem QR Code.
 *  - A imagem de fundo é o vídeo da câmera traseira (getUserMedia). Nunca há vídeo
 *    gravado, foto, mesa virtual ou cenário simulado.
 *  - O hambúrguer é o GLB original, desenhado com Three.js por cima do vídeo.
 *  - É uma SOBREPOSIÇÃO: sem rastreamento espacial. Se o celular se mover, o hambúrguer
 *    acompanha a tela, não a mesa (o giroscópio opcional compensa apenas o giro).
 *
 * Este módulo é leve e só é usado no Android. O Three.js fica em android-ar-scene.js,
 * carregado sob demanda no toque. O fluxo do iPhone (ar-viewer.js) não passa por aqui.
 */

export const ANDROID_AR_ERROR = 'Não foi possível iniciar a câmera neste dispositivo. Verifique a permissão da câmera e tente novamente.';

/** Navegadores embutidos (Instagram, Facebook, WhatsApp, WebView) costumam bloquear a câmera. */
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(userAgent);
}

export function androidArButtonHtml(product) {
  return `<button class="btn btn--primary btn--block ar-link" type="button" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} na câmera do celular, com posicionamento manual</span></button>`;
}

/* -------------------------------------------------------------------------- */
/*  Erros e suporte                                                           */
/* -------------------------------------------------------------------------- */

export function describeCameraError(error, { inApp = false } = {}) {
  const name = error?.name || '';
  const chromeHint = inApp ? ' Você parece estar em um navegador dentro de outro aplicativo: abra o cardápio diretamente no Chrome.' : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'permission',
      title: 'A câmera está bloqueada',
      text: `Para ver o hambúrguer na sua mesa, permita o acesso à câmera: toque no ícone ao lado do endereço do site, abra as permissões e ative “Câmera”. Depois toque em Tentar novamente.${chromeHint}`,
      retry: true,
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { code: 'no-camera', title: 'Nenhuma câmera encontrada', text: `Este aparelho não informou nenhuma câmera ao navegador.${chromeHint}`, retry: true };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return { code: 'busy', title: 'A câmera está em uso', text: 'Outro aplicativo pode estar usando a câmera. Feche os outros apps e tente novamente.', retry: true };
  }
  return { code: 'camera', title: 'Não foi possível abrir a câmera', text: `${ANDROID_AR_ERROR}${chromeHint}`, retry: true };
}

export function hasWebGL(doc = document) {
  try {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Verifica o que é possível saber ANTES de pedir a câmera. Não promete compatibilidade total. */
export function checkSupport({ win = window, nav = navigator, doc = document } = {}) {
  if (!win.isSecureContext) {
    return { ok: false, code: 'insecure', title: 'A câmera exige conexão segura', text: 'Abra o cardápio por um endereço https:// para usar a câmera.', retry: false };
  }
  if (!nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
    return { ok: false, code: 'no-api', title: 'Este navegador não acessa a câmera', text: 'Abra o cardápio no Chrome para Android, atualizado, e tente novamente.', retry: false };
  }
  if (!hasWebGL(doc)) {
    return { ok: false, code: 'no-webgl', title: 'Este aparelho não conseguiu iniciar o 3D', text: 'O navegador não ofereceu WebGL. Atualize o Chrome ou o Android e tente novamente.', retry: false };
  }
  return { ok: true };
}

/** Câmera traseira real. Tenta restrições da mais específica à mais aberta; permissão negada não é repetida. */
export async function requestRearCamera(mediaDevices = navigator.mediaDevices) {
  const attempts = [
    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, audio: false },
    { video: { facingMode: { ideal: 'environment' } }, audio: false },
    { video: true, audio: false },
  ];
  let lastError;
  for (const constraints of attempts) {
    try {
      return await mediaDevices.getUserMedia(constraints);
    } catch (error) {
      lastError = error;
      if (!['OverconstrainedError', 'ConstraintNotSatisfiedError', 'TypeError'].includes(error?.name)) throw error;
    }
  }
  throw lastError;
}

export function stopStream(stream) {
  stream?.getTracks().forEach((track) => {
    try { track.stop(); } catch { /* já encerrada */ }
  });
}

/* -------------------------------------------------------------------------- */
/*  Overlay                                                                   */
/* -------------------------------------------------------------------------- */

let active = null;

function overlayHtml(product) {
  return `
    <video class="arcam__video" autoplay muted playsinline disablepictureinpicture aria-hidden="true"></video>
    <canvas class="arcam__canvas" tabindex="0" role="application" aria-label="Câmera do celular com o ${esc(product.name)} em 3D. Toque para posicionar, arraste para mover, use dois dedos para ajustar o tamanho e girar. Com teclado: setas movem, mais e menos mudam o tamanho, colchetes giram."></canvas>
    <header class="arcam__top">
      <p class="arcam__name" id="arcamTitle"><span class="arcam__kicker">Na minha mesa</span>${esc(product.name)}</p>
      <button class="arcam__btn arcam__btn--close" type="button" data-arcam-close>${ICONS.close}<span>Fechar</span></button>
    </header>
    <p class="arcam__status" role="status" aria-live="polite" data-arcam-status></p>
    <section class="arcam__panel" data-arcam-panel aria-label="Controles do hambúrguer" hidden>
      <div class="arcam__sliders">
        <label class="arcam__field">
          <span class="arcam__label">Tamanho <output data-arcam-size-out>${Math.round(SCALE_DEFAULT * 100)}%</output></span>
          <input type="range" data-arcam-size min="${SCALE_MIN * 100}" max="${SCALE_MAX * 100}" step="5" value="${Math.round(SCALE_DEFAULT * 100)}">
        </label>
        <label class="arcam__field">
          <span class="arcam__label">Girar <output data-arcam-yaw-out>0°</output></span>
          <input type="range" data-arcam-yaw min="-180" max="180" step="5" value="0">
        </label>
      </div>
      <div class="arcam__actions">
        <button class="arcam__btn" type="button" data-arcam-center>Centralizar</button>
        <button class="arcam__btn" type="button" data-arcam-toggle>Remover</button>
        <button class="arcam__btn arcam__btn--switch" type="button" role="switch" aria-checked="false" data-arcam-gyro hidden>Acompanhar giro do celular <span class="arcam__tag">experimental</span></button>
      </div>
      <p class="arcam__note" data-arcam-note>Imagem 3D sobre a câmera: se você andar ou mover o celular, o hambúrguer não fica preso à mesa.</p>
    </section>
    <div class="arcam__error" role="alert" data-arcam-error hidden>
      <h2 class="arcam__error-title" data-arcam-error-title></h2>
      <p class="arcam__error-text" data-arcam-error-text></p>
      <div class="arcam__error-actions">
        <button class="btn btn--primary btn--sm" type="button" data-arcam-retry>Tentar novamente</button>
        <a class="btn btn--outline btn--sm" data-arcam-chrome hidden rel="noopener">Abrir no Chrome</a>
        <button class="btn btn--ghost btn--sm" type="button" data-arcam-close>Fechar</button>
      </div>
    </div>`;
}

/**
 * Abre a câmera real e a cena 3D. Precisa ser chamada no próprio toque do cliente.
 * `env` existe só para os testes (câmera/cena/janela injetáveis).
 */
export function openAndroidAr({ product, glbUrl, trigger, env = {} }) {
  if (active) return active;

  const win = env.win || window;
  const doc = win.document;
  const nav = env.nav || win.navigator;
  const mediaDevices = env.mediaDevices || nav.mediaDevices;
  const loadScene = env.loadScene || (() => import('./android-ar-scene.js'));
  const inApp = isInAppBrowser(nav.userAgent);

  const overlay = doc.createElement('div');
  overlay.className = 'arcam';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'arcamTitle');
  overlay.dataset.arcam = 'true';
  overlay.dataset.arcamState = 'opening';
  overlay.innerHTML = overlayHtml(product);

  const q = (selector) => overlay.querySelector(selector);
  const video = q('.arcam__video');
  const canvas = q('.arcam__canvas');
  const statusEl = q('[data-arcam-status]');
  const panel = q('[data-arcam-panel]');
  const errorBox = q('[data-arcam-error]');
  const sizeInput = q('[data-arcam-size]');
  const sizeOut = q('[data-arcam-size-out]');
  const yawInput = q('[data-arcam-yaw]');
  const yawOut = q('[data-arcam-yaw-out]');
  const toggleBtn = q('[data-arcam-toggle]');
  const gyroBtn = q('[data-arcam-gyro]');
  const noteEl = q('[data-arcam-note]');

  const cleanups = [];
  let closed = false;
  let stream = null;
  let scene = null;
  let wakeLock = null;
  let attempt = 0;
  let gyroHandler = null;
  const appRoot = doc.getElementById('app');
  const previousFocus = trigger || doc.activeElement;
  const hadLock = doc.body.classList.contains('is-locked');

  const setState = (state) => { overlay.dataset.arcamState = state; };
  const setStatus = (text) => {
    statusEl.textContent = text || '';
    statusEl.hidden = !text;
    if (text) announce(text);
  };

  // Libera a trava de tela e zera a referência (nunca deixa um sentinel órfão).
  function releaseWakeLock() {
    const lock = wakeLock;
    wakeLock = null;
    try { lock?.release?.()?.catch?.(() => {}); } catch { /* já liberada */ }
  }

  function showError({ title, text, retry }) {
    // Erro irrecuperável: a câmera e a trava de tela são soltas já. "Tentar novamente" pede de novo.
    try {
      if (stream) {
        stopStream(stream);
        stream = null;
        video.srcObject = null;
      }
    } catch { /* já encerrada */ }
    releaseWakeLock();
    setState('error');
    setStatus('');
    panel.hidden = true;
    q('[data-arcam-error-title]').textContent = title;
    q('[data-arcam-error-text]').textContent = text;
    q('[data-arcam-retry]').hidden = !retry;
    const chrome = q('[data-arcam-chrome]');
    chrome.hidden = !inApp;
    if (inApp) {
      // Só host + caminho: um fragmento #Intent;... do link não pode trocar o lançamento.
      const url = new URL(win.location.href);
      chrome.href = `intent://${url.host}${url.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
    }
    errorBox.hidden = false;
    announce(`${title}. ${text}`);
    (retry ? q('[data-arcam-retry]') : q('[data-arcam-close]'))?.focus({ preventScroll: true });
  }

  /* ---- encerramento: câmera, WebGL, listeners ---- */
  function close({ fromPop = false } = {}) {
    if (closed) return;
    closed = true;
    attempt++;
    stopGyro();
    cleanups.splice(0).forEach((fn) => { try { fn(); } catch { /* ignora */ } });
    try { scene?.dispose(); } catch { /* ignora */ }
    scene = null;
    stopStream(stream);
    stream = null;
    video.pause?.();
    video.srcObject = null;
    releaseWakeLock();
    overlay.remove();
    if (appRoot) { appRoot.inert = false; appRoot.removeAttribute('aria-hidden'); }
    doc.documentElement.classList.remove('arcam-open');
    if (!hadLock && !doc.querySelector('.overlay.is-open, .viewer.is-open')) doc.body.classList.remove('is-locked');
    active = null;
    if (!fromPop && win.history.state?.arcam) win.history.back();
    previousFocus?.focus?.({ preventScroll: true });
    announce('Câmera fechada');
  }

  /* ---- tamanho da cena e perspectiva compatível com o vídeo ---- */
  function fit() {
    if (!scene) return;
    const w = overlay.clientWidth;
    const h = overlay.clientHeight;
    scene.resize(w, h);
    scene.setFov(coverVerticalFov({ videoWidth: video.videoWidth, videoHeight: video.videoHeight, screenWidth: w, screenHeight: h, longSideFovDeg: ASSUMED_LONG_SIDE_FOV_DEG }));
  }

  function syncControls() {
    if (!scene) return;
    const sizePct = Math.round(scene.getScale() * 100);
    sizeInput.value = String(sizePct);
    sizeOut.textContent = `${sizePct}%`;
    const deg = Math.round((-normalizeAngle(scene.getYaw()) / DEG) / 5) * 5;
    yawInput.value = String(deg);
    yawOut.textContent = `${deg}°`;
    toggleBtn.textContent = scene.isPlaced() ? 'Remover' : 'Colocar';
    sizeInput.disabled = yawInput.disabled = !scene.isPlaced();
  }

  /* ---- giroscópio opcional: só rotação, nunca deslocamento ---- */
  const screenAngle = () => win.screen?.orientation?.angle ?? win.orientation ?? 0;

  function stopGyro() {
    if (gyroHandler) win.removeEventListener('deviceorientation', gyroHandler);
    gyroHandler = null;
  }

  function startGyro() {
    return new Promise((resolve) => {
      if (!('DeviceOrientationEvent' in win)) return resolve(false);
      let alpha0 = null;
      const timer = win.setTimeout(() => { if (alpha0 === null) { stopGyro(); resolve(false); } }, 1500);
      gyroHandler = (event) => {
        if (event.alpha == null || event.beta == null || event.gamma == null || !scene) return;
        if (alpha0 === null) {
          alpha0 = event.alpha;
          win.clearTimeout(timer);
          resolve(true);
        }
        scene.setCameraQuaternion(deviceQuaternion(event, screenAngle(), alpha0));
      };
      win.addEventListener('deviceorientation', gyroHandler);
    });
  }

  async function setGyro(on) {
    if (!scene) return;
    if (on) {
      const ok = await startGyro();
      if (!ok) {
        gyroBtn.setAttribute('aria-checked', 'false');
        setStatus('Este aparelho não enviou dados do giroscópio. Continue posicionando pelo toque.');
        return;
      }
      gyroBtn.setAttribute('aria-checked', 'true');
      noteEl.textContent = 'O hambúrguer acompanha apenas o giro do celular. Se você se deslocar, ele não acompanha o movimento.';
      scene.placeAtScreenCenter();
    } else {
      stopGyro();
      scene.setCameraQuaternion(null);
      gyroBtn.setAttribute('aria-checked', 'false');
      noteEl.textContent = 'Imagem 3D sobre a câmera: se você andar ou mover o celular, o hambúrguer não fica preso à mesa.';
      scene.placeAtScreenCenter();
    }
    syncControls();
  }

  /* ---- câmera + cena ---- */
  async function start() {
    const mine = ++attempt;
    const stale = () => closed || mine !== attempt;
    errorBox.hidden = true;
    setState('opening');
    setStatus('Abrindo a câmera…');

    // Baixa o Three.js enquanto o navegador pede a permissão da câmera.
    const scenePromise = scene ? Promise.resolve(null) : loadScene();
    scenePromise.catch(() => {});

    // A câmera é solicitada na mesma chamada do toque do cliente.
    if (!stream || stream.getTracks().every((t) => t.readyState === 'ended')) {
      try {
        stream = await requestRearCamera(mediaDevices);
      } catch (error) {
        if (stale()) return;
        return showError(describeCameraError(error, { inApp }));
      }
      if (stale()) { stopStream(stream); return; }
      const track = stream.getVideoTracks()[0];
      // `stream` já nulo significa que o próprio showError encerrou as trilhas: não repete o aviso.
      track?.addEventListener('ended', () => { if (!closed && stream) showError({ title: 'A câmera foi interrompida', text: 'O navegador encerrou a câmera. Toque em Tentar novamente.', retry: true }); });
      track?.addEventListener('mute', () => { if (!closed) setStatus('Câmera pausada pelo aparelho…'); });
      track?.addEventListener('unmute', () => { if (!closed) { setStatus(''); video.play?.().catch(() => {}); } });
      video.srcObject = stream;
    }

    try {
      await video.play();
    } catch (error) {
      if (stale()) return;
      if (error?.name !== 'AbortError') return showError(describeCameraError(error, { inApp }));
    }
    if (stale()) return;
    if (!video.videoWidth) {
      await new Promise((resolve) => {
        const done = () => { video.removeEventListener('loadedmetadata', done); resolve(); };
        video.addEventListener('loadedmetadata', done);
        win.setTimeout(done, 4000);
      });
      if (stale()) return;
    }
    setState('camera');
    const settings = stream.getVideoTracks()[0]?.getSettings?.() || {};
    const rear = settings.facingMode !== 'user';

    releaseWakeLock(); // "Tentar novamente": não sobrescreve um sentinel anterior sem soltá-lo
    try {
      const lock = await nav.wakeLock?.request?.('screen');
      // Se a câmera foi fechada (ou reiniciada) durante o pedido, o sentinel não pode ficar preso.
      if (stale()) { try { lock?.release?.()?.catch?.(() => {}); } catch { /* ignora */ } return; }
      wakeLock = lock || null;
    } catch { wakeLock = null; }

    // Cena 3D com o GLB original.
    if (!scene) {
      setState('loading-model');
      setStatus('Carregando o hambúrguer 3D…');
      try {
        const mod = await scenePromise;
        if (stale()) return;
        scene = await mod.createArScene({
          canvas,
          glbUrl,
          onProgress: (fraction) => { if (!closed) setStatus(`Carregando o hambúrguer 3D… ${Math.round(fraction * 100)}%`); },
          onContextLost: () => showError({ title: 'O 3D foi interrompido', text: 'O aparelho encerrou a renderização 3D (pouca memória, por exemplo). Toque em Tentar novamente.', retry: true }),
        });
      } catch (error) {
        if (stale()) return;
        console.warn('[RA Android] falha ao preparar a cena 3D', error);
        scene = null;
        return showError({ title: 'Não foi possível carregar o hambúrguer 3D', text: 'Verifique sua conexão e tente novamente. A câmera foi desligada; toque em Tentar novamente para reabrir.', retry: true });
      }
      if (stale()) { scene?.dispose(); scene = null; return; }
      scene.onChange = syncControls;
      cleanups.push(attachGestures(canvas, scene));
      const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(fit) : null;
      ro?.observe(overlay);
      cleanups.push(() => ro?.disconnect());
      const onResize = () => fit();
      win.addEventListener('resize', onResize);
      win.addEventListener('orientationchange', onResize);
      video.addEventListener('loadedmetadata', onResize);
      cleanups.push(() => {
        win.removeEventListener('resize', onResize);
        win.removeEventListener('orientationchange', onResize);
        video.removeEventListener('loadedmetadata', onResize);
      });
      if ('DeviceOrientationEvent' in win) gyroBtn.hidden = false;
    }

    fit();
    scene.placeAtScreenCenter();
    panel.hidden = false;
    syncControls();
    setState('ready');
    setStatus(rear
      ? 'Toque na tela para escolher onde colocar. Arraste para mover; com dois dedos, ajuste tamanho e giro.'
      : 'O aparelho não informou a câmera traseira; a câmera disponível foi aberta. Toque para posicionar.');
    canvas.focus({ preventScroll: true });
  }

  /* ---- eventos da interface ---- */
  overlay.addEventListener('click', (event) => {
    if (event.target.closest('[data-arcam-close]')) return close();
    if (event.target.closest('[data-arcam-retry]')) return void start();
    if (event.target.closest('[data-arcam-center]')) { scene?.placeAtScreenCenter(); return; }
    if (event.target.closest('[data-arcam-toggle]') && scene) {
      if (scene.isPlaced()) { scene.remove(); setStatus('Hambúrguer removido. Toque na tela para colocar de novo.'); }
      else { scene.placeAtScreenCenter(); setStatus('Hambúrguer colocado. Arraste para mover.'); }
      syncControls();
      return;
    }
    if (event.target.closest('[data-arcam-gyro]')) {
      void setGyro(gyroBtn.getAttribute('aria-checked') !== 'true');
    }
  });
  sizeInput.addEventListener('input', () => scene?.setScale(Number(sizeInput.value) / 100));
  yawInput.addEventListener('input', () => scene?.setYaw(-Number(yawInput.value) * DEG));
  // Toque rápido numa tela sem objeto coloca o hambúrguer: o canvas já cuida disso (gestos).

  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopImmediatePropagation(); close(); }
    else if (event.key === 'Tab') { trapTab(event, overlay); event.stopImmediatePropagation(); }
  };
  doc.addEventListener('keydown', onKey, true);
  cleanups.push(() => doc.removeEventListener('keydown', onKey, true));

  const onVisibility = () => { if (!doc.hidden && stream && video.paused) video.play?.().catch(() => {}); };
  doc.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));

  const onPageHide = () => close({ fromPop: true });
  win.addEventListener('pagehide', onPageHide);
  cleanups.push(() => win.removeEventListener('pagehide', onPageHide));

  // O botão "voltar" do Android fecha a câmera em vez de sair do cardápio.
  try { win.history.pushState({ arcam: true }, '', win.location.href); } catch { /* ignora */ }
  const onPop = () => close({ fromPop: true });
  win.addEventListener('popstate', onPop);
  cleanups.push(() => win.removeEventListener('popstate', onPop));

  /* ---- abre ---- */
  doc.body.appendChild(overlay);
  doc.body.classList.add('is-locked');
  doc.documentElement.classList.add('arcam-open');
  if (appRoot) { appRoot.inert = true; appRoot.setAttribute('aria-hidden', 'true'); }
  q('.arcam__btn--close').focus({ preventScroll: true });

  const support = (env.checkSupport || checkSupport)({ win, nav, doc });
  active = { close, overlay, isOpen: () => !closed };
  if (!support.ok) {
    showError(support);
  } else {
    void start();
  }
  return active;
}

