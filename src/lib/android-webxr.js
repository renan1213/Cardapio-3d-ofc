import { esc, trapTab, announce } from './dom.js';
import { ICONS } from './icons.js';

/**
 * "Ver na minha mesa" no Android — Realidade Aumentada REAL dentro do cardápio (WebXR).
 *
 *  - WebXR Device API: navigator.xr.requestSession('immersive-ar') com o recurso
 *    obrigatório 'hit-test' (detecção de superfícies) e 'dom-overlay' (interface do
 *    cardápio por cima da câmera). O Chrome mostra a câmera real e faz o rastreamento
 *    6DoF com o ARCore do aparelho, sem sair da página.
 *  - Devolve as falhas ao cardápio para escolher o próximo modo disponível.
 *  - O GLB otimizado mantém a escala em metros do original.
 *
 * Este módulo é leve; o Three.js fica em android-webxr-scene.js (carregado sob demanda).
 * O fluxo do iPhone (ar-viewer.js / Quick Look) não passa por aqui.
 */

export const XR_SCALE_MIN = 0.5;
export const XR_SCALE_MAX = 3;
export const XR_SCALE_DEFAULT = 1;
/** Inclinação máxima aceita para considerar a superfície uma mesa/chão (cos ≈ 21°). */
export const HORIZONTAL_MIN_UP = 0.93;

export const clampXrScale = (scale) => Math.min(XR_SCALE_MAX, Math.max(XR_SCALE_MIN, scale));

export function xrPinchScale(startScale, startDistance, distance) {
  if (!(startDistance > 0) || !(distance > 0)) return clampXrScale(startScale);
  return clampXrScale(startScale * (distance / startDistance));
}

export function normalizeAngle(angle) {
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Giro com dois dedos: sentido horário na tela gira o objeto no sentido horário visto de cima. */
export const xrTwistYaw = (startYaw, startAngle, angle) => normalizeAngle(startYaw - normalizeAngle(angle - startAngle));

/**
 * Componente Y da normal (eixo +Y local) de uma pose de hit-test. A WebXR devolve a
 * superfície com o eixo Y local apontando para fora dela.
 */
export function surfaceUpY({ x, z }) {
  return 1 - 2 * (x * x + z * z);
}

export const isHorizontalSurface = (orientation) => surfaceUpY(orientation) >= HORIZONTAL_MIN_UP;

export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(userAgent);
}

/** Parâmetros da sessão WebXR. hit-test é obrigatório: sem ele não há superfície real. */
export function xrSessionInit(overlayRoot) {
  const init = { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'] };
  if (overlayRoot) init.domOverlay = { root: overlayRoot };
  return init;
}

export function androidXrButtonHtml(product) {
  return `<button class="btn btn--primary btn--block ar-link" type="button" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada com a câmera do celular</span></button>`;
}

/* -------------------------------------------------------------------------- */
/*  Compatibilidade e erros                                                   */
/* -------------------------------------------------------------------------- */

const CHROME_HINT = ' Abra o cardápio diretamente no Google Chrome atualizado.';

const UNSUPPORTED = {
  ok: false,
  code: 'ar-unsupported',
  title: 'Realidade aumentada indisponível neste aparelho',
  text: 'Este celular ou navegador não oferece a realidade aumentada da web (WebXR) com detecção de superfícies. Ela funciona no Google Chrome em aparelhos Android compatíveis com ARCore, com o “Google Play Services para RA” instalado.',
};

/** O que pode ser verificado sem pedir permissão. Não abre câmera nem sessão. */
export async function probeWebXr({ win = window, nav = navigator } = {}) {
  const inApp = isInAppBrowser(nav.userAgent);
  if (!win.isSecureContext) {
    return { ok: false, code: 'insecure', title: 'A realidade aumentada exige conexão segura', text: 'Abra o cardápio por um endereço https:// para usar a câmera.' };
  }
  if (!nav.xr || typeof nav.xr.isSessionSupported !== 'function') {
    return { ...UNSUPPORTED, code: 'no-webxr', text: inApp ? `Você está em um navegador dentro de outro aplicativo, que não oferece realidade aumentada.${CHROME_HINT}` : `${UNSUPPORTED.text}${CHROME_HINT}`, inApp };
  }
  try {
    if (await nav.xr.isSessionSupported('immersive-ar')) return { ok: true };
  } catch { /* trata como não suportado */ }
  return { ...UNSUPPORTED, inApp };
}

let preflight = null;
let preflightResult = null;

/** Verifica o suporte ao carregar o cardápio, para o toque abrir a sessão sem atraso. */
export function preflightWebXr(env = {}) {
  if (!preflight) {
    preflight = probeWebXr(env).then((result) => { preflightResult = result; return result; });
  }
  return preflight;
}

export function resetWebXrPreflight() {
  preflight = null;
  preflightResult = null;
}

export function describeXrError(error, { inApp = false } = {}) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return {
      code: 'permission',
      title: 'A câmera não foi liberada',
      text: `Para ver o produto na sua mesa, permita o uso da câmera quando o Chrome perguntar. Se você bloqueou antes, toque no ícone ao lado do endereço do site, abra “Permissões” e ative “Câmera” (ou “Realidade aumentada”). Depois toque em Tentar novamente.${inApp ? CHROME_HINT : ''}`,
      retry: true,
    };
  }
  if (name === 'NotSupportedError') {
    return { ...UNSUPPORTED, code: 'hit-test-unsupported', text: `${UNSUPPORTED.text} A detecção de superfícies não está disponível aqui.`, retry: false };
  }
  if (name === 'InvalidStateError') {
    return { code: 'busy', title: 'A realidade aumentada já está em uso', text: 'Feche outras abas ou aplicativos que estejam usando a câmera e tente novamente.', retry: true };
  }
  return { code: 'session', title: 'Não foi possível iniciar a realidade aumentada', text: `O navegador recusou a sessão de realidade aumentada.${inApp ? CHROME_HINT : ' Verifique se o “Google Play Services para RA” está instalado e atualizado e tente novamente.'}`, retry: true };
}

/* -------------------------------------------------------------------------- */
/*  Mensagem (fora da câmera)                                                 */
/* -------------------------------------------------------------------------- */

function showMessage({ doc, win, info, trigger, onRetry }) {
  const box = doc.createElement('div');
  box.className = 'arcam arcam--msg';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'xrMsgTitle');
  box.setAttribute('aria-describedby', 'xrMsgText');
  box.dataset.xrMessage = info.code || 'error';
  const chromeHref = (() => {
    if (!info.inApp) return '';
    // Só host + caminho: um fragmento #Intent;... do link não pode trocar o lançamento.
    const url = new URL(win.location.href);
    return `intent://${url.host}${url.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
  })();
  box.innerHTML = `
    <div class="arcam__error">
      <h2 class="arcam__error-title" id="xrMsgTitle">${esc(info.title)}</h2>
      <p class="arcam__error-text" id="xrMsgText">${esc(info.text)}</p>
      <div class="arcam__error-actions">
        ${info.retry && onRetry ? '<button class="btn btn--primary btn--sm" type="button" data-xr-msg-retry>Tentar novamente</button>' : ''}
        ${chromeHref ? `<a class="btn btn--outline btn--sm" href="${esc(chromeHref)}" rel="noopener">Abrir no Chrome</a>` : ''}
        <button class="btn btn--ghost btn--sm" type="button" data-xr-msg-close>Fechar</button>
      </div>
    </div>`;
  const appRoot = doc.getElementById('app');
  const close = () => {
    doc.removeEventListener('keydown', onKey, true);
    box.remove();
    if (appRoot) { appRoot.inert = false; appRoot.removeAttribute('aria-hidden'); }
    trigger?.focus?.({ preventScroll: true });
  };
  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopImmediatePropagation(); close(); }
    else if (event.key === 'Tab') { trapTab(event, box); event.stopImmediatePropagation(); }
  };
  box.addEventListener('click', (event) => {
    if (event.target.closest('[data-xr-msg-close]') || event.target === box) close();
    else if (event.target.closest('[data-xr-msg-retry]')) { close(); onRetry(); }
  });
  doc.addEventListener('keydown', onKey, true);
  doc.body.appendChild(box);
  if (appRoot) { appRoot.inert = true; appRoot.setAttribute('aria-hidden', 'true'); }
  (box.querySelector('[data-xr-msg-retry]') || box.querySelector('[data-xr-msg-close]')).focus({ preventScroll: true });
  announce(`${info.title}. ${info.text}`);
  return { close, element: box };
}

/* -------------------------------------------------------------------------- */
/*  Sessão imersiva                                                           */
/* -------------------------------------------------------------------------- */

let active = null;

function hudHtml(product) {
  return `
    <header class="arcam__top">
      <p class="arcam__name" id="xrTitle"><span class="arcam__kicker">Na minha mesa</span>${esc(product.name)}</p>
      <button class="arcam__btn arcam__btn--close" type="button" data-xr-close>${ICONS.close}<span>Fechar</span></button>
    </header>
    <p class="arcam__status" role="status" aria-live="polite" data-xr-status>Abrindo a câmera…</p>
    <button class="arcam__btn arcam__fix" type="button" data-xr-fix hidden>Fixar por aproximação</button>
    <button class="arcam__btn arcam__switch" type="button" data-xr-switch hidden>Tentar outra câmera AR</button>
    <section class="arcam__panel" data-xr-panel aria-label="Controles do produto" hidden>
      <div class="arcam__actions">
        <button class="arcam__btn" type="button" data-xr-replace>Reposicionar</button>
      </div>
      <p class="arcam__note">Arraste para mover ou gire com dois dedos.</p>
    </section>`;
}

/**
 * Abre a RA. DEVE ser chamada no próprio toque do cliente (requestSession exige gesto).
 * `env` existe só para os testes (navigator.xr / cena injetáveis).
 */
export function openAndroidWebXr({ product, glbUrl, trigger, onUnavailable, env = {} }) {
  if (active) return active;
  const win = env.win || window;
  const doc = win.document;
  const nav = env.nav || win.navigator;
  const loadScene = env.loadScene || (() => import('./android-webxr-scene.js'));
  const inApp = isInAppBrowser(nav.userAgent);
  const retry = () => openAndroidWebXr({ product, glbUrl, trigger, onUnavailable, env });

  const fail = (info) => {
    active = null;
    if (onUnavailable) return onUnavailable(info);
    return showMessage({ doc, win, info: { inApp, ...info }, trigger, onRetry: retry });
  };

  const known = env.support || preflightResult;
  if (known && !known.ok) return fail(known);

  const root = doc.createElement('div');
  root.className = 'arcam arcam--xr';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'xrTitle');
  root.dataset.xrState = 'starting';
  root.innerHTML = hudHtml(product);
  const q = (selector) => root.querySelector(selector);
  const statusEl = q('[data-xr-status]');
  const panel = q('[data-xr-panel]');
  const fix = q('[data-xr-fix]');
  const alternative = q('[data-xr-switch]');

  const appRoot = doc.getElementById('app');
  const hadLock = doc.body.classList.contains('is-locked');
  const cleanups = [];
  let session = null;
  let scene = null;
  let ended = false;
  let lastStatus = '';

  const setState = (state) => { root.dataset.xrState = state; };
  const setStatus = (text, { speak = true } = {}) => {
    if (text === lastStatus) return;
    lastStatus = text;
    statusEl.textContent = text || '';
    statusEl.hidden = !text;
    if (text && speak) announce(text);
  };

  function teardown() {
    if (ended) return;
    ended = true;
    cleanups.splice(0).forEach((fn) => { try { fn(); } catch { /* ignora */ } });
    try { scene?.dispose(); } catch { /* ignora */ }
    scene = null;
    root.remove();
    if (appRoot) { appRoot.inert = false; appRoot.removeAttribute('aria-hidden'); }
    doc.documentElement.classList.remove('arcam-open');
    if (!hadLock && !doc.querySelector('.overlay.is-open, .viewer.is-open')) doc.body.classList.remove('is-locked');
    active = null;
  }

  function endSession() {
    if (ended) return;
    if (session) session.end().catch(() => {});
    teardown();
    trigger?.focus?.({ preventScroll: true });
  }

  /* ---- placement guidance ---- */
  const guidance = { modelReady: false, surface: false, tracking: true, placed: false, searchingSince: 0 };
  let searchTimer = 0;
  let repositioning = false;

  function refreshGuidance() {
    if (ended || !scene) return;
    const now = win.performance.now();
    const searching = !guidance.tracking || (!guidance.placed && !guidance.surface);
    if (!searching) guidance.searchingSince = 0;
    else if (!guidance.searchingSince) guidance.searchingSince = now;
    fix.hidden = !(guidance.modelReady && guidance.tracking && searching &&
      now - guidance.searchingSince >= 1200 && scene.canApproximate?.());
    alternative.hidden = !(onUnavailable && guidance.modelReady && searching && now - guidance.searchingSince >= 15000);
    panel.hidden = !(guidance.tracking && guidance.placed);
    if (!guidance.tracking) return setStatus('Rastreamento perdido. Aponte o celular para uma área iluminada da mesa.');
    if (!guidance.modelReady) return;
    if (guidance.placed) return setStatus(scene.isApproximate?.() ? 'Posição aproximada. Use Reposicionar para ajustar.' : '');
    if (repositioning) return setStatus(guidance.surface ? 'Toque na mira para reposicionar o prato.' : 'Aponte para a mesa para reposicionar.');
    setStatus('Prévia na câmera. Aponte para a mesa para fixar o prato automaticamente.');
  }

  /* ---- gestos (dom-overlay recebe os toques) ---- */
  const isControl = (target) => Boolean(target?.closest?.('button, a, input, .arcam__panel, .arcam__top'));
  const gesture = { mode: 'none', startX: 0, startY: 0, startAngle: 0, startYaw: 0, suppressSelect: false };
  const touchInfo = (t1, t2) => ({ angle: Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) });

  function onTouchStart(event) {
    if (!scene || isControl(event.target)) return;
    if (event.touches.length >= 2) {
      const { angle } = touchInfo(event.touches[0], event.touches[1]);
      Object.assign(gesture, { mode: 'twist', startAngle: angle, startYaw: scene.getYaw(), suppressSelect: true });
      scene.setDragging(false);
    } else if (event.touches.length === 1) {
      Object.assign(gesture, { mode: 'tap', startX: event.touches[0].clientX, startY: event.touches[0].clientY, suppressSelect: false });
    }
  }
  function onTouchMove(event) {
    if (!scene || gesture.mode === 'none') return;
    if (gesture.mode === 'twist' && event.touches.length >= 2) {
      const { angle } = touchInfo(event.touches[0], event.touches[1]);
      scene.setYaw(xrTwistYaw(gesture.startYaw, gesture.startAngle, angle));
    } else if (event.touches.length === 1 && gesture.mode !== 'twist') {
      const t = event.touches[0];
      if (gesture.mode === 'tap' && Math.hypot(t.clientX - gesture.startX, t.clientY - gesture.startY) > 12) {
        gesture.mode = 'drag';
        gesture.suppressSelect = true;
        scene.setDragging(true);
      }
      if (gesture.mode === 'drag' && !scene.isPlaced()) {
        scene.movePreview((t.clientX - gesture.startX) / root.clientWidth, (t.clientY - gesture.startY) / root.clientHeight);
        gesture.startX = t.clientX;
        gesture.startY = t.clientY;
      }
    }
  }
  function onTouchEnd(event) {
    if (event.touches.length === 0) {
      scene?.setDragging(false);
      gesture.mode = 'none';
    }
  }

  function onSelect() {
    if (!scene || !guidance.modelReady) return;
    if (gesture.suppressSelect) return;
    if (scene.placeAtTap()) {
      if (!guidance.placed) announce('Produto colocado na mesa.');
      repositioning = false;
      guidance.placed = true;
      refreshGuidance();
    }
  }

  /* ---- interface ---- */
  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-xr-close]')) return endSession();
    if (!scene) return;
    if (event.target.closest('[data-xr-fix]') && scene.fixHere()) {
      repositioning = false;
      guidance.placed = true;
      refreshGuidance();
      return;
    }
    if (event.target.closest('[data-xr-replace]')) {
      repositioning = true;
      scene.remove();
      guidance.placed = false;
      guidance.searchingSince = win.performance.now();
      refreshGuidance();
    }
  });
  // Toques nos controles não devem gerar "select" (colocar o produto) na sessão XR.
  const blockXrSelect = (event) => { if (isControl(event.target)) event.preventDefault(); };
  root.addEventListener('beforexrselect', blockXrSelect);
  root.addEventListener('touchstart', onTouchStart, { passive: true });
  root.addEventListener('touchmove', onTouchMove, { passive: true });
  root.addEventListener('touchend', onTouchEnd, { passive: true });
  root.addEventListener('touchcancel', onTouchEnd, { passive: true });

  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopImmediatePropagation(); endSession(); }
    else if (event.key === 'Tab') { trapTab(event, root); event.stopImmediatePropagation(); }
  };
  doc.addEventListener('keydown', onKey, true);
  cleanups.push(() => doc.removeEventListener('keydown', onKey, true));

  /* ---- abre ---- */
  win.addEventListener('pagehide', endSession);
  cleanups.push(() => win.removeEventListener('pagehide', endSession));
  doc.body.appendChild(root);
  doc.body.classList.add('is-locked');
  doc.documentElement.classList.add('arcam-open');
  if (appRoot) { appRoot.inert = true; appRoot.setAttribute('aria-hidden', 'true'); }
  active = { close: endSession, element: root, isOpen: () => !ended };

  const failInside = (info) => {
    if (ended) return;
    teardown();
    fail(info);
  };

  async function start() {
    // Não aguarda a sondagem para preservar o gesto exigido pelo navegador.
    if (!nav.xr?.requestSession) return failInside(UNSUPPORTED);

    // A câmera real só é pedida aqui, dentro da ação explícita do cliente.
    try {
      session = await nav.xr.requestSession('immersive-ar', xrSessionInit(root));
    } catch (error) {
      console.warn('[RA Android] requestSession recusada', error);
      return failInside(describeXrError(error, { inApp }));
    }
    if (ended) return session.end().catch(() => {});
    const onEnd = () => {
      const wasPlaced = guidance.placed;
      teardown();
      trigger?.focus?.({ preventScroll: true });
      announce(wasPlaced ? 'Realidade aumentada encerrada.' : 'Câmera fechada.');
    };
    let releasing = false;
    async function releaseAndFail(info) {
      if (ended || releasing) return;
      releasing = true;
      session.removeEventListener('end', onEnd);
      await session.end().catch(() => {});
      failInside(info);
    }
    alternative.addEventListener('click', () => releaseAndFail({ code: 'surface' }));
    session.addEventListener('end', onEnd);
    session.addEventListener('select', onSelect);
    cleanups.push(() => {
      session.removeEventListener('end', onEnd);
      session.removeEventListener('select', onSelect);
      win.clearInterval(searchTimer);
    });
    if (!session.domOverlayState) root.dataset.xrOverlay = 'unavailable';
    setState('running');
    setStatus('Preparando a realidade aumentada…');

    try {
      const mod = await loadScene();
      if (ended) return;
      scene = await mod.createXrScene({
        session,
        glbUrl,
        onProgress: (fraction) => { if (!ended && !guidance.modelReady) setStatus(`Carregando o produto 3D… ${Math.round(fraction * 100)}%`, { speak: false }); },
        onSurface: (found) => {
          guidance.surface = found;
          refreshGuidance();
        },
        onPlaced: () => {
          guidance.placed = true;
          announce('Produto colocado na mesa.');
          refreshGuidance();
        },
        onReset: () => {
          repositioning = false;
          guidance.placed = false;
          refreshGuidance();
        },
        onTracking: (ok) => { guidance.tracking = ok; refreshGuidance(); },
        onContextLost: () => {
          void releaseAndFail({ code: 'context' });
        },
      });
    } catch (error) {
      console.warn('[RA Android] falha ao preparar a cena WebXR', error);
      return releaseAndFail({ code: 'scene', title: 'Não foi possível preparar a realidade aumentada', text: 'O navegador não conseguiu iniciar o 3D nesta sessão. Feche outros aplicativos e tente novamente.', retry: true });
    }
    if (ended) { scene?.dispose(); scene = null; return; }


    setStatus('Carregando o produto 3D…', { speak: false });
    try {
      await scene.modelReady;
    } catch (error) {
      if (ended) return;
      console.warn('[RA Android] falha ao carregar o GLB', error);
      return releaseAndFail({ code: 'glb', title: 'Não foi possível carregar o produto 3D', text: 'Verifique sua conexão com a internet e tente novamente.', retry: true });
    }
    if (ended) return;
    guidance.searchingSince = win.performance.now();
    // Se o navegador abriu a câmera mas não entrega uma pose de visualização,
    // não há como desenhar nem a prévia. Libera a sessão antes de abrir o XR8.
    let readyAt = guidance.searchingSince;
    searchTimer = win.setInterval(() => {
      if (ended || releasing) return;
      const now = win.performance.now();
      if (session.visibilityState === 'hidden') readyAt = now;
      const lastView = scene.lastViewTime?.() ?? now;
      if (onUnavailable && now - Math.max(readyAt, lastView) > 7000) {
        void releaseAndFail({ code: 'no-view' });
        return;
      }
      refreshGuidance();
    }, 400);
    guidance.modelReady = true;
    refreshGuidance();
  }

  void start();
  return active;
}

/** Só para testes. */
export const __activeXr = () => active;
