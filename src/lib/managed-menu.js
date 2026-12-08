export function watchManagedMenu() {
  const publicPath = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (!publicPath?.startsWith('/cardapio/') || location.pathname !== `${publicPath}/ver`) return;

  let checking = false;
  async function checkAvailability() {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const response = await fetch(location.pathname, {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'manual',
      });
      if (response.type === 'opaqueredirect') location.replace(publicPath);
    } catch {
      // A temporary connection failure is checked again on the next interval.
    } finally {
      checking = false;
    }
  }

  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(`cardapio:${publicPath}`);
    channel.addEventListener('message', () => void checkAvailability());
  }
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void checkAvailability();
  });
  document.addEventListener('visibilitychange', () => void checkAvailability());
  window.setInterval(() => void checkAvailability(), 20000);
}
