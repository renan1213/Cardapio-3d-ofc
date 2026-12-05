import { isInAppBrowser } from './android-ar.js';

/**
 * Android: câmera NATIVA do celular pelo Google Scene Viewer (ARCore), modo ar_only.
 * O Scene Viewer detecta a mesa e deixa mover, girar e ajustar o hambúrguer no ambiente.
 * Se o Scene Viewer não existir no aparelho, o Chrome segue o browser_fallback_url, que
 * reabre o cardápio já com a câmera dentro do site (android-ar.js).
 */

/* global __PUBLIC_SITE_ORIGIN__ */
const PUBLIC_SITE_ORIGIN = typeof __PUBLIC_SITE_ORIGIN__ === 'string' ? __PUBLIC_SITE_ORIGIN__ : '';
export const FALLBACK_HASH_PREFIX = '#ar-camera=';

export function androidSceneViewerIntent({ glbUrl, title, fallbackUrl }) {
  const params = new URLSearchParams({ file: glbUrl, mode: 'ar_only', title, resizable: 'true' });
  return `intent://arvr.google.com/scene-viewer/1.0?${params}#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`;
}

/** Página de retorno quando o Scene Viewer não está disponível: abre a câmera dentro do site. */
export function cameraFallbackUrl(pageUrl, productId) {
  const url = new URL(pageUrl);
  url.hash = `${FALLBACK_HASH_PREFIX}${productId}`;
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


export function androidSceneViewerHref(product, glbPath, pageUrl = location.href) {
  const glbUrl = verifiedGlb.get(glbPath) || initialGlbUrl(glbPath, pageUrl);
  return androidSceneViewerIntent({ glbUrl, title: product.name, fallbackUrl: cameraFallbackUrl(pageUrl, product.id) });
}

/**
 * Toque em "Ver na minha mesa": Scene Viewer (câmera nativa). Em navegadores embutidos
 * (Instagram, WhatsApp), que não repassam intent://, abre a câmera dentro do site.
 */
export function launchAndroidAr({ product, glbPath, openInPageCamera, navigate = (href) => { location.href = href; }, userAgent = navigator.userAgent, pageUrl = location.href }) {
  if (isInAppBrowser(userAgent)) return openInPageCamera();
  navigate(androidSceneViewerHref(product, glbPath, pageUrl));
}
