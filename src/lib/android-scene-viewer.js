import { esc } from './dom.js';
import { ICONS } from './icons.js';

/**
 * Android: "Ver na minha mesa" abre o Google Scene Viewer (RA nativa), fora do site.
 *
 * Estratégia AR-only: mode=ar_only + pacote com.google.ar.core (Google Play Services para RA).
 * O app do Google (googlequicksearchbox) não é usado: ele não aceita ar_only e, sem RA,
 * mostraria o produto num visualizador 3D.
 *
 * Câmera, detecção da superfície, posicionamento, giro e ancoragem são do Scene Viewer.
 * Sem ARCore no aparelho, o Chrome segue o browser_fallback_url e o cardápio avisa.
 *
 * O botão é um <a href="intent://..."> pronto antes do toque: nada assíncrono entre o
 * toque e a abertura do app. O fluxo do iPhone (ar-viewer.js) não passa por aqui.
 * Referência: https://developers.google.com/ar/develop/scene-viewer
 */

/* global __PUBLIC_SITE_ORIGIN__ */
const PUBLIC_SITE_ORIGIN = typeof __PUBLIC_SITE_ORIGIN__ === 'string' ? __PUBLIC_SITE_ORIGIN__ : '';

export const AR_UNAVAILABLE_PARAM = 'ar-indisponivel';
export const ARCORE_STORE_URL = 'https://play.google.com/store/apps/details?id=com.google.ar.core';
export const AR_UNAVAILABLE_MESSAGE =
  'Não foi possível abrir a realidade aumentada. Instale ou atualize o Google Play Services para RA e abra o cardápio no Chrome. Se o aparelho não for compatível com ARCore, a visualização na mesa não está disponível nele.';
export const IN_APP_MESSAGE =
  'Este navegador, dentro de outro aplicativo, não abre a realidade aumentada. Abra o cardápio diretamente no Chrome.';

/** Navegadores embutidos (Instagram, Facebook, WhatsApp, WebView) não repassam intent:// ao Android. */
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(userAgent);
}

export function androidSceneViewerIntent({ glbUrl, title, fallbackUrl }) {
  // resizable=false: o produto aparece no tamanho real do GLB (metros), sem pinça para redimensionar.
  const query = [
    `file=${encodeURIComponent(glbUrl)}`,
    'mode=ar_only',
    `title=${encodeURIComponent(title)}`,
    'resizable=false',
  ].join('&');
  return `intent://arvr.google.com/scene-viewer/1.0?${query}#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`;
}

/** Retorno quando a RA não abre: o próprio cardápio, na ficha do produto, com o aviso. */
export function arUnavailableUrl(pageUrl, productId) {
  const url = new URL(pageUrl);
  url.searchParams.set(AR_UNAVAILABLE_PARAM, '1');
  url.hash = `produto=${productId}`;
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

export function androidSceneViewerHref(product, glbPath, pageUrl = location.href) {
  const glbUrl = verifiedGlb.get(glbPath) || initialGlbUrl(glbPath, pageUrl);
  return androidSceneViewerIntent({ glbUrl, title: product.name, fallbackUrl: arUnavailableUrl(pageUrl, product.id) });
}

export function androidArLinkHtml(product, glbPath, pageUrl = location.href) {
  return `<a class="btn btn--primary btn--block ar-link" data-android-ar="${esc(product.id)}" href="${esc(androidSceneViewerHref(product, glbPath, pageUrl))}">${ICONS.ar}<span>Ver na minha mesa</span><span class="sr-only">: ${esc(product.name)} em realidade aumentada</span></a>`;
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
        console.warn(`[RA] Nenhum endereço público confirmou o GLB ${glbPath}; mantendo ${initialGlbUrl(glbPath, pageUrl, publicOrigin)}.`);
      }
      return url;
    }));
  }
  return Promise.all([...verification.values()]);
}
