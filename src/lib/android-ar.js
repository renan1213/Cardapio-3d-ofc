import { esc } from './dom.js';
import { ICONS } from './icons.js';

/**
 * Realidade aumentada no Android — exclusivamente pelo Google Scene Viewer
 * (Google Play Services para RA / ARCore). Sem visualizador 3D, sem WebXR e sem
 * câmera simulada: o botão do cardápio é um link real cujo href já é o intent.
 */

export const ANDROID_AR_ERROR = 'Não foi possível iniciar a câmera em realidade aumentada neste dispositivo. Verifique a compatibilidade do aparelho e tente novamente.';
export const ARCORE_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.google.ar.core';
export const ARCORE_DEVICES_URL = 'https://developers.google.com/ar/devices';
export const AR_UNAVAILABLE_PARAM = 'ar-indisponivel';

/* global __PUBLIC_SITE_ORIGIN__ */
const PUBLIC_SITE_ORIGIN = typeof __PUBLIC_SITE_ORIGIN__ === 'string' ? __PUBLIC_SITE_ORIGIN__ : '';

/** Navegadores embutidos (Instagram, Facebook, WhatsApp, WebView) não repassam intent:// ao Android. */
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(userAgent);
}

/**
 * Intent explícito para o Google Play Services para RA (com.google.ar.core) com
 * mode=ar_only, como documentado pelo Google. Ou abre a câmera em RA com o modelo
 * ancorado na superfície detectada, ou o Chrome segue o browser_fallback_url.
 */
export function androidSceneViewerIntent({ glbUrl, title, fallbackUrl }) {
  const params = new URLSearchParams({
    file: glbUrl,
    mode: 'ar_only',
    title,
    resizable: 'false',
  });
  return `intent://arvr.google.com/scene-viewer/1.0?${params}#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`;
}

/** Página de retorno quando o ARCore não está disponível: mostra o aviso no topo, sem abrir ficha. */
export function arFallbackUrl(pageUrl) {
  const url = new URL(pageUrl);
  url.searchParams.set(AR_UNAVAILABLE_PARAM, '1');
  url.hash = AR_UNAVAILABLE_PARAM;
  return url.href;
}

const GLB_MAGIC = [0x67, 0x6c, 0x54, 0x46]; // "glTF"

async function readFirstBytes(response, count) {
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const bytes = new Uint8Array(count);
    let size = 0;
    try {
      while (size < count) {
        const { done, value } = await reader.read();
        if (done) break;
        const take = value.subarray(0, count - size);
        bytes.set(take, size);
        size += take.length;
      }
    } finally {
      reader.cancel().catch(() => {});
    }
    return bytes.subarray(0, size);
  }
  return new Uint8Array(await response.arrayBuffer()).subarray(0, count);
}

/**
 * O Scene Viewer baixa o GLB sem os cookies do navegador. Em URLs com Vercel
 * Authentication o arquivo responde 302 para o login. Confirma, sem credenciais e
 * sem seguir redirecionamento: HTTP 200, Content-Type model/gltf-binary e cabeçalho glTF.
 */
export async function isPublicGlb(url, fetchImpl = globalThis.fetch) {
  try {
    const response = await fetchImpl(url, { method: 'GET', credentials: 'omit', redirect: 'manual', cache: 'no-store' });
    if (response.status !== 200) return false;
    const type = (response.headers?.get?.('content-type') || '').toLowerCase();
    if (!type.includes('model/gltf-binary')) return false;
    const head = await readFirstBytes(response, GLB_MAGIC.length);
    return GLB_MAGIC.every((byte, index) => head[index] === byte);
  } catch {
    return false;
  }
}

/** Endereços HTTPS possíveis do GLB: primeiro o domínio aberto, depois o domínio público de produção. */
export function glbCandidates(glbPath, pageUrl, publicOrigin = PUBLIC_SITE_ORIGIN) {
  const candidates = [];
  const local = new URL(glbPath, pageUrl);
  if (local.protocol === 'https:') candidates.push(local.href);
  if (publicOrigin) {
    const pub = new URL(glbPath, publicOrigin);
    if (pub.protocol === 'https:' && !candidates.includes(pub.href)) candidates.push(pub.href);
  }
  return candidates;
}

export async function resolvePublicGlbUrl(glbPath, { pageUrl, publicOrigin = PUBLIC_SITE_ORIGIN, fetchImpl } = {}) {
  for (const candidate of glbCandidates(glbPath, pageUrl, publicOrigin)) {
    if (await isPublicGlb(candidate, fetchImpl)) return candidate;
  }
  return null;
}

/** Antes da verificação terminar, o domínio público de produção é a melhor aposta. */
export function initialGlbUrl(glbPath, pageUrl, publicOrigin = PUBLIC_SITE_ORIGIN) {
  if (publicOrigin) {
    const pub = new URL(glbPath, publicOrigin);
    if (pub.protocol === 'https:') return pub.href;
  }
  return new URL(glbPath, pageUrl).href;
}

const verifiedGlb = new Map();
const verification = new Map();

export function androidArHref(product, glbPath, pageUrl = location.href) {
  const glbUrl = verifiedGlb.get(glbPath) || initialGlbUrl(glbPath, pageUrl);
  return androidSceneViewerIntent({ glbUrl, title: product.name, fallbackUrl: arFallbackUrl(pageUrl) });
}

/**
 * Verifica os GLBs em segundo plano, ao carregar o cardápio (nunca depois do toque),
 * e chama onUpdate para regravar o href dos links com o endereço público confirmado.
 */
export function verifyAndroidGlbs(glbPaths, onUpdate, { pageUrl = location.href, publicOrigin = PUBLIC_SITE_ORIGIN, fetchImpl } = {}) {
  for (const glbPath of new Set(glbPaths)) {
    if (verification.has(glbPath)) continue;
    verification.set(glbPath, resolvePublicGlbUrl(glbPath, { pageUrl, publicOrigin, fetchImpl }).then((url) => {
      if (url) {
        verifiedGlb.set(glbPath, url);
        onUpdate();
      } else {
        console.warn(`[RA] Nenhum endereço público confirmou o GLB ${glbPath}; mantendo ${initialGlbUrl(glbPath, pageUrl)}.`);
      }
      return url;
    }));
  }
  return Promise.all([...verification.values()]);
}

export function androidArLinkHtml(product, href) {
  return `<a class="btn btn--primary btn--block ar-link" href="${esc(href)}" data-android-ar="${esc(product.id)}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada (abre a câmera)</span></a>`;
}

export function arUnavailableBannerHtml(search) {
  if (!new URLSearchParams(search).has(AR_UNAVAILABLE_PARAM)) return '';
  return `
    <section class="ar-alert" id="${AR_UNAVAILABLE_PARAM}" role="alert" aria-labelledby="arAlertTitle" tabindex="-1">
      <div class="ar-alert__inner">
        <span class="ar-alert__icon" aria-hidden="true">${ICONS.info}</span>
        <div class="ar-alert__body">
          <p class="ar-alert__title" id="arAlertTitle">${esc(ANDROID_AR_ERROR)}</p>
          <p class="ar-alert__text">A realidade aumentada funciona apenas em aparelhos Android 7.0 ou superior certificados para ARCore, com o Google Play Services para RA e o app Google instalados e atualizados.</p>
          <div class="ar-alert__actions">
            <a class="btn btn--primary btn--sm" href="${ARCORE_PLAY_STORE_URL}" target="_blank" rel="noopener noreferrer">Instalar ou atualizar o Google Play Services para RA<span class="sr-only"> (abre a Play Store)</span></a>
            <a class="btn btn--ghost btn--sm" href="${ARCORE_DEVICES_URL}" target="_blank" rel="noopener noreferrer">Ver aparelhos compatíveis<span class="sr-only"> (abre em nova aba)</span></a>
            <button class="btn btn--ghost btn--sm" type="button" data-ar-alert-close>Fechar aviso</button>
          </div>
        </div>
      </div>
    </section>`;
}
