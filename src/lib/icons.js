const stroke = (paths, width = 1.8) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

export const ICONS = {
  search: stroke('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>', 1.9),
  close: stroke('<path d="M6 6l12 12M18 6L6 18"/>', 1.9),
  cube: stroke('<path d="M12 2.6l8.4 4.7v9.4L12 21.4 3.6 16.7V7.3L12 2.6z"/><path d="M12 21.4v-9.4M20.4 7.3L12 12 3.6 7.3"/>', 1.7),
  ar: stroke('<path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><path d="M12 8.2l3.6 2v3.6L12 15.8l-3.6-2v-3.6L12 8.2z"/>', 1.7),
  rotate: stroke('<path d="M3 12a9 9 0 1015.5-6.2"/><path d="M20 3v4h-4"/>'),
  reset: stroke('<path d="M3 12a9 9 0 1 0 2.6-6.4"/><path d="M3 4v4h4"/>'),
  pin: stroke('<path d="M12 21s7-6.3 7-11a7 7 0 10-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/>', 1.7),
  clock: stroke('<circle cx="12" cy="12" r="9"/><path d="M12 7.4V12l3 1.8"/>', 1.7),
  info: stroke('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.9"/>'),
  phone: stroke('<path d="M5 3.5h3l1.6 4-2 1.4a12 12 0 006.5 6.5l1.4-2 4 1.6v3a2 2 0 01-2.2 2A17.5 17.5 0 013 5.7 2 2 0 015 3.5z"/>', 1.7),
  arrowLeft: stroke('<path d="M15 5l-7 7 7 7"/>', 2),
  arrowRight: stroke('<path d="M9 5l7 7-7 7"/>', 2),
  arrowDown: stroke('<path d="M12 5v14M6 13l6 6 6-6"/>', 2),
  a11y: stroke('<circle cx="12" cy="4.6" r="1.8"/><path d="M5 8.6l7 1.6 7-1.6M12 10.2v4.3M12 14.5l-3 6M12 14.5l3 6"/>', 1.9),
  plus: stroke('<path d="M12 6v12M6 12h12"/>', 2),
  minus: stroke('<path d="M6 12h12"/>', 2),
  check: stroke('<path d="M5 12.5l4.2 4.2L19 7"/>', 2.2),
  burger:
    '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false"><path d="M4.5 14.2c0-5.2 5.2-9.2 11.5-9.2s11.5 4 11.5 9.2H4.5z"/><rect x="4" y="15.9" width="24" height="2.9" rx="1.45"/><rect x="5.2" y="20.6" width="21.6" height="2.4" rx="1.2"/><path d="M5 25.2h22c0 2.4-1.9 3.8-4.2 3.8H9.2C6.9 29 5 27.6 5 25.2z"/></svg>',
};
