import { watchMenuAvailability } from '../../sistema/lib/restaurants/availability-client.ts';

export function watchManagedMenu() {
  const publicPath = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (!publicPath?.startsWith('/cardapio/') || location.pathname !== `${publicPath}/ver`) return;

  watchMenuAvailability(publicPath, { isActive: true, showingExperience: true });
}
