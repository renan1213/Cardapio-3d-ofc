import { $, esc, announce } from './dom.js';
import { ICONS } from './icons.js';

export async function supportsImmersiveAr(xr, secureContext) {
  if (!secureContext || !xr?.isSessionSupported) return false;
  try {
    return await xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

export async function showAndroidViewer(viewer, product, config, isCurrent) {
  viewer.innerHTML = `
    <div class="viewer__top">
      <div class="viewer__titles"><p class="viewer__kind" id="androidViewerKind">Realidade aumentada</p><h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2></div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar">${ICONS.close} Fechar</button>
    </div>
    <div class="viewer__stage viewer__stage--android" id="androidStage"></div>
    <div class="viewer__bottom"><div class="viewer__bottom-inner"><div>
      <div class="viewer__actions"><button class="btn btn--primary" type="button" id="androidArAction" hidden>${ICONS.ar} Abrir câmera</button></div>
      <p class="viewer__hint" id="androidArHint" aria-live="polite">${ICONS.info}<span>Preparando a visualização 3D…</span></p>
      ${config.note ? `<p class="viewer__demo">${esc(config.note)}</p>` : ''}
    </div></div></div>`;
  viewer.classList.add('is-open');
  viewer.setAttribute('aria-hidden', 'false');
  viewer.removeAttribute('inert');
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));

  const hint = $('#androidArHint', viewer);
  const action = $('#androidArAction', viewer);
  const kind = $('#androidViewerKind', viewer);
  const setHint = (text) => { if (isCurrent()) hint.innerHTML = `${ICONS.info}<span>${esc(text)}</span>`; };
  const show3dFallback = () => {
    if (!isCurrent()) return;
    action.hidden = true;
    kind.textContent = 'Visualização 3D';
    setHint('A realidade aumentada não está disponível neste navegador ou aparelho. Você pode girar e ampliar o produto em 3D.');
  };
  const showSessionError = () => {
    if (!isCurrent()) return;
    action.hidden = true;
    setHint('Não foi possível iniciar a câmera em realidade aumentada. Confira a permissão da câmera, abra o site diretamente no Chrome e recarregue para tentar novamente. O modelo 3D continua disponível.');
  };

  try {
    const graphics = document.createElement('canvas').getContext('webgl2');
    if (!graphics) {
      setHint('Este navegador não conseguiu iniciar a visualização 3D. Abra o site diretamente no Chrome e tente novamente.');
      return;
    }
    graphics.getExtension('WEBGL_lose_context')?.loseContext();
    const [xrSupported] = await Promise.all([
      supportsImmersiveAr(navigator.xr, window.isSecureContext),
      import('@google/model-viewer'),
    ]);
    await customElements.whenDefined('model-viewer');
    if (!isCurrent()) return;
    const mv = document.createElement('model-viewer');
    mv.setAttribute('src', config.glb);
    mv.setAttribute('alt', `Modelo 3D de ${product.name}`);
    mv.setAttribute('camera-controls', '');
    mv.setAttribute('touch-action', 'pan-y');
    mv.setAttribute('loading', 'eager');
    mv.setAttribute('reveal', 'auto');
    mv.setAttribute('shadow-intensity', '1');
    const builtInArButton = document.createElement('button');
    builtInArButton.slot = 'ar-button';
    builtInArButton.hidden = true;
    mv.appendChild(builtInArButton);
    if (xrSupported) {
      mv.setAttribute('ar', '');
      mv.setAttribute('ar-modes', 'webxr');
      mv.setAttribute('ar-placement', 'floor');
      mv.setAttribute('ar-scale', 'fixed');
    }
    mv.addEventListener('load', async () => {
      if (!isCurrent()) return;
      if (!xrSupported) return show3dFallback();
      for (let i = 0; i < 200 && !mv.canActivateAR && isCurrent(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!isCurrent()) return;
      if (!mv.canActivateAR) return showSessionError();
      action.hidden = false;
      setHint('Toque em “Abrir câmera”, aponte para a mesa e mova o celular para encontrar a superfície.');
    }, { once: true });
    mv.addEventListener('error', () => {
      if (!isCurrent()) return;
      action.hidden = true;
      setHint('Não foi possível carregar o modelo 3D. Verifique sua conexão e tente novamente.');
    }, { once: true });
    mv.addEventListener('ar-status', (event) => {
      if (event.detail.status === 'failed') showSessionError();
    });
    action.addEventListener('click', async () => {
      try {
        await mv.activateAR();
        if (isCurrent() && mv.getAttribute('ar-status') === 'not-presenting') showSessionError();
      } catch {
        showSessionError();
        announce('Não foi possível abrir a câmera em realidade aumentada.');
      }
    });
    $('#androidStage', viewer).appendChild(mv);
  } catch {
    if (isCurrent()) setHint('Não foi possível preparar o modelo 3D. Verifique sua conexão e tente novamente.');
  }
}
