import { beforeAll, describe, expect, it } from 'vitest';
import {
  computeLaplacianVariance,
  detectDocumentBounds,
  enhanceDocumentReadability,
  solveHomography,
  warpPerspectiveImageData
} from '../../apps/web/src/services/camera';

beforeAll(() => {
  if (typeof globalThis.ImageData === 'undefined') {
    class PolyfillImageData {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      constructor(data: Uint8ClampedArray, width: number, height?: number) {
        this.data = data;
        this.width = width;
        this.height = height ?? data.length / 4 / width;
      }
    }
    globalThis.ImageData = PolyfillImageData as unknown as typeof ImageData;
  }
});

function makeImage(width: number, height: number, pixelFn: (x: number, y: number) => number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = pixelFn(x, y);
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return new ImageData(data, width, height);
}

describe('Phase 3 Mobile Scanner image processing pipeline', () => {
  it('distinguishes sharp text edges from blurry flat frames', () => {
    const blurry = makeImage(120, 120, () => 128);
    const sharp = makeImage(120, 120, (x, y) => ((x % 4 === 0 || y % 6 === 0) ? 20 : 240));

    const blurryResult = computeLaplacianVariance(blurry);
    const sharpResult = computeLaplacianVariance(sharp);

    expect(blurryResult.isBlurry).toBe(true);
    expect(sharpResult.isBlurry).toBe(false);
    expect(sharpResult.score).toBeGreaterThan(blurryResult.score);
  });

  it('detects a high-contrast document rectangle inside a dark background frame', () => {
    const img = makeImage(160, 200, (x, y) =>
      x >= 20 && x <= 140 && y >= 25 && y <= 175 ? 245 : 20
    );
    const res = detectDocumentBounds(img);
    expect(res.detected).toBe(true);
    expect(res.corners.topLeft.x).toBeLessThan(0.25);
    expect(res.corners.bottomRight.x).toBeGreaterThan(0.75);
  });

  it('computes homography and warps perspective into target dimensions', () => {
    const H = solveHomography(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 }
      ],
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 }
      ]
    );
    expect(H[0]).toBeCloseTo(1, 5);
    expect(H[4]).toBeCloseTo(1, 5);

    const src = makeImage(100, 120, (x, y) => (x > 20 && y > 20 ? 220 : 40));
    const warped = warpPerspectiveImageData(
      src,
      {
        topLeft: { x: 0.1, y: 0.1 },
        topRight: { x: 0.9, y: 0.1 },
        bottomRight: { x: 0.9, y: 0.9 },
        bottomLeft: { x: 0.1, y: 0.9 }
      },
      60,
      80
    );
    expect(warped.width).toBe(60);
    expect(warped.height).toBe(80);
  });

  it('enhances low-contrast document pixels', () => {
    const lowContrast = makeImage(40, 40, (x) => (x < 20 ? 110 : 150));
    const enhanced = enhanceDocumentReadability(lowContrast, 'document');
    expect(enhanced.data[0]!).toBeLessThan(110);
    expect(enhanced.data[(35 * 4)]!).toBeGreaterThan(150);
  });
});
