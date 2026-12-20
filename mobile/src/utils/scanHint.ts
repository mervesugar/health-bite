// mobile/src/utils/scanHint.ts — FR-4.3.1, FR-4.6.1
export type PhotoKind = 'meal' | 'receipt';
type Thumbnail = { data: Uint8Array; width: number; height: number };

// Local, conservative suggestion only. Never selects an upload endpoint on its own.
export function photoHint({ data, width, height }: Thumbnail): PhotoKind | null {
  if (Math.min(width, height) < 40) return null;
  let paper = 0,
    color = 0,
    edges = 0,
    textRows = 0,
    lines = 0,
    previous = false;
  const left = Math.floor(width * 0.15),
    right = width - left;
  const top = Math.floor(height * 0.08),
    bottom = height - top;
  const count = (right - left) * (bottom - top);
  for (let y = top; y < bottom; y++) {
    let transitions = 0,
      last = 0;
    for (let x = left; x < right; x++) {
      const i = 4 * (y * width + x);
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const l = (r + 2 * g + b) / 4;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (l > 158 && chroma < 48) paper++;
      if (chroma > 55 && l > 40) color++;
      if (x > left && Math.abs(l - last) > 45) {
        transitions++;
        edges++;
      }
      last = l;
    }
    const text = transitions >= Math.max(6, (right - left) * 0.07);
    if (text) {
      textRows++;
      if (!previous) lines++;
    }
    previous = text;
  }
  if (paper / count > 0.48 && color / count < 0.16 && textRows >= 8 && lines >= 4) return 'receipt';
  if (color / count > 0.37 && edges / count > 0.025 && paper / count < 0.36) return 'meal';
  return null;
}
