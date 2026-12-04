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

let modelViewerPromise = null;
function ensureModelViewer() {
  modelViewerPromise ??= (async () => {
    await import('@google/model-viewer');
    await customElements.whenDefined('model-viewer');
  })().catch((error) => {
    modelViewerPromise = null;
    throw error;
  });
  return modelViewerPromise;
}

/**
 * Android: implementação original restaurada.
 * - Visualização 3D: <model-viewer camera-controls> com o GLB real, carregado sob demanda.
 * - Realidade aumentada: ar-modes "scene-viewer webxr quick-look". O Scene Viewer
 *   (app do Google + ARCore) só apoia o modelo depois de detectar a mesa e o mantém
 *   ancorado; WebXR fica como alternativa.
 * - O botão de RA é um link para o intent do Scene Viewer, então a câmera continua
 *   abrindo mesmo se o WebGL do navegador falhar ao montar o 3D.
 */
export async function showAndroidViewer(viewer, product, config, isCurrent, sceneViewerUrl) {
  const view = product.model3d?.viewer || {};
  const cameraOrbit = view.cameraOrbit || '18deg 73deg 95%';
  const fieldOfView = view.fieldOfView || '24deg';
  const realSize = product.model3d?.realSizeCm;

  viewer.innerHTML = `
    <div class="viewer__top">
      <div class="viewer__titles"><p class="viewer__kind">Visualização 3D</p><h2 class="viewer__name" id="viewerTitle">${esc(product.name)}</h2></div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar">${ICONS.close} Fechar</button>
    </div>
    <div class="viewer__stage viewer__stage--android" id="androidStage">
      <div class="viewer__loader" id="androidLoader">
        <span class="spin" aria-hidden="true"></span>
        <p>Preparando o hambúrguer em 3D…</p>
      </div>
      <div class="viewer__tools" hidden id="androidTools">
        <button class="tool" type="button" id="androidRotate" aria-pressed="true" aria-label="Pausar rotação automática" title="Pausar rotação automática">${ICONS.rotate}</button>
        <button class="tool" type="button" id="androidReset" aria-label="Recentralizar câmera" title="Recentralizar câmera">${ICONS.reset}</button>
      </div>
      ${realSize ? `<div class="viewer__size" id="androidSize" hidden>${ICONS.cube} <strong>Tamanho real ≈ ${Math.round(realSize.width)} × ${Math.round(realSize.depth)} cm</strong></div>` : ''}
    </div>
    <div class="viewer__bottom"><div class="viewer__bottom-inner"><div>
      <div class="viewer__actions">
        <a class="btn btn--primary" id="androidArAction" href="${esc(sceneViewerUrl)}">${ICONS.ar} Ver na minha mesa</a>
      </div>
      <p class="viewer__hint" id="androidArHint" aria-live="polite">${ICONS.cube}<span><strong>Gire e aproxime:</strong> arraste com o dedo e use a pinça. Para ver na mesa, toque em “Ver na minha mesa” e mova o celular devagar até a superfície ser detectada.</span></p>
      ${config.note ? `<p class="viewer__demo">${esc(config.note)}</p>` : ''}
    </div></div></div>`;
  viewer.classList.add('is-open');
  viewer.setAttribute('aria-hidden', 'false');
  viewer.removeAttribute('inert');
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));

  const stage = $('#androidStage', viewer);
  const hint = $('#androidArHint', viewer);
  const arAction = $('#androidArAction', viewer);
  const setHint = (text) => { if (isCurrent()) hint.innerHTML = `${ICONS.info}<span>${esc(text)}</span>`; };
  const showLoaderError = (text) => {
    const loader = $('#androidLoader', viewer);
    if (loader && isCurrent()) loader.innerHTML = `${ICONS.cube}<p>${esc(text)}</p>`;
  };

  try {
    await ensureModelViewer();
  } catch {
    showLoaderError('Não foi possível carregar o visualizador 3D. A realidade aumentada continua disponível pelo botão abaixo.');
    return;
  }
  if (!isCurrent()) return;

  const mv = document.createElement('model-viewer');
  mv.setAttribute('src', config.glb);
  mv.setAttribute('alt', `Modelo 3D de ${product.name}`);
  mv.setAttribute('loading', 'eager');
  mv.setAttribute('camera-controls', '');
  mv.setAttribute('touch-action', 'pan-y');
  mv.setAttribute('auto-rotate', '');
  mv.setAttribute('auto-rotate-delay', '1200');
  mv.setAttribute('rotation-per-second', '14deg');
  mv.setAttribute('interaction-prompt', 'none');
  mv.setAttribute('environment-image', '/env/studio_small_03_1k.hdr');
  mv.setAttribute('tone-mapping', view.toneMapping || 'neutral');
  mv.setAttribute('exposure', String(view.exposure ?? 1.12));
  mv.setAttribute('shadow-intensity', String(view.shadowIntensity ?? 1.4));
  mv.setAttribute('shadow-softness', String(view.shadowSoftness ?? 0.8));
  mv.setAttribute('camera-orbit', cameraOrbit);
  mv.setAttribute('field-of-view', fieldOfView);
  mv.setAttribute('min-camera-orbit', 'auto auto 35%');
  mv.setAttribute('max-camera-orbit', 'auto auto 260%');
  mv.setAttribute('ar', '');
  mv.setAttribute('ar-modes', 'scene-viewer webxr quick-look');
  mv.setAttribute('ar-placement', 'floor');
  mv.setAttribute('ar-scale', 'fixed');
  mv.setAttribute('xr-environment', '');

  let ready = false;
  const markReady = () => {
    if (ready || !isCurrent()) return;
    ready = true;
    clearInterval(readyTimer);
    $('#androidLoader', viewer)?.remove();
    $('#androidTools', viewer).hidden = false;
    const size = $('#androidSize', viewer);
    if (size) size.hidden = false;
    try {
      mv.model?.materials?.[0]?.pbrMetallicRoughness?.setMetallicFactor?.(0);
    } catch {
      // API de materiais indisponível.
    }
  };

  // O model-viewer pode segurar o "load" quando a aba está oculta; o polling evita
  // que a interface fique presa no carregamento.
  const readyTimer = setInterval(() => {
    if (!isCurrent()) return clearInterval(readyTimer);
    if (mv.loaded) markReady();
  }, 250);

  mv.addEventListener('load', markReady, { once: true });
  mv.addEventListener('error', () => {
    clearInterval(readyTimer);
    showLoaderError('Não foi possível carregar o modelo 3D. A realidade aumentada continua disponível pelo botão abaixo.');
  }, { once: true });

  let attempting = false;
  mv.addEventListener('ar-status', (event) => {
    if (event.detail.status === 'failed' && attempting) {
      attempting = false;
      window.location.href = sceneViewerUrl;
    } else if (event.detail.status === 'session-started' || event.detail.status === 'not-presenting') {
      attempting = false;
    }
  });

  arAction.addEventListener('click', (event) => {
    if (!ready || !mv.canActivateAR) return;
    event.preventDefault();
    attempting = true;
    mv.activateAR().catch(() => {
      attempting = false;
      setHint(ANDROID_AR_ERROR);
      window.location.href = sceneViewerUrl;
    });
  });

  $('#androidRotate', viewer).addEventListener('click', (event) => {
    const button = event.currentTarget;
    const on = mv.toggleAttribute('auto-rotate');
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Pausar rotação automática' : 'Retomar rotação automática');
  });
  $('#androidReset', viewer).addEventListener('click', () => {
    mv.setAttribute('camera-orbit', cameraOrbit);
    mv.setAttribute('field-of-view', fieldOfView);
  });

  stage.appendChild(mv);
}
