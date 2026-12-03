import { $, esc } from './dom.js';
import { ICONS } from './icons.js';

export const ANDROID_AR_ERROR = 'Não foi possível iniciar a câmera em realidade aumentada neste dispositivo.';

export async function supportsImmersiveAr(xr, secureContext) {
  if (!secureContext || !xr?.isSessionSupported) return false;
  try {
    return await xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

export async function showAndroidViewer(viewer, product, config, isCurrent, sceneViewerUrl) {
  viewer.innerHTML = `
    <div class="viewer__top">
      <div class="viewer__titles"><p class="viewer__kind">Realidade aumentada</p><h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2></div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar">${ICONS.close} Fechar</button>
    </div>
    <div class="viewer__stage viewer__stage--photo viewer__stage--android" id="androidStage">
      <div class="viewer__android-photo"><img src="${esc(product.photo)}" alt="${esc(product.alt)}"></div>
    </div>
    <div class="viewer__bottom"><div class="viewer__bottom-inner"><div>
      <div class="viewer__actions">
        <a class="btn btn--primary" id="androidArAction" href="${esc(sceneViewerUrl)}">${ICONS.ar} Abrir câmera</a>
        <button class="btn btn--ghost" type="button" id="androidWebXrAction" hidden>Tentar pelo navegador</button>
      </div>
      <p class="viewer__hint" id="androidArHint" aria-live="polite">${ICONS.info}<span>Aponte para a mesa e mova o celular para encontrar uma superfície.</span></p>
      ${config.note ? `<p class="viewer__demo">${esc(config.note)}</p>` : ''}
    </div></div></div>`;
  viewer.classList.add('is-open');
  viewer.setAttribute('aria-hidden', 'false');
  viewer.removeAttribute('inert');
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));

  const hint = $('#androidArHint', viewer);
  const webxrAction = $('#androidWebXrAction', viewer);
  const setHint = (text) => { if (isCurrent()) hint.innerHTML = `${ICONS.info}<span>${esc(text)}</span>`; };

  // The native AR-only intent remains available even if WebXR or WebGL fails.
  if (!(await supportsImmersiveAr(navigator.xr, window.isSecureContext)) || !isCurrent()) return;

  try {
    await import('@google/model-viewer');
    await customElements.whenDefined('model-viewer');
    if (!isCurrent()) return;
    const mv = document.createElement('model-viewer');
    mv.setAttribute('src', config.glb);
    mv.setAttribute('alt', `Modelo para realidade aumentada de ${product.name}`);
    mv.setAttribute('ar', '');
    mv.setAttribute('ar-modes', 'webxr');
    mv.setAttribute('ar-placement', 'floor');
    mv.setAttribute('ar-scale', 'fixed');
    mv.setAttribute('loading', 'eager');
    mv.setAttribute('reveal', 'auto');
    mv.setAttribute('aria-hidden', 'true');
    const builtInArButton = document.createElement('button');
    builtInArButton.slot = 'ar-button';
    builtInArButton.hidden = true;
    mv.appendChild(builtInArButton);
    let attempting = false;
    const showSessionError = () => {
      attempting = false;
      if (!isCurrent()) return;
      webxrAction.hidden = true;
      setHint(ANDROID_AR_ERROR);
    };
    mv.addEventListener('load', async () => {
      for (let i = 0; i < 200 && !mv.canActivateAR && isCurrent(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (isCurrent() && mv.canActivateAR) webxrAction.hidden = false;
    }, { once: true });
    mv.addEventListener('ar-status', (event) => {
      if (event.detail.status === 'failed' && attempting) showSessionError();
    });
    mv.addEventListener('error', () => { webxrAction.hidden = true; }, { once: true });
    webxrAction.addEventListener('click', () => {
      attempting = true;
      mv.activateAR().then(() => {
        if (attempting && mv.getAttribute('ar-status') !== 'session-started') showSessionError();
        else attempting = false;
      }).catch(showSessionError);
    });
    $('#androidStage', viewer).prepend(mv);
  } catch {
    // Scene Viewer does not depend on the browser's WebGL implementation.
  }
}
