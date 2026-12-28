export interface BlurAnalysisResult {
  score: number;
  isBlurry: boolean;
  threshold: number;
}

export const DEFAULT_BLUR_THRESHOLD = 95;

/**
 * Computes the variance of the 3x3 discrete Laplacian on grayscale luminance.
 * Higher scores indicate sharper handwritten strokes and printed edges.
 */
export function computeLaplacianVariance(
  imageData: ImageData,
  threshold = DEFAULT_BLUR_THRESHOLD
): BlurAnalysisResult {
  const { width, height, data } = imageData;
  if (width < 4 || height < 4) {
    return { score: 0, isBlurry: true, threshold };
  }

  // Downsample large frames to <= 320px wide for consistent threshold behavior & speed
  const stride = Math.max(1, Math.floor(width / 320));
  const w = Math.floor(width / stride);
  const h = Math.floor(height / stride);
  if (w < 4 || h < 4) {
    return { score: 0, isBlurry: true, threshold };
  }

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

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const c = gray[row + x]!;
      const lap =
        gray[row - w + x]! +
        gray[row + w + x]! +
        gray[row + x - 1]! +
        gray[row + x + 1]! -
        4 * c;
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }

  if (count === 0) {
    return { score: 0, isBlurry: true, threshold };
  }

  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  const score = Math.round(variance * 10) / 10;

  return {
    score,
    isBlurry: score < threshold,
    threshold
  };
}
