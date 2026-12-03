import { $, esc } from './dom.js';
import { hasModel, modelConfig } from './ar-viewer.js';
import { ICONS } from './icons.js';

export function initManualCamera() {
  const dialog = document.createElement('dialog');
  dialog.className = 'manual-camera';
  dialog.setAttribute('aria-labelledby', 'manualCameraTitle');
  document.body.appendChild(dialog);

  let stream = null;
  let token = 0;
  let trigger = null;

  function close() {
    token++;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (dialog.open) dialog.close();
    dialog.innerHTML = '';
    trigger?.focus({ preventScroll: true });
  }

  async function startCamera() {
    const current = ++token;
    const status = $('[data-camera-status]', dialog);
    const retry = $('[data-camera-retry]', dialog);
    const video = $('video', dialog);
    retry.hidden = true;
    status.textContent = 'Abrindo a câmera…';

    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'A câmera não está disponível neste navegador. Abra o site pelo Chrome em uma conexão segura (HTTPS).';
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (current !== token || !dialog.open) {
        nextStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream?.getTracks().forEach((track) => track.stop());
      stream = nextStream;
      video.srcObject = stream;
      await video.play();
      if (current === token) status.textContent = 'Arraste o hambúrguer ou use os controles para posicioná-lo.';
    } catch (error) {
      if (current !== token || !dialog.open) return;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      video.srcObject = null;
      status.textContent = error.name === 'NotAllowedError'
        ? 'Permita o acesso à câmera nas configurações do navegador e tente novamente.'
        : 'Não foi possível abrir a câmera. Verifique se ela está disponível e tente novamente.';
      retry.hidden = false;
    }
  }

  function open(product, source) {
    if (!hasModel(product)) return;
    trigger = source;
    dialog.innerHTML = `
      <div class="manual-camera__header">
        <div><p class="manual-camera__eyebrow">Modo manual · sem rastreamento</p><h2 id="manualCameraTitle">${esc(product.name)}</h2></div>
        <button class="btn btn--outline btn--sm" type="button" data-manual-close aria-label="Fechar modo manual">${ICONS.close} Fechar</button>
      </div>
      <div class="manual-camera__stage" data-manual-stage>
        <video class="manual-camera__video" autoplay muted playsinline aria-hidden="true"></video>
        <div class="manual-camera__model" data-manual-model aria-hidden="true"></div>
        <p class="manual-camera__loading" data-model-status role="status">Carregando modelo 3D…</p>
      </div>
      <div class="manual-camera__controls">
        <p class="manual-camera__hint" data-camera-status role="status" aria-live="polite">Abrindo a câmera…</p>
        <p class="manual-camera__disclaimer">Imagem ilustrativa: o modelo não fica preso à mesa nem representa tamanho real.</p>
        <button class="btn btn--outline btn--sm" type="button" data-camera-retry hidden>Tentar câmera novamente</button>
        <div class="manual-camera__sliders">
          <label>Horizontal <input type="range" min="5" max="95" value="50" data-position-x aria-label="Posição horizontal"></label>
          <label>Vertical <input type="range" min="5" max="95" value="58" data-position-y aria-label="Posição vertical"></label>
          <label>Tamanho <input type="range" min="25" max="100" value="60" data-size aria-label="Tamanho do hambúrguer"></label>
        </div>
      </div>`;
    dialog.showModal();
    $('[data-manual-close]', dialog).focus();

    const stage = $('[data-manual-stage]', dialog);
    const holder = $('[data-manual-model]', dialog);
    const x = $('[data-position-x]', dialog);
    const y = $('[data-position-y]', dialog);
    const size = $('[data-size]', dialog);
    const updatePosition = () => {
      holder.style.left = `${x.value}%`;
      holder.style.top = `${y.value}%`;
      holder.style.width = `${size.value}%`;
    };
    [x, y, size].forEach((input) => input.addEventListener('input', updatePosition));
    updatePosition();
    const move = (event) => {
      const rect = stage.getBoundingClientRect();
      x.value = String(Math.max(5, Math.min(95, (event.clientX - rect.left) / rect.width * 100)));
      y.value = String(Math.max(5, Math.min(95, (event.clientY - rect.top) / rect.height * 100)));
      updatePosition();
    };
    stage.addEventListener('pointerdown', (event) => {
      stage.setPointerCapture(event.pointerId);
      move(event);
    });
    stage.addEventListener('pointermove', (event) => {
      if (stage.hasPointerCapture(event.pointerId)) move(event);
    });
    const currentDialog = dialog;
    startCamera();
    import('@google/model-viewer').then(() => {
      if (!currentDialog.open || !holder.isConnected) return;
      const model = document.createElement('model-viewer');
      if (!(model instanceof customElements.get('model-viewer'))) throw new Error('Visualizador 3D indisponível');
      model.setAttribute('alt', `Modelo 3D de ${product.name}`);
      model.setAttribute('loading', 'eager');
      model.setAttribute('reveal', 'auto');
      model.setAttribute('camera-orbit', '0deg 75deg auto');
      model.setAttribute('shadow-intensity', '0');
      model.addEventListener('load', () => {
        if (holder.isConnected) $('[data-model-status]', dialog).hidden = true;
      }, { once: true });
      model.addEventListener('error', () => {
        if (holder.isConnected) $('[data-model-status]', dialog).textContent = 'Não foi possível carregar o modelo 3D. Feche e tente novamente.';
      }, { once: true });
      model.setAttribute('src', modelConfig(product).glb);
      holder.appendChild(model);
    }).catch(() => {
      if (dialog.open && holder.isConnected) $('[data-model-status]', dialog).textContent = 'Não foi possível abrir o modelo 3D. Verifique a conexão e se o navegador suporta gráficos 3D.';
    });
  }

  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-manual-close]')) close();
    else if (event.target.closest('[data-camera-retry]')) startCamera();
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  window.addEventListener('pagehide', close);
  return { open, isOpen: () => dialog.open };
}
