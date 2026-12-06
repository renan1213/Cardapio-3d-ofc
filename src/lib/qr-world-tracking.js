// A rotation-only pose can look convincing until the phone moves sideways.
// Confirm positional tracking in the metric map before allowing placement.
export class QrWorldTracking {
  start = null;
  positioned = false;

  update(reality) {
    const p = reality?.position;
    const q = reality?.rotation;
    const projection = reality?.intrinsics;
    if (reality?.trackingStatus !== 'NORMAL' ||
        ['INITIALIZING', 'RELOCALIZING', 'TOO_MUCH_MOTION', 'NOT_ENOUGH_TEXTURE'].includes(reality.trackingReason) ||
        !p || !q || !Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w) ||
        !(projection?.length === 16 && projection[0] > 0 && projection[5] > 0)) {
      this.start = null;
      return false;
    }
    if (!this.positioned) {
      this.start ??= { x: p.x, y: p.y, z: p.z };
      this.positioned = Math.hypot(p.x - this.start.x, p.y - this.start.y, p.z - this.start.z) >= 0.02;
    }
    return this.positioned;
  }
}
