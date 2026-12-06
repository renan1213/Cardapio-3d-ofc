/** Solicita uma captura mais nítida na mesma câmera, dentro da resolução suportada. */
export async function preferSharperCamera(track) {
  try {
    const settings = track.getSettings?.();
    const capabilities = track.getCapabilities?.();
    if (!settings?.width || !settings.height || !capabilities?.width || !capabilities.height) return;
    if (settings.frameRate > 0 && settings.frameRate < 24) return;

    const { width, height } = settings;
    const scale = Math.min(
      1280 / Math.max(width, height),
      960 / Math.min(width, height),
      capabilities.width.max / width,
      capabilities.height.max / height,
    );
    if (!Number.isFinite(scale) || scale < 1.15) return;

    const maxWidth = Math.floor(width * scale);
    const maxHeight = Math.floor(height * scale);
    const current = track.getConstraints();
    await track.applyConstraints({
      ...current,
      aspectRatio: { ideal: width / height },
      frameRate: current.frameRate ?? { min: 24, ideal: 30 },
      width: { min: width, ideal: maxWidth, max: maxWidth },
      height: { min: height, ideal: maxHeight, max: maxHeight },
    });
  } catch {
    // Se o aparelho rejeitar a resolução, o stream que o XR8 abriu continua em uso.
  }
}
