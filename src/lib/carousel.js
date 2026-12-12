import { $, $$, esc, webpOf, announce } from './dom.js';
import { ICONS } from './icons.js';

/**
 * "Os favoritos da Brasa" — carrossel 100% manual (padrão "tabbed carousel"
 * da WAI-ARIA APG). Nunca avança sozinho: só setas, indicadores, teclado e gesto.
 */

const priceSeal = `<svg aria-hidden="true" viewBox="0 0 120 120">
  <polygon fill="var(--mustard)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" points="117.0,60.0 109.4,67.8 114.2,77.6 104.6,82.7 106.1,93.5 95.4,95.4 93.5,106.1 82.7,104.6 77.6,114.2 67.8,109.4 60.0,117.0 52.2,109.4 42.4,114.2 37.3,104.6 26.5,106.1 24.6,95.4 13.9,93.5 15.4,82.7 5.8,77.6 10.6,67.8 3.0,60.0 10.6,52.2 5.8,42.4 15.4,37.3 13.9,26.5 24.6,24.6 26.5,13.9 37.3,15.4 42.4,5.8 52.2,10.6 60.0,3.0 67.8,10.6 77.6,5.8 82.7,15.4 93.5,13.9 95.4,24.6 106.1,26.5 104.6,37.3 114.2,42.4 109.4,52.2"/>
</svg>`;

const sparks = `<svg class="sparks" aria-hidden="true" viewBox="0 0 500 420" fill="currentColor">
  <path d="M63 57q-12-25-5-27t12 25q0 5-7 2M46 68Q13 45 20 40t31 23q2 6-5 5M36 84Q6 81 8 75t30 4q4 4-2 5"/>
  <path d="M460 262q4 22 19 24-16 3-19 23-3-21-19-23 15-2 19-24ZM481 301q2 12 10 13-9 2-10 13-2-11-11-13 9-2 11-13ZM99 8q2 15 13 17-11 3-13 16-2-14-13-16 10-2 13-17Z"/>
</svg>`;

export function favoritesHtml(items, { money, tableButton, warnings = [], dev = false }) {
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
        <div class="slide__media${item.cutout ? ' slide__media--cutout' : ''}">
          ${sparks}
          <picture>
            <source type="image/webp" srcset="${esc(item.cutout || webpOf(item.photo))}">
            <img
              src="${esc(item.photo)}"
              alt="${esc(item.alt)}"
              width="1200" height="896"
              loading="${index === 0 ? 'eager' : 'lazy'}"
              fetchpriority="${index === 0 ? 'high' : 'low'}"
              decoding="async"
            >
          </picture>
          <p class="price-seal">${priceSeal}<span>${esc(money(item.price))}</span></p>
        </div>
        <div class="slide__copy">
          <p class="slide__kicker"><span aria-hidden="true">★</span> Favoritos da casa <span aria-hidden="true">★</span><span class="sr-only">, ${index + 1} de ${total}</span></p>
          <h2 class="slide__name${item.name.length > 9 ? ' slide__name--long' : ''}" id="fav-name-${index}">${esc(item.name)}</h2>
          <svg class="brush" viewBox="0 0 370 26" fill="currentColor" aria-hidden="true">
            <path d="M1 19C30 8 284-7 368 6L355 8C221 7 75 16 7 24l12-5Z"/>
            <path d="M62 24C146 13 307 10 352 13 219 14 132 22 62 24Z"/>
          </svg>
          <p class="slide__desc">${esc(item.description)}</p>
          <div class="slide__buy">
            <button class="btn btn--primary" type="button" data-details="${esc(item.id)}">
              Ver detalhes<span class="sr-only"> do ${esc(item.name)}</span> ${ICONS.forward}
            </button>
            ${tableButton(item)}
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
      ></button>`
    )
    .join('');

  return `
    <section class="favs" id="favoritos" aria-label="Favoritos da Brasa">
      ${dev && warnings.length ? devNotice(warnings) : ''}
      <div class="carousel wrap" data-carousel aria-roledescription="carrossel" aria-label="Os favoritos da Brasa" role="region">
        <div class="carousel__viewport" data-viewport>${slides}</div>
        ${total > 1 ? `<div class="carousel__nav">
          <div class="carousel__tabs" role="tablist" aria-label="Escolha um dos favoritos">${tabs}</div>
          <button class="circle" type="button" data-prev aria-label="Favorito anterior">${ICONS.arrowLeft}</button>
          <button class="circle" type="button" data-next aria-label="Próximo favorito">${ICONS.arrowRight}</button>
        </div>` : ''}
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
    const focusInSlide = slides[current].contains(document.activeElement);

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
    if (focusTab || focusInSlide) tabs[next]?.focus({ preventScroll: true });
    if (announceChange) {
      const item = items[next];
      announce(`Favorito ${next + 1} de ${total}: ${item?.name ?? ''}`);
    }
  };

  $('[data-prev]', carousel)?.addEventListener('click', () => goTo(current - 1));
  $('[data-next]', carousel)?.addEventListener('click', () => goTo(current + 1));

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
