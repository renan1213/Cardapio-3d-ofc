export const QR_CAMERA_GRACE_MS = 450;
export const CAMERA_SMOOTHING_MS = 55;

export function selectCameraReference({ qrCamera, qrAgeMs, tracking, relockPending = false, stableCamera, output }) {
  if (tracking && !relockPending && stableCamera) return output.copy(stableCamera);
  if (qrCamera && Number.isFinite(qrAgeMs) && qrAgeMs >= 0 && qrAgeMs <= QR_CAMERA_GRACE_MS) return output.copy(qrCamera);
  return null;
}

export function cameraSmoothingAlpha(deltaMs, timeConstant = CAMERA_SMOOTHING_MS) {
  if (!(deltaMs > 0) || !(timeConstant > 0)) return 0;
  return 1 - Math.exp(-Math.min(deltaMs, 100) / timeConstant);
}
