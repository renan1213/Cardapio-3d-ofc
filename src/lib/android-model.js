// A pasta já inclui o BASE_URL da Vite, inclusive na central de cardápios.
export function androidModelPath(product) {
  const path = product.model3d.glb.replace(/model\.glb$/, 'model-android.glb');
  return `${path}?v=${encodeURIComponent(product.model3d.assetVersion || '1')}-web1`;
}

export async function showAndroidPreview(product, container, message = 'Prévia sem câmera.') {
  const media = container.querySelector('#sheetMedia');
  if (!media || media.dataset.mode === 'preview') return;
  media.dataset.mode = 'preview';
  const notice = container.querySelector('.sheet__ar-note');
  const photo = media.querySelector('picture');
  notice.setAttribute('role', 'status');
  notice.textContent = message + ' Carregando a prévia 3D…';
  let viewer;
  function failed() {
    viewer?.remove();
    photo.hidden = false;
    media.dataset.mode = 'photo';
    notice.textContent = message + ' A prévia 3D também não carregou. Verifique sua conexão.';
  }
  try {
    await import('@google/model-viewer');
    if (!media.isConnected || media.closest('[inert]')) return;
    viewer = document.createElement('model-viewer');
    viewer.setAttribute('alt', `Modelo 3D de ${product.name}`);
    viewer.setAttribute('camera-controls', '');
    viewer.setAttribute('touch-action', 'pan-y');
    viewer.setAttribute('shadow-intensity', '1');
    viewer.setAttribute('camera-orbit', '0deg 68deg 100%');
    viewer.setAttribute('loading', 'eager');
    viewer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    viewer.addEventListener('error', failed, { once: true });
    viewer.addEventListener('load', () => {
      photo.hidden = true;
      notice.textContent = message + ' Arraste para girar a prévia 3D.';
    }, { once: true });
    viewer.setAttribute('src', androidModelPath(product));
    media.append(viewer);
  } catch {
    failed();
  }
}
