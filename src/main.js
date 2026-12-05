import './style.css';
import menu from './data/menu.json';
import { $, $$, esc, normalize, webpOf, trapTab, announce, isAndroid } from './lib/dom.js';
import { ICONS } from './lib/icons.js';
import { resolveFeatured } from './lib/featured.js';
import { favoritesHtml, initCarousel } from './lib/carousel.js';
import { a11yPanelHtml, initA11y } from './lib/a11y.js';
import { initArViewer, hasModel, modelConfig, sceneViewerIntent } from './lib/ar-viewer.js';
import {
  androidArLinkHtml, androidSceneViewerHref, verifyAndroidGlbs, isInAppBrowser,
  AR_UNAVAILABLE_PARAM, AR_UNAVAILABLE_MESSAGE, ARCORE_STORE_URL, IN_APP_MESSAGE,
} from './lib/android-scene-viewer.js';
import { initVLibras } from './lib/vlibras.js';

const android = isAndroid();
const androidArLink = (item) => androidArLinkHtml(item, modelConfig(item).glb);
// Retorno do Scene Viewer quando o aparelho não consegue abrir a RA (só Android).
const androidArFailed = android && new URLSearchParams(location.search).has(AR_UNAVAILABLE_PARAM);

/* -------------------------------------------------------------------------- */
/*  Dados                                                                     */
/* -------------------------------------------------------------------------- */

const priceFormatter = new Intl.NumberFormat(menu.locale || 'pt-BR', {
  style: 'currency',
  currency: menu.currency || 'BRL',
});
const money = (value) => priceFormatter.format(Number(value) || 0);

const categoryById = new Map(menu.categories.map((c) => [c.id, c]));
const items = menu.items.map((item) => ({
  ...item,
  categoryLabel: categoryById.get(item.category)?.label || item.category,
  search: normalize([item.name, item.description, ...(item.ingredients || [])].join(' ')),
}));

const featured = resolveFeatured(items);
const brand = menu.brand;

const state = {
  filter: 'all',
  query: '',
  lastFocus: null,
  modalOpen: false,
  detailsItem: null,
};

/* -------------------------------------------------------------------------- */
/*  Shell                                                                     */
/* -------------------------------------------------------------------------- */

const app = $('#app');

app.innerHTML = `
  <a class="skip" href="#cardapio">Pular para o cardápio</a>

  <header class="topbar" id="topbar">
    <div class="topbar__inner">
      <a class="brand" href="#topo" aria-label="${esc(brand.name)} ${esc(brand.suffix)} — início">
        <span class="brand__mark" aria-hidden="true">${ICONS.burger}</span>
        <span class="brand__text" aria-hidden="true">
          <span class="brand__name">${esc(brand.name)}</span>
          <span class="brand__suffix">${esc(brand.suffix)}</span>
        </span>
      </a>
      <nav class="topnav" aria-label="Seções">
        <ul>
          ${featured.items.length ? '<li><a href="#favoritos">Favoritos</a></li>' : ''}
          <li><a href="#cardapio">Cardápio</a></li>
        </ul>
      </nav>
      <button class="a11y-trigger" id="a11yTrigger" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="a11yPanel">
        ${ICONS.a11y}<span class="a11y-trigger__label">Acessibilidade</span>
      </button>
    </div>
  </header>

  <main id="topo">
    <section class="hero" aria-labelledby="heroTitle">
      <div class="hero__grid">
        <div class="hero__copy">
          <p class="eyebrow">${esc(brand.tagline)}</p>
          <h1 class="hero__title" id="heroTitle">
            <span class="hero__brand">${esc(brand.name)} <span class="hero__suffix">${esc(brand.suffix)}</span></span>
            <span class="hero__claim">${esc(brand.headline)}</span>
          </h1>
          <p class="hero__lead">${esc(brand.subheadline)}</p>
          <div class="hero__actions">
            <a class="btn btn--primary btn--lg" href="#cardapio">Ver o cardápio ${ICONS.arrowDown}</a>
          </div>
          <dl class="hero__facts">
            <div>
              <dt>${ICONS.pin}<span>Endereço</span></dt>
              <dd>${esc(brand.address)}</dd>
            </div>
            <div>
              <dt>${ICONS.clock}<span>Horário</span></dt>
              <dd>${esc(brand.hours)}</dd>
            </div>
            <div>
              <dt>${ICONS.phone}<span>Telefone</span></dt>
              <dd><a href="tel:${esc(String(brand.phone).replace(/\D/g, ''))}">${esc(brand.phone)}</a></dd>
            </div>
          </dl>
        </div>

      </div>
    </section>

    <div id="favoritesMount">${favoritesHtml(featured.items, {
      money,
      warnings: featured.warnings,
      dev: import.meta.env.DEV,
    })}</div>

    <section class="menu-section" aria-labelledby="menuTitle">
      <div class="menu-section__head">
        <p class="eyebrow">Cardápio completo</p>
        <h2 class="menu-section__title" id="menuTitle">Escolha o seu</h2>
      </div>

      <div class="toolbar" id="toolbar">
        <div class="toolbar__inner">
          <div class="search" role="search">
            <span class="search__icon" aria-hidden="true">${ICONS.search}</span>
            <label class="sr-only" for="searchInput">Buscar no cardápio</label>
            <input id="searchInput" type="search" inputmode="search" autocomplete="off" placeholder="Buscar hambúrguer, ingrediente ou bebida" aria-describedby="resultsLine">
            <button class="search__clear" id="searchClear" type="button" aria-label="Limpar busca" hidden>${ICONS.close}</button>
          </div>
          <div class="pills" id="pills" role="group" aria-label="Filtrar por categoria"></div>
        </div>
      </div>

      <p class="results-line" id="resultsLine" role="status" aria-live="polite"></p>

      <div class="menu wrap" id="cardapio" tabindex="-1">
        <div id="menuBody"></div>
      </div>
    </section>

  </main>

  <footer class="footer">
    <div class="footer__grid">
      <div class="footer__brand">
        <span class="brand__mark" aria-hidden="true">${ICONS.burger}</span>
        <div>
          <p class="footer__name">${esc(brand.name)} ${esc(brand.suffix)}</p>
          <p class="footer__tag">${esc(brand.tagline)}</p>
        </div>
      </div>
      <div class="footer__cols">
        <div class="footer__col">
          <h2>Endereço</h2>
          <p>${esc(brand.address)}</p>
        </div>
        <div class="footer__col">
          <h2>Horário</h2>
          <p>${esc(brand.hours)}</p>
        </div>
        <div class="footer__col">
          <h2>Contato</h2>
          <a href="https://instagram.com/${esc(String(brand.instagram).replace('@', ''))}" target="_blank" rel="noopener noreferrer">${esc(brand.instagram)}<span class="sr-only"> (abre em nova aba)</span></a>
          <a href="tel:${esc(String(brand.phone).replace(/\D/g, ''))}">${esc(brand.phone)}</a>
        </div>
      </div>
    </div>
    <div class="footer__legal">
      <p>${esc(brand.notice)}</p>
      <p>${esc(brand.photoNotice)}</p>
    </div>
  </footer>

  <div class="overlay" id="modal" aria-hidden="true" inert>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">
      <button class="sheet__close" type="button" data-close aria-label="Fechar detalhes">${ICONS.close}</button>
      <div id="modalContent"></div>
    </div>
  </div>

  <div class="viewer" id="viewer" role="dialog" aria-modal="true" aria-labelledby="viewerTitle" aria-hidden="true" inert></div>

  <div class="a11y-backdrop" id="a11yBackdrop" hidden></div>
  ${a11yPanelHtml()}

  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <div class="sr-only" id="srAnnouncer" aria-live="polite" aria-atomic="true"></div>
`;

/* -------------------------------------------------------------------------- */
/*  Cardápio                                                                  */
/* -------------------------------------------------------------------------- */

const pillsEl = $('#pills');
const menuBody = $('#menuBody');
const resultsLine = $('#resultsLine');

function pillsHtml() {
  const pill = (id, label, count) =>
    `<button class="pill" type="button" data-filter="${esc(id)}" aria-pressed="${state.filter === id}">
      ${esc(label)} <span class="pill__count" aria-label="${count} itens">${count}</span>
    </button>`;
  return (
    pill('all', 'Todos', items.length) +
    menu.categories.map((cat) => pill(cat.id, cat.label, items.filter((i) => i.category === cat.id).length)).join('')
  );
}

function cardHtml(item, index) {
  const ingredients = item.ingredients || [];
  const shown = ingredients.slice(0, 4);
  const rest = ingredients.length - shown.length;

  return `
    <article class="card" data-id="${esc(item.id)}" aria-labelledby="card-${esc(item.id)}">
      <div class="card__media">
        <picture>
          <source type="image/webp" srcset="${esc(webpOf(item.photo))}">
          <img src="${esc(item.photo)}" alt="${esc(item.alt)}" loading="${index < 3 ? 'eager' : 'lazy'}" decoding="async" width="960" height="720">
        </picture>
        ${item.badge ? `<span class="card__badge">${esc(item.badge)}</span>` : ''}
        ${hasModel(item) ? `<span class="card__3d">${ICONS.ar}<span>Ver na mesa</span></span>` : ''}
      </div>
      <div class="card__body">
        <div class="card__top">
          <h3 class="card__name" id="card-${esc(item.id)}">${esc(item.name)}</h3>
          <p class="card__price"><span class="sr-only">Preço: </span>${esc(money(item.price))}</p>
        </div>
        <p class="card__desc">${esc(item.description)}</p>
        ${ingredients.length > 1
          ? `<ul class="card__ingredients" aria-label="Ingredientes principais">
              ${shown.map((ing) => `<li>${esc(ing)}</li>`).join('')}
              ${rest > 0 ? `<li class="card__more">+${rest}<span class="sr-only"> ingredientes</span></li>` : ''}
            </ul>`
          : ''}
        ${android && hasModel(item)
          ? `<div class="card__actions">
              ${androidArLink(item)}
              <button class="btn btn--outline btn--block" type="button" data-details="${esc(item.id)}">
                Ver detalhes<span class="sr-only"> do ${esc(item.name)}</span>
              </button>
            </div>`
          : `<button class="btn btn--outline btn--block card__cta" type="button" data-details="${esc(item.id)}">
          Ver detalhes<span class="sr-only"> do ${esc(item.name)}</span>
        </button>`}
      </div>
    </article>`;
}

function filteredItems() {
  const q = normalize(state.query);
  return items.filter((item) => {
    const categoryOk = state.filter === 'all' || item.category === state.filter;
    return categoryOk && (!q || item.search.includes(q));
  });
}

function renderMenu() {
  const list = filteredItems();
  const q = state.query.trim();

  if (q) {
    resultsLine.textContent = list.length
      ? `${list.length} ${list.length === 1 ? 'item encontrado' : 'itens encontrados'} para “${q}”`
      : `Nenhum item encontrado para “${q}”`;
  } else if (state.filter === 'all') {
    resultsLine.textContent = `${items.length} itens no cardápio`;
  } else {
    const cat = categoryById.get(state.filter);
    resultsLine.textContent = `${list.length} ${list.length === 1 ? 'item' : 'itens'} em ${cat?.label || ''}`;
  }

  if (!list.length) {
    menuBody.innerHTML = `
      <div class="empty">
        ${ICONS.search}
        <p class="empty__title">Nada por aqui</p>
        <p>Tente outro nome ou ingrediente. Ex.: bacon, cheddar, batata.</p>
        <button class="btn btn--outline btn--sm" type="button" data-reset>Limpar filtros</button>
      </div>`;
    return;
  }

  const groups =
    q || state.filter !== 'all'
      ? [{ id: 'results', label: q ? 'Resultados da busca' : categoryById.get(state.filter)?.label, note: q ? '' : categoryById.get(state.filter)?.note, list }]
      : menu.categories.map((cat) => ({ ...cat, list: list.filter((i) => i.category === cat.id) }));

  menuBody.innerHTML = groups
    .filter((g) => g.list.length)
    .map(
      (g) => `<section class="category" id="cat-${esc(g.id)}" aria-labelledby="catTitle-${esc(g.id)}">
        <div class="category__head">
          <h3 class="category__title" id="catTitle-${esc(g.id)}">${esc(g.label || '')}</h3>
          ${g.note ? `<p class="category__note">${esc(g.note)}</p>` : ''}
        </div>
        <div class="grid">${g.list.map(cardHtml).join('')}</div>
      </section>`
    )
    .join('');

  markLoadedImages(menuBody);
}

function markLoadedImages(scope) {
  $$('.card__media img', scope).forEach((img) => {
    if (img.complete && img.naturalWidth > 0) img.classList.add('is-loaded');
    else img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
  });
}

/* -------------------------------------------------------------------------- */
/*  Ficha do produto                                                          */
/* -------------------------------------------------------------------------- */

const modal = $('#modal');
const modalSheet = $('.sheet', modal);
const modalContent = $('#modalContent');

function detailsHtml(item) {
  const with3d = hasModel(item);
  const cfg = with3d ? modelConfig(item) : null;
  return `
    <div class="sheet__media" id="sheetMedia" data-mode="photo">
      <picture class="sheet__photo">
        <source type="image/webp" srcset="${esc(webpOf(item.photo))}">
        <img src="${esc(item.photo)}" alt="${esc(item.alt)}" width="1200" height="896" decoding="async">
      </picture>
    </div>
    <div class="sheet__content">
      <p class="sheet__cat">${esc(item.categoryLabel)}</p>
      <h2 class="sheet__title" id="modalTitle">${esc(item.name)}</h2>
      <p class="sheet__desc">${esc(item.description)}</p>
      <h3 class="sheet__label">Ingredientes</h3>
      <ul class="sheet__ingredients">
        ${(item.ingredients || []).map((ing) => `<li>${esc(ing)}</li>`).join('')}
      </ul>
      ${with3d
        ? `<div class="sheet__ar">
            ${android
              ? `${androidArLink(item)}
            <p class="sheet__ar-note">Abre a realidade aumentada do Google, fora do cardápio: aponte a câmera para uma mesa bem iluminada e mova o celular devagar até o produto aparecer sobre ela. Precisa de um Android compatível com ARCore, com o Google Play Services para RA atualizado.</p>
            ${androidArFailed ? `<p class="sheet__ar-note" role="alert">${esc(AR_UNAVAILABLE_MESSAGE)}</p>
            <a class="btn btn--outline btn--block" href="${ARCORE_STORE_URL}" target="_blank" rel="noopener">Instalar ou atualizar na Play Store</a>` : ''}`
              : `<button class="btn btn--primary btn--block" type="button" data-open-ar="${esc(item.id)}" aria-describedby="sheetArNote-${esc(item.id)}">${ICONS.ar} Ver na minha mesa</button>
            <p class="sheet__ar-note" id="sheetArNote-${esc(item.id)}">Use um celular compatível, abra no Chrome (Android) ou Safari (iPhone) e aponte a câmera para uma mesa bem iluminada.</p>
            ${new URLSearchParams(location.search).has('ar-indisponivel') ? `<p class="sheet__ar-note" role="status">Não foi possível abrir a realidade aumentada. Abra o site publicado diretamente no Chrome e verifique se o Google Play Services para RA está instalado e atualizado. A câmera em realidade aumentada depende de um aparelho compatível com ARCore.</p>` : ''}`}
            ${cfg.note ? `<p class="sheet__ar-note sheet__ar-note--demo">${esc(cfg.note)}</p>` : ''}
          </div>`
        : ''}
      ${item.photoSource === 'ai-demo'
        ? `<p class="sheet__note">${ICONS.info}<span>Foto ilustrativa (imagem demonstrativa). O prato servido pode ter aparência diferente.</span></p>`
        : ''}
      <div class="sheet__footer">
        <p class="sheet__price"><span class="sr-only">Preço: </span>${esc(money(item.price))}</p>
        <button class="btn btn--ghost btn--sm" type="button" data-close>Fechar</button>
      </div>
    </div>`;
}

function openDetails(id, trigger) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  state.lastFocus = trigger || document.activeElement;
  modalContent.innerHTML = detailsHtml(item);
  state.detailsItem = item;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  modal.removeAttribute('inert');
  state.modalOpen = true;
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => modalSheet.focus({ preventScroll: true }));
}

function closeDetails() {
  if (!state.modalOpen) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  modal.setAttribute('inert', '');
  state.modalOpen = false;
  state.detailsItem = null;
  document.body.classList.remove('is-locked');
  if (state.lastFocus instanceof HTMLElement) state.lastFocus.focus({ preventScroll: true });
}

/* -------------------------------------------------------------------------- */
/*  Toast (mensagem visual + leitor de tela, sem som)                         */
/* -------------------------------------------------------------------------- */

const toastEl = $('#toast');
let toastTimer;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 5000);
}

/* -------------------------------------------------------------------------- */
/*  Eventos                                                                   */
/* -------------------------------------------------------------------------- */

pillsEl.innerHTML = pillsHtml();

pillsEl.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-filter]');
  if (!pill) return;
  state.filter = pill.dataset.filter;
  $$('.pill', pillsEl).forEach((el) => el.setAttribute('aria-pressed', String(el === pill)));
  renderMenu();
});

const searchInput = $('#searchInput');
const searchClear = $('#searchClear');
let searchTimer;

const resetSearch = () => {
  searchInput.value = '';
  state.query = '';
  searchClear.hidden = true;
  renderMenu();
};

searchInput.addEventListener('input', (event) => {
  const value = event.target.value;
  searchClear.hidden = value.length === 0;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = value;
    renderMenu();
  }, 160);
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && searchInput.value) resetSearch();
});

searchClear.addEventListener('click', () => {
  resetSearch();
  searchInput.focus();
});

const arViewer = initArViewer();

document.addEventListener('click', (event) => {
  const details = event.target.closest('[data-details]');
  if (details) return openDetails(details.dataset.details, details);

  // Android: o link intent:// abre o Scene Viewer sozinho; o JS só intervém em navegadores embutidos.
  const androidLink = android ? event.target.closest('[data-android-ar]') : null;
  if (androidLink) {
    if (isInAppBrowser()) {
      event.preventDefault();
      toast(IN_APP_MESSAGE);
    }
    return;
  }

  const arBtn = event.target.closest('[data-open-ar]');
  if (arBtn) {
    const product = items.find((entry) => entry.id === arBtn.dataset.openAr);
    return arViewer.open(product, arBtn);
  }

  const reset = event.target.closest('[data-reset]');
  if (reset) {
    state.filter = 'all';
    pillsEl.innerHTML = pillsHtml();
    resetSearch();
    announce('Filtros limpos');
  }
});

modal.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]') || event.target === modal) closeDetails();
});

document.addEventListener('keydown', (event) => {
  if (!state.modalOpen) return;
  if (event.key === 'Escape') closeDetails();
  else if (event.key === 'Tab') trapTab(event, modal);
});

const topbar = $('#topbar');
let scrollQueued = false;
window.addEventListener(
  'scroll',
  () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      topbar.classList.toggle('is-scrolled', window.scrollY > 6);
      scrollQueued = false;
    });
  },
  { passive: true }
);

// Recompõe o foco no cardápio quando o link "Pular para o cardápio" é usado.
$('.skip')?.addEventListener('click', () => requestAnimationFrame(() => $('#cardapio')?.focus()));

/* -------------------------------------------------------------------------- */
/*  Start                                                                     */
/* -------------------------------------------------------------------------- */

initA11y();
initVLibras();
initCarousel($('#favoritesMount'), featured.items);
renderMenu();

if (android) {
  // Links antigos (#ar-camera=...) não abrem mais nada.
  if (location.hash.startsWith('#ar-camera=')) history.replaceState(null, '', location.pathname + location.search);

  verifyAndroidGlbs(items.filter(hasModel).map((item) => modelConfig(item).glb), () => {
    $$('[data-android-ar]').forEach((link) => {
      const item = items.find((entry) => entry.id === link.dataset.androidAr);
      if (item) link.href = androidSceneViewerHref(item, modelConfig(item).glb);
    });
  });
}

// Link direto para a ficha (QR Code e retorno do Scene Viewer): #produto=x-bacon
let deepLink = null;
try {
  deepLink = decodeURIComponent(location.hash).match(/^#produto=([\w-]+)$/);
} catch { /* hash malformado não pode derrubar o cardápio */ }
if (deepLink && items.some((entry) => entry.id === deepLink[1])) {
  $(`#card-${deepLink[1]}`)?.closest('.card')?.scrollIntoView({ block: 'center' });
  openDetails(deepLink[1], $(`[data-details="${deepLink[1]}"]`));
}

if (androidArFailed) {
  if (!state.modalOpen) toast(AR_UNAVAILABLE_MESSAGE); // com a ficha aberta, o aviso já está nela
  // Limpa o parâmetro: uma nova tentativa que falhe volta a recarregar a página com o aviso.
  const url = new URL(location.href);
  url.searchParams.delete(AR_UNAVAILABLE_PARAM);
  history.replaceState(history.state, '', url);
}

export { toast };
