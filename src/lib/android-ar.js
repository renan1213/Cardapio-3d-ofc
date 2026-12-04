import { $, esc } from './dom.js';
import { ICONS } from './icons.js';

export const ANDROID_AR_ERROR = 'Não foi possível iniciar a câmera em realidade aumentada neste dispositivo.';

/* global __PUBLIC_SITE_ORIGIN__ */
const PUBLIC_SITE_ORIGIN = typeof __PUBLIC_SITE_ORIGIN__ === 'string' ? __PUBLIC_SITE_ORIGIN__ : '';

export async function supportsImmersiveAr(xr, secureContext) {
  if (!secureContext || !xr?.isSessionSupported) return false;
  try {
    return await xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

/** Navegadores embutidos (Instagram, Facebook, WhatsApp, WebView) não repassam intent:// ao Android. */
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(userAgent);
}

/**
 * Intent do Google Scene Viewer pelo app do Google, no formato documentado pelo Google
 * e usado pelo próprio model-viewer. O Scene Viewer só apoia o modelo depois de detectar
 * a superfície e o mantém ancorado pelo ARCore.
 */
export function androidSceneViewerIntent({ glbUrl, title, fallbackUrl }) {
  const params = new URLSearchParams({
    file: glbUrl,
    mode: 'ar_preferred',
    title,
    resizable: 'false',
  });
  return `intent://arvr.google.com/scene-viewer/1.0?${params}#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`;
}

/** Plano B: o mesmo Scene Viewer por link https comum (o Android entrega ao app do Google/ARCore). */
export function androidSceneViewerHttpsLink({ glbUrl, title }) {
  const params = new URLSearchParams({
    file: glbUrl,
    mode: 'ar_preferred',
    title,
    resizable: 'false',
  });
  return `https://arvr.google.com/scene-viewer/1.0?${params}`;
}

/**
 * O Scene Viewer baixa o GLB sem os cookies do navegador. Em domínios com Vercel
 * Authentication o arquivo responde 302 para o login e a RA não abre, mesmo com a
 * página e o 3D funcionando. Testa o acesso sem credenciais antes de usar o endereço.
 */
export async function isPubliclyReachable(url, fetchImpl = globalThis.fetch) {
  try {
    const response = await fetchImpl(url, { method: 'HEAD', credentials: 'omit', redirect: 'manual', cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export async function resolvePublicGlbUrl(glbPath, { pageUrl, publicOrigin = PUBLIC_SITE_ORIGIN, fetchImpl } = {}) {
  const candidates = [];
  const local = new URL(glbPath, pageUrl);
  if (local.protocol === 'https:') candidates.push(local.href);
  if (publicOrigin) {
    const pub = new URL(glbPath, publicOrigin);
    if (pub.protocol === 'https:' && !candidates.includes(pub.href)) candidates.push(pub.href);
  }
  for (const candidate of candidates) {
    if (await isPubliclyReachable(candidate, fetchImpl)) return candidate;
  }
  return null;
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
 * Android: visualização 3D na página (model-viewer, sem sessão de RA) e realidade
 * aumentada exclusivamente pelo Google Scene Viewer, aberta por um toque direto em
 * um link intent:// — sem JavaScript assíncrono entre o toque e a abertura do app.
 */
export async function showAndroidViewer(viewer, product, config, isCurrent) {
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
        <a class="btn btn--primary" id="androidArAction" role="link" aria-disabled="true">${ICONS.ar} Ver na minha mesa</a>
      </div>
      <p class="viewer__hint" id="androidArHint" aria-live="polite">${ICONS.info}<span>Preparando a câmera em realidade aumentada…</span></p>
      ${config.note ? `<p class="viewer__demo">${esc(config.note)}</p>` : ''}
    </div></div></div>`;
  viewer.classList.add('is-open');
  viewer.setAttribute('aria-hidden', 'false');
  viewer.removeAttribute('inert');
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => $('[data-viewer-close]', viewer)?.focus({ preventScroll: true }));

  const hint = $('#androidArHint', viewer);
  const arAction = $('#androidArAction', viewer);
  const setHint = (html) => { if (isCurrent()) hint.innerHTML = html; };

  prepareSceneViewerLink(product, config, isCurrent, arAction, setHint);
  mountModel(viewer, product, config, isCurrent, { cameraOrbit, fieldOfView, view });
}

async function prepareSceneViewerLink(product, config, isCurrent, arAction, setHint) {
  // O href é definido NA HORA (sem esperar rede): o toque abre o Scene Viewer direto.
  const glbUrl = new URL(config.glb, location.href).href;
  const fallback = new URL(location.href);
  fallback.searchParams.set('ar-indisponivel', '1');
  fallback.hash = config.shareHash || '#topo';
  arAction.href = androidSceneViewerIntent({ glbUrl, title: product.name, fallbackUrl: fallback.href });
  arAction.removeAttribute('aria-disabled');
  arAction.removeAttribute('role');

  const backup = `<a class="viewer__alt" href="${esc(androidSceneViewerHttpsLink({ glbUrl, title: product.name }))}">Não abriu? Toque aqui para tentar de outro jeito</a>`;

  if (isInAppBrowser()) {
    setHint(`${ICONS.info}<span><strong>Abra no Chrome.</strong> Navegadores dentro do Instagram, Facebook ou WhatsApp bloqueiam a câmera em realidade aumentada. Use o menu e escolha “Abrir no Chrome”.</span>`);
    return;
  }
  setHint(`${ICONS.ar}<span><strong>Ver na minha mesa:</strong> o Google Scene Viewer abre a câmera. Mova o celular devagar até a mesa ser detectada; o hambúrguer fica fixo no lugar escolhido. ${backup}</span>`);

  // Verificação em segundo plano: só avisa se o GLB estiver protegido; nunca bloqueia o botão.
  const reachable = await resolvePublicGlbUrl(config.glb, { pageUrl: location.href });
  if (!isCurrent() || reachable) return;
  if (PUBLIC_SITE_ORIGIN) {
    const publicLink = new URL(config.shareHash || '/', PUBLIC_SITE_ORIGIN).href;
    setHint(`${ICONS.info}<span><strong>Se a câmera não abrir,</strong> use o endereço público do cardápio: <a href="${esc(publicLink)}">abrir endereço público</a>. ${backup}</span>`);
  }
}

async function mountModel(viewer, product, config, isCurrent, { cameraOrbit, fieldOfView, view }) {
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

  let ready = false;
  const readyTimer = setInterval(() => {
    if (!isCurrent()) return clearInterval(readyTimer);
    if (mv.loaded) markReady();
  }, 250);
  function markReady() {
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
  }

  mv.addEventListener('load', markReady, { once: true });
  mv.addEventListener('error', () => {
    clearInterval(readyTimer);
    showLoaderError('Não foi possível carregar o modelo 3D. A realidade aumentada continua disponível pelo botão abaixo.');
  }, { once: true });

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

  $('#androidStage', viewer).appendChild(mv);
}
