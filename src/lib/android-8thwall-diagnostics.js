/** Indicadores locais para investigar o rastreamento em um aparelho físico. */
export function startTrackingDiagnostics(print, signal) {
  const stats = {
    state: 'aguardando', frames: 0, normal: 0, points: 0, motion: 0, orientation: 0,
    resolution: 'aguardando', tap: 'aguardando',
  };
  window.addEventListener('devicemotion', (event) => {
    if (Number.isFinite(event.accelerationIncludingGravity?.x)) stats.motion++;
  }, { signal });
  window.addEventListener('deviceorientation', (event) => {
    if (Number.isFinite(event.beta)) stats.orientation++;
  }, { signal });

  const timer = setInterval(() => {
    print([
      `Estado ${stats.state}`,
      `Quadros ${stats.frames} · normais ${stats.normal} · pontos ${stats.points}`,
      `Sensores: movimento ${stats.motion} · orientação ${stats.orientation}`,
      `Câmera ${stats.resolution} · toque ${stats.tap}`,
    ].join('\n'));
  }, 500);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
  return stats;
}
