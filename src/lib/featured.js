import featuredConfig from '../data/featured.json';

/**
 * Resolve os IDs escolhidos manualmente em src/data/featured.json contra o
 * cadastro do cardápio. Os dados (preço, foto, descrição) vêm sempre do menu.
 * IDs inexistentes são ignorados sem quebrar o site e geram aviso em dev.
 */
export function resolveFeatured(items, ids = featuredConfig.featuredProducts) {
  const list = Array.isArray(ids) ? ids : [];
  const byId = new Map(items.map((item) => [item.id, item]));
  const found = [];
  const missing = [];

  for (const id of list) {
    const item = byId.get(id);
    if (item && !found.includes(item)) found.push(item);
    else if (!item) missing.push(id);
  }

  const warnings = [];
  if (missing.length) warnings.push(`ID(s) não encontrado(s) no cardápio: ${missing.join(', ')}`);
  if (list.length !== 3) warnings.push(`featuredProducts deve ter exatamente 3 IDs (tem ${list.length}).`);

  if (warnings.length && import.meta.env.DEV) {
    console.warn('[Favoritos da Brasa] Configuração em src/data/featured.json:\n- ' + warnings.join('\n- '));
  }

  return { items: found.slice(0, 3), missing, warnings };
}
