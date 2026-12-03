import './style.css';
import menu from './data/menu.json';
import garrafa from './data/garrafa.json';
import { $, $$, esc, normalize, webpOf, trapTab, announce } from './lib/dom.js';
import { ICONS } from './lib/icons.js';
import { resolveFeatured } from './lib/featured.js';
import { favoritesHtml, initCarousel } from './lib/carousel.js';
import { a11yPanelHtml, initA11y } from './lib/a11y.js';
import { initArViewer, ensureModelViewer, createModelViewer, whenLoaded, hasModel, modelConfig } from './lib/ar-viewer.js';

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
          <li><a href="#garrafa">Garrafa em RA</a></li>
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

        <figure class="hero__visual">
          <picture>
            <source type="image/webp" srcset="/media/hero/hero-burger.webp">
            <img
              class="hero__img"
              src="/media/hero/hero-burger.jpg"
              alt="Hambúrguer artesanal com blend bovino grelhado, cheddar derretido escorrendo, bacon crocante e cebola caramelizada no pão brioche, sobre tábua de madeira escura"
              width="1200" height="1200"
              fetchpriority="high"
              decoding="async"
            >
          </picture>
          <figcaption class="hero__caption">Foto ilustrativa</figcaption>
        </figure>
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

    <section class="bottle" id="garrafa" aria-labelledby="bottleTitle">
      <div class="bottle__inner">
        <figure class="bottle__media">
          <picture>
            <source type="image/webp" srcset="${esc(garrafa.photoWebp)}">
            <img src="${esc(garrafa.photo)}" alt="${esc(garrafa.photoAlt)}" width="380" height="900" loading="lazy" decoding="async">
          </picture>
          <figcaption>Fotografia original do produto</figcaption>
        </figure>
        <div class="bottle__copy">
          <p class="eyebrow">${esc(garrafa.eyebrow)}</p>
          <h2 class="bottle__title" id="bottleTitle">${esc(garrafa.name)}</h2>
          <p class="bottle__desc">${esc(garrafa.description)}</p>
          <ul class="bottle__details">
            ${garrafa.details.map((d) => `<li>${ICONS.check}<span>${esc(d)}</span></li>`).join('')}
          </ul>
          <button class="btn btn--primary btn--lg" type="button" data-open-ar aria-describedby="bottleArNote">
            ${ICONS.ar} Ver na minha mesa
          </button>
          <p class="bottle__note" id="bottleArNote">
            Abre a câmera do celular e coloca a garrafa em tamanho aproximado real sobre a sua mesa. Funciona em Android com ARCore (Chrome) e em iPhone/iPad pelo Safari. Em aparelhos sem realidade aumentada, a garrafa aparece em 3D para você girar e aproximar.
          </p>
        </div>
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
        ${hasModel(item) ? `<span class="card__3d">${ICONS.cube}<span>3D · RA</span></span>` : ''}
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
        <button class="btn btn--outline btn--block card__cta" type="button" data-details="${esc(item.id)}">
          Ver detalhes<span class="sr-only"> do ${esc(item.name)}</span>
        </button>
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
      ${with3d
        ? `<div class="sheet__model" id="sheetModel" hidden>
            <div class="sheet__loader" id="sheetLoader" role="status">
              <span class="spin" aria-hidden="true"></span>
              <p>Carregando o modelo 3D ${esc(cfg.of)}…</p>
            </div>
          </div>
          <div class="sheet__switch" role="group" aria-label="Como ver o produto">
            <button type="button" data-media-mode="photo" aria-pressed="true">Foto</button>
            <button type="button" data-media-mode="3d" aria-pressed="false">${ICONS.cube}<span>3D</span></button>
          </div>`
        : ''}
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
            <button class="btn btn--primary btn--block" type="button" data-open-ar="${esc(item.id)}" aria-describedby="sheetArNote-${esc(item.id)}">
              ${ICONS.ar} Ver na minha mesa
            </button>
            <p class="sheet__ar-note" id="sheetArNote-${esc(item.id)}">Abre a câmera e apoia o ${esc(item.name)} em tamanho real na sua mesa (Android com ARCore no Chrome, iPhone/iPad no Safari). Sem RA, ele abre em 3D para girar e aproximar.</p>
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

/**
 * 3D embutido na ficha: o model-viewer e o GLB só são baixados quando o
 * cliente toca em "3D". Se algo falhar, a foto volta a ser exibida.
 */
let sheetModelToken = 0;
let stopSheetModelWait = null;

function setMediaMode(mode) {
  const media = $('#sheetMedia');
  if (!media) return;
  media.dataset.mode = mode;
  $$('[data-media-mode]', media).forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.mediaMode === mode)));
  $('.sheet__photo', media).hidden = mode !== 'photo';
  const stage = $('#sheetModel');
  if (stage) stage.hidden = mode !== '3d';
}

async function showSheetModel(item) {
  const stage = $('#sheetModel');
  if (!stage) return;
  setMediaMode('3d');
  if ($('model-viewer', stage)) return;

  const token = ++sheetModelToken;
  const fail = (message) => {
    if (token !== sheetModelToken) return;
    stopSheetModelWait?.();
    $('model-viewer', stage)?.remove();
    setMediaMode('photo');
    toast(message);
    announce(message);
  };

  try {
    await ensureModelViewer();
  } catch {
    fail('Não foi possível carregar o visualizador 3D. Mostrando a foto.');
    return;
  }
  if (token !== sheetModelToken || !state.modalOpen) return;

  const mv = createModelViewer(item);
  stopSheetModelWait = whenLoaded(mv, () => {
    if (token !== sheetModelToken) return;
    $('#sheetLoader')?.remove();
    announce(`Modelo 3D ${modelConfig(item).of} carregado. Arraste para girar e use pinça ou rolagem para aproximar.`);
  });
  mv.addEventListener('error', () => fail('Não foi possível carregar o modelo 3D. Mostrando a foto.'), { once: true });
  stage.appendChild(mv);
}

function openDetails(id, trigger) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  state.lastFocus = trigger || document.activeElement;
  sheetModelToken++;
  stopSheetModelWait?.();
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
  sheetModelToken++;
  stopSheetModelWait?.();
  // Libera a GPU/memória do 3D embutido assim que a ficha fecha.
  $('model-viewer', modalContent)?.remove();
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

  const arBtn = event.target.closest('[data-open-ar]');
  if (arBtn) {
    const id = arBtn.dataset.openAr;
    const product = !id || id === garrafa.id ? garrafa : items.find((entry) => entry.id === id);
    return arViewer.open(product, arBtn);
  }

  const modeBtn = event.target.closest('[data-media-mode]');
  if (modeBtn && state.detailsItem) {
    if (modeBtn.dataset.mediaMode === '3d') showSheetModel(state.detailsItem);
    else setMediaMode('photo');
    return;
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
initCarousel($('#favoritesMount'), featured.items);
renderMenu();

// Link direto para a ficha (QR Code e retorno do Scene Viewer): #produto=x-bacon
const deepLink = decodeURIComponent(location.hash).match(/^#produto=([\w-]+)$/);
if (deepLink && items.some((entry) => entry.id === deepLink[1])) {
  $(`#card-${deepLink[1]}`)?.closest('.card')?.scrollIntoView({ block: 'center' });
  openDetails(deepLink[1], $(`[data-details="${deepLink[1]}"]`));
}

export { toast };
