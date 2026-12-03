import { $, $$, announce, trapTab } from './dom.js';
import { ICONS } from './icons.js';

/**
 * Painel de acessibilidade. As preferências ficam no localStorage e são
 * aplicadas cedo por um script inline no index.html (evita "piscar" ao abrir).
 * Mantenha STORAGE_KEY e as classes em sincronia com esse script.
 */

export const STORAGE_KEY = 'brasa-a11y-v1';

const SCALE_MIN = 0.9;
const SCALE_MAX = 1.6;
const SCALE_STEP = 0.1;

const DEFAULTS = { scale: 1, contrast: false, readable: false, highlight: false, reduceMotion: false };

const TOGGLES = [
  { key: 'contrast', cls: 'a11y-contrast', label: 'Alto contraste', hint: 'Fundo preto, texto branco e cores mais fortes.' },
  { key: 'readable', cls: 'a11y-readable', label: 'Texto mais legível', hint: 'Mais espaço entre letras e linhas, sem textos vazados.' },
  { key: 'highlight', cls: 'a11y-highlight', label: 'Destacar links e botões', hint: 'Contorno visível em tudo que é clicável.' },
  { key: 'reduceMotion', cls: 'a11y-reduce-motion', label: 'Reduzir animações', hint: 'Remove transições e efeitos de movimento.' },
];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { ...DEFAULTS, ...saved };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* modo privado sem storage: as escolhas valem só nesta visita */
  }
}

export function apply(prefs) {
  const root = document.documentElement;
  root.style.setProperty('--a11y-scale', String(prefs.scale));
  for (const toggle of TOGGLES) root.classList.toggle(toggle.cls, Boolean(prefs[toggle.key]));
}

const pct = (scale) => `${Math.round(scale * 100)}%`;

export function a11yPanelHtml() {
  return `
    <div class="a11y" id="a11yPanel" role="dialog" aria-modal="true" aria-labelledby="a11yTitle" aria-describedby="a11yDesc" hidden>
      <div class="a11y__head">
        <h2 class="a11y__title" id="a11yTitle">Acessibilidade</h2>
        <button class="a11y__close" type="button" data-a11y-close aria-label="Fechar painel de acessibilidade">${ICONS.close}</button>
      </div>
      <p class="a11y__desc" id="a11yDesc">Ajustes salvos neste navegador. Funcionam junto com o leitor de tela e o zoom do seu aparelho.</p>

      <div class="a11y__group" role="group" aria-labelledby="a11yFontLabel">
        <p class="a11y__label" id="a11yFontLabel">Tamanho do texto</p>
        <div class="a11y__stepper">
          <button class="a11y__step" type="button" data-a11y-font="-1" aria-label="Diminuir texto">${ICONS.minus}</button>
          <output class="a11y__value" id="a11yFontValue" aria-label="Tamanho atual do texto">100%</output>
          <button class="a11y__step" type="button" data-a11y-font="1" aria-label="Aumentar texto">${ICONS.plus}</button>
        </div>
      </div>

      <ul class="a11y__toggles">
        ${TOGGLES.map(
          (t) => `<li>
            <button class="a11y__toggle" type="button" role="switch" aria-checked="false" data-a11y-toggle="${t.key}" aria-describedby="a11yHint-${t.key}">
              <span class="a11y__toggle-text">
                <span class="a11y__toggle-label">${t.label}</span>
                <span class="a11y__toggle-hint" id="a11yHint-${t.key}">${t.hint}</span>
              </span>
              <span class="a11y__switch" aria-hidden="true"><span class="a11y__knob">${ICONS.check}</span></span>
            </button>
          </li>`
        ).join('')}
      </ul>

      <button class="btn btn--ghost btn--block" type="button" data-a11y-reset>${ICONS.reset} Restaurar padrão</button>
    </div>`;
}

export function initA11y() {
  const trigger = $('#a11yTrigger');
  const panel = $('#a11yPanel');
  const backdrop = $('#a11yBackdrop');
  if (!trigger || !panel) return;

  let prefs = load();
  apply(prefs);

  const sync = () => {
    $('#a11yFontValue', panel).textContent = pct(prefs.scale);
    $$('[data-a11y-toggle]', panel).forEach((btn) => {
      btn.setAttribute('aria-checked', String(Boolean(prefs[btn.dataset.a11yToggle])));
    });
    const down = $('[data-a11y-font="-1"]', panel);
    const up = $('[data-a11y-font="1"]', panel);
    // aria-disabled (e não disabled) para o foco não se perder no limite.
    down.setAttribute('aria-disabled', String(prefs.scale <= SCALE_MIN + 0.001));
    up.setAttribute('aria-disabled', String(prefs.scale >= SCALE_MAX - 0.001));
  };

  const update = (patch, message) => {
    prefs = { ...prefs, ...patch };
    apply(prefs);
    save(prefs);
    sync();
    if (message) announce(message);
  };

  const open = () => {
    panel.hidden = false;
    backdrop.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      panel.classList.add('is-open');
      $('[data-a11y-font="1"]', panel)?.focus();
    });
  };

  const close = () => {
    if (panel.hidden) return;
    panel.classList.remove('is-open');
    panel.hidden = true;
    backdrop.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus();
  };

  trigger.addEventListener('click', () => (panel.hidden ? open() : close()));
  backdrop.addEventListener('click', close);

  panel.addEventListener('click', (event) => {
    if (event.target.closest('[data-a11y-close]')) return close();

    const font = event.target.closest('[data-a11y-font]');
    if (font) {
      const delta = Number(font.dataset.a11yFont) * SCALE_STEP;
      const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round((prefs.scale + delta) * 10) / 10));
      if (scale === prefs.scale) {
        return announce(delta > 0 ? `Tamanho máximo: ${pct(scale)}` : `Tamanho mínimo: ${pct(scale)}`);
      }
      return update({ scale }, `Texto em ${pct(scale)}`);
    }

    const toggle = event.target.closest('[data-a11y-toggle]');
    if (toggle) {
      const key = toggle.dataset.a11yToggle;
      const value = !prefs[key];
      const label = TOGGLES.find((t) => t.key === key)?.label || key;
      return update({ [key]: value }, `${label} ${value ? 'ativado' : 'desativado'}`);
    }

    if (event.target.closest('[data-a11y-reset]')) {
      update({ ...DEFAULTS }, 'Configurações de acessibilidade restauradas');
    }
  });

  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      trapTab(event, panel);
    }
  });

  sync();
}
