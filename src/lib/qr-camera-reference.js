export const QR_CAMERA_GRACE_MS = 450;

/**
 * Selects the camera pose in the table coordinate frame.
 * A recent QR pose is authoritative while the marker is visible. Once it
 * leaves the image, only a current, reliable SLAM pose may move the camera.
 * Never keep rendering with a stale optical pose: that makes the plate look
 * glued to the screen while the live camera feed continues moving.
 */
export function selectCameraReference({ qrCamera, qrAgeMs, tracking, stableCamera, output }) {
  if (qrCamera && Number.isFinite(qrAgeMs) && qrAgeMs >= 0 && qrAgeMs <= QR_CAMERA_GRACE_MS) {
    return output.copy(qrCamera);
  }
  if (tracking && stableCamera) return output.copy(stableCamera);
  return null;
}
