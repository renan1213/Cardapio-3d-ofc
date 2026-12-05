/**
 * VLibras oficial (Governo Federal) — tradução automática para Libras.
 * Documentação: https://www.gov.br/governodigital/pt-br/acessibilidade-e-usuario/vlibras
 *
 * Integração do widget conforme o modelo oficial: o bloco <div vw> com o botão de acesso e
 * o contêiner do avatar, o script https://vlibras.gov.br/app/vlibras-plugin.js e a chamada
 * new window.VLibras.Widget('https://vlibras.gov.br/app').
 *
 * - Carregado depois da página ficar ociosa, para não pesar no primeiro carregamento.
 * - À prova de duplicação: um único bloco, um único script e um único widget por página.
 * - O widget é do governo: se o serviço estiver fora do ar, o cardápio segue normal.
 */

export const VLIBRAS_APP_URL = 'https://vlibras.gov.br/app';
export const VLIBRAS_SCRIPT_URL = `${VLIBRAS_APP_URL}/vlibras-plugin.js`;
const STATE_KEY = '__brasaVLibras';

export const vlibrasMarkup = () => `
  <div vw class="enabled" data-vlibras-root>
    <div vw-access-button class="active"></div>
    <div vw-plugin-wrapper>
      <div class="vw-plugin-top-wrapper"></div>
    </div>
  </div>`;

function whenIdle(win, fn) {
  const run = () => (typeof win.requestIdleCallback === 'function' ? win.requestIdleCallback(fn, { timeout: 4000 }) : win.setTimeout(fn, 1200));
  if (win.document.readyState === 'complete') run();
  else win.addEventListener('load', run, { once: true });
}

function loadScript(doc) {
  return new Promise((resolve, reject) => {
    const existing = doc.querySelector(`script[src="${VLIBRAS_SCRIPT_URL}"]`);
    if (existing && existing.dataset.loaded === 'true') return resolve();
    const script = existing || doc.createElement('script');
    script.addEventListener('load', () => { script.dataset.loaded = 'true'; resolve(); }, { once: true });
    script.addEventListener('error', () => { script.remove(); reject(new Error('Falha ao carregar o VLibras')); }, { once: true });
    if (!existing) {
      script.src = VLIBRAS_SCRIPT_URL;
      script.async = true;
      script.dataset.vlibras = 'true';
      doc.body.appendChild(script);
    }
  });
}

function createWidget(win) {
  const state = win[STATE_KEY];
  if (state.widget) return state.widget;
  const Widget = win.VLibras?.Widget;
  if (typeof Widget !== 'function') throw new Error('VLibras.Widget indisponível');
  try {
    state.widget = new Widget(VLIBRAS_APP_URL);
  } catch {
    state.widget = new Widget({ rootPath: VLIBRAS_APP_URL });
  }
  return state.widget;
}

/* ---- botão X para fechar o avatar ---- */

const CLOSE_ID = 'vlibrasClose';

function pluginPanel(doc) {
  return doc.querySelector('[vw] [vw-plugin-wrapper]');
}

/** O painel do avatar está aberto quando o contêiner do plugin aparece com tamanho de painel. */
export function isVLibrasOpen(win = window) {
  const panel = pluginPanel(win.document);
  if (!panel) return false;
  const style = win.getComputedStyle(panel);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = panel.getBoundingClientRect();
  return rect.width > 80 && rect.height > 80;
}

/** Fecha o avatar: usa o controle do próprio widget e, se ele continuar aberto, esconde o painel. */
export function closeVLibras(win = window) {
  const doc = win.document;
  const panel = pluginPanel(doc);
  if (!panel) return;
  const own = panel.querySelector('[class*="close" i], [aria-label*="echar" i], [title*="echar" i]');
  (own || doc.querySelector('[vw] [vw-access-button]'))?.click();
  win.setTimeout(() => {
    if (!isVLibrasOpen(win)) return;
    panel.classList.remove('active');
    panel.style.display = 'none';
    panel.dataset.forcedHidden = 'true';
  }, 450);
}

function installCloseButton(win) {
  const doc = win.document;
  if (doc.getElementById(CLOSE_ID)) return;
  const btn = doc.createElement('button');
  btn.id = CLOSE_ID;
  btn.type = 'button';
  btn.hidden = true;
  btn.setAttribute('aria-label', 'Fechar o VLibras');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Fechar</span>';
  btn.style.cssText = 'position:fixed;top:calc(0.75rem + env(safe-area-inset-top,0px));right:0.75rem;z-index:2147483600;display:inline-flex;align-items:center;gap:.375rem;min-height:2.75rem;min-width:2.75rem;padding:.5rem .875rem;border:2px solid #fff;border-radius:999px;background:#0a0908;color:#fff;font:700 .875rem/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.5)';
  doc.body.appendChild(btn);

  const sync = () => { btn.hidden = !isVLibrasOpen(win); };
  btn.addEventListener('click', () => { closeVLibras(win); win.setTimeout(sync, 600); });
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !btn.hidden && !doc.querySelector('.arcam, .overlay.is-open, .viewer.is-open')) { closeVLibras(win); win.setTimeout(sync, 600); }
  });
  // Reabrir pelo botão oficial: remove o "esconder" forçado.
  doc.addEventListener('click', (event) => {
    if (!event.target.closest?.('[vw-access-button]')) return;
    const panel = pluginPanel(doc);
    if (panel?.dataset.forcedHidden) { panel.style.removeProperty('display'); delete panel.dataset.forcedHidden; }
    win.setTimeout(sync, 300);
  }, true);

  const root = doc.querySelector('[vw]');
  if (root && typeof win.MutationObserver === 'function') {
    new win.MutationObserver(sync).observe(root, { attributes: true, childList: true, subtree: true });
  }
  win.addEventListener('resize', sync);
  sync();
}

/** Inicializa o VLibras uma única vez. Retorna uma Promise que resolve quando o widget existe. */
export function initVLibras({ win = window, immediate = false } = {}) {
  if (win[STATE_KEY]) return win[STATE_KEY].promise;
  const doc = win.document;
  const state = (win[STATE_KEY] = { widget: null, promise: null, retried: false });

  // Se a página já tem um bloco VLibras (outro script o inseriu), não cria um segundo.
  if (!doc.querySelector('[vw]')) doc.body.insertAdjacentHTML('beforeend', vlibrasMarkup());

  const boot = () => loadScript(doc).then(() => createWidget(win)).then((widget) => { installCloseButton(win); return widget; });
  state.promise = new Promise((resolve) => {
    const run = () => boot().then(resolve, (error) => {
      console.warn('[VLibras] indisponível no momento:', error.message);
      resolve(null); // o cardápio nunca espera pelo VLibras
      // Uma nova tentativa, uma única vez, quando a internet voltar.
      if (!state.retried) {
        state.retried = true;
        win.addEventListener('online', () => { boot().catch(() => {}); }, { once: true });
      }
    });
    if (immediate) run();
    else whenIdle(win, run);
  });
  return state.promise;
}
