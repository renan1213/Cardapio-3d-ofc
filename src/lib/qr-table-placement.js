import { Vector2, Vector3 } from 'three';
import { QR_MARKER_SIZE_M } from './qr-marker-pose.js';

// Fit the known square to the four optical rays on a gravity-horizontal tabletop.
// With the camera one unit above a trial plane, all XZ distances are proportional
// to the actual camera-to-table height. Fit height and heading together.
export function measureQrTable({ corners, width, height }, view, projection) {
  if (corners?.length !== 4 || !(width > 0 && height > 0)) return null;
  const inverse = projection.clone().invert();
  const rays = [];
  for (const { x, y } of corners) {
    const direction = new Vector3(2 * x / width - 1, 1 - 2 * y / height, 0)
      .applyMatrix4(inverse).transformDirection(view);
    if (!(direction.y < 0)) return null;
    rays.push(new Vector2(direction.x / -direction.y, direction.z / -direction.y));
  }

  const center = rays.reduce((sum, v) => sum.add(v), new Vector2()).multiplyScalar(0.25);
  const right = rays[1].clone().sub(rays[0]).add(rays[2]).sub(rays[3]).multiplyScalar(0.5);
  const down = rays[3].clone().sub(rays[0]).add(rays[2]).sub(rays[1]).multiplyScalar(0.5);
  // Average the two independent axes of the square before recovering its metric side.
  const axis = right.clone().add(new Vector2(down.y, -down.x)).multiplyScalar(0.5);
  const side = axis.length();
  if (!(side > 0) || right.cross(down) <= 0) return null;
  const drop = QR_MARKER_SIZE_M / side;
  const position = new Vector3().setFromMatrixPosition(view)
    .add(new Vector3(center.x * drop, -drop, center.y * drop));
  const heading = -Math.atan2(axis.y, axis.x);

  // Reject a bad corner or a non-horizontal card by reprojecting the rigid square.
  const worldToClip = projection.clone().multiply(view.clone().invert());
  const ex = new Vector2(axis.x, axis.y).multiplyScalar(drop / 2);
  const ez = new Vector2(-ex.y, ex.x);
  const signs = [[-1,-1], [1,-1], [1,1], [-1,1]];
  const edgePixels = Math.min(...corners.map((p, i) =>
    Math.hypot(p.x - corners[(i + 1) % 4].x, p.y - corners[(i + 1) % 4].y)));
  if (edgePixels < 16) return null;
  for (let i = 0; i < 4; i++) {
    const [sx, sz] = signs[i];
    const clip = position.clone().add(new Vector3(sx * ex.x + sz * ez.x, 0, sx * ex.y + sz * ez.y)).applyMatrix4(worldToClip);
    const error = Math.hypot((clip.x + 1) * width / 2 - corners[i].x, (1 - clip.y) * height / 2 - corners[i].y);
    if (!(error <= Math.max(2.5, 0.06 * edgePixels))) return null;
  }
  return { position, heading };
}
