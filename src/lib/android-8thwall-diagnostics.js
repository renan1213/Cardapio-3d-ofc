/** Indicadores locais para investigar o rastreamento em um aparelho físico. */
export function startTrackingDiagnostics(print, signal) {
  const stats = {
    state: 'aguardando', frames: 0, normal: 0, points: 0, motion: 0, orientation: 0,
    resolution: 'aguardando', tap: 'aguardando', error: '',
  };
  window.addEventListener('devicemotion', (event) => {
    if (Number.isFinite(event.accelerationIncludingGravity?.x)) stats.motion++;
  }, { signal });
  window.addEventListener('deviceorientation', (event) => {
    if (Number.isFinite(event.beta)) stats.orientation++;
  }, { signal });

  function publish() {
    print([
      `Estado ${stats.state}`,
      `Quadros ${stats.frames} · normais ${stats.normal} · pontos ${stats.points}`,
      `Sensores: movimento ${stats.motion} · orientação ${stats.orientation}`,
      `Câmera ${stats.resolution} · toque ${stats.tap}`,
      stats.error && `Falha: ${stats.error}`,
    ].filter(Boolean).join('\n'));
  }
  publish();
  const timer = setInterval(publish, 500);
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    publish();
  }, { once: true });
  return stats;
}
