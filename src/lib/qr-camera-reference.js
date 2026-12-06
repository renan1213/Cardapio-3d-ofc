import { Matrix4, Quaternion, Vector3 } from 'three';

export const QR_CAMERA_GRACE_MS = 450;
const unitScale = new Vector3(1, 1, 1);
const radians = Math.PI / 180;

// Filter the table measurement in its reference frame. The live XR camera
// movement is composed afterwards, so walking around the table has no filter lag.
export class QrTableReference {
  position = new Vector3();
  rotation = new Quaternion();
  targetPosition = new Vector3();
  targetRotation = new Quaternion();
  matrix = new Matrix4();
  ready = false;
  pending = null;

  // Also used to make the first frame after a tracking handoff continuous.
  startFrom(matrix, time, keepTarget = false) {
    this.position.setFromMatrixPosition(matrix);
    this.rotation.setFromRotationMatrix(matrix).normalize();
    if (!keepTarget || !this.ready) {
      this.targetPosition.copy(this.position);
      this.targetRotation.copy(this.rotation);
    }
    this.pending = null;
    this.time = time;
    this.ready = true;
  }

  observe(matrix, time) {
    if (!this.ready) {
      this.startFrom(matrix, time);
      return true;
    }
    const position = new Vector3().setFromMatrixPosition(matrix);
    const rotation = new Quaternion().setFromRotationMatrix(matrix).normalize();
    const distance = this.targetPosition.distanceTo(position);
    const angle = this.targetRotation.angleTo(rotation);
    // One inconsistent decode (especially a flipped corner order) must not
    // move the plate. A second observation in the same direction confirms drift.
    if (distance > 0.012 || angle > 6 * radians) {
      const prev = this.pending;
      this.pending = { position, rotation, time };
      if (!prev || time - prev.time > 900 ||
          prev.position.distanceTo(position) > Math.max(0.006, distance / 2) ||
          prev.rotation.angleTo(rotation) > Math.max(3 * radians, angle / 2)) return false;
    }
    this.pending = null;
    if (distance > 0.002) this.targetPosition.copy(position);
    if (angle > 1.5 * radians) this.targetRotation.copy(rotation);
    return true;
  }

  sample(time) {
    const alpha = -Math.expm1(-Math.min(64, Math.max(0, time - this.time)) / 110);
    this.time = time;
    this.position.lerp(this.targetPosition, alpha);
    this.rotation.slerp(this.targetRotation, alpha);
    return this.matrix.compose(this.position, this.rotation, unitScale);
  }
}
