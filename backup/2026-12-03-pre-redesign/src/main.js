import './style.css';
import menu from './data/menu.json';

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const normalize = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Caminho do par WebP gerado por scripts/optimize-photos.mjs */
const webpOf = (url = '') => String(url).replace(/\.(jpe?g|png)$/i, '.webp');

const priceFormatter = new Intl.NumberFormat(menu.locale || 'pt-BR', {
  style: 'currency',
  currency: menu.currency || 'BRL',
});
const money = (value) => priceFormatter.format(Number(value) || 0);

const ICONS = {
  search:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>',
  close:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  cube:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 2.6l8.4 4.7v9.4L12 21.4 3.6 16.7V7.3L12 2.6z"/><path d="M12 21.4v-9.4M20.4 7.3L12 12 3.6 7.3"/></svg>',
  ar:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><path d="M12 8.2l3.6 2v3.6L12 15.8l-3.6-2v-3.6L12 8.2z"/></svg>',
  rotate:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1015.5-6.2"/><path d="M20 3v4h-4"/></svg>',
  reset:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 2.6-6.4"/><path d="M3 4v4h4"/></svg>',
  pin:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.3 7-11a7 7 0 10-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>',
  clock:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4V12l3 1.8"/></svg>',
  info:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.9"/></svg>',
  phone:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5h3l1.6 4-2 1.4a12 12 0 006.5 6.5l1.4-2 4 1.6v3a2 2 0 01-2.2 2A17.5 17.5 0 013 5.7 2 2 0 015 3.5z"/></svg>',
  burger:
    '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M4.5 14.2c0-5.2 5.2-9.2 11.5-9.2s11.5 4 11.5 9.2H4.5z"/><rect x="4" y="15.9" width="24" height="2.9" rx="1.45"/><rect x="5.2" y="20.6" width="21.6" height="2.4" rx="1.2"/><path d="M5 25.2h22c0 2.4-1.9 3.8-4.2 3.8H9.2C6.9 29 5 27.6 5 25.2z"/></svg>',
  play:
    '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.4 5.1c0-.9 1-1.5 1.8-1l8.2 5.7a1.2 1.2 0 010 2l-8.2 5.7c-.8.5-1.8-.1-1.8-1V5.1z"/></svg>',
  pause:
    '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.6" y="4.8" width="3.8" height="14.4" rx="1.3"/><rect x="13.6" y="4.8" width="3.8" height="14.4" rx="1.3"/></svg>',
  video:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="6.4" width="12.6" height="11.2" rx="2.6"/><path d="M15.4 10.5l4.4-2.5c.5-.3 1.2.1 1.2.7v6.6c0 .6-.7 1-1.2.7l-4.4-2.5z"/></svg>',
};

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);

/* -------------------------------------------------------------------------- */
/*  Estado + dados derivados                                                  */
/* -------------------------------------------------------------------------- */

const categoryById = new Map(menu.categories.map((c) => [c.id, c]));
const items = menu.items.map((item) => ({
  ...item,
  categoryLabel: categoryById.get(item.category)?.label || item.category,
  search: normalize(
    [item.name, item.description, item.categoryLabel, ...(item.ingredients || [])].join(' ')
  ),
  has3d: item.model3d?.status === 'ready' && Boolean(item.model3d?.glb),
  hasVideo: Boolean(item.video?.mp4),
}));

/** Item cujo vídeo aparece no hero (o primeiro com vídeo publicado). */
const heroItem = items.find((item) => item.hasVideo);
/** Item usado nos atalhos de 3D/AR do hero. */
const hero3d = items.find((item) => item.has3d);

const state = {
  filter: 'all',
  query: '',
  lastFocus: null,
  modalTrigger: null,
  viewerOpen: false,
  modalOpen: false,
  mvPromise: null,
  viewerToken: 0,
  viewerItemId: null,
  readyTimer: null,
};

/* -------------------------------------------------------------------------- */
/*  Shell                                                                     */
/* -------------------------------------------------------------------------- */

const brand = menu.brand;

const app = $('#app');

app.innerHTML = `
  <a class="skip" href="#cardapio">Pular para o cardápio</a>

  <header class="topbar" id="topbar">
    <div class="topbar__inner">
      <a class="brand" href="#topo" aria-label="${esc(brand.name)} ${esc(brand.suffix)} — início do cardápio">
        <span class="brand__mark" aria-hidden="true">${ICONS.burger}</span>
        <span class="brand__text">
          <span class="brand__name">${esc(brand.name)}</span>
          <span class="brand__suffix">${esc(brand.suffix)}</span>
        </span>
      </a>
      <div class="topbar__meta">
        <span>${ICONS.clock} ${esc(brand.hours)}</span>
        <span>${ICONS.pin} ${esc(brand.address)}</span>
      </div>
      <span class="topbar__badge" title="Realidade aumentada disponível em hambúrgueres com modelo 3D">
        ${ICONS.ar} 3D &amp; AR
      </span>
    </div>
  </header>

  <main id="topo">
    <section class="hero" aria-labelledby="heroTitle">
      <div class="hero__grid">
        <div class="hero__copy">
          <p class="eyebrow">${esc(brand.tagline)}</p>
          <h1 class="hero__title" id="heroTitle">
            <span>${esc(brand.name)}</span>
            <span class="hero__title-outline">${esc(brand.suffix)}</span>
          </h1>
          <p class="hero__lead">${esc(brand.headline)} ${esc(brand.subheadline)}</p>
          <div class="hero__actions">
            <a class="btn btn--primary" href="#cardapio">Ver o cardápio</a>
            ${heroItem
              ? `<button class="btn btn--outline" type="button" data-viewvideo="${esc(heroItem.id)}">
                   ${ICONS.play} Ver o vídeo do prato
                 </button>`
              : ''}
            ${hero3d
              ? `<button class="btn btn--ghost" type="button" data-view3d="${esc(hero3d.id)}">
                   ${ICONS.cube} Ver em 3D
                 </button>`
              : ''}
          </div>
          <div class="hero__facts">
            <span>${ICONS.pin} <strong>${esc(brand.address)}</strong></span>
            <span>${ICONS.clock} <strong>${esc(brand.hours)}</strong></span>
            <span>${ICONS.phone} <strong>${esc(brand.phone)}</strong></span>
          </div>
        </div>

        <div class="hero__visual">
          <div class="hero__frame">
            <video
              class="hero__video"
              id="heroVideo"
              poster="${esc(heroItem?.video?.posterWebp || items[0].photo)}"
              style="object-position: ${esc(heroItem?.video?.focus || '50% 70%')}"
              muted
              loop
              playsinline
              preload="none"
              aria-label="Vídeo do ${esc(heroItem?.name || items[0].name)}"
              data-src-mp4="${esc(heroItem?.video?.loop || '')}"
              data-src-webm="${esc(heroItem?.video?.loopWebm || '')}"
            ></video>
            <span class="hero__tag hero__tag--video">${ICONS.video} Vídeo do prato</span>
            ${hero3d ? `<span class="hero__tag hero__tag--ar">${ICONS.ar} 3D + AR</span>` : ''}
            <button
              class="hero__play"
              type="button"
              data-hero-play
              aria-label="Reproduzir o vídeo do prato"
              aria-pressed="false"
            >${ICONS.play}</button>
          </div>
        </div>
      </div>
    </section>

    <div class="toolbar" id="toolbar">
      <div class="toolbar__inner">
        <div class="search">
          <span class="search__icon" aria-hidden="true">${ICONS.search}</span>
          <label class="sr-only" for="searchInput">Buscar no cardápio</label>
          <input id="searchInput" type="search" inputmode="search" autocomplete="off" placeholder="Buscar hambúrguer, ingrediente ou bebida">
          <button class="search__clear" id="searchClear" type="button" aria-label="Limpar busca">${ICONS.close}</button>
        </div>
        <div class="pills" id="pills" role="tablist" aria-label="Categorias do cardápio"></div>
      </div>
    </div>

    <div class="results-line" id="resultsLine" aria-live="polite"></div>

    <section class="menu wrap" id="cardapio" aria-label="Cardápio">
      <div id="menuBody"></div>
    </section>
  </main>

  <footer class="footer">
    <div class="footer__grid">
      <div>
        <div class="footer__brand">
          <span class="brand__mark" aria-hidden="true">${ICONS.burger}</span>
          <div>
            <p class="footer__name">${esc(brand.name)} ${esc(brand.suffix)}</p>
            <p class="footer__tag">${esc(brand.tagline)}</p>
          </div>
        </div>
      </div>
      <div class="footer__cols">
        <div class="footer__col">
          <h3>Endereço</h3>
          <p>${esc(brand.address)}</p>
        </div>
        <div class="footer__col">
          <h3>Horário</h3>
          <p>${esc(brand.hours)}</p>
        </div>
        <div class="footer__col">
          <h3>Contato</h3>
          <a href="https://instagram.com/${esc(String(brand.instagram).replace('@', ''))}" target="_blank" rel="noopener noreferrer">${esc(brand.instagram)}</a>
          <a href="tel:${esc(String(brand.phone).replace(/\D/g, ''))}">${esc(brand.phone)}</a>
        </div>
      </div>
    </div>
    <div class="footer__legal">
      <span>${esc(brand.notice)}</span>
      <span>Fotos, vídeo e modelo 3D ilustrativos.</span>
    </div>
  </footer>

  <div class="overlay" id="modal" aria-hidden="true" inert>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">
      <button class="sheet__close" type="button" data-close aria-label="Fechar detalhes">${ICONS.close}</button>
      <div id="modalContent"></div>
    </div>
  </div>

  <div class="viewer" id="viewer" role="dialog" aria-modal="true" aria-label="Visualizador 3D e realidade aumentada" aria-hidden="true" inert></div>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>
`;

/* -------------------------------------------------------------------------- */
/*  Render do cardápio                                                        */
/* -------------------------------------------------------------------------- */

const pillsEl = $('#pills');
const menuBody = $('#menuBody');
const resultsLine = $('#resultsLine');

function pillsHtml() {
  const all = [
    `<button class="pill" role="tab" type="button" data-filter="all" aria-selected="${state.filter === 'all'}">
      Todos <span class="pill__count">${items.length}</span>
    </button>`,
  ].join('');

  const rest = menu.categories
    .map((cat) => {
      const count = items.filter((item) => item.category === cat.id).length;
      return `<button class="pill" role="tab" type="button" data-filter="${esc(cat.id)}" aria-selected="${state.filter === cat.id}">
        ${esc(cat.label)} <span class="pill__count">${count}</span>
      </button>`;
    })
    .join('');

  return all + rest;
}

function cardActions(item) {
  const buttons = [];

  if (item.hasVideo) {
    buttons.push(
      `<button class="btn btn--primary" type="button" data-viewvideo="${esc(item.id)}">
        ${ICONS.play} Ver o vídeo
      </button>`
    );
  }
  if (item.has3d) {
    buttons.push(
      `<button class="btn ${item.hasVideo ? 'btn--outline' : 'btn--primary'}" type="button" data-view3d="${esc(item.id)}">
        ${ICONS.cube} Ver em 3D
      </button>`
    );
  }

  if (buttons.length) {
    return `<div class="card__actions card__table-actions">
      ${buttons.join('')}
      <button class="card__link" type="button" data-details="${esc(item.id)}">Ingredientes e detalhes</button>
    </div>`;
  }

  return `<div class="card__actions">
    <button class="btn btn--ghost btn--block" type="button" data-details="${esc(item.id)}">
      Ver ingredientes
    </button>
    ${item.model3d ? `<span class="card__soon">${ICONS.cube} Modelo 3D em breve</span>` : ''}
  </div>`;
}

function cardHtml(item, index) {
  const eager = index < 3;
  // No X-Bacon o cartão mostra um quadro do próprio vídeo do prato.
  const photo = item.hasVideo && item.video.card ? item.video.card : item.photo;
  const alt = item.hasVideo ? `Prato ${item.name} na chapa` : item.alt;

  return `
    <article class="card" data-id="${esc(item.id)}">
      <div class="card__media">
        <picture>
          <source type="image/webp" srcset="${esc(webpOf(photo))}">
          <img src="${esc(photo)}" alt="${esc(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" width="960" height="720">
        </picture>
        ${item.hasVideo ? `<button class="card__play" type="button" data-viewvideo="${esc(item.id)}" aria-label="Ver o vídeo de ${esc(item.name)}">${ICONS.play}</button>` : ''}
        <div class="card__badges">
          ${item.badge ? `<span class="card__badge card__badge--hot">${esc(item.badge)}</span>` : ''}
          ${item.has3d ? `<span class="card__badge">${ICONS.ar} 3D + AR</span>` : ''}
        </div>
        <span class="card__price">${esc(money(item.price))}</span>
      </div>
      <div class="card__body">
        <h3 class="card__name">${esc(item.name)}</h3>
        <p class="card__desc">${esc(item.description)}</p>
        ${cardActions(item)}
      </div>
    </article>`;
}

function filteredItems() {
  const q = normalize(state.query);
  return items.filter((item) => {
    const categoryOk = state.filter === 'all' || item.category === state.filter;
    const queryOk = !q || item.search.includes(q);
    return categoryOk && queryOk;
  });
}

function renderMenu() {
  const list = filteredItems();
  const q = state.query.trim();

  // contagem acessível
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
        <strong>Nada por aqui</strong>
        <p>Tente outro nome ou ingrediente. Ex.: bacon, cheddar, batata.</p>
        <button class="btn btn--outline btn--sm" type="button" data-reset>Limpar filtros</button>
      </div>`;
    return;
  }

  // busca ou categoria única: grade única
  if (q || state.filter !== 'all') {
    menuBody.innerHTML = `<section class="category">
      <div class="category__head">
        <span class="category__num">${q ? 'BUSCA' : 'CATEGORIA'}</span>
        <h2 class="category__title">${esc(q ? 'Resultados' : categoryById.get(state.filter)?.label || '')}</h2>
        <p class="category__note">${q ? 'Toque em um item para ver os ingredientes.' : esc(categoryById.get(state.filter)?.note || '')}</p>
      </div>
      <div class="grid">${list.map(cardHtml).join('')}</div>
    </section>`;
  } else {
    menuBody.innerHTML = menu.categories
      .map((cat, catIndex) => {
        const catItems = list.filter((item) => item.category === cat.id);
        if (!catItems.length) return '';
        return `<section class="category" id="cat-${esc(cat.id)}" aria-labelledby="catTitle-${esc(cat.id)}">
          <div class="category__head">
            <span class="category__num">${String(catIndex + 1).padStart(2, '0')}</span>
            <h2 class="category__title" id="catTitle-${esc(cat.id)}">${esc(cat.label)}</h2>
            <p class="category__note">${esc(cat.note || '')}</p>
          </div>
          <div class="grid">${catItems.map(cardHtml).join('')}</div>
        </section>`;
      })
      .join('');
  }

  markLoadedImages(menuBody);
}

function markLoadedImages(scope) {
  $$('.card__media img', scope).forEach((img) => {
    if (img.complete && img.naturalWidth > 0) img.classList.add('is-loaded');
    else img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
  });
}

/* -------------------------------------------------------------------------- */
/*  Modal de detalhes                                                         */
/* -------------------------------------------------------------------------- */

const modal = $('#modal');
const modalSheet = $('.sheet', modal);
const modalContent = $('#modalContent');

function detailsHtml(item) {
  const buttons = [];

  if (item.hasVideo) {
    buttons.push(
      `<button class="btn btn--primary" type="button" data-viewvideo="${esc(item.id)}">
        ${ICONS.play} Ver o vídeo do prato
      </button>`
    );
  }
  if (item.has3d) {
    buttons.push(
      `<button class="btn ${item.hasVideo ? 'btn--outline' : 'btn--primary'}" type="button" data-view3d="${esc(item.id)}">
        ${ICONS.cube} Ver em 3D
      </button>`
    );
    buttons.push(
      `<button class="btn btn--outline" type="button" data-viewar="${esc(item.id)}">
        ${ICONS.ar} Ver na minha mesa
      </button>`
    );
  }

  const actions = buttons.length
    ? `<div class="sheet__actions sheet__actions--grid">${buttons.join('')}</div>
       ${item.hasVideo ? `<p class="sheet__note">${ICONS.video} <span>${esc(item.video.note)}</span></p>` : ''}
       ${item.has3d ? `<p class="sheet__note">${ICONS.info} <span>${esc(item.model3d.fidelityNote)}</span></p>` : ''}`
    : item.model3d
      ? `<p class="sheet__note">${ICONS.cube} <span>${esc(item.model3d.fidelityNote)}</span></p>`
      : '';

  const photo = item.hasVideo && item.video.card ? item.video.card : item.photo;
  const alt = item.hasVideo ? `Prato ${item.name} na chapa` : item.alt;

  return `
    <div class="sheet__media">
      <picture>
        <source type="image/webp" srcset="${esc(webpOf(photo))}">
        <img src="${esc(photo)}" alt="${esc(alt)}" width="1024" height="704" decoding="async">
      </picture>
      ${item.hasVideo
        ? `<button class="sheet__play" type="button" data-viewvideo="${esc(item.id)}" aria-label="Ver o vídeo de ${esc(item.name)}">${ICONS.play}</button>`
        : ''}
    </div>
    <div class="sheet__content">
      <p class="sheet__cat">${esc(item.categoryLabel)}</p>
      <h2 class="sheet__title" id="modalTitle">${esc(item.name)}</h2>
      <p class="sheet__desc">${esc(item.description)}</p>
      <p class="sheet__label">Ingredientes</p>
      <ul class="sheet__ingredients">
        ${(item.ingredients || []).map((ing) => `<li>${esc(ing)}</li>`).join('')}
      </ul>
      ${actions}
      <div class="sheet__footer">
        <span class="sheet__price">${esc(money(item.price))}</span>
        <button class="btn btn--ghost btn--sm" type="button" data-close>Fechar</button>
      </div>
    </div>`;
}

function openDetails(id, trigger) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;

  state.modalTrigger = trigger || document.activeElement;
  state.lastFocus = state.modalTrigger;
  modalContent.innerHTML = detailsHtml(item);
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  modal.removeAttribute('inert');
  state.modalOpen = true;
  document.body.classList.add('is-locked');

  const img = $('.sheet__media img', modal);
  if (img) {
    img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
  }

  requestAnimationFrame(() => modalSheet.focus({ preventScroll: true }));
}

function closeDetails({ restoreFocus = true } = {}) {
  if (!state.modalOpen) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  modal.setAttribute('inert', '');
  state.modalOpen = false;
  if (!state.viewerOpen) document.body.classList.remove('is-locked');
  if (restoreFocus && state.lastFocus instanceof HTMLElement) {
    state.lastFocus.focus({ preventScroll: true });
  }
}

/* -------------------------------------------------------------------------- */
/*  Visualizador 3D + AR                                                      */
/* -------------------------------------------------------------------------- */

const viewer = $('#viewer');

function ensureModelViewer() {
  state.mvPromise ??= (async () => {
    await import('@google/model-viewer');
    await customElements.whenDefined('model-viewer');
    return true;
  })().catch((error) => {
    state.mvPromise = null;
    throw error;
  });
  return state.mvPromise;
}

function loadQr(container) {
  if (!container) return;
  const canvas = $('canvas', container);
  if (!canvas) return;

  import('qrcode')
    .then(({ default: QRCode }) =>
      QRCode.toCanvas(canvas, `${location.origin}/`, {
        margin: 1,
        width: 192,
        color: { dark: '#0a0908', light: '#ffffff' },
      })
    )
    .catch(() => {
      const holder = canvas.parentElement;
      if (holder) holder.remove();
    });
}

/** Fonte do vídeo: 1080p só em telas grandes e sem economia de dados. */
function videoSources(video) {
  if (!video) return '';
  const conn = navigator.connection || {};
  const saveData = conn.saveData === true || /(^|-)2g$/.test(conn.effectiveType || '');
  const large = Boolean(video.mp4Hd) && window.matchMedia('(min-width: 900px)').matches && !saveData;
  const src = large ? video.mp4Hd : video.mp4;
  return src ? `<source src="${esc(src)}" type="video/mp4">` : '';
}

/** URL de intent do Scene Viewer (ARCore) — usado como plano B do AR. */
function sceneViewerIntent(item) {
  const file = new URL(item.model3d.glb, location.href).href;
  const fallback = new URL('/', location.href).href;
  const params = new URLSearchParams({ mode: 'ar_preferred', title: item.name });
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}&file=${encodeURIComponent(file)}` +
    '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;' +
    `action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(fallback)};end;`
  );
}

function viewerHtml(item, mode) {
  const video = item.video;
  const isVideo = mode === 'video';
  const canSwitch = Boolean(video) && item.has3d;
  const kind = isVideo ? 'Vídeo do prato' : mode === 'ar' ? 'Realidade aumentada' : 'Visualização 3D';

  const arNote = !isVideo && item.model3d?.demo
    ? `<p class="viewer__demo"><strong>Modelo demonstrativo.</strong> ${esc(item.model3d.fidelityNote)}</p>`
    : '';

  const hintHtml = isVideo
    ? `${ICONS.video}<span><strong>Vídeo do prato:</strong> gravado na chapa, em loop e sem som. Use os controles para pausar. Quer girar? Toque em “3D”.</span>`
    : `${ICONS.cube}<span><strong>Gire e aproxime:</strong> arraste com o dedo ou mouse e use a pinça / rolagem para dar zoom.</span>`;

  const actions = isVideo
    ? item.has3d
      ? `<button class="btn btn--primary" type="button" data-viewmode="3d">${ICONS.cube} Ver em 3D</button>
         <button class="btn btn--outline" type="button" data-viewmode="ar">${ICONS.ar} Ver na minha mesa</button>`
      : `<button class="btn btn--outline" type="button" data-viewer-close>Voltar ao cardápio</button>`
    : `<button class="btn btn--primary" type="button" id="arAction">${ICONS.ar} Ver na minha mesa</button>
       ${video
         ? `<button class="btn btn--outline" type="button" data-viewmode="video">${ICONS.play} Ver o vídeo</button>`
         : `<button class="btn btn--outline" type="button" data-viewer-close>Voltar ao cardápio</button>`}`;

  const stage = isVideo
    ? `<video
         class="viewer__video"
         id="viewerVideo"
         poster="${esc(video.posterWebp)}"
         controls
         playsinline
         loop
         muted
         autoplay
         preload="metadata"
         aria-label="Vídeo do ${esc(item.name)}"
       >
         ${videoSources(video)}
         <p class="viewer__video-fallback">Seu navegador não reproduz este vídeo. Toque em “Ver em 3D”.</p>
       </video>
       <div class="viewer__loader" id="viewerLoader">
         <span class="spin" aria-hidden="true"></span>
         <p>Abrindo o vídeo do prato…</p>
       </div>`
    : `<div class="viewer__glow" aria-hidden="true"></div>
       <div class="viewer__loader" id="viewerLoader">
         <span class="spin" aria-hidden="true"></span>
         <p>Preparando o hambúrguer em alta qualidade…</p>
       </div>
       <div class="viewer__tools">
         <button class="tool" type="button" id="toggleRotate" aria-pressed="true" aria-label="Pausar rotação automática" title="Pausar rotação automática">${ICONS.rotate}</button>
         <button class="tool" type="button" id="resetCamera" aria-label="Recentralizar câmera" title="Recentralizar câmera">${ICONS.reset}</button>
       </div>
       <div class="viewer__size" id="viewerSize" hidden></div>`;

  const seg = canSwitch
    ? `<div class="viewer__seg" role="tablist" aria-label="Como ver o ${esc(item.name)}">
         <button class="viewer__seg-btn" type="button" role="tab" data-viewmode="video" aria-selected="${isVideo}">
           ${ICONS.play}<span>Vídeo</span>
         </button>
         <button class="viewer__seg-btn" type="button" role="tab" data-viewmode="3d" aria-selected="${!isVideo}">
           ${ICONS.cube}<span>3D</span>
         </button>
       </div>`
    : '';

  return `
    <div class="viewer__top">
      <div class="viewer__titles">
        <p class="viewer__kind">${kind}</p>
        <h2 class="viewer__name">${esc(item.name)}</h2>
      </div>
      <button class="btn btn--ghost btn--sm viewer__close" type="button" data-viewer-close aria-label="Fechar visualizador">
        ${ICONS.close} Fechar
      </button>
    </div>

    <div class="viewer__stage${isVideo ? ' viewer__stage--video' : ''}" id="viewerStage">
      ${stage}
      ${seg}
    </div>

    <div class="viewer__bottom">
      <div class="viewer__bottom-inner">
        <div>
          <div class="viewer__actions">${actions}</div>
          <p class="viewer__hint" id="viewerHint">${hintHtml}</p>
          ${arNote}
        </div>
        <div class="viewer__qr" id="viewerQr">
          <div class="viewer__qr-inner">
            <canvas width="192" height="192" aria-label="QR Code para abrir o cardápio no celular"></canvas>
            <p><strong>Quer ver na mesa?</strong> Aponte a câmera do celular para o código e abra este cardápio no aparelho.</p>
          </div>
        </div>
      </div>
    </div>`;
}

async function openViewer(id, mode = 'video', trigger, options = {}) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;

  state.viewerItemId = item.id;

  // Ajusta o modo pedido para um modo disponível neste item.
  let nextMode = mode;
  if (nextMode === 'video' && !item.hasVideo) nextMode = '3d';
  if (nextMode !== 'video' && !item.has3d) nextMode = item.hasVideo ? 'video' : '3d';
  if (nextMode !== 'video' && !item.has3d) {
    toast('Este item ainda não tem modelo 3D publicado.');
    return;
  }

  const switching = Boolean(options.switch);

  if (!switching) {
    const fromModal = state.modalOpen;
    state.lastFocus = fromModal ? state.modalTrigger : trigger || document.activeElement;
  }

  const token = ++state.viewerToken;

  if (state.readyTimer) {
    clearInterval(state.readyTimer);
    state.readyTimer = null;
  }

  closeDetails({ restoreFocus: false });

  viewer.innerHTML = viewerHtml(item, nextMode);
  viewer.classList.add('is-open');
  viewer.setAttribute('aria-hidden', 'false');
  viewer.removeAttribute('inert');
  state.viewerOpen = true;
  document.body.classList.add('is-locked');

  loadQr($('#viewerQr'));

  const stage = $('#viewerStage');
  const arAction = $('#arAction');
  const hint = $('#viewerHint');

  /* --------------------------------------------------- modo vídeo do prato */
  if (nextMode === 'video') {
    const vid = $('#viewerVideo');
    const loader = $('#viewerLoader');

    vid?.addEventListener(
      'canplay',
      () => {
        loader?.remove();
        vid.classList.add('is-ready');
      },
      { once: true }
    );

    vid?.addEventListener(
      'error',
      () => {
        if (!loader) return;
        loader.innerHTML = `${ICONS.video}<p>Não foi possível abrir o vídeo do prato.<br>Verifique a conexão — o 3D continua disponível.</p>`;
      },
      { once: true }
    );

    // Autoplay mudo costuma funcionar; se o navegador bloquear, os controles nativos resolvem.
    vid?.play().catch(() => {});

    requestAnimationFrame(() => {
      const target = switching ? $('[data-viewmode="video"]', viewer) : vid;
      target?.focus({ preventScroll: true });
    });
    return;
  }

  /* ---------------------------------------------------------- modo 3D / AR */
  try {
    await ensureModelViewer();
  } catch (error) {
    if (token !== state.viewerToken) return;
    const loader = $('#viewerLoader');
    if (loader) {
      loader.innerHTML = `${ICONS.cube}<p>Não foi possível carregar o visualizador 3D.<br>Verifique sua conexão e tente novamente.</p>`;
    }
    return;
  }

  if (token !== state.viewerToken || !state.viewerOpen) return;

  const v = item.model3d.viewer || {};
  const mv = document.createElement('model-viewer');
  mv.setAttribute('src', item.model3d.glb);
  mv.setAttribute('alt', `Modelo 3D de ${item.name}`);
  mv.setAttribute('loading', 'eager');
  mv.setAttribute('camera-controls', '');
  mv.setAttribute('touch-action', 'pan-y');
  mv.setAttribute('auto-rotate', '');
  mv.setAttribute('auto-rotate-delay', '1200');
  mv.setAttribute('rotation-per-second', '14deg');
  mv.setAttribute('interaction-prompt', 'none');
  // Render fotográfico: HDR de estúdio (CC0), tone mapping PBR Neutral, sombra suave.
  mv.setAttribute('environment-image', '/env/studio_small_03_1k.hdr');
  mv.setAttribute('tone-mapping', v.toneMapping || 'neutral');
  mv.setAttribute('exposure', String(v.exposure ?? 1.12));
  mv.setAttribute('shadow-intensity', String(v.shadowIntensity ?? 1.4));
  mv.setAttribute('shadow-softness', String(v.shadowSoftness ?? 0.8));
  // Enquadramento de produto: teleobjetiva leve (menos distorção) e mais próximo.
  mv.setAttribute('camera-orbit', v.cameraOrbit || '18deg 73deg 95%');
  mv.setAttribute('field-of-view', v.fieldOfView || '24deg');
  mv.setAttribute('min-camera-orbit', 'auto auto 35%');
  mv.setAttribute('max-camera-orbit', 'auto auto 260%');
  mv.setAttribute('ar', '');
  // Android: Scene Viewer primeiro. Ele só solta o hambúrguer depois de achar um
  // plano (mesa) e usa âncora do ARCore — o objeto não acompanha o celular.
  // WebXR fica como alternativa e o Quick Look cobre iPhone/iPad.
  mv.setAttribute('ar-modes', 'scene-viewer webxr quick-look');
  mv.setAttribute('ar-placement', 'floor');
  mv.setAttribute('ar-scale', 'fixed');
  mv.setAttribute('xr-environment', '');
  if (item.model3d.usdz) mv.setAttribute('ios-src', item.model3d.usdz);

  let readyHandled = false;
  const markReady = () => {
    if (readyHandled || token !== state.viewerToken) return;
    readyHandled = true;
    if (state.readyTimer) {
      clearInterval(state.readyTimer);
      state.readyTimer = null;
    }
    $('#viewerLoader')?.remove();

    // Ajuste fino do material: comida é dielétrica e fosca. O GLB já traz
    // metallic = 0 na textura; forçar o fator evita "cara de plástico" quando
    // o arquivo for trocado por outro exportador.
    try {
      const material = mv.model?.materials?.[0];
      const pbr = material?.pbrMetallicRoughness;
      if (pbr && typeof pbr.setMetallicFactor === 'function') {
        pbr.setMetallicFactor(0);
      }
    } catch (_) {
      /* API de materiais indisponível em versões antigas */
    }

    const sizeEl = $('#viewerSize');
    if (sizeEl) {
      const configured = item.model3d.realSizeCm;
      let label = '';
      if (configured) {
        label = `Tamanho real ≈ ${Math.round(configured.width)} × ${Math.round(configured.depth)} cm`;
      } else {
        try {
          const dims = mv.getDimensions();
          if (dims?.x) label = `Tamanho real ≈ ${(dims.x * 100).toFixed(0)} cm`;
        } catch (_) {
          /* getDimensions indisponível em alguns navegadores */
        }
      }
      if (label) {
        sizeEl.innerHTML = `${ICONS.cube} <strong>${esc(label)}</strong>`;
        sizeEl.hidden = false;
      }
    }

    if (!mv.canActivateAR) {
      const message = isIOS()
        ? 'O iPhone abre a câmera pelo Quick Look, mas só no Safari. Se você abriu por Instagram, WhatsApp ou Facebook, use o menu do navegador para abrir no Safari.'
        : isAndroid()
          ? 'Este navegador não liberou a RA. Abra no Chrome, aceite o acesso à câmera e tenha o Google Play Services for AR (ARCore) instalado.'
          : 'Este dispositivo não tem RA. Abra este cardápio no celular (Android com Chrome ou iPhone com Safari) para apoiar o hambúrguer na mesa.';
      const arLink = isAndroid()
        ? ` <a class="viewer__inline-link" href="${esc(sceneViewerIntent(item))}">Abrir no app do Google (AR)</a>`
        : '';
      if (nextMode === 'ar' && hint) {
        hint.innerHTML = `${ICONS.info}<span><strong>RA indisponível aqui.</strong> ${esc(message)}${arLink}</span>`;
      } else if (hint) {
        hint.innerHTML = `${ICONS.cube}<span><strong>Gire e aproxime:</strong> arraste com o dedo ou mouse e use a pinça / rolagem. ${esc(message)}${arLink}</span>`;
      }
    } else if (nextMode === 'ar' && hint) {
      hint.innerHTML = `${ICONS.ar}<span><strong>Mire a mesa e mova o celular devagar.</strong> Quando a superfície for detectada, toque nela para apoiar o hambúrguer. Depois de apoiado ele fica parado na mesa — mesmo se você andar com o celular.</span>`;
    }

    arAction?.removeAttribute('disabled');
  };

  mv.addEventListener('load', markReady, { once: true });

  // Em janelas ocluídas ou abas em segundo plano o model-viewer pode segurar o
  // carregamento (reveal por IntersectionObserver) e não disparar "load".
  // O polling garante que a interface nunca fique presa no spinner.
  state.readyTimer = setInterval(() => {
    if (mv.loaded || mv.error) markReady();
    if (!state.viewerOpen && state.readyTimer) {
      clearInterval(state.readyTimer);
      state.readyTimer = null;
    }
  }, 250);


  mv.addEventListener(
    'error',
    () => {
      if (token !== state.viewerToken) return;
      const loader = $('#viewerLoader');
      if (loader) {
        loader.innerHTML = `${ICONS.cube}<p>Não foi possível carregar o modelo 3D deste item.<br>Tente novamente em instantes.</p>`;
      } else {
        toast('Erro ao carregar o modelo 3D.');
      }
    },
    { once: true }
  );

  stage.appendChild(mv);

  // controle de rotação
  const rotateBtn = $('#toggleRotate');
  rotateBtn?.addEventListener('click', () => {
    const on = mv.toggleAttribute('auto-rotate');
    rotateBtn.setAttribute('aria-pressed', String(on));
    rotateBtn.setAttribute('aria-label', on ? 'Pausar rotação automática' : 'Retomar rotação automática');
  });

  $('#resetCamera')?.addEventListener('click', () => {
    mv.setAttribute('camera-orbit', v.cameraOrbit || '18deg 73deg 95%');
    mv.setAttribute('field-of-view', v.fieldOfView || '24deg');
  });

  arAction?.addEventListener('click', async () => {
    // Plano B no Android: abre direto o Scene Viewer (app do Google + ARCore),
    // que só apoia o modelo depois de detectar a mesa e o mantém ancorado.
    const openSceneViewer = () => {
      window.location.href = sceneViewerIntent(item);
    };

    if (!mv.canActivateAR) {
      if (isAndroid()) return openSceneViewer();
      toast(
        isIOS()
          ? 'No iPhone a realidade aumentada abre pelo Safari (Quick Look). Copie o link e abra no Safari.'
          : 'Abra este cardápio no celular para apoiar o hambúrguer na mesa.'
      );
      return;
    }

    try {
      await mv.activateAR();
    } catch (_) {
      if (isAndroid()) return openSceneViewer();
      toast('Não foi possível iniciar a realidade aumentada.');
    }
  });

  if (nextMode === 'ar') arAction?.classList.add('is-pulsing');

  const focusTarget = switching
    ? $('[data-viewmode="3d"]', viewer)
    : nextMode === 'ar'
      ? arAction
      : $('[data-viewer-close]', viewer);

  requestAnimationFrame(() => focusTarget?.focus({ preventScroll: true }));
}

function closeViewer() {
  if (!state.viewerOpen) return;
  state.viewerToken++;
  state.viewerOpen = false;
  if (state.readyTimer) {
    clearInterval(state.readyTimer);
    state.readyTimer = null;
  }
  $('#viewerVideo')?.pause();
  viewer.classList.remove('is-open');
  viewer.setAttribute('aria-hidden', 'true');
  viewer.setAttribute('inert', '');
  viewer.innerHTML = '';
  if (!state.modalOpen) document.body.classList.remove('is-locked');
  if (state.lastFocus instanceof HTMLElement) state.lastFocus.focus({ preventScroll: true });
}

/* -------------------------------------------------------------------------- */
/*  Toast                                                                     */
/* -------------------------------------------------------------------------- */

const toastEl = $('#toast');
let toastTimer;

function toast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 4200);
}

/* -------------------------------------------------------------------------- */
/*  Eventos                                                                   */
/* -------------------------------------------------------------------------- */

pillsEl.innerHTML = pillsHtml();

pillsEl.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-filter]');
  if (!pill) return;
  state.filter = pill.dataset.filter;
  $$('.pill', pillsEl).forEach((el) => el.setAttribute('aria-selected', String(el === pill)));
  renderMenu();
});

const searchInput = $('#searchInput');
const searchClear = $('#searchClear');
let searchTimer;

searchInput.addEventListener('input', (event) => {
  const value = event.target.value;
  searchClear.classList.toggle('is-visible', value.length > 0);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = value;
    renderMenu();
  }, 110);
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && searchInput.value) {
    searchInput.value = '';
    state.query = '';
    searchClear.classList.remove('is-visible');
    renderMenu();
  }
});

searchClear.addEventListener('click', () => {
  searchInput.value = '';
  state.query = '';
  searchClear.classList.remove('is-visible');
  renderMenu();
  searchInput.focus();
});

menuBody.addEventListener('click', (event) => {
  const details = event.target.closest('[data-details]');
  if (details) return openDetails(details.dataset.details, details);

  const reset = event.target.closest('[data-reset]');
  if (reset) {
    state.filter = 'all';
    state.query = '';
    searchInput.value = '';
    searchClear.classList.remove('is-visible');
    pillsEl.innerHTML = pillsHtml();
    renderMenu();
  }
});

// Atalhos de mídia (hero, cartões, ficha do produto): um único listener delegado.
document.addEventListener('click', (event) => {
  const videoBtn = event.target.closest('[data-viewvideo]');
  if (videoBtn) return openViewer(videoBtn.dataset.viewvideo, 'video', videoBtn);

  const view3d = event.target.closest('[data-view3d]');
  if (view3d) return openViewer(view3d.dataset.view3d, '3d', view3d);

  const viewAr = event.target.closest('[data-viewar]');
  if (viewAr) return openViewer(viewAr.dataset.viewar, 'ar', viewAr);
});

modal.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]')) return closeDetails();
  if (event.target === modal) closeDetails();
});

viewer.addEventListener('click', (event) => {
  if (event.target.closest('[data-viewer-close]')) return closeViewer();

  const modeBtn = event.target.closest('[data-viewmode]');
  if (modeBtn) {
    const current = $('[data-viewmode][aria-selected="true"]', viewer)?.dataset.viewmode;
    if (modeBtn.dataset.viewmode !== current && state.viewerItemId) {
      openViewer(state.viewerItemId, modeBtn.dataset.viewmode, modeBtn, { switch: true });
    }
    return;
  }

  if (event.target === viewer) closeViewer();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (state.viewerOpen) return closeViewer();
    if (state.modalOpen) return closeDetails();
  }

  if (event.key === 'Tab' && (state.viewerOpen || state.modalOpen)) {
    const scope = state.viewerOpen ? viewer : modal;
    const focusables = $$(
      'video[controls], a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      scope
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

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
});

const topbar = $('#topbar');
const toolbar = $('#toolbar');
let scrollQueued = false;

window.addEventListener(
  'scroll',
  () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      topbar?.classList.toggle('is-scrolled', y > 6);
      toolbar?.classList.toggle('is-stuck', y > 280);
      scrollQueued = false;
    });
  },
  { passive: true }
);

/* -------------------------------------------------------------------------- */
/*  Vídeo do hero (o pôster é o LCP; o vídeo entra depois)                    */
/* -------------------------------------------------------------------------- */

function initHeroVideo() {
  const video = $('#heroVideo');
  if (!video) return;

  const toggle = $('[data-hero-play]');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const sources = [];
  if (video.dataset.srcWebm) sources.push([video.dataset.srcWebm, 'video/webm']);
  if (video.dataset.srcMp4) sources.push([video.dataset.srcMp4, 'video/mp4']);
  if (!sources.length) {
    toggle?.remove();
    return;
  }

  let userPaused = false;

  const sync = () => {
    const playing = !video.paused && !video.ended;
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', String(playing));
    toggle.setAttribute('aria-label', playing ? 'Pausar o vídeo do prato' : 'Reproduzir o vídeo do prato');
    toggle.innerHTML = playing ? ICONS.pause : ICONS.play;
  };

  const load = () => {
    if (video.dataset.loaded) return;
    video.dataset.loaded = '1';
    for (const [src, type] of sources) {
      const source = document.createElement('source');
      source.src = src;
      source.type = type;
      video.append(source);
    }
    video.load();
    if (!reduced.matches) video.play().catch(() => {});
  };

  const tryPlay = () => {
    if (userPaused || reduced.matches || document.hidden || !video.dataset.loaded) return;
    video.play().catch(() => {});
  };

  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
  video.addEventListener('loadeddata', sync);

  toggle?.addEventListener('click', () => {
    load();
    if (video.paused) {
      userPaused = false;
      video.play().catch(sync);
    } else {
      userPaused = true;
      video.pause();
    }
  });

  // Só baixa o vídeo quando a página fica ociosa — o pôster cuida do primeiro paint.
  const start = () => {
    if (reduced.matches) return; // respeita "reduzir movimento": carrega só no toque
    load();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1800 });
  else setTimeout(start, 900);

  // Pausa fora da tela e em aba oculta: menos banda, menos bateria.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause();
        else tryPlay();
      },
      { threshold: 0.12 }
    ).observe(video);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause();
    else tryPlay();
  });

  sync();
}

/* -------------------------------------------------------------------------- */
/*  Start                                                                     */
/* -------------------------------------------------------------------------- */

renderMenu();
initHeroVideo();
