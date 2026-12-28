import type { Point2D, QuadCorners } from './documentDetector';

/**
 * Solves an 8x8 linear system to compute projective homography coefficients
 * mapping 4 source points -> 4 destination points.
 */
export function solveHomography(src: Point2D[], dst: Point2D[]): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i]!.x;
    const sy = src[i]!.y;
    const dx = dst[i]!.x;
    const dy = dst[i]!.y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col]![col]!);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(A[row]![col]!);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }

    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow]!, A[col]!];
      [b[col], b[pivotRow]] = [b[pivotRow]!, b[col]!];
    }

    const pivot = A[col]![col]!;
    if (Math.abs(pivot) < 1e-10) {
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }

    for (let row = col + 1; row < n; row++) {
      const factor = A[row]![col]! / pivot;
      for (let k = col; k < n; k++) {
        A[row]![k] = A[row]![k]! - factor * A[col]![k]!;
      }
      b[row] = b[row]! - factor * b[col]!;
    }
  }

  const h = new Array<number>(8).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i]!;
    for (let k = i + 1; k < n; k++) {
      sum -= A[i]![k]! * h[k]!;
    }
    h[i] = sum / A[i]![i]!;
  }

  return [...h, 1];
}

/**
 * Crops and corrects perspective distortion from normalized quad corners
 * into an upright target ImageData using bilinear sampling.
 */
export function warpPerspectiveImageData(
  src: ImageData,
  normalizedCorners: QuadCorners,
  outputWidth = 1240,
  outputHeight = 1754
): ImageData {
  const dstData = new Uint8ClampedArray(outputWidth * outputHeight * 4);

  const srcPts: Point2D[] = [
    { x: normalizedCorners.topLeft.x * src.width, y: normalizedCorners.topLeft.y * src.height },
    { x: normalizedCorners.topRight.x * src.width, y: normalizedCorners.topRight.y * src.height },
    {
      x: normalizedCorners.bottomRight.x * src.width,
      y: normalizedCorners.bottomRight.y * src.height
    },
    { x: normalizedCorners.bottomLeft.x * src.width, y: normalizedCorners.bottomLeft.y * src.height }
  ];

  const dstPts: Point2D[] = [
    { x: 0, y: 0 },
    { x: outputWidth - 1, y: 0 },
    { x: outputWidth - 1, y: outputHeight - 1 },
    { x: 0, y: outputHeight - 1 }
  ];

  // Inverse mapping: dst -> src
  const H = solveHomography(dstPts, srcPts);

  for (let y = 0; y < outputHeight; y++) {
    for (let x = 0; x < outputWidth; x++) {
      const denom = H[6]! * x + H[7]! * y + H[8]!;
      const sx = (H[0]! * x + H[1]! * y + H[2]!) / denom;
      const sy = (H[3]! * x + H[4]! * y + H[5]!) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 + 1;
      const y1 = y0 + 1;

      const outIdx = (y * outputWidth + x) * 4;
      if (x0 < 0 || y0 < 0 || x1 >= src.width || y1 >= src.height) {
        dstData[outIdx] = 255;
        dstData[outIdx + 1] = 255;
        dstData[outIdx + 2] = 255;
        dstData[outIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * src.width + x0) * 4;
      const i10 = (y0 * src.width + x1) * 4;
      const i01 = (y1 * src.width + x0) * 4;
      const i11 = (y1 * src.width + x1) * 4;

      for (let c = 0; c < 3; c++) {
        dstData[outIdx + c] = Math.round(
          (src.data[i00 + c] ?? 255) * w00 +
            (src.data[i10 + c] ?? 255) * w10 +
            (src.data[i01 + c] ?? 255) * w01 +
            (src.data[i11 + c] ?? 255) * w11
        );
      }
      dstData[outIdx + 3] = 255;
    }
  }

  return new ImageData(dstData, outputWidth, outputHeight);
}

export function rotateCanvas90(
  source: HTMLCanvasElement,
  direction: 'cw' | 'ccw'
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.height;
  out.height = source.width;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((direction === 'cw' ? 90 : -90) * (Math.PI / 180));
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}
