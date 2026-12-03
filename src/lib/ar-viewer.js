import { $, esc, isIOS, isAndroid, prefersReducedMotion, trapTab, announce } from './dom.js';
import { ICONS } from './icons.js';

/**
 * Visualizador da Garrafa HIIEE: realidade aumentada com o GLB original.
 *
 * - Nada de 3D é baixado na abertura da página: o model-viewer (biblioteca) e
 *   o GLB só são carregados quando o cliente toca em "Ver na minha mesa".
 * - Android: Scene Viewer (ARCore) primeiro — só apoia o objeto depois de achar
 *   a mesa e o mantém ancorado; WebXR como alternativa.
 * - iPhone/iPad: Quick Look (Safari). O model-viewer gera o USDZ a partir do GLB.
 * - Sem RA: o mesmo modelo fica disponível em 3D interativo como alternativa.
 */

const state = {
  open: false,
  token: 0,
  mvPromise: null,
  lastFocus: null,
  readyTimer: null,
};

function ensureModelViewer() {
  state.mvPromise ??= (async () => {
    await import('@google/model-viewer');
    await customElements.whenDefined('model-viewer');
    return true;
  })().catch((error) => {
    state.mvPromise = null;
    throw error;
  });
  return state.mvPromise;
}

/** URL de intent do Scene Viewer (ARCore) — plano B do AR no Android. */
export function sceneViewerIntent(product) {
  const file = new URL(product.model3d.glb, location.href).href;
  const fallback = new URL('/#garrafa', location.href).href;
  const params = new URLSearchParams({ mode: 'ar_preferred', title: product.name, resizable: 'false' });
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}&file=${encodeURIComponent(file)}` +
    '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;' +
    `action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallback)};end;`
  );
}

function loadQr(container) {
  const canvas = container && $('canvas', container);
  if (!canvas) return;
  import('qrcode')
    .then(({ default: QRCode }) =>
      QRCode.toCanvas(canvas, new URL('/#garrafa', location.href).href, {
        margin: 1,
        width: 192,
        color: { dark: '#0a0908', light: '#ffffff' },
      })
    )
    .catch(() => container.remove());
}

function viewerHtml(product) {
  const size = product.model3d.approxSizeCm;
  return `
    <div class="viewer__top">
      <div class="viewer__titles">
        <p class="viewer__kind">Realidade aumentada</p>
        <h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2>
      </div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar visualizador da ${esc(product.name)}">
        ${ICONS.close} Fechar
      </button>
    </div>

    <div class="viewer__stage" id="viewerStage">
      <div class="viewer__loader" id="viewerLoader" role="status">
        <span class="spin" aria-hidden="true"></span>
        <p>Carregando o modelo 3D da garrafa…</p>
      </div>
      <div class="viewer__tools">
        <button class="tool" type="button" id="toggleRotate" aria-pressed="false" aria-label="Girar automaticamente" title="Girar automaticamente">${ICONS.rotate}</button>
        <button class="tool" type="button" id="resetCamera" aria-label="Recentralizar a visualização" title="Recentralizar a visualização">${ICONS.reset}</button>
      </div>
      ${size
        ? `<p class="viewer__size">${ICONS.cube} <span>Tamanho aproximado <strong>${esc(String(size.height).replace('.', ','))} cm</strong> de altura</span></p>`
        : ''}
    </div>

    <div class="viewer__bottom">
      <div class="viewer__bottom-inner">
        <div>
          <div class="viewer__actions">
            <button class="btn btn--primary" type="button" id="arAction" disabled>${ICONS.ar} Ver na minha mesa</button>
          </div>
          <p class="viewer__hint" id="viewerHint" aria-live="polite">${ICONS.cube}<span><strong>Gire e aproxime:</strong> arraste com o dedo ou mouse; use pinça ou rolagem para zoom. Pelo teclado, use as setas depois de focar o modelo.</span></p>
          <p class="viewer__demo">${esc(product.model3d.sizeNote)}</p>
        </div>
        <div class="viewer__qr" id="viewerQr">
          <div class="viewer__qr-inner">
            <canvas width="192" height="192" role="img" aria-label="QR Code para abrir esta página no celular"></canvas>
            <p><strong>Ver na sua mesa?</strong> Aponte a câmera do celular para o código, abra a página e toque em “Ver na minha mesa”.</p>
          </div>
        </div>
      </div>
    </div>`;
}

export function initArViewer(product) {
  const viewer = $('#viewer');
  if (!viewer) return { open: () => {} };

  const close = () => {
    if (!state.open) return;
    state.token++;
    state.open = false;
    if (state.readyTimer) clearInterval(state.readyTimer);
    state.readyTimer = null;
    viewer.classList.remove('is-open');
    viewer.setAttribute('aria-hidden', 'true');
    viewer.setAttribute('inert', '');
    viewer.innerHTML = '';
    document.body.classList.remove('is-locked');
    state.lastFocus?.focus?.({ preventScroll: true });
  };

  const open = async (trigger) => {
    state.lastFocus = trigger || document.activeElement;
    const token = ++state.token;

    viewer.innerHTML = viewerHtml(product);
    viewer.classList.add('is-open');
    viewer.setAttribute('aria-hidden', 'false');
    viewer.removeAttribute('inert');
    state.open = true;
    document.body.classList.add('is-locked');
    loadQr($('#viewerQr'));
    requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));

    try {
      await ensureModelViewer();
    } catch {
      if (token !== state.token) return;
      const loader = $('#viewerLoader');
      if (loader) loader.innerHTML = `${ICONS.info}<p>Não foi possível carregar o visualizador 3D.<br>Verifique a conexão e tente novamente.</p>`;
      announce('Não foi possível carregar o visualizador 3D.');
      return;
    }
    if (token !== state.token || !state.open) return;

    const v = product.model3d.viewer || {};
    const stage = $('#viewerStage');
    const arAction = $('#arAction');
    const hint = $('#viewerHint');

    const mv = document.createElement('model-viewer');
    mv.setAttribute('src', product.model3d.glb);
    mv.setAttribute('alt', `Modelo 3D da ${product.name}: ${product.description}`);
    mv.setAttribute('loading', 'eager');
    mv.setAttribute('reveal', 'auto');
    mv.setAttribute('camera-controls', '');
    mv.setAttribute('touch-action', 'pan-y');
    mv.setAttribute('interaction-prompt', 'none');
    if (!prefersReducedMotion()) {
      mv.setAttribute('auto-rotate', '');
      mv.setAttribute('auto-rotate-delay', '1500');
      mv.setAttribute('rotation-per-second', '16deg');
      $('#toggleRotate')?.setAttribute('aria-pressed', 'true');
    }
    mv.setAttribute('environment-image', '/env/studio_small_03_1k.hdr');
    mv.setAttribute('tone-mapping', v.toneMapping || 'neutral');
    mv.setAttribute('exposure', String(v.exposure ?? 1.05));
    mv.setAttribute('shadow-intensity', String(v.shadowIntensity ?? 1.2));
    mv.setAttribute('shadow-softness', String(v.shadowSoftness ?? 0.85));
    mv.setAttribute('camera-orbit', v.cameraOrbit || '-24deg 78deg 105%');
    mv.setAttribute('field-of-view', v.fieldOfView || '26deg');
    mv.setAttribute('min-camera-orbit', 'auto 20deg 45%');
    mv.setAttribute('max-camera-orbit', 'auto 100deg 220%');
    // AR: GLB original em metros, origem no centro da base (Y = 0) e escala real.
    mv.setAttribute('ar', '');
    mv.setAttribute('ar-modes', 'scene-viewer webxr quick-look');
    mv.setAttribute('ar-placement', 'floor');
    mv.setAttribute('ar-scale', 'fixed');
    mv.setAttribute('xr-environment', '');

    let ready = false;
    const markReady = () => {
      if (ready || token !== state.token) return;
      ready = true;
      if (state.readyTimer) clearInterval(state.readyTimer);
      state.readyTimer = null;
      $('#viewerLoader')?.remove();
      arAction?.removeAttribute('disabled');

      if (mv.canActivateAR) {
        hint.innerHTML = `${ICONS.ar}<span><strong>Pronto.</strong> Toque em “Ver na minha mesa”, aponte a câmera para a mesa e mova o celular devagar até a superfície ser detectada.</span>`;
      } else {
        const message = isIOS()
          ? 'No iPhone/iPad a RA abre pelo Quick Look, no Safari. Se você abriu por Instagram, WhatsApp ou Facebook, abra este link no Safari.'
          : isAndroid()
            ? 'Este navegador não liberou a RA. Use o Chrome com o Google Play Services for AR (ARCore) instalado. Enquanto isso, explore a garrafa em 3D aqui.'
            : 'Este aparelho não oferece RA. Explore a garrafa em 3D aqui ou abra a página no celular pelo QR Code.';
        hint.innerHTML = `${ICONS.info}<span><strong>RA indisponível neste aparelho.</strong> ${esc(message)}</span>`;
      }
      announce(`Modelo 3D da ${product.name} carregado.`);
    };

    mv.addEventListener('load', markReady, { once: true });
    state.readyTimer = setInterval(() => {
      if (mv.loaded) markReady();
      if (!state.open && state.readyTimer) {
        clearInterval(state.readyTimer);
        state.readyTimer = null;
      }
    }, 250);

    mv.addEventListener(
      'error',
      () => {
        if (token !== state.token) return;
        const loader = $('#viewerLoader');
        const html = `${ICONS.info}<p>Não foi possível carregar o modelo 3D da garrafa.<br>Tente novamente em instantes.</p>`;
        if (loader) loader.innerHTML = html;
        announce('Erro ao carregar o modelo 3D da garrafa.');
      },
      { once: true }
    );

    mv.addEventListener('ar-status', (event) => {
      if (event.detail?.status === 'failed') {
        hint.innerHTML = `${ICONS.info}<span><strong>A RA não iniciou.</strong> Verifique a permissão da câmera e tente de novo em um lugar bem iluminado.</span>`;
        announce('A realidade aumentada não iniciou.');
      }
    });

    stage.appendChild(mv);

    $('#toggleRotate')?.addEventListener('click', (event) => {
      const on = mv.toggleAttribute('auto-rotate');
      event.currentTarget.setAttribute('aria-pressed', String(on));
    });

    $('#resetCamera')?.addEventListener('click', () => {
      mv.setAttribute('camera-orbit', v.cameraOrbit || '-24deg 78deg 105%');
      mv.setAttribute('field-of-view', v.fieldOfView || '26deg');
      mv.setAttribute('camera-target', v.cameraTarget || 'auto auto auto');
    });

    arAction?.addEventListener('click', async () => {
      if (!mv.canActivateAR) {
        if (isAndroid()) {
          window.location.href = sceneViewerIntent(product);
          return;
        }
        announce(hint.textContent || 'Realidade aumentada indisponível neste aparelho.');
        hint.classList.add('is-flash');
        setTimeout(() => hint.classList.remove('is-flash'), 1200);
        return;
      }
      try {
        await mv.activateAR();
      } catch {
        if (isAndroid()) window.location.href = sceneViewerIntent(product);
      }
    });
  };

  viewer.addEventListener('click', (event) => {
    if (event.target.closest('[data-viewer-close]')) close();
  });

  document.addEventListener('keydown', (event) => {
    if (!state.open) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'Tab') trapTab(event, viewer);
  });

  return { open, close, isOpen: () => state.open };
}
