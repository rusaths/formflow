export type ContrastMode = 'natural' | 'document';

/**
 * Applies percentile contrast stretching and optional document-readability
 * enhancement (clean paper whites + darker handwritten strokes).
 */
export function enhanceDocumentReadability(
  imageData: ImageData,
  mode: ContrastMode = 'document'
): ImageData {
  const { width, height, data } = imageData;
  const out = new Uint8ClampedArray(data.length);

  if (mode === 'natural') {
    out.set(data);
    return new ImageData(out, width, height);
  }

  const histogram = new Uint32Array(256);
  const totalPixels = width * height;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.min(
      255,
      Math.max(
        0,
        Math.round(0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0))
      )
    );
    histogram[lum] = (histogram[lum] ?? 0) + 1;
  }

  const lowCutoff = Math.floor(totalPixels * 0.02);
  const highCutoff = Math.floor(totalPixels * 0.96);
  let cumulative = 0;
  let low = 0;
  let high = 255;

  for (let v = 0; v < 256; v++) {
    cumulative += histogram[v] ?? 0;
    if (cumulative >= lowCutoff) {
      low = v;
      break;
    }
  }

  cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += histogram[v] ?? 0;
    if (cumulative >= highCutoff) {
      high = v;
      break;
    }
  }

  const span = Math.max(24, high - low);
  const scale = 255 / span;

  for (let i = 0; i < data.length; i += 4) {
    const r = Math.min(255, Math.max(0, Math.round(((data[i] ?? 0) - low) * scale)));
    const g = Math.min(255, Math.max(0, Math.round(((data[i + 1] ?? 0) - low) * scale)));
    const b = Math.min(255, Math.max(0, Math.round(((data[i + 2] ?? 0) - low) * scale)));

    // Gentle gamma boost on bright background while preserving ink darkness
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const lift = lum > 185 ? 1.08 : 0.94;

    out[i] = Math.min(255, Math.round(r * lift));
    out[i + 1] = Math.min(255, Math.round(g * lift));
    out[i + 2] = Math.min(255, Math.round(b * lift));
    out[i + 3] = 255;
  }

  return new ImageData(out, width, height);
}
