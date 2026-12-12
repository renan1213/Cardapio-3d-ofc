import './style.css';
import menu from './data/menu.json';
import { $, $$, esc, normalize, assetUrl, webpOf, trapTab, announce, isAndroid } from './lib/dom.js';
import { ICONS } from './lib/icons.js';
import { resolveFeatured } from './lib/featured.js';
import { favoritesHtml, initCarousel } from './lib/carousel.js';
import { a11yPanelHtml, initA11y } from './lib/a11y.js';
import { initArViewer, hasModel, modelConfig } from './lib/ar-viewer.js';
import { androidArButtonHtml, openAndroidAr } from './lib/android-8thwall.js';
import { openAndroidWebXr, preflightWebXr } from './lib/android-webxr.js';
import { androidModelPath, showAndroidPreview } from './lib/android-model.js';
import { initVLibras } from './lib/vlibras.js';
import { watchManagedMenu } from './lib/managed-menu.js';

const android = isAndroid();
if (android) void preflightWebXr();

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
  photo: assetUrl(item.photo),
  cutout: assetUrl(item.cutout),
  ...(item.model3d && { model3d: { ...item.model3d, glb: assetUrl(item.model3d.glb) } }),
  categoryLabel: categoryById.get(item.category)?.label || item.category,
  search: normalize([item.name, categoryById.get(item.category)?.label, item.description, ...(item.ingredients || [])].join(' ')),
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

const mark = `<img class="brand__mark" alt="" width="56" height="56" src="${esc(assetUrl('/favicon.svg'))}">`;

function hasTableButton(item) {
  return item.category === 'burgers' || item.category === 'sides';
}

function tableButton(item, label = 'Ver na mesa') {
  if (!hasTableButton(item)) return '';
  const ready = hasModel(item);
  const action = !ready ? 'data-table-pending' : android ? 'data-android-ar' : 'data-open-ar';
  return `<button class="table-button" type="button" ${action}="${esc(item.id)}">
    ${ICONS.cube} ${esc(label)}<span class="sr-only"> — ${esc(item.name)}${ready ? ' em 3D' : ', 3D ainda indisponível'}</span>
  </button>`;
}

const brandLettering = [brand.name, brand.suffix]
  .filter(Boolean)
  .map((word) => esc(word[0] + word.slice(1).toLocaleLowerCase('pt-BR')))
  .join(' ');

const app = $('#app');

app.innerHTML = `
  <a class="skip" href="#cardapio">Pular para o cardápio</a>

  <header class="topbar" id="topbar">
    <div class="topbar__inner">
      <a class="brand" href="#topo" aria-label="${esc(brand.name)} ${esc(brand.suffix)} — início">
        ${mark}
        <span class="brand__word" aria-hidden="true">${brandLettering}</span>
      </a>
      <nav class="topnav" id="nav" aria-label="Seções">
        ${featured.items.length ? '<a href="#favoritos">Destaques</a>' : ''}
        <a href="#cardapio">Cardápio</a>
        <a href="#informacoes">Informações</a>
      </nav>
      <div class="topbar__actions">
        <button class="circle" id="shareMenu" type="button" aria-label="Compartilhar cardápio" title="Compartilhar cardápio">${ICONS.share}</button>
        <button class="circle" id="a11yTrigger" type="button" aria-label="Acessibilidade" title="Acessibilidade" aria-haspopup="dialog" aria-expanded="false" aria-controls="a11yPanel">
          ${ICONS.a11y}
        </button>
        <button class="circle nav-toggle" id="navToggle" aria-label="Menu de navegação" aria-expanded="false" aria-controls="nav" type="button">${ICONS.menu}</button>
      </div>
    </div>
  </header>

  <main id="topo">
    <h1 class="sr-only">Cardápio ${esc(brand.name)} ${esc(brand.suffix)}</h1>
    <div id="favoritesMount">${favoritesHtml(featured.items, {
      money, tableButton,
      warnings: featured.warnings,
      dev: import.meta.env.DEV,
    })}</div>

    <section class="menu-section" id="cardapio" aria-label="Cardápio" tabindex="-1">
      <div class="toolbar" id="toolbar">
        <div class="toolbar__inner wrap">
          <div class="pills" id="pills" role="group" aria-label="Filtrar por categoria"></div>
          <div class="search" role="search">
            <span class="search__icon" aria-hidden="true">${ICONS.search}</span>
            <label class="sr-only" for="searchInput">Buscar no cardápio</label>
            <input id="searchInput" type="search" inputmode="search" autocomplete="off" placeholder="Buscar no cardápio" aria-describedby="resultsLine">
            <button class="search__clear" id="searchClear" type="button" aria-label="Limpar busca" hidden>${ICONS.close}</button>
          </div>
        </div>
      </div>

      <p class="sr-only" id="resultsLine" role="status" aria-live="polite"></p>

      <div class="menu wrap">
        <div id="menuBody"></div>
      </div>
    </section>

  </main>

  <footer class="footer" id="informacoes">
    <div class="footer__grid">
      <div class="footer__brand">
        ${mark}
        <div>
          <p class="footer__name">${brandLettering}</p>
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
  return [{ id: 'all', label: 'Todos' }, ...menu.categories].map(({ id, label }) =>
    `<button class="pill" type="button" data-filter="${esc(id)}" aria-pressed="${state.filter === id}">
      ${ICONS[id] || ICONS.all} ${esc(label)}
    </button>`
  ).join('');
}

function cardHtml(item, index) {
  return `
    <article class="card" data-category="${esc(item.category)}" data-id="${esc(item.id)}" aria-labelledby="card-${esc(item.id)}">
      <div class="card__media${item.cutout ? ' card__media--cutout' : ''}">
        <picture>
          <source type="image/webp" srcset="${esc(item.cutout || webpOf(item.photo))}">
          <img src="${esc(item.photo)}" alt="${esc(item.alt)}" loading="${index < 3 ? 'eager' : 'lazy'}" decoding="async" width="960" height="720">
        </picture>
      </div>
      <div class="card__body">
        <div class="card__top">
          <h3 class="card__name" id="card-${esc(item.id)}">
            <button type="button" data-details="${esc(item.id)}"><span class="sr-only">Ver detalhes de </span>${esc(item.name)}</button>
          </h3>
          <span class="card__leader" aria-hidden="true"></span>
          <p class="card__price"><span class="sr-only">Preço </span>${esc(money(item.price))}</p>
        </div>
        <p class="card__desc">${esc(item.description)}</p>
      </div>
      ${item.badge || hasTableButton(item) ? `<div class="card__notes">
        ${item.badge ? `<span class="card__badge">${ICONS.flame} ${esc(item.badge)}</span>` : ''}
        ${tableButton(item, 'Ver na minha mesa')}
      </div>` : ''}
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
          <h2 class="category__title" id="catTitle-${esc(g.id)}">${esc(g.label || '')}</h2>
          <span class="category__rule" aria-hidden="true"></span>
          <span class="category__count">${g.list.length} ${g.list.length === 1 ? 'item' : 'itens'}</span>
        </div>
        <div class="grid">${g.list.map(cardHtml).join('')}</div>
      </section>`
    )
    .join('');
}

/* -------------------------------------------------------------------------- */
/*  Ficha do produto                                                          */
/* -------------------------------------------------------------------------- */

const modal = $('#modal');
const modalSheet = $('.sheet', modal);
const modalContent = $('#modalContent');

function detailsHtml(item) {
  const with3d = hasTableButton(item) && hasModel(item);
  const cfg = with3d ? modelConfig(item) : null;
  const { cutout } = item;
  return `
    <div class="sheet__media" id="sheetMedia" data-mode="photo">
      <picture class="sheet__photo${cutout ? ' sheet__photo--cutout' : ''}">
        <source type="image/webp" srcset="${esc(cutout || webpOf(item.photo))}">
        <img src="${esc(item.photo)}" alt="${esc(item.alt)}" width="1200" height="896" decoding="async">
      </picture>
    </div>
    <div class="sheet__content">
      <p class="sheet__cat">${esc(item.categoryLabel)}</p>
      <div class="sheet__heading">
        <h2 class="sheet__title" id="modalTitle">${esc(item.name)}</h2>
        <p class="sheet__price"><span class="sr-only">Preço </span>${esc(money(item.price))}</p>
      </div>
      <p class="sheet__desc">${esc(item.description)}</p>
      <h3 class="sheet__label">Ingredientes</h3>
      <ul class="sheet__ingredients">
        ${(item.ingredients || []).map((ing) => `<li>${esc(ing)}</li>`).join('')}
      </ul>
      ${with3d
        ? `<div class="sheet__ar">
            ${android
              ? `${androidArButtonHtml(item)}
            <p class="sheet__ar-note">Aponte a câmera para a mesa e arraste o prato com um dedo.</p>`
              : `<button class="btn btn--primary btn--block" type="button" data-open-ar="${esc(item.id)}" aria-describedby="sheetArNote-${esc(item.id)}">${ICONS.ar} Ver na minha mesa</button>
            <p class="sheet__ar-note" id="sheetArNote-${esc(item.id)}">Use o Chrome no Android ou o Safari no iPhone.</p>
            ${new URLSearchParams(location.search).has('ar-indisponivel') ? `<p class="sheet__ar-note" role="status">Não foi possível abrir a realidade aumentada. Abra o site publicado diretamente no Chrome e verifique se o Google Play Services para RA está instalado e atualizado. A câmera em realidade aumentada depende de um aparelho compatível com ARCore.</p>` : ''}`}
            ${cfg.note ? `<p class="sheet__ar-note sheet__ar-note--demo">${esc(cfg.note)}</p>` : ''}
          </div>`
        : hasTableButton(item) ? `<div class="sheet__ar">
            <button class="btn btn--primary btn--block" type="button" data-table-pending="${esc(item.id)}">
              ${ICONS.ar} Ver na minha mesa<span class="sr-only"> — 3D ainda indisponível</span>
            </button>
          </div>` : ''}
      ${item.photoSource === 'ai-demo'
        ? `<p class="sheet__note">${ICONS.info}<span>Imagem ilustrativa gerada por IA.</span></p>`
        : ''}
      <button class="btn btn--ghost btn--block" type="button" data-close>Voltar ao cardápio</button>
    </div>`;
}

function openDetails(id, trigger) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  state.lastFocus = trigger || document.activeElement;
  modalContent.innerHTML = detailsHtml(item);
  modalSheet.scrollTop = 0;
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
  if (android) modalContent.querySelector('model-viewer')?.remove();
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
  pill.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  showMenuStart();
});

function showMenuStart() {
  const menuTop = $('#cardapio').getBoundingClientRect().top;
  if (Math.abs(menuTop - $('#topbar').offsetHeight) > 2) {
    $('#cardapio').scrollIntoView({ block: 'start' });
  }
}

const searchInput = $('#searchInput');
const searchClear = $('#searchClear');
let searchTimer;

const resetSearch = () => {
  clearTimeout(searchTimer);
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
    showMenuStart();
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

// O Quick Look usa o GLB via model-viewer. Sirva o decodificador Draco na mesma origem.
window.ModelViewerElement ??= {};
window.ModelViewerElement.dracoDecoderLocation = assetUrl('/external/draco/');
const arViewer = initArViewer();

document.addEventListener('click', (event) => {
  const details = event.target.closest('[data-details]');
  if (details) return openDetails(details.dataset.details, details);

  const pending = event.target.closest('[data-table-pending]');
  if (pending) {
    const product = items.find((entry) => entry.id === pending.dataset.tablePending);
    if (product) toast(`A visualização 3D de ${product.name} ainda não está disponível.`);
    return;
  }

  const androidButton = android ? event.target.closest('[data-android-ar]') : null;
  if (androidButton) {
    const product = items.find((entry) => entry.id === androidButton.dataset.androidAr);
    if (!hasModel(product)) return;
    const options = { product, glbUrl: androidModelPath(product), trigger: androidButton };
    const preview = (message) => {
      if (!state.modalOpen || state.detailsItem !== product) openDetails(product.id, androidButton);
      modalSheet.scrollTop = 0;
      void showAndroidPreview(product, modalContent, message);
    };
    openAndroidWebXr({
      ...options,
      onUnavailable(info) {
        // Respeita uma recusa de permissão. Não tenta abrir a câmera de novo.
        if (info.code === 'permission') return preview('Para usar a câmera, libere a permissão do site no navegador.');
        if (info.code === 'insecure' || info.code === 'glb') return preview(info.text);
        openAndroidAr({ ...options, onUnavailable: preview });
      },
    });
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
    searchInput.focus();
    announce('Filtros limpos');
  }
});

modal.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]') || event.target === modal) closeDetails();
});

document.addEventListener('keydown', (event) => {
  if (!state.modalOpen || document.querySelector('dialog.android-ar[open], .arcam--xr')) return;
  if (event.key === 'Escape') closeDetails();
  else if (event.key === 'Tab') trapTab(event, modal);
});

const topbar = $('#topbar');
const navButton = $('#navToggle');
const links = $$('.topnav a');
function setNav(open) {
  navButton.setAttribute('aria-expanded', String(open));
  navButton.innerHTML = open ? ICONS.close : ICONS.menu;
  topbar.classList.toggle('nav-open', open);
}

navButton.addEventListener('click', () => {
  const open = !topbar.classList.contains('nav-open');
  setNav(open);
  if (open) links[0].focus({ preventScroll: true });
});
document.addEventListener('click', (event) => {
  if (topbar.classList.contains('nav-open') && !event.composedPath().includes(navButton)) setNav(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && topbar.classList.contains('nav-open')) {
    setNav(false);
    navButton.focus();
  }
});
topbar.addEventListener('focusout', (event) => {
  if (!topbar.contains(event.relatedTarget) && topbar.classList.contains('nav-open')) setNav(false);
});

function updateNav() {
  const atEnd = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight - 1;
  const current = atEnd ? '#informacoes' :
    $('#cardapio').getBoundingClientRect().top <= topbar.offsetHeight + 10 ? '#cardapio' : links[0].hash;
  if (links.some((link) => link.hash === current && link.hasAttribute('aria-current'))) return;
  for (const link of links) {
    if (link.hash === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', updateNav, { passive: true });
window.addEventListener('resize', updateNav);

$('#shareMenu').addEventListener('click', async () => {
  const url = new URL(location.href);
  url.hash = '';
  url.searchParams.delete('ar-indisponivel');
  try {
    if (navigator.share) return await navigator.share({ title: document.title, url: url.href });
    await navigator.clipboard.writeText(url.href);
    toast('Link do cardápio copiado');
  } catch (error) {
    if (error.name !== 'AbortError') window.prompt('Copie o link do cardápio', url.href);
  }
});

// Recompõe o foco no cardápio quando o link "Pular para o cardápio" é usado.
$('.skip')?.addEventListener('click', () => requestAnimationFrame(() => $('#cardapio')?.focus()));

/* -------------------------------------------------------------------------- */
/*  Start                                                                     */
/* -------------------------------------------------------------------------- */

initA11y();
initVLibras();
watchManagedMenu();
initCarousel($('#favoritesMount'), featured.items);
renderMenu();
updateNav();

// Link direto para a ficha: #produto=x-bacon
let deepLink = null;
try {
  deepLink = decodeURIComponent(location.hash).match(/^#produto=([\w-]+)$/);
} catch { /* hash malformado não pode derrubar o cardápio */ }
if (deepLink && items.some((entry) => entry.id === deepLink[1])) {
  $(`#card-${deepLink[1]}`)?.closest('.card')?.scrollIntoView({ block: 'center' });
  openDetails(deepLink[1], $(`.card [data-details="${deepLink[1]}"]`));
}

export { toast };
