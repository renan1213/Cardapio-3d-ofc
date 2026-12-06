export const MENU_QR_URL = 'https://cardapio-3d-sable.vercel.app/';
export const QR_CARD_SIZE_CM = 10;
export const QR_TILE_SIZE_CM = 7.43;
export const QR_VERSION = 3;
export const QR_MODULES = 29;
export const QR_QUIET_ZONE_MODULES = 4;
export const QR_TOTAL_MODULES = QR_MODULES + QR_QUIET_ZONE_MODULES * 2;
export const QR_MARKER_SIZE_CM = QR_TILE_SIZE_CM * QR_MODULES / QR_TOTAL_MODULES;
export const QR_MARKER_SIZE_M = QR_MARKER_SIZE_CM / 100;
export const CAMERA_FOV_X_DEG = 65;

export function isMenuMarkerValue(value) {
  try {
    const candidate = new URL(String(value));
    const expected = new URL(MENU_QR_URL);
    return candidate.origin === expected.origin &&
      candidate.pathname.replace(/\/+$/, '') === expected.pathname.replace(/\/+$/, '') &&
      !candidate.search && !candidate.hash;
  } catch {
    return false;
  }
}

function solveLinearSystem(matrix, vector) {
  const n = vector.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    if (Math.abs(rows[pivot][column]) < 1e-10) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    const divisor = rows[column][column];
    for (let k = column; k <= n; k++) rows[column][k] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === column) continue;
      const factor = rows[row][column];
      for (let k = column; k <= n; k++) rows[row][k] -= factor * rows[column][k];
    }
  }
  return rows.map((row) => row[n]);
}

const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale3 = (v, k) => v.map((value) => value * k);
const subtract3 = (a, b) => a.map((value, index) => value - b[index]);
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function normalize3(v) {
  const length = norm3(v);
  return length > 1e-10 ? scale3(v, 1 / length) : null;
}

function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function edgeLengths(points) {
  return points.map((point, index) => {
    const next = points[(index + 1) % points.length];
    return Math.hypot(next.x - point.x, next.y - point.y);
  });
}

function isConvexQuad(points) {
  const signs = points.map((point, index) => {
    const a = points[(index + 1) % 4];
    const b = points[(index + 2) % 4];
    return (a.x - point.x) * (b.y - a.y) - (a.y - point.y) * (b.x - a.x);
  });
  return signs.every((value) => value > 0) || signs.every((value) => value < 0);
}

function focalFromHomography(h, width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const a = [h[0] - cx * h[6], h[3] - cy * h[6]];
  const b = [h[1] - cx * h[7], h[4] - cy * h[7]];
  const candidates = [];
  if (Math.abs(h[6] * h[7]) > 1e-10) {
    const value = -dot2(a, b) / (h[6] * h[7]);
    if (Number.isFinite(value) && value > 0) candidates.push(value);
  }
  if (Math.abs(h[7] * h[7] - h[6] * h[6]) > 1e-10) {
    const value = (dot2(a, a) - dot2(b, b)) / (h[7] * h[7] - h[6] * h[6]);
    if (Number.isFinite(value) && value > 0) candidates.push(value);
  }

  const fallback = width / (2 * Math.tan((CAMERA_FOV_X_DEG * Math.PI / 180) / 2));
  const min = width * 0.45;
  const max = width * 2.4;
  const valid = candidates.map(Math.sqrt).filter((value) => value >= min && value <= max);
  if (!valid.length) return fallback;
  if (valid.length === 1) return valid[0];
  const ratio = Math.max(...valid) / Math.min(...valid);
  if (ratio > 1.5) {
    return valid.reduce((best, value) =>
      Math.abs(value - fallback) < Math.abs(best - fallback) ? value : best
    );
  }
  return Math.sqrt(valid[0] * valid[1]);
}

/**
 * Decomposes the QR plane homography into camera-space position and axes.
 * Camera coordinates follow the computer-vision convention: +X right,
 * +Y down, +Z forward. Input corners must be TL, TR, BR, BL.
 */
export function estimateMarkerPose({
  corners,
  width,
  height,
  markerSizeM = QR_MARKER_SIZE_M,
  intrinsics,
}) {
  if (!Array.isArray(corners) || corners.length !== 4 ||
      !(width > 0 && height > 0 && markerSizeM > 0) ||
      corners.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) return null;

  const edges = edgeLengths(corners);
  if (Math.min(...edges) < 24 || polygonArea(corners) < 650 || !isConvexQuad(corners)) return null;

  const half = markerSizeM / 2;
  const object = [
    [-half, half],
    [half, half],
    [half, -half],
    [-half, -half],
  ];
  // Normalize the displayed camera pixels for non-square focal lengths and off-center optics.
  if (intrinsics) {
    const { fx, fy, cx, cy } = intrinsics;
    if (!(fx > 0 && fy > 0) || ![fx, fy, cx, cy].every(Number.isFinite)) return null;
    corners = corners.map(({ x, y }) => ({
      x: x - cx + width / 2,
      y: (y - cy) * fx / fy + height / 2,
    }));
  }
  const matrix = [];
  const vector = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = object[i];
    const { x: u, y: v } = corners[i];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    vector.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    vector.push(v);
  }

  const solved = solveLinearSystem(matrix, vector);
  if (!solved) return null;
  const h = [...solved, 1];
  const focalLengthPx = intrinsics?.fx ?? focalFromHomography(h, width, height);
  const cx = width / 2;
  const cy = height / 2;

  const b1 = [(h[0] - cx * h[6]) / focalLengthPx, (h[3] - cy * h[6]) / focalLengthPx, h[6]];
  const b2 = [(h[1] - cx * h[7]) / focalLengthPx, (h[4] - cy * h[7]) / focalLengthPx, h[7]];
  const b3 = [(h[2] - cx) / focalLengthPx, (h[5] - cy) / focalLengthPx, 1];
  const denominator = norm3(b1) + norm3(b2);
  if (denominator < 1e-10) return null;
  const factor = 2 / denominator;

  const r1 = normalize3(scale3(b1, factor));
  let r2 = scale3(b2, factor);
  const translation = scale3(b3, factor);
  if (!r1 || translation[2] <= 0) return null;
  r2 = normalize3(subtract3(r2, scale3(r1, dot3(r1, r2))));
  if (!r2) return null;
  const r3 = normalize3(cross3(r1, r2));
  if (!r3 || r3[2] > 0.08) return null;

  const depths = object.map(([x, y]) => r1[2] * x + r2[2] * y + translation[2]);
  if (depths.some((depth) => !Number.isFinite(depth) || depth <= 0.05)) return null;

  const reprojection = object.map(([x, y]) => {
    const denominatorZ = h[6] * x + h[7] * y + 1;
    return {
      x: (h[0] * x + h[1] * y + h[2]) / denominatorZ,
      y: (h[3] * x + h[4] * y + h[5]) / denominatorZ,
    };
  });
  const reprojectionErrorPx = Math.sqrt(reprojection.reduce((sum, point, index) =>
    sum + (point.x - corners[index].x) ** 2 + (point.y - corners[index].y) ** 2, 0
  ) / 4);
  if (!Number.isFinite(reprojectionErrorPx) || reprojectionErrorPx > 4) return null;

  return {
    positionCv: translation,
    r1,
    r2,
    r3,
    focalLengthPx,
    markerSizeM,
    reprojectionErrorPx,
  };
}
