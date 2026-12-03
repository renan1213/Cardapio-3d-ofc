import { $, esc, isIOS, isAndroid, trapTab, announce } from './dom.js';
import { ICONS } from './icons.js';
import { showAndroidViewer } from './android-ar.js';

export function modelConfig(product) {
  const model = product?.model3d || {};
  const glb = model.glb && model.assetVersion
    ? `${model.glb}${model.glb.includes('?') ? '&' : '?'}v=${encodeURIComponent(model.assetVersion)}`
    : model.glb;
  return {
    glb,
    note: model.fidelityNote || model.sizeNote || '',
    shareHash: model.shareHash || '#topo',
  };
}

export function hasModel(product) {
  const model = product?.model3d;
  return Boolean(model && model.glb && (model.status === undefined || model.status === 'ready'));
}

function shareUrl(product) {
  const url = new URL(location.href);
  url.searchParams.delete('ar-indisponivel');
  url.hash = modelConfig(product).shareHash;
  return url.href;
}

export function sceneViewerIntent(product) {
  const fallback = new URL(shareUrl(product));
  fallback.searchParams.set('ar-indisponivel', '1');
  // Formato original que funcionava: abre pelo app do Google (presente em todo
  // Android) com ar_preferred — usa ARCore quando disponível e cai no 3D do
  // Scene Viewer quando não, em vez de falhar.
  const params = new URLSearchParams({
    file: new URL(modelConfig(product).glb, location.href).href,
    mode: 'ar_preferred',
    title: product.name,
    resizable: 'false',
  });
  return `intent://arvr.google.com/scene-viewer/1.2?${params}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallback.href)};end;`;
}

function loadQr(container, url) {
  const canvas = $('canvas', container);
  import('qrcode')
    .then(({ default: QRCode }) => QRCode.toCanvas(canvas, url, {
      margin: 1,
      width: 192,
      color: { dark: '#0a0908', light: '#ffffff' },
    }))
    .catch(() => container.remove());
}

export function initArViewer() {
  const viewer = $('#viewer');
  let open = false;
  let token = 0;
  let lastFocus = null;

  function close() {
    if (!open) return;
    token++;
    open = false;
    viewer.classList.remove('is-open');
    viewer.setAttribute('aria-hidden', 'true');
    viewer.setAttribute('inert', '');
    viewer.innerHTML = '';
    if (!document.querySelector('.overlay.is-open')) document.body.classList.remove('is-locked');
    lastFocus?.focus?.({ preventScroll: true });
  }

  async function show(product, trigger) {
    if (!hasModel(product)) return;
    const current = ++token;
    const ios = isIOS();
    lastFocus = trigger || document.activeElement;
    open = true;
    if (!ios && isAndroid()) {
      await showAndroidViewer(viewer, product, modelConfig(product), () => current === token && open, sceneViewerIntent(product));
      return;
    }
    viewer.innerHTML = `
      <div class="viewer__top">
        <div class="viewer__titles"><p class="viewer__kind">Realidade aumentada</p><h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2></div>
        <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar">${ICONS.close} Fechar</button>
      </div>
      <div class="viewer__stage viewer__stage--photo">
        <img src="${esc(product.photo)}" alt="${esc(product.alt)}">
      </div>
      <div class="viewer__bottom"><div class="viewer__bottom-inner">
        <div>
          ${ios ? `<div class="viewer__actions"><button class="btn btn--primary" type="button" id="arAction" disabled>${ICONS.ar} Abrir câmera</button></div>` : ''}
          <p class="viewer__hint" id="viewerHint" aria-live="polite">${ICONS.info}<span>${ios ? 'Preparando a realidade aumentada…' : 'Abra esta página no celular pelo QR Code para ver o produto na sua mesa.'}</span></p>
          ${modelConfig(product).note ? `<p class="viewer__demo">${esc(modelConfig(product).note)}</p>` : ''}
        </div>
        <div class="viewer__qr viewer__qr--visible" id="viewerQr"><div class="viewer__qr-inner">
          <canvas width="192" height="192" role="img" aria-label="QR Code para abrir esta página no celular"></canvas>
          <p><strong>Ver na sua mesa?</strong> Aponte a câmera do celular para o código e toque em “Ver na minha mesa”.</p>
        </div></div>
      </div></div>`;
    viewer.classList.add('is-open');
    viewer.setAttribute('aria-hidden', 'false');
    viewer.removeAttribute('inert');
    document.body.classList.add('is-locked');
    loadQr($('#viewerQr', viewer), shareUrl(product));
    requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));
    if (!ios) return;

    const hint = $('#viewerHint', viewer);
    const action = $('#arAction', viewer);
    const setHint = (text) => { hint.innerHTML = `${ICONS.info}<span>${esc(text)}</span>`; };
    try {
      await import('@google/model-viewer');
      await customElements.whenDefined('model-viewer');
      if (current !== token || !open) return;
      const mv = document.createElement('model-viewer');
      mv.className = 'viewer__ar-model';
      mv.setAttribute('src', modelConfig(product).glb);
      mv.setAttribute('alt', `Modelo para realidade aumentada de ${product.name}`);
      mv.setAttribute('ar', '');
      mv.setAttribute('ar-modes', 'quick-look');
      mv.setAttribute('ar-placement', 'floor');
      mv.setAttribute('ar-scale', 'fixed');
      mv.setAttribute('loading', 'eager');
      mv.setAttribute('reveal', 'auto');
      mv.setAttribute('aria-hidden', 'true');
      mv.addEventListener('load', () => {
        if (current !== token) return;
        if (!mv.canActivateAR) {
          setHint('Não foi possível abrir a realidade aumentada. Abra este link no Safari em um iPhone ou iPad compatível.');
          return;
        }
        action.disabled = false;
        setHint('Toque em “Abrir câmera”, aponte para a mesa e mova o celular até encontrar a superfície.');
      }, { once: true });
      mv.addEventListener('error', () => setHint('Não foi possível carregar o modelo. Verifique sua conexão e tente novamente.'), { once: true });
      action.addEventListener('click', () => {
        mv.activateAR().catch(() => {
          setHint('Não foi possível abrir a câmera. Abra a página no Safari e tente novamente.');
          announce('Não foi possível abrir a realidade aumentada.');
        });
      });
      viewer.appendChild(mv);
    } catch {
      if (current === token) setHint('Não foi possível preparar a realidade aumentada. Verifique sua conexão e tente novamente.');
    }
  }

  viewer.addEventListener('click', (event) => {
    if (event.target.closest('[data-viewer-close]')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (!open) return;
    if (event.key === 'Escape') {
      close();
      event.stopImmediatePropagation();
    } else if (event.key === 'Tab') {
      trapTab(event, viewer);
      event.stopImmediatePropagation();
    }
  });
  return { open: show, close, isOpen: () => open };
}
