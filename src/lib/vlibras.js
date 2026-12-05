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

/** Inicializa o VLibras uma única vez. Retorna uma Promise que resolve quando o widget existe. */
export function initVLibras({ win = window, immediate = false } = {}) {
  if (win[STATE_KEY]) return win[STATE_KEY].promise;
  const doc = win.document;
  const state = (win[STATE_KEY] = { widget: null, promise: null, retried: false });

  // Se a página já tem um bloco VLibras (outro script o inseriu), não cria um segundo.
  if (!doc.querySelector('[vw]')) doc.body.insertAdjacentHTML('beforeend', vlibrasMarkup());

  const boot = () => loadScript(doc).then(() => createWidget(win));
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
