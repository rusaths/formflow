export interface Point2D {
  x: number;
  y: number;
}

export interface QuadCorners {
  topLeft: Point2D;
  topRight: Point2D;
  bottomRight: Point2D;
  bottomLeft: Point2D;
}

export interface DocumentDetectionResult {
  detected: boolean;
  confidence: number;
  /** Normalized 0..1 coordinates */
  corners: QuadCorners;
}

export const DEFAULT_DOCUMENT_CORNERS: QuadCorners = {
  topLeft: { x: 0.06, y: 0.05 },
  topRight: { x: 0.94, y: 0.05 },
  bottomRight: { x: 0.94, y: 0.95 },
  bottomLeft: { x: 0.06, y: 0.95 }
};

/**
 * Detects high-contrast document boundary corners using Sobel edge energy
 * and extremal corner projection (TL: min x+y, TR: max x-y, BR: max x+y, BL: min x-y).
 */
export function detectDocumentBounds(imageData: ImageData): DocumentDetectionResult {
  const { width, height, data } = imageData;
  if (width < 32 || height < 32) {
    return { detected: false, confidence: 0, corners: DEFAULT_DOCUMENT_CORNERS };
  }

  const stride = Math.max(1, Math.floor(width / 160));
  const w = Math.floor(width / stride);
  const h = Math.floor(height / stride);
  const gray = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const sy = y * stride;
    for (let x = 0; x < w; x++) {
      const idx = (sy * width + x * stride) * 4;
      gray[y * w + x] =
        0.299 * (data[idx] ?? 0) +
        0.587 * (data[idx + 1] ?? 0) +
        0.114 * (data[idx + 2] ?? 0);
    }
  }

  const edgePoints: Point2D[] = [];
  const marginX = Math.max(2, Math.floor(w * 0.02));
  const marginY = Math.max(2, Math.floor(h * 0.02));

  for (let y = marginY; y < h - marginY; y++) {
    for (let x = marginX; x < w - marginX; x++) {
      const gx =
        -gray[(y - 1) * w + (x - 1)]! +
        gray[(y - 1) * w + (x + 1)]! -
        2 * gray[y * w + (x - 1)]! +
        2 * gray[y * w + (x + 1)]! -
        gray[(y + 1) * w + (x - 1)]! +
        gray[(y + 1) * w + (x + 1)]!;

      const gy =
        -gray[(y - 1) * w + (x - 1)]! -
        2 * gray[(y - 1) * w + x]! -
        gray[(y - 1) * w + (x + 1)]! +
        gray[(y + 1) * w + (x - 1)]! +
        2 * gray[(y + 1) * w + x]! +
        gray[(y + 1) * w + (x + 1)]!;

      const mag = Math.abs(gx) + Math.abs(gy);
      if (mag > 140) {
        edgePoints.push({ x: x / w, y: y / h });
      }
    }
  }

  if (edgePoints.length < 40) {
    return { detected: false, confidence: 0, corners: DEFAULT_DOCUMENT_CORNERS };
  }

  let tl = edgePoints[0]!;
  let tr = edgePoints[0]!;
  let br = edgePoints[0]!;
  let bl = edgePoints[0]!;

  let minSum = Infinity;
  let maxSum = -Infinity;
  let maxDiff = -Infinity;
  let minDiff = Infinity;

  for (const p of edgePoints) {
    const sum = p.x + p.y;
    const diff = p.x - p.y;
    if (sum < minSum) {
      minSum = sum;
      tl = p;
    }
    if (sum > maxSum) {
      maxSum = sum;
      br = p;
    }
    if (diff > maxDiff) {
      maxDiff = diff;
      tr = p;
    }
    if (diff < minDiff) {
      minDiff = diff;
      bl = p;
    }
  }

  const area =
    0.5 *
    Math.abs(
      tl.x * tr.y -
        tr.x * tl.y +
        (tr.x * br.y - br.x * tr.y) +
        (br.x * bl.y - bl.x * br.y) +
        (bl.x * tl.y - tl.x * bl.y)
    );

  // Valid document should occupy between 20% and 98% of frame area
  if (area < 0.2 || area > 0.98) {
    return { detected: false, confidence: area, corners: DEFAULT_DOCUMENT_CORNERS };
  }

  return {
    detected: true,
    confidence: Math.min(1, Math.round(area * 100) / 100),
    corners: {
      topLeft: tl,
      topRight: tr,
      bottomRight: br,
      bottomLeft: bl
    }
  };
}

export function areQuadsSimilar(a: QuadCorners, b: QuadCorners, tolerance = 0.035): boolean {
  const dist = (p1: Point2D, p2: Point2D) => Math.hypot(p1.x - p2.x, p1.y - p2.y);
  return (
    dist(a.topLeft, b.topLeft) < tolerance &&
    dist(a.topRight, b.topRight) < tolerance &&
    dist(a.bottomRight, b.bottomRight) < tolerance &&
    dist(a.bottomLeft, b.bottomLeft) < tolerance
  );
}
