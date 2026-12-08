export const $ = (sel, ctx = document) => ctx.querySelector(sel);
export const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

export const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const normalize = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Caminho do par WebP gerado por scripts/optimize-photos.mjs */
export const webpOf = (url = '') => String(url).replace(/\.(jpe?g|png)$/i, '.webp');

export function assetUrl(path) {
  if (!path?.startsWith('/') || path.startsWith('//')) return path;
  return `${import.meta.env?.BASE_URL ?? '/'}${path.slice(1)}`;
}

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = () =>
  /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android';

/** Movimento reduzido: preferência do sistema OU escolha no painel de acessibilidade. */
export const prefersReducedMotion = () =>
  document.documentElement.classList.contains('a11y-reduce-motion') ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mensagens para leitores de tela (região ARIA Live global). */
export function announce(message) {
  const region = document.getElementById('srAnnouncer');
  if (!region) return;
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Mantém o Tab dentro de um diálogo modal aberto. */
export function trapTab(event, scope) {
  const focusables = $$(FOCUSABLE, scope).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
