import { $, $$, esc, webpOf, announce } from './dom.js';
import { ICONS } from './icons.js';

/**
 * "Os favoritos da Brasa" — carrossel 100% manual (padrão "tabbed carousel"
 * da WAI-ARIA APG). Nunca avança sozinho: só setas, indicadores, teclado e gesto.
 */

export function favoritesHtml(items, { money, warnings = [], dev = false }) {
  if (!items.length) {
    return dev && warnings.length ? devNotice(warnings) : '';
  }

  const total = items.length;

  const slides = items
    .map(
      (item, index) => `
      <article
        class="slide${index === 0 ? ' is-active' : ''}"
        id="fav-slide-${index}"
        role="tabpanel"
        aria-roledescription="slide"
        aria-labelledby="fav-name-${index}"
        data-index="${index}"
        ${index === 0 ? '' : 'inert aria-hidden="true"'}
      >
        <div class="slide__media">
          <span class="slide__halo" aria-hidden="true"></span>
          <picture>
            <source type="image/webp" srcset="${esc(webpOf(item.photo))}">
            <img
              src="${esc(item.photo)}"
              alt="${esc(item.alt)}"
              width="1200" height="896"
              loading="${index === 0 ? 'eager' : 'lazy'}"
              decoding="async"
            >
          </picture>
          <div class="slide__arrows">
            <button class="carousel__arrow" type="button" data-prev aria-label="Favorito anterior">${ICONS.arrowLeft}</button>
            <button class="carousel__arrow" type="button" data-next aria-label="Próximo favorito">${ICONS.arrowRight}</button>
          </div>
        </div>
        <div class="slide__copy">
          <p class="slide__kicker">
            <span>Favorito</span>
            <span class="slide__count" aria-hidden="true">${index + 1}/${total}</span>
            <span class="sr-only">${index + 1} de ${total}</span>
          </p>
          <h3 class="slide__name" id="fav-name-${index}">${esc(item.name)}</h3>
          <p class="slide__desc">${esc(item.description)}</p>
          <ul class="slide__ingredients" aria-label="Ingredientes do ${esc(item.name)}">
            ${(item.ingredients || []).map((ing) => `<li>${esc(ing)}</li>`).join('')}
          </ul>
          <div class="slide__buy">
            <p class="slide__price">
              <span class="slide__price-label">Preço</span>
              <span class="slide__price-value">${esc(money(item.price))}</span>
            </p>
            <button class="btn btn--primary" type="button" data-details="${esc(item.id)}">
              Ver detalhes<span class="sr-only"> do ${esc(item.name)}</span>
            </button>
          </div>
        </div>
      </article>`
    )
    .join('');

  const tabs = items
    .map(
      (item, index) => `
      <button
        class="thumb"
        type="button"
        role="tab"
        id="fav-tab-${index}"
        aria-controls="fav-slide-${index}"
        aria-label="${esc(item.name)} — ${esc(money(item.price))}"
        aria-selected="${index === 0}"
        tabindex="${index === 0 ? '0' : '-1'}"
        data-goto="${index}"
      >
        <span class="thumb__img" aria-hidden="true">
          <picture>
            <source type="image/webp" srcset="${esc(webpOf(item.photo))}">
            <img src="${esc(item.photo)}" alt="" width="120" height="90" loading="lazy" decoding="async">
          </picture>
        </span>
        <span class="thumb__text">
          <span class="thumb__name">${esc(item.name)}</span>
          <span class="thumb__price">${esc(money(item.price))}</span>
        </span>
      </button>`
    )
    .join('');

  return `
    <section class="favs" id="favoritos" aria-labelledby="favsTitle">
      <div class="favs__inner">
        <header class="favs__head">
          <p class="eyebrow">Mais pedidos da casa</p>
          <h2 class="favs__title" id="favsTitle">Os favoritos da Brasa</h2>
          <p class="favs__lead">Três escolhas que representam o melhor da nossa cozinha.</p>
        </header>

        ${dev && warnings.length ? devNotice(warnings) : ''}

        <div class="carousel" data-carousel aria-roledescription="carrossel" aria-label="Os favoritos da Brasa" role="region">
          <div class="carousel__viewport" data-viewport>
            ${slides}
          </div>

          <div class="carousel__nav">
            <div class="carousel__tabs" role="tablist" aria-label="Escolha um dos favoritos">
              ${tabs}
            </div>
          </div>
          <p class="carousel__hint">Use as setas, os indicadores, as teclas ← → ou deslize para o lado.</p>
        </div>
      </div>
    </section>`;
}

function devNotice(warnings) {
  return `<div class="dev-notice" role="alert">
    <strong>Aviso de configuração (visível só em desenvolvimento)</strong>
    <ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <p>Edite <code>src/data/featured.json</code> com IDs válidos de <code>src/data/menu.json</code>.</p>
  </div>`;
}

export function initCarousel(root, items) {
  const carousel = $('[data-carousel]', root);
  if (!carousel) return;

  const slides = $$('.slide', carousel);
  const tabs = $$('[role="tab"]', carousel);
  const viewport = $('[data-viewport]', carousel);
  const total = slides.length;
  let current = 0;

  const goTo = (target, { focusTab = false, announceChange = true } = {}) => {
    const next = ((target % total) + total) % total;
    if (next === current && !focusTab) return;
    const direction = next > current || (current === total - 1 && next === 0) ? 'next' : 'prev';
    carousel.dataset.direction = direction;

    slides.forEach((slide, index) => {
      const active = index === next;
      slide.classList.toggle('is-active', active);
      slide.toggleAttribute('inert', !active);
      if (active) slide.removeAttribute('aria-hidden');
      else slide.setAttribute('aria-hidden', 'true');
    });

    tabs.forEach((tab, index) => {
      const active = index === next;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    current = next;
    if (focusTab) tabs[next]?.focus();
    if (announceChange) {
      const item = items[next];
      announce(`Favorito ${next + 1} de ${total}: ${item?.name ?? ''}`);
    }
  };

  $$('[data-prev]', carousel).forEach((button) => button.addEventListener('click', () => {
    goTo(current - 1);
    $('[data-prev]', slides[current])?.focus({ preventScroll: true });
  }));
  $$('[data-next]', carousel).forEach((button) => button.addEventListener('click', () => {
    goTo(current + 1);
    $('[data-next]', slides[current])?.focus({ preventScroll: true });
  }));

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => goTo(Number(tab.dataset.goto)));
  });

  carousel.addEventListener('keydown', (event) => {
    if (event.target.closest('input, textarea, select')) return;
    const onTab = event.target.getAttribute('role') === 'tab';
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault();
        goTo(current + 1, { focusTab: onTab });
        break;
      case 'ArrowLeft':
        event.preventDefault();
        goTo(current - 1, { focusTab: onTab });
        break;
      case 'Home':
        if (!onTab) return;
        event.preventDefault();
        goTo(0, { focusTab: true });
        break;
      case 'End':
        if (!onTab) return;
        event.preventDefault();
        goTo(total - 1, { focusTab: true });
        break;
      default:
    }
  });

  // Gesto de deslizar (opcional — setas e indicadores fazem o mesmo).
  let startX = null;
  let startY = null;
  let pointerId = null;

  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' || event.target.closest('button, a')) return;
    startX = event.clientX;
    startY = event.clientY;
    pointerId = event.pointerId;
  });

  const finish = (event) => {
    if (startX === null || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    startX = startY = pointerId = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      goTo(dx < 0 ? current + 1 : current - 1);
    }
  };

  viewport.addEventListener('pointerup', finish);
  viewport.addEventListener('pointercancel', () => {
    startX = startY = pointerId = null;
  });
}
