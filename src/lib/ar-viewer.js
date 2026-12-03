import { $, esc, isIOS, isAndroid, prefersReducedMotion, trapTab, announce } from './dom.js';
import { ICONS } from './icons.js';

/**
 * Visualizador 3D / realidade aumentada compartilhado por todos os produtos
 * (Garrafa HIIEE, X-Bacon e os próximos). Cada produto traz a própria
 * configuração em `model3d` (arquivo, câmera, luz, tamanho, textos).
 *
 * - Nada de 3D é baixado na abertura da página: o model-viewer (biblioteca) e
 *   o GLB só são carregados quando o cliente pede o 3D daquele produto.
 * - Android: Scene Viewer (ARCore) primeiro — detecta a mesa, mostra o
 *   indicador de superfície, espera o toque para apoiar o objeto e o mantém
 *   ancorado no ambiente; WebXR como alternativa.
 * - iPhone/iPad: Quick Look (ARKit, Safari). O model-viewer gera o USDZ a
 *   partir do mesmo GLB.
 * - Sem RA: o mesmo modelo fica disponível em 3D interativo.
 */

const state = {
  open: false,
  token: 0,
  mvPromise: null,
  lastFocus: null,
  readyTimer: null,
};

export function ensureModelViewer() {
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

/** Configuração 3D normalizada de um produto (garrafa usa approxSizeCm/sizeNote, cardápio usa realSizeCm/fidelityNote). */
export function modelConfig(product) {
  const m = product?.model3d || {};
  return {
    glb: m.glb,
    size: m.approxSizeCm || m.realSizeCm || null,
    note: m.sizeNote || m.fidelityNote || '',
    viewer: m.viewer || {},
    of: m.ofLabel || 'do produto',
    shareHash: m.shareHash || '#topo',
  };
}

export function hasModel(product) {
  const m = product?.model3d;
  return Boolean(m && m.glb && (m.status === undefined || m.status === 'ready'));
}

const shareUrl = (cfg) => new URL(`/${cfg.shareHash}`, location.href).href;

/** URL de intent do Scene Viewer (ARCore) — plano B do AR no Android. */
export function sceneViewerIntent(product) {
  const cfg = modelConfig(product);
  const file = new URL(cfg.glb, location.href).href;
  const params = new URLSearchParams({ mode: 'ar_preferred', title: product.name, resizable: 'false' });
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}&file=${encodeURIComponent(file)}` +
    '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;' +
    `action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(shareUrl(cfg))};end;`
  );
}

/** A permissão de câmera só é consultável em alguns navegadores; "denied" é o único estado que bloqueia. */
async function cameraDenied() {
  try {
    const status = await navigator.permissions?.query({ name: 'camera' });
    return status?.state === 'denied';
  } catch {
    return false;
  }
}

function loadQr(container, url) {
  const canvas = container && $('canvas', container);
  if (!canvas) return;
  import('qrcode')
    .then(({ default: QRCode }) =>
      QRCode.toCanvas(canvas, url, {
        margin: 1,
        width: 192,
        color: { dark: '#0a0908', light: '#ffffff' },
      })
    )
    .catch(() => container.remove());
}

/**
 * Cria o <model-viewer> configurado para o produto. Usado no visualizador em
 * tela cheia (com RA) e no 3D embutido na ficha do produto (sem RA).
 */
export function createModelViewer(product, { ar = false } = {}) {
  const cfg = modelConfig(product);
  const v = cfg.viewer;
  const mv = document.createElement('model-viewer');
  mv.setAttribute('src', cfg.glb);
  mv.setAttribute('alt', `Modelo 3D ${cfg.of}: ${product.name}. ${product.description}`);
  mv.setAttribute('loading', 'eager');
  mv.setAttribute('reveal', 'auto');
  mv.setAttribute('camera-controls', '');
  mv.setAttribute('touch-action', 'pan-y');
  mv.setAttribute('interaction-prompt', 'none');
  if (!prefersReducedMotion()) {
    mv.setAttribute('auto-rotate', '');
    mv.setAttribute('auto-rotate-delay', '1500');
    mv.setAttribute('rotation-per-second', '16deg');
  }
  mv.setAttribute('environment-image', '/env/studio_small_03_1k.hdr');
  mv.setAttribute('tone-mapping', v.toneMapping || 'neutral');
  mv.setAttribute('exposure', String(v.exposure ?? 1.05));
  mv.setAttribute('shadow-intensity', String(v.shadowIntensity ?? 1.2));
  mv.setAttribute('shadow-softness', String(v.shadowSoftness ?? 0.85));
  mv.setAttribute('camera-orbit', v.cameraOrbit || '-24deg 78deg 105%');
  mv.setAttribute('camera-target', v.cameraTarget || 'auto auto auto');
  mv.setAttribute('field-of-view', v.fieldOfView || '26deg');
  mv.setAttribute('min-camera-orbit', 'auto 20deg 45%');
  mv.setAttribute('max-camera-orbit', 'auto 100deg 220%');
  if (ar) {
    // GLB em metros, base em Y = 0 e escala fixa: o objeto é apoiado na mesa
    // em tamanho real e não pode ser redimensionado com pinça.
    mv.setAttribute('ar', '');
    mv.setAttribute('ar-modes', 'scene-viewer webxr quick-look');
    mv.setAttribute('ar-placement', 'floor');
    mv.setAttribute('ar-scale', 'fixed');
    mv.setAttribute('xr-environment', '');
  }
  return mv;
}

/** Chama onReady uma única vez quando o GLB terminou de carregar. */
export function whenLoaded(mv, onReady) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    onReady();
  };
  mv.addEventListener('load', finish, { once: true });
  const timer = setInterval(() => {
    if (mv.loaded) finish();
    if (!mv.isConnected) clearInterval(timer);
  }, 250);
  return () => clearInterval(timer);
}

function viewerHtml(product, cfg) {
  const size = cfg.size;
  return `
    <div class="viewer__top">
      <div class="viewer__titles">
        <p class="viewer__kind">Realidade aumentada</p>
        <h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2>
      </div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar visualizador ${esc(cfg.of)}">
        ${ICONS.close} Fechar
      </button>
    </div>

    <div class="viewer__stage" id="viewerStage">
      <div class="viewer__loader" id="viewerLoader" role="status">
        <span class="spin" aria-hidden="true"></span>
        <p>Carregando o modelo 3D ${esc(cfg.of)}…</p>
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
          ${cfg.note ? `<p class="viewer__demo">${esc(cfg.note)}</p>` : ''}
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

export function initArViewer() {
  const viewer = $('#viewer');
  if (!viewer) return { open: () => {}, close: () => {}, isOpen: () => false };

  const close = () => {
    if (!state.open) return;
    state.token++;
    state.open = false;
    state.readyTimer?.();
    state.readyTimer = null;
    viewer.classList.remove('is-open');
    viewer.setAttribute('aria-hidden', 'true');
    viewer.setAttribute('inert', '');
    viewer.innerHTML = '';
    // A ficha do produto pode continuar aberta por baixo.
    if (!document.querySelector('.overlay.is-open')) document.body.classList.remove('is-locked');
    state.lastFocus?.focus?.({ preventScroll: true });
  };

  const open = async (product, trigger) => {
    if (!hasModel(product)) return;
    const cfg = modelConfig(product);
    state.lastFocus = trigger || document.activeElement;
    const token = ++state.token;

    viewer.innerHTML = viewerHtml(product, cfg);
    viewer.classList.add('is-open');
    viewer.setAttribute('aria-hidden', 'false');
    viewer.removeAttribute('inert');
    state.open = true;
    document.body.classList.add('is-locked');
    loadQr($('#viewerQr'), shareUrl(cfg));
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

    const v = cfg.viewer;
    const stage = $('#viewerStage');
    const arAction = $('#arAction');
    const hint = $('#viewerHint');
    const mv = createModelViewer(product, { ar: true });
    if (mv.hasAttribute('auto-rotate')) $('#toggleRotate')?.setAttribute('aria-pressed', 'true');

    const setHint = (icon, html) => {
      hint.innerHTML = `${icon}<span>${html}</span>`;
    };

    state.readyTimer = whenLoaded(mv, () => {
      if (token !== state.token) return;
      $('#viewerLoader')?.remove();
      arAction?.removeAttribute('disabled');

      if (mv.canActivateAR) {
        setHint(ICONS.ar, '<strong>Pronto.</strong> Toque em “Ver na minha mesa”, aponte a câmera para a mesa e mova o celular devagar até a superfície ser detectada. Depois toque na mesa para apoiar.');
      } else {
        const message = isIOS()
          ? 'No iPhone/iPad a RA abre pelo Quick Look, no Safari. Se você abriu por Instagram, WhatsApp ou Facebook, abra este link no Safari.'
          : isAndroid()
            ? 'Este navegador não liberou a RA. Use o Chrome com o Google Play Services for AR (ARCore) instalado. Enquanto isso, explore em 3D aqui.'
            : 'Este aparelho não oferece RA. Explore em 3D aqui ou abra a página no celular pelo QR Code.';
        setHint(ICONS.info, `<strong>RA indisponível neste aparelho.</strong> ${esc(message)}`);
      }
      announce(`Modelo 3D ${cfg.of} carregado.`);
    });

    mv.addEventListener(
      'error',
      () => {
        if (token !== state.token) return;
        state.readyTimer?.();
        const html = `${ICONS.info}<p>Não foi possível carregar o modelo 3D ${esc(cfg.of)}.<br>Tente novamente em instantes.</p>`;
        const loader = $('#viewerLoader');
        if (loader) loader.innerHTML = html;
        mv.remove();
        announce(`Erro ao carregar o modelo 3D ${cfg.of}.`);
      },
      { once: true }
    );

    mv.addEventListener('ar-status', (event) => {
      if (event.detail?.status === 'failed') {
        setHint(ICONS.info, '<strong>A RA não iniciou.</strong> Verifique a permissão da câmera e tente de novo em um lugar bem iluminado.');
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
      if (await cameraDenied()) {
        setHint(ICONS.info, '<strong>Câmera bloqueada.</strong> Libere o acesso à câmera nas configurações do navegador para este site e toque de novo em “Ver na minha mesa”.');
        announce('Acesso à câmera bloqueado.');
        return;
      }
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

  // Registrado antes dos atalhos da ficha: com o visualizador aberto por cima,
  // Esc/Tab pertencem só a ele.
  document.addEventListener('keydown', (event) => {
    if (!state.open) return;
    if (event.key === 'Escape') {
      close();
      event.stopImmediatePropagation();
    } else if (event.key === 'Tab') {
      trapTab(event, viewer);
      event.stopImmediatePropagation();
    }
  });

  return { open, close, isOpen: () => state.open };
}
